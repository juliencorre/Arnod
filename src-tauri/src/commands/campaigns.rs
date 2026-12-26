//! Validations, campagnes et plans de test (`docs/plan-v7.md`, lot C1 : CP1 à CP3 ; 6.3-0 à
//! 6.3-f, 4.9-c). Tout s'écrit sous `recette/validations/` et `recette/plans/` ; chaque
//! modification émet `arnod://projet` en portée `recette`, une suppression rend un jeton pour
//! « Annuler ». Lancer une campagne passe par l'établi ; l'exécution est écrite à la fin du run.

use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::recette::camp_files::{
    self, CampaignEdit, CampaignReport, CampaignView, PlanView, ValidationProposal, ValidationView,
    ValidationsView,
};
use crate::recette::campaigns::{self, ExecutedTest, Plan, TestOutcome};
use crate::recette::new_campaign::{self, CampaignDraft, CampaignProposal};
use crate::recette::selection::{self, SelectionTarget};
use crate::recette::{ano_files, failures, req_files, req_links, req_view, store};
use crate::results::ResultBook;
use crate::state::AppState;
use crate::tree::undo::{Undo, UndoBook};
use crate::windows::{self, ProjectScope};
use crate::workbench::{ItemStatus, RunView, Workbench};

/// De quoi « Annuler » une suppression ou une création, par projet.
#[derive(Default)]
pub struct CampaignUndo(Mutex<UndoBook<(Uuid, Undo)>>);

/// Section « Campagnes » après une modification ; `id` : élément créé ; `version` : la version
/// métier d'une campagne créée ; `undo` : jeton d'une suppression ou d'une création.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CampaignsChange {
    pub view: ValidationsView,
    pub id: Option<String>,
    pub version: Option<String>,
    pub undo: Option<Uuid>,
}

fn changed(window: &WebviewWindow, project: Uuid) {
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Recette,
        None,
    );
}

fn done(
    window: &WebviewWindow,
    state: &State<'_, AppState>,
    project: Uuid,
    id: Option<String>,
    undo: Option<Uuid>,
) -> Result<CampaignsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    changed(window, project);
    Ok(CampaignsChange {
        view: camp_files::validations(&ctx.root, &products),
        id,
        version: None,
        undo,
    })
}

fn push_undo(
    book: &State<'_, CampaignUndo>,
    project: Uuid,
    undo: Undo,
) -> Result<Uuid, CommandError> {
    let mut book = book
        .0
        .lock()
        .map_err(|_| CommandError::new(CommandErrorKind::Io, "Annulation indisponible."))?;
    Ok(book.push((project, undo)))
}

/// Section « Campagnes » : validations et plans de test.
#[tauri::command]
pub fn recette_validations(
    state: State<'_, AppState>,
    project: Uuid,
) -> Result<ValidationsView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    Ok(camp_files::validations(&ctx.root, &products))
}

/// Validation d'une version (6.3-a).
#[tauri::command]
pub fn recette_validation(
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
) -> Result<ValidationView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    camp_files::validation(&ctx.root, &products, &version)
}

/// Ce que couvrira la validation de `version` (6.3-0).
#[tauri::command]
pub fn recette_validation_proposal(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    version: String,
) -> Result<ValidationProposal, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let (product, _) = products.version(&version).ok_or_else(|| {
        CommandError::new(
            CommandErrorKind::NotFound,
            "Cette version métier n'existe plus.",
        )
    })?;
    let scan = req_files::scan(&ctx.root);
    let links = req_view::test_links(&ctx.root)?;
    let coverage = req_links::coverage(
        &scan,
        &links,
        &products,
        &product.id,
        &version,
        &bench.statuses(&ctx),
    )?;
    camp_files::proposal(&ctx.root, &products, &coverage, &version)
}

/// CP1 : « Créer la validation » (6.3-0).
#[tauri::command]
pub fn recette_validation_create(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
) -> Result<CampaignsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    camp_files::create_validation(&ctx.root, &products, &version, &crate::recette::today())?;
    done(&window, &state, project, Some(version), None)
}

