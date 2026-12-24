//! Tableau de bord de la recette (`docs/plan-v8.md`, lot B : TB1 à TB5 ; 6.7-a, b, d, 6.5-b bis).
//! Le travail est dans `recette::dashboard` ; changer une catégorie émet `arnod://projet` en
//! portée `recette`. L'export passe par le sélecteur du système, appelé depuis Rust.

use std::sync::Mutex;

use serde::Deserialize;
use tauri::{Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use super::campaigns::keep_reportable;
use super::decision::picked_path;
use crate::error::{CommandError, CommandErrorKind};
use crate::recette::dashboard::{
    self, DashboardTarget, DashboardView, FailureCategory, ProductDashboard, VersionDashboard,
};
use crate::recette::{camp_files, campaigns, store};
use crate::results::ResultBook;
use crate::state::AppState;
use crate::windows::{self, ProjectScope};

/// TB1 : tableau de bord des produits (6.7-a).
#[tauri::command]
pub fn recette_dashboard(
    state: State<'_, AppState>,
    project: Uuid,
) -> Result<DashboardView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    Ok(dashboard::products_view(&ctx.root, &products))
}

/// TB2 : un produit par version (6.7-b).
#[tauri::command]
pub fn recette_dashboard_product(
    state: State<'_, AppState>,
    project: Uuid,
    product: String,
) -> Result<ProductDashboard, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    dashboard::product_view(&ctx.root, &products, &product)
}

/// TB3, TB4 : une version sur un environnement (`None` : celui de décision) et ses échecs.
#[tauri::command]
pub fn recette_dashboard_version(
    state: State<'_, AppState>,
    results: State<'_, Mutex<ResultBook>>,
    project: Uuid,
    version: String,
    environment: Option<String>,
) -> Result<VersionDashboard, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let mut view = dashboard::version_view(&ctx.root, &products, &version, environment.as_deref())?;
    let shown = view.environment.clone().unwrap_or_default();
    keep_reportable(&results, project, &shown, &mut view.failures)?;
    Ok(view)
}

/// TB4 : « Changer la catégorie » d'un échec (6.7-d).
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn recette_failure_category(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
    campaign: String,
    environment: String,
    number: u32,
    path: String,
    category: FailureCategory,
) -> Result<(), CommandError> {
    let ctx = state.project_ctx(project)?;
    camp_files::set_category(
        &ctx.root,
        &version,
        &campaign,
        &environment,
        number,
        &path,
        category,
    )?;
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Recette,
        None,
    );
    Ok(())
}

/// Format d'un export du tableau de bord (TB5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum DashboardFormat {
    Html,
    Pdf,
}

/// TB5 : « Exporter » le niveau affiché, en HTML autonome ou en PDF ; rend le chemin écrit.
#[tauri::command]
pub async fn recette_dashboard_export(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    target: DashboardTarget,
    format: DashboardFormat,
) -> Result<Option<String>, CommandError> {
    let ctx = state.project_ctx(project)?;
    let name = state.project_name(project)?;
    let products = store::read(&ctx.root)?;
    let ms = crate::workbench::now_ms();
    let stamp = campaigns::stamp(ms).replace('T', " à ");
    let doc = dashboard::export_doc(&ctx.root, &products, &target, &name, &stamp)?;
    let (ext, label) = match format {
        DashboardFormat::Html => ("html", "Page HTML"),
        DashboardFormat::Pdf => ("pdf", "PDF"),
    };
    let file = format!("{}.{ext}", dashboard::export_name(&target, &products));
    let picked = window
        .dialog()
        .file()
        .set_title("Exporter le tableau de bord")
        .set_file_name(file)
        .add_filter(label, &[ext])
        .set_parent(&window)
        .blocking_save_file();
    let Some(path) = picked_path(picked)? else {
        return Ok(None);
    };
    let bytes = match format {
        DashboardFormat::Html => doc.to_html().into_bytes(),
        DashboardFormat::Pdf => doc.to_pdf(),
    };
    let to = path.clone();
    tauri::async_runtime::spawn_blocking(move || std::fs::write(&to, bytes))
        .await
        .map_err(|e| CommandError::new(CommandErrorKind::Io, e.to_string()))?
        .map_err(|e| CommandError::io("Écriture impossible", &path, &e))?;
    Ok(Some(path.to_string_lossy().into_owned()))
}
