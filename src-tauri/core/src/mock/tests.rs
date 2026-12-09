//! Mocks (lot D) : rapprochement, règles, 404, serveur réel, création et démarrage par un run.

use std::sync::{Arc, Mutex};

use uuid::Uuid;

use super::respond::{Incoming, respond, simulate};
use super::*;
use crate::contract::parse::load;
use crate::environment::{Environment, Variable};

const CONTRACT: &str = include_str!("fixtures/api-paiements.yaml");

fn incoming(method: &str, path: &str, body: &str) -> Incoming {
    Incoming {
        method: method.to_owned(),
        path: path.to_owned(),
        headers: vec![("Content-Type".to_owned(), "application/json".to_owned())],
        body: body.to_owned(),
    }
}

fn plafond() -> MockRule {
    MockRule {
        when: Check {
            target: "body.amount".to_owned(),
            operator: Operator::GreaterThan,
            value: Some(Scalar::Int(5000)),
        },
        status: 402,
        body: "{\"erreur\": \"plafond\"}".to_owned(),
        note: "Paiement refusé · plafond".to_owned(),
    }
}

fn sans_jeton() -> MockRule {
    MockRule {
        when: Check {
            target: "headers.Authorization".to_owned(),
            operator: Operator::IsUndefined,
            value: None,
        },
        status: 401,
        body: String::new(),
        note: "Non authentifié".to_owned(),
    }
}

fn spec_with_rules() -> MockSpec {
    let mut spec = MockSpec {
        contract: "contracts/api-paiements.yaml".to_owned(),
        port: 4010,
        ..MockSpec::default()
    };
    spec.endpoints.insert(
        "POST /payments".to_owned(),
        EndpointSpec {
            delay: 0,
            rules: vec![plafond(), sans_jeton()],
        },
    );
    spec
}

#[test]
fn mk1_l_exemple_du_contrat_repond_avec_les_champs_repris_de_l_appel() {
    let contract = load(CONTRACT).unwrap();
    let sim = simulate(&contract, &MockSpec::default());
    assert_eq!(sim.prefix, "/v1");
    assert_eq!(sim.endpoints.len(), 3);
    let mut call = incoming(
        "POST",
        "/v1/payments",
        "{\"orderId\":\"ord_1\",\"amount\":5000}",
    );
    call.headers
        .push(("Authorization".to_owned(), "Bearer abc".to_owned()));
    let out = respond(&sim, &call);
    assert_eq!(out.endpoint.as_deref(), Some("POST /payments"));
    assert_eq!(out.reply.status, 201);
    let body: serde_json::Value = serde_json::from_str(&out.reply.body).unwrap();
    assert_eq!(body["id"], "pay_9Xk1");
    assert_eq!(body["amount"], 5000, "amount repris de l'appel");
    assert!(
        out.reply
            .headers
            .iter()
            .any(|(n, v)| n == "Content-Type" && v == "application/json")
    );
    // Sans le chemin de base, et un chemin à paramètre.
    let out = respond(&sim, &incoming("GET", "/payments/pay_7Hq2", ""));
    assert_eq!(out.endpoint.as_deref(), Some("GET /payments/{id}"));
    assert_eq!(out.reply.status, 200);
    assert!(
        out.reply.body.contains("\"status\""),
        "schéma échantillonné"
    );
    let out = respond(
        &sim,
        &incoming("POST", "/v1/payments/pay_7Hq2/refund?x=1", ""),
    );
    assert_eq!(out.endpoint.as_deref(), Some("POST /payments/{id}/refund"));
}

#[test]
fn mk2_les_regles_s_appliquent_dans_l_ordre_sinon_l_exemple() {
    let contract = load(CONTRACT).unwrap();
    let sim = simulate(&contract, &spec_with_rules());
    let mut over = incoming("POST", "/v1/payments", "{\"amount\": 6000}");
    over.headers
        .push(("Authorization".to_owned(), "Bearer abc".to_owned()));
    let out = respond(&sim, &over);
    assert_eq!((out.reply.status, out.rule), (402, Some(1)));
    assert!(out.has_rules);

    let anonymous = incoming("POST", "/v1/payments", "{\"amount\": 10}");
    let out = respond(&sim, &anonymous);
    assert_eq!((out.reply.status, out.rule), (401, Some(2)));
    assert!(
        out.reply.headers.is_empty(),
        "corps vide : pas de Content-Type"
    );

    let mut limit = incoming("POST", "/v1/payments", "{\"amount\": 5000}");
    limit
        .headers
        .push(("Authorization".to_owned(), "Bearer abc".to_owned()));
    let out = respond(&sim, &limit);
    assert_eq!((out.reply.status, out.rule), (201, None));
    assert!(out.has_rules, "aucune règle ne s'est appliquée");
}

