//! Domaine « requêtes » : lecture, enregistrement, envoi et vérifications proposées.

use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager, State, WebviewWindow};
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::history;
use crate::network::phases;
use crate::request::assertions::{self, ResponseData};
use crate::request::model::{Assertion, Example, Request};
use crate::request::{example, file, inherit};
use crate::results::{RequestResult, ResultBook, ResultChange};
use crate::state::AppState;
use crate::statuses::Statuses;
use crate::tree;
use crate::watch;
use crate::windows::{self, ProjectScope};
use crate::workbench::{SendOutcome, Workbench};

#[tauri::command]
pub fn request_read(
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
) -> Result<Request, CommandError> {
    let root = state.project_ctx(project)?.root;
    let absolute = tree::resolve(&root, &path)?;
    let mut request = file::read(&absolute)?;
    // Version que l'éditeur va modifier : un enregistrement sur une version plus récente est
    // refusé (lot I, R8).
    watch::acknowledge(&absolute);
    // Héritage des dossiers et de la collection, pour l'éditeur (R3, R4).
    request.inherited = inherit::resolve(&root, &path);
    // V3 lot C : attente, délai, assertions et extractions d'une connexion WebSocket.
    crate::websocket::store::merge(&root, &path, &mut request);
    // V5 : opération, version, action et options d'une requête SOAP.
    crate::soap::store::merge(&root, &path, &mut request);
    Ok(request)
}

#[tauri::command]
pub fn request_save(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    request: Request,
) -> Result<(), CommandError> {
    let run = || {
        let root = state.project_ctx(project)?.root;
        let absolute = tree::resolve(&root, &path)?;
        watch::check_unchanged(&absolute)?;
        file::write(&absolute, &request)?;
        // V3 lot C : ce que le schéma WebSocket n'a pas, dans `extensions.arnod` (R7).
        crate::websocket::store::save(&root, &path, &request)?;
        crate::soap::store::save(&root, &path, &request)?;
        Ok::<_, CommandError>(root)
    };
    let result = run();
    if let Ok(root) = &result {
        // V8 lot C (R7) : une modification enregistrée lève le repère « à revoir » du test.
        super::review::lift_on_save(window.app_handle(), project, root, &path);
        windows::project_changed(
            window.app_handle(),
            window.label(),
            project,
            ProjectScope::Request,
            Some(path.as_str()),
        );
    }
    result.map(|_| ())
}

/// Avancement d'un envoi en cours, diffusé par `arnod://envoi` (5.1-a, étude des parcours E1).
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct SendProgress {
    pub project_id: Uuid,
    pub path: String,
    pub progress: phases::Progress,
}

/// Envoie la requête telle qu'elle est dans l'éditeur, enregistrée ou non (E1).
/// `path` situe la requête pour l'héritage de ses dossiers (R3, R4). Le début
/// et la fin de l'envoi sont gardés et diffusés à toutes les fenêtres (R5).
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn request_send(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    results: State<'_, Mutex<ResultBook>>,
    project: Uuid,
    exec_id: Uuid,
    environment: String,
    path: Option<String>,
    request: Request,
    confirmed: bool,
) -> Result<SendOutcome, CommandError> {
    let ctx = state.project_ctx(project)?;
    // Version envoyée, telle que l'éditeur l'a, gardée avec le résultat
    // (`docs/plan-mvp-e-tests-etapes.md`, R12).
    let version = request.clone();
    let mut request = request;
    request.inherited = path
        .as_deref()
        .map(|path| inherit::resolve(&ctx.root, path))
        .unwrap_or_default();
    // Scripts gardés dans le fichier, exécutés à l'envoi (`docs/plan-v4.md`, R10).
    request.scripts = path
        .as_deref()
        .and_then(|path| crate::tree::resolve(&ctx.root, path).ok())
        .and_then(|full| crate::request::file::read(&full).ok())
        .map(|saved| saved.scripts)
        .unwrap_or_default();
    bench.precheck(&ctx, &environment, &request, confirmed)?;
    if let Some(path) = path.as_deref() {
        let started = results.lock().map(|mut book| book.start(project, path));
        if let Ok(result) = started {
            share(&window, result);
        }
    }
    // 5.1-a (E1) : chaque phase franchie est diffusée, pour une chronologie en direct.
    let sending = bench.send(&ctx, exec_id, &environment, request, confirmed);
    let sent = match path.clone() {
        Some(path) => {
            let app = window.app_handle().clone();
            let observer: phases::Observer = Arc::new(move |progress| {
                let _ = app.emit(
                    windows::events::SEND_PROGRESS,
                    SendProgress {
                        project_id: project,
                        path: path.clone(),
                        progress,
                    },
                );
            });
            phases::observed(observer, sending).await
        }
        None => sending.await,
    };
    if let Some(path) = path.as_deref() {
        // 5.1-c bis : chaque réponse reçue rejoint l'historique de la requête, sur le poste
        // (H1), avant la diffusion du résultat qui le fait relire.
        if let Ok(outcome) = &sent {
            let _ = history::record(
                &ctx.data_dir,
                project,
                path,
                history::entry_of(outcome, now_ms()),
            );
        }
        let finished = results.lock().map(|mut book| {
            let result = book.finish(project, path, &sent, now_ms());
            if sent.is_ok() {
                book.keep_request(project, path, version).unwrap_or(result)
            } else {
                result
            }
        });
        if let Ok(result) = finished {
            share(&window, result);
        }
        // Statut de la requête dans la barre latérale ; un envoi annulé ne change rien (R4).
        match &sent {
            Ok(outcome) => {
                bench.record_status(&ctx, path, outcome.passed, Some(outcome.response.status))
            }
            Err(error) if error.kind != CommandErrorKind::Cancelled => {
                bench.record_status(&ctx, path, false, None);
            }
            Err(_) => {}
        }
    }
    sent
}

