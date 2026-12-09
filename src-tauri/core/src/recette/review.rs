//! Analyse d'impact (`docs/plan-v8.md`, lot C : IM1 à IM3, R7, R8 ; 6.6-a à 6.6-e). Une exigence
//! modifiée ou un contrat qui change de version marque des tests « à revoir » dans
//! `recette/a-revoir.yml`, avec la cause et la raison de chacun. Un test marqué continue de
//! s'exécuter ; le repère se lève par « Toujours valable » ou par une modification du test
//! enregistrée dans Arnod (R7).

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::RECETTE_DIR;
use super::camp_files;
use super::campaigns::FORMAT;
use super::req_view;
use super::requirements::{Change, Requirement};
use crate::contract::compare::{ChangeKind, Comparison};
use crate::error::CommandError;
use crate::tree::undo::Undo;

/// Fichier des tests à revoir, dans `recette/`.
pub const REVIEW_FILE: &str = "a-revoir.yml";

/// D'où vient le repère.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ReviewCauseKind"))]
#[serde(rename_all = "camelCase")]
pub enum CauseKind {
    Requirement,
    Contract,
}

/// Un test marqué par une cause, et pourquoi (6.6-e, colonne « Raison »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ReviewTest"))]
#[serde(rename_all = "camelCase")]
pub struct MarkedTest {
    /// Dossier du test, relatif au projet.
    pub path: String,
    pub name: String,
    pub reason: String,
    /// Opération appelée (`POST /orders`), pour un contrat.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub endpoint: Option<String>,
}

/// Une cause : une exigence modifiée ou un contrat comparé (6.6-e, un groupe).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ReviewCause"))]
#[serde(rename_all = "camelCase")]
pub struct Cause {
    /// `R1`, `R2`… jamais repris.
    pub id: String,
    pub kind: CauseKind,
    /// Identifiant de l'exigence, ou fichier du contrat (`contracts/commandes.yaml`).
    pub subject: String,
    /// Titre de l'exigence, ou du contrat.
    pub title: String,
    /// Ce qui a changé, en une ligne.
    pub summary: String,
    /// `AAAA-MM-JJTHH:MM` (UTC).
    pub at: String,
    pub by: String,
    /// Exigence : ce qui a changé, critère par critère.
    #[serde(default)]
    pub changes: Vec<Change>,
    /// Exigence : son texte d'avant (« Voir l'ancienne version »).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub previous: Option<Requirement>,
    /// Contrat : les deux versions comparées (6.6-c).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub comparison: Option<Comparison>,
    pub tests: Vec<MarkedTest>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReviewFile {
    #[serde(default)]
    format: u32,
    /// Dernier numéro de cause donné.
    #[serde(default)]
    last: u32,
    #[serde(default)]
    causes: Vec<Cause>,
}

/// Ce que montre l'interface (6.6-e et repères ⟲).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ReviewView {
    /// Les causes qui marquent encore un test, la plus récente d'abord.
    pub causes: Vec<Cause>,
    /// Tests marqués, sans doublon, dans l'ordre des causes.
    pub tests: Vec<String>,
    /// Dernière comparaison de chaque contrat, même sans test à revoir (6.6-c).
    pub contracts: Vec<Cause>,
}

fn file_path(root: &Path) -> PathBuf {
    root.join(RECETTE_DIR).join(REVIEW_FILE)
}

fn read(root: &Path) -> Result<ReviewFile, CommandError> {
    let path = file_path(root);
    if !path.exists() {
        return Ok(ReviewFile::default());
    }
    camp_files::read_yaml(root, &path)
}

/// Écrit le fichier, en gardant l'ancien texte dans `undo`.
fn write(root: &Path, file: &ReviewFile, undo: Option<&mut Undo>) -> Result<(), CommandError> {
    let path = file_path(root);
    if let Some(undo) = undo {
        match fs::read_to_string(&path) {
            Ok(text) => undo.restored(path.clone(), text),
            Err(_) => undo.created(path.clone()),
        }
    }
    let mut file = file.clone();
    file.format = FORMAT;
    camp_files::write_yaml(&path, &file)
}

