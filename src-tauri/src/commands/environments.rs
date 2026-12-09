//! Domaine « environnements » : fichiers du projet et valeurs locales (N1 à N6).

use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use crate::environment::{self, Environment, NewEnvironment, Scope};
use crate::error::{CommandError, CommandErrorKind};
use crate::network::client_cert::ClientCert;
use crate::state::AppState;
use crate::tree::undo::UndoBook;
use crate::windows::{self, ProjectScope};
use crate::workbench::{EnvironmentRestore, EnvironmentUsage, EnvironmentsView, Workbench};

/// Environnements après une suppression, et le jeton de « Annuler » (ER1).
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EnvironmentDeleted {
    pub view: EnvironmentsView,
    pub undo_token: Uuid,
}

/// Environnements supprimés récemment, à remettre : projet et ce qui a été retiré (secrets
/// compris, en mémoire seulement).
static DELETED: Mutex<UndoBook<(Uuid, EnvironmentRestore)>> = Mutex::new(UndoBook::new());

#[tauri::command]
pub fn environments_load(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
) -> Result<EnvironmentsView, CommandError> {
    Ok(bench.environments(&state.project_ctx(project)?))
}

#[tauri::command]
pub fn environment_select(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    name: String,
) -> Result<EnvironmentsView, CommandError> {
    let run = || {
        let ctx = state.project_ctx(project)?;
        bench.select_environment(&ctx, &name)?;
        Ok(bench.environments(&ctx))
    };
    let result = run();
    if result.is_ok() {
        windows::project_changed(
            window.app_handle(),
            window.label(),
            project,
            ProjectScope::Environments,
            None,
        );
    }
    result
}

#[tauri::command]
pub fn environment_save(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    environment: Environment,
    previous: Option<String>,
) -> Result<EnvironmentsView, CommandError> {
    let run = || {
        let ctx = state.project_ctx(project)?;
        bench.save_environment(&ctx, &environment, previous.as_deref())?;
        Ok(bench.environments(&ctx))
    };
    let result = run();
    if result.is_ok() {
        windows::project_changed(
            window.app_handle(),
            window.label(),
            project,
            ProjectScope::Environments,
            None,
        );
    }
    result
}

#[tauri::command]
pub fn environment_delete(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    name: String,
) -> Result<EnvironmentDeleted, CommandError> {
    let ctx = state.project_ctx(project)?;
    let restore = bench.delete_environment(&ctx, &name)?;
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Environments,
        None,
    );
    let undo_token = DELETED
        .lock()
        .map(|mut book| book.push((project, restore)))
        .unwrap_or_else(|_| Uuid::new_v4());
    Ok(EnvironmentDeleted {
        view: bench.environments(&ctx),
        undo_token,
    })
}

/// « Annuler » la suppression d'un environnement : fichiers, place, valeurs locales et secrets.
#[tauri::command]
pub fn environment_delete_undo(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    undo_token: Uuid,
) -> Result<EnvironmentsView, CommandError> {
    let entry = DELETED
        .lock()
        .ok()
        .and_then(|mut book| book.take(undo_token));
    let Some((project, restore)) = entry else {
        return Err(CommandError::new(
            CommandErrorKind::UndoExpired,
            "Cette suppression ne peut plus être annulée.",
        ));
    };
    let ctx = state.project_ctx(project)?;
    bench.restore_environment(&ctx, &restore)?;
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Environments,
        None,
    );
    Ok(bench.environments(&ctx))
}

/// Crée un environnement depuis la fenêtre « Nouvel environnement » (3.3-b, AM34) ; « Utiliser
/// maintenant » le rend actif, sauf s'il est protégé (S10).
#[tauri::command]
pub fn environment_create(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    environment: NewEnvironment,
) -> Result<EnvironmentsView, CommandError> {
    let ctx = state.project_ctx(project)?;
    environment::create(&ctx.root, &environment)?;
    // « Utiliser maintenant » (3.3-b, S10) : jamais pour un environnement protégé.
    if environment::selected_on_create(&environment) {
        bench.select_environment(&ctx, environment.name.trim())?;
    }
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Environments,
        None,
    );
    Ok(bench.environments(&ctx))
}

