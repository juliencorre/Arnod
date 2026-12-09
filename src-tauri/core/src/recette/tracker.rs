//! Outil de suivi du fabricant (`docs/plan-v7.md`, lot E2 : AN3, R6, R8 ; écrans 6.4-a, 6.4-c,
//! 6.4-f). Un projet se relie à GitHub, GitLab ou Jira (`recette/outil.yml` : outil, hôte, dépôt
//! ou projet, correspondance des statuts) ; le jeton va au coffre, jamais dans le projet (R8).
//! Une anomalie crée son ticket ; ses statuts et commentaires partent vers l'outil, ceux de
//! l'outil reviennent dans le suivi. La clôture reste dans Arnod (R7) : un ticket fermé chez le
//! fabricant revient « Corrigée · à vérifier ». Tout passe par le réseau du poste ([`Network`]).

use std::path::{Path, PathBuf};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::RECETTE_DIR;
use super::anomalies::{Anomaly, AnomalyStatus, Event, EventKind, Ticket};
use crate::error::{CommandError, CommandErrorKind};
use crate::network::{Exchange, Network};
use crate::opencollection::yaml;

/// Format de `recette/outil.yml`.
pub const FORMAT: u32 = 1;
/// Réponse lue au plus.
const MAX_API: u64 = 4 * 1024 * 1024;
/// Signature des événements repris de l'outil quand l'auteur est inconnu.
const VENDOR: &str = "fabricant";

const fn format() -> u32 {
    FORMAT
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

fn network_error(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::Network, message)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum TrackerKind {
    Github,
    Gitlab,
    Jira,
}

impl TrackerKind {
    pub const fn label(self) -> &'static str {
        match self {
            Self::Github => "GitHub",
            Self::Gitlab => "GitLab",
            Self::Jira => "Jira",
        }
    }
}

/// Un statut d'Arnod et son pendant dans l'outil (6.4-f).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StatusMapping {
    pub arnod: AnomalyStatus,
    /// Statut Jira, ou libellé GitHub / GitLab.
    pub tracker: String,
}

/// L'outil relié au projet (`recette/outil.yml`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TrackerConfig {
    #[serde(default = "format")]
    #[cfg_attr(feature = "ts", ts(skip))]
    pub format: u32,
    pub kind: TrackerKind,
    /// `github.com`, `gitlab.acme.fr`, `acme.atlassian.net` (ou une adresse complète).
    pub host: String,
    /// `acme/boutique-tests` (GitHub, GitLab) ou la clé du projet Jira (`BOUT`).
    pub project: String,
    /// Jira : adresse du compte (authentification `courriel:jeton`).
    #[serde(default)]
    pub user: String,
    #[serde(default)]
    pub mapping: Vec<StatusMapping>,
}

/// Correspondance proposée (6.4-f).
pub fn default_mapping(kind: TrackerKind) -> Vec<StatusMapping> {
    let names: [&str; 6] = match kind {
        TrackerKind::Jira => [
            "À faire",
            "À faire",
            "En cours",
            "Résolu",
            "Fermé",
            "Ne sera pas corrigé",
        ],
        TrackerKind::Github | TrackerKind::Gitlab => [
            "à faire",
            "pris en compte",
            "en correction",
            "à vérifier",
            "fermé",
            "ne sera pas corrigé",
        ],
    };
    [
        AnomalyStatus::Created,
        AnomalyStatus::Acknowledged,
        AnomalyStatus::InProgress,
        AnomalyStatus::ToVerify,
        AnomalyStatus::Closed,
        AnomalyStatus::Rejected,
    ]
    .into_iter()
    .zip(names)
    .map(|(arnod, tracker)| StatusMapping {
        arnod,
        tracker: tracker.to_owned(),
    })
    .collect()
}

