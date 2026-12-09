//! Mocks (`docs/plan-v5.md`, lot D, cas MK1 à MK3, R10) : un petit serveur local qui répond
//! comme un service, d'après son contrat (OpenAPI ou WSDL).
//!
//! Un mock est déclaré dans `extensions.arnod.mocks.<nom>` de la racine du projet :
//!
//! ```yaml
//! extensions:
//!   arnod:
//!     mocks:
//!       Paiements:
//!         contract: contracts/api-paiements.yaml
//!         port: 4010
//!         environment: Local      # démarré par un run sur Local
//!         variable: paiementsUrl  # variable de Local qui pointe sur le mock
//!         endpoints:
//!           POST /payments:
//!             delay: 50
//!             rules:
//!               - when: { target: body.amount, operator: greaterThan, value: 5000 }
//!                 status: 402
//!                 body: '{"erreur": "plafond"}'
//!                 note: Paiement refusé · plafond
//! ```
//!
//! Le registre [`Mocks`] tient les mocks en cours (un port chacun, sur `127.0.0.1`), leur
//! journal et les appels annoncés par l'établi (le test à l'origine d'un appel). Tout s'arrête
//! à la sortie d'Arnod.

pub mod respond;
mod server;
pub mod store;

#[cfg(test)]
mod tests;

use std::collections::{BTreeMap, HashMap, VecDeque};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock, RwLockReadGuard};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::watch;
use uuid::Uuid;

use crate::contract::file as contract_file;
use crate::contract::parse::{Contract, SpecKind};
use crate::environment;
use crate::error::{CommandError, CommandErrorKind};
use crate::flow::Check;
use crate::request::model::{Operator, ResponseHeader, Scalar};
use respond::{Incoming, Outcome, Simulation, simulate, status_line};

/// Appels gardés dans le journal d'un mock.
pub const MAX_CALLS: usize = 500;
/// Premier port proposé pour un mock.
pub const FIRST_PORT: u16 = 4010;
/// Durée pendant laquelle un appel annoncé par l'établi attend le mock (ms).
const ANNOUNCE_MS: i64 = 30_000;

/// Règle de réponse d'un endpoint : si la condition tient sur l'appel reçu, cette réponse.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct MockRule {
    /// Condition lue dans l'appel : `body.…`, `headers.…` ou un XPath.
    pub when: Check,
    pub status: u16,
    #[serde(default)]
    pub body: String,
    /// Libellé de la réponse (« Paiement refusé · plafond »).
    #[serde(default)]
    pub note: String,
}

/// Réglages d'un endpoint simulé.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EndpointSpec {
    /// Délai avant la réponse, en millisecondes.
    #[serde(default)]
    pub delay: u64,
    /// Règles évaluées dans l'ordre, sinon l'exemple du contrat.
    #[serde(default)]
    pub rules: Vec<MockRule>,
}

/// Mock déclaré dans le projet.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct MockSpec {
    /// Chemin du contrat dans le projet (`contracts/…`).
    pub contract: String,
    pub port: u16,
    /// Environnement qui démarre le mock au lancement d'un run.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub environment: Option<String>,
    /// Variable de cet environnement qui pointe sur le mock.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub variable: Option<String>,
    /// Réglages par clé d'opération ; un endpoint absent répond par l'exemple.
    #[serde(default)]
    pub endpoints: BTreeMap<String, EndpointSpec>,
}

/// Endpoint d'un mock, pour l'interface.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "MockEndpoint"))]
#[serde(rename_all = "camelCase")]
pub struct EndpointView {
    pub key: String,
    pub method: String,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub summary: Option<String>,
    /// Statut de l'exemple du contrat.
    pub status: u16,
    /// Le contrat donne un exemple de réponse.
    pub example: bool,
    pub delay: u64,
    pub rules: Vec<MockRule>,
    /// Appels reçus depuis le démarrage.
    pub calls: u32,
}

/// Variable d'un environnement qui pointe sur le mock.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct MockUse {
    pub environment: String,
    pub variable: String,
}

