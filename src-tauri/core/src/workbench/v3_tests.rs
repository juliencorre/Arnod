//! Connexions WebSocket jouées contre un serveur local (`docs/plan-v3.md`, lot C, R7, R8,
//! WS1 à WS4).

use std::time::Duration;

use super::*;
use crate::environment::Variable;
use crate::opencollection::ROOT_FILE;
use crate::request::file;
use crate::request::model::{Assertion, Extraction, Operator, Origin, Protocol, Scalar};
use crate::secrets::MemorySecretStore;
use crate::websocket::{store as ws_store, testserver};

struct Fixture {
    _dir: tempfile::TempDir,
    ctx: ProjectCtx,
    bench: Arc<Workbench>,
}

fn fixture(port: u16) -> Fixture {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("projet");
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join(ROOT_FILE),
        "opencollection: 1.0.0\ninfo:\n  name: Boutique\n",
    )
    .unwrap();
    environment::init(&root).unwrap();
    let f = Fixture {
        ctx: ProjectCtx {
            id: Uuid::new_v4(),
            root,
            data_dir: dir.path().join("data"),
        },
        bench: Arc::new(Workbench::new(Arc::new(MemorySecretStore::default()))),
        _dir: dir,
    };
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.variables = vec![
        Variable {
            name: "baseUrl".into(),
            value: format!("http://127.0.0.1:{port}"),
        },
        Variable {
            name: "wsBase".into(),
            value: format!("ws://127.0.0.1:{port}"),
        },
        Variable {
            name: "orderId".into(),
            value: "o-1".into(),
        },
        Variable {
            name: "event".into(),
            value: "order.paid".into(),
        },
    ];
    f.bench
        .save_environment(&f.ctx, &env, Some("Local"))
        .unwrap();
    f
}

fn paid() -> Assertion {
    Assertion {
        id: ws_store::WAIT_ID.into(),
        target: "body.event".into(),
        operator: Operator::Equals,
        value: Some(Scalar::Text("{{event}}".into())),
        origin: Origin::Manual,
        enabled: true,
    }
}

/// Connexion « Suivre le paiement » (4.5-c) dans `folder`, enregistrée comme par l'éditeur.
fn follow_payment(f: &Fixture, folder: &str, timeout_ms: u64) -> String {
    let path = tree::create_request_as(
        &f.ctx.root,
        folder,
        Some("Suivre le paiement"),
        Protocol::Websocket,
    )
    .unwrap();
    let full = tree::resolve(&f.ctx.root, &path).unwrap();
    let mut request = file::read(&full).unwrap();
    request.url = "{{wsBase}}/events".into();
    request.websocket.message = r#"{"subscribe":"{{orderId}}"}"#.into();
    request.websocket.wait = Some(paid());
    request.websocket.timeout_ms = timeout_ms;
    request.extractions.push(Extraction {
        name: "paidAt".into(),
        source: "body.paidAt".into(),
        enabled: true,
        scope: Default::default(),
    });
    file::write(&full, &request).unwrap();
    ws_store::save(&f.ctx.root, &path, &request).unwrap();
    path
}

fn read(f: &Fixture, path: &str) -> Request {
    let mut request = file::read(&tree::resolve(&f.ctx.root, path).unwrap()).unwrap();
    ws_store::merge(&f.ctx.root, path, &mut request);
    request
}

#[tokio::test]
async fn ws1_ws2_connexion_message_attente_et_extraction() {
    let server = testserver::start(true).await;
    let f = fixture(server.port);
    let path = follow_payment(&f, "", 2_000);
    let request = read(&f, &path);
    assert_eq!(request.protocol, Protocol::Websocket);
    assert!(
        request.websocket.wait.is_some(),
        "attente relue de extensions.arnod"
    );
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    assert!(outcome.passed, "{:?}", outcome.assertions);
    assert_eq!(outcome.response.status, 101);
    let transcript = outcome.response.websocket.as_ref().unwrap();
    assert_eq!(transcript.messages.len(), 3);
    assert!(transcript.messages[0].outgoing);
    assert_eq!(transcript.matched, Some(2));
    assert!(transcript.closed);
    assert!(outcome.response.body.contains("order.paid"));
    let wait = &outcome.assertions[0];
    assert_eq!(wait.id, ws_store::WAIT_ID);
    assert!(wait.passed);
    assert_eq!(
        server.seen.messages.lock().unwrap().as_slice(),
        [r#"{"subscribe":"o-1"}"#]
    );
    let sent = outcome.sent.unwrap();
    assert!(
        sent.extracted
            .iter()
            .any(|e| e.name == "paidAt" && e.value.as_deref() == Some("2026-12-08T11:42:05Z"))
    );
}

#[tokio::test]
async fn ws3_attente_depassee_en_echec_explique() {
    let server = testserver::start(false).await;
    let f = fixture(server.port);
    let path = follow_payment(&f, "", 300);
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", read(&f, &path), false)
        .await
        .unwrap();
    assert!(!outcome.passed);
    let wait = &outcome.assertions[0];
    assert!(!wait.passed);
    let message = wait.message.as_deref().unwrap();
    assert!(
        message.contains("order.paid") && message.contains("0,3 s"),
        "{message}"
    );
    assert!(outcome.response.websocket.as_ref().unwrap().timed_out);
}

#[tokio::test]
async fn r7_adresse_hors_ws_refusee() {
    let server = testserver::start(true).await;
    let f = fixture(server.port);
    let path = follow_payment(&f, "", 300);
    let mut request = read(&f, &path);
    request.url = "{{baseUrl}}/events".into();
    let error = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap_err();
    assert!(error.message.contains("ws://"), "{}", error.message);
}

#[tokio::test]
async fn r8_dans_un_test_la_connexion_ecoute_pendant_l_etape_suivante() {
    let server = testserver::start(false).await;
    let f = fixture(server.port);
    tree::create_folder(&f.ctx.root, "", "Paiement").unwrap();
    let follow = follow_payment(&f, "Paiement", 3_000);
    let full = tree::resolve(&f.ctx.root, &follow).unwrap();
    let mut request = file::read(&full).unwrap();
    request.seq = Some(1.0);
    file::write(&full, &request).unwrap();
    // Étape 2 : déclenche le paiement, que la connexion de l'étape 1 attend.
    let pay = tree::create_request(&f.ctx.root, "Paiement", Some("Payer")).unwrap();
    let full = tree::resolve(&f.ctx.root, &pay).unwrap();
    let mut request = file::read(&full).unwrap();
    request.url = "{{baseUrl}}/pay".into();
    request.method = crate::request::model::Method::Post;
    request.seq = Some(2.0);
    file::write(&full, &request).unwrap();
    let started = f
        .bench
        .start_run(&f.ctx, "Paiement", "Local", None, false)
        .unwrap();
    let mut view = None;
    for _ in 0..300 {
        let current = f.bench.run_status(started.id).unwrap();
        if current.finished {
            view = Some(current);
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    let view = view.expect("run terminé");
    assert!(
        view.items.iter().all(|i| i.status == ItemStatus::Passed),
        "{:?}",
        view.items
    );
    assert_eq!(view.items.len(), 2);
}
