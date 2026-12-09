//! Connexion WebSocket sur un faux serveur (`tokio::io::duplex`) : trames du serveur écrites à
//! la main, non masquées.

use super::*;
use crate::request::model::{Operator, Origin, Scalar};

fn server_text(text: &str) -> Vec<u8> {
    let mut out = vec![0x81];
    assert!(text.len() < 126);
    out.push(text.len() as u8);
    out.extend_from_slice(text.as_bytes());
    out
}

fn paid() -> Assertion {
    Assertion {
        id: "attente".to_owned(),
        target: "body.event".to_owned(),
        operator: Operator::Equals,
        value: Some(Scalar::Text("order.paid".to_owned())),
        origin: Origin::Manual,
        enabled: true,
    }
}

/// Lit une trame masquée du client ; `buffer` garde ce qui suit.
async fn client_frame(side: &mut tokio::io::DuplexStream, buffer: &mut Vec<u8>) -> frame::Frame {
    let mut chunk = [0u8; 1024];
    loop {
        if let Some((frame, used)) = decode(buffer).unwrap() {
            buffer.drain(..used);
            return frame;
        }
        let n = side.read(&mut chunk).await.unwrap();
        assert!(n > 0, "le client a fermé");
        buffer.extend_from_slice(&chunk[..n]);
    }
}

#[test]
fn r7_poignee_de_main_et_adresses() {
    // Exemple de la RFC 6455, § 1.3.
    assert_eq!(
        accept_of("dGhlIHNhbXBsZSBub25jZQ=="),
        "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
    );
    assert_eq!(http_url("wss://h/events").unwrap(), "https://h/events");
    assert_eq!(http_url("WS://h:8080/x").unwrap(), "http://h:8080/x");
    assert!(http_url("https://h").is_err());
    assert_eq!(handshake_key().len(), 24);
}

#[tokio::test]
async fn ws2_message_envoye_puis_message_attendu_puis_fermeture() {
    let (mut client, mut server) = tokio::io::duplex(64 * 1024);
    let serve = tokio::spawn(async move {
        let mut buf = Vec::new();
        let first = client_frame(&mut server, &mut buf).await;
        assert_eq!(first.payload, b"{\"subscribe\":\"order.1\"}");
        server
            .write_all(&server_text("{\"event\":\"subscribed\"}"))
            .await
            .unwrap();
        // Un ping : le client répond par un pong.
        server.write_all(&[0x89, 0x01, b'p']).await.unwrap();
        let pong = client_frame(&mut server, &mut buf).await;
        assert_eq!(pong.opcode, Opcode::Pong);
        server
            .write_all(&server_text(
                "{\"event\":\"order.paid\",\"paidAt\":\"2026-11-07\"}",
            ))
            .await
            .unwrap();
        let close = client_frame(&mut server, &mut buf).await;
        assert_eq!(close.opcode, Opcode::Close);
        server.write_all(&[0x88, 0x02, 0x03, 0xE8]).await.unwrap();
    });
    let spec = WebsocketSpec::default();
    let wait = paid();
    let transcript = converse(
        &mut client,
        &spec,
        "{\"subscribe\":\"order.1\"}",
        Some(&wait),
        &Cancel::new(),
    )
    .await
    .unwrap();
    serve.await.unwrap();
    assert_eq!(transcript.messages.len(), 3);
    assert!(transcript.messages[0].outgoing);
    assert_eq!(transcript.matched, Some(2));
    assert!(transcript.closed);
    assert!(!transcript.timed_out);
    assert!(transcript.body().contains("paidAt"));
}

#[tokio::test]
async fn r7_l_attente_echoue_au_delai_avec_les_messages_recus() {
    let (mut client, mut server) = tokio::io::duplex(64 * 1024);
    let serve = tokio::spawn(async move {
        server
            .write_all(&server_text("{\"event\":\"subscribed\"}"))
            .await
            .unwrap();
        // Message fragmenté : « {"event": » puis « "autre"} ».
        server.write_all(&[0x01, 0x09]).await.unwrap();
        server.write_all(b"{\"event\":").await.unwrap();
        server.write_all(&[0x80, 0x08]).await.unwrap();
        server.write_all(b"\"autre\"}").await.unwrap();
        tokio::time::sleep(Duration::from_millis(600)).await;
        drop(server);
    });
    let spec = WebsocketSpec {
        timeout_ms: 300,
        ..WebsocketSpec::default()
    };
    let wait = paid();
    let transcript = converse(&mut client, &spec, "", Some(&wait), &Cancel::new())
        .await
        .unwrap();
    serve.await.unwrap();
    assert!(transcript.timed_out);
    assert_eq!(transcript.matched, None);
    assert_eq!(transcript.received(), 2);
    assert_eq!(transcript.messages[1].data, "{\"event\":\"autre\"}");
    assert_eq!(
        wait_failure(&wait, &transcript, 300),
        "Aucun message où event égal à \"order.paid\" en 0,3 s (2 reçus)."
    );
}

#[tokio::test]
async fn ws2_sans_attente_la_connexion_se_ferme_apres_le_message() {
    let (mut client, mut server) = tokio::io::duplex(64 * 1024);
    let serve = tokio::spawn(async move {
        let mut buf = Vec::new();
        let first = client_frame(&mut server, &mut buf).await;
        assert_eq!(first.payload, b"ping");
        let close = client_frame(&mut server, &mut buf).await;
        assert_eq!(close.opcode, Opcode::Close);
    });
    let transcript = converse(
        &mut client,
        &WebsocketSpec::default(),
        "ping",
        None,
        &Cancel::new(),
    )
    .await
    .unwrap();
    serve.await.unwrap();
    assert!(transcript.closed);
    assert_eq!(transcript.messages.len(), 1);
}

#[tokio::test]
async fn ws3_fermeture_par_le_serveur_avant_le_message_attendu() {
    let (mut client, mut server) = tokio::io::duplex(64 * 1024);
    tokio::spawn(async move {
        server.write_all(&[0x88, 0x02, 0x03, 0xF1]).await.unwrap();
        tokio::time::sleep(Duration::from_millis(200)).await;
    });
    let wait = paid();
    let transcript = converse(
        &mut client,
        &WebsocketSpec::default(),
        "",
        Some(&wait),
        &Cancel::new(),
    )
    .await
    .unwrap();
    assert_eq!(transcript.closed_by_server, Some(1009));
    assert!(!transcript.timed_out);
    assert!(wait_failure(&wait, &transcript, 5000).contains("avant la fermeture par le serveur"));
}
