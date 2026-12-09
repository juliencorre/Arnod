//! Exécution d'une nature du catalogue par son module WebAssembly (V6 lot B, `docs/plan-v6.md`,
//! R2, R5, R6) : modules embarqués, entrée du module, adresses permises, délai et résultat
//! générique (résumé, tableau, message).

use std::collections::BTreeMap;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{Value, json};

use super::definition::{Definition, Engine};
use crate::wasm;

/// Modules embarqués dans le cœur : nom de fichier et octets. Leur empreinte est celle de
/// l'index embarqué (vérifié par un test, R2) ; `scripts/steps-wasm.mjs` les reconstruit.
const MODULES: [(&str, &[u8]); 3] = [
    ("sql.wasm", include_bytes!("../../../steps/wasm/sql.wasm")),
    (
        "kafka.wasm",
        include_bytes!("../../../steps/wasm/kafka.wasm"),
    ),
    ("grpc.wasm", include_bytes!("../../../steps/wasm/grpc.wasm")),
];

/// Délai d'une étape quand le champ « Délai » est vide ou absent.
pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(30);
/// Délai le plus long accepté.
pub const MAX_TIMEOUT: Duration = Duration::from_secs(15 * 60);
/// Lignes gardées au plus dans le tableau du résultat.
pub const MAX_ROWS: usize = 1000;

/// Octets du module `name`, s'il est embarqué.
pub fn module(name: &str) -> Option<&'static [u8]> {
    MODULES
        .iter()
        .find(|(file, _)| *file == name)
        .map(|(_, bytes)| *bytes)
}

/// Le module de la nature est embarqué et conforme à son empreinte (R2).
pub fn available(definition: &Definition) -> bool {
    match &definition.engine {
        Engine::Wasm {
            module: name,
            sha256,
            ..
        } => module(name).is_some_and(|bytes| wasm::sha256_hex(bytes).eq_ignore_ascii_case(sha256)),
        Engine::Builtin { id, .. } => id == "batch" || id == "ssh",
    }
}

/// Tableau rendu par une étape (lignes d'une requête SQL…).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "StepTable"))]
#[serde(rename_all = "camelCase")]
pub struct Table {
    pub columns: Vec<String>,
    /// Cellules en texte ; `null` pour une valeur nulle.
    pub rows: Vec<Vec<Option<String>>>,
    /// Lignes renvoyées par le module (le tableau peut en montrer moins).
    pub total: u64,
    /// La limite de la nature a coupé le résultat.
    pub truncated: bool,
}

/// Résultat d'une étape d'une nature du catalogue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StepRunResult {
    pub ok: bool,
    /// « 3 lignes · 12 ms », « UPDATE 1 · 8 ms ».
    pub summary: String,
    /// Pourquoi l'étape a échoué, en français.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub message: Option<String>,
    /// Code d'erreur du service (SQLSTATE…).
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub table: Option<Table>,
    /// Sortie d'un traitement (Batch), coupée à 64 Ko.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub output: Option<String>,
    pub duration_ms: u64,
}

impl StepRunResult {
    pub fn failed(message: impl Into<String>, duration_ms: u64) -> Self {
        Self {
            ok: false,
            summary: "Échec".to_owned(),
            message: Some(message.into()),
            code: None,
            table: None,
            output: None,
            duration_ms,
        }
    }
}

/// « 1,2 s », « 340 ms ».
pub(crate) fn ms_label(ms: u64) -> String {
    if ms < 1000 {
        format!("{ms} ms")
    } else {
        format!("{},{} s", ms / 1000, (ms % 1000) / 100)
    }
}

/// « 15 min », « 30 s », « 500 ms ».
pub(crate) fn duration_label(duration: Duration) -> String {
    let ms = duration.as_millis();
    if ms.is_multiple_of(60_000) {
        format!("{} min", ms / 60_000)
    } else if ms.is_multiple_of(1000) {
        format!("{} s", ms / 1000)
    } else {
        format!("{ms} ms")
    }
}

