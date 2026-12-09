//! Outil de suivi du fabricant (`docs/plan-v7.md`, lot E2 : AN3 ; R6 à R8 ; écrans 6.4-a,
//! 6.4-c, 6.4-f). Le projet se relie à GitHub, GitLab ou Jira (`recette/outil.yml`) ; le jeton
//! va au coffre du système, jamais dans le projet (R8). Sans coffre, il est gardé pour la
//! session seulement, et l'interface le dit.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{AppHandle, Manager, State, WebviewWindow};
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::recette::ano_files::{self, AnomalyView};
use crate::recette::anomalies::Anomaly;
use crate::recette::tracker::{self, StatusMapping, TrackerConfig, TrackerKind};
use crate::recette::{campaigns, store};
use crate::secrets::{SecretStore, SystemSecretStore};
use crate::state::AppState;
use crate::windows::{self, ProjectScope};
use crate::workbench::{ProjectCtx, Workbench};

/// Jetons gardés pour la session quand le coffre du système est indisponible.
#[derive(Default)]
pub struct TrackerTokens(Mutex<HashMap<String, String>>);

impl TrackerTokens {
    fn get(&self, key: &str) -> Option<String> {
        self.0.lock().ok()?.get(key).cloned()
    }

    fn set(&self, key: &str, token: &str) {
        if let Ok(mut all) = self.0.lock() {
            all.insert(key.to_owned(), token.to_owned());
        }
    }
}

/// Où est le jeton de l'outil relié.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum TokenPlace {
    /// Au coffre du système.
    Vault,
    /// En mémoire, pour la session : le coffre est indisponible.
    Session,
    /// Nulle part : il faut relier de nouveau.
    Missing,
}

/// Correspondance proposée pour un outil (6.4-f).
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TrackerDefault {
    pub kind: TrackerKind,
    pub label: String,
    pub mapping: Vec<StatusMapping>,
}

/// L'outil du projet, vu par l'interface (6.4-f).
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TrackerView {
    pub config: Option<TrackerConfig>,
    /// « acme/boutique-tests », « acme.atlassian.net · projet BOUT ».
    pub label: String,
    pub token: TokenPlace,
    pub defaults: Vec<TrackerDefault>,
}

fn defaults() -> Vec<TrackerDefault> {
    [TrackerKind::Gitlab, TrackerKind::Github, TrackerKind::Jira]
        .into_iter()
        .map(|kind| TrackerDefault {
            kind,
            label: kind.label().to_owned(),
            mapping: tracker::default_mapping(kind),
        })
        .collect()
}

fn token_of(tokens: &TrackerTokens, config: &TrackerConfig) -> (Option<String>, TokenPlace) {
    let key = tracker::token_key(config);
    if let Some(token) = tokens.get(&key) {
        return (Some(token), TokenPlace::Session);
    }
    match SystemSecretStore.get(&key) {
        Ok(Some(token)) => (Some(token), TokenPlace::Vault),
        _ => (None, TokenPlace::Missing),
    }
}

fn view(tokens: &TrackerTokens, config: Option<TrackerConfig>) -> TrackerView {
    let (label, token) = config.as_ref().map_or_else(
        || (String::new(), TokenPlace::Missing),
        |c| (c.label(), token_of(tokens, c).1),
    );
    TrackerView {
        config,
        label,
        token,
        defaults: defaults(),
    }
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

/// L'outil relié au projet et les correspondances proposées (6.4-f).
#[tauri::command]
pub fn recette_tracker(
    state: State<'_, AppState>,
    tokens: State<'_, TrackerTokens>,
    project: Uuid,
) -> Result<TrackerView, CommandError> {
    let ctx = state.project_ctx(project)?;
    Ok(view(&tokens, tracker::read(&ctx.root)?))
}

/// « Relier » (6.4-f) : vérifie l'accès avec le jeton, le range au coffre (R8), puis écrit
/// `recette/outil.yml`. Sans jeton saisi, celui déjà gardé pour cet hôte sert.
#[tauri::command]
pub async fn recette_tracker_save(
    app: AppHandle,
    window: WebviewWindow,
    project: Uuid,
    config: TrackerConfig,
    token: Option<String>,
) -> Result<TrackerView, CommandError> {
    let ctx = app.state::<AppState>().project_ctx(project)?;
    let tokens = app.state::<TrackerTokens>();
    let config = config.normalized()?;
    let typed = token.map(|t| t.trim().to_owned()).filter(|t| !t.is_empty());
    let token = match typed.clone() {
        Some(t) => t,
        None => token_of(&tokens, &config).0.ok_or_else(|| {
            CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!("Collez le jeton d'accès à {}.", config.kind.label()),
            )
        })?,
    };
    let network = app.state::<Arc<Workbench>>().network().clone();
    tracker::check(&network, &config, &token).await?;
    if let Some(t) = typed {
        let key = tracker::token_key(&config);
        if SystemSecretStore.set(&key, &t).is_err() {
            tokens.set(&key, &t);
        }
    }
    tracker::write(&ctx.root, &config)?;
    changed(&window, project);
    Ok(view(&tokens, Some(config)))
}

