//! Tests de charge (`docs/plan-v9.md`, lot D : CH1, CH2 ; R5, R7 ; écrans 5.4-a, 5.4-b) :
//! réglage d'une charge sur un test, lancement, avancement diffusé par `arnod://charge`, arrêt,
//! export.

use std::sync::Arc;

use tauri::{AppHandle, Emitter, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use super::dashboard::DashboardFormat;
use super::decision::picked_path;
use crate::error::{CommandError, CommandErrorKind};
use crate::load::run::{self as load_run, Loads, Sink};
use crate::load::{self, Plan, Report, Settings};
use crate::recette::campaigns;
use crate::state::AppState;
use crate::workbench::Workbench;

/// Avancement d'une charge (`Report`), chaque seconde puis à la fin.
pub const LOAD_EVENT: &str = "arnod://charge";

fn absent() -> CommandError {
    CommandError::new(
        CommandErrorKind::NotFound,
        "Cette charge n'est plus gardée sur le poste.",
    )
}

/// Réglage d'une charge du test `test` dans l'environnement `environment` (5.4-a).
#[tauri::command]
pub fn load_plan(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    loads: State<'_, Arc<Loads>>,
    project: Uuid,
    test: String,
    environment: String,
) -> Result<Plan, CommandError> {
    let ctx = state.project_ctx(project)?;
    load_run::plan(&loads, &bench, &ctx, &test, &environment)
}

/// Lance la charge (CH1) ; refusée sans `confirmed` sur un environnement protégé (R5). Rend
/// l'état de départ, la suite arrive par `arnod://charge`.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn load_start(
    app: AppHandle,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    loads: State<'_, Arc<Loads>>,
    project: Uuid,
    test: String,
    environment: String,
    settings: Settings,
    confirmed: bool,
) -> Result<Report, CommandError> {
    let ctx = state.project_ctx(project)?;
    let sink: Sink = Arc::new(move |report: &Report| {
        let _ = app.emit(LOAD_EVENT, report);
    });
    load_run::start(
        Arc::clone(&loads),
        Arc::clone(&bench),
        ctx,
        test,
        environment,
        settings,
        confirmed,
        sink,
    )
    .await
}

/// « Arrêter » (CH2) : la charge s'arrête, ce qui a été mesuré est gardé.
#[tauri::command]
pub fn load_stop(loads: State<'_, Arc<Loads>>, id: Uuid) -> bool {
    loads.stop(id)
}

/// « Exporter ▾ » : la charge `id` en HTML autonome ou en PDF ; rend le chemin écrit.
#[tauri::command]
pub async fn load_export(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    id: Uuid,
    format: DashboardFormat,
) -> Result<Option<String>, CommandError> {
    let ctx = state.project_ctx(project)?;
    let name = state.project_name(project)?;
    let report = load::find(&ctx.data_dir, project, id).ok_or_else(absent)?;
    let stamp = campaigns::stamp(report.started_at).replace('T', " à ");
    let doc = load::export_doc(&report, &name, &stamp);
    let (ext, label) = match format {
        DashboardFormat::Html => ("html", "Page HTML"),
        DashboardFormat::Pdf => ("pdf", "PDF"),
    };
    let picked = window
        .dialog()
        .file()
        .set_title("Exporter la charge")
        .set_file_name(format!("{}.{ext}", load::export_name(&report)))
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
