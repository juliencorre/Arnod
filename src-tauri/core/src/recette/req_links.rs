//! Liens entre tests et exigences (`docs/plan-v7.md`, lot B2 : EX3, EX4 ; 6.2-b quinquies, 6.2-c,
//! 6.2-d). Un lien est une étiquette `exig:<ID>[#Cn]` du `folder.yml` du test (Q2) : « Couvre »
//! d'un test, test créé depuis une exigence ou un critère, couverture d'une version.

use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};

use super::campaigns::{Execution, TestOutcome};
use super::products::Products;
use super::req_files::{self, Scan};
use super::req_view::{self, Link, RequirementStatus, parse_link};
use super::requirements::{Criterion, Criticality, Requirement, RequirementKind};
use super::versions::{self, TestTag};
use super::{REQUIREMENT_TAG, VERSION_TAG};
use crate::error::{CommandError, CommandErrorKind};
use crate::request::file;
use crate::request::model::Method;
use crate::statuses::Statuses;
use crate::tree::{self, CreatedTest, TreeNode, undo::Undo};

/// Longueur au-delà de laquelle un nom de test proposé est coupé (au mot).
const NAME_LENGTH: usize = 60;
/// Exigences « À traiter en priorité » (6.2-d).
const MAX_PRIORITIES: usize = 6;

/// Dernier résultat d'un test : son verdict dans les statuts du poste
/// (`docs/plan-accueil-du-projet.md`, R1) ; jamais joué : aucun résultat.
pub fn test_result(test: &str, statuses: &Statuses) -> Option<bool> {
    statuses.get(test).map(|status| status.passed)
}

/// Une exigence que couvre un test (« Couvre », 6.2-c).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CoverLink {
    pub id: String,
    /// Intitulé ; `None` : l'exigence n'existe plus.
    pub title: Option<String>,
    /// Critères visés ; vide : l'exigence entière.
    pub criteria: Vec<String>,
    /// Elle a pris fin : le lien est à mettre à jour ou à retirer.
    pub ended: bool,
}

/// Une exigence proposée par « + Exigence » (6.2-c), et ceux de ses critères que le test ne couvre pas.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CoverCandidate {
    pub id: String,
    pub title: String,
    /// Version de création, en numéro (« v2 »).
    pub since: String,
    pub criteria: Vec<Criterion>,
}

/// « Couvre » d'un test (6.2-c).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TestCoverage {
    pub test: String,
    /// Produit et version métier du test (sa version écrite, sinon la première du produit).
    pub product: Option<String>,
    pub version: Option<String>,
    pub version_number: Option<String>,
    pub links: Vec<CoverLink>,
    /// Exigences du produit en vigueur dans la version du test, qu'il ne couvre pas encore.
    pub candidates: Vec<CoverCandidate>,
}

fn number_of(products: &Products, version: &str) -> String {
    products
        .version(version)
        .map_or_else(|| version.to_owned(), |(_, v)| v.number.clone())
}

/// Produit et version métier d'un test : sa version écrite, sinon la première version du seul
/// produit du projet.
fn test_version(products: &Products, written: Option<&str>) -> Option<(String, String)> {
    if let Some((product, version)) = written.and_then(|w| products.version(w)) {
        return Some((product.id.clone(), version.id.clone()));
    }
    match products.products.as_slice() {
        [only] => only
            .versions
            .first()
            .map(|v| (only.id.clone(), v.id.clone())),
        _ => None,
    }
}

fn grouped(links: &[Link]) -> BTreeMap<String, Vec<String>> {
    let mut by: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for link in links {
        let criteria = by.entry(link.requirement.clone()).or_default();
        if let Some(c) = &link.criterion
            && !criteria.contains(c)
        {
            criteria.push(c.clone());
        }
    }
    // Un lien entier l'emporte sur des critères.
    for (id, criteria) in &mut by {
        if links
            .iter()
            .any(|l| &l.requirement == id && l.criterion.is_none())
        {
            criteria.clear();
        }
    }
    by
}

fn not_a_test() -> CommandError {
    CommandError::new(
        CommandErrorKind::NotFound,
        "Ce test n'existe plus, ou ce dossier n'est pas un test.",
    )
}

