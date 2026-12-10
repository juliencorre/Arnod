//! Domaine « arborescence » : dossiers et requêtes d'un projet (A1 à A8).
//!
//! Chaque modification est diffusée aux autres fenêtres (F11) ; un renommage,
//! un déplacement ou une suppression met aussi à jour les onglets ouverts.

use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{Manager, State, WebviewWindow};
use uuid::Uuid;

use crate::contract;
use crate::error::CommandError;
use crate::layout::windows::Windows;
use crate::local;
use crate::results::ResultBook;
use crate::state::AppState;
use crate::tree::{self, TreeNode};
use crate::watch::Renamed;
use crate::watch::service::Watchers;
use crate::windows::{self, ProjectScope};
use crate::workbench::Workbench;

/// Arborescence d'un projet et dossiers repliés.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TreeView {
    pub nodes: Vec<TreeNode>,
    /// Référentiel de tests : l'arborescence sans les requêtes rangées sous un
    /// contrat (docs/plan-requetes-dans-contrats.md, R1, R5).
    pub tests: Vec<TreeNode>,
    pub collapsed: Vec<String>,
    /// Templates du projet (`docs/plan-v4.md`, lot F) : la section « Templates » s'affiche dès
    /// qu'il y en a un (R21).
    pub templates: Vec<crate::template::TemplateSummary>,
    /// Sections affichées depuis « Plus » (R21).
    pub sections: Vec<String>,
}

#[tauri::command]
pub fn tree_load(
    state: State<'_, AppState>,
    watchers: State<'_, Watchers>,
    project: Uuid,
) -> Result<TreeView, CommandError> {
    let ctx = state.project_ctx(project)?;
    // Projet ouvert : son dossier est surveillé (lot I, R7). Une surveillance impossible
    // n'empêche pas d'ouvrir le projet.
    let _ = watchers.watch(project, &ctx.root);
    let nodes = tree::read(&ctx.root)?;
    let tests = tree::tests_view(&nodes, &contract::file::paths(&ctx.root));
    let data = local::load(&ctx.data_dir, ctx.id);
    Ok(TreeView {
        nodes,
        tests,
        collapsed: data.collapsed,
        templates: crate::template::list(&ctx.root),
        sections: data.sections,
    })
}

#[tauri::command]
pub fn tree_set_collapsed(
    state: State<'_, AppState>,
    project: Uuid,
    collapsed: Vec<String>,
) -> Result<(), CommandError> {
    let ctx = state.project_ctx(project)?;
    let mut data = local::load(&ctx.data_dir, ctx.id);
    data.collapsed = collapsed;
    local::save(&ctx.data_dir, ctx.id, &data)
}

/// Prévient les fenêtres d'une modification réussie de l'arborescence.
fn tree_changed<T>(
    window: &WebviewWindow,
    project: Uuid,
    result: Result<T, CommandError>,
) -> Result<T, CommandError> {
    if result.is_ok() {
        windows::project_changed(
            window.app_handle(),
            window.label(),
            project,
            ProjectScope::Tree,
            None,
        );
    }
    result
}

/// Les onglets ouverts sur `from` suivent vers `to` dans toutes les fenêtres.
pub(crate) fn follow_path(window: &WebviewWindow, project: Uuid, from: &str, to: &str) {
    let _ = windows::apply(window.app_handle(), |w: &mut Windows| {
        w.rename_path(project, from, to);
        Ok(())
    });
    // Le dernier résultat suit aussi la requête renommée.
    if let Ok(mut book) = window.app_handle().state::<Mutex<ResultBook>>().lock() {
        book.rename(project, from, to);
    }
    // Ses statuts aussi, et ceux des requêtes d'un dossier (R5 de la fin du premier usage).
    if let Ok(ctx) = window.app_handle().state::<AppState>().project_ctx(project) {
        window
            .app_handle()
            .state::<Arc<Workbench>>()
            .rename_status(&ctx, from, to);
        // Schémas des tests, Avant / Après et renvois vers un test (`docs/plan-v4.md`, R4).
        let _ = crate::flow::store::follow(&ctx.root, from, to);
    }
}

/// Crée un dossier ; sans nom, « Nouveau dossier » (nom libre suivant), nommé ensuite sur place
/// dans l'arbre (étude des parcours, X6).
#[tauri::command]
pub fn tree_create_folder(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    parent: String,
    name: Option<String>,
) -> Result<String, CommandError> {
    let result = state
        .project_ctx(project)
        .and_then(|ctx| tree::create_folder_named(&ctx.root, &parent, name.as_deref()));
    tree_changed(&window, project, result)
}

/// Étiquettes d'un dossier (`docs/plan-v2.md`, lot B, ET1) : elles valent pour tout ce qu'il
/// contient (R4).
#[tauri::command]
pub fn tree_set_folder_tags(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    tags: Vec<String>,
) -> Result<(), CommandError> {
    let result = state
        .project_ctx(project)
        .and_then(|ctx| tree::set_folder_tags(&ctx.root, &path, &tags));
    tree_changed(&window, project, result)
}

#[tauri::command]
pub fn tree_create_request(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    folder: String,
    name: Option<String>,
    protocol: Option<crate::request::model::Protocol>,
) -> Result<String, CommandError> {
    let result = state.project_ctx(project).and_then(|ctx| {
        tree::create_request_as(
            &ctx.root,
            &folder,
            name.as_deref(),
            protocol.unwrap_or_default(),
        )
    });
    tree_changed(&window, project, result)
}

#[tauri::command]
pub fn tree_rename(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    name: String,
) -> Result<String, CommandError> {
    let result = state
        .project_ctx(project)
        .and_then(|ctx| tree::rename(&ctx.root, &path, &name));
    if let Ok(renamed) = &result {
        follow_path(&window, project, &path, renamed);
        windows::paths_changed(
            window.app_handle(),
            window.label(),
            project,
            vec![Renamed {
                from: path,
                to: renamed.clone(),
            }],
            Vec::new(),
        );
    }
    result
}

#[tauri::command]
pub fn tree_move(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    target_folder: String,
) -> Result<String, CommandError> {
    let result = state
        .project_ctx(project)
        .and_then(|ctx| tree::move_to(&ctx.root, &path, &target_folder));
    if let Ok(moved) = &result {
        follow_path(&window, project, &path, moved);
        windows::paths_changed(
            window.app_handle(),
            window.label(),
            project,
            vec![Renamed {
                from: path,
                to: moved.clone(),
            }],
            Vec::new(),
        );
    }
    result
}

#[tauri::command]
pub fn tree_duplicate(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
) -> Result<String, CommandError> {
    let result = state.project_ctx(project).and_then(|ctx| {
        let copy = tree::duplicate(&ctx.root, &path)?;
        let _ = crate::flow::store::copy(&ctx.root, &path, &copy);
        Ok(copy)
    });
    tree_changed(&window, project, result)
}

/// Réordonne le contenu d'un dossier (4.1-a ter, AM38) : rang de 1 à n dans l'ordre donné.
#[tauri::command]
pub fn tree_reorder(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    folder: String,
    order: Vec<String>,
) -> Result<(), CommandError> {
    let result = state
        .project_ctx(project)
        .and_then(|ctx| tree::reorder(&ctx.root, &folder, &order))
        .map(|_| ());
    tree_changed(&window, project, result)
}
