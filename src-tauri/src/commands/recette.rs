//! Domaine « recette » (`docs/plan-v7.md`), lot A : produits et versions métier (6.1-a à c,
//! PV1 à PV3). Chaque modification écrit `recette/produits.yml` et émet `arnod://projet` en portée
//! `recette` ; une suppression rend un jeton pour « Annuler ».

use std::sync::Mutex;

use serde::Serialize;
use tauri::{Manager, State, WebviewWindow};
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::recette::products::{ContractPin, NewVersion, Products, VersionEdit, VersionState};
use crate::recette::store::{self, ProductsView};
use crate::recette::versions::{self, Applied};
use crate::state::AppState;
use crate::tree::undo::UndoBook;
use crate::windows::{self, ProjectScope};

/// Produits d'avant une suppression, par projet, pour « Annuler ».
#[derive(Default)]
pub struct RecetteUndo(Mutex<UndoBook<(Uuid, Products)>>);

/// Produits après une modification ; `id` : produit ou version créé ; `undo` : jeton d'une
/// suppression.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ProductsChange {
    pub view: ProductsView,
    pub id: Option<String>,
    pub undo: Option<Uuid>,
}

fn changed(window: &WebviewWindow, project: Uuid, scope: ProjectScope) {
    windows::project_changed(window.app_handle(), window.label(), project, scope, None);
}

/// Applique une règle aux produits du projet, écrit, diffuse.
fn update(
    window: &WebviewWindow,
    state: &State<'_, AppState>,
    project: Uuid,
    change: impl FnOnce(&mut Products) -> Result<Option<String>, CommandError>,
) -> Result<(ProductsChange, Products), CommandError> {
    let ctx = state.project_ctx(project)?;
    let (id, before) = store::update(&ctx.root, change)?;
    changed(window, project, ProjectScope::Recette);
    Ok((
        ProductsChange {
            view: store::view(&ctx.root),
            id,
            undo: None,
        },
        before,
    ))
}

/// Produits et versions du projet (barre latérale, 6.1-a).
#[tauri::command]
pub fn recette_products(
    state: State<'_, AppState>,
    project: Uuid,
) -> Result<ProductsView, CommandError> {
    let ctx = state.project_ctx(project)?;
    Ok(store::view(&ctx.root))
}

/// PV1 : crée un produit.
#[tauri::command]
pub fn recette_product_create(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    name: String,
) -> Result<ProductsChange, CommandError> {
    Ok(update(&window, &state, project, |p| {
        p.create_product(&name).map(Some)
    })?
    .0)
}

/// Renomme un produit (« Renommer », 6.1-a).
#[tauri::command]
pub fn recette_product_rename(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    product: String,
    name: String,
) -> Result<ProductsChange, CommandError> {
    Ok(update(&window, &state, project, |p| {
        p.rename_product(&product, &name).map(|()| None)
    })?
    .0)
}

/// Retire un produit et ses versions ; « Annuler » le remet.
#[tauri::command]
pub fn recette_product_delete(
    window: WebviewWindow,
    state: State<'_, AppState>,
    undo: State<'_, RecetteUndo>,
    project: Uuid,
    product: String,
) -> Result<ProductsChange, CommandError> {
    let (mut out, before) = update(&window, &state, project, |p| {
        p.delete_product(&product).map(|_| None)
    })?;
    out.undo = Some(push_undo(&undo, project, before)?);
    Ok(out)
}

/// PV2 : « Nouvelle version » (6.1-c).
#[tauri::command]
pub fn recette_version_create(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    product: String,
    version: NewVersion,
) -> Result<ProductsChange, CommandError> {
    let ctx = state.project_ctx(project)?;
    let current = project_contracts(&ctx.root);
    Ok(update(&window, &state, project, |p| {
        p.add_version(&product, &version, &current).map(Some)
    })?
    .0)
}

/// Numéro, libellé et échéance d'une version (6.1-b).
#[tauri::command]
pub fn recette_version_edit(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    product: String,
    version: String,
    edit: VersionEdit,
) -> Result<ProductsChange, CommandError> {
    Ok(update(&window, &state, project, |p| {
        p.edit_version(&product, &version, &edit).map(|()| None)
    })?
    .0)
}

/// État d'une version (« Marquer livrée », 6.1-b).
#[tauri::command]
pub fn recette_version_state(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    product: String,
    version: String,
    value: VersionState,
) -> Result<ProductsChange, CommandError> {
    let today = crate::recette::today();
    Ok(update(&window, &state, project, |p| {
        p.set_state(&product, &version, value, &today)
            .map(|()| None)
    })?
    .0)
}

