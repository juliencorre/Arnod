//! Nature gRPC (V6 lot F, NA4, R5) : le module `grpc.wasm` contre un vrai serveur HTTP/2 en
//! clair (crate `h2`, qui code ses en-têtes en HPACK avec Huffman et table dynamique). Le
//! serveur relit le message reçu avec son propre lecteur protobuf et rend une réponse codée à
//! la main, suivie des en-têtes de fin `grpc-status`.

use std::collections::BTreeMap;
use std::io::{Read, Write};
use std::net::TcpListener as StdListener;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;

use bytes::Bytes;

use super::run::{self, StepRunResult};
use super::{definition::Definition, find};

const BOUTIQUE: &str = r#"syntax = "proto3";
package boutique;

import "commun.proto";
import "google/protobuf/timestamp.proto";

// Stock de la boutique.
service Stock {
  rpc Reserve (ReserveRequest) returns (ReserveReply);
  rpc Watch (ReserveRequest) returns (stream ReserveReply);
}

message ReserveRequest {
  string sku = 1;
  int32 quantity = 2;
  repeated string tags = 3;
  map<string, int64> lots = 4;
  commun.Adresse adresse = 5;
}

message ReserveReply {
  enum State {
    UNKNOWN = 0;
    RESERVED = 1;
  }
  string reservation_id = 1;
  State state = 2;
  int64 total_cents = 3;
  repeated int32 slots = 4;
  google.protobuf.Timestamp at = 5;
}
"#;

const COMMUN: &str = r#"syntax = "proto3";
package commun;

message Adresse {
  string ville = 1;
}
"#;

fn grpc() -> Definition {
    find("grpc").expect("la nature gRPC s'essaie")
}

fn values(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
    let given: BTreeMap<String, String> = pairs
        .iter()
        .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
        .collect();
    super::values::normalize(&grpc(), &given).expect("valeurs valides")
}

fn project() -> tempfile::TempDir {
    let dir = tempfile::tempdir().expect("dossier temporaire");
    std::fs::create_dir_all(dir.path().join("protos")).expect("protos/");
    std::fs::write(dir.path().join("protos/boutique.proto"), BOUTIQUE).expect("écrit");
    std::fs::write(dir.path().join("protos/commun.proto"), COMMUN).expect("écrit");
    dir
}

// --- Protobuf lu et écrit indépendamment du module ---

fn varint(out: &mut Vec<u8>, mut v: u64) {
    while v >= 0x80 {
        out.push((v as u8) | 0x80);
        v >>= 7;
    }
    out.push(v as u8);
}

fn read_varint(data: &[u8], at: &mut usize) -> u64 {
    let mut v = 0u64;
    let mut shift = 0;
    loop {
        let b = data[*at];
        *at += 1;
        v |= u64::from(b & 0x7f) << shift;
        if b & 0x80 == 0 {
            return v;
        }
        shift += 7;
    }
}

/// Champs d'un message : (numéro, valeur entière ou octets).
#[derive(Debug, Clone, PartialEq, Eq)]
enum Wire {
    Int(u64),
    Bytes(Vec<u8>),
}

fn fields(data: &[u8]) -> Vec<(u64, Wire)> {
    let mut out = Vec::new();
    let mut at = 0;
    while at < data.len() {
        let key = read_varint(data, &mut at);
        let value = match key & 7 {
            0 => Wire::Int(read_varint(data, &mut at)),
            2 => {
                let n = usize::try_from(read_varint(data, &mut at)).expect("taille");
                let bytes = data[at..at + n].to_vec();
                at += n;
                Wire::Bytes(bytes)
            }
            other => panic!("type de champ {other} inattendu"),
        };
        out.push((key >> 3, value));
    }
    out
}

fn bytes_field(out: &mut Vec<u8>, number: u64, bytes: &[u8]) {
    varint(out, (number << 3) | 2);
    varint(out, bytes.len() as u64);
    out.extend_from_slice(bytes);
}

fn int_field(out: &mut Vec<u8>, number: u64, value: u64) {
    varint(out, number << 3);
    varint(out, value);
}

fn reply() -> Vec<u8> {
    let mut out = Vec::new();
    bytes_field(&mut out, 1, b"R-42");
    int_field(&mut out, 2, 1);
    int_field(&mut out, 3, 1_234_567_890_123);
    let mut packed = Vec::new();
    for v in [1u64, 2, 300] {
        varint(&mut packed, v);
    }
    bytes_field(&mut out, 4, &packed);
    let mut at = Vec::new();
    int_field(&mut at, 1, 1_700_000_000);
    bytes_field(&mut out, 5, &at);
    out
}