/// Mock du projet, pour l'interface (3.5-b).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct MockView {
    pub name: String,
    pub spec: MockSpec,
    pub contract_title: String,
    pub contract_version: String,
    /// Contrat illisible ou absent : le mock ne démarre pas.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub error: Option<String>,
    /// `http://localhost:4010`, chemin de base du contrat compris.
    pub url: String,
    pub running: bool,
    /// Démarré à (ms depuis l'époque).
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub since: Option<i64>,
    pub endpoints: Vec<EndpointView>,
    pub calls: u32,
    /// Environnements dont une variable pointe sur le mock.
    pub used_by: Vec<MockUse>,
}

/// Mock en cours, pour la barre d'état (3.5-d).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RunningMock {
    pub project: Uuid,
    pub name: String,
    pub port: u16,
    pub url: String,
    pub since: i64,
    pub calls: u32,
}

/// Appel reçu par un mock (journal, 3.5-c).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct MockCall {
    pub id: u64,
    /// Reçu à (ms depuis l'époque).
    pub at: i64,
    pub method: String,
    pub path: String,
    /// Endpoint rapproché ; absent : aucun (404).
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub endpoint: Option<String>,
    /// Règle appliquée, à partir de 1.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub rule: Option<u32>,
    /// L'endpoint a des règles (« aucune règle » si aucune ne s'est appliquée).
    pub has_rules: bool,
    pub status: u16,
    /// `201 Created`.
    pub status_text: String,
    pub duration: u64,
    /// En-têtes reçus, `Authorization` et cookies masqués.
    pub request_headers: Vec<ResponseHeader>,
    pub request_body: String,
    pub response_headers: Vec<ResponseHeader>,
    pub response_body: String,
    /// Étape ou requête d'Arnod à l'origine de l'appel.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub origin: Option<String>,
}

/// Proposition de la fenêtre « Nouveau mock » (3.5-a).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct MockProposal {
    pub name: String,
    pub contract: String,
    pub contract_title: String,
    pub contract_version: String,
    pub port: u16,
    pub endpoints: Vec<EndpointView>,
    /// Environnement proposé (« Local », sinon le premier) ; absent : le projet n'en a pas.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub environment: Option<String>,
    /// Variable que lisent les requêtes du contrat (`baseUrl` à défaut).
    pub variable: String,
    /// Adresse du mock sur ce port.
    pub url: String,
}

/// Création d'un mock (3.5-a).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct MockCreate {
    pub name: String,
    pub contract: String,
    pub port: u16,
    /// Faire pointer cet environnement sur le mock (et le démarrer avec ses runs).
    #[serde(default)]
    pub environment: Option<String>,
    #[serde(default)]
    pub variable: Option<String>,
}

/// Prévenu de chaque changement des mocks (événements de l'application).
pub trait MockListener: Send + Sync {
    /// Les mocks en cours ont changé (démarrage, arrêt, journal effacé) ; un appel reçu passe
    /// par [`MockListener::called`].
    fn running_changed(&self, running: &[RunningMock]);
    /// Un mock a reçu un appel.
    fn called(&self, project: Uuid, name: &str, call: &MockCall);
}

/// Mock en cours.
pub(crate) struct Running {
    project: Uuid,
    name: String,
    port: u16,
    url: String,
    since: i64,
    simulation: RwLock<Simulation>,
    journal: Mutex<VecDeque<MockCall>>,
    counts: Mutex<BTreeMap<String, u32>>,
    stop: Mutex<Option<watch::Sender<bool>>>,
}

impl Running {
    pub(crate) fn simulation(&self) -> RwLockReadGuard<'_, Simulation> {
        self.simulation
            .read()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn active(&self) -> bool {
        self.stop.lock().is_ok_and(|s| s.is_some())
    }

    fn total(&self) -> u32 {
        self.counts
            .lock()
            .map(|c| c.values().sum())
            .unwrap_or_default()
    }
}

/// Appel annoncé par l'établi avant son envoi.
struct Announced {
    port: u16,
    method: String,
    path: String,
    label: String,
    at: i64,
}

/// Registre des mocks : en cours, journaux, appels annoncés.
#[derive(Default)]
pub struct Mocks {
    entries: Mutex<HashMap<(Uuid, String), Arc<Running>>>,
    announced: Mutex<Vec<Announced>>,
    listener: Mutex<Option<Arc<dyn MockListener>>>,
    next_id: AtomicU64,
}

fn now() -> i64 {
    crate::request::dynamic::now_ms()
}

fn busy() -> CommandError {
    CommandError::new(
        CommandErrorKind::Io,
        "L'état des mocks est indisponible : redémarrez l'application.",
    )
}

