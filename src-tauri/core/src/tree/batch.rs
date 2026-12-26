//! Actions sur une sélection de l'arborescence (écran 4.1-a quater) : déplacer, dupliquer ou
//! mettre à la corbeille plusieurs requêtes et dossiers d'un coup, avec « Annuler ». Un élément
//! dont un dossier parent est aussi choisi est pris avec lui, pas deux fois.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::undo::Undo;
use super::{
    TreeNode, duplicate, exists_ignoring_case, invalid_request, move_to, read, relative_path,
    rename_folder_settings, resolve,
};
use crate::error::CommandError;

/// Action sur la sélection.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum BatchAction {
    /// Vers le dossier `target` (`""` : racine du projet).
    Move {
        target: String,
    },
    Duplicate,
    /// Corbeille du système (ou définitivement) ; « Annuler » remet les fichiers.
    Delete {
        #[serde(default)]
        permanent: bool,
    },
}

/// Ce que l'action a fait : chemins d'avant et d'après (absent après une suppression).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct BatchDone {
    pub items: Vec<(String, Option<String>)>,
}

/// Chemins distincts, sans ceux qu'un dossier choisi contient déjà, dans l'ordre reçu.
pub fn normalize(paths: &[String]) -> Vec<String> {
    let mut kept: Vec<String> = Vec::new();
    for path in paths {
        let path = path.trim_matches('/');
        if path.is_empty() || kept.iter().any(|k| k == path) {
            continue;
        }
        let inside = |parent: &str, child: &str| child.starts_with(&format!("{parent}/"));
        if paths
            .iter()
            .any(|other| inside(other.trim_matches('/'), path))
        {
            continue;
        }
        kept.push(path.to_owned());
    }
    kept
}

/// Ce que joue une exécution de la sélection `paths` (`docs/plan-accueil-du-projet.md`, R4) : les
/// requêtes choisies et tout ce que contiennent les dossiers choisis. Un test et l'utilisation d'un
/// template y sont pris par leur dossier : ils se jouent entiers, même sans aucune requête.
pub fn playable(root: &Path, paths: &[String]) -> Result<Vec<String>, CommandError> {
    fn collect(node: &TreeNode, out: &mut Vec<String>) {
        match node {
            TreeNode::Folder {
                path,
                test,
                template,
                ..
            } if *test || template.is_some() => out.push(path.clone()),
            TreeNode::Folder { children, .. } => {
                for child in children {
                    collect(child, out);
                }
            }
            TreeNode::Request {
                path,
                invalid: false,
                ..
            } => out.push(path.clone()),
            TreeNode::Request { .. } => {}
        }
    }
    let nodes = read(root)?;
    let mut out = Vec::new();
    for path in normalize(paths) {
        resolve(root, &path)?;
        if let Some(node) = crate::template::find(&nodes, &path) {
            collect(node, &mut out);
        }
    }
    Ok(out)
}

/// Parcourt `dir` : `visit(chemin, dossier)` pour chaque élément, puis descend dans un dossier si
/// `visit` le veut (`true`). Un lien symbolique qui ramène à un dossier en cours de parcours
/// (boucle) est ignoré, comme dans l'arborescence ; un lien sans boucle est suivi.
pub(crate) fn walk(
    dir: &Path,
    visit: &mut dyn FnMut(&Path, bool) -> Result<bool, CommandError>,
) -> Result<(), CommandError> {
    let mut ancestors = vec![dir.canonicalize().unwrap_or_else(|_| dir.to_path_buf())];
    walk_in(dir, &mut ancestors, visit)
}

fn walk_in(
    dir: &Path,
    ancestors: &mut Vec<PathBuf>,
    visit: &mut dyn FnMut(&Path, bool) -> Result<bool, CommandError>,
) -> Result<(), CommandError> {
    let entries = fs::read_dir(dir).map_err(|e| CommandError::io("Lecture impossible", dir, &e))?;
    let mut paths: Vec<PathBuf> = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|e| CommandError::io("Lecture impossible", dir, &e))?;
        paths.push(entry.path());
    }
    paths.sort();
    for path in paths {
        if !path.is_dir() {
            visit(&path, false)?;
            continue;
        }
        let real = path.canonicalize().unwrap_or_else(|_| path.clone());
        if ancestors.contains(&real) {
            continue;
        }
        if visit(&path, true)? {
            ancestors.push(real);
            walk_in(&path, ancestors, visit)?;
            ancestors.pop();
        }
    }
    Ok(())
}

