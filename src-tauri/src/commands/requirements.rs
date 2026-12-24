//! Exigences de la recette (`docs/plan-v7.md`, lot B1 : EX1, EX2 ; 6.2-a à 6.2-b quater). Chaque
//! modification écrit sous `recette/exigences/` et émet `arnod://projet` en portée `recette` ;
//! une suppression rend un jeton pour « Annuler ».

use std::path::Path;
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::recette::drop_targets::{self, DropRefusals};
use crate::recette::products::Products;
use crate::recette::req_files;
use crate::recette::req_import::{self, ImportPreview};
use crate::recette::req_links::{self, Coverage, NewCoveringTest, TestCoverage, TestProposal};
use crate::recette::req_view::{self, RequirementDetail, RequirementsView};
use crate::recette::requirements::{Change, NewRequirement, Requirement, RequirementDraft};
use crate::recette::store;
use crate::state::AppState;
use crate::tree::CreatedTest;
use crate::tree::undo::{Undo, UndoBook};
use crate::windows::{self, ProjectScope};
use crate::workbench::{ProjectCtx, Workbench};

/// Fichiers d'avant une suppression, par projet, pour « Annuler ».
#[derive(Default)]
pub struct RequirementUndo(Mutex<UndoBook<(Uuid, Undo)>>);

/// Référentiel après une modification ; `id` : exigence ou dossier créé ou touché ; `undo` :
/// jeton d'une suppression.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RequirementsChange {
    pub view: RequirementsView,
    pub id: Option<String>,
    pub undo: Option<Uuid>,
}

/// Ce que la fiche montre pendant une modification (6.2-b ter).
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RequirementCheck {
    /// Ce qui change le sens ; vide : une correction sans question.
    pub changes: Vec<Change>,
    /// Identifiant de la remplaçante, si la règle change.
    pub replacement_id: String,
    /// Fin proposée (dernière version où elle s'applique).
    pub until: Option<String>,
    /// Version suivante : la remplaçante s'applique à partir d'elle.
    pub from: Option<String>,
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

/// Le référentiel relu, avec la dernière exécution de ses tests sur ce poste.
fn view(window: &WebviewWindow, ctx: &ProjectCtx) -> RequirementsView {
    let bench = window.state::<Arc<Workbench>>();
    req_view::view(&ctx.root, &bench.statuses(ctx))
}

fn done(
    window: &WebviewWindow,
    project: Uuid,
    ctx: &ProjectCtx,
    id: Option<String>,
) -> RequirementsChange {
    changed(window, project);
    RequirementsChange {
        view: view(window, ctx),
        id,
        undo: None,
    }
}

fn push_undo(
    book: &State<'_, RequirementUndo>,
    project: Uuid,
    undo: Undo,
) -> Result<Uuid, CommandError> {
    let mut book = book
        .0
        .lock()
        .map_err(|_| CommandError::new(CommandErrorKind::Io, "Annulation indisponible."))?;
    Ok(book.push((project, undo)))
}

/// EX1 : le référentiel du projet (barre latérale, 6.2-a).
#[tauri::command]
pub fn recette_requirements(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
) -> Result<RequirementsView, CommandError> {
    let ctx = state.project_ctx(project)?;
    Ok(view(&window, &ctx))
}

/// EX2 : une exigence (6.2-b).
#[tauri::command]
pub fn recette_requirement(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    id: String,
) -> Result<RequirementDetail, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    req_view::detail(&ctx.root, &products, &id, &bench.statuses(&ctx))
}

/// Identifiant proposé pour une nouvelle exigence du dossier (6.2-a ter).
#[tauri::command]
pub fn recette_requirement_propose(
    state: State<'_, AppState>,
    project: Uuid,
    folder: String,
) -> Result<String, CommandError> {
    let ctx = state.project_ctx(project)?;
    let scan = req_files::scan(&ctx.root);
    Ok(req_files::propose_id(&ctx.root, &scan, &folder))
}

/// EX1 : « Créer l'exigence » (6.2-a ter).
#[tauri::command]
pub fn recette_requirement_create(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    requirement: NewRequirement,
) -> Result<RequirementsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let created = Requirement::create(&requirement, &products)?;
    let scan = req_files::scan(&ctx.root);
    req_files::check_free(&ctx.root, &scan, &created.id)?;
    req_files::create(&ctx.root, &requirement.draft.folder, &created)?;
    Ok(done(&window, project, &ctx, Some(created.id)))
}

