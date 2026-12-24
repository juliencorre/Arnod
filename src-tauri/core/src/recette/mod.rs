//! Recette (`docs/plan-v7.md`) : produits et versions métier (lot A), puis exigences,
//! campagnes et anomalies. Tout ce que l'équipe partage vit dans le dossier `recette/` du projet,
//! réservé comme `contracts/` (Q1) : des YAML propres à Arnod, lus, validés et écrits par le cœur
//! (R1).

pub mod ano_files;
pub mod anomalies;
pub mod camp_files;
pub mod campaigns;
pub mod criteria;
pub mod dashboard;
pub mod decision;
pub mod drop_targets;
pub mod failures;
pub mod new_campaign;
pub mod products;
pub mod req_files;
pub mod req_import;
pub mod req_links;
pub mod req_view;
pub mod requirements;
pub mod review;
pub mod selection;
pub mod store;
pub mod tracker;
pub mod versions;

#[cfg(test)]
mod anomalies_tests;
#[cfg(test)]
mod campaigns_tests;
#[cfg(test)]
mod dashboard_tests;
#[cfg(test)]
mod decision_tests;
#[cfg(test)]
mod drop_tests;
#[cfg(test)]
mod new_campaign_tests;
#[cfg(test)]
mod req_links_tests;
#[cfg(test)]
mod req_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tracker_tests;

/// Dossier réservé à la recette, à la racine du projet (Q1).
pub const RECETTE_DIR: &str = "recette";

/// Étiquette de la version métier d'un test (`version:<identifiant>`, Q3).
pub const VERSION_TAG: &str = "version:";
/// Étiquette du lien d'un test à une exigence (`exig:<ID>[#Cn]`, Q2, lot B).
pub const REQUIREMENT_TAG: &str = "exig:";

/// Date du jour, `AAAA-MM-JJ` (UTC), pour « Marquer livrée ».
pub fn today() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    let days = i64::try_from(secs / 86_400).unwrap_or(0);
    let (y, m, d) = crate::startup::civil(days);
    format!("{y:04}-{m:02}-{d:02}")
}

/// Qui signe un changement de la recette (suivi des anomalies) : le compte du poste.
pub fn author() -> String {
    ["ARNOD_AUTEUR", "USERNAME", "USER"]
        .iter()
        .find_map(|k| std::env::var(k).ok().filter(|v| !v.trim().is_empty()))
        .map_or_else(|| "Moi".to_owned(), |v| v.trim().to_owned())
}