/// Tests à revoir du projet (un fichier illisible : une erreur, jamais réécrit).
pub fn view(root: &Path) -> Result<ReviewView, CommandError> {
    let file = read(root)?;
    let mut contracts: Vec<Cause> = Vec::new();
    for c in file.causes.iter().rev() {
        if c.kind == CauseKind::Contract && !contracts.iter().any(|k| k.subject == c.subject) {
            contracts.push(c.clone());
        }
    }
    let mut causes: Vec<Cause> = file
        .causes
        .into_iter()
        .filter(|c| !c.tests.is_empty())
        .collect();
    causes.reverse();
    let mut tests: Vec<String> = Vec::new();
    for t in causes.iter().flat_map(|c| &c.tests) {
        if !tests.contains(&t.path) {
            tests.push(t.path.clone());
        }
    }
    Ok(ReviewView {
        causes,
        tests,
        contracts,
    })
}

/// Lit la vue, vide si le fichier manque ou ne se lit pas (barre latérale, fiche d'exigence).
pub fn view_or_empty(root: &Path) -> ReviewView {
    view(root).unwrap_or_default()
}

/// Écrit une cause ; une exigence sans test ne laisse rien, un contrat garde sa comparaison
/// (6.6-c). Les causes vidées du même sujet s'en vont.
fn add(root: &Path, mut cause: Cause) -> Result<Option<Cause>, CommandError> {
    if cause.tests.is_empty() && cause.kind == CauseKind::Requirement {
        return Ok(None);
    }
    let mut file = read(root)?;
    file.causes
        .retain(|c| !(c.subject == cause.subject && c.tests.is_empty()));
    file.last += 1;
    cause.id = format!("R{}", file.last);
    file.causes.push(cause.clone());
    write(root, &file, None)?;
    Ok(Some(cause))
}

fn name_of(path: &str) -> String {
    path.rsplit('/').next().unwrap_or(path).to_owned()
}

/// `C2`, pas « Criticité ».
fn is_criterion(what: &str) -> bool {
    what.strip_prefix('C')
        .is_some_and(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()))
}

/// Résumé des changements d'une exigence (« C2 modifié, criticité Haute → Critique »).
pub fn requirement_summary(changes: &[Change]) -> String {
    changes
        .iter()
        .map(|c| {
            let criterion = is_criterion(&c.what);
            match (criterion, c.before.is_empty(), c.after.is_empty()) {
                (true, true, _) => format!("{} ajouté", c.what),
                (true, _, true) => format!("{} retiré", c.what),
                (true, _, _) => format!("{} modifié", c.what),
                (false, _, _) => format!(
                    "{} {} → {}",
                    c.what.to_lowercase(),
                    c.before.to_lowercase(),
                    c.after.to_lowercase()
                ),
            }
        })
        .collect::<Vec<_>>()
        .join(", ")
}

/// IM1 : l'exigence `after` (avant : `before`) a changé de sens sans être remplacée ; les tests
/// qui la couvrent sont à revoir. Rend la cause écrite, `None` si aucun test ne la couvre.
pub fn mark_requirement(
    root: &Path,
    before: &Requirement,
    after: &Requirement,
    changes: Vec<Change>,
    at: String,
) -> Result<Option<Cause>, CommandError> {
    if changes.is_empty() {
        return Ok(None);
    }
    let changed: Vec<&str> = changes
        .iter()
        .filter(|c| is_criterion(&c.what))
        .map(|c| c.what.as_str())
        .collect();
    let tests = req_view::test_links(root)?
        .into_iter()
        .filter_map(|(test, links)| {
            let mine: Vec<_> = links.iter().filter(|l| l.requirement == after.id).collect();
            if mine.is_empty() {
                return None;
            }
            let aimed: Vec<&str> = mine
                .iter()
                .filter_map(|l| l.criterion.as_deref())
                .filter(|c| changed.contains(c))
                .collect();
            let reason = if aimed.is_empty() {
                format!("{} modifiée", after.id)
            } else {
                format!("{} {} modifié", after.id, aimed.join(", "))
            };
            Some(MarkedTest {
                path: test.path,
                name: test.name,
                reason,
                endpoint: None,
            })
        })
        .collect();
    add(
        root,
        Cause {
            id: String::new(),
            kind: CauseKind::Requirement,
            subject: after.id.clone(),
            title: after.title.clone(),
            summary: requirement_summary(&changes),
            at,
            by: super::author(),
            changes,
            previous: Some(before.clone()),
            comparison: None,
            tests,
        },
    )
}

