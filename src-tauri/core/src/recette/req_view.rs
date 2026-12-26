//! Ce que l'interface montre des exigences (6.2-a à 6.2-b) : lignes du référentiel, détail d'une
//! exigence, tests qui la couvrent. Le lien d'un test à une exigence est une étiquette
//! `exig:<ID>` ou `exig:<ID>#C4` du test (Q2).

use std::fs;
use std::path::Path;

use serde::Serialize;

use super::REQUIREMENT_TAG;
use super::products::Products;
use super::req_files::{self, Entry, FileProblem, Scan};
use super::req_links;
use super::requirements::{self, Criticality, Requirement, RequirementKind};
use super::versions::{self, TestTag};
use crate::error::CommandError;
use crate::opencollection::FOLDER_FILE;
use crate::statuses::Statuses;
use crate::tree::{self, undo::Undo};

/// Un lien `exig:<ID>[#Cn]`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Link {
    pub requirement: String,
    pub criterion: Option<String>,
}

/// Lit une étiquette de lien ; `None` pour toute autre étiquette.
pub fn parse_link(tag: &str) -> Option<Link> {
    let rest = tag.strip_prefix(REQUIREMENT_TAG)?;
    let (requirement, criterion) = match rest.split_once('#') {
        Some((r, c)) => (r, Some(c.to_owned()).filter(|c| !c.is_empty())),
        None => (rest, None),
    };
    (!requirement.is_empty()).then(|| Link {
        requirement: requirement.to_owned(),
        criterion,
    })
}

/// État d'une exigence dans le référentiel (6.2-a, colonne « État »).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum RequirementStatus {
    /// Elle a une dernière version.
    Ended,
    /// Un test la couvre entière, ou chacun de ses critères a un test.
    Covered,
    /// Des tests couvrent une partie de ses critères.
    Partial,
    /// Aucun test.
    Uncovered,
}

/// Une ligne du référentiel (6.2-a, 6.2-a bis).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RequirementRow {
    pub id: String,
    pub title: String,
    /// Dossier relatif à `recette/exigences/`.
    pub folder: String,
    pub product: String,
    #[serde(rename = "type")]
    pub kind: RequirementKind,
    pub criticality: Criticality,
    pub since: String,
    pub until: Option<String>,
    /// Tests qui la couvrent (entière ou un critère).
    pub tests: u32,
    /// Au moins un de ces tests est en échec à sa dernière exécution.
    pub failed: bool,
    pub status: RequirementStatus,
}

/// Le référentiel d'un projet (barre latérale, 6.2-a).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RequirementsView {
    pub folders: Vec<String>,
    pub requirements: Vec<RequirementRow>,
    /// Fichiers illisibles (R1), jamais réécrits.
    pub problems: Vec<FileProblem>,
}

/// Un critère et le nombre de tests qui le visent (6.2-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CriterionCoverage {
    pub id: String,
    pub text: String,
    pub tests: u32,
}

/// Un test lié à l'exigence (6.2-b, « Tests qui la couvrent »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct LinkedTest {
    pub path: String,
    pub name: String,
    /// Critères visés ; vide : l'exigence entière.
    pub criteria: Vec<String>,
    /// Version métier du test (`version:`) ; `None` : la première du produit.
    pub version: Option<String>,
    /// Dernier résultat (ses requêtes jouées) ; `None` : jamais joué.
    pub result: Option<bool>,
    /// Exigences terminées qu'il couvre encore (6.2-b : « lié aussi à … , terminée »).
    pub ended_links: Vec<String>,
    /// Marqué à revoir (6.6-a, IM1).
    pub review: bool,
}

/// Une anomalie ouverte d'un test lié (6.6-a, « Anomalies ouvertes », IM4).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct LinkedAnomaly {
    pub id: String,
    pub title: String,
    pub severity: super::anomalies::Severity,
    pub status: super::anomalies::AnomalyStatus,
    /// Test d'origine (son nom), s'il y en a un.
    pub test: Option<String>,
}

