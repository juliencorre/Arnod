//! Index signé du catalogue des natures d'étape (V6 lot A, `docs/plan-v6.md`, R1 à R4) :
//! lecture, signature Ed25519, cache du poste, nouveautés et épinglage par projet.
//!
//! Un index embarqué sert tant qu'aucun index plus récent et vérifié n'est en cache. Le cache
//! vit dans `<données>/steps/` (`index.json`, `index.sig`, `catalogue.json`), jamais dans un
//! projet ; l'épinglage d'un projet vit dans `extensions.arnod.steps` de sa racine.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde::{Deserialize, Serialize};

use super::definition::{self, Definition, Engine};
use crate::error::{CommandError, CommandErrorKind};
use crate::flow::store::set_entry;
use crate::opencollection::collection;

/// Version du format de l'index lue par cette version d'Arnod.
pub const INDEX_FORMAT: u32 = 1;

/// Index embarqué dans le cœur.
const EMBEDDED: &str = include_str!("../../../steps/index.json");

/// Clé publique Ed25519 (base64, 32 octets) qui signe l'index, fournie à la construction (Q1).
pub const PUBLIC_KEY: Option<&str> = option_env!("ARNOD_STEPS_PUBKEY");

/// Adresse de la source (`<adresse>/index.json` et `<adresse>/index.sig`), fournie à la
/// construction (Q1).
pub const SOURCE_URL: Option<&str> = option_env!("ARNOD_STEPS_URL");

/// Version de l'index tenue pour vue sur un poste neuf : les natures arrivées depuis sont
/// des nouveautés (4.4-a).
pub const FIRST_SEEN: &str = "2026.11.01";

/// Natures toujours présentes dans un projet, sans épinglage (R3).
pub const ALWAYS: [&str; 3] = ["rest", "soap", "script"];

/// Moteurs intégrés déjà livrés : leurs natures s'exécutent.
const READY_ENGINES: [&str; 6] = ["http", "soap", "script", "batch", "ui", "ssh"];

/// Clé de l'épinglage dans `extensions.arnod`.
pub const PINS: &str = "steps";

/// Dossier du cache dans le dossier de données.
const DIR: &str = "steps";

/// Taille maximale d'un index téléchargé.
pub const MAX_INDEX_BYTES: u64 = 2 * 1024 * 1024;

/// Nature de l'index : sa définition et ce que le catalogue en dit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexEntry {
    #[serde(flatten)]
    pub definition: Definition,
    /// Version de l'index où la nature est apparue (`AAAA.MM.JJ`).
    pub since: String,
    /// Relue par l'équipe Arnod.
    #[serde(default)]
    pub reviewed: bool,
    /// Nombre de projets qui l'utilisent, selon la source.
    #[serde(default)]
    pub projects: u32,
    /// Ce qu'elle demande : réseau, moteur, fichiers (4.4-d).
    #[serde(default)]
    pub requires: Vec<String>,
    /// Dépôt de ses sources.
    #[serde(default)]
    pub repository: Option<String>,
}

/// Index du catalogue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Index {
    pub format: u32,
    pub source: String,
    /// Version de l'index, `AAAA.MM.JJ`.
    pub version: String,
    pub natures: Vec<IndexEntry>,
}

/// Provenance de l'index en service.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "StepIndexOrigin"))]
#[serde(rename_all = "camelCase")]
pub enum IndexOrigin {
    /// Embarqué dans cette version d'Arnod.
    Embedded,
    /// Téléchargé, signature vérifiée.
    Downloaded,
}

/// Version `AAAA.MM.JJ` d'un index.
pub fn is_index_version(text: &str) -> bool {
    let parts: Vec<&str> = text.split('.').collect();
    parts.len() == 3
        && [4, 2, 2]
            .iter()
            .zip(&parts)
            .all(|(len, part)| part.len() == *len && part.chars().all(|c| c.is_ascii_digit()))
}