fn test_of(root: &Path, test: &str) -> Result<TestTag, CommandError> {
    versions::test_tags(root)?
        .into_iter()
        .find(|t| t.path == test)
        .ok_or_else(not_a_test)
}

/// « Couvre » d'un test et les exigences qu'il peut couvrir (6.2-c).
pub fn test_coverage(
    root: &Path,
    products: &Products,
    test: &str,
) -> Result<TestCoverage, CommandError> {
    let tag = test_of(root, test)?;
    let scan = req_files::scan(root);
    let links: Vec<Link> = tag.tags.iter().filter_map(|t| parse_link(t)).collect();
    let by = grouped(&links);
    let at = test_version(products, tag.version.as_deref());
    let product = at.as_ref().and_then(|(p, _)| products.product(p).ok());
    // Couverte par un critère, une exigence reste proposée pour les autres, après celles qui n'ont rien.
    let left = |r: &Requirement| match by.get(&r.id) {
        None => Some(r.criteria.clone()),
        Some(covered) => {
            let mut left = r.criteria.clone();
            left.retain(|c| !covered.is_empty() && !covered.contains(&c.id));
            (!left.is_empty()).then_some(left)
        }
    };
    let mut candidates: Vec<CoverCandidate> = scan
        .entries
        .iter()
        .map(|e| &e.requirement)
        .filter(|r| match (&at, product) {
            (Some((p, v)), Some(product)) => &r.product == p && r.in_force(product, v),
            _ => !r.ended(),
        })
        .filter_map(|r| {
            Some(CoverCandidate {
                id: r.id.clone(),
                title: r.title.clone(),
                since: number_of(products, &r.since),
                criteria: left(r)?,
            })
        })
        .collect();
    candidates.sort_by_key(|c| by.contains_key(&c.id));
    let links = by
        .into_iter()
        .map(|(id, criteria)| {
            let found = scan.find(&id).map(|e| &e.requirement);
            CoverLink {
                title: found.map(|r| r.title.clone()),
                ended: found.is_some_and(|r| match (&at, product) {
                    (Some((_, v)), Some(product)) => !r.in_force(product, v),
                    _ => r.ended(),
                }),
                id,
                criteria,
            }
        })
        .collect();
    Ok(TestCoverage {
        test: tag.path,
        product: product.map(|p| p.name.clone()),
        version_number: at.as_ref().map(|(_, v)| number_of(products, v)),
        version: at.map(|(_, v)| v),
        links,
        candidates,
    })
}

/// Lie le test à `id` : l'exigence entière (`criteria` vide), ou ces critères en plus de ceux qu'il
/// couvre déjà ; `remove` retire tout lien vers elle. `undo` garde le `folder.yml` d'avant.
pub fn set_links(
    root: &Path,
    test: &str,
    id: &str,
    criteria: &[String],
    remove: bool,
    undo: &mut Undo,
) -> Result<(), CommandError> {
    let tag = test_of(root, test)?;
    if !remove {
        let requirement = req_files::find(root, id)?.requirement;
        if let Some(unknown) = criteria
            .iter()
            .find(|c| !requirement.criteria.iter().any(|k| &k.id == *c))
        {
            return Err(CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!("{id} n'a pas de critère {unknown}."),
            ));
        }
    }
    keep_folder_file(root, test, undo)?;
    let mut tags: Vec<String> = tag
        .tags
        .into_iter()
        .filter(|t| {
            let kept = !remove && !criteria.is_empty();
            kept || parse_link(t).is_none_or(|l| l.requirement != id)
        })
        .collect();
    if !remove && criteria.is_empty() {
        tags.push(format!("{REQUIREMENT_TAG}{id}"));
    } else if !remove {
        for criterion in criteria {
            if !is_linked(&tags, id, Some(criterion)) {
                tags.push(format!("{REQUIREMENT_TAG}{id}#{criterion}"));
            }
        }
    }
    tree::set_folder_tags_raw(root, test, &tags)
}

/// Un test dont les étiquettes sont `tags` est-il déjà lié à l'exigence `id`, ou couvre-t-il déjà son
/// critère ? Un lien à l'exigence entière vaut pour chacun de ses critères.
pub(super) fn is_linked(tags: &[String], id: &str, criterion: Option<&str>) -> bool {
    tags.iter().filter_map(|tag| parse_link(tag)).any(|link| {
        link.requirement == id
            && (criterion.is_none()
                || link.criterion.is_none()
                || link.criterion.as_deref() == criterion)
    })
}

