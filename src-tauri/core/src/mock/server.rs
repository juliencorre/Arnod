//! Serveur HTTP/1.1 d'un mock (R10) : écrit à la main sur tokio, sans crate ajoutée.
//! Connexions gardées ouvertes (`keep-alive`), corps par `Content-Length` ou par morceaux ;
//! tout s'arrête quand le mock est arrêté, connexions ouvertes comprises.

use std::sync::Arc;
use std::time::{Duration, Instant};

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::watch;

use super::respond::{Incoming, Reply, respond, status_line};
use super::{Mocks, Running};

/// En-têtes d'un appel : 64 Ko au plus.
const MAX_HEAD: usize = 64 * 1024;
/// Corps d'un appel : 10 Mo au plus.
const MAX_BODY: usize = 10 * 1024 * 1024;

/// Boucle d'écoute d'un mock, jusqu'à son arrêt.
pub(super) async fn serve(
    listener: std::net::TcpListener,
    running: Arc<Running>,
    mocks: Arc<Mocks>,
    mut stop: watch::Receiver<bool>,
) {
    let Ok(listener) = TcpListener::from_std(listener) else {
        return;
    };
    loop {
        tokio::select! {
            accepted = listener.accept() => {
                let Ok((stream, _)) = accepted else { break };
                let running = running.clone();
                let mocks = mocks.clone();
                let stop = stop.clone();
                tokio::spawn(connection(stream, running, mocks, stop));
            }
            _ = stop.changed() => break,
        }
    }
}

async fn connection(
    mut stream: TcpStream,
    running: Arc<Running>,
    mocks: Arc<Mocks>,
    mut stop: watch::Receiver<bool>,
) {
    let mut buffer: Vec<u8> = Vec::new();
    loop {
        let incoming = tokio::select! {
            read = read_request(&mut stream, &mut buffer) => read,
            _ = stop.changed() => return,
        };
        let Some((incoming, close)) = incoming else {
            return;
        };
        let started = Instant::now();
        let outcome = {
            let simulation = running.simulation();
            respond(&simulation, &incoming)
        };
        if outcome.delay_ms > 0 {
            tokio::select! {
                () = tokio::time::sleep(Duration::from_millis(outcome.delay_ms)) => {}
                _ = stop.changed() => return,
            }
        }
        // Journal tenu avant la réponse : qui la reçoit trouve déjà l'appel au journal.
        let duration = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
        mocks.record(&running, &incoming, &outcome, duration);
        let bytes = encode(&outcome.reply, close);
        if stream.write_all(&bytes).await.is_err() {
            return;
        }
        if close {
            return;
        }
    }
}

fn find(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack.windows(needle.len()).position(|w| w == needle)
}

/// Lit un appel ; `None` à la fin de la connexion ou sur un appel illisible.
async fn read_request(stream: &mut TcpStream, buffer: &mut Vec<u8>) -> Option<(Incoming, bool)> {
    let mut chunk = [0_u8; 8192];
    let head_end = loop {
        if let Some(end) = find(buffer, b"\r\n\r\n") {
            break end;
        }
        if buffer.len() > MAX_HEAD {
            return None;
        }
        let n = stream.read(&mut chunk).await.ok()?;
        if n == 0 {
            return None;
        }
        buffer.extend_from_slice(&chunk[..n]);
    };
    let head = String::from_utf8_lossy(&buffer[..head_end]).into_owned();
    buffer.drain(..head_end + 4);
    let mut lines = head.split("\r\n");
    let mut first = lines.next()?.split_whitespace();
    let method = first.next()?.to_owned();
    let path = first.next()?.to_owned();
    let version = first.next().unwrap_or("HTTP/1.1").to_owned();
    let headers: Vec<(String, String)> = lines
        .filter_map(|line| {
            let (name, value) = line.split_once(':')?;
            Some((name.trim().to_owned(), value.trim().to_owned()))
        })
        .collect();
    let value = |name: &str| {
        headers
            .iter()
            .find(|(n, _)| n.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.to_ascii_lowercase())
    };
    let close = value("connection").map_or(version == "HTTP/1.0", |c| c.contains("close"));
    let body = if value("transfer-encoding").is_some_and(|t| t.contains("chunked")) {
        read_chunked(stream, buffer).await?
    } else {
        let length: usize = value("content-length")
            .and_then(|l| l.trim().parse().ok())
            .unwrap_or(0);
        if length > MAX_BODY {
            return None;
        }
        while buffer.len() < length {
            let n = stream.read(&mut chunk).await.ok()?;
            if n == 0 {
                return None;
            }
            buffer.extend_from_slice(&chunk[..n]);
        }
        buffer.drain(..length).collect()
    };
    Some((
        Incoming {
            method,
            path,
            headers,
            body: String::from_utf8_lossy(&body).into_owned(),
        },
        close,
    ))
}

async fn read_chunked(stream: &mut TcpStream, buffer: &mut Vec<u8>) -> Option<Vec<u8>> {
    let mut chunk = [0_u8; 8192];
    let mut body = Vec::new();
    loop {
        let line_end = loop {
            if let Some(end) = find(buffer, b"\r\n") {
                break end;
            }
            let n = stream.read(&mut chunk).await.ok()?;
            if n == 0 {
                return None;
            }
            buffer.extend_from_slice(&chunk[..n]);
        };
        let size_text = String::from_utf8_lossy(&buffer[..line_end]).into_owned();
        let size = usize::from_str_radix(size_text.split(';').next()?.trim(), 16).ok()?;
        buffer.drain(..line_end + 2);
        if body.len() + size > MAX_BODY {
            return None;
        }
        while buffer.len() < size + 2 {
            let n = stream.read(&mut chunk).await.ok()?;
            if n == 0 {
                return None;
            }
            buffer.extend_from_slice(&chunk[..n]);
        }
        if size == 0 {
            // Fin : en-têtes de fin ignorés jusqu'à la ligne vide.
            while find(buffer, b"\r\n").is_some_and(|end| end > 0) {
                let end = find(buffer, b"\r\n")?;
                buffer.drain(..end + 2);
            }
            buffer.drain(..2.min(buffer.len()));
            return Some(body);
        }
        body.extend(buffer.drain(..size));
        buffer.drain(..2);
    }
}

fn encode(reply: &Reply, close: bool) -> Vec<u8> {
    let mut head = format!("HTTP/1.1 {}\r\n", status_line(reply.status));
    for (name, value) in &reply.headers {
        if name.eq_ignore_ascii_case("content-length") || name.eq_ignore_ascii_case("connection") {
            continue;
        }
        head.push_str(&format!("{name}: {value}\r\n"));
    }
    head.push_str(&format!("Content-Length: {}\r\n", reply.body.len()));
    head.push_str("Server: Arnod (mock)\r\n");
    if close {
        head.push_str("Connection: close\r\n");
    }
    head.push_str("\r\n");
    let mut bytes = head.into_bytes();
    bytes.extend_from_slice(reply.body.as_bytes());
    bytes
}