impl TrackerConfig {
    /// Nettoie et vérifie ce qui a été saisi ; complète la correspondance.
    pub fn normalized(mut self) -> Result<Self, CommandError> {
        self.format = FORMAT;
        self.host = self
            .host
            .trim()
            .trim_end_matches('/')
            .trim_start_matches("https://")
            .to_owned();
        self.project = self.project.trim().trim_matches('/').to_owned();
        self.user = self.user.trim().to_owned();
        if self.host.is_empty() {
            return Err(invalid("Donnez l'adresse de l'outil."));
        }
        if self.project.is_empty() {
            return Err(invalid(match self.kind {
                TrackerKind::Jira => "Donnez la clé du projet Jira.",
                _ => "Donnez le dépôt ou le projet (« équipe/projet »).",
            }));
        }
        if self.kind != TrackerKind::Jira && !self.project.contains('/') {
            return Err(invalid("Le dépôt s'écrit « équipe/projet »."));
        }
        if self.kind == TrackerKind::Jira {
            self.project = self.project.to_uppercase();
            if self.user.is_empty() {
                return Err(invalid(
                    "Jira : donnez l'adresse du compte qui porte le jeton.",
                ));
            }
        }
        let defaults = default_mapping(self.kind);
        let mut mapping = Vec::new();
        for d in defaults {
            let tracker = self
                .mapping
                .iter()
                .find(|m| m.arnod == d.arnod)
                .map(|m| m.tracker.trim().to_owned())
                .filter(|t| !t.is_empty())
                .unwrap_or(d.tracker);
            mapping.push(StatusMapping {
                arnod: d.arnod,
                tracker,
            });
        }
        self.mapping = mapping;
        Ok(self)
    }

    /// « acme/boutique-tests », « acme.atlassian.net · projet BOUT ».
    pub fn label(&self) -> String {
        match self.kind {
            TrackerKind::Jira => format!("{} · projet {}", self.host, self.project),
            _ => self.project.clone(),
        }
    }

    /// Statut de l'outil pour un statut d'Arnod.
    pub fn tracker_status(&self, status: AnomalyStatus) -> String {
        self.mapping
            .iter()
            .find(|m| m.arnod == status)
            .map_or_else(String::new, |m| m.tracker.clone())
    }

    /// Statut d'Arnod pour un statut de l'outil ; la clôture reste dans Arnod (R7) : « fermé »
    /// chez le fabricant revient « Corrigée · à vérifier ».
    pub fn arnod_status(&self, tracker: &str, current: AnomalyStatus) -> Option<AnomalyStatus> {
        let is = |m: &&StatusMapping| same(&m.tracker, tracker);
        if self.mapping.iter().filter(is).any(|m| m.arnod == current) {
            return Some(current);
        }
        let found = self.mapping.iter().find(is)?.arnod;
        Some(if found == AnomalyStatus::Closed {
            AnomalyStatus::ToVerify
        } else {
            found
        })
    }

    /// Libellés que la correspondance pose sur un ticket GitHub ou GitLab (pas « fermé » :
    /// l'état fermé du ticket le dit).
    fn labels(&self) -> Vec<String> {
        self.mapping
            .iter()
            .filter(|m| m.arnod != AnomalyStatus::Closed)
            .map(|m| m.tracker.clone())
            .collect()
    }

    fn closes(status: AnomalyStatus) -> bool {
        matches!(status, AnomalyStatus::Closed | AnomalyStatus::Rejected)
    }
}

/// Clé du jeton au coffre (R8) : un jeton par outil et par hôte, partagé entre projets.
pub fn token_key(config: &TrackerConfig) -> String {
    let kind = match config.kind {
        TrackerKind::Github => "github",
        TrackerKind::Gitlab => "gitlab",
        TrackerKind::Jira => "jira",
    };
    format!("arnod-outil:{kind}:{}", config.host.to_lowercase())
}

// --- Fichier ---------------------------------------------------------------------------------

pub fn path(root: &Path) -> PathBuf {
    root.join(RECETTE_DIR).join("outil.yml")
}

