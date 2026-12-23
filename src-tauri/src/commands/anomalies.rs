//! Anomalies (`docs/plan-v7.md`, lot E1 : AN1, AN2 ; R5, R7 ; écrans 6.4-a à 6.4-e). Tout
//! s'écrit sous `recette/anomalies/` ; chaque modification émet `arnod://projet` en portée
//! `recette`. Le rejeu passe par l'établi, dans l'environnement de l'anomalie ; son issue est
//! écrite à la fin du run.

use std::sync::{Arc, Mutex};

use tauri::{Manager, State, WebviewWindow};
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::recette::ano_files::{
    self, AnomaliesView, AnomalyProposal, AnomalyStatusChange, AnomalyView, NewAnomalyPlace,
};
use crate::recette::anomalies::{self, AnomalyDraft, Resolution};
use crate::recette::{self as recette, campaigns, store};
use crate::results::ResultBook;
use crate::state::AppState;
use crate::windows::{self, ProjectScope};
use crate::workbench::{ItemStatus, RunView, Workbench};

fn changed(window: &WebviewWindow, project: Uuid) {
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Recette,
        None,
    );
}

fn now() -> String {
    campaigns::stamp(crate::workbench::now_ms())
}

/// Section « Anomalies » et tableau par version (6.4-b).
#[tauri::command]
pub fn recette_anomalies(
    state: State<'_, AppState>,
    project: Uuid,
) -> Result<AnomaliesView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    Ok(ano_files::view(&ctx.root, &products))
}

/// Une anomalie (6.4-c).
#[tauri::command]
pub fn recette_anomaly(
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
) -> Result<AnomalyView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    ano_files::anomaly(&ctx.root, &products, &id)
}

fn last_result(
    results: &State<'_, Mutex<ResultBook>>,
    project: Uuid,
    path: &str,
) -> Result<crate::results::RequestResult, CommandError> {
    let book = results
        .lock()
        .map_err(|_| CommandError::new(CommandErrorKind::Io, "Résultats indisponibles."))?;
    book.get(project, path).cloned().ok_or_else(|| {
        CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Envoyez d'abord la requête : l'anomalie part d'un résultat en échec.",
        )
    })
}

/// AN1 : brouillon prérempli depuis le dernier résultat de la requête (6.4-a), ou l'anomalie
/// ouverte qui le signale déjà (6.4-a bis).
#[tauri::command]
pub fn recette_anomaly_proposal(
    state: State<'_, AppState>,
    results: State<'_, Mutex<ResultBook>>,
    project: Uuid,
    path: String,
) -> Result<AnomalyProposal, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    let result = last_result(&results, project, &path)?;
    ano_files::propose(&ctx.root, &products, &result)
}

/// AN1 : crée l'anomalie ; ses pièces jointes viennent du dernier résultat de la requête. `place` :
/// le produit et la version à créer avec elle, dans un projet qui n'en a pas.
#[tauri::command]
pub fn recette_anomaly_create(
    window: WebviewWindow,
    state: State<'_, AppState>,
    results: State<'_, Mutex<ResultBook>>,
    project: Uuid,
    draft: AnomalyDraft,
    place: Option<NewAnomalyPlace>,
) -> Result<String, CommandError> {
    let root = state.project_ctx(project)?.root;
    let result = last_result(&results, project, &draft.origin.request).ok();
    let (result, by, at) = (result.as_ref(), recette::author(), now());
    let id = match place {
        Some(place) => ano_files::create_in_new_place(&root, &place, draft, result, &by, &at)?,
        None => ano_files::create(&root, &store::read(&root)?, draft, result, &by, &at)?,
    };
    changed(&window, project);
    Ok(id)
}

fn edit(
    window: &WebviewWindow,
    state: &State<'_, AppState>,
    project: Uuid,
    id: &str,
    change: impl FnOnce(&mut anomalies::Anomaly, &str, &str) -> Result<(), CommandError>,
) -> Result<AnomalyView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let by = recette::author();
    let at = now();
    let a = ano_files::update(&ctx.root, id, |a| change(a, &by, &at))?;
    changed(window, project);
    Ok(ano_files::with_names(&ctx.root, &products, a))
}

/// 6.4-a bis : « Ajouter à ANO-… » : le même échec, constaté à nouveau.
#[tauri::command]
pub fn recette_anomaly_occurrence(
    window: WebviewWindow,
    state: State<'_, AppState>,
    results: State<'_, Mutex<ResultBook>>,
    project: Uuid,
    id: String,
    path: String,
) -> Result<AnomalyView, CommandError> {
    let when = last_result(&results, project, &path)
        .ok()
        .and_then(|r| r.received_at)
        .map(ano_files::stamp_seconds)
        .unwrap_or_default();
    let text = if when.is_empty() {
        "Constatée à nouveau".to_owned()
    } else {
        format!("Constatée à nouveau le {}", when.replace('T', " à "))
    };
    edit(&window, &state, project, &id, |a, by, at| {
        anomalies::occurrence(a, &text, by, at)
    })
}

/// AN2 : « Changer le statut ▾ » (6.4-c), avec un commentaire facultatif.
#[tauri::command]
pub fn recette_anomaly_status(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
    change: AnomalyStatusChange,
) -> Result<AnomalyView, CommandError> {
    edit(&window, &state, project, &id, |a, by, at| {
        anomalies::set_status(a, change.status, &change.comment, by, at)
    })
}

/// « Ajouter un commentaire… » (6.4-c).
#[tauri::command]
pub fn recette_anomaly_comment(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
    text: String,
) -> Result<AnomalyView, CommandError> {
    edit(&window, &state, project, &id, |a, by, at| {
        anomalies::comment(a, &text, by, at)
    })
}

