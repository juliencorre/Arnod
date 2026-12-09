//! Catalogue des natures d'étape (`docs/etude-catalogue-etapes.md`,
//! `docs/plan-accueil-non-classes.md`) : définitions déclaratives, leur
//! reconnaissance et les valeurs d'un essai.
//!
//! REST est intégrée ; les autres natures viennent de l'index signé du catalogue
//! (`index.rs`, V6 lot A), embarqué ou téléchargé.

pub mod batch;
pub mod definition;
pub mod detect;
pub mod files;
pub mod http;
pub mod index;
pub mod run;
pub mod ssh;
pub mod values;

#[cfg(test)]
mod grpc_tests;
#[cfg(test)]
mod index_tests;
#[cfg(test)]
mod kafka_tests;
#[cfg(test)]
mod run_tests;
#[cfg(test)]
mod ssh_tests;
#[cfg(test)]
mod ssh_testserver;
#[cfg(test)]
mod tests;

use std::collections::BTreeMap;
use std::path::Path;

use serde::Serialize;

pub use definition::{Definition, Family};
pub use detect::Detection;
pub use index::{Index, IndexOrigin, LocalState};

/// Date des définitions intégrées à cette version d'Arnod.
pub const BUILTIN_DATE: &str = "2026-11-10";

/// Textes des définitions intégrées, dans l'ordre du catalogue.
const BUILTIN: [(&str, &str); 1] = [("rest.json", include_str!("../../../steps/rest.json"))];

/// Origine d'une nature.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "StepOrigin"))]
#[serde(rename_all = "camelCase")]
pub enum Origin {
    /// Livrée avec Arnod, toujours dans un projet.
    Builtin,
    /// Du catalogue : entre dans un projet quand on l'y ajoute (V6, R3).
    Catalog,
}

/// Nature telle que l'interface l'affiche et en rend le formulaire.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StepNature {
    #[serde(flatten)]
    pub definition: Definition,
    pub origin: Origin,
    /// Son moteur est livré : elle s'exécute dans un test.
    pub runnable: bool,
    /// Elle s'essaie depuis l'accueil (`trial_send`).
    pub trial: bool,
    /// Dans le projet demandé : toujours présente ou épinglée (R3).
    pub in_project: bool,
    /// Version épinglée dans le projet.
    pub pinned: Option<String>,
    /// Une version plus récente que l'épinglée est au catalogue (R4).
    pub update: bool,
    /// Arrivée depuis la dernière visite du catalogue (4.4-a).
    pub new: bool,
    /// Relue par l'équipe Arnod.
    pub reviewed: bool,
    /// Nombre de projets qui l'utilisent, selon la source.
    pub projects: u32,
    /// Ce qu'elle demande (4.4-d).
    pub requires: Vec<String>,
    /// Dépôt de ses sources.
    pub repository: Option<String>,
}

/// Source des définitions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "StepCatalogSource"))]
#[serde(rename_all = "camelCase")]
pub struct CatalogSource {
    /// Nom du catalogue (`arnod-steps`).
    pub name: String,
    /// Version de l'index en service, `AAAA.MM.JJ`.
    pub updated: String,
    /// Index embarqué ou téléchargé et vérifié.
    pub origin: IndexOrigin,
    /// Une source et sa clé sont fournies à cette version d'Arnod (Q1).
    pub configured: bool,
    /// Dernière vérification (ms depuis l'époque Unix).
    pub checked_at: Option<u64>,
}

/// Catalogue des natures disponibles sur ce poste.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StepCatalog {
    pub source: CatalogSource,
    pub natures: Vec<StepNature>,
}

/// Définitions intégrées valides (R1) ; une définition invalide n'est pas proposée.
pub fn builtin() -> Vec<Definition> {
    BUILTIN
        .iter()
        .filter_map(|(_, text)| definition::parse(text).ok())
        .collect()
}

