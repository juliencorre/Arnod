//! Fichiers et vues des validations, campagnes, exécutions et plans de test (`docs/plan-v7.md`,
//! lot C1, R1) : `recette/validations/<version>/validation.yml`, une campagne par fichier à
//! côté, ses exécutions dans `executions/<campagne>/`, et `recette/plans/<plan>.yml`. Un fichier
//! illisible est signalé (`problems`) et jamais réécrit.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use super::RECETTE_DIR;
use super::campaigns::{
    self, Campaign, Evolution, ExecutedTest, Execution, FOLDERS_FORMAT, FORMAT, KnownTest, Plan,
    TestOutcome, Validation, Verdict,
};
use super::failures::{self, FailureRow, HistoryPoint};
use super::products::{Products, VersionState};
use super::store;
use super::versions::{self, TestTag};
use crate::error::{CommandError, CommandErrorKind};
use crate::opencollection::yaml;
use crate::tree::undo::Undo;
use crate::tree::{self, TreeNode};

/// Dossier des validations, dans `recette/`.
pub const VALIDATIONS_DIR: &str = "validations";
/// Dossier des plans de test, dans `recette/`.
pub const PLANS_DIR: &str = "plans";
pub(super) const VALIDATION_FILE: &str = "validation.yml";
const EXECUTIONS_DIR: &str = "executions";

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

fn not_found(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::NotFound, message)
}

/// Un identifiant de fichier (version, campagne, plan) : jamais un chemin.
fn check_id(id: &str) -> Result<&str, CommandError> {
    if id.is_empty()
        || id.starts_with('.')
        || id.contains(['/', '\\', ':'])
        || id == "validation"
        || id == EXECUTIONS_DIR
    {
        return Err(invalid(format!(
            "« {id} » n'est pas un identifiant valable."
        )));
    }
    Ok(id)
}

pub fn validations_dir(root: &Path) -> PathBuf {
    root.join(RECETTE_DIR).join(VALIDATIONS_DIR)
}

pub(super) fn validation_dir(root: &Path, version: &str) -> Result<PathBuf, CommandError> {
    Ok(validations_dir(root).join(check_id(version)?))
}

/// La version a déjà sa validation.
pub(super) fn has_validation(root: &Path, version: &str) -> bool {
    validation_dir(root, version).is_ok_and(|dir| dir.join(VALIDATION_FILE).exists())
}

pub(super) fn campaign_file(root: &Path, version: &str, id: &str) -> Result<PathBuf, CommandError> {
    Ok(validation_dir(root, version)?.join(format!("{}.yml", check_id(id)?)))
}

pub(super) fn executions_dir(
    root: &Path,
    version: &str,
    campaign: &str,
) -> Result<PathBuf, CommandError> {
    Ok(validation_dir(root, version)?
        .join(EXECUTIONS_DIR)
        .join(check_id(campaign)?))
}

pub fn plans_dir(root: &Path) -> PathBuf {
    root.join(RECETTE_DIR).join(PLANS_DIR)
}

pub(super) fn plan_file(root: &Path, id: &str) -> Result<PathBuf, CommandError> {
    Ok(plans_dir(root).join(format!("{}.yml", check_id(id)?)))
}

pub(super) fn relative(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

/// Lit un fichier de la recette ; illisible ou d'un format plus récent : une erreur (R1).
pub(super) fn read_yaml<T: DeserializeOwned>(root: &Path, path: &Path) -> Result<T, CommandError> {
    read_up_to(root, path, FORMAT)
}

/// Lit une campagne, qu'elle suive ou non des dossiers du référentiel.
pub(super) fn read_campaign(root: &Path, path: &Path) -> Result<Campaign, CommandError> {
    read_up_to(root, path, FOLDERS_FORMAT)
}

fn read_up_to<T: DeserializeOwned>(
    root: &Path,
    path: &Path,
    format: u32,
) -> Result<T, CommandError> {
    let value = yaml::read(path)?;
    let newer = value
        .get("format")
        .and_then(serde_json::Value::as_u64)
        .is_some_and(|f| f > u64::from(format));
    if newer {
        return Err(CommandError::new(
            CommandErrorKind::NewerVersion,
            format!(
                "{} a été écrit par une version plus récente d'Arnod.",
                relative(root, path)
            ),
        ));
    }
    serde_json::from_value(value).map_err(|error| {
        CommandError::new(
            CommandErrorKind::CorruptState,
            format!("{} est illisible : {error}.", relative(root, path)),
        )
    })
}

pub(super) fn write_yaml<T: Serialize>(path: &Path, value: &T) -> Result<(), CommandError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| CommandError::io("Écriture impossible", parent, &e))?;
    }
    let value = serde_json::to_value(value)
        .map_err(|error| invalid(format!("Contenu illisible : {error}.")))?;
    yaml::write(path, &value)
}

fn yml_files(dir: &Path) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = fs::read_dir(dir)
        .map(|entries| {
            entries
                .filter_map(Result::ok)
                .map(|e| e.path())
                .filter(|p| p.is_file() && p.extension().is_some_and(|x| x == "yml"))
                .collect()
        })
        .unwrap_or_default();
    out.sort();
    out
}

fn stem(path: &Path) -> String {
    path.file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default()
}

// --- Référentiel --------------------------------------------------------------------------

/// Tests du référentiel, dans l'ordre de l'arborescence, avec leurs étiquettes visibles (celles
/// de leurs dossiers comprises) et le numéro de leur version métier.
pub fn known_tests(root: &Path, products: &Products) -> Result<Vec<KnownTest>, CommandError> {
    Ok(read_known(root, products)?.0)
}

/// Le référentiel vu d'une version métier ([`Referential::known_for`]).
pub(super) fn known_for(
    root: &Path,
    products: &Products,
    version: &str,
) -> Result<Vec<KnownTest>, CommandError> {
    Referential::read(root, products)?.known_for(products, version)
}

/// Tests du référentiel lus une fois, et toutes leurs étiquettes, internes comprises.
pub(super) struct Referential {
    pub known: Vec<KnownTest>,
    pub tags: Vec<TestTag>,
}

impl Referential {
    pub fn read(root: &Path, products: &Products) -> Result<Self, CommandError> {
        let (known, tags) = read_known(root, products)?;
        Ok(Self { known, tags })
    }