fn product_of<'a>(
    products: &'a Products,
    requirement: &Requirement,
) -> Result<&'a crate::recette::products::Product, CommandError> {
    products.product(&requirement.product)
}

/// 6.2-b ter : ce que change la saisie, et la remplaçante proposée.
#[tauri::command]
pub fn recette_requirement_check(
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
    draft: RequirementDraft,
) -> Result<RequirementCheck, CommandError> {
    let ctx = state.project_ctx(project)?;
    let entry = req_files::find(&ctx.root, &id)?;
    let products = store::read(&ctx.root)?;
    let requirement = &entry.requirement;
    let changes = requirement.changes(&draft)?;
    let scan = req_files::scan(&ctx.root);
    let replacement_id = req_files::propose_id(&ctx.root, &scan, &entry.folder);
    let product = product_of(&products, requirement)?;
    let until = crate::recette::requirements::suggested_end(product, requirement);
    let from = until.as_deref().and_then(|u| {
        let at = product.versions.iter().position(|v| v.id == u)?;
        product.versions.get(at + 1).map(|v| v.id.clone())
    });
    Ok(RequirementCheck {
        changes,
        replacement_id,
        until,
        from,
    })
}

/// EX2 : « Modifier » (6.2-b ter). Sans `until` : une correction sur place. Avec `until` : la
/// règle change, elle prend fin en `until` et une remplaçante (`replacement`) est créée ; rend
/// l'identifiant de l'exigence à ouvrir.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn recette_requirement_edit(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
    draft: RequirementDraft,
    until: Option<String>,
    replacement: Option<String>,
    review: bool,
) -> Result<RequirementsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let entry = req_files::find(&ctx.root, &id)?;
    let products = store::read(&ctx.root)?;
    let mut requirement = entry.requirement.clone();
    let opened = if let Some(until) = until {
        let scan = req_files::scan(&ctx.root);
        let new_id = match replacement {
            Some(r) => r,
            None => req_files::propose_id(&ctx.root, &scan, &entry.folder),
        };
        let new_id = crate::recette::requirements::check_id(&new_id)?;
        req_files::check_free(&ctx.root, &scan, &new_id)?;
        let product = product_of(&products, &requirement)?;
        let next = requirement.replace(product, &draft, &until, &new_id)?;
        req_files::create(&ctx.root, &draft.folder, &next)?;
        req_files::write_file(&entry.file, &requirement)?;
        next.id
    } else {
        let changes = if review {
            requirement.changes(&draft)?
        } else {
            Vec::new()
        };
        requirement.correct(&draft)?;
        req_files::write_file(&entry.file, &requirement)?;
        if draft.folder != entry.folder {
            req_files::move_requirement(&ctx.root, &id, &draft.folder)?;
        }
        // V8 lot C (IM1) : la règle change mais reste la même exigence ; ses tests sont à revoir.
        let at = crate::recette::campaigns::stamp(crate::workbench::now_ms());
        crate::recette::review::mark_requirement(
            &ctx.root,
            &entry.requirement,
            &requirement,
            changes,
            at,
        )?;
        id
    };
    Ok(done(&window, project, &ctx, Some(opened)))
}

/// « Terminer… à partir d'une version » (6.2-b bis, b quater) ; `None` la remet en vigueur.
#[tauri::command]
pub fn recette_requirement_terminate(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
    until: Option<String>,
) -> Result<RequirementsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let entry = req_files::find(&ctx.root, &id)?;
    let products = store::read(&ctx.root)?;
    let mut requirement = entry.requirement.clone();
    requirement.terminate(product_of(&products, &requirement)?, until.as_deref())?;
    req_files::write_file(&entry.file, &requirement)?;
    Ok(done(&window, project, &ctx, Some(id)))
}

/// « Dupliquer » (6.2-b bis) : même dossier, identifiant suivant.
#[tauri::command]
pub fn recette_requirement_duplicate(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
) -> Result<RequirementsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let entry = req_files::find(&ctx.root, &id)?;
    let scan = req_files::scan(&ctx.root);
    let new_id = req_files::propose_id(&ctx.root, &scan, &entry.folder);
    let copy = entry.requirement.duplicate(&new_id)?;
    req_files::create(&ctx.root, &entry.folder, &copy)?;
    Ok(done(&window, project, &ctx, Some(copy.id)))
}