/// Une exigence ouverte (6.2-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RequirementDetail {
    pub requirement: Requirement,
    pub folder: String,
    /// Fichier, relatif au projet.
    pub file: String,
    pub status: RequirementStatus,
    pub criteria: Vec<CriterionCoverage>,
    pub tests: Vec<LinkedTest>,
    /// L'exigence qu'elle remplace, celle qui la remplace.
    pub replaces: Option<RequirementRow>,
    pub replaced_by: Option<RequirementRow>,
    /// Version proposée pour la terminer (6.2-b quater).
    pub suggested_end: Option<String>,
    /// Tests réussis à leur dernière exécution ; `failed` : au moins un en échec.
    pub passed: u32,
    pub failed: bool,
    /// Dernière modification qui a marqué ses tests à revoir, tant qu'il en reste (6.6-a).
    pub review: Option<super::review::Cause>,
    /// Anomalies ouvertes de ses tests, ou qui la citent (IM4).
    pub anomalies: Vec<LinkedAnomaly>,
}

/// Liens des tests du projet, par test.
pub fn test_links(root: &Path) -> Result<Vec<(TestTag, Vec<Link>)>, CommandError> {
    Ok(versions::test_tags(root)?
        .into_iter()
        .map(|test| {
            let links = test.tags.iter().filter_map(|t| parse_link(t)).collect();
            (test, links)
        })
        .collect())
}

/// État d'une exigence d'après les liens qui la visent.
pub fn status(requirement: &Requirement, links: &[&Link]) -> RequirementStatus {
    if requirement.ended() {
        return RequirementStatus::Ended;
    }
    if links.is_empty() {
        return RequirementStatus::Uncovered;
    }
    let whole = links.iter().any(|l| l.criterion.is_none());
    let all = !requirement.criteria.is_empty()
        && requirement
            .criteria
            .iter()
            .all(|c| links.iter().any(|l| l.criterion.as_deref() == Some(&c.id)));
    if whole || all {
        RequirementStatus::Covered
    } else {
        RequirementStatus::Partial
    }
}

fn links_of<'a>(all: &'a [(TestTag, Vec<Link>)], id: &str) -> Vec<(&'a TestTag, Vec<&'a Link>)> {
    all.iter()
        .filter_map(|(test, links)| {
            let mine: Vec<&Link> = links.iter().filter(|l| l.requirement == id).collect();
            (!mine.is_empty()).then_some((test, mine))
        })
        .collect()
}

fn row(entry: &Entry, all: &[(TestTag, Vec<Link>)], statuses: &Statuses) -> RequirementRow {
    let r = &entry.requirement;
    let tests = links_of(all, &r.id);
    let flat: Vec<&Link> = tests.iter().flat_map(|(_, l)| l.iter().copied()).collect();
    RequirementRow {
        id: r.id.clone(),
        title: r.title.clone(),
        folder: entry.folder.clone(),
        product: r.product.clone(),
        kind: r.kind,
        criticality: r.criticality,
        since: r.since.clone(),
        until: r.until.clone(),
        tests: u32::try_from(tests.len()).unwrap_or(u32::MAX),
        failed: tests
            .iter()
            .any(|(test, _)| req_links::test_result(&test.path, statuses) == Some(false)),
        status: status(r, &flat),
    }
}

/// Le référentiel ; les tests sont lus une fois pour compter les liens. `statuses` : la dernière
/// exécution de chaque test sur le poste.
pub fn view(root: &Path, statuses: &Statuses) -> RequirementsView {
    let scan = req_files::scan(root);
    let links = test_links(root).unwrap_or_default();
    view_of(&scan, &links, statuses)
}

pub fn view_of(
    scan: &Scan,
    links: &[(TestTag, Vec<Link>)],
    statuses: &Statuses,
) -> RequirementsView {
    RequirementsView {
        folders: scan.folders.clone(),
        requirements: scan
            .entries
            .iter()
            .map(|e| row(e, links, statuses))
            .collect(),
        problems: scan.problems.clone(),
    }
}