/// Lit un index : format, version, natures valides et uniques. Une nature invalide n'est pas
/// proposée (R1 de `docs/plan-accueil-non-classes.md`) ; un index illisible est refusé.
pub fn parse(text: &str) -> Result<Index, String> {
    let mut index: Index =
        serde_json::from_str(text).map_err(|e| format!("index illisible : {e}"))?;
    if index.format != INDEX_FORMAT {
        return Err(format!(
            "index au format {} (format {INDEX_FORMAT} attendu)",
            index.format
        ));
    }
    if !is_index_version(&index.version) {
        return Err(format!("version d'index « {} » invalide", index.version));
    }
    let mut seen = std::collections::BTreeSet::new();
    index.natures.retain(|entry| {
        definition::validate(&entry.definition).is_ok()
            && is_index_version(&entry.since)
            && entry.definition.id != "rest"
            && seen.insert(entry.definition.id.clone())
    });
    Ok(index)
}

/// Index embarqué.
pub fn embedded() -> Index {
    parse(EMBEDDED).unwrap_or_else(|_| Index {
        format: INDEX_FORMAT,
        source: "arnod-steps".to_owned(),
        version: FIRST_SEEN.to_owned(),
        natures: Vec::new(),
    })
}

/// Vérifie la signature Ed25519 (base64) de `bytes` avec la clé publique `key` (base64) (R1).
pub fn verify(bytes: &[u8], signature: &str, key: &str) -> Result<(), String> {
    let key = STANDARD
        .decode(key.trim())
        .map_err(|_| "la clé publique du catalogue est illisible".to_owned())?;
    let signature = STANDARD
        .decode(signature.trim())
        .map_err(|_| "la signature de l'index est illisible".to_owned())?;
    ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, key)
        .verify(bytes, &signature)
        .map_err(|_| "la signature de l'index ne correspond pas à la clé d'Arnod".to_owned())
}

fn cache_dir(data_dir: &Path) -> PathBuf {
    data_dir.join(DIR)
}

/// Index en cache, s'il est signé par `key` et lisible.
fn cached(data_dir: &Path, key: &str) -> Option<Index> {
    let dir = cache_dir(data_dir);
    let bytes = fs::read(dir.join("index.json")).ok()?;
    let signature = fs::read_to_string(dir.join("index.sig")).ok()?;
    verify(&bytes, &signature, key).ok()?;
    parse(std::str::from_utf8(&bytes).ok()?).ok()
}

/// Index en service : le cache s'il est vérifié et plus récent que l'index embarqué.
pub fn current(data_dir: &Path, key: Option<&str>) -> (Index, IndexOrigin) {
    let base = embedded();
    if let Some(key) = key
        && let Some(index) = cached(data_dir, key)
        && index.version > base.version
    {
        return (index, IndexOrigin::Downloaded);
    }
    (base, IndexOrigin::Embedded)
}

/// État du catalogue sur le poste : dernière version vue, dernière vérification.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalState {
    #[serde(default)]
    pub seen: Option<String>,
    #[serde(default)]
    pub checked_at: Option<u64>,
}

fn state_path(data_dir: &Path) -> PathBuf {
    cache_dir(data_dir).join("catalogue.json")
}

/// État du poste ; illisible ou absent : neuf.
pub fn local_state(data_dir: &Path) -> LocalState {
    fs::read_to_string(state_path(data_dir))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), CommandError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| CommandError::io("Écriture impossible", parent, &e))?;
    }
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes).map_err(|e| CommandError::io("Écriture impossible", &tmp, &e))?;
    fs::rename(&tmp, path).map_err(|e| CommandError::io("Écriture impossible", path, &e))
}

fn save_state(data_dir: &Path, state: &LocalState) -> Result<(), CommandError> {
    let text = serde_json::to_vec_pretty(state).map_err(|e| {
        CommandError::new(CommandErrorKind::Io, format!("État du catalogue : {e}."))
    })?;
    write_atomic(&state_path(data_dir), &text)
}

/// Les nouveautés de l'index `version` sont vues (4.4-a).
pub fn mark_seen(data_dir: &Path, version: &str) -> Result<(), CommandError> {
    let mut state = local_state(data_dir);
    state.seen = Some(version.to_owned());
    save_state(data_dir, &state)
}

/// Issue de « Vérifier maintenant » (CA3).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "StepCheckOutcome"))]
#[serde(rename_all = "camelCase")]
pub enum CheckOutcome {
    /// Un index plus récent, vérifié, est en service.
    Updated,
    /// L'index en service est le plus récent.
    Current,
    /// Aucune source ni clé dans cette version d'Arnod (Q1).
    NotConfigured,
}

