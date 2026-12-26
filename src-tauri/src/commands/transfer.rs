//! Domaine « copier ou déplacer » une requête (lot J, écrans 4.1-f et 4.1-g) : destinations,
//! « Ce qui change », transfert et « Annuler ».

use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{Manager, State, WebviewWindow};
use uuid::Uuid;

use crate::commands::tree::follow_path;
use crate::error::{CommandError, CommandErrorKind};
use crate::layout::windows::Windows;
use crate::state::AppState;
use crate::tree::folder_transfer;
use crate::tree::transfer::{self, Change, Mode, Target, Targets};
use crate::tree::undo::{Undo, UndoBook};
use crate::watch::Renamed;
use crate::windows::{self, ProjectScope};

/// Requête copiée ou déplacée, et le jeton de « Annuler ».
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TransferDone {
    /// Projet qui la reçoit.
    pub project_id: Uuid,
    pub path: String,
    pub name: String,
    pub undo_token: Uuid,
}

/// Ce que l'interface doit refaire à l'envers quand un transfert est annulé : un élément déplacé
/// dans son projet reprend son chemin (onglets, résultat, statuts), un élément arrivé dans un
/// autre projet en repart (ses onglets se ferment).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
struct Reverse {
    /// Projet, chemin d'arrivée, chemin d'origine.
    renamed: Option<(Uuid, String, String)>,
    /// Projet et chemin de l'élément qui disparaît.
    removed: Option<(Uuid, String)>,
}

impl Reverse {
    /// À l'envers d'un transfert de `path` (`project`) arrivé à `done` (`target`).
    fn of(project: Uuid, path: &str, target: Uuid, done: &str, mode: Mode) -> Self {
        let mut reverse = Self::default();
        if project == target {
            if mode == Mode::Move && done != path {
                reverse.renamed = Some((project, done.to_owned(), path.to_owned()));
            } else if mode == Mode::Copy {
                reverse.removed = Some((target, done.to_owned()));
            }
        } else {
            reverse.removed = Some((target, done.to_owned()));
        }
        reverse
    }
}

/// Transfert à annuler : projets touchés, fichiers d'avant et chemins à faire suivre.
type Pending = (Vec<Uuid>, Undo, Reverse);

/// Transferts récents, à annuler (« Annuler » de la notification, Ctrl+Z).
static PENDING: Mutex<UndoBook<Pending>> = Mutex::new(UndoBook::new());

fn changed(window: &WebviewWindow, project: Uuid) {
    for scope in [ProjectScope::Tree, ProjectScope::Contracts] {
        windows::project_changed(window.app_handle(), window.label(), project, scope, None);
    }
}

/// Destinations de la requête `path` de `project` dans le projet `target` (4.1-g) ; avec
/// `operation`, celles d'une opération de contrat qui n'a pas encore de requête (`path` est vide).
#[tauri::command]
pub fn transfer_targets(
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    target: Uuid,
    operation: Option<String>,
) -> Result<Targets, CommandError> {
    let from = state.project_ctx(project)?;
    let to = state.project_ctx(target)?;
    match operation {
        Some(key) => transfer::operation_targets(&to.root, &key),
        None => transfer::targets(&from.root, &path, &to.root, project == target),
    }
}

/// « Ce qui change » si la requête va à `destination` du projet `target` (4.1-g).
#[tauri::command]
pub fn transfer_preview(
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    target: Uuid,
    destination: Target,
    mode: Mode,
) -> Result<Vec<Change>, CommandError> {
    let from = state.project_ctx(project)?;
    let to = state.project_ctx(target)?;
    let name = (project != target)
        .then(|| state.project_name(target))
        .transpose()?;
    transfer::preview(
        &from.root,
        &path,
        &to.root,
        &destination,
        mode,
        name.as_deref(),
    )
}