/// IM2 : le contrat `subject` (`title`) passe d'une version à l'autre ; les tests qui appellent
/// un endpoint modifié ou retiré sont à revoir. `calling` : tests et opération appelée, tirés de
/// l'arborescence (`tree::transfer::tests_calling`).
pub fn mark_contract(
    root: &Path,
    subject: &str,
    title: &str,
    comparison: Comparison,
    calling: &[(String, String)],
    at: String,
) -> Result<Option<Cause>, CommandError> {
    let tests: Vec<MarkedTest> = calling
        .iter()
        .filter_map(|(path, key)| {
            let e = comparison.endpoints.iter().find(|e| &e.key == key)?;
            let reason = match e.kind {
                ChangeKind::Removed => format!("{key} retiré en v{}", comparison.current),
                ChangeKind::Added => return None,
                ChangeKind::Modified => e
                    .details
                    .first()
                    .map_or_else(|| format!("{key} modifié"), |d| format!("{key} : {d}")),
            };
            Some(MarkedTest {
                path: path.clone(),
                name: name_of(path),
                reason,
                endpoint: Some(key.clone()),
            })
        })
        .collect();
    let summary = format!("v{} · {}", comparison.current, comparison.summary());
    add(
        root,
        Cause {
            id: String::new(),
            kind: CauseKind::Contract,
            subject: subject.to_owned(),
            title: title.to_owned(),
            summary,
            at,
            by: super::author(),
            changes: Vec::new(),
            previous: None,
            comparison: Some(comparison),
            tests,
        },
    )
}

/// Q6 : un contrat enregistré dans Arnod dont `info.version` change est comparé à son texte
/// d'avant (`before`) ; rend la cause écrite. Rien si l'un des deux textes n'est pas un contrat
/// lisible, ou si la version ne change pas.
pub fn contract_saved(
    root: &Path,
    path: &str,
    before: Option<&str>,
    after: &str,
) -> Result<Option<Cause>, CommandError> {
    use crate::contract::{compare, parse};
    let Some(Ok(old)) = before.map(parse::load) else {
        return Ok(None);
    };
    let Ok(new) = parse::load(after) else {
        return Ok(None);
    };
    if old.version == new.version || new.version.trim().is_empty() {
        return Ok(None);
    }
    let comparison = compare::compare(&old, &new);
    let keys: Vec<String> = comparison
        .endpoints
        .iter()
        .filter(|e| e.kind != ChangeKind::Added)
        .map(|e| e.key.clone())
        .collect();
    let calling = if keys.is_empty() {
        Vec::new()
    } else {
        crate::tree::transfer::tests_calling(root, &keys)?
    };
    let at = super::campaigns::stamp(crate::workbench::now_ms());
    mark_contract(root, path, &new.title, comparison, &calling, at)
}

/// Le test `test` couvre-t-il le chemin `path` (le test lui-même ou une de ses étapes) ?
fn covers(test: &str, path: &str) -> bool {
    path == test
        || path
            .strip_prefix(test)
            .is_some_and(|rest| rest.starts_with('/'))
}

/// Retire les tests choisis de toutes les causes ; rend le nombre de tests levés.
fn lift_where(
    root: &Path,
    undo: Option<&mut Undo>,
    lifted: impl Fn(&str) -> bool,
) -> Result<usize, CommandError> {
    if !file_path(root).exists() {
        return Ok(0);
    }
    let mut file = read(root)?;
    let mut count = 0;
    for cause in &mut file.causes {
        let before = cause.tests.len();
        cause.tests.retain(|t| !lifted(&t.path));
        count += before - cause.tests.len();
    }
    if count == 0 {
        return Ok(0);
    }
    file.causes
        .retain(|c| !c.tests.is_empty() || c.kind == CauseKind::Contract);
    write(root, &file, undo)?;
    Ok(count)
}

/// IM3 : « Toujours valable » (un test ou la sélection) ; `undo` garde le fichier d'avant.
pub fn still_valid(root: &Path, tests: &[String], undo: &mut Undo) -> Result<usize, CommandError> {
    lift_where(root, Some(undo), |t| tests.iter().any(|x| x == t))
}

