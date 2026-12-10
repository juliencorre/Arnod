//! Connexion WebSocket (`docs/plan-v3.md`, lot C, R7, écran 4.5-c) : poignée de main par le
//! client du poste (`Network::upgrade` : proxy, autorités internes), puis un message envoyé,
//! l'attente d'un message qui vérifie une condition dans un délai, et la fermeture. Le fil des
//! messages (↑ envoyés, ↓ reçus, horodatés) est rendu à l'interface.

pub mod frame;
pub mod store;
#[cfg(test)]
pub mod testserver;

use std::time::{Duration, Instant};

use base64::Engine;
use serde::Serialize;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

use crate::http::Cancel;
use crate::request::assertions::{self, ResponseData};
use crate::request::model::{Assertion, WebsocketSpec};
use frame::{Opcode, decode, encode};

/// GUID de la poignée de main (RFC 6455, § 1.3).
const GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/// Temps laissé au serveur pour répondre à la fermeture.
const CLOSE_GRACE: Duration = Duration::from_millis(500);

/// Message du fil.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct WsMessage {
    /// ↑ envoyé par Arnod, sinon ↓ reçu.
    pub outgoing: bool,
    /// Heure (millisecondes depuis 1970).
    pub at: u64,
    /// Depuis la connexion, en millisecondes.
    pub after_ms: u64,
    pub data: String,
}

/// Fil d'une connexion : messages, message attendu, fin.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct WsTranscript {
    pub messages: Vec<WsMessage>,
    /// Durée de la connexion, en millisecondes.
    pub connected_ms: u64,
    /// Rang (dans `messages`) du message qui a vérifié l'attente.
    pub matched: Option<usize>,
    /// Une attente était écrite.
    pub waited: bool,
    /// L'attente a dépassé son délai.
    pub timed_out: bool,
    /// La connexion est fermée (par Arnod ou par le serveur).
    pub closed: bool,
    /// Fermée par le serveur, avec son code s'il en a donné un.
    pub closed_by_server: Option<u16>,
}

impl WsTranscript {
    /// Message montré comme corps de la réponse : l'attendu, sinon le dernier reçu.
    pub fn body(&self) -> String {
        let chosen = self
            .matched
            .and_then(|i| self.messages.get(i))
            .or_else(|| self.messages.iter().rev().find(|m| !m.outgoing));
        chosen.map(|m| m.data.clone()).unwrap_or_default()
    }

    pub fn received(&self) -> usize {
        self.messages.iter().filter(|m| !m.outgoing).count()
    }
}

/// Clé `Sec-WebSocket-Key` tirée au hasard (16 octets en base64).
pub fn handshake_key() -> String {
    base64::engine::general_purpose::STANDARD.encode(uuid::Uuid::new_v4().as_bytes())
}

/// `Sec-WebSocket-Accept` attendu pour `key`.
pub fn accept_of(key: &str) -> String {
    let digest = ring::digest::digest(
        &ring::digest::SHA1_FOR_LEGACY_USE_ONLY,
        format!("{key}{GUID}").as_bytes(),
    );
    base64::engine::general_purpose::STANDARD.encode(digest.as_ref())
}

/// Adresse HTTP de la poignée de main : `ws://` → `http://`, `wss://` → `https://` (R7).
pub fn http_url(url: &str) -> Result<String, String> {
    let lower = url.to_ascii_lowercase();
    if let Some(rest) = lower.strip_prefix("wss://").map(|_| &url[6..]) {
        Ok(format!("https://{rest}"))
    } else if let Some(rest) = lower.strip_prefix("ws://").map(|_| &url[5..]) {
        Ok(format!("http://{rest}"))
    } else {
        Err(format!(
            "L'adresse « {url} » doit commencer par ws:// ou wss://."
        ))
    }
}

fn mask() -> [u8; 4] {
    let bytes = uuid::Uuid::new_v4();
    let b = bytes.as_bytes();
    [b[0], b[1], b[2], b[3]]
}

fn now_ms() -> u64 {
    crate::network::now_ms()
}

/// Le message `data` vérifie-t-il l'attente ? (corps du message, comme une réponse).
pub fn satisfies(wait: &Assertion, data: &str) -> bool {
    let response = ResponseData {
        status: 101,
        duration_ms: 0,
        headers: Vec::new(),
        body: data.to_owned(),
    };
    let json = serde_json::from_str(data).ok();
    assertions::evaluate(wait, &response, json.as_ref()).passed
}

/// Explication d'une attente sans message qui la vérifie (R7).
pub fn wait_failure(wait: &Assertion, transcript: &WsTranscript, timeout_ms: u64) -> String {
    let value = wait
        .value
        .as_ref()
        .map(|v| format!(" {}", assertions::scalar_text(v)))
        .unwrap_or_default();
    let target = wait.target.strip_prefix("body.").unwrap_or(&wait.target);
    let received = transcript.received();
    let reason = if transcript.timed_out {
        format!("en {}", seconds(timeout_ms))
    } else {
        "avant la fermeture par le serveur".to_owned()
    };
    format!(
        "Aucun message où {target} {}{value} {reason} ({received} reçu{}).",
        operator_label(wait),
        if received > 1 { "s" } else { "" }
    )
}

fn operator_label(wait: &Assertion) -> &'static str {
    use crate::request::model::Operator as O;
    match wait.operator {
        O::Equals => "égal à",
        O::NotEquals => "différent de",
        O::Contains => "contient",
        O::Exists => "existe",
        O::StartsWith => "commence par",
        _ => "vérifie",
    }
}