/// `http://localhost:<port><chemin de base>`.
pub fn url_of(port: u16, prefix: &str) -> String {
    format!("http://localhost:{port}{prefix}")
}

/// Vrai si le port est libre sur `127.0.0.1`.
pub fn port_free(port: u16) -> bool {
    std::net::TcpListener::bind(("127.0.0.1", port)).is_ok()
}

/// Premier port libre à partir de [`FIRST_PORT`], hors de `taken`.
pub fn free_port(taken: &[u16]) -> u16 {
    (FIRST_PORT..u16::MAX)
        .find(|port| !taken.contains(port) && port_free(*port))
        .unwrap_or(0)
}

/// Valeur d'en-tête montrée au journal : les secrets masqués (`Bearer ••••`).
fn shown_header(name: &str, value: &str) -> String {
    let lower = name.to_ascii_lowercase();
    if lower == "authorization" || lower == "proxy-authorization" {
        return match value.split_once(' ') {
            Some((scheme, _)) => format!("{scheme} ••••"),
            None => "••••".to_owned(),
        };
    }
    if lower == "cookie" || lower.contains("api-key") || lower.contains("token") {
        return "••••".to_owned();
    }
    value.to_owned()
}

fn headers_view(headers: &[(String, String)], mask: bool) -> Vec<ResponseHeader> {
    headers
        .iter()
        .map(|(name, value)| ResponseHeader {
            name: name.clone(),
            value: if mask {
                shown_header(name, value)
            } else {
                value.clone()
            },
        })
        .collect()
}

/// Contrat d'un mock, lu.
fn contract_of(root: &Path, spec: &MockSpec) -> Result<Contract, CommandError> {
    contract_file::read(root, &spec.contract)
}

fn endpoint_views(simulation: &Simulation, counts: &BTreeMap<String, u32>) -> Vec<EndpointView> {
    simulation
        .endpoints
        .iter()
        .map(|e| EndpointView {
            key: e.key.clone(),
            method: e.method.clone(),
            path: format!("{}{}", simulation.prefix, e.path),
            summary: e.summary.clone(),
            status: e.example.status,
            example: e.has_example,
            delay: e.settings.delay,
            rules: e.settings.rules.clone(),
            calls: counts.get(&e.key).copied().unwrap_or(0),
        })
        .collect()
}

/// Environnements dont une variable pointe sur `url`.
fn used_by(root: &Path, url: &str) -> Vec<MockUse> {
    environment::list(root)
        .into_iter()
        .flat_map(|env| {
            env.variables
                .iter()
                .filter(|v| {
                    let value = v.value.trim_end_matches('/');
                    value == url || value.starts_with(&format!("{url}/"))
                })
                .map(|v| MockUse {
                    environment: env.name.clone(),
                    variable: v.name.clone(),
                })
                .collect::<Vec<_>>()
        })
        .collect()
}

/// Nom proposé pour le mock d'un contrat : son titre sans « API ».
fn proposed_name(title: &str, taken: &[String]) -> String {
    let trimmed = title.trim();
    let base = trimmed
        .strip_prefix("API ")
        .or_else(|| trimmed.strip_prefix("Api "))
        .unwrap_or(trimmed)
        .trim();
    let base = if base.is_empty() { "Mock" } else { base };
    let mut name = base.to_owned();
    let mut n = 2;
    while taken.iter().any(|t| t.eq_ignore_ascii_case(&name)) {
        name = format!("{base} {n}");
        n += 1;
    }
    name
}

/// Variable en tête de l'adresse des requêtes liées au contrat (`{{paiementsUrl}}/…`).
fn contract_variable(root: &Path, contract: &str) -> Option<String> {
    contract_file::linked_paths(root, contract)
        .into_iter()
        .find_map(|path| {
            let request = crate::request::file::read(&root.join(&path)).ok()?;
            let rest = request.url.trim().strip_prefix("{{")?;
            let (name, _) = rest.split_once("}}")?;
            let name = name.trim();
            (!name.is_empty() && !name.starts_with('$')).then(|| name.to_owned())
        })
}