/// Chacun de `tests` couvre l'exigence `id`, ou son critère, en plus de ce qu'il couvre déjà
/// (`docs/plan-glisser-partout.md`, GP3, R1). Rend ceux qui ont reçu le lien, sans ceux qui
/// l'avaient, et de quoi « Annuler » ; un refus n'écrit rien (R2).
pub fn cover(
    root: &Path,
    id: &str,
    criterion: Option<&str>,
    tests: &[String],
) -> Result<(Vec<String>, Undo), CommandError> {
    let invalid = |message: String| CommandError::new(CommandErrorKind::InvalidRequest, message);
    let requirement = req_files::find(root, id)?.requirement;
    if requirement.ended() {
        return Err(invalid(format!(
            "{id} est terminée : un test ne peut plus la couvrir."
        )));
    }
    if let Some(unknown) =
        criterion.filter(|c| !requirement.criteria.iter().any(|known| known.id == *c))
    {
        return Err(invalid(format!("{id} n'a pas de critère {unknown}.")));
    }
    let known = versions::test_tags(root)?;
    let mut linked: Vec<&TestTag> = Vec::new();
    for test in tests {
        let tag = known
            .iter()
            .find(|tag| &tag.path == test)
            .ok_or_else(not_a_test)?;
        if !is_linked(&tag.tags, id, criterion) && !linked.contains(&tag) {
            linked.push(tag);
        }
    }
    if linked.is_empty() {
        // Un test lié à un critère l'est à son exigence : un dépôt ne l'élargit pas à l'entière.
        let target = criterion.map_or_else(|| id.to_owned(), |c| format!("{id} · {c}"));
        let only = match tests {
            [path] => known.iter().find(|tag| &tag.path == path),
            _ => None,
        };
        return Err(invalid(match only {
            Some(test) => format!("« {} » est déjà lié à {target}.", test.name),
            None => format!("Ces tests sont déjà liés à {target}."),
        }));
    }
    let mut undo = Undo::default();
    let written = linked.iter().try_for_each(|test| {
        keep_folder_file(root, &test.path, &mut undo)?;
        let mut tags = test.tags.clone();
        tags.push(match criterion {
            Some(criterion) => format!("{REQUIREMENT_TAG}{id}#{criterion}"),
            None => format!("{REQUIREMENT_TAG}{id}"),
        });
        tree::set_folder_tags_raw(root, &test.path, &tags)
    });
    if let Err(error) = written {
        let _ = undo.apply();
        return Err(error);
    }
    Ok((linked.iter().map(|test| test.path.clone()).collect(), undo))
}

/// Retient le `folder.yml` du test avant de le modifier.
fn keep_folder_file(root: &Path, test: &str, undo: &mut Undo) -> Result<(), CommandError> {
    let file = tree::resolve(root, test)?.join(crate::opencollection::FOLDER_FILE);
    if let Ok(text) = std::fs::read_to_string(&file) {
        undo.restored(file, text);
    } else {
        undo.created(file);
    }
    Ok(())
}

/// Ce que propose « Créer un test » (6.2-b quinquies).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TestProposal {
    pub requirement: String,
    pub title: String,
    /// Nom proposé d'après le critère, sinon l'intitulé.
    pub name: String,
    pub criteria: Vec<TestProposalCriterion>,
    /// Critères cochés d'avance.
    pub checked: Vec<String>,
    /// Dossier proposé : celui où sont rangés le plus de tests de l'exigence.
    pub folder: String,
    /// Tests de l'exigence rangés dans le dossier proposé.
    pub folder_tests: u32,
    /// Dossiers où créer un test (ni test, ni dossier réservé) ; `""` : la racine.
    pub folders: Vec<String>,
    /// Version métier de l'exigence, en identifiant et en numéro.
    pub version: Option<String>,
    pub version_number: Option<String>,
    /// Endpoints concernés, proposés comme première étape.
    pub endpoints: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TestProposalCriterion {
    pub id: String,
    pub text: String,
    pub tests: u32,
}

/// Le test à créer (6.2-b quinquies).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct NewCoveringTest {
    pub name: String,
    pub folder: String,
    /// Critères couverts ; vide : l'exigence entière.
    pub criteria: Vec<String>,
    /// Première étape sur un endpoint concerné (« POST /payments ») ; `None` : étape vide.
    pub endpoint: Option<String>,
}