/// « 5 s », « 4,1 s ».
pub fn seconds(ms: u64) -> String {
    if ms.is_multiple_of(1000) {
        format!("{} s", ms / 1000)
    } else {
        format!("{},{} s", ms / 1000, (ms % 1000) / 100)
    }
}

/// Joue la connexion sur `stream` (déjà ouverte) : message, attente, fermeture. `wait` a ses
/// valeurs `{{…}}` résolues ; `message` aussi. Une annulation ferme la connexion.
pub async fn converse<S>(
    stream: &mut S,
    spec: &WebsocketSpec,
    message: &str,
    wait: Option<&Assertion>,
    cancel: &Cancel,
) -> Result<WsTranscript, String>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let started = Instant::now();
    let since = |started: Instant| u64::try_from(started.elapsed().as_millis()).unwrap_or(0);
    let mut transcript = WsTranscript {
        waited: wait.is_some(),
        ..WsTranscript::default()
    };
    let io = |e: std::io::Error| format!("connexion interrompue : {e}");
    if !message.is_empty() {
        stream
            .write_all(&encode(Opcode::Text, message.as_bytes(), mask()))
            .await
            .map_err(io)?;
        transcript.messages.push(WsMessage {
            outgoing: true,
            at: now_ms(),
            after_ms: since(started),
            data: message.to_owned(),
        });
    }
    // Sans attente, une connexion à fermer l'est tout de suite ; sinon on écoute jusqu'au délai.
    let listen = wait.is_some() || !spec.close;
    let deadline = started + Duration::from_millis(spec.timeout_ms);
    let mut buffer: Vec<u8> = Vec::new();
    let mut partial: Option<(Opcode, Vec<u8>)> = None;
    let mut chunk = vec![0u8; 16 * 1024];
    if listen {
        loop {
            // Trames complètes déjà lues.
            while let Some((frame, used)) = decode(&buffer)? {
                buffer.drain(..used);
                match frame.opcode {
                    Opcode::Ping => {
                        stream
                            .write_all(&encode(Opcode::Pong, &frame.payload, mask()))
                            .await
                            .map_err(io)?;
                    }
                    Opcode::Pong => {}
                    Opcode::Close => {
                        transcript.closed = true;
                        transcript.closed_by_server = Some(
                            frame
                                .payload
                                .get(..2)
                                .map_or(1005, |b| u16::from_be_bytes([b[0], b[1]])),
                        );
                        let _ = stream
                            .write_all(&encode(
                                Opcode::Close,
                                &frame.payload[..frame.payload.len().min(2)],
                                mask(),
                            ))
                            .await;
                        transcript.connected_ms = since(started);
                        return Ok(transcript);
                    }
                    Opcode::Text | Opcode::Binary | Opcode::Continuation => {
                        let (kind, mut data) = match (frame.opcode, partial.take()) {
                            (Opcode::Continuation, Some((kind, data))) => (kind, data),
                            (Opcode::Continuation, None) => continue,
                            (kind, _) => (kind, Vec::new()),
                        };
                        data.extend_from_slice(&frame.payload);
                        if !frame.fin {
                            partial = Some((kind, data));
                            continue;
                        }
                        let text = match kind {
                            Opcode::Binary => format!("[binaire · {} o]", data.len()),
                            _ => String::from_utf8_lossy(&data).into_owned(),
                        };
                        let matched = wait.is_some_and(|w| satisfies(w, &text));
                        transcript.messages.push(WsMessage {
                            outgoing: false,
                            at: now_ms(),
                            after_ms: since(started),
                            data: text,
                        });
                        if matched {
                            transcript.matched = Some(transcript.messages.len() - 1);
                        }
                    }
                }
                if transcript.matched.is_some() {
                    break;
                }
            }
            if transcript.matched.is_some() {
                break;
            }
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                transcript.timed_out = wait.is_some();
                break;
            }
            tokio::select! {
                read = tokio::time::timeout(left, stream.read(&mut chunk)) => match read {
                    Err(_) => {
                        transcript.timed_out = wait.is_some();
                        break;
                    }
                    Ok(Ok(0)) => {
                        transcript.closed = true;
                        transcript.closed_by_server = Some(1006);
                        transcript.connected_ms = since(started);
                        return Ok(transcript);
                    }
                    Ok(Ok(n)) => buffer.extend_from_slice(&chunk[..n]),
                    Ok(Err(e)) => return Err(io(e)),
                },
                () = cancel.cancelled() => break,
            }
        }
    }
    if spec.close || cancel.is_cancelled() {
        let _ = stream
            .write_all(&encode(Opcode::Close, &1000u16.to_be_bytes(), mask()))
            .await;
        // Réponse du serveur à la fermeture, sans l'attendre plus de CLOSE_GRACE.
        let _ = tokio::time::timeout(CLOSE_GRACE, async {
            loop {
                match stream.read(&mut chunk).await {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        buffer.extend_from_slice(&chunk[..n]);
                        if let Ok(Some((frame, _))) = decode(&buffer)
                            && frame.opcode == Opcode::Close
                        {
                            break;
                        }
                        if let Ok(Some((_, used))) = decode(&buffer) {
                            buffer.drain(..used);
                        }
                    }
                }
            }
        })
        .await;
        transcript.closed = true;
    }
    transcript.connected_ms = since(started);
    Ok(transcript)
}

#[cfg(test)]
mod tests;