/// Proposition de « Nouveau mock » pour le contrat `contract` (3.5-a).
pub fn proposal(
    root: &Path,
    contract: &str,
    taken_ports: &[u16],
) -> Result<MockProposal, CommandError> {
    let read = contract_file::read(root, contract)?;
    let existing = store::list(root);
    let names: Vec<String> = existing.iter().map(|(n, _)| n.clone()).collect();
    let mut taken: Vec<u16> = existing.iter().map(|(_, s)| s.port).collect();
    taken.extend_from_slice(taken_ports);
    let port = free_port(&taken);
    let spec = MockSpec {
        contract: contract.to_owned(),
        port,
        ..MockSpec::default()
    };
    let simulation = simulate(&read, &spec);
    let environments = environment::list(root);
    let environment = environments
        .iter()
        .find(|e| e.name.eq_ignore_ascii_case("Local"))
        .or_else(|| environments.first())
        .map(|e| e.name.clone());
    Ok(MockProposal {
        name: proposed_name(&read.title, &names),
        contract: contract.to_owned(),
        contract_title: read.title.clone(),
        contract_version: if read.kind == SpecKind::Wsdl {
            String::new()
        } else {
            read.version.clone()
        },
        port,
        url: url_of(port, &simulation.prefix),
        endpoints: endpoint_views(&simulation, &BTreeMap::new()),
        environment,
        variable: contract_variable(root, contract).unwrap_or_else(|| "baseUrl".to_owned()),
    })
}

/// Fait pointer la variable `variable` de l'environnement `name` sur `url` (variable partagée ;
/// une variable locale n'est pas touchée).
fn point_environment(
    root: &Path,
    name: &str,
    variable: &str,
    url: &str,
) -> Result<(), CommandError> {
    let Some(mut env) = environment::list(root)
        .into_iter()
        .find(|e| e.name.eq_ignore_ascii_case(name))
    else {
        return Err(CommandError::new(
            CommandErrorKind::NotFound,
            format!("L'environnement « {name} » n'existe plus."),
        ));
    };
    if env.locals.iter().any(|l| l == variable) {
        return Ok(());
    }
    match env.variables.iter_mut().find(|v| v.name == variable) {
        Some(existing) => url.clone_into(&mut existing.value),
        None => env.variables.push(environment::Variable {
            name: variable.to_owned(),
            value: url.to_owned(),
        }),
    }
    let previous = env.name.clone();
    environment::save(root, &env, Some(&previous))
}

/// Crée un mock (3.5-a) ; fait pointer l'environnement choisi sur lui.
pub fn create(root: &Path, create: &MockCreate) -> Result<String, CommandError> {
    let name = create.name.trim();
    if name.is_empty() || name.contains('/') {
        return Err(CommandError::new(
            CommandErrorKind::InvalidName,
            "Donnez un nom au mock.",
        ));
    }
    if store::list(root)
        .iter()
        .any(|(n, _)| n.eq_ignore_ascii_case(name))
    {
        return Err(CommandError::new(
            CommandErrorKind::NameTaken,
            format!("Un mock « {name} » existe déjà dans ce projet."),
        ));
    }
    if create.port == 0 {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Choisissez un port entre 1 et 65535.",
        ));
    }
    let contract = contract_file::read(root, &create.contract)?;
    let environment = create
        .environment
        .as_deref()
        .map(str::trim)
        .filter(|e| !e.is_empty());
    let variable = create
        .variable
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());
    let spec = MockSpec {
        contract: create.contract.clone(),
        port: create.port,
        environment: environment
            .and(variable)
            .and(environment)
            .map(str::to_owned),
        variable: environment.and(variable).map(str::to_owned),
        endpoints: BTreeMap::new(),
    };
    store::save(root, name, Some(&spec))?;
    if let (Some(env), Some(variable)) = (&spec.environment, &spec.variable) {
        let prefix = simulate(&contract, &spec).prefix;
        point_environment(root, env, variable, &url_of(spec.port, &prefix))?;
    }
    Ok(name.to_owned())
}

