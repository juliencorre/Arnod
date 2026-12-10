//! Tests de sécurité (`docs/plan-v9.md`, lot C : SE1, SE2 ; R5, R6 ; écrans 3.6-a, 3.6-b) :
//! contrôles proposés pour un contrat, lancés dans l'environnement du projet, résultat gardé sur
//! le poste, export et anomalie tirée d'un constat.

use std::sync::Arc;

use tauri::{State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use super::dashboard::DashboardFormat;
use super::decision::picked_path;
use crate::error::{CommandError, CommandErrorKind};
use crate::recette::ano_files::{self, AnomalyProposal};
use crate::recette::{campaigns, store};
use crate::security::{self, CheckKind, Plan, Report};
use crate::state::AppState;
use crate::workbench::Workbench;

fn absent() -> CommandError {
    CommandError::new(
        CommandErrorKind::NotFound,
        "Ce résultat de sécurité n'est plus gardé sur le poste.",
    )
}

/// Contrôles proposés pour le contrat `contract` dans l'environnement `environment` (3.6-a),
/// avec le dernier résultat gardé.
#[tauri::command]
pub fn security_plan(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    contract: String,
    environment: String,
) -> Result<Plan, CommandError> {
    let ctx = state.project_ctx(project)?;
    let (_, env) = bench.variables(&ctx, &environment)?;
    let (title, probes, refused) = match security::run::probes(&ctx, &contract) {
        Ok((parsed, probes)) => (parsed.title, probes, None),
        Err(error) => (contract.clone(), Vec::new(), Some(error.message)),
    };
    let kinds = security::kinds(&probes);
    let refused = refused.or_else(|| {
        kinds
            .is_empty()
            .then(|| "Ce contrat n'a aucune opération à contrôler.".to_owned())
    });
    Ok(Plan {
        total: probes.len(),
        last: security::last(&ctx.data_dir, project, &contract),
        contract,
        title,
        environment: env.name,
        protected: env.protected,
        kinds,
        refused,
    })
}

/// Lance les contrôles des natures `kinds` (3.6-b) ; refusé sans `confirmed` sur un
/// environnement protégé quand un contrôle écrit (R5).
#[tauri::command]
pub async fn security_run(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    contract: String,
    environment: String,
    kinds: Vec<CheckKind>,
    confirmed: bool,
) -> Result<Report, CommandError> {
    let ctx = state.project_ctx(project)?;
    security::run::run(&bench, &ctx, &contract, &environment, &kinds, confirmed).await
}

/// « Exporter ▾ » : le résultat `id` en HTML autonome ou en PDF ; rend le chemin écrit.
#[tauri::command]
pub async fn security_export(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    id: Uuid,
    format: DashboardFormat,
) -> Result<Option<String>, CommandError> {
    let ctx = state.project_ctx(project)?;
    let name = state.project_name(project)?;
    let report = security::find(&ctx.data_dir, project, id).ok_or_else(absent)?;
    let stamp = campaigns::stamp(report.at).replace('T', " à ");
    let doc = security::export_doc(&report, &name, &stamp);
    let (ext, label) = match format {
        DashboardFormat::Html => ("html", "Page HTML"),
        DashboardFormat::Pdf => ("pdf", "PDF"),
    };
    let picked = window
        .dialog()
        .file()
        .set_title("Exporter les contrôles de sécurité")
        .set_file_name(format!("{}.{ext}", security::export_name(&report)))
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

/// « Créer une anomalie » d'un constat (3.6-b) : brouillon prérempli, sans requête d'origine.
#[tauri::command]
pub fn security_anomaly_proposal(
    state: State<'_, AppState>,
    project: Uuid,
    id: Uuid,
    kind: CheckKind,
) -> Result<AnomalyProposal, CommandError> {
    let ctx = state.project_ctx(project)?;
    let report = security::find(&ctx.data_dir, project, id).ok_or_else(absent)?;
    let finding = report
        .results
        .iter()
        .find(|r| r.kind == kind)
        .ok_or_else(absent)?;
    let products = store::read(&ctx.root)?;
    Ok(ano_files::propose_finding(&products, &report, finding))
}