    /// Vu d'une version métier : `applies` dit quels tests valent pour elle
    /// (`docs/plan-recette-courte.md`, R3).
    pub fn known_for(
        &self,
        products: &Products,
        version: &str,
    ) -> Result<Vec<KnownTest>, CommandError> {
        let mut known = self.known.clone();
        if products.version(version).is_some() {
            let applicable = versions::applicable(products, version, &self.tags)?;
            for test in &mut known {
                test.applies = applicable.contains(&test.path);
            }
        }
        Ok(known)
    }
}

fn read_known(
    root: &Path,
    products: &Products,
) -> Result<(Vec<KnownTest>, Vec<TestTag>), CommandError> {
    fn visit(
        root: &Path,
        products: &Products,
        nodes: &[TreeNode],
        inherited: &[String],
        out: &mut (Vec<KnownTest>, Vec<TestTag>),
    ) {
        for node in nodes {
            if let TreeNode::Folder {
                name,
                path,
                children,
                test,
                tags,
                ..
            } = node
            {
                let mut all = inherited.to_vec();
                all.extend(tags.iter().cloned());
                if *test {
                    let written = versions::test_tag(root, path, name);
                    out.0.push(KnownTest {
                        path: path.clone(),
                        name: name.clone(),
                        tags: all.clone(),
                        version: written
                            .version
                            .as_deref()
                            .and_then(|id| products.version(id))
                            .map(|(_, v)| v.number.clone()),
                        applies: true,
                    });
                    out.1.push(written);
                }
                visit(root, products, children, &all, out);
            }
        }
    }
    let mut out = (Vec::new(), Vec::new());
    visit(root, products, &tree::read(root)?, &[], &mut out);
    Ok(out)
}

fn test_name(known: &[KnownTest], path: &str) -> String {
    known.iter().find(|t| t.path == path).map_or_else(
        || path.rsplit('/').next().unwrap_or(path).to_owned(),
        |t| t.name.clone(),
    )
}

fn test_version(known: &[KnownTest], path: &str) -> Option<String> {
    known
        .iter()
        .find(|t| t.path == path)
        .and_then(|t| t.version.clone())
}

// --- Lecture --------------------------------------------------------------------------------

/// Ce qui est lu d'une validation : la validation, ses campagnes (identifiant, campagne) et les
/// fichiers illisibles.
pub(super) struct Loaded {
    pub validation: Validation,
    pub campaigns: Vec<(String, Campaign)>,
    pub problems: Vec<String>,
}

pub(super) fn load(root: &Path, version: &str) -> Result<Loaded, CommandError> {
    let dir = validation_dir(root, version)?;
    let file = dir.join(VALIDATION_FILE);
    if !file.exists() {
        return Err(not_found("Cette validation n'existe plus."));
    }
    let validation: Validation = read_yaml(root, &file)?;
    let mut campaigns = Vec::new();
    let mut problems = Vec::new();
    for path in yml_files(&dir) {
        if path.file_name().is_some_and(|n| n == VALIDATION_FILE) {
            continue;
        }
        match read_campaign(root, &path) {
            Ok(c) => campaigns.push((stem(&path), c)),
            Err(e) => problems.push(e.message),
        }
    }
    Ok(Loaded {
        validation,
        campaigns,
        problems,
    })
}

/// Exécutions d'une campagne, par environnement puis numéro.
pub(super) fn executions(
    root: &Path,
    version: &str,
    campaign: &str,
    problems: &mut Vec<String>,
) -> Vec<Execution> {
    let Ok(dir) = executions_dir(root, version, campaign) else {
        return Vec::new();
    };
    let mut out: Vec<Execution> = yml_files(&dir)
        .into_iter()
        .filter_map(|p| match read_yaml::<Execution>(root, &p) {
            Ok(e) => Some(e),
            Err(e) => {
                problems.push(e.message);
                None
            }
        })
        .collect();
    out.sort_by(|a, b| {
        a.environment
            .cmp(&b.environment)
            .then(a.number.cmp(&b.number))
    });
    out
}

pub fn read_plan(root: &Path, id: &str) -> Result<Plan, CommandError> {
    let file = plan_file(root, id)?;
    if !file.exists() {
        return Err(not_found("Ce plan de test n'existe plus."));
    }
    read_yaml(root, &file)
}

pub(super) fn plans(root: &Path, problems: &mut Vec<String>) -> Vec<(String, Plan)> {
    yml_files(&plans_dir(root))
        .into_iter()
        .filter_map(|p| match read_yaml::<Plan>(root, &p) {
            Ok(plan) => Some((stem(&p), plan)),
            Err(e) => {
                problems.push(e.message);
                None
            }
        })
        .collect()
}

// --- Vues -----------------------------------------------------------------------------------

/// Résultat d'une campagne sur un environnement (6.3-a) : dernière exécution.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EnvResult {
    pub environment: String,
    pub passed: usize,
    pub total: usize,
    /// Numéro de la dernière exécution ; `None` : jamais lancée ici.
    pub last: Option<u32>,
}

/// D'où viennent les tests d'une campagne (6.3-a : « d'après le plan « Smoke » »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum CampaignSource {
    /// Tout le référentiel, relu à chaque exécution.
    All,
    Hand,
    Plan {
        id: String,
        name: String,
    },
    Tags {
        tags: Vec<String>,
    },
}

/// Exclusions d'un environnement.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EnvCount {
    pub environment: String,
    pub count: usize,
}

/// Une campagne dans sa validation (6.3-a).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CampaignSummary {
    pub id: String,
    pub name: String,
    pub tests: usize,
    pub excluded: Vec<EnvCount>,
    pub source: CampaignSource,
    pub closed: bool,
    pub launched: bool,
    pub results: Vec<EnvResult>,
}

/// Case de « Tests réalisés » (6.3-a).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum MatrixCell {
    Passed,
    Failed,
    /// Prévu, pas encore exécuté.
    Planned,
    /// Exclu de cet environnement par toutes ses campagnes.
    Excluded,
}

/// Une ligne de « Tests réalisés pour … » : la dernière exécution sur chaque environnement,
/// toutes campagnes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct MatrixRow {
    pub path: String,
    pub name: String,
    pub version: Option<String>,
    pub cells: Vec<MatrixCell>,
}

