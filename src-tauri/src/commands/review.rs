//! Analyse d'impact (`docs/plan-v8.md`, lot C : IM1 à IM3, R7 ; 6.6-a à 6.6-e) : tests à revoir du
//! projet, « Toujours valable » et son « Annuler ». Le marquage se fait à l'enregistrement d'une
//! exigence (`recette_requirement_edit`) ou d'un contrat (`contract_save`), la levée par une
//! modification enregistrée du test (`request_save`, `flow_save`).

use std::path::Path;
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Manager, State, WebviewWindow};
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::recette::review::{self, ReviewView};
use crate::state::AppState;
use crate::tree::undo::{Undo, UndoBook};
use crate::windows::{self, ProjectScope};

/// Fichier d'avant un « Toujours valable », par projet, pour « Annuler ».
#[derive(Default)]
pub struct ReviewUndo(Mutex<UndoBook<(Uuid, Undo)>>);

/// Tests à revoir après « Toujours valable » ; `lifted` : tests levés ; `undo` : jeton.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ReviewChange {
    pub view: ReviewView,
    pub lifted: u32,
    pub undo: Option<Uuid>,
}

/// Prévient toutes les fenêtres, celle d'origine comprise (ses repères ⟲ suivent).
pub fn recette_changed(app: &AppHandle, project: Uuid) {
    windows::project_changed(app, "", project, ProjectScope::Recette, None);
}

/// R7 : une modification enregistrée de `path` lève le repère de son test ; un échec de lecture
/// du fichier n'empêche pas l'enregistrement.
pub fn lift_on_save(app: &AppHandle, project: Uuid, root: &Path, path: &str) {
    if review::lift_on_save(root, path).is_ok_and(|n| n > 0) {
        recette_changed(app, project);
    }
}

/// Tests à revoir du projet (6.6-e, repères ⟲).
#[tauri::command]
pub fn recette_review(
    state: State<'_, AppState>,
    project: Uuid,
) -> Result<ReviewView, CommandError> {
    let ctx = state.project_ctx(project)?;
    review::view(&ctx.root)
}

/// IM3 : « Toujours valable » (un test ou la sélection).
#[tauri::command]
pub fn recette_review_valid(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, ReviewUndo>,
    project: Uuid,
    tests: Vec<String>,
) -> Result<ReviewChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let mut undo = Undo::default();
    let lifted = review::still_valid(&ctx.root, &tests, &mut undo)?;
    let token = if lifted > 0 {
        let mut book = book
            .0
            .lock()
            .map_err(|_| CommandError::new(CommandErrorKind::Io, "Annulation indisponible."))?;
        Some(book.push((project, undo)))
    } else {
        None
    };
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Recette,
        None,
    );
    Ok(ReviewChange {
        view: review::view(&ctx.root)?,
        lifted: u32::try_from(lifted).unwrap_or(u32::MAX),
        undo: token,
    })
}

/// « Annuler » d'un « Toujours valable ».
#[tauri::command]
pub fn recette_review_undo(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, ReviewUndo>,
    project: Uuid,
    token: Uuid,
) -> Result<ReviewView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let entry = book
        .0
        .lock()
        .map_err(|_| CommandError::new(CommandErrorKind::Io, "Annulation indisponible."))?
        .take(token);
    let Some((_, undo)) = entry.filter(|(owner, _)| *owner == project) else {
        return Err(CommandError::new(
            CommandErrorKind::UndoExpired,
            "Cette action ne peut plus être annulée.",
        ));
    };
    undo.apply()?;
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Recette,
        None,
    );
    review::view(&ctx.root)
}