/// « Déplacer vers… », glisser sur un dossier (6.2-a bis).
#[tauri::command]
pub fn recette_requirement_move(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
    folder: String,
) -> Result<RequirementsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    req_files::move_requirement(&ctx.root, &id, &folder)?;
    Ok(done(&window, project, &ctx, Some(id)))
}

/// « Supprimer définitivement » (6.2-b quater) : le fichier et les liens des tests ; l'identifiant
/// n'est jamais repris (R5). « Annuler » remet tout.
#[tauri::command]
pub fn recette_requirement_delete(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, RequirementUndo>,
    project: Uuid,
    id: String,
) -> Result<RequirementsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let mut undo = Undo::default();
    let links = req_view::remove_links(&ctx.root, &id, &mut undo)?;
    if let Err(error) = req_files::delete(&ctx.root, &id, &mut undo) {
        undo.apply()?;
        return Err(error);
    }
    if links > 0 {
        windows::project_changed(
            window.app_handle(),
            window.label(),
            project,
            ProjectScope::Tree,
            None,
        );
    }
    let mut out = done(&window, project, &ctx, Some(id));
    out.undo = Some(push_undo(&book, project, undo)?);
    Ok(out)
}

/// « + Dossier », « + Sous-dossier » (6.2-a, 6.2-a bis).
#[tauri::command]
pub fn recette_requirement_folder_create(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    parent: String,
    name: String,
) -> Result<RequirementsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let path = req_files::create_folder(&ctx.root, &parent, &name)?;
    Ok(done(&window, project, &ctx, Some(path)))
}

/// « Renommer » un dossier (F2) ; rend son nouveau chemin.
#[tauri::command]
pub fn recette_requirement_folder_rename(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    folder: String,
    name: String,
) -> Result<RequirementsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let path = req_files::rename_folder(&ctx.root, &folder, &name)?;
    Ok(done(&window, project, &ctx, Some(path)))
}

/// « Déplacer vers… » un dossier ; rend son nouveau chemin.
#[tauri::command]
pub fn recette_requirement_folder_move(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    folder: String,
    parent: String,
) -> Result<RequirementsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let path = req_files::move_folder(&ctx.root, &folder, &parent)?;
    Ok(done(&window, project, &ctx, Some(path)))
}

/// « Supprimer le dossier… » : ses exigences vont dans `target` (le parent par défaut).
#[tauri::command]
pub fn recette_requirement_folder_delete(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, RequirementUndo>,
    project: Uuid,
    folder: String,
    target: Option<String>,
) -> Result<RequirementsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let mut undo = Undo::default();
    req_files::delete_folder(&ctx.root, &folder, target.as_deref(), &mut undo)?;
    let mut out = done(&window, project, &ctx, None);
    out.undo = Some(push_undo(&book, project, undo)?);
    Ok(out)
}

fn tree_changed(window: &WebviewWindow, project: Uuid) {
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Tree,
        None,
    );
}

/// EX3 : « Couvre » d'un test (6.2-c).
#[tauri::command]
pub fn recette_test_coverage(
    state: State<'_, AppState>,
    project: Uuid,
    test: String,
) -> Result<TestCoverage, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    req_links::test_coverage(&ctx.root, &products, &test)
}

/// EX3 : lie le test à une exigence (entière, ou ces critères) ou retire le lien (`remove`).
#[tauri::command]
pub fn recette_test_link(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    test: String,
    requirement: String,
    criteria: Vec<String>,
    remove: bool,
) -> Result<TestCoverage, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    let mut undo = Undo::default();
    req_links::set_links(&ctx.root, &test, &requirement, &criteria, remove, &mut undo)?;
    changed(&window, project);
    tree_changed(&window, project);
    req_links::test_coverage(&ctx.root, &products, &test)
}

/// Tests liés à une exigence d'un coup : ceux qui ont reçu le lien, et le référentiel relu.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RequirementCovered {
    pub change: RequirementsChange,
    pub tests: Vec<String>,
}