fn grpc_frame(message: &[u8]) -> Vec<u8> {
    let mut out = vec![0u8];
    out.extend_from_slice(&u32::try_from(message.len()).expect("taille").to_be_bytes());
    out.extend_from_slice(message);
    out
}

// --- Serveur HTTP/2 en clair ---

#[derive(Debug, Clone)]
struct Call {
    path: String,
    headers: Vec<(String, String)>,
    message: Vec<u8>,
}

enum Answer {
    Message(Vec<u8>),
    Status(u32, &'static str),
}

fn serve(answer: fn(&Call) -> Answer) -> (String, Arc<Mutex<Vec<Call>>>) {
    let calls: Arc<Mutex<Vec<Call>>> = Arc::default();
    let seen = Arc::clone(&calls);
    let listener = StdListener::bind("127.0.0.1:0").expect("port libre");
    listener.set_nonblocking(true).expect("non bloquant");
    let address = listener.local_addr().expect("adresse").to_string();
    thread::spawn(move || {
        let runtime = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()
            .expect("runtime");
        runtime.block_on(async move {
            let listener = tokio::net::TcpListener::from_std(listener).expect("écoute");
            loop {
                let Ok((socket, _)) = listener.accept().await else {
                    return;
                };
                let seen = Arc::clone(&seen);
                tokio::spawn(async move {
                    let Ok(mut conn) = h2::server::handshake(socket).await else {
                        return;
                    };
                    while let Some(Ok((request, respond))) = conn.accept().await {
                        let seen = Arc::clone(&seen);
                        tokio::spawn(handle(request, respond, seen, answer));
                    }
                });
            }
        });
    });
    (address, calls)
}

async fn handle(
    request: http::Request<h2::RecvStream>,
    mut respond: h2::server::SendResponse<Bytes>,
    seen: Arc<Mutex<Vec<Call>>>,
    answer: fn(&Call) -> Answer,
) {
    let path = request.uri().path().to_owned();
    let headers: Vec<(String, String)> = request
        .headers()
        .iter()
        .map(|(n, v)| (n.as_str().to_owned(), v.to_str().unwrap_or("").to_owned()))
        .collect();
    let mut body = request.into_body();
    let mut data = Vec::new();
    while let Some(chunk) = body.data().await {
        let Ok(chunk) = chunk else { return };
        let _ = body.flow_control().release_capacity(chunk.len());
        data.extend_from_slice(&chunk);
    }
    // Préfixe gRPC : compression (0) et longueur sur 4 octets.
    let message = if data.len() >= 5 {
        data[5..].to_vec()
    } else {
        Vec::new()
    };
    let call = Call {
        path,
        headers,
        message,
    };
    seen.lock().expect("verrou").push(call.clone());
    let response = http::Response::builder()
        .status(200)
        .header("content-type", "application/grpc")
        .body(())
        .expect("réponse");
    let Ok(mut send) = respond.send_response(response, false) else {
        return;
    };
    let mut trailers = http::HeaderMap::new();
    match answer(&call) {
        Answer::Message(bytes) => {
            let _ = send.send_data(Bytes::from(grpc_frame(&bytes)), false);
            trailers.insert("grpc-status", http::HeaderValue::from_static("0"));
        }
        Answer::Status(code, message) => {
            trailers.insert(
                "grpc-status",
                http::HeaderValue::from_str(&code.to_string()).expect("code"),
            );
            trailers.insert("grpc-message", http::HeaderValue::from_static(message));
        }
    }
    let _ = send.send_trailers(trailers);
}

fn answer_reserve(call: &Call) -> Answer {
    if call.path == "/boutique.Stock/Reserve" {
        Answer::Message(reply())
    } else {
        Answer::Status(12, "méthode inconnue")
    }
}

fn play(base: &Path, address: &str, pairs: &[(&str, &str)]) -> StepRunResult {
    run::execute_in(&grpc(), &format!("grpc://{address}"), &values(pairs), base)
}

#[test]
fn un_appel_unaire_envoie_le_message_et_lit_la_reponse() {
    let dir = project();
    let (address, calls) = serve(answer_reserve);
    let result = play(
        dir.path(),
        &address,
        &[
            ("proto", "protos/boutique.proto"),
            ("method", "boutique.Stock/Reserve"),
            (
                "message",
                r#"{ "sku": "A-1", "quantity": 2, "tags": ["promo"], "lots": { "L1": "5" }, "adresse": { "ville": "Lyon" } }"#,
            ),
            (
                "metadata",
                "Authorization: Bearer jeton-de-test\nx-trace: 7",
            ),
            ("timeout", "5 s"),
        ],
    );
    assert!(result.ok, "{result:?}");
    let summary = result.summary.clone();
    assert!(summary.starts_with("OK · ReserveReply · "), "{summary}");
    let output = result.output.clone().expect("réponse en JSON");
    let json: serde_json::Value = serde_json::from_str(&output).expect("JSON");
    assert_eq!(
        json,
        serde_json::json!({
            "reservationId": "R-42",
            "state": "RESERVED",
            "totalCents": "1234567890123",
            "slots": [1, 2, 300],
            "at": { "seconds": "1700000000" }
        })
    );

    let calls = calls.lock().expect("verrou");
    assert_eq!(calls.len(), 1);
    let call = &calls[0];
    assert_eq!(call.path, "/boutique.Stock/Reserve");
    let header = |name: &str| {
        call.headers
            .iter()
            .find(|(n, _)| n == name)
            .map(|(_, v)| v.as_str())
    };
    assert_eq!(header("content-type"), Some("application/grpc"));
    assert_eq!(header("te"), Some("trailers"));
    assert_eq!(header("grpc-timeout"), Some("5000m"));
    assert_eq!(header("authorization"), Some("Bearer jeton-de-test"));
    assert_eq!(header("x-trace"), Some("7"));

    let mut lot = Vec::new();
    bytes_field(&mut lot, 1, b"L1");
    int_field(&mut lot, 2, 5);
    let mut adresse = Vec::new();
    bytes_field(&mut adresse, 1, b"Lyon");
    // Dans l'ordre des numéros de champ, comme les sérialiseurs de référence.
    let expected = vec![
        (1, Wire::Bytes(b"A-1".to_vec())),
        (2, Wire::Int(2)),
        (3, Wire::Bytes(b"promo".to_vec())),
        (4, Wire::Bytes(lot)),
        (5, Wire::Bytes(adresse)),
    ];
    assert_eq!(fields(&call.message), expected);
}

#[test]
fn un_statut_grpc_en_echec_est_explique() {
    let dir = project();
    let (address, _) = serve(|_| Answer::Status(5, "r%C3%A9servation absente"));
    let result = play(
        dir.path(),
        &address,
        &[
            ("proto", "protos/boutique.proto"),
            ("method", "Stock/Reserve"),
            ("message", r#"{ "sku": "B-2" }"#),
        ],
    );
    assert!(!result.ok);
    assert_eq!(result.code.as_deref(), Some("NOT_FOUND (5)"));
    assert_eq!(
        result.message.as_deref(),
        Some("NOT_FOUND (5) : réservation absente.")
    );
}

#[test]
fn plusieurs_appels_au_meme_serveur_reussissent() {
    // Chaque appel ouvre sa connexion : la table dynamique HPACK repart de zéro.
    let dir = project();
    let (address, calls) = serve(answer_reserve);
    for _ in 0..3 {
        let result = play(
            dir.path(),
            &address,
            &[("proto", "protos/boutique.proto"), ("method", "Reserve")],
        );
        assert!(result.ok, "{result:?}");
    }
    assert_eq!(calls.lock().expect("verrou").len(), 3);
}

#[test]
fn une_methode_inconnue_ou_en_flux_est_refusee_avant_tout_envoi() {
    let dir = project();
    let (address, calls) = serve(answer_reserve);
    let unknown = play(
        dir.path(),
        &address,
        &[
            ("proto", "protos/boutique.proto"),
            ("method", "Stock/Annuler"),
        ],
    );
    assert!(!unknown.ok);
    assert!(
        unknown.message.as_deref().unwrap_or("").contains("Annuler"),
        "{unknown:?}"
    );
    let stream = play(
        dir.path(),
        &address,
        &[
            ("proto", "protos/boutique.proto"),
            ("method", "Stock/Watch"),
        ],
    );
    assert!(!stream.ok);
    assert!(
        stream.message.as_deref().unwrap_or("").contains("en flux"),
        "{stream:?}"
    );
    assert!(calls.lock().expect("verrou").is_empty());
}

#[test]
fn un_message_qui_ne_suit_pas_le_contrat_est_refuse() {
    let dir = project();
    let (address, calls) = serve(answer_reserve);
    let result = play(
        dir.path(),
        &address,
        &[
            ("proto", "protos/boutique.proto"),
            ("method", "Stock/Reserve"),
            ("message", r#"{ "quantity": "beaucoup" }"#),
        ],
    );
    assert!(!result.ok);
    assert!(
        result
            .message
            .as_deref()
            .unwrap_or("")
            .starts_with("Message"),
        "{result:?}"
    );
    assert!(calls.lock().expect("verrou").is_empty());
}

#[test]
fn le_fichier_proto_est_lu_dans_le_projet_seulement() {
    let dir = project();
    let outside = tempfile::tempdir().expect("dossier");
    std::fs::write(outside.path().join("autre.proto"), BOUTIQUE).expect("écrit");
    let escape = format!(
        "../{}/autre.proto",
        outside.path().file_name().expect("nom").to_string_lossy()
    );
    let refused = play(
        dir.path(),
        "127.0.0.1:1",
        &[("proto", &escape), ("method", "Stock/Reserve")],
    );
    assert!(!refused.ok);
    assert!(
        refused
            .message
            .as_deref()
            .unwrap_or("")
            .contains("hors du projet"),
        "{refused:?}"
    );
    let missing = play(
        dir.path(),
        "127.0.0.1:1",
        &[
            ("proto", "protos/absent.proto"),
            ("method", "Stock/Reserve"),
        ],
    );
    assert!(!missing.ok);
    assert!(
        missing
            .message
            .as_deref()
            .unwrap_or("")
            .contains("introuvable"),
        "{missing:?}"
    );
    let none = play(dir.path(), "127.0.0.1:1", &[("method", "Stock/Reserve")]);
    assert!(!none.ok);
    assert!(
        none.message
            .as_deref()
            .unwrap_or("")
            .contains("Aucun fichier .proto"),
        "{none:?}"
    );
}

#[test]
fn les_imports_sont_lus_avec_le_fichier() {
    let dir = project();
    let files = super::files::collect(
        &grpc(),
        &values(&[("proto", "protos/boutique.proto")]),
        dir.path(),
    )
    .expect("lus");
    let names: Vec<&str> = files.keys().map(String::as_str).collect();
    // google/protobuf/timestamp.proto est fourni par le module.
    assert_eq!(names, ["commun.proto", "protos/boutique.proto"]);
    assert_eq!(
        super::files::imports("import public \"a.proto\";\nimport weak 'b.proto';\nimporter x;"),
        ["a.proto", "b.proto"]
    );
}

#[test]
fn seul_le_serveur_ecrit_est_joint() {
    let definition = grpc();
    assert_eq!(
        run::allowed(&definition, "grpc://stock.local", &BTreeMap::new()),
        ["stock.local:50051"]
    );
    assert_eq!(
        run::allowed(&definition, "127.0.0.1:7070", &BTreeMap::new()),
        ["127.0.0.1:7070"]
    );
}

#[test]
fn un_serveur_http1_ou_tls_est_explique() {
    let dir = project();
    let listener = StdListener::bind("127.0.0.1:0").expect("port libre");
    let address = listener.local_addr().expect("adresse").to_string();
    thread::spawn(move || {
        if let Ok((mut socket, _)) = listener.accept() {
            let mut buffer = [0u8; 1024];
            let _ = socket.read(&mut buffer);
            let _ = socket.write_all(
                b"HTTP/1.1 400 Bad Request\r\ncontent-length: 0\r\nconnection: close\r\n\r\n",
            );
        }
    });
    let http1 = play(
        dir.path(),
        &address,
        &[
            ("proto", "protos/boutique.proto"),
            ("method", "Stock/Reserve"),
        ],
    );
    assert!(!http1.ok);
    assert!(
        http1.message.as_deref().unwrap_or("").contains("HTTP/1"),
        "{http1:?}"
    );
    let tls = run::execute_in(
        &grpc(),
        "grpcs://stock.local",
        &values(&[("proto", "protos/boutique.proto"), ("method", "Reserve")]),
        dir.path(),
    );
    assert!(!tls.ok);
    assert!(
        tls.message.as_deref().unwrap_or("").contains("TLS"),
        "{tls:?}"
    );
}

#[test]
fn grpc_est_reconnu_a_l_accueil() {
    let detection = super::detect("grpc://stock-recette:50051").expect("reconnue");
    assert_eq!(detection.nature, "grpc");
    assert_eq!(detection.subject, "grpc://stock-recette:50051");
}

#[test]
fn le_module_embarque_a_son_empreinte() {
    assert!(run::available(&grpc()));
}