/// L'outil relié, s'il y en a un.
pub fn read(root: &Path) -> Result<Option<TrackerConfig>, CommandError> {
    let file = path(root);
    if !file.exists() {
        return Ok(None);
    }
    let value = yaml::read(&file)?;
    if value
        .get("format")
        .and_then(Value::as_u64)
        .is_some_and(|f| f > u64::from(FORMAT))
    {
        return Err(CommandError::new(
            CommandErrorKind::NewerVersion,
            "recette/outil.yml a été écrit par une version plus récente d'Arnod.",
        ));
    }
    serde_json::from_value(value).map(Some).map_err(|error| {
        CommandError::new(
            CommandErrorKind::CorruptState,
            format!("recette/outil.yml est illisible : {error}."),
        )
    })
}

pub fn write(root: &Path, config: &TrackerConfig) -> Result<(), CommandError> {
    let file = path(root);
    if let Some(parent) = file.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| CommandError::io("Écriture impossible", parent, &e))?;
    }
    let value = serde_json::to_value(config)
        .map_err(|error| invalid(format!("Contenu illisible : {error}.")))?;
    yaml::write(&file, &value)
}

pub fn remove(root: &Path) -> Result<(), CommandError> {
    let file = path(root);
    if file.exists() {
        std::fs::remove_file(&file)
            .map_err(|e| CommandError::io("Suppression impossible", &file, &e))?;
        crate::watch::settle(&file);
    }
    Ok(())
}

// --- Règles de la synchronisation (pures) ----------------------------------------------------

/// Un commentaire de l'outil.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RemoteComment {
    pub id: String,
    pub author: String,
    /// `AAAA-MM-JJTHH:MM` (UTC), sinon vide.
    pub at: String,
    pub body: String,
}

/// Ce que dit l'outil d'un ticket.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Remote {
    pub status: String,
    pub comments: Vec<RemoteComment>,
}

/// Texte du ticket : l'exécution d'origine, l'attendu et l'obtenu (6.4-a).
pub fn issue_body(a: &Anomaly, product: &str) -> String {
    let mut out = format!(
        "Anomalie {} constatée dans Arnod.\n\n- Test : {}\n- Exécuté le : {}\n- Environnement : {}\n- Produit : {product}\n",
        a.id, a.origin.name, a.origin.executed_at, a.environment
    );
    if let Some(endpoint) = &a.origin.endpoint {
        out.push_str(&format!("- Endpoint : {endpoint}\n"));
    }
    if let Some(requirement) = &a.origin.requirement {
        out.push_str(&format!("- Exigence : {requirement}\n"));
    }
    out.push_str("\nRésultat attendu :\n");
    for line in &a.expected {
        out.push_str(&format!("- {line}\n"));
    }
    out.push_str("\nRésultat obtenu :\n");
    for line in &a.obtained {
        out.push_str(&format!("- {line}\n"));
    }
    out
}

/// Commentaires à envoyer pour les événements d'Arnod pas encore échangés, avec leur rang
/// dans `events`. Ce qui vient de l'outil (signé « (fabricant) ») n'y retourne jamais.
pub fn outgoing(events: &[Event]) -> Vec<(usize, String)> {
    events
        .iter()
        .enumerate()
        .filter(|(_, e)| !e.by.ends_with(&format!("({VENDOR})")))
        .filter_map(|(i, e)| {
            let text = e.text.trim();
            let body = match e.kind {
                EventKind::Comment => format!("{text}\n\n— {} (Arnod)", e.by),
                EventKind::Status => {
                    let status = e.status.map_or("Statut", AnomalyStatus::label);
                    if text.is_empty() {
                        format!("Statut dans Arnod : {status}. — {}", e.by)
                    } else {
                        format!("Statut dans Arnod : {status}. {text}\n\n— {}", e.by)
                    }
                }
                EventKind::Occurrence => format!("Constatée à nouveau dans Arnod. — {}", e.by),
                EventKind::Replay => format!("{text} (rejeu dans Arnod). — {}", e.by),
                EventKind::Created => return None,
            };
            Some((i, body))
        })
        .collect()
}