#[test]
fn r10_un_appel_sans_endpoint_recoit_un_404_qui_liste_les_endpoints() {
    let contract = load(CONTRACT).unwrap();
    let sim = simulate(&contract, &MockSpec::default());
    let out = respond(&sim, &incoming("GET", "/v1/payments/pay_7Hq2/receipt", ""));
    assert_eq!(out.reply.status, 404);
    assert_eq!(out.endpoint, None);
    let body: serde_json::Value = serde_json::from_str(&out.reply.body).unwrap();
    assert_eq!(body["erreur"], "Non simulé");
    assert_eq!(
        body["simulés"],
        serde_json::json!([
            "POST /v1/payments",
            "GET /v1/payments/{id}",
            "POST /v1/payments/{id}/refund"
        ])
    );
    let out = respond(&sim, &incoming("DELETE", "/v1/payments", ""));
    assert_eq!(out.reply.status, 404, "méthode non simulée");
}

#[test]
fn mk1_soap_l_action_choisit_l_operation_et_l_enveloppe_de_sortie_repond() {
    let wsdl = include_str!("../contract/fixtures/scoring.wsdl");
    let contract = load(wsdl).unwrap();
    let sim = simulate(&contract, &MockSpec::default());
    assert!(
        sim.endpoints.len() >= 2,
        "plusieurs opérations au même chemin"
    );
    let second = &sim.endpoints[1];
    let mut call = incoming("POST", &format!("{}{}", sim.prefix, second.path), "<x/>");
    call.headers.push((
        "SOAPAction".to_owned(),
        format!("\"{}\"", second.action.clone().unwrap_or_default()),
    ));
    let out = respond(&sim, &call);
    assert_eq!(out.endpoint.as_deref(), Some(second.key.as_str()));
    assert_eq!(out.reply.status, 200);
    assert!(out.reply.body.contains("Envelope"), "{}", out.reply.body);
    assert!(
        out.reply.body.contains(&format!("{}Response", second.key)),
        "{}",
        out.reply.body
    );
}

#[test]
fn rule_from_call_reprend_le_premier_champ_et_la_reponse() {
    let call = MockCall {
        id: 1,
        at: 0,
        method: "POST".to_owned(),
        path: "/v1/payments".to_owned(),
        endpoint: Some("POST /payments".to_owned()),
        rule: None,
        has_rules: false,
        status: 201,
        status_text: "201 Created".to_owned(),
        duration: 1,
        request_headers: Vec::new(),
        request_body: "{\"orderId\":\"ord_8F2kQ\",\"amount\":5000}".to_owned(),
        response_headers: Vec::new(),
        response_body: "{\"id\":\"pay\"}".to_owned(),
        origin: None,
    };
    let rule = rule_from_call(&call);
    assert_eq!(rule.when.target, "body.orderId");
    assert_eq!(rule.when.value, Some(Scalar::Text("ord_8F2kQ".to_owned())));
    assert_eq!(rule.status, 201);
    assert_eq!(rule.body, "{\"id\":\"pay\"}");
    let curl = curl_of(&call, 4010);
    assert!(curl.starts_with("curl -X POST 'http://localhost:4010/v1/payments'"));
    assert!(curl.contains("--data-raw '{\"orderId\""));
    assert_eq!(
        endpoint_path("/v1", "/v1/payments/pay_7Hq2/receipt?x=1"),
        "/payments/{id}/receipt"
    );
}

fn project() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(
        dir.path().join("opencollection.yml"),
        "opencollection: 1.0.0\ninfo:\n  name: Boutique\nextensions:\n  arnod:\n    version: 1\n    id: 6c1f4e0a-2b3c-4d5e-8f90-0a1b2c3d4e5f\n",
    )
    .unwrap();
    std::fs::create_dir_all(dir.path().join("contracts")).unwrap();
    std::fs::write(dir.path().join("contracts/api-paiements.yaml"), CONTRACT).unwrap();
    crate::environment::save(
        dir.path(),
        &Environment {
            name: "Local".to_owned(),
            color: "gray".to_owned(),
            protected: false,
            variables: vec![Variable {
                name: "paiementsUrl".to_owned(),
                value: "https://paiements.exemple.test/v1".to_owned(),
            }],
            locals: Vec::new(),
        },
        None,
    )
    .unwrap();
    dir
}