/// R7 : une modification enregistrée de `path` (une étape ou le test) lève le repère de son test.
/// Sans fichier, ne lit ni n'écrit rien.
pub fn lift_on_save(root: &Path, path: &str) -> Result<usize, CommandError> {
    lift_where(root, None, |t| covers(t, path))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contract::compare::EndpointChange;

    fn comparison() -> Comparison {
        Comparison {
            previous: "2.4.0".into(),
            current: "2.5.0".into(),
            endpoints: vec![
                EndpointChange {
                    key: "POST /orders".into(),
                    method: "POST".into(),
                    path: "/orders".into(),
                    summary: None,
                    kind: ChangeKind::Modified,
                    breaking: true,
                    details: vec!["items[].qty devient obligatoire".into()],
                },
                EndpointChange {
                    key: "GET /orders/{id}/tracking".into(),
                    method: "GET".into(),
                    path: "/orders/{id}/tracking".into(),
                    summary: None,
                    kind: ChangeKind::Added,
                    breaking: false,
                    details: Vec::new(),
                },
            ],
        }
    }

    #[test]
    fn un_contrat_marque_les_tests_qui_appellent_un_endpoint_change() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let calling = vec![
            ("Commandes/Créer".to_owned(), "POST /orders".to_owned()),
            (
                "Commandes/Suivre".to_owned(),
                "GET /orders/{id}/tracking".to_owned(),
            ),
        ];
        let cause = mark_contract(
            root,
            "contracts/commandes.yaml",
            "API Commandes",
            comparison(),
            &calling,
            "2026-12-09T10:20".into(),
        )
        .unwrap()
        .unwrap();
        assert_eq!(cause.id, "R1");
        assert_eq!(cause.tests.len(), 1);
        assert_eq!(
            cause.tests[0].reason,
            "POST /orders : items[].qty devient obligatoire"
        );
        assert_eq!(
            cause.summary,
            "v2.5.0 · 1 endpoint modifié · 1 ajouté · aucun retiré"
        );
        let view = view(root).unwrap();
        assert_eq!(view.tests, vec!["Commandes/Créer".to_owned()]);
    }

    #[test]
    fn toujours_valable_et_une_modification_levent_le_repere() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let calling = vec![
            ("A/Un".to_owned(), "POST /orders".to_owned()),
            ("A/Deux".to_owned(), "POST /orders".to_owned()),
        ];
        mark_contract(root, "c.yaml", "C", comparison(), &calling, "t".into()).unwrap();
        // Une étape d'un autre test n'y touche pas ; une étape de « A/Un » le lève.
        assert_eq!(lift_on_save(root, "A/Unique/x.yml").unwrap(), 0);
        assert_eq!(lift_on_save(root, "A/Un/1-creer.yml").unwrap(), 1);
        let mut undo = Undo::default();
        assert_eq!(still_valid(root, &["A/Deux".into()], &mut undo).unwrap(), 1);
        let lifted = view(root).unwrap();
        assert!(lifted.causes.is_empty());
        assert_eq!(lifted.contracts.len(), 1);
        undo.apply().unwrap();
        assert_eq!(view(root).unwrap().tests, vec!["A/Deux".to_owned()]);
        // Le numéro d'une cause n'est jamais repris.
        let again = mark_contract(root, "c.yaml", "C", comparison(), &calling, "t".into())
            .unwrap()
            .unwrap();
        assert_eq!(again.id, "R2");
    }

    #[test]
    fn sans_fichier_une_modification_n_ecrit_rien() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(lift_on_save(dir.path(), "A/Un/x.yml").unwrap(), 0);
        assert!(!file_path(dir.path()).exists());
    }

    #[test]
    fn resume_des_changements_d_une_exigence() {
        let changes = vec![
            Change {
                what: "C2".into(),
                before: "100 €".into(),
                after: "50 €".into(),
            },
            Change {
                what: "C4".into(),
                before: String::new(),
                after: "x".into(),
            },
            Change {
                what: "Criticité".into(),
                before: "Haute".into(),
                after: "Critique".into(),
            },
        ];
        assert_eq!(
            requirement_summary(&changes),
            "C2 modifié, C4 ajouté, criticité haute → critique"
        );
    }
}
