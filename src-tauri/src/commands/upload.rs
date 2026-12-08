//! Domaine « envoi de fichiers » (`docs/plan-v3.md`, lot B, R1 à R3, écran 4.5-b) : fichiers
//! d'un corps multipart ou fichier, choisis ou déposés, rangés dans `fichiers/` du projet.

use tauri::{State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::request::upload::{self, BodyFile};
use crate::state::AppState;

/// Taille d'un fichier déposé dans l'interface, au plus (son contenu passe par l'IPC).
const MAX_DROP_BYTES: usize = 50 * 1024 * 1024;

fn one(root: &std::path::Path, path: String) -> Result<BodyFile, CommandError> {
    upload::describe(root, &[path])
        .pop()
        .ok_or_else(|| CommandError::new(CommandErrorKind::Io, "Le fichier n'a pas pu être lu."))
}

/// « Choisir… » d'une partie fichier : sélecteur natif, fichier copié dans `fichiers/` s'il
/// est hors du projet (R2). `None` si l'utilisateur annule.
#[tauri::command]
pub async fn body_file_pick(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
) -> Result<Option<BodyFile>, CommandError> {
    let root = state.project_ctx(project)?.root;
    let picked = window
        .dialog()
        .file()
        .set_title("Fichier à envoyer")
        .set_directory(&root)
        .set_parent(&window)
        .blocking_pick_file();
    let Some(picked) = picked else {
        return Ok(None);
    };
    let source = picked.into_path().map_err(|error| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Le fichier choisi n'est pas accessible : {error}."),
        )
    })?;
    let path = upload::import(&root, &source)?;
    one(&root, path).map(Some)
}

/// Fichier glissé depuis l'explorateur : son contenu est écrit dans `fichiers/` (R2).
#[tauri::command]
pub fn body_file_drop(
    state: State<'_, AppState>,
    project: Uuid,
    name: String,
    content: Vec<u8>,
) -> Result<BodyFile, CommandError> {
    if content.len() > MAX_DROP_BYTES {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Fichier trop gros pour être déposé (50 Mo au plus) : utilisez « Choisir… ».",
        ));
    }
    let root = state.project_ctx(project)?.root;
    let path = upload::store(&root, &name, &content)?;
    one(&root, path)
}

/// Taille, présence et place de chaque fichier d'un corps (4.5-b, R2, R3).
#[tauri::command]
pub fn body_files(
    state: State<'_, AppState>,
    project: Uuid,
    paths: Vec<String>,
) -> Result<Vec<BodyFile>, CommandError> {
    let root = state.project_ctx(project)?.root;
    Ok(upload::describe(&root, &paths))
}