/// Supprime une validation, ses campagnes et leurs exécutions.
#[tauri::command]
pub fn recette_validation_delete(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, CampaignUndo>,
    project: Uuid,
    version: String,
) -> Result<CampaignsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let mut undo = Undo::default();
    camp_files::delete_validation(&ctx.root, &version, &mut undo)?;
    let token = push_undo(&book, project, undo)?;
    done(&window, &state, project, None, Some(token))
}

/// Campagne vue depuis `environment` (6.3-c), et pourquoi ses tests échouent.
#[tauri::command]
pub fn recette_campaign(
    state: State<'_, AppState>,
    results: State<'_, Mutex<ResultBook>>,
    project: Uuid,
    version: String,
    id: String,
    environment: String,
) -> Result<CampaignView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let mut view = camp_files::campaign(&ctx.root, &products, &version, &id, &environment)?;
    let rows = view.rows.iter_mut().filter_map(|row| row.failure.as_mut());
    keep_reportable(&results, project, &environment, rows)?;
    Ok(view)
}

/// « Créer une anomalie » n'est proposé que pour un échec dont le dernier résultat est encore là
/// (`docs/plan-recette-courte.md`, RE5).
pub(super) fn keep_reportable<'a>(
    results: &State<'_, Mutex<ResultBook>>,
    project: Uuid,
    environment: &str,
    rows: impl IntoIterator<Item = &'a mut failures::FailureRow>,
) -> Result<(), CommandError> {
    let book = results
        .lock()
        .map_err(|_| CommandError::new(CommandErrorKind::Io, "Résultats indisponibles."))?;
    failures::keep_reportable(rows, |path| {
        book.get(project, path)
            .is_some_and(|result| ano_files::reportable(result, environment))
    });
    Ok(())
}

/// Ce que donnera la campagne que décrit la fenêtre (`docs/plan-recette-courte.md`, RE1 à RE3).
#[tauri::command]
pub fn recette_campaign_proposal(
    state: State<'_, AppState>,
    project: Uuid,
    draft: CampaignDraft,
) -> Result<CampaignProposal, CommandError> {
    let ctx = state.project_ctx(project)?;
    new_campaign::propose(&ctx.root, &store::read(&ctx.root)?, &draft)
}

/// CP2, RE1 : crée la campagne (6.3-b, 4.9-c) avec le produit, la version et la validation qui lui
/// manquent, ou rien.
#[tauri::command]
pub fn recette_campaign_create(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, CampaignUndo>,
    project: Uuid,
    draft: CampaignDraft,
) -> Result<CampaignsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let (created, undo) = new_campaign::create(&ctx.root, &draft, &crate::recette::today())?;
    let token = push_undo(&book, project, undo)?;
    let change = done(&window, &state, project, Some(created.id), Some(token))?;
    Ok(CampaignsChange {
        version: Some(created.version),
        ..change
    })
}

/// Modifie une campagne : nom, tests, exclusions, clôture, conclusion (6.3-c, 6.3-d).
#[tauri::command]
pub fn recette_campaign_edit(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
    id: String,
    edit: CampaignEdit,
) -> Result<CampaignsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    camp_files::edit_campaign(&ctx.root, &version, &id, &edit)?;
    done(&window, &state, project, Some(id), None)
}

/// Tests et dossiers ajoutés à une campagne ou à un plan : ceux qui l'ont été, et la section relue.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct SelectionAdded {
    pub change: CampaignsChange,
    pub added: Vec<String>,
}

/// Ajoute les tests et dossiers `paths` à ce que joue `target` (`docs/plan-glisser-partout.md`,
/// GP4) ; `undo` : jeton de [`recette_campaign_undo`].
#[tauri::command]
pub fn recette_selection_add(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, CampaignUndo>,
    project: Uuid,
    target: SelectionTarget,
    paths: Vec<String>,
) -> Result<SelectionAdded, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    let (added, undo) = selection::add(&ctx.root, &products, &target, &paths)?;
    let token = push_undo(&book, project, undo)?;
    let (SelectionTarget::Campaign { id, .. } | SelectionTarget::Plan { id }) = target;
    let change = done(&window, &state, project, Some(id), Some(token))?;
    Ok(SelectionAdded { change, added })
}

/// Supprime une campagne et ses exécutions.
#[tauri::command]
pub fn recette_campaign_delete(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, CampaignUndo>,
    project: Uuid,
    version: String,
    id: String,
) -> Result<CampaignsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let mut undo = Undo::default();
    camp_files::delete_campaign(&ctx.root, &version, &id, &mut undo)?;
    let token = push_undo(&book, project, undo)?;
    done(&window, &state, project, None, Some(token))
}

