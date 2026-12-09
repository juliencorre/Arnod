//! Domaine « étapes » : catalogue des natures d'étape et reconnaissance de ce
//! que l'on colle (docs/plan-accueil-non-classes.md, K1, A2), index signé, nouveautés et
//! épinglage par projet (V6 lot A, `docs/plan-v6.md`, CA1 à CA4).

use std::sync::Arc;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, Runtime, State, WebviewWindow};
use uuid::Uuid;

use crate::error::CommandError;
use crate::http::Cancel;
use crate::network::now_ms;
use crate::state::AppState;
use crate::steps::{self, Detection, StepCatalog, index};
use crate::windows::{self, ProjectScope};
use crate::workbench::Workbench;

/// Natures disponibles sur ce poste, vues depuis le projet `project` (K1, 4.4-c).
#[tauri::command]
pub fn steps_catalog(
    state: State<'_, AppState>,
    project: Option<Uuid>,
) -> Result<StepCatalog, CommandError> {
    let root = match project {
        Some(project) => Some(state.project_ctx(project)?.root),
        None => None,
    };
    Ok(steps::catalog(state.data_dir(), root.as_deref()))
}

/// Nature reconnue de `input`, ou `null` (A2, R2).
#[tauri::command]
pub fn steps_detect(input: String) -> Option<Detection> {
    steps::detect(&input)
}

/// « Vérifier maintenant » (CA3, R1) : télécharge l'index et sa signature, les vérifie avec
/// la clé embarquée et les met en cache ; un échec garde l'index en service.
#[tauri::command]
pub async fn steps_check(
    window: WebviewWindow,
    bench: State<'_, Arc<Workbench>>,
) -> Result<index::Check, CommandError> {
    let (Some(url), Some(key)) = (index::SOURCE_URL, index::PUBLIC_KEY) else {
        return Ok(index::not_configured());
    };
    let data_dir = window.state::<AppState>().data_dir().to_path_buf();
    let base = url.trim_end_matches('/');
    let cancel = Cancel::new();
    let stall = Duration::from_secs(30);
    let network = bench.network();
    let bytes = network
        .download(
            &format!("{base}/index.json"),
            index::MAX_INDEX_BYTES,
            stall,
            &cancel,
            |_, _| {},
        )
        .await?;
    let signature = network
        .download(
            &format!("{base}/index.sig"),
            4096,
            stall,
            &cancel,
            |_, _| {},
        )
        .await?;
    index::receive(
        &data_dir,
        key,
        &bytes,
        &String::from_utf8_lossy(&signature),
        now_ms(),
    )
}

/// Les nouveautés du catalogue sont vues (4.4-a) : la barre d'état ne les annonce plus.
#[tauri::command]
pub fn steps_seen(state: State<'_, AppState>) -> Result<(), CommandError> {
    let (current, _) = index::current(state.data_dir(), index::PUBLIC_KEY);
    index::mark_seen(state.data_dir(), &current.version)
}

/// Épingle une nature du catalogue dans le projet à `version`, ou la retire (`null`) (CA2, R3,
/// R4) ; rend le catalogue vu depuis le projet.
#[tauri::command]
pub fn steps_pin(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    nature: String,
    version: Option<String>,
) -> Result<StepCatalog, CommandError> {
    let root = state.project_ctx(project)?.root;
    let (current, _) = index::current(state.data_dir(), index::PUBLIC_KEY);
    index::pin(&root, &current, &nature, version.as_deref())?;
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Steps,
        None,
    );
    Ok(steps::catalog(state.data_dir(), Some(&root)))
}