/// Coupe un nom proposé au dernier mot qui tient.
fn short_name(text: &str) -> String {
    let text = text.trim().trim_end_matches('.');
    if text.chars().count() <= NAME_LENGTH {
        return text.to_owned();
    }
    let mut out = String::new();
    for word in text.split_whitespace() {
        if out.chars().count() + word.chars().count() + 1 > NAME_LENGTH {
            break;
        }
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(word);
    }
    out.trim_end_matches([',', ';', ':']).to_owned()
}

fn parent(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(p, _)| p)
}

/// Dossiers où un test peut être créé : ni test, ni réservé.
fn folders(nodes: &[TreeNode], out: &mut Vec<String>) {
    for node in nodes {
        if let TreeNode::Folder {
            path,
            children,
            test,
            ..
        } = node
            && !*test
        {
            out.push(path.clone());
            folders(children, out);
        }
    }
}

/// « Créer un test » sur une exigence ou un critère (6.2-b quinquies).
pub fn propose_test(
    root: &Path,
    products: &Products,
    id: &str,
    criterion: Option<&str>,
) -> Result<TestProposal, CommandError> {
    let requirement = req_files::find(root, id)?.requirement;
    let all = req_view::test_links(root)?;
    let mine: Vec<(&TestTag, Vec<&Link>)> = all
        .iter()
        .filter_map(|(t, links)| {
            let l: Vec<&Link> = links.iter().filter(|l| l.requirement == id).collect();
            (!l.is_empty()).then_some((t, l))
        })
        .collect();
    let mut tally: BTreeMap<&str, u32> = BTreeMap::new();
    for (test, _) in &mine {
        *tally.entry(parent(&test.path)).or_default() += 1;
    }
    let mut list = Vec::new();
    folders(&tree::read(root)?, &mut list);
    let (folder, folder_tests) = tally
        .iter()
        .max_by_key(|(_, n)| **n)
        .map_or((String::new(), 0), |(f, n)| ((*f).to_owned(), *n));
    let text = criterion
        .and_then(|c| requirement.criteria.iter().find(|k| k.id == c))
        .map_or(requirement.title.as_str(), |k| k.text.as_str());
    let criteria = requirement
        .criteria
        .iter()
        .map(|c| TestProposalCriterion {
            id: c.id.clone(),
            text: c.text.clone(),
            tests: u32::try_from(
                mine.iter()
                    .filter(|(_, l)| l.iter().any(|l| l.criterion.as_deref() == Some(&c.id)))
                    .count(),
            )
            .unwrap_or(u32::MAX),
        })
        .collect();
    let version = products.version(&requirement.since).map(|(_, v)| v);
    Ok(TestProposal {
        requirement: requirement.id.clone(),
        title: requirement.title.clone(),
        name: short_name(text),
        criteria,
        checked: criterion
            .filter(|c| requirement.criteria.iter().any(|k| k.id == *c))
            .map(|c| vec![c.to_owned()])
            .unwrap_or_default(),
        folder,
        folder_tests,
        folders: list,
        version: version.map(|v| v.id.clone()),
        version_number: version.map(|v| v.number.clone()),
        endpoints: requirement.endpoints.clone(),
    })
}

/// Lit « POST /payments » : méthode et chemin.
fn endpoint(text: &str) -> Option<(Method, String)> {
    let (method, path) = text.trim().split_once(char::is_whitespace)?;
    let method = Method::from_name(&method.to_uppercase())?;
    let path = path.trim();
    let path = if path.starts_with('/') {
        path.to_owned()
    } else {
        format!("/{path}")
    };
    Some((method, path))
}