/// Annule une suppression (validation, campagne ou plan), la création d'une campagne ou un ajout à ce
/// qu'elle joue.
#[tauri::command]
pub fn recette_campaign_undo(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, CampaignUndo>,
    project: Uuid,
    token: Uuid,
) -> Result<CampaignsChange, CommandError> {
    let entry = book
        .0
        .lock()
        .map_err(|_| CommandError::new(CommandErrorKind::Io, "Annulation indisponible."))?
        .take(token);
    let Some((_, undo)) = entry.filter(|(owner, _)| *owner == project) else {
        return Err(CommandError::new(
            CommandErrorKind::UndoExpired,
            "Cette action ne peut plus être annulée.",
        ));
    };
    undo.apply()?;
    done(&window, &state, project, None, None)
}

/// Résultat d'un test d'un run, pour l'exécution d'une campagne.
fn outcome(status: ItemStatus) -> TestOutcome {
    match status {
        ItemStatus::Passed => TestOutcome::Passed,
        ItemStatus::Failed | ItemStatus::Error => TestOutcome::Failed,
        _ => TestOutcome::NotRun,
    }
}

/// Tests joués d'après la vue finale du run : chaque test de la campagne, dans son ordre.
pub fn executed(tests: &[String], run: &RunView) -> Vec<ExecutedTest> {
    tests
        .iter()
        .map(|path| {
            let test = run.tests.iter().find(|t| &t.path == path);
            let result = test.map_or(TestOutcome::NotRun, |t| outcome(t.status));
            let items: Vec<&crate::workbench::RunItem> = run
                .items
                .iter()
                .filter(|i| i.test.as_deref() == Some(path.as_str()))
                .collect();
            let failure = test.and_then(|t| t.failure.as_ref());
            crate::recette::dashboard::executed_test(path, result, &items, failure)
        })
        .collect()
}

/// CP3 : « ▶ Lancer sur … » (6.3-c, 6.3-f). Le run est celui de l'établi ; à sa fin,
/// l'exécution `E<n>` est écrite et la recette diffusée.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn recette_campaign_launch(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    version: String,
    id: String,
    environment: String,
    confirmed: bool,
) -> Result<RunView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let tests = camp_files::launch_tests(&ctx.root, &products, &version, &id, &environment)?;
    let app = window.app_handle().clone();
    let played = tests.clone();
    let env = environment.clone();
    let finish: crate::workbench::RunFinish = Box::new(move |ctx, run| {
        let started = campaigns::stamp(run.started_at);
        let finished = campaigns::stamp(run.finished_at.unwrap_or(run.started_at));
        let _ = camp_files::record_execution(
            &ctx.root,
            &version,
            &id,
            &env,
            started,
            finished,
            run.cancelled,
            executed(&played, run),
        );
        windows::project_changed(&app, "", ctx.id, ProjectScope::Recette, None);
    });
    let run = bench.start_run_then(&ctx, &environment, tests, confirmed, finish)?;
    windows::run_started(&window, project, &run);
    Ok(run)
}

/// Compte rendu d'une campagne sur un environnement (6.3-d).
#[tauri::command]
pub fn recette_campaign_report(
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
    id: String,
    environment: String,
) -> Result<CampaignReport, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let now = campaigns::stamp(crate::workbench::now_ms());
    camp_files::report(&ctx.root, &products, &version, &id, &environment, &now)
}

