//! Nature gRPC d'Arnod (V6 lot F, `docs/plan-v6.md`, NA4) : un appel unaire d'une méthode
//! décrite par un fichier `.proto` du projet, message en JSON, réponse en JSON. HTTP/2 en clair
//! (h2c, connaissance préalable) écrit à la main : préface, réglages, en-têtes HPACK, données,
//! contrôle de flux, en-têtes de fin (`grpc-status`). Ni TLS ni compression.
//!
//! Entrée : `{ subject, values, files }` (adresse du serveur ; `proto`, `method`, `message`,
//! `metadata`, `timeout` ; `files` : texte des `.proto` lus par le cœur, par chemin). Sortie :
//! `{ ok, summary, output, response }` ou `{ ok: false, message, code }`.

#![no_std]

extern crate alloc;

mod hpack;
mod huffman;
mod pb;
mod proto;

use alloc::borrow::ToOwned;
use alloc::collections::BTreeMap;
use alloc::format;
use alloc::string::String;
use alloc::vec::Vec;

use arnod_step_abi::{Conn, now_ms};
use serde::Deserialize;
use serde_json::{Value, json};

arnod_step_abi::entry!(run);

/// Réponse gardée au plus (messages et en-têtes compris).
const MAX_RESPONSE: usize = 4 * 1_048_576;
/// Fenêtre de réception annoncée : la réponse entière tient sans attendre.
const WINDOW: u32 = 16 * 1_048_576;
/// Taille d'un cadre de données envoyé (taille par défaut de HTTP/2).
const FRAME: usize = 16_384;

#[derive(Deserialize)]
struct Input {
    subject: String,
    #[serde(default)]
    values: BTreeMap<String, String>,
    #[serde(default)]
    files: BTreeMap<String, String>,
}

struct Failure {
    message: String,
    code: Option<String>,
}

impl From<String> for Failure {
    fn from(message: String) -> Self {
        Self {
            message,
            code: None,
        }
    }
}

fn run(input: &[u8]) -> Vec<u8> {
    let out = match serde_json::from_slice::<Input>(input) {
        Ok(input) => match execute(&input) {
            Ok(value) => value,
            Err(failure) => {
                json!({ "ok": false, "message": failure.message, "code": failure.code })
            }
        },
        Err(error) => json!({ "ok": false, "message": format!("Entrée illisible : {error}.") }),
    };
    serde_json::to_vec(&out).unwrap_or_default()
}

/// `grpc://hôte:port`, `hôte:port` ; port 50051 par défaut.
fn address(subject: &str) -> Result<String, String> {
    let text = subject.trim();
    if text.starts_with("grpcs://") || text.starts_with("https://") {
        return Err(
            "TLS (grpcs://) n'est pas encore géré par cette version : seul un serveur en clair (grpc://) est joint."
                .to_owned(),
        );
    }
    let text = text
        .strip_prefix("grpc://")
        .or_else(|| text.strip_prefix("http://"))
        .unwrap_or(text);
    let host = text.split('/').next().unwrap_or("").trim();
    if host.is_empty() {
        return Err("Serveur vide : écrivez grpc://hôte:port.".to_owned());
    }
    let has_port = host
        .rsplit_once(':')
        .is_some_and(|(_, p)| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()));
    Ok(if has_port {
        host.to_owned()
    } else {
        format!("{host}:50051")
    })
}

/// « Nom: valeur » par ligne ; noms en minuscules (HTTP/2).
fn metadata(text: &str) -> Result<Vec<(String, String)>, String> {
    let mut out = Vec::new();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Some((name, value)) = line.split_once(':') else {
            return Err(format!("Métadonnée « {line} » illisible : écrivez nom: valeur."));
        };
        let name = name.trim().to_lowercase();
        if name.is_empty() || name.starts_with(':') {
            return Err(format!("Métadonnée « {line} » illisible : écrivez nom: valeur."));
        }
        out.push((name, value.trim().to_owned()));
    }
    Ok(out)
}

/// « 30 s », « 500 ms », « 2 min », « 45 » → `grpc-timeout` en millisecondes.
fn timeout_ms(text: &str) -> i64 {
    let text = text.trim();
    let split = text
        .find(|c: char| !c.is_ascii_digit())
        .unwrap_or(text.len());
    let (number, unit) = text.split_at(split);
    let Ok(number) = number.parse::<i64>() else {
        return 30_000;
    };
    match unit.trim() {
        "ms" => number,
        "min" | "minute" | "minutes" => number * 60_000,
        _ => number * 1000,
    }
}

