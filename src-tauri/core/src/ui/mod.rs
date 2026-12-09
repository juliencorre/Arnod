//! Étape IHM (V6 lot C, `docs/plan-v6.md`, 4.3-h, 4.3-i) : des actions jouées dans le navigateur
//! du poste (Edge, Chrome ou Chromium) par son protocole DevTools.
//!
//! - [`browser`] cherche et lance le navigateur, profil temporaire effacé ensuite (R7) ;
//! - [`cdp`] parle DevTools sur un WebSocket écrit à la main (`websocket::frame`) ;
//! - [`play`] joue les actions, garde une capture par action (R8), la console et le réseau ;
//! - [`record`] fait des gestes faits dans le navigateur des actions (lot D1, R9).

pub mod browser;
pub mod cdp;
pub mod play;
pub mod record;

#[cfg(test)]
pub(crate) mod tests;

use serde::{Deserialize, Serialize};

/// Délai d'une action sans délai écrit (R8).
pub const DEFAULT_TIMEOUT_MS: u64 = 5_000;

/// Délai d'une ouverture de page sans délai écrit.
pub const OPEN_TIMEOUT_MS: u64 = 15_000;

/// Nature d'une action IHM.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "UiActionKind"))]
#[serde(rename_all = "camelCase")]
pub enum ActionKind {
    /// Ouvre l'adresse `value`.
    #[default]
    Open,
    /// Saisit `value` dans la cible.
    Fill,
    /// Clique la cible.
    Click,
    /// Vérifie que la cible (la page si elle est vide) contient le texte `value`.
    Check,
    /// Lit la valeur ou le texte de la cible dans la variable `variable`.
    Read,
    /// Attend que la cible soit visible.
    Wait,
}

impl ActionKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::Open => "Ouvrir",
            Self::Fill => "Saisir",
            Self::Click => "Cliquer",
            Self::Check => "Vérifier",
            Self::Read => "Lire",
            Self::Wait => "Attendre",
        }
    }
}

/// Comment la cible désigne l'élément.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "UiBy"))]
#[serde(rename_all = "camelCase")]
pub enum By {
    /// Sélecteur CSS (`#card`).
    #[default]
    Css,
    /// Texte visible de l'élément (bouton « Payer »).
    Text,
    /// Libellé d'un champ (`<label>`, `aria-label`, texte indicatif).
    Label,
}

/// Action d'une étape IHM, écrite dans le schéma du test.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "UiAction"))]
#[serde(rename_all = "camelCase")]
pub struct Action {
    pub kind: ActionKind,
    #[serde(default, skip_serializing_if = "is_css")]
    #[cfg_attr(feature = "ts", ts(as = "Option<By>", optional))]
    pub by: By,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    #[cfg_attr(feature = "ts", ts(as = "Option<String>", optional))]
    pub target: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    #[cfg_attr(feature = "ts", ts(as = "Option<String>", optional))]
    pub value: String,
    /// Variable lue (action `read`).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    #[cfg_attr(feature = "ts", ts(as = "Option<String>", optional))]
    pub variable: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub timeout_ms: Option<u64>,
}

fn is_css(by: &By) -> bool {
    *by == By::Css
}

impl Action {
    /// Ce qui manque pour jouer l'action, en français.
    pub fn missing(&self) -> Option<&'static str> {
        match self.kind {
            ActionKind::Open if self.value.trim().is_empty() => Some("une adresse à ouvrir"),
            ActionKind::Fill | ActionKind::Click | ActionKind::Read | ActionKind::Wait
                if self.target.trim().is_empty() =>
            {
                Some("une cible")
            }
            ActionKind::Check if self.value.trim().is_empty() => Some("un texte à vérifier"),
            ActionKind::Read if self.variable.trim().is_empty() => Some("une variable"),
            _ => None,
        }
    }
}