/// Validation d'une version métier (6.3-a).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ValidationView {
    /// Identifiant de la version métier, qui identifie la validation.
    pub version: String,
    pub product: String,
    pub product_name: String,
    pub version_number: String,
    pub label: String,
    pub state: VersionState,
    pub due: String,
    pub validated: String,
    /// « commandes v2.4.0 ».
    pub contracts: Vec<String>,
    pub environments: Vec<String>,
    pub campaigns: Vec<CampaignSummary>,
    pub matrix: Vec<MatrixRow>,
    pub problems: Vec<String>,
}

/// Une validation dans la barre latérale.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ValidationSummary {
    pub version: String,
    pub product_name: String,
    pub version_number: String,
    pub state: VersionState,
    pub campaigns: Vec<NamedItem>,
}

/// Un élément nommé : campagne ou plan.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct NamedItem {
    pub id: String,
    pub name: String,
}

/// Un plan de test dans la barre latérale et les fenêtres.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct PlanSummary {
    pub id: String,
    pub name: String,
    pub tests: usize,
}

/// Section « Campagnes » : validations et plans de test.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ValidationsView {
    pub validations: Vec<ValidationSummary>,
    pub plans: Vec<PlanSummary>,
    pub problems: Vec<String>,
}

fn contracts_of(products: &Products, version: &str) -> Vec<String> {
    products
        .version(version)
        .map(|(_, v)| {
            v.contracts
                .iter()
                .map(|c| {
                    let name = c
                        .file
                        .rsplit('/')
                        .next()
                        .unwrap_or(&c.file)
                        .trim_end_matches(".yaml")
                        .trim_end_matches(".yml")
                        .trim_end_matches(".json")
                        .trim_end_matches(".wsdl");
                    // Un WSDL n'a pas de version : son nom seul.
                    match c.version.trim_start_matches('v') {
                        "" => name.to_owned(),
                        version => format!("{name} v{version}"),
                    }
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Exécutions de toutes les campagnes d'une version (matrice de couverture, 6.2-d) ; aucune sans
/// validation.
pub fn version_executions(root: &Path, version: &str) -> Vec<Execution> {
    let Ok(loaded) = load(root, version) else {
        return Vec::new();
    };
    let mut problems = Vec::new();
    loaded
        .campaigns
        .iter()
        .flat_map(|(id, _)| executions(root, version, id, &mut problems))
        .collect()
}

/// Environnements du projet, dans l'ordre de la chaîne.
pub fn environments(root: &Path) -> Vec<String> {
    crate::environment::list(root)
        .into_iter()
        .map(|e| e.name)
        .collect()
}

/// Versions métier qui ont un dossier de validation.
pub(super) fn validated_versions(root: &Path) -> Vec<String> {
    fs::read_dir(validations_dir(root))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.path().is_dir())
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .collect()
}

/// Section « Campagnes » (barre latérale).
pub fn validations(root: &Path, products: &Products) -> ValidationsView {
    let mut problems = Vec::new();
    let mut list = Vec::new();
    for version in validated_versions(root) {
        match load(root, &version) {
            Ok(loaded) => {
                problems.extend(loaded.problems);
                let (product_name, number, state, order) = products
                    .products
                    .iter()
                    .enumerate()
                    .find_map(|(pi, p)| {
                        p.versions.iter().position(|v| v.id == version).map(|vi| {
                            let v = &p.versions[vi];
                            (p.name.clone(), v.number.clone(), v.state, (pi, vi))
                        })
                    })
                    .unwrap_or((
                        loaded.validation.product.clone(),
                        version.clone(),
                        VersionState::Planned,
                        (usize::MAX, usize::MAX),
                    ));
                list.push((
                    order,
                    ValidationSummary {
                        version,
                        product_name,
                        version_number: number,
                        state,
                        campaigns: loaded
                            .campaigns
                            .into_iter()
                            .map(|(id, c)| NamedItem { id, name: c.name })
                            .collect(),
                    },
                ));
            }
            Err(e) if e.kind == CommandErrorKind::NotFound => {}
            Err(e) => problems.push(e.message),
        }
    }
    // La version la plus récente d'abord, dans l'ordre des produits (R2).
    list.sort_by(|a, b| a.0.0.cmp(&b.0.0).then(b.0.1.cmp(&a.0.1)));
    let known = known_tests(root, products).unwrap_or_default();
    let plans = plans(root, &mut problems)
        .into_iter()
        .map(|(id, p)| PlanSummary {
            id,
            tests: campaigns::plan_tests(&p, &known).len(),
            name: p.name,
        })
        .collect();
    ValidationsView {
        validations: list.into_iter().map(|(_, v)| v).collect(),
        plans,
        problems,
    }
}

fn last_on<'a>(execs: &'a [Execution], environment: &str) -> Option<&'a Execution> {
    execs
        .iter()
        .filter(|e| e.environment == environment)
        .max_by_key(|e| e.number)
}

fn env_results(
    envs: &[String],
    execs: &[Execution],
    played: impl Fn(&str) -> usize,
) -> Vec<EnvResult> {
    envs.iter()
        .map(|env| match last_on(execs, env) {
            Some(e) => EnvResult {
                environment: env.clone(),
                passed: e.passed(),
                total: e.tests.len(),
                last: Some(e.number),
            },
            None => EnvResult {
                environment: env.clone(),
                passed: 0,
                total: played(env),
                last: None,
            },
        })
        .collect()
}

fn source(campaign: &Campaign, plans: &[(String, Plan)]) -> CampaignSource {
    if let Some(id) = &campaign.plan {
        let name = plans
            .iter()
            .find(|(p, _)| p == id)
            .map_or_else(|| id.clone(), |(_, p)| p.name.clone());
        return CampaignSource::Plan {
            id: id.clone(),
            name,
        };
    }
    if campaign.is_whole() {
        return CampaignSource::All;
    }
    if !campaign.tags.is_empty() {
        return CampaignSource::Tags {
            tags: campaign.tags.clone(),
        };
    }
    CampaignSource::Hand
}

/// Validation d'une version (6.3-a).
pub fn validation(
    root: &Path,
    products: &Products,
    version: &str,
) -> Result<ValidationView, CommandError> {
    let loaded = load(root, version)?;
    let mut problems = loaded.problems;
    let envs = environments(root);
    let known = known_for(root, products, version)?;
    let all_plans = plans(root, &mut problems);
    let mut summaries = Vec::new();
    // Chemin → (environnement → (numéro d'exécution, résultat)), toutes campagnes ; puis
    // chemin → environnements où il est prévu.
    let mut latest: BTreeMap<String, BTreeMap<String, (String, TestOutcome)>> = BTreeMap::new();
    let mut planned: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for (id, campaign) in &loaded.campaigns {
        let plan = campaign
            .plan
            .as_ref()
            .and_then(|p| all_plans.iter().find(|(i, _)| i == p).map(|(_, p)| p));
        let (tests, _) = campaigns::campaign_tests(campaign, plan, &known);
        let execs = executions(root, version, id, &mut problems);
        for env in &envs {
            for t in campaigns::played_on(campaign, &tests, env) {
                let list = planned.entry(t).or_default();
                if !list.contains(env) {
                    list.push(env.clone());
                }
            }
        }
        for e in &execs {
            for t in &e.tests {
                if t.outcome == TestOutcome::NotRun {
                    continue;
                }
                let cell = latest.entry(t.path.clone()).or_default();
                let newer = cell
                    .get(&e.environment)
                    .is_none_or(|(stamp, _)| *stamp <= e.started);
                if newer {
                    cell.insert(e.environment.clone(), (e.started.clone(), t.outcome));
                }
            }
        }
        summaries.push(CampaignSummary {
            id: id.clone(),
            name: campaign.name.clone(),
            tests: tests.len(),
            excluded: envs
                .iter()
                .filter_map(|env| {
                    let n = tests.len() - campaigns::played_on(campaign, &tests, env).len();
                    (n > 0).then(|| EnvCount {
                        environment: env.clone(),
                        count: n,
                    })
                })
                .collect(),
            source: source(campaign, &all_plans),
            closed: campaign.closed,
            launched: !execs.is_empty(),
            results: env_results(&envs, &execs, |env| {
                campaigns::played_on(campaign, &tests, env).len()
            }),
        });
    }
    let matrix = known
        .iter()
        .filter(|t| planned.contains_key(&t.path) || latest.contains_key(&t.path))
        .map(|t| MatrixRow {
            path: t.path.clone(),
            name: t.name.clone(),
            version: t.version.clone(),
            cells: envs
                .iter()
                .map(|env| match latest.get(&t.path).and_then(|c| c.get(env)) {
                    Some((_, TestOutcome::Passed)) => MatrixCell::Passed,
                    Some(_) => MatrixCell::Failed,
                    None if planned.get(&t.path).is_some_and(|l| l.contains(env)) => {
                        MatrixCell::Planned
                    }
                    None => MatrixCell::Excluded,
                })
                .collect(),
        })
        .collect();
    let (product, v) = products
        .version(version)
        .ok_or_else(|| not_found("La version métier de cette validation n'existe plus."))?;
    Ok(ValidationView {
        version: version.to_owned(),
        product: product.id.clone(),
        product_name: product.name.clone(),
        version_number: v.number.clone(),
        label: v.label.clone(),
        state: v.state,
        due: v.due.clone(),
        validated: v.validated.clone(),
        contracts: contracts_of(products, version),
        environments: envs,
        campaigns: summaries,
        matrix,
        problems,
    })
}

/// Ce que couvrira une nouvelle validation (6.3-0).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ValidationProposal {
    pub product: String,
    pub version: String,
    pub in_force: usize,
    pub ended: usize,
    pub uncovered: usize,
    pub critical_uncovered: usize,
    /// Tests du référentiel dont la version métier est celle-ci.
    pub tests: usize,
    pub contracts: Vec<String>,
    /// Une validation existe déjà pour cette version.
    pub exists: bool,
}

/// « Nouvelle validation » (6.3-0) : ce que couvrira la validation de `version`.
pub fn proposal(
    root: &Path,
    products: &Products,
    coverage: &super::req_links::Coverage,
    version: &str,
) -> Result<ValidationProposal, CommandError> {
    let (product, v) = products
        .version(version)
        .ok_or_else(|| not_found("Cette version métier n'existe plus."))?;
    let first = product.versions.first().map(|f| f.id.as_str()) == Some(version);
    let tests = versions_of(root)?
        .into_iter()
        .filter(|tag| tag.as_deref() == Some(version) || (tag.is_none() && first))
        .count();
    Ok(ValidationProposal {
        product: product.id.clone(),
        version: version.to_owned(),
        in_force: coverage.in_force as usize,
        ended: coverage.excluded.len(),
        uncovered: coverage.uncovered as usize,
        critical_uncovered: coverage.critical_uncovered as usize,
        tests,
        contracts: contracts_of(products, &v.id),
        exists: has_validation(root, version),
    })
}

fn versions_of(root: &Path) -> Result<Vec<Option<String>>, CommandError> {
    Ok(super::versions::test_tags(root)?
        .into_iter()
        .map(|t| t.version)
        .collect())
}

/// Un test d'une campagne.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CampaignTest {
    pub path: String,
    pub name: String,
    pub version: Option<String>,
    /// Environnements dont il est exclu.
    pub excluded: Vec<String>,
}