/// Copie ou déplace la requête `path` de `project` vers `destination` du projet `target`. Ses
/// onglets la suivent (déplacée dans le projet) ou se ferment (déplacée ailleurs).
#[tauri::command]
pub fn transfer_apply(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    target: Uuid,
    destination: Target,
    mode: Mode,
) -> Result<TransferDone, CommandError> {
    let from = state.project_ctx(project)?;
    let to = state.project_ctx(target)?;
    let (done, undo) = transfer::transfer(&from.root, &path, &to.root, &destination, mode)?;
    let (mut renamed, mut removed) = (Vec::new(), Vec::new());
    if mode == Mode::Move && done.path != path {
        if project == target {
            follow_path(&window, project, &path, &done.path);
            renamed.push(Renamed {
                from: path.clone(),
                to: done.path.clone(),
            });
        } else {
            let _ = windows::apply(window.app_handle(), |w: &mut Windows| {
                w.close_path(project, &path);
                Ok(())
            });
            removed.push(path.clone());
        }
    } else if mode == Mode::Move && project != target {
        removed.push(path.clone());
    }
    // Les éditeurs des autres fenêtres suivent la requête déplacée (IN5).
    windows::paths_changed(
        window.app_handle(),
        window.label(),
        project,
        renamed,
        removed,
    );
    changed(&window, project);
    if target != project {
        changed(&window, target);
    }
    let undo_token = PENDING
        .lock()
        .map(|mut book| {
            let reverse = Reverse::of(project, &path, target, &done.path, mode);
            book.push((vec![project, target], undo, reverse))
        })
        .unwrap_or_else(|_| Uuid::new_v4());
    Ok(TransferDone {
        project_id: target,
        path: done.path,
        name: done.name,
        undo_token,
    })
}

/// « Annuler » un transfert : les fichiers reviennent comme avant.
#[tauri::command]
pub fn transfer_undo(window: WebviewWindow, undo_token: Uuid) -> Result<(), CommandError> {
    let entry = PENDING
        .lock()
        .ok()
        .and_then(|mut book| book.take(undo_token));
    let Some((projects, undo, reverse)) = entry else {
        return Err(CommandError::new(
            CommandErrorKind::UndoExpired,
            "Cette copie ou ce déplacement ne peut plus être annulé.",
        ));
    };
    undo.apply()?;
    // Les onglets, le dernier résultat et les statuts reprennent le chemin d'avant.
    if let Some((project, from, to)) = reverse.renamed {
        follow_path(&window, project, &from, &to);
        windows::paths_changed(
            window.app_handle(),
            window.label(),
            project,
            vec![Renamed { from, to }],
            Vec::new(),
        );
    }
    if let Some((project, path)) = reverse.removed {
        if let Ok(ctx) = window.app_handle().state::<AppState>().project_ctx(project) {
            window
                .app_handle()
                .state::<std::sync::Arc<crate::workbench::Workbench>>()
                .remove_status(&ctx, &path);
        }
        let _ = windows::apply(window.app_handle(), |w: &mut Windows| {
            w.close_path(project, &path);
            Ok(())
        });
        windows::paths_changed(
            window.app_handle(),
            window.label(),
            project,
            Vec::new(),
            vec![path],
        );
    }
    for project in projects {
        changed(&window, project);
    }
    Ok(())
}

/// Dossier, test ou template copié ou déplacé, et le jeton de « Annuler ».
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct FolderTransferDone {
    /// Projet qui le reçoit.
    pub project_id: Uuid,
    pub path: String,
    pub name: String,
    /// Ce qu'il faut vérifier dans la destination, ou ce qui a été fait pour lui.
    pub notes: Vec<Change>,
    pub undo_token: Uuid,
}

/// Où va l'élément glissé.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(rename = "FolderTransferKind"))]
#[serde(rename_all = "camelCase")]
pub enum FolderTransferKind {
    /// Un dossier ou un test vers un dossier du référentiel.
    Folder,
    /// Un dossier ou un test vers « Templates » : il en devient un template.
    ToTemplate,
    /// Un template vers un dossier du référentiel : utilisation ou copie.
    FromTemplate,
}

