//! Réponse d'un mock à un appel (`docs/plan-v5.md`, lot D, R10) : module pur. L'appel est
//! rapproché d'un endpoint du contrat (méthode et chemin, l'action pour SOAP), puis ses règles
//! sont évaluées dans l'ordre, sinon l'exemple du contrat répond ; sans endpoint, un 404 liste
//! les endpoints simulés.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::{EndpointSpec, MockRule, MockSpec};
use crate::contract::generate::examples_for;
use crate::contract::parse::{Contract, SpecKind};
use crate::contract::wsdl;
use crate::flow::check;
use crate::request::assertions::ResponseData;

/// Appel reçu par un mock.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Incoming {
    pub method: String,
    /// Chemin reçu, requête (`?…`) comprise.
    pub path: String,
    pub headers: Vec<(String, String)>,
    pub body: String,
}

/// Réponse renvoyée.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Reply {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: String,
}

/// Endpoint simulé : une opération du contrat, sa réponse d'exemple et ses réglages.
#[derive(Debug, Clone, PartialEq)]
pub struct SimEndpoint {
    /// Clé de l'opération (`POST /payments`, ou le nom d'une opération WSDL).
    pub key: String,
    pub method: String,
    pub path: String,
    pub summary: Option<String>,
    /// `SOAPAction` d'une opération WSDL.
    pub action: Option<String>,
    /// Vrai si le contrat donne un exemple (ou un schéma) de réponse.
    pub has_example: bool,
    pub example: Reply,
    pub settings: EndpointSpec,
}

/// Ce que simule un mock : son contrat lu et ses réglages.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Simulation {
    /// Chemin de base du premier serveur du contrat (`/v1`), accepté devant chaque chemin.
    pub prefix: String,
    pub endpoints: Vec<SimEndpoint>,
}

/// Issue d'un appel.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Outcome {
    pub reply: Reply,
    /// Clé de l'endpoint rapproché ; `None` : aucun (404).
    pub endpoint: Option<String>,
    /// Numéro de la règle appliquée, à partir de 1.
    pub rule: Option<usize>,
    /// Vrai si l'endpoint a des règles (« aucune règle » quand aucune ne s'applique).
    pub has_rules: bool,
    pub delay_ms: u64,
}

fn reason(status: u16) -> &'static str {
    reqwest::StatusCode::from_u16(status)
        .ok()
        .and_then(|s| s.canonical_reason())
        .unwrap_or("")
}

/// Texte de statut : `201 Created`.
pub fn status_line(status: u16) -> String {
    format!("{status} {}", reason(status)).trim().to_owned()
}

/// `Content-Type` d'un corps écrit dans une règle.
fn content_type(body: &str) -> Option<&'static str> {
    let trimmed = body.trim_start();
    if trimmed.is_empty() {
        None
    } else if serde_json::from_str::<Value>(body).is_ok() {
        Some("application/json")
    } else if trimmed.starts_with('<') {
        Some("text/xml; charset=utf-8")
    } else {
        Some("text/plain; charset=utf-8")
    }
}

/// Chemin de base d'une adresse de serveur (`https://h/v1/` → `/v1`).
fn base_path(server: &str) -> String {
    let after = server.split_once("://").map_or(server, |(_, rest)| rest);
    let path = after.find('/').map_or("", |slash| &after[slash..]);
    path.trim_end_matches('/').to_owned()
}

/// Réponse d'exemple d'une opération : le plus petit `2xx` documenté, sinon le premier code.
fn example_of(contract: &Contract, operation: &crate::contract::parse::Operation) -> (bool, Reply) {
    if contract.kind == SpecKind::Wsdl {
        let body = wsdl::sample_response(contract, operation).unwrap_or_default();
        return (
            !body.is_empty(),
            Reply {
                status: 200,
                headers: vec![(
                    "Content-Type".to_owned(),
                    "text/xml; charset=utf-8".to_owned(),
                )],
                body,
            },
        );
    }
    let examples = examples_for(contract, operation);
    let chosen = examples
        .iter()
        .find(|e| e.status.is_some_and(|s| (200..300).contains(&s)))
        .or_else(|| examples.first());
    match chosen {
        Some(example) => (
            !example.body.is_empty(),
            Reply {
                status: example.status.unwrap_or(200),
                headers: example
                    .headers
                    .iter()
                    .map(|h| (h.name.clone(), h.value.clone()))
                    .collect(),
                body: example.body.clone(),
            },
        ),
        None => (
            false,
            Reply {
                status: contract.success_status(operation).unwrap_or(200),
                headers: Vec::new(),
                body: String::new(),
            },
        ),
    }
}