/// Règle tirée d'un appel du journal (« Créer une règle depuis cet appel ») : condition sur le
/// premier champ simple du corps JSON reçu, sinon sur le `Content-Type`, et réponse renvoyée.
pub fn rule_from_call(call: &MockCall) -> MockRule {
    let from_body = serde_json::from_str::<Value>(&call.request_body)
        .ok()
        .and_then(|body| {
            body.as_object()?.iter().find_map(|(key, value)| {
                let scalar = match value {
                    Value::String(text) => Scalar::Text(text.clone()),
                    Value::Bool(flag) => Scalar::Bool(*flag),
                    Value::Number(n) => n
                        .as_i64()
                        .map(Scalar::Int)
                        .or_else(|| n.as_f64().map(Scalar::Float))?,
                    _ => return None,
                };
                Some(Check {
                    target: format!("body.{key}"),
                    operator: Operator::Equals,
                    value: Some(scalar),
                })
            })
        });
    let when = from_body.unwrap_or_else(|| Check {
        target: "headers.Content-Type".to_owned(),
        operator: Operator::Exists,
        value: None,
    });
    MockRule {
        when,
        status: call.status,
        body: call.response_body.clone(),
        note: String::new(),
    }
}

fn quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', "'\\''"))
}

/// Commande cURL qui rejoue un appel du journal (« Copier en cURL ») ; les secrets restent
/// masqués comme dans le journal.
pub fn curl_of(call: &MockCall, port: u16) -> String {
    let mut out = format!(
        "curl -X {} {}",
        call.method,
        quote(&format!("http://localhost:{port}{}", call.path))
    );
    for header in &call.request_headers {
        let lower = header.name.to_ascii_lowercase();
        if ["host", "content-length", "connection", "accept-encoding"].contains(&lower.as_str()) {
            continue;
        }
        out.push_str(&format!(
            " \\\n  -H {}",
            quote(&format!("{}: {}", header.name, header.value))
        ));
    }
    if !call.request_body.is_empty() {
        out.push_str(&format!(" \\\n  --data-raw {}", quote(&call.request_body)));
    }
    out
}

/// Chemin proposé pour ajouter au contrat l'endpoint d'un appel non simulé : chemin de base
/// retiré, identifiants généralisés (`/payments/{paymentId}/receipt`).
pub fn endpoint_path(prefix: &str, path: &str) -> String {
    let raw = path.split(['?', '#']).next().unwrap_or("/");
    let raw = if prefix.is_empty() {
        raw
    } else {
        raw.strip_prefix(prefix).unwrap_or(raw)
    };
    let raw = if raw.is_empty() { "/" } else { raw };
    crate::trial::generalize::template(raw).map_or_else(|| raw.to_owned(), |t| t.path)
}

/// Ajoute l'opération `method path` au contrat OpenAPI `contract` (« Ajouter cet endpoint au
/// contrat… ») : réponse à décrire, paramètres du chemin déclarés. Un WSDL est refusé.
pub fn add_endpoint(
    root: &Path,
    contract: &str,
    method: &str,
    path: &str,
    summary: &str,
) -> Result<(), CommandError> {
    let read = contract_file::read(root, contract)?;
    if read.kind == SpecKind::Wsdl {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Un contrat WSDL se complète dans son fichier : Arnod n'ajoute d'opération qu'à un contrat OpenAPI.",
        ));
    }
    let path = path.trim();
    if !path.starts_with('/') {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Le chemin commence par « / ».",
        ));
    }
    let method = method.trim().to_lowercase();
    let absolute = root.join(contract);
    let text = std::fs::read_to_string(&absolute)
        .map_err(|e| CommandError::io("Lecture du contrat impossible", &absolute, &e))?;
    let mut doc = crate::opencollection::yaml::parse(&text)
        .map_err(|reason| CommandError::new(CommandErrorKind::InvalidRequest, reason))?;
    let parameters: Vec<Value> = path
        .split('/')
        .filter_map(|s| s.strip_prefix('{')?.strip_suffix('}'))
        .map(|name| {
            serde_json::json!({
                "name": name, "in": "path", "required": true,
                "schema": { "type": "string" }
            })
        })
        .collect();
    let mut operation = serde_json::json!({
        "summary": if summary.trim().is_empty() { "Ajouté depuis le mock" } else { summary.trim() },
        "responses": { "200": { "description": "Réponse à décrire" } }
    });
    if !parameters.is_empty()
        && let Some(object) = operation.as_object_mut()
    {
        let parameters = if read.kind == SpecKind::Swagger2 {
            parameters
                .into_iter()
                .map(|mut p| {
                    if let Some(o) = p.as_object_mut() {
                        o.remove("schema");
                        o.insert("type".to_owned(), Value::from("string"));
                    }
                    p
                })
                .collect()
        } else {
            parameters
        };
        object.insert("parameters".to_owned(), Value::Array(parameters));
    }
    let Some(root_object) = doc.as_object_mut() else {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Le contrat n'est pas un objet OpenAPI.",
        ));
    };
    let paths = root_object
        .entry("paths")
        .or_insert_with(|| Value::Object(serde_json::Map::new()));
    let Some(paths) = paths.as_object_mut() else {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "« paths » du contrat n'est pas un objet.",
        ));
    };
    let item = paths
        .entry(path.to_owned())
        .or_insert_with(|| Value::Object(serde_json::Map::new()));
    let Some(item) = item.as_object_mut() else {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!("Le chemin « {path} » du contrat n'est pas un objet."),
        ));
    };
    if item.contains_key(&method) {
        return Err(CommandError::new(
            CommandErrorKind::NameTaken,
            format!("Le contrat décrit déjà {} {path}.", method.to_uppercase()),
        ));
    }
    item.insert(method, operation);
    let written = if contract.ends_with(".json") {
        serde_json::to_string_pretty(&doc).map_err(|e| {
            CommandError::new(CommandErrorKind::Io, format!("Écriture impossible : {e}."))
        })? + "\n"
    } else {
        crate::opencollection::yaml::render(&doc)?
    };
    contract_file::save(root, contract, &written)
}