/// Lie les tests `tests` à l'exigence, ou à son critère, en plus de ce qu'ils couvrent déjà
/// (`docs/plan-glisser-partout.md`, GP3) ; `undo` : jeton de [`recette_requirement_undo`].
#[tauri::command]
pub fn recette_requirement_cover(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, RequirementUndo>,
    project: Uuid,
    id: String,
    criterion: Option<String>,
    tests: Vec<String>,
) -> Result<RequirementCovered, CommandError> {
    let ctx = state.project_ctx(project)?;
    let (tests, undo) = req_links::cover(&ctx.root, &id, criterion.as_deref(), &tests)?;
    let token = push_undo(&book, project, undo)?;
    tree_changed(&window, project);
    let mut change = done(&window, project, &ctx, Some(id));
    change.undo = Some(token);
    Ok(RequirementCovered { change, tests })
}

/// Ce qui refuserait les tests et dossiers `paths` (R2), lu au début d'un glissé et à l'ouverture
/// d'« Ajouter à une campagne ▸ » : hors du fil de la fenêtre, le glissé ne l'attend pas.
#[tauri::command]
pub async fn recette_drop_refusals(
    state: State<'_, AppState>,
    project: Uuid,
    paths: Vec<String>,
) -> Result<DropRefusals, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    drop_targets::refusals(&ctx.root, &products, &paths)
}

/// « Créer un test » sur l'exigence ou un critère : ce qui est proposé (6.2-b quinquies).
#[tauri::command]
pub fn recette_requirement_test_proposal(
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
    criterion: Option<String>,
) -> Result<TestProposal, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    req_links::propose_test(&ctx.root, &products, &id, criterion.as_deref())
}

/// « Créer et ouvrir » : le test, déjà lié et en la version métier de l'exigence.
#[tauri::command]
pub fn recette_requirement_test_create(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
    test: NewCoveringTest,
) -> Result<CreatedTest, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root).unwrap_or_default();
    let mut undo = Undo::default();
    let created = req_links::create_test(&ctx.root, &products, &id, &test, &mut undo)?;
    changed(&window, project);
    tree_changed(&window, project);
    Ok(created)
}

/// EX4 : couverture d'un produit dans une version métier (6.2-d).
#[tauri::command]
pub fn recette_coverage(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    product: String,
    version: String,
) -> Result<Coverage, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let scan = req_files::scan(&ctx.root);
    let links = req_view::test_links(&ctx.root)?;
    let mut coverage = req_links::coverage(
        &scan,
        &links,
        &products,
        &product,
        &version,
        &bench.statuses(&ctx),
    )?;
    // V8 lot C (IM4) : l'anomalie ouverte d'un test lié, sur la ligne de l'exigence.
    let open = crate::recette::ano_files::open_all(&ctx.root);
    req_links::attach_anomalies(&mut coverage, &open, &links);
    // 6.2-d : chaque exigence sur chaque environnement, d'après les campagnes de la version.
    let executions = crate::recette::camp_files::version_executions(&ctx.root, &version);
    let environments = crate::recette::camp_files::environments(&ctx.root);
    req_links::attach_matrix(&mut coverage, environments, &executions, &links);
    Ok(coverage)
}

