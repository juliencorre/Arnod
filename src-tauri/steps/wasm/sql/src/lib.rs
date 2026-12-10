//! Nature SQL d'Arnod (V6 lot B, `docs/plan-v6.md`, NA1) : une requête paramétrée sur
//! PostgreSQL, protocole « frontend/backend » version 3 écrit à la main (démarrage,
//! authentification en clair, MD5 ou SCRAM-SHA-256, requête étendue, lignes en texte).
//!
//! Entrée : `{ subject, values }` (requête, puis `connection`, `user`, `password`,
//! `parameters`, `limit`). Sortie : `{ ok, summary, columns, rows, rowCount, truncated,
//! command }` ou `{ ok: false, message, code }`.

#![no_std]

extern crate alloc;

use alloc::borrow::ToOwned;
use alloc::collections::BTreeMap;
use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec;
use alloc::vec::Vec;

use arnod_step_abi::{Conn, now_ms, random};
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use hmac::{Hmac, Mac};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

arnod_step_abi::entry!(run);

#[derive(Deserialize)]
struct Input {
    subject: String,
    #[serde(default)]
    values: BTreeMap<String, String>,
}

/// Erreur : message en français et code SQLSTATE éventuel.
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
            Err(failure) => json!({ "ok": false, "message": failure.message, "code": failure.code }),
        },
        Err(error) => json!({ "ok": false, "message": format!("Entrée illisible : {error}.") }),
    };
    serde_json::to_vec(&out).unwrap_or_default()
}

/// `hôte:port/base` ; port 5432 et base de l'utilisateur par défaut.
fn address(connection: &str, user: &str) -> Result<(String, String), String> {
    let text = connection.trim();
    let text = text
        .strip_prefix("postgresql://")
        .or_else(|| text.strip_prefix("postgres://"))
        .unwrap_or(text);
    let (host_port, database) = match text.split_once('/') {
        Some((h, d)) => (h, d),
        None => (text, ""),
    };
    if host_port.is_empty() {
        return Err("Connexion vide : écrivez hôte:port/base.".to_owned());
    }
    let host_port = if host_port.contains(':') {
        host_port.to_owned()
    } else {
        format!("{host_port}:5432")
    };
    let database = if database.is_empty() { user } else { database };
    Ok((host_port, database.to_owned()))
}

/// Remplace `:nom` par `$n` hors des chaînes et des conversions `::` ; rend les noms dans
/// l'ordre de leur numéro.
pub fn placeholders(query: &str) -> (String, Vec<String>) {
    let chars: Vec<char> = query.chars().collect();
    let mut out = String::new();
    let mut names: Vec<String> = Vec::new();
    let mut quote: Option<char> = None;
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if let Some(q) = quote {
            out.push(c);
            if c == q {
                quote = None;
            }
            i += 1;
            continue;
        }
        if c == '\'' || c == '"' {
            quote = Some(c);
            out.push(c);
            i += 1;
            continue;
        }
        let prev_colon = i > 0 && chars[i - 1] == ':';
        let next = chars.get(i + 1).copied();
        if c == ':' && !prev_colon && next.is_some_and(|n| n.is_ascii_alphabetic() || n == '_') {
            let mut j = i + 1;
            let mut name = String::new();
            while j < chars.len() && (chars[j].is_ascii_alphanumeric() || chars[j] == '_') {
                name.push(chars[j]);
                j += 1;
            }
            let index = match names.iter().position(|n| *n == name) {
                Some(p) => p + 1,
                None => {
                    names.push(name);
                    names.len()
                }
            };
            out.push_str(&format!("${index}"));
            i = j;
            continue;
        }
        out.push(c);
        i += 1;
    }
    (out, names)
}

/// Lignes `:id = 42` (ou `id = 42`), une par paramètre.
pub fn parameters(text: &str) -> BTreeMap<String, String> {
    text.lines()
        .filter_map(|line| {
            let (name, value) = line.split_once('=')?;
            let name = name.trim().trim_start_matches(':').trim();
            if name.is_empty() {
                return None;
            }
            let value = value.trim();
            let value = value
                .strip_prefix('\'')
                .and_then(|v| v.strip_suffix('\''))
                .unwrap_or(value);
            Some((name.to_owned(), value.to_owned()))
        })
        .collect()
}