/// Une exécution, résumée (6.3-c).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ExecutionSummary {
    pub number: u32,
    pub started: String,
    pub finished: String,
    pub passed: usize,
    pub total: usize,
    pub cancelled: bool,
}

/// Un test au fil des exécutions d'un environnement (6.3-c).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EvolutionRow {
    pub path: String,
    pub name: String,
    pub version: Option<String>,
    /// Un résultat par exécution, dans l'ordre ; `None` : pas dans cette exécution.
    pub results: Vec<Option<TestOutcome>>,
    pub evolution: Evolution,
    /// Exigences que le test couvre.
    pub covers: Vec<String>,
    /// Ses passages, le plus récent d'abord.
    pub history: Vec<HistoryPoint>,
    /// Pourquoi il échoue, tant que son dernier passage est un échec
    /// (`docs/plan-recette-courte.md`, R4).
    pub failure: Option<FailureRow>,
}

/// Une campagne (6.3-c) et ses exécutions sur `environment`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CampaignView {
    pub version: String,
    pub id: String,
    pub name: String,
    pub product_name: String,
    pub version_number: String,
    pub closed: bool,
    pub source: CampaignSource,
    pub tags: Vec<String>,
    pub tests: Vec<CampaignTest>,
    /// Tests choisis qui n'existent plus.
    pub missing: Vec<String>,
    pub contracts: Vec<String>,
    pub environments: Vec<String>,
    pub results: Vec<EnvResult>,
    pub environment: String,
    pub executions: Vec<ExecutionSummary>,
    /// Tests ayant changé au moins une fois, puis les stables.
    pub rows: Vec<EvolutionRow>,
}