/// Crée le test, déjà lié à l'exigence et en sa version métier ; rend le test et son étape.
pub fn create_test(
    root: &Path,
    products: &Products,
    id: &str,
    new: &NewCoveringTest,
    undo: &mut Undo,
) -> Result<CreatedTest, CommandError> {
    let requirement = req_files::find(root, id)?.requirement;
    if let Some(unknown) = new
        .criteria
        .iter()
        .find(|c| !requirement.criteria.iter().any(|k| &k.id == *c))
    {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!("{id} n'a pas de critère {unknown}."),
        ));
    }
    let created = tree::create_test_named(root, &new.folder, Some(&new.name))?;
    undo.created_dir(tree::resolve(root, &created.folder)?);
    let mut tags = Vec::new();
    if products.version(&requirement.since).is_some() {
        tags.push(format!("{VERSION_TAG}{}", requirement.since));
    }
    if new.criteria.is_empty() {
        tags.push(format!("{REQUIREMENT_TAG}{id}"));
    } else {
        tags.extend(
            new.criteria
                .iter()
                .map(|c| format!("{REQUIREMENT_TAG}{id}#{c}")),
        );
    }
    tree::set_folder_tags_raw(root, &created.folder, &tags)?;
    if let Some((method, path)) = new.endpoint.as_deref().and_then(endpoint) {
        let step = tree::resolve(root, &created.step)?;
        let mut request = file::read(&step)?;
        request.method = method;
        request.url = format!("{{{{baseUrl}}}}{path}");
        file::write(&step, &request)?;
    }
    Ok(created)
}

/// Une exigence dans la couverture d'une version (6.2-d).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CoverageRow {
    pub id: String,
    pub title: String,
    #[serde(rename = "type")]
    pub kind: RequirementKind,
    pub criticality: Criticality,
    pub status: RequirementStatus,
    /// Tests qui la couvrent ; `failed` : au moins l'un est en échec à sa dernière exécution.
    pub tests: u32,
    pub failed: bool,
    /// Premier test en échec, pour « Voir l'échec ».
    pub failed_test: Option<String>,
    /// Anomalies ouvertes d'un test qui la couvre, ou qui la citent (6.6-d, IM4).
    pub anomalies: Vec<String>,
    /// Résultat sur chaque environnement de la chaîne (`Coverage.environments`, 6.2-d).
    pub cells: Vec<CoverageCell>,
    /// Ses tests ont tous réussi à la dernière exécution qui les a joués (6.2-d, « validées »).
    pub validated: bool,
}

/// Une case de la matrice de couverture : la dernière exécution terminée de l'environnement.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum CoverageCell {
    /// Tous ses tests joués ont réussi.
    Passed,
    /// Un de ses tests a échoué.
    Failed,
    /// Ses tests n'y ont pas été joués.
    NotRun,
    /// Aucun test ne la couvre.
    NoTest,
}

/// Couverture d'un type d'exigence (6.2-d, « Par type »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct KindCoverage {
    #[serde(rename = "type")]
    pub kind: RequirementKind,
    pub total: u32,
    pub covered: u32,
    pub failed: u32,
}

/// Couverture d'un produit dans une version métier (6.2-d) : les exigences en vigueur (R3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Coverage {
    pub product: String,
    pub product_name: String,
    pub version: String,
    pub version_number: String,
    pub in_force: u32,
    /// Couvertes, entièrement ou en partie.
    pub covered: u32,
    /// Couvertes, mais un test est en échec.
    pub failed: u32,
    pub uncovered: u32,
    pub critical_uncovered: u32,
    pub by_type: Vec<KindCoverage>,
    /// Non couvertes critiques ou hautes, puis en échec, par criticité.
    pub priorities: Vec<CoverageRow>,
    pub rows: Vec<CoverageRow>,
    /// Exigences du produit qui ne comptent pas (terminées avant, créées après).
    pub excluded: Vec<String>,
    /// Environnements de la matrice, dans l'ordre de la chaîne (6.2-d).
    pub environments: Vec<String>,
    /// Exigences validées : tous leurs tests réussis à la dernière exécution qui les a joués.
    pub validated: u32,
}

const KINDS: [RequirementKind; 4] = [
    RequirementKind::Business,
    RequirementKind::Security,
    RequirementKind::Operations,
    RequirementKind::Regulatory,
];

const fn rank(c: Criticality) -> u8 {
    match c {
        Criticality::Critical => 0,
        Criticality::High => 1,
        Criticality::Medium => 2,
        Criticality::Low => 3,
    }
}

