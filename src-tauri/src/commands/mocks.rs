//! Domaine « mocks » (`docs/plan-v5.md`, lot D, MK1 à MK3, R10) : déclarer, démarrer, régler
//! et suivre un mock. Les mocks en cours sont diffusés par `arnod://mocks` (barre d'état), chaque
//! appel reçu par `arnod://mock-appel` (journal en direct) ; une déclaration changée par
//! `arnod://projet` en portée `mocks`.

use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime, State, WebviewWindow};
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::mock::{
    self, MockCall, MockCreate, MockListener, MockProposal, MockSpec, MockView, Mocks, RunningMock,
    store,
};
use crate::state::AppState;
use crate::windows::{self, ProjectScope};

/// Mocks en cours (`Vec<RunningMock>`), après chaque démarrage ou arrêt.
pub const MOCKS_EVENT: &str = "arnod://mocks";
/// Appel reçu par un mock (`MockCallChange`).
pub const MOCK_CALL_EVENT: &str = "arnod://mock-appel";

/// Appel reçu par un mock, diffusé aux fenêtres.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct MockCallChange {
    pub project_id: Uuid,
    pub name: String,
    pub call: MockCall,
}

/// Diffuse les changements des mocks aux fenêtres.
pub struct AppMockListener<R: Runtime> {
    app: AppHandle<R>,
}

impl<R: Runtime> AppMockListener<R> {
    pub fn new(app: AppHandle<R>) -> Self {
        Self { app }
    }
}

impl<R: Runtime> MockListener for AppMockListener<R> {
    fn running_changed(&self, running: &[RunningMock]) {
        let _ = self.app.emit(MOCKS_EVENT, running);
    }

    fn called(&self, project: Uuid, name: &str, call: &MockCall) {
        let _ = self.app.emit(
            MOCK_CALL_EVENT,
            MockCallChange {
                project_id: project,
                name: name.to_owned(),
                call: call.clone(),
            },
        );
    }
}

fn changed(window: &WebviewWindow, project: Uuid, scope: ProjectScope) {
    windows::project_changed(window.app_handle(), window.label(), project, scope, None);
}

/// Mocks déclarés du projet, avec leur état (barre latérale, onglet).
#[tauri::command]
pub fn mock_list(
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
) -> Result<Vec<MockView>, CommandError> {
    let ctx = state.project_ctx(project)?;
    Ok(mocks.views(project, &ctx.root))
}

/// Mocks en cours, tous projets (barre d'état, 3.5-d).
#[tauri::command]
pub fn mock_running(mocks: State<'_, Arc<Mocks>>) -> Vec<RunningMock> {
    mocks.running()
}

/// Proposition de « Nouveau mock » pour un contrat du projet (3.5-a).
#[tauri::command]
pub fn mock_proposal(
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    contract: String,
) -> Result<MockProposal, CommandError> {
    let ctx = state.project_ctx(project)?;
    let taken: Vec<u16> = mocks.running().iter().map(|r| r.port).collect();
    mock::proposal(&ctx.root, &contract, &taken)
}

/// Le port est-il libre sur ce poste (« libre » de 3.5-a) ? Un port d'un mock en cours ne l'est pas.
#[tauri::command]
pub fn mock_port_free(port: u16) -> bool {
    port != 0 && mock::port_free(port)
}

/// Crée un mock (« Créer » ou « Créer et démarrer », 3.5-a).
#[tauri::command]
pub fn mock_create(
    window: WebviewWindow,
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    create: MockCreate,
    start: bool,
) -> Result<MockView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let name = mock::create(&ctx.root, &create)?;
    changed(&window, project, ProjectScope::Mocks);
    if create.environment.is_some() && create.variable.is_some() {
        changed(&window, project, ProjectScope::Environments);
    }
    if start {
        mocks.start(project, &ctx.root, &name)?;
    }
    mocks.view(project, &ctx.root, &name)
}

/// Démarre un mock.
#[tauri::command]
pub fn mock_start(
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    name: String,
) -> Result<MockView, CommandError> {
    let ctx = state.project_ctx(project)?;
    mocks.start(project, &ctx.root, &name)?;
    mocks.view(project, &ctx.root, &name)
}

/// Arrête un mock ; son journal reste.
#[tauri::command]
pub fn mock_stop(
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    name: String,
) -> Result<MockView, CommandError> {
    let ctx = state.project_ctx(project)?;
    mocks.stop(project, &name);
    mocks.view(project, &ctx.root, &name)
}

/// Redémarre un mock (journal remis à zéro).
#[tauri::command]
pub fn mock_restart(
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    name: String,
) -> Result<MockView, CommandError> {
    let ctx = state.project_ctx(project)?;
    mocks.stop(project, &name);
    mocks.start(project, &ctx.root, &name)?;
    mocks.view(project, &ctx.root, &name)
}