struct CampaignData {
    validation: ValidationView,
    campaign: Campaign,
    tests: Vec<String>,
    missing: Vec<String>,
    known: Vec<KnownTest>,
    execs: Vec<Execution>,
    plans: Vec<(String, Plan)>,
}

fn campaign_data(
    root: &Path,
    products: &Products,
    version: &str,
    id: &str,
) -> Result<CampaignData, CommandError> {
    let validation = validation(root, products, version)?;
    let file = campaign_file(root, version, id)?;
    if !file.exists() {
        return Err(not_found("Cette campagne n'existe plus."));
    }
    let campaign = read_campaign(root, &file)?;
    let known = known_for(root, products, version)?;
    let mut problems = Vec::new();
    let plans = plans(root, &mut problems);
    let plan = campaign
        .plan
        .as_ref()
        .and_then(|p| plans.iter().find(|(i, _)| i == p).map(|(_, p)| p));
    let (tests, missing) = campaigns::campaign_tests(&campaign, plan, &known);
    let execs = executions(root, version, id, &mut problems);
    Ok(CampaignData {
        validation,
        campaign,
        tests,
        missing,
        known,
        execs,
        plans,
    })
}

/// Campagne (6.3-c) vue depuis `environment`.
pub fn campaign(
    root: &Path,
    products: &Products,
    version: &str,
    id: &str,
    environment: &str,
) -> Result<CampaignView, CommandError> {
    let d = campaign_data(root, products, version, id)?;
    let envs = d.validation.environments.clone();
    let mine: Vec<&Execution> = d
        .execs
        .iter()
        .filter(|e| e.environment == environment)
        .collect();
    let played = campaigns::played_on(&d.campaign, &d.tests, environment);
    // Tests de la campagne, puis ceux qui ont été joués et n'y sont plus.
    let mut paths = played.clone();
    for e in &mine {
        for t in &e.tests {
            if !paths.contains(&t.path) {
                paths.push(t.path.clone());
            }
        }
    }
    let project = failures::Known::read(root, version, Some(environment));
    let names = d
        .known
        .iter()
        .map(|t| (t.path.clone(), t.name.clone()))
        .collect();
    let unstable = super::dashboard::flaky(&mine, &names);
    let mut rows: Vec<EvolutionRow> = paths
        .iter()
        .map(|path| {
            let name = test_name(&d.known, path);
            // Son dernier passage : une exécution arrêtée avant lui ne dit rien de plus.
            let last = mine.iter().rev().find_map(|e| {
                e.tests
                    .iter()
                    .find(|t| &t.path == path && t.outcome != TestOutcome::NotRun)
                    .map(|t| (e.number, t))
            });
            let failure =
                last.filter(|(_, t)| t.outcome == TestOutcome::Failed)
                    .map(|(number, t)| {
                        let flaky = unstable.iter().any(|f| &f.path == path && !f.recurrent);
                        project.explain(root, &mine, number, t, name.clone(), flaky)
                    });
            EvolutionRow {
                path: path.clone(),
                name,
                version: test_version(&d.known, path),
                results: mine.iter().map(|e| e.outcome(path)).collect(),
                evolution: failures::evolution_of(&mine, path),
                covers: project.covers(path),
                history: failures::history(&mine, path),
                failure,
            }
        })
        .collect();
    rows.sort_by_key(|r| !r.evolution.changed());
    Ok(CampaignView {
        version: version.to_owned(),
        id: id.to_owned(),
        name: d.campaign.name.clone(),
        product_name: d.validation.product_name.clone(),
        version_number: d.validation.version_number.clone(),
        closed: d.campaign.closed,
        source: source(&d.campaign, &d.plans),
        tags: d.campaign.tags.clone(),
        tests: d
            .tests
            .iter()
            .map(|path| CampaignTest {
                path: path.clone(),
                name: test_name(&d.known, path),
                version: test_version(&d.known, path),
                excluded: d
                    .campaign
                    .excluded
                    .iter()
                    .filter(|(_, l)| l.contains(path))
                    .map(|(env, _)| env.clone())
                    .collect(),
            })
            .collect(),
        missing: d.missing.clone(),
        contracts: d.validation.contracts.clone(),
        results: env_results(&envs, &d.execs, |env| {
            campaigns::played_on(&d.campaign, &d.tests, env).len()
        }),
        environments: envs,
        environment: environment.to_owned(),
        executions: mine
            .iter()
            .map(|e| ExecutionSummary {
                number: e.number,
                started: e.started.clone(),
                finished: e.finished.clone(),
                passed: e.passed(),
                total: e.tests.len(),
                cancelled: e.cancelled,
            })
            .collect(),
        rows,
    })
}

/// Un test encore en échec au compte rendu.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ReportFailure {
    pub path: String,
    pub name: String,
    pub version: Option<String>,
    /// « E1 (toujours) », « E3 (régression) », « E2 ».
    pub since: String,
}

/// Un test corrigé pendant la campagne.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ReportFix {
    pub path: String,
    pub name: String,
    pub since: u32,
}

/// Compte rendu d'une campagne sur un environnement (6.3-d), généré depuis ses exécutions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CampaignReport {
    pub version: String,
    pub campaign_id: String,
    pub campaign: String,
    pub product_name: String,
    pub version_number: String,
    pub environment: String,
    pub contracts: Vec<String>,
    pub tests: usize,
    pub passed: usize,
    pub remaining: Vec<ReportFailure>,
    pub fixed: Vec<ReportFix>,
    pub executions: usize,
    pub from: Option<String>,
    pub to: Option<String>,
    pub verdict: Verdict,
    pub conclusion: String,
    /// Résultats de la validation sur chaque environnement (encart « Validation … »).
    pub results: Vec<EnvResult>,
    pub generated: String,
}

