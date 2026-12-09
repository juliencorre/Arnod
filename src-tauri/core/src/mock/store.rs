//! Mocks déclarés dans `extensions.arnod.mocks` de la racine du projet (lot D).

use std::path::Path;

use super::MockSpec;
use crate::error::{CommandError, CommandErrorKind};
use crate::flow::store::set_entry;
use crate::opencollection::collection;

/// Clé des mocks dans `extensions.arnod`.
pub const MOCKS: &str = "mocks";

/// Mocks du projet, par nom ; une entrée illisible est ignorée.
pub fn list(root: &Path) -> Vec<(String, MockSpec)> {
    let Some(arnod) = collection::read_arnod(root) else {
        return Vec::new();
    };
    let Some(map) = arnod.get(MOCKS).and_then(serde_json::Value::as_object) else {
        return Vec::new();
    };
    map.iter()
        .filter_map(|(name, value)| {
            serde_json::from_value::<MockSpec>(value.clone())
                .ok()
                .map(|spec| (name.clone(), spec))
        })
        .collect()
}

/// Un mock du projet.
pub fn get(root: &Path, name: &str) -> Result<MockSpec, CommandError> {
    list(root)
        .into_iter()
        .find(|(n, _)| n == name)
        .map(|(_, spec)| spec)
        .ok_or_else(|| {
            CommandError::new(
                CommandErrorKind::NotFound,
                format!("Le mock « {name} » n'existe plus dans ce projet."),
            )
        })
}

/// Écrit un mock ; `None` le retire.
pub fn save(root: &Path, name: &str, spec: Option<&MockSpec>) -> Result<(), CommandError> {
    let value = match spec {
        Some(spec) => Some(serde_json::to_value(spec).map_err(|e| {
            CommandError::new(CommandErrorKind::Io, format!("Mock illisible : {e}."))
        })?),
        None => None,
    };
    collection::update_arnod(root, |arnod| set_entry(arnod, MOCKS, name, value))
}