/// Résultat de « Vérifier maintenant ».
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "StepCheck"))]
#[serde(rename_all = "camelCase")]
pub struct Check {
    pub outcome: CheckOutcome,
    /// Phrase prête à afficher.
    pub message: String,
}

/// Reçoit un index téléchargé et sa signature (R1) : vérifié avec `key`, plus récent que
/// l'index en service, il est mis en cache ; sinon rien n'est écrit et l'erreur dit pourquoi.
/// `now` : heure de la vérification, gardée pour l'affichage.
pub fn receive(
    data_dir: &Path,
    key: &str,
    bytes: &[u8],
    signature: &str,
    now: u64,
) -> Result<Check, CommandError> {
    let refused = |why: String| {
        CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!("L'index du catalogue est refusé : {why}. L'index en service reste."),
        )
    };
    verify(bytes, signature, key).map_err(refused)?;
    let text = std::str::from_utf8(bytes).map_err(|_| refused("texte illisible".to_owned()))?;
    let index = parse(text).map_err(refused)?;
    let (current, _) = current(data_dir, Some(key));
    let mut state = local_state(data_dir);
    state.checked_at = Some(now);
    if index.version < current.version {
        return Err(refused(format!(
            "il est plus ancien ({}) que celui en service ({})",
            index.version, current.version
        )));
    }
    let check = if index.version == current.version {
        Check {
            outcome: CheckOutcome::Current,
            message: format!("Le catalogue est à jour ({}).", current.version),
        }
    } else {
        let dir = cache_dir(data_dir);
        write_atomic(&dir.join("index.sig"), signature.trim().as_bytes())?;
        write_atomic(&dir.join("index.json"), bytes)?;
        Check {
            outcome: CheckOutcome::Updated,
            message: format!("Catalogue mis à jour : {}.", index.version),
        }
    };
    save_state(data_dir, &state)?;
    Ok(check)
}

/// Résultat sans source configurée (Q1).
pub fn not_configured() -> Check {
    Check {
        outcome: CheckOutcome::NotConfigured,
        message: "La source du catalogue n'est pas configurée dans cette version d'Arnod : \
                  les définitions intégrées servent."
            .to_owned(),
    }
}

/// Épinglage du projet : nature → version (R3, R4).
pub fn pins(root: &Path) -> BTreeMap<String, String> {
    collection::read_arnod(root)
        .and_then(|arnod| arnod.get(PINS).cloned())
        .and_then(|value| serde_json::from_value(value).ok())
        .unwrap_or_default()
}

/// Épingle la nature `id` à `version` dans le projet, ou la retire (`None`). Une nature
/// toujours présente ou absente de l'index est refusée.
pub fn pin(
    root: &Path,
    index: &Index,
    id: &str,
    version: Option<&str>,
) -> Result<(), CommandError> {
    if ALWAYS.contains(&id) {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!("La nature « {id} » est toujours dans le projet."),
        ));
    }
    let Some(entry) = index.natures.iter().find(|e| e.definition.id == id) else {
        return Err(CommandError::new(
            CommandErrorKind::NotFound,
            format!("La nature « {id} » n'est pas dans le catalogue."),
        ));
    };
    let value = match version {
        Some(version) if definition::is_version(version) => Some(serde_json::json!(version)),
        Some(version) => {
            return Err(CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!(
                    "Version « {version} » invalide pour {}.",
                    entry.definition.name
                ),
            ));
        }
        None => None,
    };
    collection::update_arnod(root, |arnod| set_entry(arnod, PINS, id, value))
}

/// Compare deux versions `x.y.z` ; une version illisible vaut moins.
pub fn older(a: &str, b: &str) -> bool {
    let parse = |v: &str| -> Option<(u64, u64, u64)> {
        let mut it = v.split('.').map(|p| p.parse::<u64>().ok());
        Some((it.next()??, it.next()??, it.next()??))
    };
    match (parse(a), parse(b)) {
        (Some(a), Some(b)) => a < b,
        (None, Some(_)) => true,
        _ => false,
    }
}

/// Le moteur de la nature est livré : elle s'exécute dans un test.
pub fn runnable(definition: &Definition) -> bool {
    match &definition.engine {
        Engine::Builtin { id, .. } => READY_ENGINES.contains(&id.as_str()),
        Engine::Wasm { .. } => super::run::available(definition),
    }
}
