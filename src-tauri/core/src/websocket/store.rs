//! Attente, assertions et extractions d'une requête WebSocket dans `extensions.arnod` de la
//! racine (`docs/plan-v3.md`, Q3) : le schéma OpenCollection n'en a pas pour WebSocket.
//!
//! ```yaml
//! extensions:
//!   arnod:
//!     websockets:
//!       paiements/suivre.yml:
//!         wait: { target: body.event, operator: equals, value: order.paid }
//!         timeoutMs: 5000
//!         close: true
//!         assertions: [...]
//!         extractions: [{ name: paidAt, source: body.paidAt }]
//! ```
//!
//! Renommages, déplacements, copies et suppressions faits dans Arnod suivent par
//! `flow::store` (même clé de chemin).

use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::CommandError;
use crate::flow::store::set_entry;
use crate::opencollection::collection;
use crate::request::model::{
    Assertion, Extraction, Operator, Origin, Protocol, Request, Scalar, WS_TIMEOUT_MS,
};

/// Clé des requêtes WebSocket dans `extensions.arnod`.
/// Identifiant de l'attente d'un message, et de son résultat.
pub const WAIT_ID: &str = "attente";
pub const WEBSOCKETS: &str = "websockets";

/// Condition écrite (sans identifiant ni origine, recalculés à la lecture).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredCheck {
    target: String,
    operator: Operator,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    value: Option<Scalar>,
    #[serde(default = "yes", skip_serializing_if = "is_true")]
    enabled: bool,
}

fn yes() -> bool {
    true
}

fn is_true(value: &bool) -> bool {
    *value
}

fn timeout() -> u64 {
    WS_TIMEOUT_MS
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Stored {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    wait: Option<StoredCheck>,
    #[serde(default = "timeout")]
    timeout_ms: u64,
    #[serde(default = "yes")]
    close: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    assertions: Vec<StoredCheck>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    extractions: Vec<Extraction>,
}

impl StoredCheck {
    fn of(assertion: &Assertion) -> Self {
        Self {
            target: assertion.target.clone(),
            operator: assertion.operator,
            value: assertion.value.clone(),
            enabled: assertion.enabled,
        }
    }

    fn into_assertion(self, id: String) -> Assertion {
        Assertion {
            id,
            target: self.target,
            operator: self.operator,
            value: self.value,
            origin: Origin::Manual,
            enabled: self.enabled,
        }
    }
}

/// Complète une requête WebSocket lue de `path` (relatif à `root`) avec ce que garde la racine.
pub fn merge(root: &Path, path: &str, request: &mut Request) {
    if request.protocol != Protocol::Websocket {
        return;
    }
    let stored = collection::read_arnod(root)
        .and_then(|arnod| arnod.get(WEBSOCKETS)?.get(path).cloned())
        .and_then(|value| serde_json::from_value::<Stored>(value).ok());
    let Some(stored) = stored else {
        return;
    };
    request.websocket.wait = stored.wait.map(|w| w.into_assertion(WAIT_ID.to_owned()));
    request.websocket.timeout_ms = stored.timeout_ms;
    request.websocket.close = stored.close;
    request.assertions = stored
        .assertions
        .into_iter()
        .enumerate()
        .map(|(i, a)| a.into_assertion(format!("a{i}")))
        .collect();
    request.extractions = stored.extractions;
}

/// Écrit l'attente, les assertions et les extractions d'une requête WebSocket ; une autre
/// requête retire son entrée (protocole changé). Rien n'est écrit sans changement.
pub fn save(root: &Path, path: &str, request: &Request) -> Result<(), CommandError> {
    let current = collection::read_arnod(root).and_then(|a| a.get(WEBSOCKETS)?.get(path).cloned());
    let wanted = (request.protocol == Protocol::Websocket).then(|| Stored {
        wait: request.websocket.wait.as_ref().map(StoredCheck::of),
        timeout_ms: request.websocket.timeout_ms,
        close: request.websocket.close,
        assertions: request.assertions.iter().map(StoredCheck::of).collect(),
        extractions: request.extractions.clone(),
    });
    let wanted: Option<Value> = wanted.and_then(|w| serde_json::to_value(w).ok());
    if current == wanted || !collection::exists(root) {
        return Ok(());
    }
    collection::update_arnod(root, |arnod| set_entry(arnod, WEBSOCKETS, path, wanted))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::request::model::WebsocketSpec;

    fn project() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(
            dir.path().join("opencollection.yml"),
            "opencollection: 1.0.0\ninfo:\n  name: Projet\nextensions:\n  arnod:\n    version: 1\n    id: 6c1f4e0a-2b3c-4d5e-8f90-0a1b2c3d4e5f\n",
        )
        .unwrap();
        dir
    }

    fn suivre() -> Request {
        let mut request = Request::websocket("Suivre le paiement");
        request.url = "wss://h/events".to_owned();
        request.websocket = WebsocketSpec {
            message: "{\"subscribe\":\"order.1\"}".to_owned(),
            wait: Some(Assertion {
                id: WAIT_ID.to_owned(),
                target: "body.event".to_owned(),
                operator: Operator::Equals,
                value: Some(Scalar::Text("order.paid".to_owned())),
                origin: Origin::Manual,
                enabled: true,
            }),
            timeout_ms: 4000,
            close: true,
        };
        request.extractions.push(Extraction {
            name: "paidAt".to_owned(),
            source: "body.paidAt".to_owned(),
            enabled: true,
            scope: Default::default(),
        });
        request
    }

    #[test]
    fn ws2_attente_et_extraction_gardees_dans_la_racine() {
        let dir = project();
        let request = suivre();
        save(dir.path(), "suivre.yml", &request).unwrap();
        let mut back = Request::websocket("Suivre le paiement");
        merge(dir.path(), "suivre.yml", &mut back);
        assert_eq!(back.websocket.wait, request.websocket.wait);
        assert_eq!(back.websocket.timeout_ms, 4000);
        assert_eq!(back.extractions, request.extractions);
        let root = crate::opencollection::yaml::read(&dir.path().join("opencollection.yml"));
        crate::opencollection::schema::check(
            crate::opencollection::schema::Part::Root,
            &root.unwrap(),
        )
        .unwrap();
    }

    #[test]
    fn ws2_un_renommage_fait_suivre_l_attente() {
        let dir = project();
        save(dir.path(), "suivre.yml", &suivre()).unwrap();
        crate::flow::store::follow(dir.path(), "suivre.yml", "paiement.yml").unwrap();
        let mut back = Request::websocket("x");
        merge(dir.path(), "paiement.yml", &mut back);
        assert!(back.websocket.wait.is_some());
        crate::flow::store::forget(dir.path(), "paiement.yml").unwrap();
        assert!(
            collection::read_arnod(dir.path())
                .and_then(|a| a.get(WEBSOCKETS).cloned())
                .is_none()
        );
    }
}