/// Ce que simule `spec` d'après `contract`.
pub fn simulate(contract: &Contract, spec: &MockSpec) -> Simulation {
    let endpoints = contract
        .operations
        .iter()
        .map(|operation| {
            let (has_example, example) = example_of(contract, operation);
            let summary = if contract.kind == SpecKind::Wsdl {
                Some(operation.key.clone())
            } else {
                operation.summary.clone()
            };
            SimEndpoint {
                key: operation.key.clone(),
                method: operation.method.clone(),
                path: operation.path.clone(),
                summary,
                action: (contract.kind == SpecKind::Wsdl)
                    .then(|| wsdl::action(contract, operation))
                    .flatten()
                    .filter(|a| !a.is_empty()),
                has_example,
                example,
                settings: spec
                    .endpoints
                    .get(&operation.key)
                    .cloned()
                    .unwrap_or_default(),
            }
        })
        .collect();
    Simulation {
        prefix: contract
            .servers
            .first()
            .map(|s| base_path(s))
            .unwrap_or_default(),
        endpoints,
    }
}

/// Note de rapprochement d'un chemin reçu avec un chemin du contrat : `None` s'ils diffèrent,
/// sinon le nombre de segments écrits en dur (le plus précis l'emporte).
fn path_score(template: &str, path: &str) -> Option<usize> {
    let wanted: Vec<&str> = template.trim_matches('/').split('/').collect();
    let got: Vec<&str> = path.trim_matches('/').split('/').collect();
    if wanted.len() != got.len() {
        return None;
    }
    let mut literal = 0;
    for (w, g) in wanted.iter().zip(&got) {
        let variable = (w.starts_with('{') && w.ends_with('}')) || w.starts_with(':');
        if variable {
            if g.is_empty() {
                return None;
            }
        } else if w == g {
            literal += 1;
        } else {
            return None;
        }
    }
    Some(literal)
}

fn header<'a>(headers: &'a [(String, String)], name: &str) -> Option<&'a str> {
    headers
        .iter()
        .find(|(n, _)| n.eq_ignore_ascii_case(name))
        .map(|(_, v)| v.as_str())
}

/// Action SOAP d'un appel : `SOAPAction` (1.1) ou `action=` du `Content-Type` (1.2).
fn soap_action(incoming: &Incoming) -> Option<String> {
    if let Some(action) = header(&incoming.headers, "SOAPAction") {
        return Some(action.trim().trim_matches('"').to_owned());
    }
    let content_type = header(&incoming.headers, "Content-Type")?;
    content_type.split(';').find_map(|part| {
        part.trim()
            .strip_prefix("action=")
            .map(|a| a.trim_matches('"').to_owned())
    })
}