/// Reprend ce que dit l'outil (6.4-c) : nouveaux commentaires, et statut s'il a changé chez le
/// fabricant depuis la dernière synchronisation. Rend `true` si l'anomalie a changé.
pub fn apply_remote(a: &mut Anomaly, config: &TrackerConfig, remote: &Remote, at: &str) -> bool {
    let Some(mut ticket) = a.ticket.take() else {
        return false;
    };
    let mut changed = false;
    for c in &remote.comments {
        if ticket.comments.contains(&c.id) {
            continue;
        }
        ticket.comments.push(c.id.clone());
        let body = c.body.trim();
        if body.is_empty() {
            continue;
        }
        a.history.push(Event {
            at: if c.at.is_empty() {
                at.to_owned()
            } else {
                c.at.clone()
            },
            by: vendor(&c.author),
            kind: EventKind::Comment,
            status: None,
            passed: None,
            text: body.to_owned(),
        });
        changed = true;
    }
    if !same(&remote.status, &ticket.status) {
        if let Some(next) = config.arnod_status(&remote.status, a.status)
            && next != a.status
            && a.status != AnomalyStatus::Closed
        {
            if next == AnomalyStatus::InProgress {
                a.replay = None;
                a.resolution = None;
            }
            a.status = next;
            a.history.push(Event {
                at: at.to_owned(),
                by: vendor(""),
                kind: EventKind::Status,
                status: Some(next),
                passed: None,
                text: format!("{} : « {} »", ticket.key, remote.status),
            });
        }
        ticket.status = remote.status.clone();
        changed = true;
    }
    a.ticket = Some(ticket);
    changed
}

/// Même nom de statut ou de libellé, sans casse (accents compris : « À faire »).
fn same(a: &str, b: &str) -> bool {
    a.trim().to_lowercase() == b.trim().to_lowercase()
}

fn vendor(author: &str) -> String {
    if author.trim().is_empty() {
        format!("({VENDOR})")
    } else {
        format!("{} ({VENDOR})", author.trim())
    }
}

/// `2026-11-06T14:02:11Z`, `2026-11-06T14:02:11.000+0100` → `2026-11-06T14:02`.
fn minute(stamp: &str) -> String {
    stamp.get(..16).unwrap_or("").to_owned()
}

// --- API des outils --------------------------------------------------------------------------

fn base(host: &str) -> String {
    if host.starts_with("http://") || host.starts_with("https://") {
        host.trim_end_matches('/').to_owned()
    } else {
        format!("https://{host}")
    }
}

fn api(config: &TrackerConfig) -> String {
    match config.kind {
        TrackerKind::Github if same(&config.host, "github.com") => {
            "https://api.github.com".to_owned()
        }
        TrackerKind::Github => format!("{}/api/v3", base(&config.host)),
        TrackerKind::Gitlab => format!("{}/api/v4", base(&config.host)),
        TrackerKind::Jira => format!("{}/rest/api/2", base(&config.host)),
    }
}

/// `acme/boutique-tests` → `acme%2Fboutique-tests` (GitLab).
fn encoded(project: &str) -> String {
    project.replace('%', "%25").replace('/', "%2F")
}

fn headers(config: &TrackerConfig, token: &str, body: bool) -> Vec<(String, String)> {
    let auth = match config.kind {
        TrackerKind::Jira => format!(
            "Basic {}",
            STANDARD.encode(format!("{}:{token}", config.user))
        ),
        _ => format!("Bearer {token}"),
    };
    let mut h = vec![
        ("authorization".to_owned(), auth),
        ("accept".to_owned(), "application/json".to_owned()),
        ("user-agent".to_owned(), crate::http::USER_AGENT.to_owned()),
    ];
    if body {
        h.push(("content-type".to_owned(), "application/json".to_owned()));
    }
    h
}

fn json_of(config: &TrackerConfig, exchange: &Exchange, what: &str) -> Result<Value, CommandError> {
    let tool = config.kind.label();
    match exchange.status {
        204 => Ok(Value::Null),
        200..=299 => serde_json::from_slice(&exchange.body)
            .map_err(|_| network_error(format!("Réponse illisible de {tool} ({what})."))),
        401 => Err(network_error(format!(
            "{tool} refuse le jeton (expiré ou révoqué) : reliez de nouveau l'outil."
        ))),
        403 => Err(network_error(format!(
            "{tool} refuse {what} : le jeton n'a pas les droits nécessaires."
        ))),
        404 => Err(network_error(format!(
            "{tool} ne trouve pas {what} : vérifiez le dépôt ou le projet."
        ))),
        status => Err(network_error(format!(
            "{tool} a répondu {status} ({what})."
        ))),
    }
}