impl Mocks {
    pub fn new() -> Arc<Self> {
        Arc::new(Self::default())
    }

    /// Branche le destinataire des événements.
    pub fn set_listener(&self, listener: Arc<dyn MockListener>) {
        if let Ok(mut slot) = self.listener.lock() {
            *slot = Some(listener);
        }
    }

    fn listener(&self) -> Option<Arc<dyn MockListener>> {
        self.listener.lock().ok().and_then(|l| l.clone())
    }

    fn entry(&self, project: Uuid, name: &str) -> Option<Arc<Running>> {
        self.entries
            .lock()
            .ok()?
            .get(&(project, name.to_owned()))
            .cloned()
    }

    fn notify(&self) {
        if let Some(listener) = self.listener() {
            listener.running_changed(&self.running());
        }
    }

    /// Mocks en cours, toutes les fenêtres et tous les projets (3.5-d).
    pub fn running(&self) -> Vec<RunningMock> {
        let Ok(entries) = self.entries.lock() else {
            return Vec::new();
        };
        let mut list: Vec<RunningMock> = entries
            .values()
            .filter(|r| r.active())
            .map(|r| RunningMock {
                project: r.project,
                name: r.name.clone(),
                port: r.port,
                url: r.url.clone(),
                since: r.since,
                calls: r.total(),
            })
            .collect();
        list.sort_by_key(|r| r.port);
        list
    }

    /// Mocks du projet, déclarés, avec leur état.
    pub fn views(&self, project: Uuid, root: &Path) -> Vec<MockView> {
        store::list(root)
            .into_iter()
            .map(|(name, spec)| self.view_of(project, root, &name, spec))
            .collect()
    }

    /// Un mock du projet.
    pub fn view(&self, project: Uuid, root: &Path, name: &str) -> Result<MockView, CommandError> {
        let spec = store::get(root, name)?;
        Ok(self.view_of(project, root, name, spec))
    }

    fn view_of(&self, project: Uuid, root: &Path, name: &str, spec: MockSpec) -> MockView {
        let running = self.entry(project, name).filter(|r| r.active());
        let counts = running
            .as_ref()
            .and_then(|r| r.counts.lock().ok().map(|c| c.clone()))
            .unwrap_or_default();
        let (contract_title, contract_version, error, simulation) = match contract_of(root, &spec) {
            Ok(contract) => (
                contract.title.clone(),
                if contract.kind == SpecKind::Wsdl {
                    String::new()
                } else {
                    contract.version.clone()
                },
                None,
                simulate(&contract, &spec),
            ),
            Err(error) => (
                spec.contract.clone(),
                String::new(),
                Some(error.message),
                Simulation::default(),
            ),
        };
        let url = url_of(spec.port, &simulation.prefix);
        MockView {
            name: name.to_owned(),
            contract_title,
            contract_version,
            error,
            used_by: used_by(root, &url),
            url,
            running: running.is_some(),
            since: running.as_ref().map(|r| r.since),
            calls: counts.values().sum(),
            endpoints: endpoint_views(&simulation, &counts),
            spec,
        }
    }