fn coverage_row(r: &Requirement, all: &[(TestTag, Vec<Link>)], statuses: &Statuses) -> CoverageRow {
    let mine: Vec<(&TestTag, Vec<&Link>)> = all
        .iter()
        .filter_map(|(t, links)| {
            let l: Vec<&Link> = links.iter().filter(|l| l.requirement == r.id).collect();
            (!l.is_empty()).then_some((t, l))
        })
        .collect();
    let flat: Vec<&Link> = mine.iter().flat_map(|(_, l)| l.iter().copied()).collect();
    let failed_test = mine
        .iter()
        .find(|(t, _)| test_result(&t.path, statuses) == Some(false))
        .map(|(t, _)| t.path.clone());
    // Dans la couverture d'une version où elle est en vigueur, elle se lit sur ses tests.
    let mut open = r.clone();
    open.until = None;
    CoverageRow {
        id: r.id.clone(),
        title: r.title.clone(),
        kind: r.kind,
        criticality: r.criticality,
        status: req_view::status(&open, &flat),
        tests: u32::try_from(mine.len()).unwrap_or(u32::MAX),
        failed: failed_test.is_some(),
        failed_test,
        anomalies: Vec::new(),
        cells: Vec::new(),
        validated: false,
    }
}

fn count(n: usize) -> u32 {
    u32::try_from(n).unwrap_or(u32::MAX)
}

/// EX4 : couverture de `product` dans `version`.
pub fn coverage(
    scan: &Scan,
    all: &[(TestTag, Vec<Link>)],
    products: &Products,
    product: &str,
    version: &str,
    statuses: &Statuses,
) -> Result<Coverage, CommandError> {
    let p = products.product(product)?;
    let v = p.versions.iter().find(|v| v.id == version).ok_or_else(|| {
        CommandError::new(
            CommandErrorKind::NotFound,
            format!("{} n'a pas de version « {version} ».", p.name),
        )
    })?;
    let mut rows = Vec::new();
    let mut excluded = Vec::new();
    for entry in &scan.entries {
        let r = &entry.requirement;
        if r.product != p.id {
            continue;
        }
        if r.in_force(p, &v.id) {
            rows.push(coverage_row(r, all, statuses));
        } else {
            excluded.push(r.id.clone());
        }
    }
    rows.sort_by(|a, b| a.id.cmp(&b.id));
    let covered = |r: &CoverageRow| r.status != RequirementStatus::Uncovered;
    let by_type = KINDS
        .iter()
        .map(|&kind| {
            let of: Vec<&CoverageRow> = rows.iter().filter(|r| r.kind == kind).collect();
            KindCoverage {
                kind,
                total: count(of.len()),
                covered: count(of.iter().filter(|r| covered(r)).count()),
                failed: count(of.iter().filter(|r| r.failed).count()),
            }
        })
        .filter(|k| k.total > 0)
        .collect();
    let mut priorities: Vec<CoverageRow> = rows
        .iter()
        .filter(|r| {
            (r.status == RequirementStatus::Uncovered && rank(r.criticality) <= 1) || r.failed
        })
        .cloned()
        .collect();
    priorities.sort_by_key(|r| (r.failed, rank(r.criticality)));
    priorities.truncate(MAX_PRIORITIES);
    Ok(Coverage {
        product: p.id.clone(),
        product_name: p.name.clone(),
        version: v.id.clone(),
        version_number: v.number.clone(),
        in_force: count(rows.len()),
        covered: count(rows.iter().filter(|r| covered(r)).count()),
        failed: count(rows.iter().filter(|r| r.failed).count()),
        uncovered: count(
            rows.iter()
                .filter(|r| r.status == RequirementStatus::Uncovered)
                .count(),
        ),
        critical_uncovered: count(
            rows.iter()
                .filter(|r| {
                    r.status == RequirementStatus::Uncovered
                        && r.criticality == Criticality::Critical
                })
                .count(),
        ),
        by_type,
        priorities,
        rows,
        excluded,
        environments: Vec::new(),
        validated: 0,
    })
}

/// Case d'une exigence couverte par `tests` dans l'exécution `e`.
fn cell(e: &Execution, tests: &[&str]) -> CoverageCell {
    let played: Vec<TestOutcome> = e
        .tests
        .iter()
        .filter(|t| tests.contains(&t.path.as_str()))
        .map(|t| t.outcome)
        .collect();
    if played.contains(&TestOutcome::Failed) {
        CoverageCell::Failed
    } else if played.contains(&TestOutcome::Passed) {
        CoverageCell::Passed
    } else {
        CoverageCell::NotRun
    }
}

