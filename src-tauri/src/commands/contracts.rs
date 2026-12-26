//! Domaine « contrats » : contrats de services d'un projet, requêtes créées
//! depuis leurs opérations et run du contrat (docs/plan-contrats-services.md).

use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::{Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use crate::contract::file::{self, ContractSource, ContractSummary, ContractView, GenerateReport};
use crate::error::{CommandError, CommandErrorKind};
use crate::layout::windows::Windows;
use crate::state::AppState;
use crate::tree::undo::{Undo, UndoBook};
use crate::windows::{self, ProjectScope};
use crate::workbench::{RunView, Workbench};

/// Taille maximale d'un contrat lu depuis une adresse (C3).
const MAX_DOWNLOAD: usize = 10 * 1024 * 1024;
/// Délai de lecture d'une adresse.
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(30);

/// Prévient les autres fenêtres ; une portée par partie modifiée.
fn changed(window: &WebviewWindow, project: Uuid, scopes: &[ProjectScope], path: Option<&str>) {
    for scope in scopes {
        windows::project_changed(window.app_handle(), window.label(), project, *scope, path);
    }
}

fn root(state: &AppState, project: Uuid) -> Result<std::path::PathBuf, CommandError> {
    Ok(state.project_ctx(project)?.root)
}

#[tauri::command]
pub fn contract_list(
    state: State<'_, AppState>,
    project: Uuid,
) -> Result<Vec<ContractSummary>, CommandError> {
    Ok(file::list(&root(&state, project)?))
}

#[tauri::command]
pub fn contract_read(
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
) -> Result<ContractView, CommandError> {
    file::view(&root(&state, project)?, &path)
}

/// Texte d'un contrat lu depuis une adresse (C3).
async fn download(url: &str) -> Result<String, CommandError> {
    let parsed = reqwest::Url::parse(url.trim()).map_err(|_| {
        CommandError::new(
            CommandErrorKind::InvalidRequest,
            "L'adresse du contrat est invalide.",
        )
    })?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "L'adresse du contrat doit commencer par http:// ou https://.",
        ));
    }
    let host = parsed.host_str().unwrap_or_default().to_owned();
    let network = |error: reqwest::Error| {
        if error.is_timeout() {
            CommandError::new(
                CommandErrorKind::Timeout,
                "Le délai est dépassé sans réponse.",
            )
        } else {
            CommandError::new(
                CommandErrorKind::Network,
                format!("Impossible de joindre {host}. Vérifiez l'adresse et la connexion."),
            )
        }
    };
    let client = reqwest::Client::builder()
        .timeout(DOWNLOAD_TIMEOUT)
        .build()
        .map_err(network)?;
    let response = client.get(parsed).send().await.map_err(network)?;
    let status = response.status();
    if !status.is_success() {
        return Err(CommandError::new(
            CommandErrorKind::Network,
            format!(
                "L'adresse répond {} : le contrat n'a pas pu être lu.",
                status.as_u16()
            ),
        ));
    }
    let bytes = response.bytes().await.map_err(network)?;
    if bytes.len() > MAX_DOWNLOAD {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Le contrat dépasse 10 Mo.",
        ));
    }
    String::from_utf8(bytes.to_vec()).map_err(|_| {
        CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Le contrat n'est pas un texte UTF-8.",
        )
    })
}

/// Ajoute un contrat collé, glissé, lu depuis une adresse ou créé vide (C2 à C4). Une adresse collée
/// à la place du texte est lue comme une adresse (S1, [`file::pasted_address`]).
#[tauri::command]
pub async fn contract_add(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    source: ContractSource,
) -> Result<ContractView, CommandError> {
    let root = root(&state, project)?;
    let path = match source {
        ContractSource::Text { text } => match file::pasted_address(&text).map(str::to_owned) {
            Some(url) => file::add(&root, &download(&url).await?),
            None => file::add(&root, &text),
        },
        ContractSource::File { name, text } => file::add_file(&root, &name, &text),
        ContractSource::Url { url } => file::add(&root, &download(&url).await?),
        ContractSource::Template { name } => {
            let name = crate::tree::item_name(&name)?;
            file::add(&root, &file::template(&name))
        }
    }?;
    changed(&window, project, &[ProjectScope::Contracts], Some(&path));
    file::view(&root, &path)
}

/// Importe un fichier choisi dans le sélecteur natif (C1), ou remplace la source
/// du contrat `replace` (C9). `None` si l'utilisateur annule.
///
/// Le plugin dialog n'est appelé que depuis Rust : aucune permission WebView.
#[tauri::command]
pub async fn contract_import_file(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    replace: Option<String>,
) -> Result<Option<ContractView>, CommandError> {
    let root = root(&state, project)?;
    let picked = window
        .dialog()
        .file()
        .set_title(if replace.is_some() {
            "Remplacer le contrat par un fichier"
        } else {
            "Importer un contrat OpenAPI ou WSDL"
        })
        .add_filter(
            "Contrat OpenAPI ou WSDL",
            &["yaml", "yml", "json", "wsdl", "xml"],
        )
        .set_parent(&window)
        .blocking_pick_file();
    let Some(picked) = picked else {
        return Ok(None);
    };
    let source = picked.into_path().map_err(|error| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Le fichier choisi n'est pas accessible : {error}."),
        )
    })?;
    let text = read_file(&source)?;
    let path = match replace {
        Some(path) => {
            let before = previous_text(&root, &path);
            file::save(&root, &path, &text)?;
            compared(&window, project, &root, &path, before.as_deref(), &text);
            path
        }
        None => {
            let name = source.file_name().unwrap_or_default().to_string_lossy();
            file::add_file(&root, &name, &text)?
        }
    };
    changed(&window, project, &[ProjectScope::Contracts], Some(&path));
    file::view(&root, &path).map(Some)
}