/// Textes de tous les fichiers sous `path` (le fichier lui-même s'il n'est pas un dossier).
pub(super) fn texts_under(
    path: &Path,
    out: &mut Vec<(PathBuf, String)>,
) -> Result<(), CommandError> {
    if !path.is_dir() {
        if let Ok(text) = fs::read_to_string(path) {
            out.push((path.to_path_buf(), text));
        }
        return Ok(());
    }
    walk(path, &mut |file, dir| {
        if !dir && let Ok(text) = fs::read_to_string(file) {
            out.push((file.to_path_buf(), text));
        }
        Ok(true)
    })
}

/// Retient pour « Annuler » tout `path` avant de le retirer : chaque dossier (même vide) et chaque
/// fichier octet pour octet. Un fichier illisible arrête tout : rien n'est retiré qu'« Annuler »
/// ne saurait remettre.
pub(super) fn keep_for_undo(path: &Path, undo: &mut Undo) -> Result<(), CommandError> {
    undo.restored_dir(path.to_path_buf());
    walk(path, &mut |item, dir| {
        if dir {
            undo.restored_dir(item.to_path_buf());
        } else {
            let bytes =
                fs::read(item).map_err(|e| CommandError::io("Lecture impossible", item, &e))?;
            undo.restored_bytes(item.to_path_buf(), bytes);
        }
        Ok(true)
    })
}

/// Copie le dossier `source` en `target`, fichier par fichier, octet pour octet.
pub(crate) fn copy_dir(source: &Path, target: &Path) -> Result<(), CommandError> {
    fs::create_dir_all(target)
        .map_err(|e| CommandError::io("Création du dossier impossible", target, &e))?;
    walk(source, &mut |from, dir| {
        let relative = from.strip_prefix(source).unwrap_or(from);
        let to = target.join(relative);
        if dir {
            fs::create_dir_all(&to)
                .map_err(|e| CommandError::io("Création du dossier impossible", &to, &e))?;
        } else {
            let bytes =
                fs::read(from).map_err(|e| CommandError::io("Lecture impossible", from, &e))?;
            fs::write(&to, &bytes).map_err(|e| CommandError::io("Écriture impossible", &to, &e))?;
            crate::watch::record_write(&to, &bytes);
        }
        Ok(true)
    })
}

/// Duplique un dossier à côté de lui : « <nom> (copie) ».
fn duplicate_folder(root: &Path, path: &str, undo: &mut Undo) -> Result<String, CommandError> {
    let source = resolve(root, path)?;
    let parent = source.parent().unwrap_or(root).to_path_buf();
    let name = source
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let base = format!("{name} (copie)");
    let mut candidate = base.clone();
    let mut n = 2;
    while exists_ignoring_case(&parent, &candidate) {
        candidate = format!("{base} {n}");
        n += 1;
    }
    let target = parent.join(&candidate);
    undo.created_dir(target.clone());
    copy_dir(&source, &target)?;
    rename_folder_settings(&target, &candidate);
    Ok(relative_path(root, &target))
}

fn run(
    root: &Path,
    paths: &[String],
    action: &BatchAction,
    undo: &mut Undo,
    items: &mut Vec<(String, Option<String>)>,
) -> Result<(), CommandError> {
    for path in paths {
        let source = resolve(root, path)?;
        if source == root {
            return Err(invalid_request("Le projet lui-même ne se modifie pas ici."));
        }
        match action {
            BatchAction::Move { target } => {
                let moved = move_to(root, path, target)?;
                if moved != *path {
                    undo.moved(source, resolve(root, &moved)?);
                }
                items.push((path.clone(), Some(moved)));
            }
            BatchAction::Duplicate => {
                let copy = if source.is_dir() {
                    duplicate_folder(root, path, undo)?
                } else {
                    let copy = duplicate(root, path)?;
                    undo.created(resolve(root, &copy)?);
                    copy
                };
                items.push((path.clone(), Some(copy)));
            }
            BatchAction::Delete { permanent } => {
                let mut texts = Vec::new();
                texts_under(&source, &mut texts)?;
                super::delete(root, path, *permanent)?;
                for (file, text) in texts {
                    undo.restored(file, text);
                }
                items.push((path.clone(), None));
            }
        }
    }
    Ok(())
}

/// Applique `action` à la sélection `paths` du projet `root`. Un échec remet ce qui a déjà été
/// fait : la sélection change d'un coup ou pas du tout.
pub fn apply(
    root: &Path,
    paths: &[String],
    action: &BatchAction,
) -> Result<(BatchDone, Undo), CommandError> {
    let paths = normalize(paths);
    if paths.is_empty() {
        return Err(invalid_request("Aucun élément choisi."));
    }
    let mut undo = Undo::default();
    let mut items = Vec::new();
    if let Err(error) = run(root, &paths, action, &mut undo, &mut items) {
        let _ = undo.apply();
        return Err(error);
    }
    Ok((BatchDone { items }, undo))
}

#[cfg(test)]
#[path = "batch_tests.rs"]
mod tests;
