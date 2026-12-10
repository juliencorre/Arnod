//! Requêtes SOAP jouées contre un serveur local (`docs/plan-v5.md`, lot A, R2, R3, R5, SO1 à
//! SO4).

use std::sync::Mutex;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use super::*;
use crate::environment::Variable;
use crate::opencollection::ROOT_FILE;
use crate::request::file;
use crate::request::model::{Assertion, Extraction, Operator, Origin, Protocol, Scalar};
use crate::secrets::MemorySecretStore;

const SCORING: &str = include_str!("../contract/fixtures/scoring.wsdl");

const RESPONSE: &str = "<soap:Envelope xmlns:soap=\"http://schemas.xmlsoap.org/soap/envelope/\"><soap:Body><sc:CheckCreditResponse xmlns:sc=\"urn:exemple:scoring\"><sc:creditOk>true</sc:creditOk><sc:score>712</sc:score></sc:CheckCreditResponse></soap:Body></soap:Envelope>";

/// Requête reçue par le serveur : en-têtes (noms en minuscules) et corps.
#[derive(Default)]
struct Seen {
    headers: Vec<(String, String)>,
    body: String,
}

/// Serveur SOAP minimal : lit une requête, rend `RESPONSE`.
async fn start() -> (u16, Arc<Mutex<Seen>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let seen = Arc::new(Mutex::new(Seen::default()));
    let keep = seen.clone();
    tokio::spawn(async move {
        while let Ok((mut stream, _)) = listener.accept().await {
            let mut data = Vec::new();
            let mut chunk = [0u8; 8192];
            loop {
                let n = stream.read(&mut chunk).await.unwrap_or(0);
                if n == 0 {
                    break;
                }
                data.extend_from_slice(&chunk[..n]);
                let text = String::from_utf8_lossy(&data).into_owned();
                if let Some(end) = text.find("\r\n\r\n") {
                    let length = text[..end]
                        .lines()
                        .find_map(|l| {
                            let (name, value) = l.split_once(':')?;
                            name.eq_ignore_ascii_case("content-length")
                                .then(|| value.trim().parse::<usize>().ok())?
                        })
                        .unwrap_or(0);
                    if data.len() >= end + 4 + length {
                        let mut seen = keep.lock().unwrap();
                        seen.headers = text[..end]
                            .lines()
                            .skip(1)
                            .filter_map(|l| l.split_once(':'))
                            .map(|(n, v)| (n.to_ascii_lowercase(), v.trim().to_owned()))
                            .collect();
                        seen.body = text[end + 4..].to_owned();
                        break;
                    }
                }
            }
            let answer = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/xml; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{RESPONSE}",
                RESPONSE.len()
            );
            let _ = stream.write_all(answer.as_bytes()).await;
            let _ = stream.shutdown().await;
        }
    });
    (port, seen)
}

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
        "opencollection: 1.0.0\ninfo:\n  name: Crédit\n",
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
            name: "client".into(),
            value: "c-42".into(),
        },
    ];
    f.bench
        .save_environment(&f.ctx, &env, Some("Local"))
        .unwrap();
    f
}

/// Requête de l'opération CheckCredit, créée depuis le WSDL et relue comme par l'éditeur.
fn check_credit(f: &Fixture) -> (String, Request) {
    let contract = crate::contract::file::add(&f.ctx.root, SCORING).unwrap();
    let report =
        crate::contract::file::generate(&f.ctx.root, &contract, &["CheckCredit".into()], None)
            .unwrap();
    let path = report.created[0].clone();
    let mut request = file::read(&tree::resolve(&f.ctx.root, &path).unwrap()).unwrap();
    crate::soap::store::merge(&f.ctx.root, &path, &mut request);
    (path, request)
}

#[tokio::test]
async fn so3_so4_envoi_soap_en_tetes_assertions_et_extraction_xpath() {
    let (port, seen) = start().await;
    let f = fixture(port);
    let (_, mut request) = check_credit(&f);
    assert_eq!(request.protocol, Protocol::Soap);
    let envelope = request.body.content().replace(
        "<customerId>?</customerId>",
        "<customerId>{{client}}</customerId>",
    );
    request.body.variants[0].content = envelope;
    request.soap.addressing = true;
    request.assertions.push(Assertion {
        id: "ok".into(),
        target: "//creditOk".into(),
        operator: Operator::Equals,
        value: Some(Scalar::Bool(true)),
        origin: Origin::Manual,
        enabled: true,
    });
    request.extractions.push(Extraction {
        name: "score".into(),
        source: "//score".into(),
        enabled: true,
        scope: Default::default(),
    });
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    assert!(outcome.passed, "{:?}", outcome.assertions);
    assert!(
        outcome
            .assertions
            .iter()
            .any(|a| a.target == "//Fault" && a.passed),
        "SOAP Fault absent"
    );
    let sent = outcome.sent.unwrap();
    assert!(
        sent.extracted
            .iter()
            .any(|e| e.name == "score" && e.value.as_deref() == Some("712"))
    );
    let seen = seen.lock().unwrap();
    let header = |name: &str| {
        seen.headers
            .iter()
            .find(|(n, _)| n == name)
            .map(|(_, v)| v.clone())
    };
    assert_eq!(
        header("content-type").as_deref(),
        Some("text/xml; charset=utf-8")
    );
    assert_eq!(
        header("soapaction").as_deref(),
        Some("\"urn:exemple:scoring#CheckCredit\"")
    );
    assert!(
        seen.body.contains("<customerId>c-42</customerId>"),
        "{}",
        seen.body
    );
    assert!(
        seen.body
            .contains("<wsa:Action xmlns:wsa=\"http://www.w3.org/2005/08/addressing\">urn:exemple:scoring#CheckCredit</wsa:Action>"),
        "{}",
        seen.body
    );
    assert!(seen.body.contains("<wsa:MessageID"));
    assert!(
        seen.body
            .contains(&format!("http://127.0.0.1:{port}/ws/scoring</wsa:To>"))
    );
}