    /// Démarre un mock (R10) : son port sur `127.0.0.1`, refusé s'il est pris.
    pub fn start(
        self: &Arc<Self>,
        project: Uuid,
        root: &Path,
        name: &str,
    ) -> Result<(), CommandError> {
        if self.entry(project, name).is_some_and(|r| r.active()) {
            return Ok(());
        }
        let spec = store::get(root, name)?;
        let contract = contract_of(root, &spec)?;
        let simulation = simulate(&contract, &spec);
        let listener = std::net::TcpListener::bind(("127.0.0.1", spec.port)).map_err(|_| {
            CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!(
                    "Le port {} est déjà pris sur ce poste : choisissez-en un autre dans les réglages du mock.",
                    spec.port
                ),
            )
        })?;
        listener.set_nonblocking(true).map_err(|e| {
            CommandError::new(CommandErrorKind::Io, format!("Port inutilisable : {e}."))
        })?;
        let Some(runtime) = crate::workbench::core_runtime() else {
            return Err(busy());
        };
        let (sender, receiver) = watch::channel(false);
        let running = Arc::new(Running {
            project,
            name: name.to_owned(),
            port: spec.port,
            url: url_of(spec.port, &simulation.prefix),
            since: now(),
            simulation: RwLock::new(simulation),
            journal: Mutex::new(VecDeque::new()),
            counts: Mutex::new(BTreeMap::new()),
            stop: Mutex::new(Some(sender)),
        });
        self.entries
            .lock()
            .map_err(|_| busy())?
            .insert((project, name.to_owned()), running.clone());
        runtime.spawn(server::serve(listener, running, self.clone(), receiver));
        self.notify();
        Ok(())
    }

    /// Arrête un mock ; son journal reste lisible. Faux s'il ne tournait pas.
    pub fn stop(&self, project: Uuid, name: &str) -> bool {
        let stopped = self
            .entry(project, name)
            .is_some_and(|running| Self::halt(&running));
        if stopped {
            self.notify();
        }
        stopped
    }

    fn halt(running: &Running) -> bool {
        let sender = running.stop.lock().ok().and_then(|mut s| s.take());
        match sender {
            Some(sender) => {
                let _ = sender.send(true);
                true
            }
            None => false,
        }
    }

    /// Arrête tous les mocks (« Tout arrêter », sortie d'Arnod).
    pub fn stop_all(&self) {
        let list: Vec<Arc<Running>> = self
            .entries
            .lock()
            .map(|e| e.values().cloned().collect())
            .unwrap_or_default();
        let mut any = false;
        for running in list {
            any |= Self::halt(&running);
        }
        if any {
            self.notify();
        }
    }

    /// Oublie un mock (supprimé ou renommé) : arrêté, journal effacé.
    pub fn forget(&self, project: Uuid, name: &str) {
        self.stop(project, name);
        if let Ok(mut entries) = self.entries.lock() {
            entries.remove(&(project, name.to_owned()));
        }
    }

    /// Relit les réglages et le contrat d'un mock en cours (règles, délais) ; le port changé
    /// le redémarre.
    pub fn reload(
        self: &Arc<Self>,
        project: Uuid,
        root: &Path,
        name: &str,
    ) -> Result<(), CommandError> {
        let Some(running) = self.entry(project, name).filter(|r| r.active()) else {
            return Ok(());
        };
        let spec = store::get(root, name)?;
        if spec.port != running.port {
            self.stop(project, name);
            return self.start(project, root, name);
        }
        let contract = contract_of(root, &spec)?;
        if let Ok(mut simulation) = running.simulation.write() {
            *simulation = simulate(&contract, &spec);
        }
        Ok(())
    }

    /// Démarre les mocks du projet déclarés pour l'environnement `env` qui ne tournent pas
    /// (lancement d'un run, 3.5 « Démarrage ») ; rend les noms démarrés. Un mock qui ne
    /// démarre pas (port pris, contrat illisible) est laissé : le run dira l'échec de l'appel.
    pub fn ensure_for(self: &Arc<Self>, project: Uuid, root: &Path, env: &str) -> Vec<String> {
        store::list(root)
            .into_iter()
            .filter(|(_, spec)| {
                spec.environment
                    .as_deref()
                    .is_some_and(|e| e.eq_ignore_ascii_case(env))
            })
            .filter(|(name, _)| !self.entry(project, name).is_some_and(|r| r.active()))
            .filter_map(|(name, _)| self.start(project, root, &name).ok().map(|()| name))
            .collect()
    }

    /// Journal d'un mock, le plus ancien d'abord.
    pub fn journal(&self, project: Uuid, name: &str) -> Vec<MockCall> {
        self.entry(project, name)
            .and_then(|r| r.journal.lock().ok().map(|j| j.iter().cloned().collect()))
            .unwrap_or_default()
    }

    /// Un appel du journal.
    pub fn call(&self, project: Uuid, name: &str, id: u64) -> Option<MockCall> {
        self.entry(project, name)?
            .journal
            .lock()
            .ok()?
            .iter()
            .find(|c| c.id == id)
            .cloned()
    }

    /// Efface le journal et les compteurs d'un mock.
    pub fn clear(&self, project: Uuid, name: &str) {
        if let Some(running) = self.entry(project, name) {
            if let Ok(mut journal) = running.journal.lock() {
                journal.clear();
            }
            if let Ok(mut counts) = running.counts.lock() {
                counts.clear();
            }
            self.notify();
        }
    }

    /// Port d'un mock en cours.
    pub fn port_of(&self, project: Uuid, name: &str) -> Option<u16> {
        self.entry(project, name).map(|r| r.port)
    }

    /// Annonce un appel que l'établi va envoyer (`label` : l'étape ou la requête), pour que le
    /// journal du mock qui le reçoit dise le test à l'origine (3.5-c).
    pub fn announce(&self, url: &str, method: &str, label: &str) {
        let Ok(parsed) = reqwest::Url::parse(url) else {
            return;
        };
        let local = matches!(
            parsed.host_str(),
            Some("localhost" | "127.0.0.1" | "[::1]" | "::1")
        );
        let Some(port) = parsed.port_or_known_default().filter(|_| local) else {
            return;
        };
        let served = self
            .entries
            .lock()
            .is_ok_and(|e| e.values().any(|r| r.port == port && r.active()));
        if !served {
            return;
        }
        let mut path = parsed.path().to_owned();
        if let Some(query) = parsed.query() {
            path.push('?');
            path.push_str(query);
        }
        if let Ok(mut announced) = self.announced.lock() {
            let limit = now() - ANNOUNCE_MS;
            announced.retain(|a| a.at >= limit);
            announced.push(Announced {
                port,
                method: method.to_uppercase(),
                path,
                label: label.to_owned(),
                at: now(),
            });
        }
    }

    fn origin_of(&self, port: u16, incoming: &Incoming) -> Option<String> {
        let mut announced = self.announced.lock().ok()?;
        let index = announced.iter().position(|a| {
            a.port == port
                && a.method.eq_ignore_ascii_case(&incoming.method)
                && a.path == incoming.path
        })?;
        Some(announced.remove(index).label)
    }

    /// Range un appel reçu au journal du mock et le diffuse.
    pub(crate) fn record(
        &self,
        running: &Running,
        incoming: &Incoming,
        outcome: &Outcome,
        duration: u64,
    ) {
        let call = MockCall {
            id: self.next_id.fetch_add(1, Ordering::Relaxed) + 1,
            at: now(),
            method: incoming.method.clone(),
            path: incoming.path.clone(),
            endpoint: outcome.endpoint.clone(),
            rule: outcome.rule.and_then(|r| u32::try_from(r).ok()),
            has_rules: outcome.has_rules,
            status: outcome.reply.status,
            status_text: status_line(outcome.reply.status),
            duration,
            request_headers: headers_view(&incoming.headers, true),
            request_body: incoming.body.clone(),
            response_headers: headers_view(&outcome.reply.headers, false),
            response_body: outcome.reply.body.clone(),
            origin: self.origin_of(running.port, incoming),
        };
        if let Ok(mut journal) = running.journal.lock() {
            journal.push_back(call.clone());
            while journal.len() > MAX_CALLS {
                journal.pop_front();
            }
        }
        if let Ok(mut counts) = running.counts.lock() {
            let key = outcome.endpoint.clone().unwrap_or_default();
            *counts.entry(key).or_default() += 1;
        }
        if let Some(listener) = self.listener() {
            listener.called(running.project, &running.name, &call);
        }
    }
}