/// PV2 : nouvel ordre des versions (⋮⋮, R2).
#[tauri::command]
pub fn recette_version_reorder(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    product: String,
    ids: Vec<String>,
) -> Result<ProductsChange, CommandError> {
    Ok(update(&window, &state, project, |p| {
        p.reorder(&product, &ids).map(|()| None)
    })?
    .0)
}

/// Retire une version ; « Annuler » la remet.
#[tauri::command]
pub fn recette_version_delete(
    window: WebviewWindow,
    state: State<'_, AppState>,
    undo: State<'_, RecetteUndo>,
    project: Uuid,
    product: String,
    version: String,
) -> Result<ProductsChange, CommandError> {
    let (mut out, before) = update(&window, &state, project, |p| {
        p.delete_version(&product, &version).map(|()| None)
    })?;
    out.undo = Some(push_undo(&undo, project, before)?);
    Ok(out)
}

fn push_undo(
    undo: &State<'_, RecetteUndo>,
    project: Uuid,
    before: Products,
) -> Result<Uuid, CommandError> {
    let mut book = undo
        .0
        .lock()
        .map_err(|_| CommandError::new(CommandErrorKind::Io, "Annulation indisponible."))?;
    Ok(book.push((project, before)))
}

/// « Annuler » une suppression : les produits d'avant sont réécrits.
#[tauri::command]
pub fn recette_undo(
    window: WebviewWindow,
    state: State<'_, AppState>,
    undo: State<'_, RecetteUndo>,
    project: Uuid,
    token: Uuid,
) -> Result<ProductsView, CommandError> {
    let entry = undo
        .0
        .lock()
        .map_err(|_| CommandError::new(CommandErrorKind::Io, "Annulation indisponible."))?
        .take(token);
    let Some((owner, products)) = entry.filter(|(owner, _)| *owner == project) else {
        return Err(CommandError::new(
            CommandErrorKind::UndoExpired,
            "Cette suppression ne peut plus être annulée.",
        ));
    };
    let ctx = state.project_ctx(owner)?;
    store::write(&ctx.root, &products)?;
    changed(&window, project, ProjectScope::Recette);
    Ok(store::view(&ctx.root))
}

/// PV3 : ce qui s'applique à une version (6.1-b) : version retenue de chaque test.
#[tauri::command]
pub fn recette_applied(
    state: State<'_, AppState>,
    project: Uuid,
    product: String,
    version: String,
) -> Result<Applied, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let tests = versions::test_tags(&ctx.root)?;
    versions::applied(products.product(&product)?, &version, &tests)
}

/// Version métier d'un test (`None` la retire).
#[tauri::command]
pub fn recette_test_version(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    test: String,
    version: Option<String>,
) -> Result<(), CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    versions::set_test_version(&ctx.root, &products, &test, version.as_deref())?;
    changed(&window, project, ProjectScope::Tree);
    changed(&window, project, ProjectScope::Recette);
    Ok(())
}

/// Q3 : nouvelle version d'un test, copie sœur « Nom (v3) » ; rend son chemin.
#[tauri::command]
pub fn recette_test_new_version(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    test: String,
    version: String,
) -> Result<String, CommandError> {
    let ctx = state.project_ctx(project)?;
    let products = store::read(&ctx.root)?;
    let path = versions::new_test_version(&ctx.root, &products, &test, &version)?;
    changed(&window, project, ProjectScope::Tree);
    changed(&window, project, ProjectScope::Recette);
    Ok(path)
}

/// Versions actuelles des contrats du projet (« Contrats » de 6.1-c) ; un contrat déduit ou
/// illisible n'en a pas.
fn project_contracts(root: &std::path::Path) -> Vec<ContractPin> {
    crate::contract::file::list(root)
        .into_iter()
        .filter(|c| c.error.is_none() && !c.deduced)
        .map(|c| ContractPin {
            file: c.path,
            version: c.version,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn changement_des_produits_forme_json() {
        let change = ProductsChange {
            view: ProductsView::default(),
            id: Some("boutique".into()),
            undo: None,
        };
        assert_eq!(
            serde_json::to_value(&change).unwrap(),
            serde_json::json!({
                "view": { "products": [], "error": null },
                "id": "boutique",
                "undo": null,
            })
        );
    }
}
