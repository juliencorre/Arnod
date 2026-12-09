//! Critères de sortie, décision et PV de recette (`docs/plan-v8.md`, lot A : CS1 à CS5 ; 6.5-a à
//! e). Le travail est dans `recette::decision` ; chaque modification émet `arnod://projet` en
//! portée `recette`. Les sélecteurs de fichier sont appelés depuis Rust.

use std::path::PathBuf;

use serde::Serialize;
use tauri::{Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::recette::criteria::{Criterion, Model};
use crate::recette::decision::{self, DecisionDraft, DecisionRecord, ExitView};
use crate::recette::{camp_files, campaigns, store};
use crate::state::AppState;
use crate::windows::{self, ProjectScope};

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
    let ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(0));
    campaigns::stamp(ms)
}

/// Onglet « Critères de sortie » des réglages du projet (6.5-a).
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CriteriaSettings {
    pub model: Model,
    /// Environnements du projet, dans l'ordre de la chaîne.
    pub environments: Vec<String>,
}

/// CS1 : le modèle du projet.
#[tauri::command]
pub fn recette_criteria(
    state: State<'_, AppState>,
    project: Uuid,
) -> Result<CriteriaSettings, CommandError> {
    let ctx = state.project_ctx(project)?;
    Ok(CriteriaSettings {
        model: decision::read_model(&ctx.root)?,
        environments: camp_files::environments(&ctx.root),
    })
}

/// CS1 : enregistre le modèle du projet.
#[tauri::command]
pub fn recette_criteria_save(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    model: Model,
) -> Result<CriteriaSettings, CommandError> {
    let ctx = state.project_ctx(project)?;
    decision::write_model(&ctx.root, &model)?;
    changed(&window, project);
    recette_criteria(state, project)
}

/// CS2 : critères de sortie et décisions d'une validation (6.5-b).
#[tauri::command]
pub fn recette_exit(
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
) -> Result<ExitView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    decision::exit(&ctx.root, &products, &version)
}

/// CS2 : environnement de décision et critères ajustés (`criteria` absent : ceux du modèle).
#[tauri::command]
pub fn recette_exit_set(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
    environment: Option<String>,
    criteria: Option<Vec<Criterion>>,
) -> Result<ExitView, CommandError> {
    let ctx = state.project_ctx(project)?;
    decision::set_exit(&ctx.root, &version, environment, criteria)?;
    changed(&window, project);
    recette_exit(state, project, version)
}

/// CS3, CS4 : prononce la décision et produit son PV.
#[tauri::command]
pub fn recette_decide(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
    draft: DecisionDraft,
) -> Result<DecisionRecord, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let name = state.project_name(project)?;
    let record = decision::decide(&ctx.root, &products, &name, &version, &draft, &now())?;
    changed(&window, project);
    Ok(record)
}

pub(crate) fn picked_path(
    picked: Option<tauri_plugin_dialog::FilePath>,
) -> Result<Option<PathBuf>, CommandError> {
    picked
        .map(|p| {
            p.into_path().map_err(|error| {
                CommandError::new(
                    CommandErrorKind::Io,
                    format!("L'emplacement choisi n'est pas accessible : {error}."),
                )
            })
        })
        .transpose()
}

/// CS4 : « Enregistrer sous… » d'un PV (produit ou signé).
#[tauri::command]
pub async fn recette_pv_save(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
    number: u32,
    signed: bool,
) -> Result<Option<String>, CommandError> {
    let ctx = state.project_ctx(project)?;
    let source = decision::pv_path(&ctx.root, &version, number, signed)?;
    let name = source
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let picked = window
        .dialog()
        .file()
        .set_title("Enregistrer le PV de recette")
        .set_file_name(name)
        .add_filter("PDF", &["pdf"])
        .set_parent(&window)
        .blocking_save_file();
    let Some(target) = picked_path(picked)? else {
        return Ok(None);
    };
    let to = target.clone();
    tauri::async_runtime::spawn_blocking(move || std::fs::copy(&source, &to))
        .await
        .map_err(|e| CommandError::new(CommandErrorKind::Io, e.to_string()))?
        .map_err(|e| CommandError::io("Écriture impossible", &target, &e))?;
    Ok(Some(target.to_string_lossy().into_owned()))
}

/// CS4 : « Ouvrir dans le lecteur PDF » : le programme du système.
#[tauri::command]
pub fn recette_pv_open(
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
    number: u32,
    signed: bool,
) -> Result<(), CommandError> {
    let ctx = state.project_ctx(project)?;
    let path = decision::pv_path(&ctx.root, &version, number, signed)?;
    crate::startup::open_external(&path.to_string_lossy()).map_err(|error| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Le lecteur PDF du système ne s'ouvre pas : {error}."),
        )
    })
}

/// CS5 : « Rattacher le PV signé… » : le fichier choisi est copié à côté du PV produit.
#[tauri::command]
pub async fn recette_pv_attach(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
    number: u32,
) -> Result<Option<DecisionRecord>, CommandError> {
    let ctx = state.project_ctx(project)?;
    let picked = window
        .dialog()
        .file()
        .set_title("Rattacher le PV signé")
        .add_filter("PV signé", &["pdf", "png", "jpg", "jpeg"])
        .set_parent(&window)
        .blocking_pick_file();
    let Some(source) = picked_path(picked)? else {
        return Ok(None);
    };
    let record = decision::attach(
        &ctx.root,
        &version,
        number,
        &source,
        &crate::recette::today(),
        &now(),
    )?;
    changed(&window, project);
    Ok(Some(record))
}
