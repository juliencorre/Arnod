//! Préférences de l'agent sur le poste (4.10-e) : modèle et effort, dans `agent.json` du dossier
//! de données. La clé de l'API est au coffre (`super::KEY_NAME`), jamais dans ce fichier.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{CommandError, CommandErrorKind};

pub const FILE: &str = "agent.json";

/// Modèles proposés : identifiant de l'API, libellé.
pub const MODELS: [(&str, &str); 2] = [
    ("claude-opus-5-5", "Claude Opus 5.5"),
    ("claude-sonnet-5-5", "Claude Sonnet 5.5"),
];

/// Effort demandé au modèle (`output_config.effort`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AgentEffort"))]
#[serde(rename_all = "camelCase")]
pub enum Effort {
    Low,
    Medium,
    #[default]
    High,
    Max,
}

impl Effort {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Low => "low",
            Self::Medium => "medium",
            Self::High => "high",
            Self::Max => "max",
        }
    }
}

/// Préférences de l'agent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AgentPrefs {
    pub model: String,
    #[serde(default)]
    pub effort: Effort,
}

impl Default for AgentPrefs {
    fn default() -> Self {
        Self {
            model: MODELS[0].0.to_owned(),
            effort: Effort::High,
        }
    }
}

impl AgentPrefs {
    /// Libellé du modèle (« Claude Opus 5.5 »).
    pub fn model_label(&self) -> String {
        MODELS
            .iter()
            .find(|(id, _)| *id == self.model)
            .map_or_else(|| self.model.clone(), |(_, label)| (*label).to_owned())
    }

    /// Refuse un modèle qui n'est pas proposé.
    pub fn checked(self) -> Result<Self, CommandError> {
        if MODELS.iter().any(|(id, _)| *id == self.model) {
            Ok(self)
        } else {
            Err(CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!("Le modèle « {} » n'est pas proposé.", self.model),
            ))
        }
    }
}

fn file(data_dir: &Path) -> PathBuf {
    data_dir.join(FILE)
}

/// Lit les préférences ; absentes ou illisibles : valeurs par défaut.
pub fn load(data_dir: &Path) -> AgentPrefs {
    fs::read_to_string(file(data_dir))
        .ok()
        .and_then(|text| serde_json::from_str::<AgentPrefs>(&text).ok())
        .and_then(|p| p.checked().ok())
        .unwrap_or_default()
}

/// Écrit les préférences de façon atomique.
pub fn save(data_dir: &Path, prefs: &AgentPrefs) -> Result<(), CommandError> {
    fs::create_dir_all(data_dir).map_err(|error| {
        CommandError::io(
            "Création du dossier de données impossible",
            data_dir,
            &error,
        )
    })?;
    let path = file(data_dir);
    let tmp = path.with_extension("json.tmp");
    let text = serde_json::to_string_pretty(prefs).map_err(|error| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Écriture impossible : {error}"),
        )
    })?;
    fs::write(&tmp, text).map_err(|error| CommandError::io("Écriture impossible", &tmp, &error))?;
    fs::rename(&tmp, &path).map_err(|error| CommandError::io("Écriture impossible", &path, &error))
}