fn message(tag: u8, body: &[u8]) -> Vec<u8> {
    let mut out = vec![tag];
    out.extend_from_slice(&((body.len() + 4) as i32).to_be_bytes());
    out.extend_from_slice(body);
    out
}

fn cstr(out: &mut Vec<u8>, text: &str) {
    out.extend_from_slice(text.as_bytes());
    out.push(0);
}

fn read_message(conn: &mut Conn) -> Result<(u8, Vec<u8>), String> {
    let head = conn.read_exact(5)?;
    let len = i32::from_be_bytes([head[1], head[2], head[3], head[4]]);
    if len < 4 {
        return Err("réponse du serveur illisible".to_owned());
    }
    let body = conn.read_exact(len as usize - 4)?;
    Ok((head[0], body))
}

/// Champs d'un message d'erreur ou d'avertissement (`E`, `N`).
fn notice(body: &[u8]) -> Failure {
    let mut fields: BTreeMap<u8, String> = BTreeMap::new();
    let mut rest = body;
    while let Some((&kind, tail)) = rest.split_first() {
        if kind == 0 {
            break;
        }
        let end = tail.iter().position(|&b| b == 0).unwrap_or(tail.len());
        fields.insert(kind, String::from_utf8_lossy(&tail[..end]).into_owned());
        rest = tail.get(end + 1..).unwrap_or(&[]);
    }
    let text = fields.get(&b'M').cloned().unwrap_or_default();
    let detail = fields
        .get(&b'D')
        .map(|d| format!(" ({d})"))
        .unwrap_or_default();
    Failure {
        message: format!("PostgreSQL : {text}{detail}"),
        code: fields.get(&b'C').cloned(),
    }
}

fn hmac(key: &[u8], data: &[u8]) -> Vec<u8> {
    let mut mac = <Hmac<Sha256> as Mac>::new_from_slice(key).unwrap_or_else(|_| unreachable!());
    mac.update(data);
    mac.finalize().into_bytes().to_vec()
}

/// PBKDF2-HMAC-SHA-256, un bloc (« Hi » de SCRAM).
fn hi(password: &[u8], salt: &[u8], iterations: u32) -> Vec<u8> {
    let mut block = salt.to_vec();
    block.extend_from_slice(&1u32.to_be_bytes());
    let mut u = hmac(password, &block);
    let mut out = u.clone();
    for _ in 1..iterations {
        u = hmac(password, &u);
        for (o, x) in out.iter_mut().zip(&u) {
            *o ^= x;
        }
    }
    out
}

fn md5_hex(data: &[u8]) -> String {
    let digest = md5::Md5::digest(data);
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

fn scram_field<'a>(text: &'a str, key: &str) -> Option<&'a str> {
    text.split(',')
        .find_map(|part| part.strip_prefix(key).and_then(|v| v.strip_prefix('=')))
}