/// « Ouvrir ↗ » : l'adresse du mock dans le navigateur du système (seulement elle).
#[tauri::command]
pub fn mock_open(
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    name: String,
) -> Result<(), CommandError> {
    let ctx = state.project_ctx(project)?;
    let view = mocks.view(project, &ctx.root, &name)?;
    crate::startup::open_external(&view.url).map_err(|error| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Le navigateur ne s'ouvre pas : {error}."),
        )
    })
}

/// « Tout arrêter » (3.5-d).
#[tauri::command]
pub fn mock_stop_all(mocks: State<'_, Arc<Mocks>>) {
    mocks.stop_all();
}

/// Enregistre un mock (règles, délais, port) ; un mock en cours suit aussitôt. Sert aussi à
/// remettre un mock supprimé (« Annuler »).
#[tauri::command]
pub fn mock_save(
    window: WebviewWindow,
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    name: String,
    spec: MockSpec,
) -> Result<MockView, CommandError> {
    let ctx = state.project_ctx(project)?;
    if spec.port == 0 {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Choisissez un port entre 1 et 65535.",
        ));
    }
    store::save(&ctx.root, &name, Some(&spec))?;
    changed(&window, project, ProjectScope::Mocks);
    mocks.reload(project, &ctx.root, &name)?;
    mocks.view(project, &ctx.root, &name)
}

/// Supprime un mock (arrêté) ; rend sa déclaration pour « Annuler ».
#[tauri::command]
pub fn mock_delete(
    window: WebviewWindow,
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    name: String,
) -> Result<MockSpec, CommandError> {
    let ctx = state.project_ctx(project)?;
    let spec = store::get(&ctx.root, &name)?;
    store::save(&ctx.root, &name, None)?;
    mocks.forget(project, &name);
    changed(&window, project, ProjectScope::Mocks);
    Ok(spec)
}

/// Journal d'un mock, le plus ancien d'abord.
#[tauri::command]
pub fn mock_journal(mocks: State<'_, Arc<Mocks>>, project: Uuid, name: String) -> Vec<MockCall> {
    mocks.journal(project, &name)
}

/// « Effacer » le journal.
#[tauri::command]
pub fn mock_journal_clear(mocks: State<'_, Arc<Mocks>>, project: Uuid, name: String) {
    mocks.clear(project, &name);
}

fn call_of(mocks: &Mocks, project: Uuid, name: &str, call: u64) -> Result<MockCall, CommandError> {
    mocks.call(project, name, call).ok_or_else(|| {
        CommandError::new(
            CommandErrorKind::NotFound,
            "Cet appel n'est plus dans le journal.",
        )
    })
}

/// « Créer une règle depuis cet appel » : la règle s'ajoute à l'endpoint de l'appel.
#[tauri::command]
pub fn mock_rule_from_call(
    window: WebviewWindow,
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    name: String,
    call: u64,
) -> Result<MockView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let call = call_of(&mocks, project, &name, call)?;
    let Some(endpoint) = call.endpoint.clone() else {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Cet appel ne vise aucun endpoint du contrat : ajoutez-le d'abord au contrat.",
        ));
    };
    let mut spec = store::get(&ctx.root, &name)?;
    spec.endpoints
        .entry(endpoint)
        .or_default()
        .rules
        .push(mock::rule_from_call(&call));
    store::save(&ctx.root, &name, Some(&spec))?;
    changed(&window, project, ProjectScope::Mocks);
    mocks.reload(project, &ctx.root, &name)?;
    mocks.view(project, &ctx.root, &name)
}

/// « Copier en cURL » d'un appel du journal.
#[tauri::command]
pub fn mock_curl(
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    name: String,
    call: u64,
) -> Result<String, CommandError> {
    let call = call_of(&mocks, project, &name, call)?;
    let port = mocks.port_of(project, &name).unwrap_or_default();
    Ok(mock::curl_of(&call, port))
}

/// Chemin proposé pour ajouter au contrat l'endpoint d'un appel non simulé.
#[tauri::command]
pub fn mock_endpoint_path(
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    name: String,
    call: u64,
) -> Result<String, CommandError> {
    let ctx = state.project_ctx(project)?;
    let call = call_of(&mocks, project, &name, call)?;
    let view = mocks.view(project, &ctx.root, &name)?;
    let prefix = view
        .url
        .strip_prefix(&format!("http://localhost:{}", view.spec.port))
        .unwrap_or_default()
        .to_owned();
    Ok(mock::endpoint_path(&prefix, &call.path))
}

/// « Ajouter cet endpoint au contrat… » : l'opération s'ajoute au contrat du mock, qui la
/// simule aussitôt.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn mock_add_endpoint(
    window: WebviewWindow,
    state: State<'_, AppState>,
    mocks: State<'_, Arc<Mocks>>,
    project: Uuid,
    name: String,
    method: String,
    path: String,
    summary: String,
) -> Result<MockView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let spec = store::get(&ctx.root, &name)?;
    mock::add_endpoint(&ctx.root, &spec.contract, &method, &path, &summary)?;
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Contracts,
        Some(&spec.contract),
    );
    mocks.reload(project, &ctx.root, &name)?;
    mocks.view(project, &ctx.root, &name)
}
