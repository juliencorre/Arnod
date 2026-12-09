//! Serveur local des tests (WebSocket et HTTP sur le même port) : la poignée de main reçoit la
//! clé attendue ; sur `ws`, chaque message reçu est rangé, puis le serveur envoie
//! `order.created`, attend `POST /pay` (ou rien si `paid_at_once`) et envoie `order.paid`.

use std::sync::{Arc, Mutex};

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Notify;

use super::accept_of;
use super::frame::{Opcode, decode};

#[derive(Default)]
pub struct Seen {
    /// Messages reçus des clients.
    pub messages: Mutex<Vec<String>>,
    /// En-têtes de la dernière poignée de main.
    pub handshake: Mutex<String>,
}

pub struct TestServer {
    pub port: u16,
    pub seen: Arc<Seen>,
}

fn server_text(text: &str) -> Vec<u8> {
    let mut out = vec![0x81];
    let len = text.len();
    if len < 126 {
        out.push(u8::try_from(len).unwrap_or(0));
    } else {
        out.push(126);
        out.extend_from_slice(&u16::try_from(len).unwrap_or(0).to_be_bytes());
    }
    out.extend_from_slice(text.as_bytes());
    out
}

pub async fn start(paid_at_once: bool) -> TestServer {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("port");
    let port = listener.local_addr().expect("adresse").port();
    let seen = Arc::new(Seen::default());
    let paid = Arc::new(Notify::new());
    let shared = seen.clone();
    tokio::spawn(async move {
        loop {
            let Ok((stream, _)) = listener.accept().await else {
                break;
            };
            let seen = shared.clone();
            let paid = paid.clone();
            tokio::spawn(serve(stream, seen, paid, paid_at_once));
        }
    });
    TestServer { port, seen }
}

async fn serve(mut stream: TcpStream, seen: Arc<Seen>, paid: Arc<Notify>, at_once: bool) {
    let mut buffer = Vec::new();
    let mut chunk = [0u8; 4096];
    let head = loop {
        if let Some(end) = buffer.windows(4).position(|w| w == b"\r\n\r\n") {
            let head = String::from_utf8_lossy(&buffer[..end]).into_owned();
            buffer.drain(..end + 4);
            break head;
        }
        match stream.read(&mut chunk).await {
            Ok(0) | Err(_) => return,
            Ok(n) => buffer.extend_from_slice(&chunk[..n]),
        }
    };
    let key = head.lines().find_map(|l| {
        let (name, value) = l.split_once(':')?;
        name.eq_ignore_ascii_case("sec-websocket-key")
            .then(|| value.trim().to_owned())
    });
    let Some(key) = key else {
        // HTTP ordinaire : POST /pay libère le paiement.
        if head.starts_with("POST /pay") {
            paid.notify_waiters();
            paid.notify_one();
        }
        let _ = stream
            .write_all(b"HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: 11\r\nconnection: close\r\n\r\n{\"ok\":true}")
            .await;
        return;
    };
    *seen.handshake.lock().expect("verrou") = head.clone();
    let reply = format!(
        "HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: {}\r\n\r\n",
        accept_of(&key)
    );
    if stream.write_all(reply.as_bytes()).await.is_err() {
        return;
    }
    // Premier message du client, puis les événements.
    loop {
        if let Ok(Some((frame, used))) = decode(&buffer) {
            buffer.drain(..used);
            match frame.opcode {
                Opcode::Text => {
                    seen.messages
                        .lock()
                        .expect("verrou")
                        .push(String::from_utf8_lossy(&frame.payload).into_owned());
                    break;
                }
                Opcode::Close => {
                    let _ = stream.write_all(&[0x88, 0x02, 0x03, 0xe8]).await;
                    return;
                }
                _ => continue,
            }
        }
        match stream.read(&mut chunk).await {
            Ok(0) | Err(_) => return,
            Ok(n) => buffer.extend_from_slice(&chunk[..n]),
        }
    }
    let _ = stream
        .write_all(&server_text(r#"{"event":"order.created","id":"o-1"}"#))
        .await;
    if !at_once {
        paid.notified().await;
    }
    let _ = stream
        .write_all(&server_text(
            r#"{"event":"order.paid","id":"o-1","paidAt":"2026-12-08T11:42:05Z"}"#,
        ))
        .await;
    // Fermeture du client : on répond.
    loop {
        if let Ok(Some((frame, used))) = decode(&buffer) {
            buffer.drain(..used);
            if frame.opcode == Opcode::Close {
                let _ = stream.write_all(&[0x88, 0x02, 0x03, 0xe8]).await;
                return;
            }
            continue;
        }
        match stream.read(&mut chunk).await {
            Ok(0) | Err(_) => return,
            Ok(n) => buffer.extend_from_slice(&chunk[..n]),
        }
    }
}