fn status_name(code: u32) -> &'static str {
    match code {
        0 => "OK",
        1 => "CANCELLED",
        2 => "UNKNOWN",
        3 => "INVALID_ARGUMENT",
        4 => "DEADLINE_EXCEEDED",
        5 => "NOT_FOUND",
        6 => "ALREADY_EXISTS",
        7 => "PERMISSION_DENIED",
        8 => "RESOURCE_EXHAUSTED",
        9 => "FAILED_PRECONDITION",
        10 => "ABORTED",
        11 => "OUT_OF_RANGE",
        12 => "UNIMPLEMENTED",
        13 => "INTERNAL",
        14 => "UNAVAILABLE",
        15 => "DATA_LOSS",
        16 => "UNAUTHENTICATED",
        _ => "INCONNU",
    }
}

/// `grpc-message` est encodé en pourcentages.
fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(b) = u8::from_str_radix(&text[i + 1..i + 3], 16) {
                out.push(b);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn schema_of(input: &Input) -> Result<proto::Schema, String> {
    if input.files.is_empty() {
        return Err(
            "Aucun fichier .proto : écrivez le chemin du contrat dans « Fichier .proto »."
                .to_owned(),
        );
    }
    let mut files: Vec<(String, String)> = input
        .files
        .iter()
        .map(|(p, t)| (p.clone(), t.clone()))
        .collect();
    for (path, text) in proto::WELL_KNOWN {
        let wanted = input
            .files
            .values()
            .any(|t| proto::imports(t).iter().any(|i| i == path));
        if wanted && !input.files.contains_key(path) {
            files.push((path.to_owned(), text.to_owned()));
        }
    }
    proto::parse(&files)
}

fn execute(input: &Input) -> Result<Value, Failure> {
    let started = now_ms();
    let get = |key: &str| input.values.get(key).map_or("", String::as_str);
    let target = address(&input.subject)?;
    let schema = schema_of(input)?;
    let method = schema.method(get("method"))?.clone();
    if method.streaming {
        return Err(format!(
            "{}/{} est une méthode en flux : seul l'appel unaire est géré par cette version.",
            method.service, method.name
        )
        .into());
    }
    let written = get("message").trim();
    let message: Value = if written.is_empty() {
        json!({})
    } else {
        serde_json::from_str(written)
            .map_err(|e| format!("Message JSON illisible : {e}."))?
    };
    let body = pb::encode(&schema, &method.input, &message)
        .map_err(|e| format!("Message : {e}."))?;
    if body.len() > 60_000 {
        return Err("Message trop gros : 60 Ko au plus pour cette version.".to_owned().into());
    }
    let extra = metadata(get("metadata"))?;
    let path = format!("/{}/{}", method.service, method.name);
    let deadline = timeout_ms(get("timeout"));
    let mut conn = Conn::connect(&target)?;
    let reply = call(&mut conn, &target, &path, &extra, &body, deadline)?;
    let elapsed = now_ms() - started;
    if reply.status != 200 {
        return Err(format!(
            "{target} a répondu HTTP {} : ce n'est pas un serveur gRPC à cette adresse ?",
            reply.status
        )
        .into());
    }
    let header = |name: &str| {
        reply
            .headers
            .iter()
            .rev()
            .find(|(n, _)| n == name)
            .map(|(_, v)| v.clone())
    };
    let code: u32 = header("grpc-status")
        .and_then(|s| s.trim().parse().ok())
        .ok_or_else(|| Failure::from(format!("{target} n'a pas rendu de grpc-status.")))?;
    if code != 0 {
        let detail = header("grpc-message")
            .map(|m| percent_decode(&m))
            .filter(|m| !m.is_empty())
            .unwrap_or_else(|| "sans message".to_owned());
        return Err(Failure {
            message: format!("{} ({code}) : {detail}.", status_name(code)),
            code: Some(format!("{} ({code})", status_name(code))),
        });
    }
    let messages = grpc_messages(&reply.data)?;
    let Some(first) = messages.first() else {
        return Err("Le serveur n'a rendu aucun message.".to_owned().into());
    };
    let response = pb::decode(&schema, &method.output, first)
        .map_err(|e| format!("Réponse : {e}."))?;
    let pretty = serde_json::to_string_pretty(&response).unwrap_or_default();
    Ok(json!({
        "ok": true,
        "summary": format!("OK · {} · {}", short(&method.output), duration(elapsed)),
        "output": pretty,
        "response": response,
    }))
}

fn short(full: &str) -> &str {
    full.rsplit('.').next().unwrap_or(full)
}

fn duration(ms: i64) -> String {
    if ms < 1000 {
        format!("{ms} ms")
    } else {
        format!("{},{} s", ms / 1000, (ms % 1000) / 100)
    }
}

/// Messages gRPC d'un corps : 1 octet (compressé ?), 4 octets de longueur, le message.
fn grpc_messages(data: &[u8]) -> Result<Vec<Vec<u8>>, String> {
    let mut out = Vec::new();
    let mut at = 0;
    while at + 5 <= data.len() {
        if data[at] != 0 {
            return Err("réponse compressée : pas encore lue par cette version".to_owned());
        }
        let len = u32::from_be_bytes([data[at + 1], data[at + 2], data[at + 3], data[at + 4]])
            as usize;
        let end = at + 5 + len;
        if end > data.len() {
            return Err("réponse gRPC coupée".to_owned());
        }
        out.push(data[at + 5..end].to_vec());
        at = end;
    }
    Ok(out)
}

struct Reply {
    status: u16,
    headers: Vec<(String, String)>,
    data: Vec<u8>,
}

fn frame(kind: u8, flags: u8, stream: u32, payload: &[u8]) -> Vec<u8> {
    let len = payload.len() as u32;
    let mut out = Vec::with_capacity(9 + payload.len());
    out.extend_from_slice(&len.to_be_bytes()[1..]);
    out.push(kind);
    out.push(flags);
    out.extend_from_slice(&stream.to_be_bytes());
    out.extend_from_slice(payload);
    out
}

const DATA: u8 = 0;
const HEADERS: u8 = 1;
const RST_STREAM: u8 = 3;
const SETTINGS: u8 = 4;
const PING: u8 = 6;
const GOAWAY: u8 = 7;
const WINDOW_UPDATE: u8 = 8;
const CONTINUATION: u8 = 9;

const END_STREAM: u8 = 0x1;
const ACK: u8 = 0x1;
const END_HEADERS: u8 = 0x4;
const PADDED: u8 = 0x8;
const PRIORITY: u8 = 0x20;

fn h2_error(code: u32) -> &'static str {
    match code {
        0 => "NO_ERROR",
        1 => "PROTOCOL_ERROR",
        2 => "INTERNAL_ERROR",
        3 => "FLOW_CONTROL_ERROR",
        7 => "REFUSED_STREAM",
        8 => "CANCEL",
        11 => "ENHANCE_YOUR_CALM",
        13 => "HTTP_1_1_REQUIRED",
        _ => "ERREUR",
    }
}