/// Compte rendu (6.3-d).
pub fn report(
    root: &Path,
    products: &Products,
    version: &str,
    id: &str,
    environment: &str,
    now: &str,
) -> Result<CampaignReport, CommandError> {
    let view = campaign(root, products, version, id, environment)?;
    let d = campaign_data(root, products, version, id)?;
    let last = d
        .execs
        .iter()
        .filter(|e| e.environment == environment)
        .max_by_key(|e| e.number);
    let mut remaining = Vec::new();
    let mut fixed = Vec::new();
    for row in &view.rows {
        match row.evolution {
            Evolution::AlwaysFailed => remaining.push(ReportFailure {
                path: row.path.clone(),
                name: row.name.clone(),
                version: row.version.clone(),
                since: format!(
                    "E{} (toujours)",
                    view.executions.first().map_or(1, |e| e.number)
                ),
            }),
            Evolution::Regressed { since } => remaining.push(ReportFailure {
                path: row.path.clone(),
                name: row.name.clone(),
                version: row.version.clone(),
                since: format!("E{since} (régression)"),
            }),
            Evolution::Failing { since } => remaining.push(ReportFailure {
                path: row.path.clone(),
                name: row.name.clone(),
                version: row.version.clone(),
                since: format!("E{since}"),
            }),
            Evolution::Fixed { since } => fixed.push(ReportFix {
                path: row.path.clone(),
                name: row.name.clone(),
                since,
            }),
            Evolution::Stable | Evolution::NotRun => {}
        }
    }
    let mine: Vec<&Execution> = d
        .execs
        .iter()
        .filter(|e| e.environment == environment)
        .collect();
    Ok(CampaignReport {
        version: version.to_owned(),
        campaign_id: id.to_owned(),
        campaign: view.name.clone(),
        product_name: view.product_name.clone(),
        version_number: view.version_number.clone(),
        environment: environment.to_owned(),
        contracts: view.contracts.clone(),
        tests: last.map_or(view.tests.len(), |e| e.tests.len()),
        passed: last.map_or(0, Execution::passed),
        remaining,
        fixed,
        executions: mine.len(),
        from: mine.first().map(|e| e.started.clone()),
        to: mine.last().map(|e| {
            if e.finished.is_empty() {
                e.started.clone()
            } else {
                e.finished.clone()
            }
        }),
        verdict: campaigns::verdict(last),
        conclusion: d
            .campaign
            .conclusions
            .get(environment)
            .cloned()
            .unwrap_or_default(),
        results: view.results,
        generated: now.to_owned(),
    })
}

// --- Écriture -------------------------------------------------------------------------------

/// Crée la validation de `version` (6.3-0).
pub fn create_validation(
    root: &Path,
    products: &Products,
    version: &str,
    today: &str,
) -> Result<(), CommandError> {
    let (product, _) = products
        .version(version)
        .ok_or_else(|| not_found("Cette version métier n'existe plus."))?;
    let file = validation_dir(root, version)?.join(VALIDATION_FILE);
    if file.exists() {
        return Err(CommandError::new(
            CommandErrorKind::NameTaken,
            "Cette version métier a déjà sa validation.",
        ));
    }
    write_yaml(
        &file,
        &Validation {
            format: FORMAT,
            product: product.id.clone(),
            version: version.to_owned(),
            created: today.to_owned(),
            decision_environment: None,
            criteria: None,
            decisions: Vec::new(),
        },
    )
}

/// Retire une validation et tout ce qu'elle contient ; `undo` remet chaque fichier.
pub fn delete_validation(root: &Path, version: &str, undo: &mut Undo) -> Result<(), CommandError> {
    let dir = validation_dir(root, version)?;
    if !dir.exists() {
        return Err(not_found("Cette validation n'existe plus."));
    }
    remove_tree(&dir, undo)
}

fn remove_tree(dir: &Path, undo: &mut Undo) -> Result<(), CommandError> {
    fn collect(dir: &Path, out: &mut Vec<PathBuf>) {
        if let Ok(entries) = fs::read_dir(dir) {
            for e in entries.filter_map(Result::ok) {
                let p = e.path();
                if p.is_dir() {
                    collect(&p, out);
                } else {
                    out.push(p);
                }
            }
        }
    }
    let mut files = Vec::new();
    collect(dir, &mut files);
    for f in &files {
        if let Ok(text) = fs::read_to_string(f) {
            undo.restored(f.clone(), text);
        }
    }
    undo.removed_dir(dir.to_path_buf());
    fs::remove_dir_all(dir).map_err(|e| CommandError::io("Suppression impossible", dir, &e))?;
    crate::watch::settle(dir);
    Ok(())
}

/// D'où partent les tests d'une nouvelle campagne (6.3-b bis, 4.9-c).
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum NewCampaignSource {
    /// « Tout le référentiel ».
    #[default]
    All,
    /// « Un plan de test ».
    Plan { id: String },
    /// « Par étiquettes ».
    Tags { tags: Vec<String> },
    /// « Comme une autre campagne » de la même validation.
    Campaign { id: String },
    /// « À la main », ou « Nouvelle campagne… » d'un test, d'un dossier ou d'une sélection
    /// (`docs/plan-glisser-partout.md`, GP8) : des tests, et des dossiers que la campagne suit.
    Tests { paths: Vec<String> },
}

/// Nouvelle campagne (6.3-b).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewCampaign {
    pub name: String,
    pub source: NewCampaignSource,
}

/// Le nom d'une campagne, propre et libre dans sa validation.
pub(super) fn free_campaign_name(
    campaigns: &[(String, Campaign)],
    name: &str,
) -> Result<String, CommandError> {
    let name = campaigns::clean_name(name, "la campagne")?;
    if campaigns
        .iter()
        .any(|(_, c)| c.name.to_lowercase() == name.to_lowercase())
    {
        return Err(CommandError::new(
            CommandErrorKind::NameTaken,
            format!("La campagne « {name} » existe déjà dans cette validation."),
        ));
    }
    Ok(name)
}