/// Matrice de couverture (6.2-d) : chaque exigence sur chaque environnement de la chaîne, d'après
/// les exécutions terminées des campagnes de la version (`executions`), et les exigences validées.
pub fn attach_matrix(
    coverage: &mut Coverage,
    environments: Vec<String>,
    executions: &[Execution],
    all: &[(TestTag, Vec<Link>)],
) {
    let done: Vec<&Execution> = executions
        .iter()
        .filter(|e| !e.finished.is_empty() && !e.cancelled)
        .collect();
    let latest = |env: &str| {
        done.iter()
            .filter(|e| e.environment == env)
            .max_by(|a, b| a.started.cmp(&b.started))
            .copied()
    };
    let fill = |row: &mut CoverageRow| {
        let tests: Vec<&str> = all
            .iter()
            .filter(|(_, links)| links.iter().any(|l| l.requirement == row.id))
            .map(|(t, _)| t.path.as_str())
            .collect();
        row.cells = environments
            .iter()
            .map(|env| match (tests.is_empty(), latest(env)) {
                (true, _) => CoverageCell::NoTest,
                (false, None) => CoverageCell::NotRun,
                (false, Some(e)) => cell(e, &tests),
            })
            .collect();
        let last = done
            .iter()
            .filter(|e| e.tests.iter().any(|t| tests.contains(&t.path.as_str())))
            .max_by(|a, b| a.started.cmp(&b.started));
        row.validated = last.is_some_and(|e| cell(e, &tests) == CoverageCell::Passed);
    };
    for row in coverage
        .rows
        .iter_mut()
        .chain(coverage.priorities.iter_mut())
    {
        fill(row);
    }
    coverage.validated = count(coverage.rows.iter().filter(|r| r.validated).count());
    coverage.environments = environments;
}

/// IM4 : anomalies ouvertes `open` sur les lignes de la couverture : celles d'un test qui couvre
/// l'exigence, ou qui la citent.
pub fn attach_anomalies(
    coverage: &mut Coverage,
    open: &[super::anomalies::Anomaly],
    all: &[(TestTag, Vec<Link>)],
) {
    for row in coverage
        .rows
        .iter_mut()
        .chain(coverage.priorities.iter_mut())
    {
        row.anomalies = open_for(&row.id, open, all);
    }
}

/// Anomalies ouvertes liées à l'exigence `id`, par identifiant.
pub fn open_for(
    id: &str,
    open: &[super::anomalies::Anomaly],
    all: &[(TestTag, Vec<Link>)],
) -> Vec<String> {
    let tests: Vec<&str> = all
        .iter()
        .filter(|(_, links)| links.iter().any(|l| l.requirement == id))
        .map(|(t, _)| t.path.as_str())
        .collect();
    let mut out: Vec<String> = open
        .iter()
        .filter(|a| {
            a.origin.requirement.as_deref() == Some(id)
                || a.origin.test.as_deref().is_some_and(|t| tests.contains(&t))
        })
        .map(|a| a.id.clone())
        .collect();
    out.sort();
    out.dedup();
    out
}

fn csv_cell(text: &str) -> String {
    if text.contains([';', '"', '\n']) {
        format!("\"{}\"", text.replace('"', "\"\""))
    } else {
        text.to_owned()
    }
}

/// « Exporter la couverture » : un CSV (séparateur `;`, lu tel quel par un tableur français).
pub fn coverage_csv(coverage: &Coverage) -> String {
    let mut out = String::from("Identifiant;Exigence;Type;Criticité;État;Tests;Dernier résultat\n");
    for r in &coverage.rows {
        let status = match r.status {
            RequirementStatus::Covered => "Couverte",
            RequirementStatus::Partial => "En partie",
            RequirementStatus::Uncovered => "Sans test",
            RequirementStatus::Ended => "Terminée",
        };
        let result = if r.failed {
            "En échec"
        } else if r.tests > 0 {
            "Sans échec"
        } else {
            ""
        };
        out.push_str(
            &[
                csv_cell(&r.id),
                csv_cell(&r.title),
                r.kind.label().to_owned(),
                r.criticality.label().to_owned(),
                status.to_owned(),
                r.tests.to_string(),
                result.to_owned(),
            ]
            .join(";"),
        );
        out.push('\n');
    }
    out
}