#[tauri::command]
pub fn environments_reorder(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    names: Vec<String>,
) -> Result<EnvironmentsView, CommandError> {
    let run = || {
        let ctx = state.project_ctx(project)?;
        environment::reorder(&ctx.root, &names)?;
        Ok(bench.environments(&ctx))
    };
    let result = run();
    if result.is_ok() {
        windows::project_changed(
            window.app_handle(),
            window.label(),
            project,
            ProjectScope::Environments,
            None,
        );
    }
    result
}

/// Renseigne une variable locale ; un secret va dans le coffre du système (R9).
#[tauri::command]
pub fn local_set(
    window: WebviewWindow,
    project: Uuid,
    environment: String,
    name: String,
    value: String,
    secret: bool,
) -> Result<EnvironmentsView, CommandError> {
    let state = window.state::<AppState>();
    let bench = window.state::<Arc<Workbench>>();
    let run = || {
        let ctx = state.project_ctx(project)?;
        bench.set_local(&ctx, &environment, &name, &value, secret)?;
        Ok(bench.environments(&ctx))
    };
    let result = run();
    if result.is_ok() {
        windows::project_changed(
            window.app_handle(),
            window.label(),
            project,
            ProjectScope::Environments,
            None,
        );
    }
    result
}

/// « Copier depuis un autre projet… » (3.3-a, AM43) : environnements du projet `from_project`
/// ajoutés à `project`, sans valeurs locales ni secrets.
#[tauri::command]
pub fn environment_copy(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    from_project: Uuid,
    names: Vec<String>,
) -> Result<EnvironmentsView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let from = state.project_ctx(from_project)?;
    environment::copy_from(&ctx.root, &from.root, &names)?;
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Environments,
        None,
    );
    Ok(bench.environments(&ctx))
}

/// Dernier run de chaque environnement du projet (3.3-a, AM43, « Utilisation »).
#[tauri::command]
pub fn environment_usage(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
) -> Result<Vec<EnvironmentUsage>, CommandError> {
    Ok(bench.environment_usage(&state.project_ctx(project)?))
}

/// Portée proposée pour une variable nouvelle d'après son nom (étude des parcours, S9, défaut 1) :
/// « locale » pour un nom de secret. Rien n'est écrit : la page des environnements et « Ajouter »
/// d'une variable inconnue la montrent avant que l'utilisateur la fixe.
#[tauri::command]
pub fn variable_scope(name: String) -> Scope {
    environment::proposed_scope(&name)
}

/// V3 lot D (3.4-d) : certificat client de l'environnement `name`.
#[tauri::command]
pub fn environment_cert(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    name: String,
) -> Result<ClientCert, CommandError> {
    bench.client_cert(&state.project_ctx(project)?, &name)
}

/// « Importer… » ou « Remplacer… » : sélecteur natif d'un PFX. `None` si l'utilisateur annule.
#[tauri::command]
pub async fn environment_cert_pick(window: WebviewWindow) -> Result<Option<String>, CommandError> {
    let picked = window
        .dialog()
        .file()
        .set_title("Certificat client")
        .add_filter("Certificat PFX", &["pfx", "p12"])
        .set_parent(&window)
        .blocking_pick_file();
    let Some(picked) = picked else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|error| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Le fichier choisi n'est pas accessible : {error}."),
        )
    })?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Importe le PFX `path` pour `name`, ouvert avec `passphrase` : gardé sur le poste, jamais
/// dans le projet (R9).
#[tauri::command]
pub fn environment_cert_import(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    name: String,
    path: String,
    passphrase: String,
) -> Result<ClientCert, CommandError> {
    let ctx = state.project_ctx(project)?;
    bench.import_client_cert(&ctx, &name, std::path::Path::new(&path), &passphrase)
}

/// Retire le certificat importé sur ce poste pour `name`.
#[tauri::command]
pub fn environment_cert_remove(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    name: String,
) -> Result<ClientCert, CommandError> {
    bench.remove_client_cert(&state.project_ctx(project)?, &name)
}

/// Serveurs auxquels `name` présente le certificat (R10), écrits dans le projet.
#[tauri::command]
pub fn environment_cert_domains(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    name: String,
    domains: Vec<String>,
) -> Result<ClientCert, CommandError> {
    let ctx = state.project_ctx(project)?;
    let cert = bench.set_client_cert_domains(&ctx, &name, &domains)?;
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Environments,
        None,
    );
    Ok(cert)
}