/// Ce que choisit une source, dans une campagne encore sans nom ; `known` : le référentiel vu de sa
/// version, `campaigns` : celles de la validation, dont une peut être reprise.
pub(super) fn selection(
    root: &Path,
    known: &[KnownTest],
    campaigns: &[(String, Campaign)],
    source: &NewCampaignSource,
) -> Result<Campaign, CommandError> {
    let mut campaign = Campaign::default();
    match source {
        NewCampaignSource::All => campaign.folders = vec![String::new()],
        NewCampaignSource::Plan { id } => {
            if id.is_empty() {
                return Err(invalid("Choisissez un plan de test."));
            }
            read_plan(root, id)?;
            campaign.plan = Some(id.clone());
        }
        NewCampaignSource::Tags { tags } => {
            let tags: Vec<String> = tags
                .iter()
                .map(|t| t.trim().trim_start_matches('#').to_owned())
                .filter(|t| !t.is_empty())
                .collect();
            if tags.is_empty() {
                return Err(invalid("Choisissez au moins une étiquette."));
            }
            campaign.tags = tags;
        }
        NewCampaignSource::Campaign { id } => {
            if id.is_empty() {
                return Err(invalid("Choisissez une campagne."));
            }
            let (_, other) = campaigns
                .iter()
                .find(|(i, _)| i == id)
                .ok_or_else(|| not_found("Cette campagne n'existe plus."))?;
            campaign.tests = other.tests.clone();
            campaign.tags = other.tags.clone();
            campaign.plan = other.plan.clone();
            campaign.folders = other.folders.clone();
            campaign.excluded = other.excluded.clone();
        }
        NewCampaignSource::Tests { paths } => {
            if paths.is_empty() {
                return Err(invalid("Choisissez au moins un test."));
            }
            (campaign.tests, campaign.folders) = super::selection::chosen(known, paths)?;
        }
    }
    campaign.format = campaign.needed_format();
    Ok(campaign)
}

/// Crée une campagne ; rend son identifiant.
pub fn create_campaign(
    root: &Path,
    version: &str,
    new: &NewCampaign,
) -> Result<String, CommandError> {
    let loaded = load(root, version)?;
    let name = free_campaign_name(&loaded.campaigns, &new.name)?;
    let known = known_for(root, &store::read(root)?, version)?;
    let campaign = Campaign {
        name: name.clone(),
        ..selection(root, &known, &loaded.campaigns, &new.source)?
    };
    let base = tree::slug(&name);
    let base = if base.is_empty() {
        "campagne".to_owned()
    } else {
        base
    };
    let mut id = base.clone();
    let mut n = 2;
    while id == "validation"
        || id == EXECUTIONS_DIR
        || loaded.campaigns.iter().any(|(i, _)| *i == id)
    {
        id = format!("{base}-{n}");
        n += 1;
    }
    write_yaml(&campaign_file(root, version, &id)?, &campaign)?;
    Ok(id)
}

/// Modification d'une campagne (6.3-c : « Modifier », « Clôturer » ; 6.3-d : conclusion).
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CampaignEdit {
    #[cfg_attr(feature = "ts", ts(optional))]
    pub name: Option<String>,
    /// Tests choisis à la main (la sélection par étiquettes ou par plan reste).
    #[cfg_attr(feature = "ts", ts(optional))]
    pub tests: Option<Vec<String>>,
    #[cfg_attr(feature = "ts", ts(optional))]
    pub tags: Option<Vec<String>>,
    /// Exclusions d'un environnement : remplace la liste de cet environnement.
    #[cfg_attr(feature = "ts", ts(optional))]
    pub excluded: Option<EnvExclusions>,
    #[cfg_attr(feature = "ts", ts(optional))]
    pub closed: Option<bool>,
    /// Conclusion du compte rendu sur un environnement.
    #[cfg_attr(feature = "ts", ts(optional))]
    pub conclusion: Option<EnvConclusion>,
    /// Retire un test choisi qui n'existe plus ; le reste de la sélection ne bouge pas
    /// (`docs/plan-recette-courte.md`, RE6).
    #[cfg_attr(feature = "ts", ts(optional))]
    pub drop: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EnvExclusions {
    pub environment: String,
    pub tests: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EnvConclusion {
    pub environment: String,
    pub text: String,
}

/// Applique une modification ; un fichier illisible n'est jamais réécrit (R1).
pub fn edit_campaign(
    root: &Path,
    version: &str,
    id: &str,
    edit: &CampaignEdit,
) -> Result<(), CommandError> {
    let file = campaign_file(root, version, id)?;
    if !file.exists() {
        return Err(not_found("Cette campagne n'existe plus."));
    }
    let mut campaign = read_campaign(root, &file)?;
    if let Some(name) = &edit.name {
        let mut others = load(root, version)?.campaigns;
        others.retain(|(other, _)| other != id);
        campaign.name = free_campaign_name(&others, name)?;
    }
    if let Some(tests) = &edit.tests {
        campaign.tests = tests.clone();
    }
    if let Some(tags) = &edit.tags {
        campaign.tags = tags.clone();
    }
    if let Some(ex) = &edit.excluded {
        if ex.tests.is_empty() {
            campaign.excluded.remove(&ex.environment);
        } else {
            campaign
                .excluded
                .insert(ex.environment.clone(), ex.tests.clone());
        }
    }
    if let Some(closed) = edit.closed {
        campaign.closed = closed;
    }
    if let Some(c) = &edit.conclusion {
        if c.text.trim().is_empty() {
            campaign.conclusions.remove(&c.environment);
        } else {
            campaign
                .conclusions
                .insert(c.environment.clone(), c.text.trim().to_owned());
        }
    }
    if let Some(path) = &edit.drop {
        campaign.tests.retain(|t| t != path);
        for tests in campaign.excluded.values_mut() {
            tests.retain(|t| t != path);
        }
        campaign.excluded.retain(|_, tests| !tests.is_empty());
    }
    campaign.format = campaign.needed_format();
    write_yaml(&file, &campaign)
}

/// Retire une campagne et ses exécutions ; `undo` les remet.
pub fn delete_campaign(
    root: &Path,
    version: &str,
    id: &str,
    undo: &mut Undo,
) -> Result<(), CommandError> {
    let file = campaign_file(root, version, id)?;
    let text = fs::read_to_string(&file).map_err(|_| not_found("Cette campagne n'existe plus."))?;
    let execs = executions_dir(root, version, id)?;
    if execs.exists() {
        remove_tree(&execs, undo)?;
    }
    undo.restored(file.clone(), text);
    fs::remove_file(&file).map_err(|e| CommandError::io("Suppression impossible", &file, &e))?;
    crate::watch::settle(&file);
    Ok(())
}

/// Refus de lancer une campagne qui n'a rien à jouer sur `environment`.
pub(super) fn nothing_to_play(environment: &str) -> CommandError {
    invalid(format!(
        "Aucun test de cette campagne n'est joué sur « {environment} »."
    ))
}

/// Tests à jouer pour lancer la campagne sur `environment` (6.3-c, « Lancer sur … »).
pub fn launch_tests(
    root: &Path,
    products: &Products,
    version: &str,
    id: &str,
    environment: &str,
) -> Result<Vec<String>, CommandError> {
    let d = campaign_data(root, products, version, id)?;
    if d.campaign.closed {
        return Err(invalid(
            "Cette campagne est clôturée : rouvrez-la pour la lancer.",
        ));
    }
    let played = campaigns::played_on(&d.campaign, &d.tests, environment);
    if played.is_empty() {
        return Err(nothing_to_play(environment));
    }
    Ok(played)
}

/// Numéro de la prochaine exécution sur `environment`.
pub fn next_number(root: &Path, version: &str, id: &str, environment: &str) -> u32 {
    let mut problems = Vec::new();
    executions(root, version, id, &mut problems)
        .iter()
        .filter(|e| e.environment == environment)
        .map(|e| e.number)
        .max()
        .unwrap_or(0)
        + 1
}

/// Écrit une exécution terminée (numérotée à l'écriture, R5) ; rend son numéro.
#[allow(clippy::too_many_arguments)]
pub fn record_execution(
    root: &Path,
    version: &str,
    id: &str,
    environment: &str,
    started: String,
    finished: String,
    cancelled: bool,
    tests: Vec<ExecutedTest>,
) -> Result<u32, CommandError> {
    // Campagne retirée pendant son exécution (« Annuler » de sa création) : rien à garder.
    if !campaign_file(root, version, id)?.exists() {
        return Err(not_found("Cette campagne n'existe plus."));
    }
    let number = next_number(root, version, id, environment);
    let env_slug = {
        let s = tree::slug(environment);
        if s.is_empty() {
            "environnement".to_owned()
        } else {
            s
        }
    };
    let file = executions_dir(root, version, id)?.join(format!("{env_slug}-E{number}.yml"));
    write_yaml(
        &file,
        &Execution {
            format: FORMAT,
            environment: environment.to_owned(),
            number,
            started,
            finished,
            cancelled,
            tests,
            by: super::author(),
        },
    )?;
    Ok(number)
}

/// TB4 : change à la main la catégorie d'un test en échec d'une exécution (6.7-d).
pub fn set_category(
    root: &Path,
    version: &str,
    campaign: &str,
    environment: &str,
    number: u32,
    path: &str,
    category: super::dashboard::FailureCategory,
) -> Result<(), CommandError> {
    let dir = executions_dir(root, version, campaign)?;
    for file in yml_files(&dir) {
        let Ok(mut e) = read_yaml::<Execution>(root, &file) else {
            continue;
        };
        if e.environment != environment || e.number != number {
            continue;
        }
        let Some(t) = e
            .tests
            .iter_mut()
            .find(|t| t.path == path && t.outcome == TestOutcome::Failed)
        else {
            return Err(not_found(
                "Ce test n'est pas en échec dans cette exécution.",
            ));
        };
        t.category = Some(category);
        t.recategorized = Some(true);
        return write_yaml(&file, &e);
    }
    Err(not_found("Cette exécution n'existe plus."))
}

// --- Plans de test --------------------------------------------------------------------------

/// Une campagne qui utilise un plan (6.3-e, « Utilisé par »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct PlanUse {
    pub version: String,
    pub campaign: String,
    pub title: String,
    pub results: Vec<EnvResult>,
}

/// Plan de test (6.3-e).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct PlanView {
    pub id: String,
    pub plan: Plan,
    /// Tests retenus, dans l'ordre du référentiel.
    pub tests: Vec<String>,
    pub used_by: Vec<PlanUse>,
}

