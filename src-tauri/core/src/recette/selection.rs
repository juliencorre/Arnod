//! Ajouter des tests et des dossiers à ce que joue une campagne ou un plan de test
//! (`docs/plan-glisser-partout.md`, GP4 ; R1, R2, R3) : un dépôt, ou « Ajouter à une campagne ▸ ».

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::camp_files::{
    campaign_file, known_for, known_tests, plan_file, read_campaign, read_plan, write_yaml,
};
use super::campaigns::{Campaign, KnownTest, Plan, campaign_tests, plan_tests, under};
use super::products::Products;
use crate::error::{CommandError, CommandErrorKind};
use crate::tree::batch::normalize;
use crate::tree::undo::Undo;

/// Ce qui reçoit les tests.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum SelectionTarget {
    Campaign { version: String, id: String },
    Plan { id: String },
}

/// Pourquoi un ajout ne changerait rien, ou n'est pas possible.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum SelectionRefusal {
    /// Tout est déjà joué.
    Played,
    /// Campagne clôturée.
    Closed,
    /// Ni un test, ni un dossier qui en contient un.
    NoTest,
}

fn is_test(known: &[KnownTest], path: &str) -> bool {
    known.iter().any(|test| test.path == path)
}

/// Éléments de `paths` que `campaign` ne joue pas encore ; `plan` est son plan de test d'origine.
pub(super) fn new_to_campaign(
    campaign: &Campaign,
    plan: Option<&Plan>,
    known: &[KnownTest],
    paths: &[String],
) -> Result<Vec<String>, SelectionRefusal> {
    if campaign.closed {
        return Err(SelectionRefusal::Closed);
    }
    let (played, _) = campaign_tests(campaign, plan, known);
    let followed: Vec<&String> = campaign
        .folders
        .iter()
        .chain(plan.iter().flat_map(|plan| &plan.folders))
        .collect();
    unplayed(known, paths, &played, &followed)
}

/// Éléments de `paths` que `plan` ne joue pas encore.
pub(super) fn new_to_plan(
    plan: &Plan,
    known: &[KnownTest],
    paths: &[String],
) -> Result<Vec<String>, SelectionRefusal> {
    let followed: Vec<&String> = plan.folders.iter().collect();
    unplayed(known, paths, &plan_tests(plan, known), &followed)
}

/// Un test qui n'est pas dans `played`, un dossier qu'aucun de `followed` ne contient. Un dossier
/// dont chaque test est déjà joué n'est pas suivi pour autant : le suivre jouera aussi les suivants.
fn unplayed(
    known: &[KnownTest],
    paths: &[String],
    played: &[String],
    followed: &[&String],
) -> Result<Vec<String>, SelectionRefusal> {
    let mut new = Vec::new();
    for path in normalize(paths) {
        let already = if is_test(known, &path) {
            played.contains(&path)
        } else if known.iter().any(|t| t.applies && under(&t.path, &path)) {
            followed.iter().any(|folder| under(&path, folder))
        } else {
            return Err(SelectionRefusal::NoTest);
        };
        if !already {
            new.push(path);
        }
    }
    if new.is_empty() {
        Err(SelectionRefusal::Played)
    } else {
        Ok(new)
    }
}

/// Tests et dossiers d'une campagne qui naît de `paths` (GP8).
pub(super) fn chosen(
    known: &[KnownTest],
    paths: &[String],
) -> Result<(Vec<String>, Vec<String>), CommandError> {
    let new = unplayed(known, paths, &[], &[]).map_err(|why| refused(why, "La campagne", paths))?;
    let (mut tests, mut folders) = (Vec::new(), Vec::new());
    insert(&new, known, &mut tests, &mut folders);
    Ok((tests, folders))
}

/// Ajoute `new` aux tests et dossiers choisis (R1) : un dossier remplace ceux qu'il contient, et les
/// tests qu'il apporte lui-même.
fn insert(new: &[String], known: &[KnownTest], tests: &mut Vec<String>, folders: &mut Vec<String>) {
    for path in new {
        if is_test(known, path) {
            tests.push(path.clone());
            continue;
        }
        folders.retain(|folder| !under(folder, path));
        tests.retain(|test| {
            !under(test, path) || !known.iter().any(|t| t.applies && t.path == *test)
        });
        folders.push(path.clone());
    }
}

/// Ajoute les tests et dossiers `paths` à `target`. Rend ceux qui l'ont été, sans ceux qu'elle jouait
/// déjà, et de quoi « Annuler » ; un refus n'écrit rien.
pub fn add(
    root: &Path,
    products: &Products,
    target: &SelectionTarget,
    paths: &[String],
) -> Result<(Vec<String>, Undo), CommandError> {
    let mut undo = Undo::default();
    let new = match target {
        SelectionTarget::Campaign { version, id } => {
            let file = existing(campaign_file(root, version, id)?, "Cette campagne")?;
            let mut campaign = read_campaign(root, &file)?;
            let plan = campaign
                .plan
                .as_deref()
                .and_then(|id| read_plan(root, id).ok());
            let known = known_for(root, products, version)?;
            let new = new_to_campaign(&campaign, plan.as_ref(), &known, paths).map_err(|why| {
                refused(why, &format!("La campagne « {} »", campaign.name), paths)
            })?;
            insert(&new, &known, &mut campaign.tests, &mut campaign.folders);
            campaign.format = campaign.needed_format();
            keep(&file, &mut undo)?;
            write_yaml(&file, &campaign)?;
            new
        }
        SelectionTarget::Plan { id } => {
            let mut plan = read_plan(root, id)?;
            let known = known_tests(root, products)?;
            let new = new_to_plan(&plan, &known, paths)
                .map_err(|why| refused(why, &format!("Le plan « {} »", plan.name), paths))?;
            insert(&new, &known, &mut plan.tests, &mut plan.folders);
            let file = plan_file(root, id)?;
            keep(&file, &mut undo)?;
            write_yaml(&file, &plan)?;
            new
        }
    };
    Ok((new, undo))
}

fn existing(file: PathBuf, what: &str) -> Result<PathBuf, CommandError> {
    if file.exists() {
        Ok(file)
    } else {
        Err(CommandError::new(
            CommandErrorKind::NotFound,
            format!("{what} n'existe plus."),
        ))
    }
}

/// Retient le fichier d'avant.
fn keep(file: &Path, undo: &mut Undo) -> Result<(), CommandError> {
    let text = fs::read_to_string(file)
        .map_err(|error| CommandError::io("Lecture impossible", file, &error))?;
    undo.restored(file.to_path_buf(), text);
    Ok(())
}

/// `what` (« La campagne « Smoke » ») refuse `paths` : pourquoi, et quoi faire.
fn refused(why: SelectionRefusal, what: &str, paths: &[String]) -> CommandError {
    let only = match paths {
        [path] => Some(path.rsplit('/').next().unwrap_or(path)),
        _ => None,
    };
    let message = match (why, only) {
        (SelectionRefusal::Closed, _) => {
            format!("{what} est clôturée : rouvrez-la pour y ajouter un test.")
        }
        (SelectionRefusal::Played, Some(name)) => format!("{what} joue déjà « {name} »."),
        (SelectionRefusal::Played, None) => format!("{what} joue déjà tous ces tests."),
        (SelectionRefusal::NoTest, Some(name)) => format!("« {name} » ne contient aucun test."),
        (SelectionRefusal::NoTest, None) => {
            "Seuls des tests, ou des dossiers qui en contiennent, se jouent ici.".to_owned()
        }
    };
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}