fn call(
    conn: &mut Conn,
    authority: &str,
    path: &str,
    extra: &[(String, String)],
    body: &[u8],
    timeout: i64,
) -> Result<Reply, Failure> {
    let mut out = Vec::from(&b"PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n"[..]);
    let mut settings = Vec::new();
    settings.extend_from_slice(&2u16.to_be_bytes());
    settings.extend_from_slice(&0u32.to_be_bytes());
    settings.extend_from_slice(&4u16.to_be_bytes());
    settings.extend_from_slice(&WINDOW.to_be_bytes());
    out.extend(frame(SETTINGS, 0, 0, &settings));
    out.extend(frame(
        WINDOW_UPDATE,
        0,
        0,
        &(WINDOW - 65_535).to_be_bytes(),
    ));
    let grpc_timeout = format!("{}m", timeout.max(1));
    let mut headers: Vec<(&str, &str)> = Vec::from([
        (":method", "POST"),
        (":scheme", "http"),
        (":path", path),
        (":authority", authority),
        ("content-type", "application/grpc"),
        ("te", "trailers"),
        ("grpc-timeout", grpc_timeout.as_str()),
        ("user-agent", "arnod"),
    ]);
    for (n, v) in extra {
        headers.push((n.as_str(), v.as_str()));
    }
    out.extend(frame(HEADERS, END_HEADERS, 1, &hpack::encode(&headers)));
    let mut payload = Vec::with_capacity(5 + body.len());
    payload.push(0);
    payload.extend_from_slice(&(body.len() as u32).to_be_bytes());
    payload.extend_from_slice(body);
    let chunks: Vec<&[u8]> = payload.chunks(FRAME).collect();
    for (i, chunk) in chunks.iter().enumerate() {
        let flags = if i + 1 == chunks.len() { END_STREAM } else { 0 };
        out.extend(frame(DATA, flags, 1, chunk));
    }
    conn.write_all(&out)?;

    let mut decoder = hpack::Decoder::new();
    let mut reply = Reply {
        status: 0,
        headers: Vec::new(),
        data: Vec::new(),
    };
    let mut block: Vec<u8> = Vec::new();
    let mut block_ends = false;
    let mut first = true;
    loop {
        let head = conn.read_exact(9)?;
        if first && head.starts_with(b"HTTP/1") {
            return Err(format!(
                "{authority} parle HTTP/1 : un serveur gRPC en clair (h2c) est attendu"
            )
            .into());
        }
        first = false;
        let len = (usize::from(head[0]) << 16) | (usize::from(head[1]) << 8) | usize::from(head[2]);
        let kind = head[3];
        let flags = head[4];
        let stream = u32::from_be_bytes([head[5], head[6], head[7], head[8]]) & 0x7fff_ffff;
        if len > MAX_RESPONSE {
            return Err("réponse trop grosse".to_owned().into());
        }
        let payload = conn.read_exact(len)?;
        match kind {
            SETTINGS if flags & ACK == 0 => conn.write_all(&frame(SETTINGS, ACK, 0, &[]))?,
            PING if flags & ACK == 0 => conn.write_all(&frame(PING, ACK, 0, &payload))?,
            GOAWAY => {
                let code = payload
                    .get(4..8)
                    .map_or(0, |b| u32::from_be_bytes([b[0], b[1], b[2], b[3]]));
                let debug = String::from_utf8_lossy(payload.get(8..).unwrap_or_default());
                if stream == 0 && code != 0 || reply.status == 0 {
                    return Err(format!(
                        "{authority} a fermé la connexion HTTP/2 ({}{}{})",
                        h2_error(code),
                        if debug.is_empty() { "" } else { " : " },
                        debug
                    )
                    .into());
                }
            }
            RST_STREAM if stream == 1 => {
                let code = payload
                    .get(0..4)
                    .map_or(0, |b| u32::from_be_bytes([b[0], b[1], b[2], b[3]]));
                return Err(format!("{authority} a interrompu l'appel ({})", h2_error(code)).into());
            }
            HEADERS | CONTINUATION => {
                let mut part: &[u8] = &payload;
                if kind == HEADERS {
                    let mut pad = 0;
                    if flags & PADDED != 0 {
                        pad = usize::from(*part.first().unwrap_or(&0));
                        part = part.get(1..).unwrap_or_default();
                    }
                    if flags & PRIORITY != 0 {
                        part = part.get(5..).unwrap_or_default();
                    }
                    part = part.get(..part.len().saturating_sub(pad)).unwrap_or_default();
                    block_ends = flags & END_STREAM != 0;
                }
                block.extend_from_slice(part);
                if flags & END_HEADERS != 0 {
                    let decoded = decoder.decode(&block)?;
                    block.clear();
                    if stream == 1 {
                        for (name, value) in decoded {
                            if name == ":status" {
                                reply.status = value.parse().unwrap_or(0);
                            } else {
                                reply.headers.push((name, value));
                            }
                        }
                        if block_ends {
                            return Ok(reply);
                        }
                    }
                }
            }
            DATA if stream == 1 => {
                let mut part: &[u8] = &payload;
                if flags & PADDED != 0 {
                    let pad = usize::from(*part.first().unwrap_or(&0));
                    part = part.get(1..part.len().saturating_sub(pad)).unwrap_or_default();
                }
                reply.data.extend_from_slice(part);
                if reply.data.len() > MAX_RESPONSE {
                    return Err("réponse trop grosse (4 Mo au plus)".to_owned().into());
                }
                if flags & END_STREAM != 0 {
                    return Ok(reply);
                }
            }
            _ => {}
        }
    }
}