/// Plan de test et les campagnes qui l'utilisent.
pub fn plan(root: &Path, products: &Products, id: &str) -> Result<PlanView, CommandError> {
    let plan = read_plan(root, id)?;
    let known = known_tests(root, products)?;
    let tests = campaigns::plan_tests(&plan, &known);
    let mut used_by = Vec::new();
    for v in validations(root, products).validations {
        for c in &v.campaigns {
            if let Ok(view) = campaign_data(root, products, &v.version, &c.id)
                && view.campaign.plan.as_deref() == Some(id)
            {
                let envs = view.validation.environments.clone();
                used_by.push(PlanUse {
                    version: v.version.clone(),
                    campaign: c.id.clone(),
                    title: format!("{} {} · {}", v.product_name, v.version_number, c.name),
                    results: env_results(&envs, &view.execs, |env| {
                        campaigns::played_on(&view.campaign, &view.tests, env).len()
                    }),
                });
            }
        }
    }
    Ok(PlanView {
        id: id.to_owned(),
        plan,
        tests,
        used_by,
    })
}

/// Crée (`id` nul) ou enregistre un plan de test ; rend son identifiant.
pub fn save_plan(root: &Path, id: Option<&str>, draft: &Plan) -> Result<String, CommandError> {
    let name = campaigns::clean_name(&draft.name, "le plan de test")?;
    let mut problems = Vec::new();
    let others = plans(root, &mut problems);
    if others
        .iter()
        .any(|(i, p)| Some(i.as_str()) != id && p.name.to_lowercase() == name.to_lowercase())
    {
        return Err(CommandError::new(
            CommandErrorKind::NameTaken,
            format!("Le plan de test « {name} » existe déjà."),
        ));
    }
    let id = match id {
        Some(id) => {
            read_plan(root, id)?;
            id.to_owned()
        }
        None => {
            let base = tree::slug(&name);
            let base = if base.is_empty() {
                "plan".to_owned()
            } else {
                base
            };
            let mut id = base.clone();
            let mut n = 2;
            while others.iter().any(|(i, _)| *i == id) {
                id = format!("{base}-{n}");
                n += 1;
            }
            id
        }
    };
    let plan = Plan {
        format: FORMAT,
        name,
        description: draft.description.trim().to_owned(),
        folders: draft.folders.clone(),
        tests: draft.tests.clone(),
    };
    write_yaml(&plan_file(root, &id)?, &plan)?;
    Ok(id)
}

/// Retire un plan de test ; `undo` le remet.
pub fn delete_plan(root: &Path, id: &str, undo: &mut Undo) -> Result<(), CommandError> {
    let file = plan_file(root, id)?;
    let text =
        fs::read_to_string(&file).map_err(|_| not_found("Ce plan de test n'existe plus."))?;
    undo.restored(file.clone(), text);
    fs::remove_file(&file).map_err(|e| CommandError::io("Suppression impossible", &file, &e))?;
    crate::watch::settle(&file);
    Ok(())
}