/// Statut de la dernière exécution de chaque requête du projet
/// (`docs/plan-fin-premier-usage.md`, R5).
#[tauri::command]
pub fn request_statuses(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
) -> Result<Statuses, CommandError> {
    let ctx = state.project_ctx(project)?;
    Ok(bench.statuses(&ctx))
}

/// Ignore l'échec d'une vérification dans le dernier résultat d'une requête (R7) :
/// le résultat est recalculé, diffusé à toutes les fenêtres, et le statut suit.
#[tauri::command]
pub fn result_ignore_check(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    results: State<'_, Mutex<ResultBook>>,
    project: Uuid,
    path: String,
    check: String,
) -> Result<RequestResult, CommandError> {
    let ctx = state.project_ctx(project)?;
    let result = results
        .lock()
        .map_err(|_| {
            CommandError::new(
                CommandErrorKind::Io,
                "Les résultats sont indisponibles : redémarrez l'application.",
            )
        })?
        .ignore(project, &path, &check)?;
    if let Some(outcome) = &result.outcome {
        bench.record_status(&ctx, &path, outcome.passed, Some(outcome.response.status));
    }
    share(&window, result.clone());
    Ok(result)
}

/// Lève l'ignorance d'une vérification dans le dernier résultat (« Annuler » après « Retirer »,
/// étude des parcours E6, X11) : le verdict est recalculé, diffusé, et le statut suit.
#[tauri::command]
pub fn result_unignore_check(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    results: State<'_, Mutex<ResultBook>>,
    project: Uuid,
    path: String,
    check: String,
) -> Result<RequestResult, CommandError> {
    let ctx = state.project_ctx(project)?;
    let result = results
        .lock()
        .map_err(|_| {
            CommandError::new(
                CommandErrorKind::Io,
                "Les résultats sont indisponibles : redémarrez l'application.",
            )
        })?
        .unignore(project, &path, &check)?;
    if let Some(outcome) = &result.outcome {
        bench.record_status(&ctx, &path, outcome.passed, Some(outcome.response.status));
    }
    share(&window, result.clone());
    Ok(result)
}

/// Diffuse le résultat d'un envoi à toutes les fenêtres (R5).
pub(crate) fn share(window: &WebviewWindow, result: RequestResult) {
    let _ = window.app_handle().emit(
        windows::events::RESULT,
        ResultChange {
            result,
            origin: window.label().to_owned(),
        },
    );
}

pub(crate) fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

/// Dernier résultat d'une requête, pour une fenêtre qui s'ouvre (D2).
#[tauri::command]
pub fn request_result(
    results: State<'_, Mutex<ResultBook>>,
    project: Uuid,
    path: String,
) -> Option<RequestResult> {
    results
        .lock()
        .ok()
        .and_then(|book| book.get(project, &path).cloned())
}

#[tauri::command]
pub fn request_cancel(bench: State<'_, Arc<Workbench>>, exec_id: Uuid) {
    bench.cancel(exec_id);
}

/// Réponse sur laquelle proposer des vérifications (R10).
#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ProposeInput {
    pub status: u16,
    pub duration_ms: u64,
    pub headers: Vec<(String, String)>,
    pub body: String,
}

#[tauri::command]
pub fn request_propose_assertions(response: ProposeInput) -> Vec<Assertion> {
    assertions::propose(&ResponseData {
        status: response.status,
        duration_ms: response.duration_ms,
        headers: response.headers,
        body: response.body,
    })
}

/// Réponse reçue à reprendre comme réponse attendue (R7).
#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ExampleInput {
    pub status: u16,
    pub status_text: String,
    pub headers: Vec<(String, String)>,
    pub body: String,
}

#[tauri::command]
pub fn request_example_from_response(response: ExampleInput, name: String) -> Example {
    example::from_response(
        &name,
        response.status,
        &response.status_text,
        &response.headers,
        &response.body,
    )
}