/// Délai saisi : « 30 s », « 500 ms », « 2 min », « 45 » (secondes). Vide : 30 s.
pub fn parse_timeout(text: &str) -> Result<Duration, String> {
    let text = text.trim();
    if text.is_empty() {
        return Ok(DEFAULT_TIMEOUT);
    }
    let split = text
        .find(|c: char| !c.is_ascii_digit())
        .unwrap_or(text.len());
    let (number, unit) = text.split_at(split);
    let number: u64 = number
        .parse()
        .map_err(|_| format!("délai « {text} » illisible (« 30 s », « 2 min »)"))?;
    let duration = match unit.trim() {
        "" | "s" | "sec" | "secondes" | "seconde" => Duration::from_secs(number),
        "ms" => Duration::from_millis(number),
        "min" | "minute" | "minutes" => Duration::from_secs(number * 60),
        _ => return Err(format!("délai « {text} » illisible (« 30 s », « 2 min »)")),
    };
    if duration.is_zero() || duration > MAX_TIMEOUT {
        return Err(format!("délai « {text} » hors limites (de 1 ms à 15 min)"));
    }
    Ok(duration)
}

/// Adresses que le module peut joindre (R5) : `hôte:port` tirés des champs réseau de la
/// définition, plusieurs séparés par des virgules (serveurs Kafka). Un champ vide prend les
/// hôtes d'un sujet écrit en adresse (`kafka://hôte:port/topic`). Rien d'autre n'est ouvert.
pub fn allowed(
    definition: &Definition,
    subject: &str,
    values: &BTreeMap<String, String>,
) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for access in &definition.network {
        let written = if access.field == definition.subject.key {
            subject.trim()
        } else {
            values.get(&access.field).map_or("", |v| v.trim())
        };
        let written = if written.is_empty() {
            subject_hosts(subject)
        } else {
            written
        };
        for item in written.split([',', ';', ' ', '\n']) {
            let value = item.trim();
            let value = value.split_once("://").map_or(value, |(_, rest)| rest);
            let Some(host) = value.split('/').next().map(str::trim) else {
                continue;
            };
            if host.is_empty() {
                continue;
            }
            let has_port = host.rsplit_once(':').is_some_and(|(_, port)| {
                !port.is_empty() && port.chars().all(|c| c.is_ascii_digit())
            }) && !host.ends_with(']');
            let address = if has_port {
                wasm::normalize_address(host)
            } else {
                wasm::normalize_address(&format!("{host}:{}", access.port))
            };
            if !out.contains(&address) {
                out.push(address);
            }
        }
    }
    out
}

/// Hôtes d'un sujet écrit en adresse : `kafka://a:9092,b:9092/topic` → `a:9092,b:9092`.
fn subject_hosts(subject: &str) -> &str {
    subject
        .trim()
        .split_once("://")
        .and_then(|(_, rest)| rest.rsplit_once('/'))
        .map_or("", |(hosts, _)| hosts)
}

/// Une variable `{{…}}` dans un essai sans projet : rien ne peut la remplacer.
fn unresolved(subject: &str, values: &BTreeMap<String, String>) -> Option<String> {
    std::iter::once(subject)
        .chain(values.values().map(String::as_str))
        .find_map(|text| {
            let start = text.find("{{")?;
            let end = text[start..].find("}}")? + start + 2;
            Some(text[start..end].to_owned())
        })
}