/// Démarrage et authentification, jusqu'à « prêt » (`Z`).
fn startup(conn: &mut Conn, user: &str, database: &str, password: &str) -> Result<(), Failure> {
    let mut body = Vec::new();
    body.extend_from_slice(&196_608i32.to_be_bytes());
    for (k, v) in [
        ("user", user),
        ("database", database),
        ("application_name", "arnod"),
        ("client_encoding", "UTF8"),
    ] {
        cstr(&mut body, k);
        cstr(&mut body, v);
    }
    body.push(0);
    let mut start = ((body.len() + 4) as i32).to_be_bytes().to_vec();
    start.extend_from_slice(&body);
    conn.write_all(&start)?;

    let mut scram: Option<(String, String)> = None; // (client-first-bare, nonce)
    let mut server_key: Option<(Vec<u8>, String)> = None;
    loop {
        let (tag, body) = read_message(conn)?;
        match tag {
            b'R' => {
                let kind = i32::from_be_bytes([body[0], body[1], body[2], body[3]]);
                let data = &body[4..];
                match kind {
                    0 => {}
                    3 => {
                        let mut out = Vec::new();
                        cstr(&mut out, password);
                        conn.write_all(&message(b'p', &out))?;
                    }
                    5 => {
                        let inner = md5_hex(format!("{password}{user}").as_bytes());
                        let mut salted = inner.into_bytes();
                        salted.extend_from_slice(&data[..4]);
                        let mut out = Vec::new();
                        cstr(&mut out, &format!("md5{}", md5_hex(&salted)));
                        conn.write_all(&message(b'p', &out))?;
                    }
                    10 => {
                        let mechanisms = String::from_utf8_lossy(data);
                        if !mechanisms.split('\0').any(|m| m == "SCRAM-SHA-256") {
                            return Err("Le serveur demande une authentification que la nature SQL ne connaît pas."
                                .to_owned()
                                .into());
                        }
                        let nonce = STANDARD.encode(random(18));
                        let bare = format!("n=,r={nonce}");
                        let first = format!("n,,{bare}");
                        let mut out = Vec::new();
                        cstr(&mut out, "SCRAM-SHA-256");
                        out.extend_from_slice(&(first.len() as i32).to_be_bytes());
                        out.extend_from_slice(first.as_bytes());
                        conn.write_all(&message(b'p', &out))?;
                        scram = Some((bare, nonce));
                    }
                    11 => {
                        let Some((bare, nonce)) = scram.as_ref() else {
                            return Err("Échange SCRAM inattendu.".to_owned().into());
                        };
                        let server_first = String::from_utf8_lossy(data).into_owned();
                        let full = scram_field(&server_first, "r").unwrap_or_default();
                        if !full.starts_with(nonce.as_str()) {
                            return Err("Réponse SCRAM du serveur invalide.".to_owned().into());
                        }
                        let salt = STANDARD
                            .decode(scram_field(&server_first, "s").unwrap_or_default())
                            .map_err(|_| "Sel SCRAM illisible.".to_owned())?;
                        let iterations: u32 = scram_field(&server_first, "i")
                            .and_then(|i| i.parse().ok())
                            .unwrap_or(4096);
                        let salted = hi(password.as_bytes(), &salt, iterations);
                        let client_key = hmac(&salted, b"Client Key");
                        let stored = Sha256::digest(&client_key);
                        let without_proof = format!("c=biws,r={full}");
                        let auth = format!("{bare},{server_first},{without_proof}");
                        let signature = hmac(&stored, auth.as_bytes());
                        let proof: Vec<u8> = client_key
                            .iter()
                            .zip(&signature)
                            .map(|(a, b)| a ^ b)
                            .collect();
                        let last = format!("{without_proof},p={}", STANDARD.encode(proof));
                        conn.write_all(&message(b'p', last.as_bytes()))?;
                        server_key = Some((hmac(&salted, b"Server Key"), auth));
                    }
                    12 => {
                        let Some((key, auth)) = server_key.as_ref() else {
                            return Err("Échange SCRAM inattendu.".to_owned().into());
                        };
                        let text = String::from_utf8_lossy(data);
                        let expected = STANDARD.encode(hmac(key, auth.as_bytes()));
                        if scram_field(&text, "v") != Some(expected.as_str()) {
                            return Err("Le serveur n'a pas prouvé qu'il connaît le mot de passe : connexion refusée."
                                .to_owned()
                                .into());
                        }
                    }
                    other => {
                        return Err(format!(
                            "Authentification PostgreSQL {other} non prise en charge."
                        )
                        .into());
                    }
                }
            }
            b'E' => return Err(notice(&body)),
            b'Z' => return Ok(()),
            _ => {}
        }
    }
}

/// Valeur d'une colonne selon son type (OID) : nombre, booléen, JSON, sinon texte.
fn cell(oid: u32, raw: Option<&[u8]>) -> Value {
    let Some(raw) = raw else {
        return Value::Null;
    };
    let text = String::from_utf8_lossy(raw).into_owned();
    match oid {
        16 => Value::Bool(text == "t"),
        20 | 21 | 23 | 26 => text
            .parse::<i64>()
            .map(Value::from)
            .unwrap_or(Value::String(text)),
        700 | 701 | 1700 => serde_json::from_str::<Value>(&text)
            .ok()
            .filter(Value::is_number)
            .unwrap_or(Value::String(text)),
        114 | 3802 => serde_json::from_str(&text).unwrap_or(Value::String(text)),
        _ => Value::String(text),
    }
}

fn read_u16(data: &[u8], at: usize) -> usize {
    u16::from_be_bytes([data[at], data[at + 1]]) as usize
}

fn read_i32(data: &[u8], at: usize) -> i32 {
    i32::from_be_bytes([data[at], data[at + 1], data[at + 2], data[at + 3]])
}

