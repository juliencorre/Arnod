//! « Nouvelle campagne » (`docs/plan-recette-courte.md`, RE1 à RE3, règles R1 et R2 ; écrans
//! 6.3-b, 6.3-b bis et 4.9-c) : une seule fenêtre dit le produit, la version et les tests. La
//! campagne naît avec ce qui lui manque (produit, version, validation), ou rien n'est écrit.

use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use super::camp_files::{self, NewCampaign, NewCampaignSource};
use super::campaigns::{self, Campaign, Plan};
use super::products::{self, Product, Products, Version, VersionState};
use super::store;
use crate::error::CommandError;
use crate::tree::undo::Undo;

/// Version proposée à un produit qui n'en a pas.
const FIRST_VERSION: &str = "v1";
/// Longueur maximale du nom d'une campagne (`campaigns::clean_name`).
const MAX_NAME: usize = 80;

/// Ce que la fenêtre a de rempli ; un champ absent prend ce que le cœur propose.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CampaignDraft {
    /// Produit, par son nom : connu, il est repris ; sinon, il est créé avec la campagne.
    pub product: Option<String>,
    /// Version métier, par son numéro.
    pub version: Option<String>,
    pub name: Option<String>,
    pub source: NewCampaignSource,
    /// Environnement où la lancer aussitôt ; absent : « Créer sans lancer ».
    pub launch: Option<String>,
}

/// Champ de la fenêtre qu'un refus concerne.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum CampaignField {
    Product,
    Version,
    Name,
    Tests,
}

/// Ce qui empêche de créer la campagne, à écrire sous son champ.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CampaignProblem {
    pub field: CampaignField,
    pub message: String,
}

/// Une campagne de la même validation, dont la sélection peut être reprise.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CampaignChoice {
    pub id: String,
    pub name: String,
    pub tests: usize,
}

/// Ce que donnera la campagne, relu à chaque changement de la fenêtre.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CampaignProposal {
    /// Produit et version écrits, sinon proposés ; un nom connu reprend sa casse.
    pub product: String,
    pub version: String,
    /// Le produit, la version n'existent pas encore : ils seront créés avec la campagne.
    pub new_product: bool,
    pub new_version: bool,
    /// Nom écrit, sinon tiré de la source et libre dans la validation.
    pub name: String,
    /// Tests de la campagne ; aucun tant que sa source n'en choisit pas.
    pub tests: usize,
    /// Tests du référentiel qui valent pour cette version (R3).
    pub all: usize,
    /// Autres campagnes de la validation.
    pub campaigns: Vec<CampaignChoice>,
    pub problems: Vec<CampaignProblem>,
}

/// Campagne créée : sa version métier et son identifiant.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Created {
    pub version: String,
    pub id: String,
}

/// RE2 : la version à proposer. Celle qui est en cours, sinon celle qui a déjà sa validation, sinon
/// la dernière ; une version validée passe après. Le premier produit l'emporte.
fn proposed<'a>(
    root: &Path,
    products: impl IntoIterator<Item = &'a Product>,
) -> Option<(&'a Product, &'a Version)> {
    let rank = |v: &Version| {
        if !v.validated.is_empty() {
            2
        } else if v.state == VersionState::InProgress {
            0
        } else if camp_files::has_validation(root, &v.id) {
            1
        } else {
            2
        }
    };
    products
        .into_iter()
        .flat_map(|p| p.versions.iter().rev().map(move |v| (p, v)))
        .min_by_key(|(_, v)| rank(v))
}

/// Produit et version de la campagne : écrits, sinon proposés.
fn place(root: &Path, products: &Products, draft: &CampaignDraft) -> (String, String) {
    let chosen = draft.product.as_deref().map(|name| products.named(name));
    let current = match chosen {
        Some(product) => proposed(root, product),
        None => proposed(root, &products.products),
    };
    let product = match (&draft.product, current) {
        (Some(name), _) => name.clone(),
        (None, Some((p, _))) => p.name.clone(),
        (None, None) => products
            .products
            .first()
            .map(|p| p.name.clone())
            .unwrap_or_default(),
    };
    let version = match (&draft.version, current) {
        (Some(number), _) => number.clone(),
        (None, Some((_, v))) => v.number.clone(),
        (None, None) => FIRST_VERSION.to_owned(),
    };
    (product, version)
}

