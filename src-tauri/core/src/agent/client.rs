//! Appel de l'API Messages d'Anthropic (`POST /v1/messages`) par le client réseau du poste
//! (proxy, autorités internes). La réponse est un JSON contraint par un schéma
//! (`output_config.format`) ; un refus, une réponse tronquée ou un JSON illisible sont dits en
//! clair (R3).

use serde_json::{Value, json};

use super::prefs::AgentPrefs;
use crate::error::{CommandError, CommandErrorKind};
use crate::network::Network;

pub const API_VERSION: &str = "2026-10-21";
/// Repli côté serveur quand le modèle choisi refuse (bêta de l'API).
pub const FALLBACK_BETA: &str = "server-side-fallback-2026-07-01";
pub const MAX_TOKENS: u32 = 16_000;
/// Réponse de l'API lue au plus.
const MAX_RESPONSE: u64 = 4 * 1024 * 1024;

/// Une demande à l'agent : consignes, contenu et schéma de la réponse.
#[derive(Debug, Clone)]
pub struct Ask {
    pub system: String,
    pub user: String,
    pub schema: Value,
}

fn failed(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

fn headers(key: &str) -> Vec<(String, String)> {
    vec![
        ("x-api-key".to_owned(), key.to_owned()),
        ("anthropic-version".to_owned(), API_VERSION.to_owned()),
        ("content-type".to_owned(), "application/json".to_owned()),
    ]
}

/// Corps de la requête Messages (pur, testé).
pub fn body(prefs: &AgentPrefs, ask: &Ask) -> Value {
    json!({
        "model": prefs.model,
        "max_tokens": MAX_TOKENS,
        "system": ask.system,
        "messages": [{ "role": "user", "content": ask.user }],
        "output_config": {
            "effort": prefs.effort.as_str(),
            "format": { "type": "json_schema", "schema": ask.schema },
        },
        "fallbacks": "default",
    })
}

/// Message d'erreur de l'API (`error.message`), sinon le statut.
fn api_error(status: u16, body: &[u8]) -> CommandError {
    let detail = serde_json::from_slice::<Value>(body)
        .ok()
        .and_then(|v| v["error"]["message"].as_str().map(str::to_owned));
    let message = match status {
        401 | 403 => {
            "La clé de l'API Anthropic est refusée : vérifiez-la dans Préférences › Agent."
                .to_owned()
        }
        429 => "Trop de demandes pour cette clé : réessayez dans un moment.".to_owned(),
        529 | 503 => "L'API d'Anthropic est surchargée : réessayez dans un moment.".to_owned(),
        _ => match detail {
            Some(d) => format!("L'API d'Anthropic a répondu {status} : {d}"),
            None => format!("L'API d'Anthropic a répondu {status}."),
        },
    };
    failed(message)
}

/// Lit la réponse Messages : le texte JSON du premier bloc, ou l'erreur en clair (R3).
pub fn read_reply(body: &[u8]) -> Result<Value, CommandError> {
    let reply: Value = serde_json::from_slice(body)
        .map_err(|_| failed("La réponse de l'agent est illisible : rien n'est proposé."))?;
    match reply["stop_reason"].as_str() {
        Some("refusal") => {
            return Err(failed(
                "Claude a refusé cette demande : rien n'est proposé. Reformulez ou réduisez ce qui est envoyé.",
            ));
        }
        Some("max_tokens") => {
            return Err(failed(
                "La réponse de l'agent est tronquée (trop longue) : choisissez moins d'opérations.",
            ));
        }
        _ => {}
    }
    let text = reply["content"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|b| b["type"] == "text")
        .and_then(|b| b["text"].as_str())
        .ok_or_else(|| failed("La réponse de l'agent est vide : rien n'est proposé."))?;
    serde_json::from_str(text).map_err(|_| {
        failed("La réponse de l'agent ne suit pas le format attendu : rien n'est proposé.")
    })
}

/// Pose la question à l'agent et rend sa réponse JSON.
pub async fn ask(
    network: &Network,
    base: &str,
    key: &str,
    prefs: &AgentPrefs,
    ask: &Ask,
) -> Result<Value, CommandError> {
    let mut headers = headers(key);
    headers.push(("anthropic-beta".to_owned(), FALLBACK_BETA.to_owned()));
    let payload = serde_json::to_vec(&body(prefs, ask))
        .map_err(|e| failed(format!("Demande impossible à écrire : {e}")))?;
    let exchange = network
        .raw(
            "POST",
            &format!("{base}/v1/messages"),
            &headers,
            Some(payload),
            MAX_RESPONSE,
        )
        .await?;
    if exchange.status != 200 {
        return Err(api_error(exchange.status, &exchange.body));
    }
    read_reply(&exchange.body)
}

/// « Vérifier la clé » (4.10-e) : liste les modèles, sans rien facturer.
pub async fn check(network: &Network, base: &str, key: &str) -> Result<(), CommandError> {
    let exchange = network
        .raw(
            "GET",
            &format!("{base}/v1/models"),
            &headers(key),
            None,
            MAX_RESPONSE,
        )
        .await?;
    if exchange.status == 200 {
        Ok(())
    } else {
        Err(api_error(exchange.status, &exchange.body))
    }
}