fn execute(input: &Input) -> Result<Value, Failure> {
    let get = |k: &str| input.values.get(k).map(String::as_str).unwrap_or("");
    let user = get("user");
    if user.is_empty() {
        return Err("Utilisateur vide.".to_owned().into());
    }
    let (host, database) = address(get("connection"), user)?;
    let limit: usize = get("limit").trim().parse().unwrap_or(100);
    let (query, names) = placeholders(input.subject.trim());
    let values = parameters(get("parameters"));
    let mut params = Vec::new();
    for name in &names {
        match values.get(name) {
            Some(v) => params.push(v.clone()),
            None => {
                return Err(format!("Le paramètre :{name} n'a pas de valeur (« Paramètres »).").into());
            }
        }
    }

    let started = now_ms();
    let mut conn = Conn::connect(&host)?;
    startup(&mut conn, user, &database, get("password"))?;

    let mut parse = Vec::new();
    cstr(&mut parse, "");
    cstr(&mut parse, &query);
    parse.extend_from_slice(&0i16.to_be_bytes());
    let mut bind = Vec::new();
    cstr(&mut bind, "");
    cstr(&mut bind, "");
    bind.extend_from_slice(&0i16.to_be_bytes());
    bind.extend_from_slice(&(params.len() as i16).to_be_bytes());
    for p in &params {
        bind.extend_from_slice(&(p.len() as i32).to_be_bytes());
        bind.extend_from_slice(p.as_bytes());
    }
    bind.extend_from_slice(&0i16.to_be_bytes());
    let mut describe = vec![b'P'];
    cstr(&mut describe, "");
    let mut exec = Vec::new();
    cstr(&mut exec, "");
    exec.extend_from_slice(&0i32.to_be_bytes());
    let mut batch = message(b'P', &parse);
    batch.extend(message(b'B', &bind));
    batch.extend(message(b'D', &describe));
    batch.extend(message(b'E', &exec));
    batch.extend(message(b'S', &[]));
    conn.write_all(&batch)?;

    let mut columns: Vec<(String, u32)> = Vec::new();
    let mut rows: Vec<Value> = Vec::new();
    let mut count = 0usize;
    let mut command = String::new();
    let mut error: Option<Failure> = None;
    loop {
        let (tag, body) = read_message(&mut conn)?;
        match tag {
            b'T' => {
                let n = read_u16(&body, 0);
                let mut at = 2;
                columns.clear();
                for _ in 0..n {
                    let end = body[at..].iter().position(|&b| b == 0).unwrap_or(0) + at;
                    let name = String::from_utf8_lossy(&body[at..end]).into_owned();
                    at = end + 1;
                    let oid = read_i32(&body, at + 6) as u32;
                    at += 18;
                    columns.push((name, oid));
                }
            }
            b'D' => {
                count += 1;
                if rows.len() < limit {
                    let n = read_u16(&body, 0);
                    let mut at = 2;
                    let mut row = Vec::new();
                    for i in 0..n {
                        let len = read_i32(&body, at);
                        at += 4;
                        let raw = if len < 0 {
                            None
                        } else {
                            let slice = &body[at..at + len as usize];
                            at += len as usize;
                            Some(slice)
                        };
                        let oid = columns.get(i).map(|c| c.1).unwrap_or(25);
                        row.push(cell(oid, raw));
                    }
                    rows.push(Value::Array(row));
                }
            }
            b'C' => {
                let end = body.iter().position(|&b| b == 0).unwrap_or(body.len());
                command = String::from_utf8_lossy(&body[..end]).into_owned();
            }
            b'E' => error = Some(notice(&body)),
            b'Z' => break,
            _ => {}
        }
    }
    let _ = conn.write_all(&message(b'X', &[]));
    if let Some(error) = error {
        return Err(error);
    }
    let elapsed = now_ms() - started;
    let summary = if columns.is_empty() {
        format!("{command} · {elapsed} ms")
    } else {
        format!(
            "{count} ligne{} · {elapsed} ms",
            if count > 1 { "s" } else { "" }
        )
    };
    Ok(json!({
        "ok": true,
        "summary": summary,
        "columns": columns.iter().map(|c| c.0.clone()).collect::<Vec<_>>(),
        "rows": rows,
        "rowCount": count,
        "truncated": count > limit,
        "command": command,
        "durationMs": elapsed,
        "database": database.to_string(),
    }))
}
