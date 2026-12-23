//! Lecture et écriture de `recette/produits.yml` (`docs/plan-v7.md`, R1) : un fichier illisible
//! est signalé et jamais réécrit.

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

use super::RECETTE_DIR;
use super::products::{ContractPin, FORMAT, Products};
use crate::error::{CommandError, CommandErrorKind};
use crate::opencollection::yaml;

/// Fichier des produits, dans `recette/`.
pub const PRODUCTS_FILE: &str = "produits.yml";

/// Produits du projet, tels que l'interface les montre.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ProductsView {
    pub products: Vec<super::products::Product>,
    /// Fichier illisible (R1) : la raison ; la liste est alors vide et rien n'est écrit.
    pub error: Option<String>,
}

/// Chemin de `recette/produits.yml`.
pub fn path(root: &Path) -> PathBuf {
    root.join(RECETTE_DIR).join(PRODUCTS_FILE)
}

/// Produits du projet ; aucun si le fichier n'existe pas ; une erreur s'il est illisible.
pub fn read(root: &Path) -> Result<Products, CommandError> {
    let file = path(root);
    if !file.exists() {
        return Ok(Products::default());
    }
    let value = yaml::read(&file)?;
    let products: Products = serde_json::from_value(value).map_err(|error| {
        CommandError::new(
            CommandErrorKind::CorruptState,
            format!("recette/{PRODUCTS_FILE} est illisible : {error}."),
        )
    })?;
    if products.format > FORMAT {
        return Err(CommandError::new(
            CommandErrorKind::NewerVersion,
            format!(
                "recette/{PRODUCTS_FILE} a été écrit par une version plus récente d'Arnod (format {}).",
                products.format
            ),
        ));
    }
    Ok(products)
}

/// Vue des produits : la raison d'un fichier illisible plutôt qu'une erreur.
pub fn view(root: &Path) -> ProductsView {
    match read(root) {
        Ok(products) => ProductsView {
            products: products.products,
            error: None,
        },
        Err(error) => ProductsView {
            products: Vec::new(),
            error: Some(error.message),
        },
    }
}

/// Écrit les produits (écriture atomique, notée pour le surveillant).
pub fn write(root: &Path, products: &Products) -> Result<(), CommandError> {
    let dir = root.join(RECETTE_DIR);
    fs::create_dir_all(&dir).map_err(|e| CommandError::io("Écriture impossible", &dir, &e))?;
    let value = serde_json::to_value(products).map_err(|error| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Produits illisibles : {error}."),
        )
    })?;
    yaml::write(&path(root), &value)
}

/// Lit, applique `change` et écrit ; un fichier illisible n'est jamais réécrit (R1).
pub fn update<T>(
    root: &Path,
    change: impl FnOnce(&mut Products) -> Result<T, CommandError>,
) -> Result<(T, Products), CommandError> {
    let mut products = read(root)?;
    let before = products.clone();
    let out = change(&mut products)?;
    products.format = FORMAT;
    write(root, &products)?;
    Ok((out, before))
}

/// Versions actuelles des contrats du projet (« Contrats » de 6.1-c) ; un contrat déduit ou
/// illisible n'en a pas.
pub fn project_contracts(root: &Path) -> Vec<ContractPin> {
    crate::contract::file::list(root)
        .into_iter()
        .filter(|c| c.error.is_none() && !c.deduced)
        .map(|c| ContractPin {
            file: c.path,
            version: c.version,
        })
        .collect()
}