/// Détail d'une exigence (6.2-b).
pub fn detail(
    root: &Path,
    products: &Products,
    id: &str,
    statuses: &Statuses,
) -> Result<RequirementDetail, CommandError> {
    let scan = req_files::scan(root);
    let entry = match scan.find(id) {
        Some(entry) => entry.clone(),
        None => req_files::find(root, id)?,
    };
    let all = test_links(root).unwrap_or_default();
    let mine = links_of(&all, id);
    let flat: Vec<&Link> = mine.iter().flat_map(|(_, l)| l.iter().copied()).collect();
    let r = &entry.requirement;
    let criteria = r
        .criteria
        .iter()
        .map(|c| CriterionCoverage {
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
    let ended_ids: Vec<&str> = scan
        .entries
        .iter()
        .filter(|e| e.requirement.ended() && e.requirement.id != id)
        .map(|e| e.requirement.id.as_str())
        .collect();
    let marked = super::review::view_or_empty(root);
    let tests: Vec<LinkedTest> = mine
        .iter()
        .map(|(test, links)| {
            let mut ended_links: Vec<String> = all
                .iter()
                .find(|(t, _)| t.path == test.path)
                .map(|(_, l)| {
                    l.iter()
                        .filter(|l| ended_ids.contains(&l.requirement.as_str()))
                        .map(|l| l.requirement.clone())
                        .collect()
                })
                .unwrap_or_default();
            ended_links.dedup();
            LinkedTest {
                path: test.path.clone(),
                name: test.name.clone(),
                criteria: links.iter().filter_map(|l| l.criterion.clone()).collect(),
                version: test.version.clone(),
                result: req_links::test_result(&test.path, statuses),
                ended_links,
                review: marked.tests.contains(&test.path),
            }
        })
        .collect();
    let passed =
        u32::try_from(tests.iter().filter(|t| t.result == Some(true)).count()).unwrap_or(u32::MAX);
    let failed = tests.iter().any(|t| t.result == Some(false));
    let related = |other: &Option<String>| {
        other
            .as_deref()
            .and_then(|o| scan.find(o))
            .map(|e| row(e, &all, statuses))
    };
    let suggested_end = products
        .product(&r.product)
        .ok()
        .and_then(|p| requirements::suggested_end(p, r));
    Ok(RequirementDetail {
        requirement: r.clone(),
        folder: entry.folder.clone(),
        file: tree::relative_path(root, &entry.file),
        status: status(r, &flat),
        criteria,
        tests,
        replaces: related(&r.replaces),
        replaced_by: related(&r.replaced_by),
        suggested_end,
        passed,
        failed,
        review: marked
            .causes
            .iter()
            .find(|c| c.kind == super::review::CauseKind::Requirement && c.subject == id)
            .cloned(),
        anomalies: anomalies_of(root, id, &all),
    })
}

fn anomalies_of(root: &Path, id: &str, all: &[(TestTag, Vec<Link>)]) -> Vec<LinkedAnomaly> {
    let open = super::ano_files::open_all(root);
    let ids = req_links::open_for(id, &open, all);
    open.into_iter()
        .filter(|a| ids.contains(&a.id))
        .map(|a| LinkedAnomaly {
            test: a.origin.test.as_ref().map(|_| a.origin.name.clone()),
            id: a.id,
            title: a.title,
            severity: a.severity,
            status: a.status,
        })
        .collect()
}

/// Retire les liens des tests vers `id` (« Supprimer définitivement », 6.2-b quater) ; `undo`
/// garde chaque `folder.yml` touché. Rend le nombre de tests touchés.
pub fn remove_links(root: &Path, id: &str, undo: &mut Undo) -> Result<usize, CommandError> {
    let mut touched = 0;
    for (test, links) in test_links(root)? {
        if !links.iter().any(|l| l.requirement == id) {
            continue;
        }
        let file = tree::resolve(root, &test.path)?.join(FOLDER_FILE);
        if let Ok(text) = fs::read_to_string(&file) {
            undo.restored(file, text);
        }
        let tags: Vec<String> = test
            .tags
            .into_iter()
            .filter(|t| parse_link(t).is_none_or(|l| l.requirement != id))
            .collect();
        tree::set_folder_tags_raw(root, &test.path, &tags)?;
        touched += 1;
    }
    Ok(touched)
}