/// Nom tiré de la source (RE3) : « Complète », « #smoke », celui du plan ou de la campagne reprise.
fn name_from(
    source: &NewCampaignSource,
    campaigns: &[(String, Campaign)],
    plans: &[(String, Plan)],
) -> String {
    let named = |found: Option<&String>| found.cloned().unwrap_or_else(|| "Campagne".to_owned());
    match source {
        NewCampaignSource::All => "Complète".to_owned(),
        NewCampaignSource::Plan { id } => {
            named(plans.iter().find(|(i, _)| i == id).map(|(_, p)| &p.name))
        }
        NewCampaignSource::Campaign { id } => named(
            campaigns
                .iter()
                .find(|(i, _)| i == id)
                .map(|(_, c)| &c.name),
        ),
        // GP8 : une campagne née d'un seul test, ou d'un seul dossier, porte son nom.
        NewCampaignSource::Tests { paths } => match paths.as_slice() {
            [path] => path
                .rsplit('/')
                .next()
                .unwrap_or(path)
                .chars()
                .take(MAX_NAME)
                .collect(),
            _ => "Sélection".to_owned(),
        },
        NewCampaignSource::Tags { tags } => {
            let mut name = String::new();
            for tag in tags {
                let tag = format!("#{}", tag.trim().trim_start_matches('#'));
                let longer = if name.is_empty() {
                    tag
                } else {
                    format!("{name} {tag}")
                };
                if longer.chars().count() > MAX_NAME {
                    break;
                }
                name = longer;
            }
            if name.is_empty() {
                "Par étiquettes".to_owned()
            } else {
                name
            }
        }
    }
}

/// Le même nom s'il est libre dans la validation, sinon numéroté : « Complète 2 », et « Sprint 13 »
/// après « Sprint 12 ».
fn free_name(base: &str, campaigns: &[(String, Campaign)]) -> String {
    if camp_files::free_campaign_name(campaigns, base).is_ok() {
        return base.to_owned();
    }
    let (stem, number) = base
        .rsplit_once(' ')
        .and_then(|(stem, n)| n.parse::<u32>().ok().map(|n| (stem, n)))
        .unwrap_or((base, 1));
    let mut number = number;
    loop {
        number = number.saturating_add(1);
        let suffix = format!(" {number}");
        let kept: String = stem
            .chars()
            .take(MAX_NAME.saturating_sub(suffix.chars().count()))
            .collect();
        let name = format!("{}{suffix}", kept.trim_end());
        let taken = campaigns
            .iter()
            .any(|(_, c)| c.name.to_lowercase() == name.to_lowercase());
        if !taken {
            return name;
        }
    }
}