#[tokio::test]
async fn so5_etape_soap_d_un_test_jouee_par_le_run() {
    let (port, seen) = start().await;
    let f = fixture(port);
    let (path, _) = check_credit(&f);
    // Rangée dans un test : la description SOAP suit (`flow::store`, comme la commande).
    tree::create_folder(&f.ctx.root, "", "Crédit").unwrap();
    let moved = tree::move_to(&f.ctx.root, &path, "Crédit").unwrap();
    crate::flow::store::follow(&f.ctx.root, &path, &moved).unwrap();
    let started = f
        .bench
        .start_run(&f.ctx, "Crédit", "Local", None, false)
        .unwrap();
    let mut view = None;
    for _ in 0..300 {
        let current = f.bench.run_status(started.id).unwrap();
        if current.finished {
            view = Some(current);
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    let view = view.expect("run terminé");
    assert_eq!(view.items.len(), 1);
    assert_eq!(
        view.items[0].status,
        ItemStatus::Passed,
        "{:?}",
        view.items[0]
    );
    let seen = seen.lock().unwrap();
    assert!(seen.headers.iter().any(|(n, _)| n == "soapaction"));
}

#[tokio::test]
async fn ws1_ws_security_ajoute_a_l_enveloppe_mot_de_passe_masque_dans_envoye() {
    let (port, seen) = start().await;
    let f = fixture(port);
    let (_, mut request) = check_credit(&f);
    request.auth = crate::request::model::Auth {
        kind: crate::request::model::AuthKind::Wsse,
        username: "agence".into(),
        password: "pa55-agence".into(),
        ..Default::default()
    };
    request.soap.security.digest = false;
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    let sent = outcome.sent.unwrap();
    let shown = sent.body.unwrap_or_default();
    // R7 : « Envoyé » montre l'enveloppe complète, mot de passe masqué.
    assert!(shown.contains("<wsse:Security"), "{shown}");
    assert!(shown.contains("<wsu:Timestamp"), "{shown}");
    assert!(!shown.contains("pa55-agence"), "{shown}");
    let seen = seen.lock().unwrap();
    assert!(
        seen.body.contains("<wsse:Username>agence</wsse:Username>"),
        "{}",
        seen.body
    );
    assert!(
        seen.body
            .contains("#PasswordText\">pa55-agence</wsse:Password>")
    );
}

#[tokio::test]
async fn r8_signature_sans_certificat_pour_l_hote_arrete_l_envoi() {
    let (port, seen) = start().await;
    let f = fixture(port);
    let (_, mut request) = check_credit(&f);
    request.auth.kind = crate::request::model::AuthKind::Wsse;
    request.soap.security.sign = true;
    let error = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap_err();
    assert!(
        error.message.contains("certificat client"),
        "{}",
        error.message
    );
    assert!(seen.lock().unwrap().body.is_empty(), "rien n'est parti");
}

#[tokio::test]
async fn mk3_un_run_sur_local_demarre_le_mock_qui_dit_l_etape_a_l_origine() {
    let f = fixture(1);
    let (path, _) = check_credit(&f);
    let contract = crate::contract::file::list(&f.ctx.root)[0].path.clone();
    let port = std::net::TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port();
    crate::mock::create(
        &f.ctx.root,
        &crate::mock::MockCreate {
            name: "Scoring".into(),
            contract,
            port,
            environment: Some("Local".into()),
            variable: Some("baseUrl".into()),
        },
    )
    .unwrap();
    let mocks = crate::mock::Mocks::new();
    f.bench.set_mocks(mocks.clone());
    tree::create_folder(&f.ctx.root, "", "Crédit").unwrap();
    let moved = tree::move_to(&f.ctx.root, &path, "Crédit").unwrap();
    crate::flow::store::follow(&f.ctx.root, &path, &moved).unwrap();
    let started = f
        .bench
        .start_run(&f.ctx, "Crédit", "Local", None, false)
        .unwrap();
    let mut view = None;
    for _ in 0..300 {
        let current = f.bench.run_status(started.id).unwrap();
        if current.finished {
            view = Some(current);
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    let view = view.expect("run terminé");
    assert_eq!(
        view.items[0].status,
        ItemStatus::Passed,
        "{:?}",
        view.items[0]
    );
    assert_eq!(mocks.running().len(), 1, "démarré par le run");
    let journal = mocks.journal(f.ctx.id, "Scoring");
    assert_eq!(journal.len(), 1);
    assert_eq!(journal[0].endpoint.as_deref(), Some("CheckCredit"));
    assert_eq!(
        journal[0].origin.as_deref(),
        Some(view.items[0].name.as_str())
    );
    mocks.stop_all();
}
