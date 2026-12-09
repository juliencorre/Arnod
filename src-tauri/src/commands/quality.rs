//! Note de qualité (`docs/plan-v9.md`, lot B : NQ1, NQ2, R4 ; 4.11-a, 4.11-b) : note d'un test et
//! notes des tests d'un dossier, calculées par le cœur sur les fichiers, sans rien exécuter.

use tauri::State;
use uuid::Uuid;

use crate::error::CommandError;
use crate::quality::{self, FolderQuality, TestQuality};
use crate::state::AppState;

/// Note du test `path` (4.11-a) ; `null` si ce n'est pas un test fait de requêtes.
#[tauri::command]
pub fn quality_test(
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
) -> Result<Option<TestQuality>, CommandError> {
    let ctx = state.project_ctx(project)?;
    quality::test(&ctx.root, &path)
}

/// Notes des tests du dossier `path`, sous-dossiers compris (4.11-b).
#[tauri::command]
pub fn quality_folder(
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
) -> Result<FolderQuality, CommandError> {
    let ctx = state.project_ctx(project)?;
    quality::folder(&ctx.root, &path)
}