fn dialog_path(
    picked: Option<tauri_plugin_dialog::FilePath>,
) -> Result<Option<std::path::PathBuf>, CommandError> {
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

/// « Exporter la couverture » en CSV, à l'emplacement choisi ; `None` si l'utilisateur annule.
#[tauri::command]
pub async fn recette_coverage_export(
    window: WebviewWindow,
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    product: String,
    version: String,
) -> Result<Option<String>, CommandError> {
    let coverage = recette_coverage(state, bench, project, product, version)?;
    let name = format!(
        "couverture-{}-{}.csv",
        coverage.product, coverage.version_number
    )
    .replace([' ', '/', '\\'], "-");
    let picked = window
        .dialog()
        .file()
        .set_title("Exporter la couverture")
        .set_file_name(name)
        .add_filter("Fichier CSV", &["csv"])
        .set_parent(&window)
        .blocking_save_file();
    let Some(target) = dialog_path(picked)? else {
        return Ok(None);
    };
    let text = format!("\u{feff}{}", req_links::coverage_csv(&coverage));
    let path = target.clone();
    tauri::async_runtime::spawn_blocking(move || std::fs::write(&path, text.as_bytes()))
        .await
        .map_err(|e| CommandError::new(CommandErrorKind::Io, e.to_string()))?
        .map_err(|e| CommandError::io("Écriture impossible", &target, &e))?;
    Ok(Some(target.to_string_lossy().into_owned()))
}

fn import_plan(
    root: &Path,
    product: &str,
    since: &str,
    folder: &str,
    path: &Path,
) -> Result<(ImportPreview, req_import::Planned), CommandError> {
    let text = std::fs::read_to_string(path)
        .map_err(|e| CommandError::io("Lecture impossible", path, &e))?;
    let products = store::read(root)?;
    let file = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    req_import::plan(
        root,
        &products,
        product,
        since,
        folder,
        &file,
        &path.to_string_lossy(),
        &text,
    )
}

/// « Importer (CSV) » : le fichier choisi et ce qu'il donnerait, sans rien écrire ; `None` si
/// l'utilisateur annule.
#[tauri::command]
pub async fn recette_requirement_import_pick(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    product: String,
    since: String,
    folder: String,
) -> Result<Option<ImportPreview>, CommandError> {
    let ctx = state.project_ctx(project)?;
    let picked = window
        .dialog()
        .file()
        .set_title("Importer des exigences : un fichier CSV")
        .add_filter("Fichier CSV", &["csv", "tsv", "txt"])
        .set_parent(&window)
        .blocking_pick_file();
    let Some(path) = dialog_path(picked)? else {
        return Ok(None);
    };
    Ok(Some(
        import_plan(&ctx.root, &product, &since, &folder, &path)?.0,
    ))
}

/// Relit le fichier avec d'autres réglages (produit, version, dossier).
#[tauri::command]
pub fn recette_requirement_import_preview(
    state: State<'_, AppState>,
    project: Uuid,
    product: String,
    since: String,
    folder: String,
    path: String,
) -> Result<ImportPreview, CommandError> {
    let ctx = state.project_ctx(project)?;
    Ok(import_plan(&ctx.root, &product, &since, &folder, Path::new(&path))?.0)
}

/// « Importer » : écrit les lignes prêtes ; « Annuler » les retire.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn recette_requirement_import(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, RequirementUndo>,
    project: Uuid,
    product: String,
    since: String,
    folder: String,
    path: String,
) -> Result<RequirementsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let (_, planned) = import_plan(&ctx.root, &product, &since, &folder, Path::new(&path))?;
    let mut undo = Undo::default();
    let ids = req_import::apply(&ctx.root, &planned, &mut undo)?;
    let mut out = done(&window, project, &ctx, ids.first().cloned());
    out.undo = Some(push_undo(&book, project, undo)?);
    Ok(out)
}

/// « Annuler » une suppression d'exigence ou de dossier, ou des tests liés d'un coup.
#[tauri::command]
pub fn recette_requirement_undo(
    window: WebviewWindow,
    state: State<'_, AppState>,
    book: State<'_, RequirementUndo>,
    project: Uuid,
    token: Uuid,
) -> Result<RequirementsView, CommandError> {
    let entry = book
        .0
        .lock()
        .map_err(|_| CommandError::new(CommandErrorKind::Io, "Annulation indisponible."))?
        .take(token);
    let Some((owner, undo)) = entry.filter(|(owner, _)| *owner == project) else {
        return Err(CommandError::new(
            CommandErrorKind::UndoExpired,
            "Cette action ne peut plus être annulée.",
        ));
    };
    let ctx = state.project_ctx(owner)?;
    undo.apply()?;
    changed(&window, project);
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Tree,
        None,
    );
    Ok(view(&window, &ctx))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn changement_des_exigences_forme_json() {
        let change = RequirementsChange {
            view: RequirementsView::default(),
            id: Some("EX-PAI-016".into()),
            undo: None,
        };
        assert_eq!(
            serde_json::to_value(&change).unwrap(),
            serde_json::json!({
                "view": { "folders": [], "requirements": [], "problems": [] },
                "id": "EX-PAI-016",
                "undo": null,
            })
        );
        let check = RequirementCheck {
            changes: vec![Change {
                what: "C2".into(),
                before: "100 €".into(),
                after: "150 €".into(),
            }],
            replacement_id: "EX-PAI-017".into(),
            until: Some("boutique-v3".into()),
            from: None,
        };
        assert_eq!(
            serde_json::to_value(&check).unwrap(),
            serde_json::json!({
                "changes": [{ "what": "C2", "before": "100 €", "after": "150 €" }],
                "replacementId": "EX-PAI-017",
                "until": "boutique-v3",
                "from": null,
            })
        );
    }
}