/// La campagne telle que la fenêtre la décrit, et ce qui empêche de la créer.
fn prepare(
    root: &Path,
    products: &Products,
    draft: &CampaignDraft,
) -> Result<(CampaignProposal, Vec<(CampaignField, CommandError)>), CommandError> {
    let mut problems = Vec::new();
    let (product, number) = place(root, products, draft);
    let mut clean = |field, result: Result<String, CommandError>, written: String| {
        result.unwrap_or_else(|error| {
            problems.push((field, error));
            written
        })
    };
    let product = clean(
        CampaignField::Product,
        products::product_name(&product),
        product,
    );
    let number = clean(
        CampaignField::Version,
        products::version_number(&number),
        number,
    );
    let known_product = products.named(&product);
    let known_version = known_product.and_then(|p| p.version_named(&number));

    // Le référentiel tel que la campagne le verra : une version nouvelle se place après les
    // autres (R2).
    let mut after = products.clone();
    let known = if problems.is_empty() {
        let (_, id) = after.ensure_version(&product, &number, &[])?;
        camp_files::known_for(root, &after, &id)?
    } else {
        camp_files::known_tests(root, products)?
    };
    let siblings = match known_version {
        Some(v) if camp_files::has_validation(root, &v.id) => camp_files::load(root, &v.id)
            .map(|loaded| loaded.campaigns)
            .unwrap_or_else(|error| {
                problems.push((CampaignField::Version, error));
                Vec::new()
            }),
        _ => Vec::new(),
    };
    let plans = camp_files::plans(root, &mut Vec::new());
    let tests_of = |campaign: &Campaign| {
        let plan = campaign
            .plan
            .as_ref()
            .and_then(|id| plans.iter().find(|(i, _)| i == id).map(|(_, p)| p));
        campaigns::campaign_tests(campaign, plan, &known).0
    };

    let tests = match camp_files::selection(root, &known, &siblings, &draft.source) {
        Ok(chosen) => {
            let tests = tests_of(&chosen);
            if let Some(environment) = &draft.launch
                && campaigns::played_on(&chosen, &tests, environment).is_empty()
            {
                problems.push((
                    CampaignField::Tests,
                    camp_files::nothing_to_play(environment),
                ));
            }
            tests.len()
        }
        Err(error) => {
            problems.push((CampaignField::Tests, error));
            0
        }
    };
    let name = match &draft.name {
        Some(written) => {
            camp_files::free_campaign_name(&siblings, written).unwrap_or_else(|error| {
                problems.push((CampaignField::Name, error));
                written.clone()
            })
        }
        None => free_name(&name_from(&draft.source, &siblings, &plans), &siblings),
    };
    let proposal = CampaignProposal {
        new_product: known_product.is_none() && !product.is_empty(),
        new_version: known_version.is_none() && !number.is_empty(),
        product: known_product.map_or(product, |p| p.name.clone()),
        version: known_version.map_or(number, |v| v.number.clone()),
        name,
        tests,
        all: known.iter().filter(|t| t.applies).count(),
        campaigns: siblings
            .iter()
            .map(|(id, c)| CampaignChoice {
                id: id.clone(),
                name: c.name.clone(),
                tests: tests_of(c).len(),
            })
            .collect(),
        problems: problems
            .iter()
            .map(|(field, error)| CampaignProblem {
                field: *field,
                message: error.message.clone(),
            })
            .collect(),
    };
    Ok((proposal, problems))
}

/// Ce que donnera la campagne décrite par la fenêtre ; rien n'est écrit.
pub fn propose(
    root: &Path,
    products: &Products,
    draft: &CampaignDraft,
) -> Result<CampaignProposal, CommandError> {
    prepare(root, products, draft).map(|(proposal, _)| proposal)
}

/// R1 : crée la campagne et ce qui lui manque, ou rien ; rend de quoi « Annuler » le tout.
pub fn create(
    root: &Path,
    draft: &CampaignDraft,
    today: &str,
) -> Result<(Created, Undo), CommandError> {
    let products = store::read(root)?;
    let (proposal, problems) = prepare(root, &products, draft)?;
    if let Some((_, error)) = problems.into_iter().next() {
        return Err(error);
    }
    let mut undo = Undo::default();
    let campaign = NewCampaign {
        name: proposal.name,
        source: draft.source.clone(),
    };
    match write(
        root,
        (&proposal.product, &proposal.version),
        &campaign,
        today,
        &mut undo,
    ) {
        Ok(created) => Ok((created, undo)),
        Err(error) => {
            undo.apply()?;
            Err(error)
        }
    }
}

fn write(
    root: &Path,
    (product, number): (&str, &str),
    campaign: &NewCampaign,
    today: &str,
    undo: &mut Undo,
) -> Result<Created, CommandError> {
    let mut products = store::read(root)?;
    let known = products
        .named(product)
        .and_then(|p| p.version_named(number))
        .map(|v| v.id.clone());
    let version = match known {
        Some(id) => id,
        None => {
            let file = store::path(root);
            match fs::read_to_string(&file) {
                Ok(text) => undo.restored(file, text),
                Err(_) => undo.created(file),
            }
            let contracts = store::project_contracts(root);
            let ((_, id), _) =
                store::update(root, |p| p.ensure_version(product, number, &contracts))?;
            products = store::read(root)?;
            id
        }
    };
    if !camp_files::has_validation(root, &version) {
        let dir = camp_files::validation_dir(root, &version)?;
        if dir.exists() {
            undo.created(dir.join(camp_files::VALIDATION_FILE));
        } else {
            undo.created_dir(dir);
        }
        camp_files::create_validation(root, &products, &version, today)?;
    }
    let id = camp_files::create_campaign(root, &version, campaign)?;
    undo.created(camp_files::campaign_file(root, &version, &id)?);
    undo.created_dir(camp_files::executions_dir(root, &version, &id)?);
    Ok(Created { version, id })
}