/// « Exécuter » une nature du catalogue depuis l'accueil (2.1-a ter, V6 lot B) : son module
/// WebAssembly joue l'étape sur les valeurs du formulaire, hors du fil du runtime.
#[tauri::command]
pub async fn steps_run(
    nature: String,
    subject: String,
    values: std::collections::BTreeMap<String, String>,
) -> Result<steps::run::StepRunResult, CommandError> {
    let invalid = |message: String| {
        CommandError::new(crate::error::CommandErrorKind::InvalidRequest, message)
    };
    let definition = steps::find(&nature).ok_or_else(|| {
        invalid(format!(
            "La nature d'étape « {nature} » n'est pas disponible."
        ))
    })?;
    let values = steps::values::normalize(&definition, &values).map_err(|reason| {
        let mut chars = reason.chars();
        let first: String = chars
            .next()
            .map(|c| c.to_uppercase().collect())
            .unwrap_or_default();
        invalid(format!("{first}{}.", chars.as_str()))
    })?;
    tauri::async_runtime::spawn_blocking(move || {
        steps::run::execute(&definition, &subject, &values)
    })
    .await
    .map_err(|error| invalid(format!("L'étape s'est arrêtée : {error}.")))
}

/// Capture d'une action IHM (V6 lot C, 4.3-i) en adresse `data:` : la CSP n'ouvre que `data:`
/// aux images, et la capture reste sur le poste, hors du projet.
#[tauri::command]
pub fn ui_capture(
    state: State<'_, AppState>,
    project: Uuid,
    file: String,
) -> Result<String, CommandError> {
    let root = crate::ui::captures_root(state.data_dir(), project);
    crate::ui::capture_data_url(&root, &file)
        .map_err(|message| CommandError::new(crate::error::CommandErrorKind::NotFound, message))
}

/// Gestes enregistrés jusqu'ici (`ui::record::Recording`), à chaque geste et à la fermeture du
/// navigateur (V6 lot D1, IH3).
pub const UI_RECORDING_EVENT: &str = "arnod://ihm-enregistrement";

/// Enregistrement IHM en cours : un seul à la fois sur le poste.
#[derive(Default)]
pub struct UiRecorder(std::sync::Mutex<Option<crate::ui::record::Recorder>>);

/// « ● Enregistrer dans le navigateur » (4.3-h, IH3) : ouvre le navigateur du poste, avec sa
/// fenêtre, sur `url` ; chaque geste est diffusé par `arnod://ihm-enregistrement`. Rend la
/// version du navigateur.
#[tauri::command]
pub async fn ui_record_start<R: Runtime>(
    app: AppHandle<R>,
    url: String,
) -> Result<String, CommandError> {
    let invalid = |message: String| {
        CommandError::new(crate::error::CommandErrorKind::InvalidRequest, message)
    };
    let busy = app
        .state::<UiRecorder>()
        .0
        .lock()
        .map(|current| current.is_some())
        .unwrap_or(false);
    if busy {
        return Err(invalid(
            "Un enregistrement est déjà en cours : arrêtez-le d'abord.".to_owned(),
        ));
    }
    let emitter = app.clone();
    let sink: crate::ui::record::Sink = Arc::new(move |recording| {
        let _ = emitter.emit(UI_RECORDING_EVENT, recording);
    });
    let recorder = tauri::async_runtime::spawn_blocking(move || {
        crate::ui::record::Recorder::start(&url, false, sink)
    })
    .await
    .map_err(|error| invalid(format!("Le navigateur ne s'est pas ouvert : {error}.")))?
    .map_err(invalid)?;
    let browser = recorder.browser.clone();
    if let Ok(mut current) = app.state::<UiRecorder>().0.lock() {
        *current = Some(recorder);
    }
    Ok(browser)
}

/// « Arrêter » : ferme le navigateur et rend les gestes enregistrés (vide sans enregistrement).
#[tauri::command]
pub async fn ui_record_stop<R: Runtime>(
    app: AppHandle<R>,
) -> Result<crate::ui::record::Recording, CommandError> {
    let recorder = app
        .state::<UiRecorder>()
        .0
        .lock()
        .ok()
        .and_then(|mut current| current.take());
    let Some(recorder) = recorder else {
        return Ok(crate::ui::record::Recording {
            closed: true,
            ..Default::default()
        });
    };
    tauri::async_runtime::spawn_blocking(move || recorder.stop())
        .await
        .map_err(|error| {
            CommandError::new(
                crate::error::CommandErrorKind::InvalidRequest,
                format!("L'enregistrement ne s'est pas arrêté : {error}."),
            )
        })
}