/// Glisser-déposer d'un dossier, d'un test ou d'un template, dans un projet ou vers un autre
/// projet ouvert (glisser déplace, Ctrl+glisser copie) : `kind` dit ce qui est glissé où,
/// `folder` le dossier de destination (`""` : racine ; ignoré vers « Templates »).
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn transfer_folder(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    target: Uuid,
    folder: String,
    kind: FolderTransferKind,
    mode: Mode,
) -> Result<FolderTransferDone, CommandError> {
    let from = state.project_ctx(project)?;
    let to = state.project_ctx(target)?;
    let name = state.project_name(target)?;
    let (done, undo) = match kind {
        FolderTransferKind::Folder => {
            folder_transfer::transfer(&from.root, &path, &to.root, &folder, mode, &name)?
        }
        FolderTransferKind::ToTemplate => {
            folder_transfer::to_template(&from.root, &path, &to.root, mode, &name)?
        }
        FolderTransferKind::FromTemplate => {
            folder_transfer::from_template(&from.root, &path, &to.root, &folder, mode, &name)?
        }
    };
    let (mut renamed, mut removed) = (Vec::new(), Vec::new());
    if mode == Mode::Move && kind != FolderTransferKind::FromTemplate {
        if project == target && kind == FolderTransferKind::Folder {
            if done.path != path {
                follow_path(&window, project, &path, &done.path);
                renamed.push(Renamed {
                    from: path.clone(),
                    to: done.path.clone(),
                });
            }
        } else {
            // Parti du projet, ou remplacé par une utilisation du template : ses onglets se
            // ferment, ses statuts sont oubliés.
            window
                .app_handle()
                .state::<std::sync::Arc<crate::workbench::Workbench>>()
                .remove_status(&from, &path);
            let _ = windows::apply(window.app_handle(), |w: &mut Windows| {
                w.close_path(project, &path);
                Ok(())
            });
            removed.push(path.clone());
        }
    }
    windows::paths_changed(
        window.app_handle(),
        window.label(),
        project,
        renamed,
        removed,
    );
    changed(&window, project);
    if target != project {
        changed(&window, target);
    }
    let undo_token = PENDING
        .lock()
        .map(|mut book| {
            // Une utilisation créée par un template glissé disparaît comme une copie.
            let mode = match kind {
                FolderTransferKind::Folder => mode,
                FolderTransferKind::ToTemplate | FolderTransferKind::FromTemplate => Mode::Copy,
            };
            let reverse = Reverse::of(project, &path, target, &done.path, mode);
            book.push((vec![project, target], undo, reverse))
        })
        .unwrap_or_else(|_| Uuid::new_v4());
    Ok(FolderTransferDone {
        project_id: target,
        path: done.path,
        name: done.name,
        notes: done.notes,
        undo_token,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn annuler_un_deplacement_dans_le_projet_fait_suivre_l_ancien_chemin() {
        let p = Uuid::new_v4();
        assert_eq!(
            Reverse::of(p, "Commandes/Parcours", p, "Archives/Parcours", Mode::Move),
            Reverse {
                renamed: Some((p, "Archives/Parcours".into(), "Commandes/Parcours".into())),
                removed: None,
            }
        );
    }

    #[test]
    fn annuler_une_copie_ou_un_envoi_ailleurs_retire_l_arrivee() {
        let (p, q) = (Uuid::new_v4(), Uuid::new_v4());
        assert_eq!(
            Reverse::of(p, "A/T", p, "A/T (copie)", Mode::Copy).removed,
            Some((p, "A/T (copie)".into()))
        );
        assert_eq!(
            Reverse::of(p, "A/T", q, "T", Mode::Move),
            Reverse {
                renamed: None,
                removed: Some((q, "T".into())),
            }
        );
        // Déplacé à sa propre place : rien ne change.
        assert_eq!(
            Reverse::of(p, "A/T", p, "A/T", Mode::Move),
            Reverse::default()
        );
    }

    #[test]
    fn forme_json_du_transfert_d_un_dossier_et_de_son_erreur() {
        let id = Uuid::nil();
        let done = FolderTransferDone {
            project_id: id,
            path: "Parcours".into(),
            name: "Parcours".into(),
            notes: vec![Change {
                title: "Variables".into(),
                detail: "{{token}} inconnue dans « PetShop ».".into(),
                warning: true,
            }],
            undo_token: id,
        };
        assert_eq!(
            serde_json::to_value(&done).unwrap(),
            serde_json::json!({
                "projectId": id,
                "path": "Parcours",
                "name": "Parcours",
                "notes": [{
                    "title": "Variables",
                    "detail": "{{token}} inconnue dans « PetShop ».",
                    "warning": true
                }],
                "undoToken": id
            })
        );
        let kind: FolderTransferKind =
            serde_json::from_value(serde_json::json!("toTemplate")).unwrap();
        assert_eq!(kind, FolderTransferKind::ToTemplate);
        let error = CommandError::new(
            CommandErrorKind::UndoExpired,
            "Cette copie ou ce déplacement ne peut plus être annulé.",
        );
        assert_eq!(
            serde_json::to_value(&error).unwrap()["kind"],
            serde_json::json!("undoExpired")
        );
    }
}