/// « Délier l'outil » : le projet n'écrit plus de ticket ; le jeton reste au coffre (il peut
/// servir à d'autres projets du même hôte).
#[tauri::command]
pub fn recette_tracker_unlink(
    window: WebviewWindow,
    state: State<'_, AppState>,
    tokens: State<'_, TrackerTokens>,
    project: Uuid,
) -> Result<TrackerView, CommandError> {
    let ctx = state.project_ctx(project)?;
    tracker::remove(&ctx.root)?;
    changed(&window, project);
    Ok(view(&tokens, None))
}

fn linked(app: &AppHandle, ctx: &ProjectCtx) -> Result<(TrackerConfig, String), CommandError> {
    let config = tracker::read(&ctx.root)?.ok_or_else(|| {
        CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Reliez d'abord l'outil de suivi du fabricant.",
        )
    })?;
    let token = token_of(&app.state::<TrackerTokens>(), &config)
        .0
        .ok_or_else(|| {
            CommandError::new(
                CommandErrorKind::NotFound,
                format!(
                    "Le jeton de {} n'est plus disponible : reliez de nouveau l'outil.",
                    config.kind.label()
                ),
            )
        })?;
    Ok((config, token))
}

fn now() -> String {
    campaigns::stamp(crate::workbench::now_ms())
}

/// Réécrit l'anomalie synchronisée et rend sa vue.
fn saved(
    window: &WebviewWindow,
    ctx: &ProjectCtx,
    project: Uuid,
    a: Anomaly,
) -> Result<AnomalyView, CommandError> {
    let products = store::read(&ctx.root)?;
    let id = a.id.clone();
    let a = ano_files::update(&ctx.root, &id, |current| {
        *current = a;
        Ok(())
    })?;
    changed(window, project);
    Ok(ano_files::with_names(&ctx.root, &products, a))
}

/// « Créer aussi dans … » (6.4-a) ou « Créer le ticket » (6.4-c).
#[tauri::command]
pub async fn recette_anomaly_ticket(
    app: AppHandle,
    window: WebviewWindow,
    project: Uuid,
    id: String,
) -> Result<AnomalyView, CommandError> {
    let ctx = app.state::<AppState>().project_ctx(project)?;
    let (config, token) = linked(&app, &ctx)?;
    let (_, mut a) = ano_files::find(&ctx.root, &id)?;
    if let Some(t) = &a.ticket {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!("{id} a déjà son ticket : {}.", t.key),
        ));
    }
    let products = store::read(&ctx.root).unwrap_or_default();
    let product = products.version(&a.version).map_or_else(
        || a.product.clone(),
        |(p, v)| format!("{} {}", p.name, v.number),
    );
    let network = app.state::<Arc<Workbench>>().network().clone();
    let mut ticket = tracker::create_issue(&network, &config, &token, &a, &product).await?;
    ticket.seen = a.history.len();
    ticket.synced_at = now();
    a.ticket = Some(ticket);
    saved(&window, &ctx, project, a)
}

/// « Synchroniser » (6.4-c), aussi après chaque changement d'une anomalie qui a son ticket.
/// Ce qui a été repris de l'outil est écrit même si l'envoi échoue ensuite.
#[tauri::command]
pub async fn recette_anomaly_sync(
    app: AppHandle,
    window: WebviewWindow,
    project: Uuid,
    id: String,
) -> Result<AnomalyView, CommandError> {
    let ctx = app.state::<AppState>().project_ctx(project)?;
    let (config, token) = linked(&app, &ctx)?;
    let (_, mut a) = ano_files::find(&ctx.root, &id)?;
    if a.ticket.is_none() {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!("{id} n'a pas de ticket chez le fabricant."),
        ));
    }
    let network = app.state::<Arc<Workbench>>().network().clone();
    let result = tracker::sync(&network, &config, &token, &mut a, &now()).await;
    let view = saved(&window, &ctx, project, a)?;
    result.map(|_| view)
}

/// « BOUT-1287 ↗ » (6.4-c) : ouvre le ticket de l'anomalie dans le navigateur du système. Seule
/// l'adresse écrite par l'outil pour ce ticket est ouverte, et seulement en `http(s)`.
#[tauri::command]
pub fn recette_anomaly_ticket_open(
    state: State<'_, AppState>,
    project: Uuid,
    id: String,
) -> Result<(), CommandError> {
    let ctx = state.project_ctx(project)?;
    let (_, a) = ano_files::find(&ctx.root, &id)?;
    let url = a.ticket.map(|t| t.url).unwrap_or_default();
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!("{id} n'a pas d'adresse de ticket à ouvrir."),
        ));
    }
    crate::startup::open_external(&url).map_err(|e| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Le navigateur ne s'ouvre pas ({e}) : {url}"),
        )
    })
}
