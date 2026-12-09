//! Domaine « étapes » : catalogue des natures d'étape et reconnaissance de ce
//! que l'on colle (docs/plan-accueil-non-classes.md, K1, A2), index signé, nouveautés et
//! épinglage par projet (V6 lot A, `docs/plan-v6.md`, CA1 à CA4).

use std::sync::Arc;
use std::time::Duration;

use tauri::{Manager, State, WebviewWindow};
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