async fn call(
    network: &Network,
    config: &TrackerConfig,
    token: &str,
    method: &str,
    path: &str,
    body: Option<Value>,
    what: &str,
) -> Result<Value, CommandError> {
    let url = format!("{}{path}", api(config));
    let exchange = network
        .raw(
            method,
            &url,
            &headers(config, token, body.is_some()),
            body.map(|b| b.to_string().into_bytes()),
            MAX_API,
        )
        .await?;
    json_of(config, &exchange, what)
}

fn text(value: &Value, pointer: &str) -> String {
    match value.pointer(pointer) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

/// Vérifie l'accès au dépôt ou au projet (« Relier », 6.4-f) ; rend son nom.
pub async fn check(
    network: &Network,
    config: &TrackerConfig,
    token: &str,
) -> Result<String, CommandError> {
    let (path, pointer) = match config.kind {
        TrackerKind::Github => (format!("/repos/{}", config.project), "/full_name"),
        TrackerKind::Gitlab => (
            format!("/projects/{}", encoded(&config.project)),
            "/path_with_namespace",
        ),
        TrackerKind::Jira => (format!("/project/{}", config.project), "/name"),
    };
    let value = call(network, config, token, "GET", &path, None, "le projet").await?;
    let name = text(&value, pointer);
    Ok(if name.is_empty() {
        config.project.clone()
    } else {
        name
    })
}

fn number(ticket: &Ticket) -> &str {
    ticket.key.trim_start_matches('#')
}

/// Crée le ticket de l'anomalie (6.4-a, « Créer aussi dans … »).
pub async fn create_issue(
    network: &Network,
    config: &TrackerConfig,
    token: &str,
    a: &Anomaly,
    product: &str,
) -> Result<Ticket, CommandError> {
    let title = format!("{} {}", a.id, a.title);
    let body = issue_body(a, product);
    let label = config.tracker_status(a.status);
    let (key, url) = match config.kind {
        TrackerKind::Github => {
            let v = call(
                network,
                config,
                token,
                "POST",
                &format!("/repos/{}/issues", config.project),
                Some(json!({ "title": title, "body": body, "labels": [label] })),
                "la création du ticket",
            )
            .await?;
            (format!("#{}", text(&v, "/number")), text(&v, "/html_url"))
        }
        TrackerKind::Gitlab => {
            let v = call(
                network,
                config,
                token,
                "POST",
                &format!("/projects/{}/issues", encoded(&config.project)),
                Some(json!({ "title": title, "description": body, "labels": label })),
                "la création du ticket",
            )
            .await?;
            (format!("#{}", text(&v, "/iid")), text(&v, "/web_url"))
        }
        TrackerKind::Jira => {
            let v = call(
                network,
                config,
                token,
                "POST",
                "/issue",
                Some(json!({ "fields": {
                    "project": { "key": config.project },
                    "summary": title,
                    "description": body,
                    "issuetype": { "name": "Bug" },
                } })),
                "la création du ticket",
            )
            .await?;
            let key = text(&v, "/key");
            let url = format!("{}/browse/{key}", base(&config.host));
            (key, url)
        }
    };
    if key.is_empty() || key == "#" {
        return Err(network_error(format!(
            "{} n'a pas rendu le numéro du ticket.",
            config.kind.label()
        )));
    }
    let mut ticket = Ticket {
        key,
        url,
        ..Ticket::default()
    };
    // Statut de départ tel que l'outil le voit : la synchronisation suivante le fera suivre.
    ticket.status = fetch(network, config, token, &ticket).await?.status;
    Ok(ticket)
}

/// Statut et commentaires d'un ticket.
pub async fn fetch(
    network: &Network,
    config: &TrackerConfig,
    token: &str,
    ticket: &Ticket,
) -> Result<Remote, CommandError> {
    let comment = |v: &Value, author: &str, at: &str, body: &str| RemoteComment {
        id: text(v, "/id"),
        author: text(v, author),
        at: minute(&text(v, at)),
        body: text(v, body),
    };
    match config.kind {
        TrackerKind::Github | TrackerKind::Gitlab => {
            let github = config.kind == TrackerKind::Github;
            let issue_path = if github {
                format!("/repos/{}/issues/{}", config.project, number(ticket))
            } else {
                format!(
                    "/projects/{}/issues/{}",
                    encoded(&config.project),
                    number(ticket)
                )
            };
            let issue = call(
                network,
                config,
                token,
                "GET",
                &issue_path,
                None,
                "le ticket",
            )
            .await?;
            let state = text(&issue, "/state");
            let labels: Vec<String> = issue
                .get("labels")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .map(|l| {
                    l.as_str()
                        .map_or_else(|| text(l, "/name"), ToOwned::to_owned)
                })
                .collect();
            let status = label_status(config, &labels, state == "closed");
            let list_path = if github {
                format!("{issue_path}/comments?per_page=100")
            } else {
                format!("{issue_path}/notes?sort=asc&per_page=100")
            };
            let list = call(
                network,
                config,
                token,
                "GET",
                &list_path,
                None,
                "les commentaires",
            )
            .await?;
            let comments = list
                .as_array()
                .into_iter()
                .flatten()
                .filter(|c| !c.get("system").and_then(Value::as_bool).unwrap_or(false))
                .map(|c| {
                    if github {
                        comment(c, "/user/login", "/created_at", "/body")
                    } else {
                        comment(c, "/author/username", "/created_at", "/body")
                    }
                })
                .collect();
            Ok(Remote { status, comments })
        }
        TrackerKind::Jira => {
            let issue = call(
                network,
                config,
                token,
                "GET",
                &format!("/issue/{}?fields=status,comment", ticket.key),
                None,
                "le ticket",
            )
            .await?;
            let comments = issue
                .pointer("/fields/comment/comments")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .map(|c| comment(c, "/author/displayName", "/created", "/body"))
                .collect();
            Ok(Remote {
                status: text(&issue, "/fields/status/name"),
                comments,
            })
        }
    }
}

/// Statut d'un ticket GitHub ou GitLab d'après ses libellés et son état.
fn label_status(config: &TrackerConfig, labels: &[String], closed: bool) -> String {
    let known = config.labels();
    let rejected = config.tracker_status(AnomalyStatus::Rejected);
    if closed {
        if labels.iter().any(|l| same(l, &rejected)) {
            return rejected;
        }
        return config.tracker_status(AnomalyStatus::Closed);
    }
    labels
        .iter()
        .rev()
        .find(|l| known.iter().any(|k| same(k, l)))
        .cloned()
        .unwrap_or_else(|| config.tracker_status(AnomalyStatus::Created))
}

/// Ajoute un commentaire au ticket ; rend son identifiant.
pub async fn comment(
    network: &Network,
    config: &TrackerConfig,
    token: &str,
    ticket: &Ticket,
    body: &str,
) -> Result<String, CommandError> {
    let path = match config.kind {
        TrackerKind::Github => format!(
            "/repos/{}/issues/{}/comments",
            config.project,
            number(ticket)
        ),
        TrackerKind::Gitlab => format!(
            "/projects/{}/issues/{}/notes",
            encoded(&config.project),
            number(ticket)
        ),
        TrackerKind::Jira => format!("/issue/{}/comment", ticket.key),
    };
    let v = call(
        network,
        config,
        token,
        "POST",
        &path,
        Some(json!({ "body": body })),
        "le commentaire",
    )
    .await?;
    Ok(text(&v, "/id"))
}

/// Pose le statut d'Arnod sur le ticket (libellé et état, ou transition Jira).
pub async fn set_status(
    network: &Network,
    config: &TrackerConfig,
    token: &str,
    ticket: &Ticket,
    status: AnomalyStatus,
) -> Result<String, CommandError> {
    let wanted = config.tracker_status(status);
    let closes = TrackerConfig::closes(status);
    let label = (status != AnomalyStatus::Closed).then(|| wanted.clone());
    match config.kind {
        TrackerKind::Github => {
            let path = format!("/repos/{}/issues/{}", config.project, number(ticket));
            let issue = call(network, config, token, "GET", &path, None, "le ticket").await?;
            let known = config.labels();
            let mut labels: Vec<String> = issue
                .get("labels")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .map(|l| text(l, "/name"))
                .filter(|l| !known.iter().any(|k| same(k, l)))
                .collect();
            labels.extend(label);
            call(
                network,
                config,
                token,
                "PATCH",
                &path,
                Some(json!({
                    "state": if closes { "closed" } else { "open" },
                    "labels": labels,
                })),
                "le changement de statut",
            )
            .await?;
        }
        TrackerKind::Gitlab => {
            let remove: Vec<String> = config
                .labels()
                .into_iter()
                .filter(|l| Some(l) != label.as_ref())
                .collect();
            call(
                network,
                config,
                token,
                "PUT",
                &format!(
                    "/projects/{}/issues/{}",
                    encoded(&config.project),
                    number(ticket)
                ),
                Some(json!({
                    "state_event": if closes { "close" } else { "reopen" },
                    "add_labels": label.unwrap_or_default(),
                    "remove_labels": remove.join(","),
                })),
                "le changement de statut",
            )
            .await?;
        }
        TrackerKind::Jira => {
            let path = format!("/issue/{}/transitions", ticket.key);
            let list = call(
                network,
                config,
                token,
                "GET",
                &path,
                None,
                "les transitions",
            )
            .await?;
            let id = list
                .get("transitions")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .find(|t| {
                    same(&text(t, "/to/name"), &wanted)
                        || same(&text(t, "/name"), &wanted)
                })
                .map(|t| text(t, "/id"))
                .ok_or_else(|| {
                    invalid(format!(
                        "Jira ne propose pas de passer {} à « {wanted} » : ajustez la correspondance des statuts.",
                        ticket.key
                    ))
                })?;
            call(
                network,
                config,
                token,
                "POST",
                &path,
                Some(json!({ "transition": { "id": id } })),
                "le changement de statut",
            )
            .await?;
        }
    }
    Ok(wanted)
}

/// Synchronise une anomalie et son ticket (6.4-c) : reprend d'abord ce qui a changé chez le
/// fabricant, puis envoie les commentaires et le statut d'Arnod. Rend `true` si l'anomalie a
/// changé (à réécrire).
pub async fn sync(
    network: &Network,
    config: &TrackerConfig,
    token: &str,
    a: &mut Anomaly,
    at: &str,
) -> Result<bool, CommandError> {
    let Some(ticket) = a.ticket.clone() else {
        return Ok(false);
    };
    let start = ticket.seen.min(a.history.len());
    let pending: Vec<(usize, String)> = outgoing(&a.history[start..])
        .into_iter()
        .map(|(i, body)| (start + i, body))
        .collect();
    let remote = fetch(network, config, token, &ticket).await?;
    let changed = apply_remote(a, config, &remote, at);
    let Some(mut ticket) = a.ticket.take() else {
        return Ok(changed);
    };
    let status = a.status;
    let result = async {
        for (index, body) in &pending {
            let id = comment(network, config, token, &ticket, body).await?;
            if !id.is_empty() {
                ticket.comments.push(id);
            }
            ticket.seen = index + 1;
        }
        // Un ticket fermé chez le fabricant reste fermé tant qu'Arnod attend le rejeu (R7).
        if config.arnod_status(&ticket.status, status) != Some(status) {
            ticket.status = set_status(network, config, token, &ticket, status).await?;
        }
        Ok::<(), CommandError>(())
    }
    .await;
    if result.is_ok() {
        ticket.seen = a.history.len();
        ticket.synced_at = at.to_owned();
    }
    a.ticket = Some(ticket);
    result.map(|()| true)
}