#[test]
fn mk1_creer_un_mock_l_ecrit_et_fait_pointer_l_environnement() {
    let dir = project();
    let root = dir.path();
    let proposal = proposal(root, "contracts/api-paiements.yaml", &[]).unwrap();
    assert_eq!(proposal.name, "Paiements");
    assert_eq!(proposal.contract_version, "1.3.0");
    assert_eq!(proposal.environment.as_deref(), Some("Local"));
    assert_eq!(proposal.endpoints.len(), 3);
    assert!(proposal.endpoints.iter().all(|e| e.example));
    assert!(proposal.port >= FIRST_PORT);
    let name = create(
        root,
        &MockCreate {
            name: proposal.name.clone(),
            contract: proposal.contract.clone(),
            port: 4321,
            environment: Some("Local".to_owned()),
            variable: Some("paiementsUrl".to_owned()),
        },
    )
    .unwrap();
    assert_eq!(name, "Paiements");
    let spec = store::get(root, "Paiements").unwrap();
    assert_eq!(spec.port, 4321);
    assert_eq!(spec.environment.as_deref(), Some("Local"));
    let local = crate::environment::list(root)
        .into_iter()
        .find(|e| e.name == "Local")
        .unwrap();
    assert_eq!(local.variables[0].value, "http://localhost:4321/v1");
    let mocks = Mocks::new();
    let views = mocks.views(Uuid::nil(), root);
    assert_eq!(views.len(), 1);
    assert_eq!(views[0].url, "http://localhost:4321/v1");
    assert_eq!(
        views[0].used_by,
        vec![MockUse {
            environment: "Local".to_owned(),
            variable: "paiementsUrl".to_owned()
        }]
    );
    assert!(!views[0].running);
    // Nom déjà pris.
    let again = create(
        root,
        &MockCreate {
            name: "paiements".to_owned(),
            contract: proposal.contract,
            port: 4322,
            environment: None,
            variable: None,
        },
    );
    assert_eq!(again.unwrap_err().kind, CommandErrorKind::NameTaken);
}

#[test]
fn mk2_ajouter_un_endpoint_au_contrat() {
    let dir = project();
    let root = dir.path();
    add_endpoint(
        root,
        "contracts/api-paiements.yaml",
        "GET",
        "/payments/{paymentId}/receipt",
        "",
    )
    .unwrap();
    let contract = contract_file::read(root, "contracts/api-paiements.yaml").unwrap();
    let added = contract
        .operation("GET /payments/{paymentId}/receipt")
        .unwrap();
    assert_eq!(added.summary.as_deref(), Some("Ajouté depuis le mock"));
    assert_eq!(contract.parameters(added).len(), 1);
    let twice = add_endpoint(
        root,
        "contracts/api-paiements.yaml",
        "get",
        "/payments/{paymentId}/receipt",
        "",
    );
    assert_eq!(twice.unwrap_err().kind, CommandErrorKind::NameTaken);
}

#[derive(Default)]
struct Recorder {
    calls: Mutex<Vec<MockCall>>,
    running: Mutex<Vec<usize>>,
}

impl MockListener for Recorder {
    fn running_changed(&self, running: &[RunningMock]) {
        self.running.lock().unwrap().push(running.len());
    }
    fn called(&self, _project: Uuid, _name: &str, call: &MockCall) {
        self.calls.lock().unwrap().push(call.clone());
    }
}

/// Port libre tiré par le système : les tests du serveur tournent en parallèle.
fn any_port() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port()
}

fn spec_on(port: u16) -> MockSpec {
    let mut spec = spec_with_rules();
    spec.port = port;
    spec.environment = Some("Local".to_owned());
    spec
}