/// Endpoint rapproché d'un appel.
pub fn find<'a>(sim: &'a Simulation, incoming: &Incoming) -> Option<&'a SimEndpoint> {
    let raw = incoming.path.split(['?', '#']).next().unwrap_or("/");
    let path = if sim.prefix.is_empty() {
        raw
    } else {
        raw.strip_prefix(&sim.prefix)
            .filter(|rest| rest.is_empty() || rest.starts_with('/'))
            .unwrap_or(raw)
    };
    let mut candidates: Vec<(&SimEndpoint, usize)> = sim
        .endpoints
        .iter()
        .filter(|e| e.method.eq_ignore_ascii_case(&incoming.method))
        .filter_map(|e| path_score(&e.path, path).map(|score| (e, score)))
        .collect();
    if candidates.len() > 1 && candidates.iter().any(|(e, _)| e.action.is_some()) {
        // SOAP : plusieurs opérations au même chemin, l'action ou l'élément du corps tranche.
        let action = soap_action(incoming);
        if let Some(found) = candidates
            .iter()
            .find(|(e, _)| action.is_some() && e.action == action)
            .or_else(|| {
                candidates.iter().find(|(e, _)| {
                    incoming.body.contains(&format!(":{}", e.key))
                        || incoming.body.contains(&format!("<{}", e.key))
                })
            })
        {
            return Some(found.0);
        }
    }
    candidates.sort_by_key(|(_, score)| std::cmp::Reverse(*score));
    candidates.first().map(|(e, _)| *e)
}

/// Vrai si la règle s'applique à l'appel (cible lue dans les en-têtes ou le corps reçus).
pub fn rule_holds(rule: &MockRule, incoming: &Incoming) -> bool {
    let data = ResponseData {
        status: 0,
        duration_ms: 0,
        headers: incoming.headers.clone(),
        body: incoming.body.clone(),
    };
    check::evaluate(&rule.when, Some(&data), &BTreeMap::new()).holds
}

/// Exemple du contrat, les champs aussi présents dans l'appel repris de l'appel
/// (« amount repris »).
fn echo(example: &Reply, incoming: &Incoming) -> Reply {
    let mut reply = example.clone();
    let (Ok(Value::Object(mut body)), Ok(Value::Object(sent))) = (
        serde_json::from_str::<Value>(&example.body),
        serde_json::from_str::<Value>(&incoming.body),
    ) else {
        return reply;
    };
    let mut changed = false;
    for (key, value) in &mut body {
        if let Some(given) = sent.get(key)
            && !given.is_object()
            && !given.is_array()
            && given != value
        {
            value.clone_from(given);
            changed = true;
        }
    }
    if changed {
        reply.body = serde_json::to_string_pretty(&Value::Object(body)).unwrap_or(reply.body);
    }
    reply
}

/// 404 d'un appel sans endpoint : la liste des endpoints simulés (R10).
pub fn not_simulated(sim: &Simulation) -> Reply {
    let listed: Vec<String> = sim
        .endpoints
        .iter()
        .map(|e| {
            if e.action.is_some() || e.key.contains(' ') {
                format!("{} {}{}", e.method, sim.prefix, e.path)
            } else {
                format!("{} {}{} ({})", e.method, sim.prefix, e.path, e.key)
            }
        })
        .collect();
    Reply {
        status: 404,
        headers: vec![("Content-Type".to_owned(), "application/json".to_owned())],
        body: serde_json::to_string_pretty(&json!({ "erreur": "Non simulé", "simulés": listed }))
            .unwrap_or_default(),
    }
}

/// Réponse du mock à un appel.
pub fn respond(sim: &Simulation, incoming: &Incoming) -> Outcome {
    let Some(endpoint) = find(sim, incoming) else {
        return Outcome {
            reply: not_simulated(sim),
            endpoint: None,
            rule: None,
            has_rules: false,
            delay_ms: 0,
        };
    };
    let rules = &endpoint.settings.rules;
    let delay_ms = endpoint.settings.delay;
    if let Some((index, rule)) = rules
        .iter()
        .enumerate()
        .find(|(_, rule)| rule_holds(rule, incoming))
    {
        let mut headers = Vec::new();
        if let Some(kind) = content_type(&rule.body) {
            headers.push(("Content-Type".to_owned(), kind.to_owned()));
        }
        return Outcome {
            reply: Reply {
                status: rule.status,
                headers,
                body: rule.body.clone(),
            },
            endpoint: Some(endpoint.key.clone()),
            rule: Some(index + 1),
            has_rules: true,
            delay_ms,
        };
    }
    Outcome {
        reply: echo(&endpoint.example, incoming),
        endpoint: Some(endpoint.key.clone()),
        rule: None,
        has_rules: !rules.is_empty(),
        delay_ms,
    }
}