/// Résultat lu dans la sortie du module (pur).
pub fn result_of(output: &Value, duration_ms: u64) -> StepRunResult {
    let text = |key: &str| output.get(key).and_then(Value::as_str).map(str::to_owned);
    if output.get("ok").and_then(Value::as_bool) != Some(true) {
        let mut failed = StepRunResult::failed(
            text("message").unwrap_or_else(|| "Le module n'a rien dit.".to_owned()),
            duration_ms,
        );
        failed.code = text("code");
        return failed;
    }
    let columns: Vec<String> = output
        .get("columns")
        .and_then(Value::as_array)
        .map(|c| {
            c.iter()
                .filter_map(|v| v.as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_default();
    let table = (!columns.is_empty()).then(|| {
        let rows: Vec<Vec<Option<String>>> = output
            .get("rows")
            .and_then(Value::as_array)
            .map(|rows| {
                rows.iter()
                    .take(MAX_ROWS)
                    .map(|row| {
                        row.as_array()
                            .map(|cells| cells.iter().map(cell).collect())
                            .unwrap_or_default()
                    })
                    .collect()
            })
            .unwrap_or_default();
        Table {
            total: output
                .get("rowCount")
                .and_then(Value::as_u64)
                .unwrap_or(rows.len() as u64),
            truncated: output
                .get("truncated")
                .and_then(Value::as_bool)
                .unwrap_or(false),
            columns,
            rows,
        }
    });
    StepRunResult {
        ok: true,
        summary: text("summary").unwrap_or_else(|| format!("{duration_ms} ms")),
        message: None,
        code: None,
        table,
        output: text("output"),
        duration_ms,
    }
}

fn cell(value: &Value) -> Option<String> {
    match value {
        Value::Null => None,
        Value::String(s) => Some(s.clone()),
        other => Some(other.to_string()),
    }
}

/// Joue la nature sur ses valeurs (bloquant : à lancer hors du fil du runtime). Les valeurs
/// sont celles du formulaire, déjà normalisées (`values::normalize`).
pub fn execute(
    definition: &Definition,
    subject: &str,
    values: &BTreeMap<String, String>,
) -> StepRunResult {
    if let Some(variable) = unresolved(subject, values) {
        return StepRunResult::failed(
            format!(
                "« {variable} » : une variable ne se remplace que dans un projet. Écrivez la valeur pour l'essai."
            ),
            0,
        );
    }
    let home = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map_or_else(std::env::temp_dir, std::path::PathBuf::from);
    execute_in(definition, subject, values, &home)
}

/// Joue la nature sur des valeurs déjà résolues (sans `{{…}}`) ; `base` est le dossier d'où
/// partent les chemins relatifs (racine du projet, dossier personnel pour un essai).
pub fn execute_in(
    definition: &Definition,
    subject: &str,
    values: &BTreeMap<String, String>,
    base: &std::path::Path,
) -> StepRunResult {
    if let Engine::Builtin { id, .. } = &definition.engine
        && id == "batch"
    {
        let here = values
            .get("where")
            .is_none_or(|w| w.trim().is_empty() || w == super::batch::HERE);
        if !here {
            return super::ssh::run_command(subject, values);
        }
        return super::batch::run_here(subject, values, base);
    }
    if let Engine::Builtin { id, .. } = &definition.engine
        && id == "ssh"
    {
        return super::ssh::sftp(subject, values, base);
    }
    let Engine::Wasm {
        module: name,
        sha256,
        ..
    } = &definition.engine
    else {
        return StepRunResult::failed(
            format!(
                "La nature « {} » ne s'exécute pas par un module.",
                definition.name
            ),
            0,
        );
    };
    let Some(bytes) = module(name) else {
        return StepRunResult::failed(
            format!(
                "Le moteur de « {} » n'est pas encore livré avec cette version d'Arnod.",
                definition.name
            ),
            0,
        );
    };
    if subject.trim().is_empty() {
        return StepRunResult::failed(format!("{} vide.", definition.subject.label), 0);
    }
    let timeout = match parse_timeout(values.get("timeout").map_or("", String::as_str)) {
        Ok(timeout) => timeout,
        Err(message) => return StepRunResult::failed(capitalize(&message), 0),
    };
    // L'heure du poste : le module n'a qu'une horloge relative (`now_ms`).
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX));
    let files = match super::files::collect(definition, values, base) {
        Ok(files) => files,
        Err(message) => return StepRunResult::failed(capitalize(&message), 0),
    };
    let input = json!({ "subject": subject, "values": values, "now": now, "files": files });
    let started = Instant::now();
    let output = wasm::run(
        bytes,
        sha256,
        &input,
        allowed(definition, subject, values),
        timeout,
    );
    let elapsed = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    match output {
        Ok(output) => result_of(&output, elapsed),
        Err(message) => StepRunResult::failed(capitalize(&message), elapsed),
    }
}

pub(crate) fn capitalize(text: &str) -> String {
    let mut chars = text.chars();
    let sentence = match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => String::new(),
    };
    if sentence.ends_with('.') {
        sentence
    } else {
        format!("{sentence}.")
    }
}
