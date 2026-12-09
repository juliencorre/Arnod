//! Domaine « runs » : exécution d'un dossier de requêtes (X1 à X8), et rapports d'un run
//! exportés depuis son en-tête (« Exporter ▾ », écran 5.2-f).

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use tauri::{State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::report::{self, Meta, ReportFormat};
use crate::state::AppState;
use crate::windows;
use crate::workbench::{ProjectCtx, ProjectLastRun, RunView, Workbench};

#[tauri::command]
pub fn run_start(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    folder: String,
    environment: String,
    confirmed: bool,
) -> Result<RunView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let run = bench.start_run(&ctx, &folder, &environment, None, confirmed)?;
    windows::run_started(&window, project, &run);
    Ok(run)
}

#[tauri::command]
pub fn run_status(bench: State<'_, Arc<Workbench>>, run: Uuid) -> Result<RunView, CommandError> {
    bench.run_status(run)
}

/// Répond à l'étape manuelle de la ligne `index` d'un run (V7 lot D1, 4.6-b, 4.6-c).
#[tauri::command]
pub fn run_manual_answer(
    bench: State<'_, Arc<Workbench>>,
    run: Uuid,
    index: usize,
    answer: crate::flow::ManualAnswer,
) -> Result<(), CommandError> {
    bench.answer_manual(run, index, answer)
}

#[tauri::command]
pub fn run_cancel(bench: State<'_, Arc<Workbench>>, run: Uuid) -> Result<(), CommandError> {
    bench.cancel_run(run)
}

#[tauri::command]
pub fn run_retry_failures(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    run: Uuid,
    confirmed: bool,
) -> Result<RunView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let view = bench.retry_failures(&ctx, run, confirmed)?;
    windows::run_started(&window, project, &view);
    Ok(view)
}

/// Ignore l'échec d'une vérification dans une ligne d'un run
/// (`docs/plan-fin-premier-usage.md`, R7).
#[tauri::command]
pub fn run_ignore_check(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    run: Uuid,
    path: String,
    check: String,
) -> Result<RunView, CommandError> {
    let ctx = state.project_ctx(project)?;
    bench.ignore_in_run(&ctx, run, &path, &check)
}

/// Dernier run de chaque projet qui en a un, pour « Tous les projets » (O12).
#[tauri::command]
pub fn project_last_runs(state: State<'_, AppState>) -> Result<Vec<ProjectLastRun>, CommandError> {
    let snapshot = state.snapshot()?;
    Ok(snapshot
        .projects
        .iter()
        .filter_map(|project| {
            let ctx = ProjectCtx {
                id: project.id,
                root: project.path.clone().into(),
                data_dir: state.data_dir().to_path_buf(),
            };
            Workbench::last_run(&ctx).map(|run| ProjectLastRun::of(project.id, &run))
        })
        .collect())
}

#[tauri::command]
pub fn run_last(
    state: State<'_, AppState>,
    project: Uuid,
) -> Result<Option<RunView>, CommandError> {
    let ctx = state.project_ctx(project)?;
    Ok(Workbench::last_run(&ctx))
}

/// Run gardé par le cœur : en mémoire, sinon le dernier du projet, gardé sur le poste.
fn kept_run(bench: &Workbench, ctx: &ProjectCtx, run: Uuid) -> Result<RunView, CommandError> {
    bench.run_status(run).or_else(|error| {
        Workbench::last_run(ctx)
            .filter(|view| view.id == run)
            .ok_or(error)
    })
}