#[tokio::test(flavor = "multi_thread")]
async fn r10_le_serveur_repond_tient_son_journal_et_s_arrete() {
    let dir = project();
    let root = dir.path().to_path_buf();
    let port = any_port();
    store::save(&root, "Paiements", Some(&spec_on(port))).unwrap();
    let mocks = Mocks::new();
    let recorder = Arc::new(Recorder::default());
    mocks.set_listener(recorder.clone());
    let project = Uuid::new_v4();
    mocks.start(project, &root, "Paiements").unwrap();
    assert_eq!(mocks.running().len(), 1);
    // Un second démarrage ne change rien ; un autre mock sur le même port est refusé.
    mocks.start(project, &root, "Paiements").unwrap();
    store::save(&root, "Doublon", Some(&spec_on(port))).unwrap();
    let taken = mocks.start(project, &root, "Doublon").unwrap_err();
    assert!(taken.message.contains("déjà pris"), "{}", taken.message);

    let url = format!("http://127.0.0.1:{port}/v1/payments");
    mocks.announce(
        &format!("http://localhost:{port}/v1/payments"),
        "POST",
        "Créer un paiement",
    );
    let client = reqwest::Client::new();
    let created = client
        .post(&url)
        .header("Authorization", "Bearer secret-123")
        .body("{\"amount\": 5000}")
        .send()
        .await
        .unwrap();
    assert_eq!(created.status().as_u16(), 201);
    let refused = client
        .post(&url)
        .header("Authorization", "Bearer secret-123")
        .body("{\"amount\": 9000}")
        .send()
        .await
        .unwrap();
    assert_eq!(refused.status().as_u16(), 402);
    let missing = client
        .get(format!("http://127.0.0.1:{port}/v1/payments/p1/receipt"))
        .send()
        .await
        .unwrap();
    assert_eq!(missing.status().as_u16(), 404);
    assert!(missing.text().await.unwrap().contains("POST /v1/payments"));

    let journal = mocks.journal(project, "Paiements");
    assert_eq!(journal.len(), 3);
    assert_eq!(journal[0].origin.as_deref(), Some("Créer un paiement"));
    assert_eq!(
        journal[0]
            .request_headers
            .iter()
            .find(|h| h.name.eq_ignore_ascii_case("authorization"))
            .unwrap()
            .value,
        "Bearer ••••"
    );
    assert_eq!(journal[1].rule, Some(1));
    assert_eq!(journal[1].origin, None);
    assert_eq!(journal[2].endpoint, None);
    assert_eq!(recorder.calls.lock().unwrap().len(), 3);
    let view = mocks.view(project, &root, "Paiements").unwrap();
    assert!(view.running);
    assert_eq!(view.calls, 3);
    assert_eq!(view.endpoints[0].calls, 2);

    // Une règle changée vaut tout de suite, sans redémarrer.
    let mut spec = spec_on(port);
    spec.endpoints.clear();
    store::save(&root, "Paiements", Some(&spec)).unwrap();
    mocks.reload(project, &root, "Paiements").unwrap();
    let again = client
        .post(&url)
        .header("Authorization", "Bearer secret-123")
        .body("{\"amount\": 9000}")
        .send()
        .await
        .unwrap();
    assert_eq!(again.status().as_u16(), 201);

    assert!(mocks.stop(project, "Paiements"));
    assert!(mocks.running().is_empty());
    assert_eq!(
        mocks.journal(project, "Paiements").len(),
        4,
        "journal gardé"
    );
    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    assert!(port_free(port), "port rendu à l'arrêt");
    let closed = reqwest::Client::new().post(&url).send().await;
    assert!(closed.is_err(), "plus rien n'écoute");
    mocks.clear(project, "Paiements");
    assert!(mocks.journal(project, "Paiements").is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn mk3_un_run_sur_l_environnement_demarre_ses_mocks() {
    let dir = project();
    let root = dir.path().to_path_buf();
    let port = any_port();
    store::save(&root, "Paiements", Some(&spec_on(port))).unwrap();
    let mut other = spec_on(any_port());
    other.environment = Some("Recette".to_owned());
    store::save(&root, "Scoring", Some(&other)).unwrap();
    let mocks = Mocks::new();
    let project = Uuid::new_v4();
    let started = mocks.ensure_for(project, &root, "local");
    assert_eq!(started, vec!["Paiements".to_owned()]);
    assert!(
        mocks.ensure_for(project, &root, "Local").is_empty(),
        "déjà en cours"
    );
    mocks.stop_all();
    assert!(mocks.running().is_empty());
}