/// « Clôturer l'anomalie » (6.4-d) : seulement après un rejeu réussi (R7).
#[tauri::command]
pub fn recette_anomaly_close(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
    resolution: Resolution,
) -> Result<AnomalyView, CommandError> {
    edit(&window, &state, project, &id, |a, by, at| {
        anomalies::close(a, resolution, by, at)
    })
}

/// « 📎 … » : une pièce jointe, en texte.
#[tauri::command]
pub fn recette_anomaly_attachment(
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
    name: String,
) -> Result<String, CommandError> {
    let ctx = state.project_ctx(project)?;
    ano_files::attachment(&ctx.root, &id, &name)
}

/// Ce que vérifie le rejeu : chaque assertion de la requête d'origine, réussie ou non.
fn replay_outcome(run: &RunView, request: &str, test: Option<&str>) -> (bool, Vec<String>) {
    let played: Vec<_> = run
        .items
        .iter()
        .filter(|i| match test {
            Some(t) => i.test.as_deref() == Some(t),
            None => i.path == request,
        })
        .collect();
    let passed = !run.cancelled
        && !played.is_empty()
        && played
            .iter()
            .all(|i| matches!(i.status, ItemStatus::Passed));
    let mut lines = Vec::new();
    for item in played.iter().filter(|i| i.path == request) {
        for a in &item.assertions {
            let text = match (&a.actual, &a.message) {
                (_, Some(m)) if !a.passed => m.trim_end_matches('.').to_owned(),
                (Some(actual), _) => format!("{} = {actual}", a.target),
                _ => a.target.clone(),
            };
            lines.push((a.passed, text));
        }
        if let Some(error) = &item.error {
            lines.push((false, error.clone()));
        }
    }
    if run.cancelled {
        lines.push((false, "Rejeu arrêté".to_owned()));
    }
    (passed, ano_files::replay_checks(&lines))
}

/// R7 : « ▶ Rejouer le test » dans l'environnement de l'anomalie ; l'issue est écrite à la fin
/// du run, et la recette diffusée.
#[tauri::command]
pub fn recette_anomaly_replay(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    id: String,
    confirmed: bool,
) -> Result<RunView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let view = ano_files::anomaly(&ctx.root, &products, &id)?;
    let a = view.anomaly;
    if !a.status.is_open() {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!(
                "L'anomalie est « {} » : rouvrez-la pour la rejouer.",
                a.status.label()
            ),
        ));
    }
    let target = a
        .origin
        .test
        .clone()
        .unwrap_or_else(|| a.origin.request.clone());
    let request = a.origin.request.clone();
    let test = a.origin.test.clone();
    let app = window.app_handle().clone();
    let finish: crate::workbench::RunFinish = Box::new(move |ctx, run| {
        let (passed, checks) = replay_outcome(run, &request, test.as_deref());
        let at = campaigns::stamp(run.finished_at.unwrap_or(run.started_at));
        let by = recette::author();
        let _ = ano_files::update(&ctx.root, &id, |a| {
            anomalies::record_replay(a, passed, checks, &by, &at);
            Ok(())
        });
        windows::project_changed(&app, "", ctx.id, ProjectScope::Recette, None);
    });
    let run = bench.start_run_then(&ctx, &a.environment, vec![target], confirmed, finish)?;
    windows::run_started(&window, project, &run);
    Ok(run)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::request::assertions::AssertionResult;
    use crate::workbench::RunItem;

    fn item(path: &str, test: &str, status: &str, assertions: Vec<AssertionResult>) -> RunItem {
        serde_json::from_value(serde_json::json!({
            "path": path, "name": path, "method": "GET", "status": status, "httpStatus": null,
            "durationMs": null, "slow": false, "assertions": assertions, "error": null,
            "test": test, "step": 1, "extracted": [], "flow": { "kind": "request" }
        }))
        .unwrap()
    }

    fn run(items: Vec<RunItem>) -> RunView {
        let mut view: RunView = serde_json::from_value(serde_json::json!({
            "id": Uuid::nil(), "number": 1, "folder": "", "environment": "Recette",
            "concurrency": 1, "startedAt": 0, "finishedAt": 0, "finished": true,
            "cancelled": false, "items": [], "revision": 1
        }))
        .unwrap();
        view.items = items;
        view
    }

    fn check(
        target: &str,
        passed: bool,
        actual: Option<&str>,
        message: Option<&str>,
    ) -> AssertionResult {
        AssertionResult {
            id: target.to_owned(),
            target: target.to_owned(),
            passed,
            message: message.map(str::to_owned),
            actual: actual.map(str::to_owned),
            ignored: false,
        }
    }

    #[test]
    fn r7_le_rejeu_reussit_si_toutes_les_etapes_du_test_reussissent() {
        let mut run = run(vec![
            item(
                "t/a.yml",
                "t",
                "passed",
                vec![check("status", true, Some("201"), None)],
            ),
            item("t/b.yml", "t", "passed", vec![]),
        ]);
        let (passed, checks) = replay_outcome(&run, "t/a.yml", Some("t"));
        assert!(passed);
        assert_eq!(checks, ["status = 201 ✓"]);
        run.items[1].status = ItemStatus::Failed;
        assert!(!replay_outcome(&run, "t/a.yml", Some("t")).0);
        run.items[0].assertions = vec![check(
            "headers.Location",
            false,
            None,
            Some("En-tête Location attendu."),
        )];
        let (_, checks) = replay_outcome(&run, "t/a.yml", Some("t"));
        assert_eq!(checks, ["En-tête Location attendu ✕"]);
        run.cancelled = true;
        assert!(!replay_outcome(&run, "t/a.yml", Some("t")).0);
    }
}