fn read_file(path: &Path) -> Result<String, CommandError> {
    std::fs::read_to_string(path)
        .map_err(|error| CommandError::io("Lecture du fichier impossible", path, &error))
}

/// Enregistre la source modifiée d'un contrat, si elle reste lisible (C9, R10).
#[tauri::command]
pub fn contract_save(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    text: String,
) -> Result<ContractView, CommandError> {
    let root = root(&state, project)?;
    let before = previous_text(&root, &path);
    file::save(&root, &path, &text)?;
    compared(&window, project, &root, &path, before.as_deref(), &text);
    changed(&window, project, &[ProjectScope::Contracts], Some(&path));
    file::view(&root, &path)
}

/// Texte d'un contrat avant son enregistrement (Q6 du plan V8).
fn previous_text(root: &Path, path: &str) -> Option<String> {
    crate::tree::resolve(root, path)
        .ok()
        .and_then(|p| std::fs::read_to_string(p).ok())
}

/// V8 lot C (IM2, Q6) : un contrat dont `info.version` change est comparé à son texte d'avant ;
/// les tests des endpoints changés passent à revoir. Un échec n'empêche pas l'enregistrement.
fn compared(
    window: &WebviewWindow,
    project: Uuid,
    root: &Path,
    path: &str,
    before: Option<&str>,
    after: &str,
) {
    if matches!(
        crate::recette::review::contract_saved(root, path, before, after),
        Ok(Some(_))
    ) {
        super::review::recette_changed(window.app_handle(), project);
    }
}

/// Met un contrat à la corbeille et ferme ses onglets partout (C11).
#[tauri::command]
pub fn contract_delete(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    permanent: bool,
) -> Result<Uuid, CommandError> {
    let undo = file::delete(&root(&state, project)?, &path, permanent)?;
    let _ = windows::apply(window.app_handle(), |w: &mut Windows| {
        w.close_path(project, &path);
        Ok(())
    });
    changed(&window, project, &[ProjectScope::Contracts], Some(&path));
    Ok(DELETED
        .lock()
        .map(|mut book| book.push((project, path, undo)))
        .unwrap_or_else(|_| Uuid::new_v4()))
}

/// Contrats supprimés récemment, à remettre (« Annuler », ER1) : projet, chemin et texte.
static DELETED: Mutex<UndoBook<(Uuid, String, Undo)>> = Mutex::new(UndoBook::new());

/// « Annuler » la suppression d'un contrat : son fichier revient tel qu'il était.
#[tauri::command]
pub fn contract_delete_undo(window: WebviewWindow, undo_token: Uuid) -> Result<(), CommandError> {
    let entry = DELETED
        .lock()
        .ok()
        .and_then(|mut book| book.take(undo_token));
    let Some((project, path, undo)) = entry else {
        return Err(CommandError::new(
            CommandErrorKind::UndoExpired,
            "Cette suppression ne peut plus être annulée.",
        ));
    };
    undo.apply()?;
    changed(&window, project, &[ProjectScope::Contracts], Some(&path));
    Ok(())
}

/// Crée les requêtes des opérations choisies (C6). `environment` reçoit
/// `baseUrl` si elle est vide (R8).
#[tauri::command]
pub fn contract_generate(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    operations: Vec<String>,
    environment: Option<String>,
) -> Result<GenerateReport, CommandError> {
    let report = file::generate(
        &root(&state, project)?,
        &path,
        &operations,
        environment.as_deref(),
    )?;
    let mut scopes = vec![ProjectScope::Tree, ProjectScope::Contracts];
    if report.base_url.is_some() {
        scopes.push(ProjectScope::Environments);
    }
    changed(&window, project, &scopes, Some(&path));
    Ok(report)
}

/// Exécute les requêtes liées au contrat (C10, R12).
#[tauri::command]
pub fn contract_run(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    path: String,
    environment: String,
    confirmed: bool,
) -> Result<RunView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let run = bench.start_contract_run(&ctx, &path, &environment, confirmed)?;
    windows::run_started(&window, project, &run);
    Ok(run)
}

// --- Lot D - Barre latérale (docs/plan-mvp-d-barre-laterale.md) ---------------

/// Nombre de contrats du projet, pour sa carte dans un workspace (W1, R5).
#[tauri::command]
pub fn contract_count(state: State<'_, AppState>, project: Uuid) -> Result<usize, CommandError> {
    Ok(file::count(&root(&state, project)?))
}
