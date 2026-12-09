//! Client DevTools (CDP) synchrone sur un WebSocket local : poignée de main écrite à la main,
//! trames de `websocket::frame`. Les événements reçus en attendant une réponse sont gardés.

use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::websocket::frame::{self, Opcode};

/// Client d'une page.
pub struct Cdp {
    stream: TcpStream,
    buffer: Vec<u8>,
    next: u64,
    /// Message en cours de réassemblage (trames de continuation).
    partial: Vec<u8>,
    /// Événements reçus (`method`, `params`), dans l'ordre.
    pub events: Vec<Value>,
}

/// `ws://hôte:port/chemin` → (hôte, port, chemin).
fn split(url: &str) -> Result<(String, u16, String), String> {
    let rest = url
        .strip_prefix("ws://")
        .ok_or_else(|| format!("Adresse DevTools inattendue : {url}."))?;
    let (authority, path) = rest.split_once('/').unwrap_or((rest, ""));
    let (host, port) = authority
        .rsplit_once(':')
        .ok_or_else(|| format!("Adresse DevTools sans port : {url}."))?;
    let port = port
        .parse()
        .map_err(|_| format!("Port DevTools illisible : {url}."))?;
    Ok((host.to_owned(), port, format!("/{path}")))
}

impl Cdp {
    pub fn connect(url: &str) -> Result<Self, String> {
        let (host, port, path) = split(url)?;
        let mut stream = TcpStream::connect((host.as_str(), port))
            .map_err(|e| format!("DevTools injoignable : {e}."))?;
        stream
            .set_read_timeout(Some(Duration::from_secs(10)))
            .map_err(|e| e.to_string())?;
        write!(
            stream,
            "GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\n\
             Connection: Upgrade\r\nSec-WebSocket-Key: YXJub2QtZGV2dG9vbHMtMQ==\r\n\
             Sec-WebSocket-Version: 13\r\n\r\n"
        )
        .map_err(|e| e.to_string())?;
        let mut buffer = Vec::new();
        let mut chunk = [0u8; 4096];
        let head_end = loop {
            if let Some(at) = buffer.windows(4).position(|w| w == b"\r\n\r\n") {
                break at + 4;
            }
            let read = stream.read(&mut chunk).map_err(|e| e.to_string())?;
            if read == 0 {
                return Err("DevTools a fermé la connexion.".to_owned());
            }
            buffer.extend_from_slice(&chunk[..read]);
        };
        let head = String::from_utf8_lossy(&buffer[..head_end]).into_owned();
        if !head.starts_with("HTTP/1.1 101") {
            return Err(format!(
                "DevTools refuse la connexion : {}",
                head.lines().next().unwrap_or("")
            ));
        }
        let rest = buffer.split_off(head_end);
        Ok(Self {
            stream,
            buffer: rest,
            next: 0,
            partial: Vec::new(),
            events: Vec::new(),
        })
    }

    fn send(&mut self, text: &str) -> Result<(), String> {
        let n = self.next.to_le_bytes();
        let mask = [n[0] ^ 0x5a, n[1] ^ 0xc3, 0x17, 0x9e];
        let bytes = frame::encode(Opcode::Text, text.as_bytes(), mask);
        self.stream.write_all(&bytes).map_err(|e| e.to_string())
    }

    /// Prochain message texte, avant `deadline`.
    fn receive(&mut self, deadline: Instant) -> Result<Value, String> {
        self.receive_until(deadline)?
            .ok_or_else(|| "Le navigateur ne répond plus.".to_owned())
    }

    /// Prochain événement (`method`, `params`) : un gardé, sinon le prochain reçu avant
    /// `timeout` ; `None` si rien n'est arrivé.
    pub fn next_event(&mut self, timeout: Duration) -> Result<Option<Value>, String> {
        if !self.events.is_empty() {
            return Ok(Some(self.events.remove(0)));
        }
        let deadline = Instant::now() + timeout;
        loop {
            match self.receive_until(deadline)? {
                Some(message) if message.get("method").is_some() => return Ok(Some(message)),
                Some(_) => {}
                None => return Ok(None),
            }
        }
    }

    /// Prochain message texte, ou `None` à `deadline`.
    fn receive_until(&mut self, deadline: Instant) -> Result<Option<Value>, String> {
        let mut chunk = vec![0u8; 64 * 1024];
        loop {
            if let Some((frame, used)) = frame::decode(&self.buffer)? {
                self.buffer.drain(..used);
                match frame.opcode {
                    Opcode::Text | Opcode::Binary | Opcode::Continuation => {
                        self.partial.extend_from_slice(&frame.payload);
                        if frame.fin {
                            let message = std::mem::take(&mut self.partial);
                            return serde_json::from_slice(&message)
                                .map(Some)
                                .map_err(|e| format!("Message DevTools illisible : {e}."));
                        }
                    }
                    Opcode::Ping => {
                        let pong = frame::encode(Opcode::Pong, &frame.payload, [1, 2, 3, 4]);
                        self.stream.write_all(&pong).map_err(|e| e.to_string())?;
                    }
                    Opcode::Close => return Err("Le navigateur a fermé la page.".to_owned()),
                    Opcode::Pong => {}
                }
                continue;
            }
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Ok(None);
            }
            self.stream
                .set_read_timeout(Some(left.max(Duration::from_millis(10))))
                .map_err(|e| e.to_string())?;
            match self.stream.read(&mut chunk) {
                Ok(0) => return Err("Le navigateur a fermé la connexion.".to_owned()),
                Ok(read) => self.buffer.extend_from_slice(&chunk[..read]),
                Err(e)
                    if matches!(
                        e.kind(),
                        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                    ) => {}
                Err(e) => return Err(e.to_string()),
            }
        }
    }

    /// Appelle `method` et rend son résultat ; une erreur du protocole revient en texte.
    pub fn call(
        &mut self,
        method: &str,
        params: Value,
        timeout: Duration,
    ) -> Result<Value, String> {
        self.next += 1;
        let id = self.next;
        self.send(&json!({ "id": id, "method": method, "params": params }).to_string())?;
        let deadline = Instant::now() + timeout;
        loop {
            let message = self.receive(deadline)?;
            if message["id"].as_u64() == Some(id) {
                if let Some(error) = message.get("error") {
                    return Err(error["message"]
                        .as_str()
                        .unwrap_or("erreur DevTools")
                        .to_owned());
                }
                return Ok(message["result"].clone());
            }
            if message.get("method").is_some() {
                self.events.push(message);
            }
        }
    }

    /// Évalue `expression` dans la page et rend sa valeur ; une exception revient en texte.
    pub fn evaluate(&mut self, expression: &str, timeout: Duration) -> Result<Value, String> {
        let result = self.call(
            "Runtime.evaluate",
            json!({ "expression": expression, "returnByValue": true, "awaitPromise": true }),
            timeout,
        )?;
        if let Some(exception) = result.get("exceptionDetails") {
            let text = exception["exception"]["description"]
                .as_str()
                .or_else(|| exception["text"].as_str())
                .unwrap_or("exception");
            return Err(text.lines().next().unwrap_or(text).to_owned());
        }
        Ok(result["result"]["value"].clone())
    }
}

#[cfg(test)]
mod tests {
    use super::split;

    #[test]
    fn adresse_devtools_decoupee() {
        assert_eq!(
            split("ws://127.0.0.1:9222/devtools/page/AB").unwrap(),
            ("127.0.0.1".to_owned(), 9222, "/devtools/page/AB".to_owned())
        );
        assert!(split("http://x").is_err());
    }
}