/// Résultat d'une action jouée.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "UiActionResult"))]
#[serde(rename_all = "camelCase")]
pub struct ActionResult {
    pub ok: bool,
    pub duration_ms: u64,
    /// Pourquoi l'action a échoué.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub message: Option<String>,
    /// Valeur lue (action `read`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub value: Option<String>,
    /// Capture après l'action, relative au dossier des captures du projet sur le poste.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub capture: Option<String>,
}

/// Message de la console de la page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "UiConsoleLine"))]
#[serde(rename_all = "camelCase")]
pub struct ConsoleLine {
    /// `log`, `warning`, `error`…
    pub level: String,
    pub text: String,
}

/// Requête faite par la page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "UiRequest"))]
#[serde(rename_all = "camelCase")]
pub struct PageRequest {
    pub method: String,
    pub url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub status: Option<u16>,
}

/// Exécution d'une étape IHM (4.3-i) : gardée avec la ligne du run.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "UiRun"))]
#[serde(rename_all = "camelCase")]
pub struct Run {
    /// « Chrome 131 », « Edge 131 ».
    pub browser: String,
    pub headless: bool,
    pub actions: Vec<ActionResult>,
    pub console: Vec<ConsoleLine>,
    pub network: Vec<PageRequest>,
    /// Adresse et titre de la page à la fin.
    pub url: String,
    pub title: String,
}

/// Issue d'une étape IHM : l'exécution, l'échec du navigateur et les valeurs lues.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Outcome {
    pub passed: bool,
    pub error: Option<String>,
    pub run: Option<Run>,
    pub values: std::collections::BTreeMap<String, String>,
    pub duration_ms: u64,
}

/// Dossier des captures IHM d'un projet sur le poste (jamais dans le projet).
pub fn captures_root(
    data_dir: &std::path::Path,
    project: impl std::fmt::Display,
) -> std::path::PathBuf {
    data_dir
        .join("projects")
        .join(project.to_string())
        .join("ihm")
}

/// Nombre d'exécutions IHM dont les captures sont gardées par projet.
pub const MAX_KEPT: usize = 20;

/// Joue une étape IHM, captures rangées dans `<root>/<horodatage>-<étape>/` ; chaque capture
/// est rendue relative à `root`. Seules les [`MAX_KEPT`] dernières exécutions restent.
pub fn play_kept(
    root: &std::path::Path,
    step: &str,
    headless: bool,
    actions: &[Action],
) -> Outcome {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis());
    let safe: String = step
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let name = format!("{stamp:015}-{safe}");
    let mut outcome = play::run(actions, headless, &root.join(&name));
    if let Some(run) = &mut outcome.run {
        for action in &mut run.actions {
            action.capture = action.capture.take().map(|file| format!("{name}/{file}"));
        }
    }
    prune(root);
    outcome
}

fn prune(root: &std::path::Path) {
    let Ok(entries) = std::fs::read_dir(root) else {
        return;
    };
    let mut dirs: Vec<_> = entries
        .filter_map(Result::ok)
        .filter(|e| e.path().is_dir())
        .map(|e| e.path())
        .collect();
    dirs.sort();
    let excess = dirs.len().saturating_sub(MAX_KEPT);
    for dir in dirs.into_iter().take(excess) {
        let _ = std::fs::remove_dir_all(dir);
    }
}

/// Capture `file` (relative au dossier des captures) en adresse `data:` pour l'interface ; un
/// chemin qui sort du dossier est refusé.
pub fn capture_data_url(root: &std::path::Path, file: &str) -> Result<String, String> {
    use base64::Engine as _;
    let relative = std::path::Path::new(file);
    if file.is_empty()
        || relative.is_absolute()
        || relative
            .components()
            .any(|c| !matches!(c, std::path::Component::Normal(_)))
        || !file.ends_with(".png")
    {
        return Err("Capture introuvable.".to_owned());
    }
    let bytes = std::fs::read(root.join(relative))
        .map_err(|_| "Capture introuvable : elle a été effacée.".to_owned())?;
    Ok(format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}