/// Catalogue de ce poste, vu depuis le projet `root` (sans projet : rien d'épinglé).
pub fn catalog(data_dir: &Path, root: Option<&Path>) -> StepCatalog {
    let key = index::PUBLIC_KEY;
    let (current, origin) = index::current(data_dir, key);
    let state = index::local_state(data_dir);
    let configured = key.is_some() && index::SOURCE_URL.is_some();
    build(&current, origin, configured, &state, root.map(index::pins))
}

/// Catalogue d'après un index, l'état du poste et l'épinglage d'un projet (pur).
pub fn build(
    current: &Index,
    origin: IndexOrigin,
    configured: bool,
    state: &LocalState,
    pins: Option<BTreeMap<String, String>>,
) -> StepCatalog {
    let seen = state.seen.as_deref().unwrap_or(index::FIRST_SEEN);
    let pins = pins.unwrap_or_default();
    let mut natures: Vec<StepNature> = builtin()
        .into_iter()
        .map(|definition| StepNature {
            runnable: index::runnable(&definition),
            trial: true,
            definition,
            origin: Origin::Builtin,
            in_project: true,
            pinned: None,
            update: false,
            new: false,
            reviewed: true,
            projects: 0,
            requires: vec!["Réseau : l'adresse de la requête".to_owned()],
            repository: None,
        })
        .collect();
    for entry in &current.natures {
        let id = entry.definition.id.as_str();
        let always = index::ALWAYS.contains(&id);
        let pinned = if always { None } else { pins.get(id).cloned() };
        natures.push(StepNature {
            runnable: index::runnable(&entry.definition),
            trial: is_trial(&entry.definition),
            origin: if always {
                Origin::Builtin
            } else {
                Origin::Catalog
            },
            in_project: always || pinned.is_some(),
            update: pinned
                .as_deref()
                .is_some_and(|v| index::older(v, &entry.definition.version)),
            pinned,
            new: entry.since.as_str() > seen,
            reviewed: entry.reviewed,
            projects: entry.projects,
            requires: entry.requires.clone(),
            repository: entry.repository.clone(),
            definition: entry.definition.clone(),
        });
    }
    StepCatalog {
        source: CatalogSource {
            name: current.source.clone(),
            updated: current.version.clone(),
            origin,
            configured,
            checked_at: state.checked_at,
        },
        natures,
    }
}

/// Une nature du catalogue s'essaie depuis l'accueil quand son module est embarqué (V6 lot B).
fn is_trial(definition: &Definition) -> bool {
    run::available(definition)
}

/// Natures qui s'essaient depuis l'accueil : les intégrées, puis celles de l'index embarqué
/// dont le module est livré.
pub fn trial_natures() -> Vec<Definition> {
    let mut natures = builtin();
    natures.extend(
        index::embedded()
            .natures
            .into_iter()
            .map(|entry| entry.definition)
            .filter(is_trial),
    );
    natures
}

/// Définition de la nature `id`, parmi celles qui s'essaient.
pub fn find(id: &str) -> Option<Definition> {
    trial_natures().into_iter().find(|d| d.id == id)
}

/// Définition d'une nature du catalogue jouable dans un test du projet `root` (V6 lot B2) :
/// épinglée dans le projet (R3), moteur livré et module embarqué.
pub fn project_nature(root: &std::path::Path, id: &str) -> Result<Definition, String> {
    let definition = index::embedded()
        .natures
        .into_iter()
        .map(|entry| entry.definition)
        .find(|d| d.id == id)
        .ok_or_else(|| format!("La nature « {id} » n'est pas dans le catalogue des étapes."))?;
    if !index::ALWAYS.contains(&id) && !index::pins(root).contains_key(id) {
        return Err(format!(
            "La nature {} n'est pas dans le projet : ajoutez-la depuis le catalogue des étapes.",
            definition.name
        ));
    }
    if !index::runnable(&definition) {
        return Err(format!(
            "Les étapes {} arrivent avec une prochaine version d'Arnod.",
            definition.name
        ));
    }
    Ok(definition)
}

/// Nature reconnue de `input` (R2).
pub fn detect(input: &str) -> Option<Detection> {
    detect::detect(&trial_natures(), input)
}