/// Écrit le rapport à `target` : le fichier (JUnit, HTML), ou le dossier des résultats Allure,
/// dont les résultats d'un rapport précédent sont d'abord retirés (ils s'ajouteraient à ceux-ci).
fn write_report(
    target: &Path,
    format: ReportFormat,
    files: &[(String, String)],
) -> Result<(), CommandError> {
    let failed = |path: &Path, error: std::io::Error| {
        CommandError::io("Le rapport n'a pas pu être écrit", path, &error)
    };
    if !format.is_folder() {
        let text = files.first().map_or("", |(_, text)| text.as_str());
        return fs::write(target, text).map_err(|e| failed(target, e));
    }
    fs::create_dir_all(target).map_err(|e| failed(target, e))?;
    if let Ok(entries) = fs::read_dir(target) {
        for entry in entries.flatten() {
            if report::allure::is_previous(&entry.file_name().to_string_lossy()) {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
    for (name, text) in files {
        let path = target.join(name);
        fs::write(&path, text).map_err(|e| failed(&path, e))?;
    }
    Ok(())
}

/// « Exporter ▾ » de l'en-tête d'un run (5.2-f, E9, Q9) : le rapport JUnit, Allure ou HTML du
/// run, comme `arnod run --rapport`, écrit là où l'utilisateur le choisit (sélecteur natif
/// appelé depuis Rust : aucune permission WebView). Allure écrit son dossier `allure-results`
/// dans le dossier choisi. Rend le chemin écrit, ou `None` si l'utilisateur annule.
#[tauri::command]
pub async fn run_export(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    run: Uuid,
    format: ReportFormat,
) -> Result<Option<String>, CommandError> {
    let ctx = state.project_ctx(project)?;
    let view = kept_run(&bench, &ctx, run)?;
    let name = state
        .snapshot()?
        .projects
        .into_iter()
        .find(|p| p.id == project)
        .map(|p| p.name)
        .unwrap_or_default();
    let meta = Meta {
        version: env!("CARGO_PKG_VERSION").to_owned(),
        project: name,
        target: report::target(&view),
    };
    let dialog = window.dialog().file().set_parent(&window);
    let picked = match format {
        ReportFormat::Allure => dialog
            .set_title("Exporter le rapport Allure : dossier où écrire allure-results")
            .blocking_pick_folder(),
        ReportFormat::Junit => dialog
            .set_title("Exporter le rapport JUnit")
            .set_file_name(format.file_name())
            .add_filter("JUnit (XML)", &["xml"])
            .blocking_save_file(),
        ReportFormat::Html => dialog
            .set_title("Exporter le rapport HTML")
            .set_file_name(format.file_name())
            .add_filter("HTML", &["html"])
            .blocking_save_file(),
    };
    let Some(picked) = picked else {
        return Ok(None);
    };
    let chosen = picked.into_path().map_err(|error| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("L'emplacement choisi n'est pas accessible : {error}."),
        )
    })?;
    let target: PathBuf = if format.is_folder() {
        chosen.join(format.file_name())
    } else {
        chosen
    };
    let files = report::files(&view, &meta, format);
    // Écriture bloquante hors du fil asynchrone de la commande.
    let path = target.clone();
    tauri::async_runtime::spawn_blocking(move || write_report(&path, format, &files))
        .await
        .map_err(|error| {
            CommandError::new(
                CommandErrorKind::Io,
                format!("Export du rapport interrompu : {error}."),
            )
        })??;
    Ok(Some(target.display().to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn e9_un_rapport_s_ecrit_en_fichier_ou_en_dossier_allure() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("junit.xml");
        let files = vec![("junit.xml".to_owned(), "<testsuites/>".to_owned())];
        write_report(&file, ReportFormat::Junit, &files).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "<testsuites/>");

        // Allure : les résultats d'un export précédent sont retirés, le reste est gardé.
        let results = dir.path().join("allure-results");
        fs::create_dir_all(&results).unwrap();
        fs::write(results.join("ancien-result.json"), "{}").unwrap();
        fs::write(results.join("notes.txt"), "à garder").unwrap();
        let files = vec![
            ("a-result.json".to_owned(), "{\"name\":\"a\"}".to_owned()),
            ("environment.properties".to_owned(), "Arnod=1\n".to_owned()),
        ];
        write_report(&results, ReportFormat::Allure, &files).unwrap();
        let mut names: Vec<String> = fs::read_dir(&results)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        assert_eq!(
            names,
            ["a-result.json", "environment.properties", "notes.txt"]
        );
    }

    #[test]
    fn e9_un_dossier_illisible_refuse_l_export_en_francais() {
        let dir = tempfile::tempdir().unwrap();
        let blocked = dir.path().join("fichier");
        fs::write(&blocked, "").unwrap();
        let error = write_report(
            &blocked.join("junit.xml"),
            ReportFormat::Junit,
            &[("junit.xml".to_owned(), String::new())],
        )
        .unwrap_err();
        assert_eq!(error.kind, CommandErrorKind::Io);
        assert!(
            error
                .message
                .starts_with("Le rapport n'a pas pu être écrit")
        );
    }
}