/// « Exporter en Markdown » du compte rendu, à l'emplacement choisi ; `None` si l'utilisateur
/// annule.
#[tauri::command]
pub async fn recette_campaign_report_export(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    version: String,
    id: String,
    environment: String,
) -> Result<Option<String>, CommandError> {
    let report = recette_campaign_report(state, project, version, id, environment)?;
    let name = format!(
        "compte-rendu-{}-{}-{}.md",
        report.version_number, report.campaign_id, report.environment
    )
    .replace([' ', '/', '\\'], "-");
    let picked = window
        .dialog()
        .file()
        .set_title("Exporter le compte rendu")
        .set_file_name(name)
        .add_filter("Markdown", &["md"])
        .set_parent(&window)
        .blocking_save_file();
    let Some(target) = picked
        .map(|p| {
            p.into_path().map_err(|error| {
                CommandError::new(
                    CommandErrorKind::Io,
                    format!("L'emplacement choisi n'est pas accessible : {error}."),
                )
            })
        })
        .transpose()?
    else {
        return Ok(None);
    };
    let text = campaigns::report_markdown(&report);
    let path = target.clone();
    tauri::async_runtime::spawn_blocking(move || std::fs::write(&path, text.as_bytes()))
        .await
        .map_err(|e| CommandError::new(CommandErrorKind::Io, e.to_string()))?
        .map_err(|e| CommandError::io("Écriture impossible", &target, &e))?;
    Ok(Some(target.to_string_lossy().into_owned()))
}

/// Plan de test (6.3-e).
#[tauri::command]
pub fn recette_plan(
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
) -> Result<PlanView, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    camp_files::plan(&ctx.root, &products, &id)
}

/// Crée (`id` nul) ou enregistre un plan de test (6.3-e).
#[tauri::command]
pub fn recette_plan_save(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    id: Option<String>,
    plan: Plan,
) -> Result<CampaignsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let id = camp_files::save_plan(&ctx.root, id.as_deref(), &plan)?;
    done(&window, &state, project, Some(id), None)
}

/// Supprime un plan de test.
#[tauri::command]
pub fn recette_plan_delete(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, CampaignUndo>,
    project: Uuid,
    id: String,
) -> Result<CampaignsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let mut undo = Undo::default();
    camp_files::delete_plan(&ctx.root, &id, &mut undo)?;
    let token = push_undo(&book, project, undo)?;
    done(&window, &state, project, None, Some(token))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workbench::{RunTest, TestFailure};

    fn run(tests: Vec<(&str, ItemStatus)>) -> RunView {
        let mut view: RunView = serde_json::from_value(serde_json::json!({
            "id": Uuid::nil(), "number": 1, "folder": "", "environment": "Recette",
            "concurrency": 1, "startedAt": 0, "finishedAt": 0, "finished": true,
            "cancelled": false, "items": [], "revision": 1
        }))
        .unwrap();
        view.tests = tests
            .into_iter()
            .map(|(p, s)| RunTest {
                path: p.to_owned(),
                name: p.to_owned(),
                status: s,
                steps: 1,
                passed: 0,
                failed_step: None,
                failure: (s == ItemStatus::Error).then(|| TestFailure {
                    step_number: Some(2),
                    step: Some("Payer".to_owned()),
                    cause: "Délai dépassé".to_owned(),
                }),
            })
            .collect();
        view
    }

    #[test]
    fn execution_tiree_du_run() {
        let view = run(vec![
            ("a", ItemStatus::Passed),
            ("b", ItemStatus::Error),
            ("c", ItemStatus::Cancelled),
        ]);
        let tests: Vec<String> = ["a", "b", "c", "d"].map(str::to_owned).to_vec();
        let out = executed(&tests, &view);
        let outcomes: Vec<TestOutcome> = out.iter().map(|t| t.outcome).collect();
        assert_eq!(
            outcomes,
            [
                TestOutcome::Passed,
                TestOutcome::Failed,
                TestOutcome::NotRun,
                TestOutcome::NotRun
            ]
        );
        // L'exécution garde ce que le run dit de l'échec.
        assert_eq!(out[1].cause.as_deref(), Some("Délai dépassé"));
        assert_eq!(out[1].step.as_deref(), Some("Payer"));
        assert_eq!(out[1].step_number, Some(2));
        assert_eq!((&out[0].cause, out[0].category), (&None, None));
    }

    #[test]
    fn changement_des_campagnes_forme_json() {
        let change = CampaignsChange {
            view: ValidationsView {
                validations: vec![],
                plans: vec![],
                problems: vec![],
            },
            id: Some("smoke".into()),
            version: Some("boutique-v3".into()),
            undo: None,
        };
        assert_eq!(
            serde_json::to_value(&change).unwrap(),
            serde_json::json!({
                "view": { "validations": [], "plans": [], "problems": [] },
                "id": "smoke",
                "version": "boutique-v3",
                "undo": null
            })
        );
    }
}
