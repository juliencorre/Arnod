//! Agent (`docs/plan-v9.md`, lot A : AG1 à AG4 ; R1 à R3), contre un faux serveur de l'API.

use std::fs;
use std::path::Path;
use std::sync::Arc;

use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;
use wiremock::matchers::{body_partial_json, header, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::analyze::{self, Category, SuggestionKind};
use super::client::{self, Ask};
use super::generate::{self, Generation, GenerationSource};
use super::prefs::{self, AgentPrefs, Effort};
use super::prompt;
use crate::contract::parse;
use crate::error::CommandErrorKind;
use crate::history::HistoryEntry;
use crate::network::Network;
use crate::network::proxy::{FixedProxySource, SystemProxy};
use crate::recette::products::Products;
use crate::request::file;
use crate::secrets::MemorySecretStore;
use crate::tree::{self, undo::Undo};

fn network() -> Network {
    Network::new(
        Arc::new(MemorySecretStore::default()),
        Box::new(FixedProxySource(SystemProxy::default())),
    )
}

fn reply(value: &Value) -> Value {
    json!({
        "id": "msg_1",
        "type": "message",
        "role": "assistant",
        "stop_reason": "end_turn",
        "content": [{ "type": "text", "text": value.to_string() }],
    })
}

fn proposals() -> Value {
    json!({ "tests": [
        {
            "name": "Créer une commande valide",
            "intent": "Le cas nominal",
            "kind": "nominal",
            "criterion": "C1",
            "steps": [
                {
                    "name": "Créer",
                    "method": "POST",
                    "path": "/orders",
                    "body": "{ \"items\": [{ \"sku\": \"{{sku}}\", \"qty\": 2 }] }",
                    "assertions": [
                        { "target": "status", "operator": "equals", "value": "201" },
                        { "target": "body.id", "operator": "exists", "value": "" }
                    ],
                    "extractions": [{ "name": "order.id", "source": "body.id" }]
                },
                {
                    "name": "Relire",
                    "method": "GET",
                    "path": "/orders/{{order.id}}",
                    "body": "",
                    "assertions": [{ "target": "status", "operator": "equals", "value": "200" }],
                    "extractions": []
                }
            ]
        },
        {
            "name": "Refuser une quantité nulle",
            "intent": "",
            "kind": "erreur",
            "criterion": "C9",
            "steps": [{
                "name": "Créer",
                "method": "POST",
                "path": "/orders",
                "body": "{ \"qty\": 0 }",
                "assertions": [{ "target": "status", "operator": "equals", "value": "400" }],
                "extractions": []
            }]
        },
        {
            "name": "Chemin sans barre",
            "intent": "",
            "kind": "erreur",
            "criterion": "",
            "steps": [{
                "name": "Lire",
                "method": "GET",
                "path": "orders",
                "body": "",
                "assertions": [],
                "extractions": []
            }]
        }
    ]})
}

const CONTRACT: &str = r#"openapi: 3.1.0
info: { title: API Commandes, version: 2.5.0 }
servers: [{ url: https://boutique.test }]
paths:
  /orders:
    post:
      summary: Créer une commande
      requestBody:
        content:
          application/json:
            schema: { type: object, properties: { qty: { type: integer, example: 2 } } }
      responses:
        "201": { description: Créée }
        "400": { description: Invalide }
  /orders/{id}:
    get:
      summary: Lire une commande
      parameters: [{ name: id, in: path, required: true, schema: { type: string } }]
      responses:
        "200": { description: La commande }
"#;

fn project(root: &Path) {
    fs::write(
        root.join("opencollection.yml"),
        "opencollection: 1.0.0\ninfo:\n  name: boutique-tests\n",
    )
    .unwrap();
}

#[test]
fn ag4_preferences_du_poste_et_modele_propose() {
    let dir = TempDir::new().unwrap();
    assert_eq!(prefs::load(dir.path()), AgentPrefs::default());
    let p = AgentPrefs {
        model: "claude-sonnet-5-5".into(),
        effort: Effort::Medium,
    };
    prefs::save(dir.path(), &p).unwrap();
    assert_eq!(prefs::load(dir.path()), p);
    assert_eq!(p.model_label(), "Claude Sonnet 5.5");
    let text = fs::read_to_string(dir.path().join("agent.json")).unwrap();
    assert!(!text.contains("sk-"), "la clé n'est jamais dans agent.json");
    let refused = AgentPrefs {
        model: "gpt".into(),
        effort: Effort::High,
    }
    .checked()
    .unwrap_err();
    assert_eq!(refused.kind, CommandErrorKind::InvalidRequest);
}

#[test]
fn r3_corps_de_la_demande_et_reponse_lue() {
    let ask = Ask {
        system: "consignes".into(),
        user: "demande".into(),
        schema: prompt::generate_schema(),
    };
    let body = client::body(&AgentPrefs::default(), &ask);
    assert_eq!(body["model"], "claude-opus-5-5");
    assert_eq!(body["output_config"]["effort"], "high");
    assert_eq!(body["output_config"]["format"]["type"], "json_schema");
    assert!(body.get("thinking").is_none());
    let schema = &body["output_config"]["format"]["schema"];
    assert_eq!(schema["additionalProperties"], false);
    assert_eq!(
        schema["properties"]["tests"]["items"]["required"]
            .as_array()
            .unwrap()
            .len(),
        5
    );

    let ok = client::read_reply(reply(&json!({ "tests": [] })).to_string().as_bytes()).unwrap();
    assert_eq!(ok, json!({ "tests": [] }));
    let refusal = json!({ "stop_reason": "refusal", "content": [] });
    let e = client::read_reply(refusal.to_string().as_bytes()).unwrap_err();
    assert!(e.message.contains("refusé"), "{}", e.message);
    let cut =
        json!({ "stop_reason": "max_tokens", "content": [{ "type": "text", "text": "{\"te" }] });
    let e = client::read_reply(cut.to_string().as_bytes()).unwrap_err();
    assert!(e.message.contains("tronquée"), "{}", e.message);
    let bad = json!({ "stop_reason": "end_turn", "content": [{ "type": "text", "text": "pas du json" }] });
    let e = client::read_reply(bad.to_string().as_bytes()).unwrap_err();
    assert!(e.message.contains("format attendu"), "{}", e.message);
}

#[tokio::test]
async fn ag4_appel_de_l_api_et_cle_verifiee() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/v1/messages"))
        .and(header("x-api-key", "sk-ant-essai"))
        .and(header("anthropic-version", client::API_VERSION))
        .and(body_partial_json(json!({ "model": "claude-opus-5-5" })))
        .respond_with(ResponseTemplate::new(200).set_body_json(reply(&proposals())))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/v1/models"))
        .and(header("x-api-key", "sk-ant-essai"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "data": [] })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/v1/models"))
        .respond_with(ResponseTemplate::new(401).set_body_json(
            json!({ "type": "error", "error": { "type": "authentication_error", "message": "invalid x-api-key" } }),
        ))
        .mount(&server)
        .await;
    let net = network();
    let base = server.uri();
    let ask = Ask {
        system: prompt::generate_system(),
        user: "demande".into(),
        schema: prompt::generate_schema(),
    };
    let value = client::ask(&net, &base, "sk-ant-essai", &AgentPrefs::default(), &ask)
        .await
        .unwrap();
    assert_eq!(value["tests"].as_array().unwrap().len(), 3);
    client::check(&net, &base, "sk-ant-essai").await.unwrap();
    let e = client::check(&net, &base, "mauvaise").await.unwrap_err();
    assert!(e.message.contains("clé"), "{}", e.message);
}

#[test]
fn ag1_propositions_verifiees_et_regroupees() {
    let list = generate::read(&proposals()).unwrap();
    assert_eq!(list.len(), 3);
    assert_eq!(list[0].id, "P1");
    assert_eq!(list[0].route, "POST /orders → GET /orders/{id}");
    assert_eq!(list[0].checks, "status = 201 · body.id existe");
    assert!(list[0].problem.is_none());
    assert!(list[2].problem.as_deref().unwrap().contains("/"), "R2");

    let contract = parse::load(CONTRACT).unwrap();
    let ops: Vec<(String, String)> = contract
        .operations
        .iter()
        .map(|o| (o.key.clone(), o.summary.clone().unwrap_or_default()))
        .collect();
    let groups = generate::by_operation(&list, &ops);
    assert_eq!(groups[0].key, "POST /orders");
    assert_eq!(groups[0].proposals, vec!["P1", "P2"]);
    assert_eq!(groups.last().unwrap().label, "Autres");
    assert!(generate::matches_operation(
        "GET",
        "/orders/{{order.id}}",
        "GET /orders/{id}"
    ));
    assert!(!generate::matches_operation(
        "GET",
        "/orders/1/x",
        "GET /orders/{id}"
    ));

    let by = generate::by_criterion(
        &list,
        &[("C1".into(), "Un".into()), ("C2".into(), "Deux".into())],
    );
    assert_eq!(by[0].proposals, vec!["P1"]);
    assert!(
        by[1].proposals.is_empty(),
        "un critère sans proposition reste montré"
    );
    assert_eq!(by[2].proposals, vec!["P2", "P3"]);

    let context = prompt::operation_context(&contract, &contract.operations[0]);
    assert_eq!(context.key, "POST /orders");
    assert!(context.request_body.contains("qty"));
    assert_eq!(context.success_status, Some(201));
    let get = prompt::operation_context(&contract, &contract.operations[1]);
    assert_eq!(get.parameters, vec!["id (path, obligatoire)"]);
    let text = prompt::contract_request(
        "API Commandes",
        &[context],
        &["baseUrl".into(), "sku".into()],
    );
    assert!(text.contains("variablesDisponibles") && text.contains("sku"));
    assert_eq!(generate::folder_for_contract("API Commandes"), "Commandes");
}

#[test]
fn ag2_creer_les_tests_choisis_et_lies_a_l_exigence() {
    let dir = TempDir::new().unwrap();
    let root = dir.path();
    project(root);
    let list = generate::read(&proposals()).unwrap();
    let generation = Generation {
        id: Uuid::new_v4(),
        project: Uuid::new_v4(),
        source: GenerationSource::Requirement {
            id: "EX-CMD-001".into(),
            title: "Commander".into(),
        },
        folder: "Commandes".into(),
        groups: Vec::new(),
        proposals: list,
        model: "Claude Opus 5.5".into(),
    };
    let mut undo = Undo::default();
    // Une proposition invalide arrête tout avant la première écriture (R2).
    let e = generate::create(
        root,
        &generation,
        &["P1".into(), "P3".into()],
        None,
        &Products::default(),
        &mut undo,
    )
    .unwrap_err();
    assert!(e.message.contains("Chemin sans barre"), "{}", e.message);
    assert!(!root.join("Commandes").exists());

    let created = generate::create(
        root,
        &generation,
        &["P1".into(), "P2".into()],
        Some(("EX-CMD-001", "absente")),
        &Products::default(),
        &mut undo,
    )
    .unwrap();
    assert_eq!(created.len(), 2);
    assert_eq!(created[0].folder, "Commandes/Créer une commande valide");
    let view = tree::test_view(root, &created[0].folder).unwrap();
    assert_eq!(view.steps.len(), 2);
    let first = file::read(&tree::resolve(root, &view.steps[0].path).unwrap()).unwrap();
    assert_eq!(first.name, "Créer");
    assert_eq!(first.url, "{{baseUrl}}/orders");
    assert_eq!(first.assertions.len(), 2);
    assert_eq!(first.extractions[0].name, "order.id");
    let second = file::read(&tree::resolve(root, &view.steps[1].path).unwrap()).unwrap();
    assert_eq!(second.url, "{{baseUrl}}/orders/{{order.id}}");
    let folder =
        fs::read_to_string(root.join("Commandes/Créer une commande valide/folder.yml")).unwrap();
    assert!(folder.contains("exig:EX-CMD-001#C1"), "{folder}");
    assert!(
        !folder.contains("version:"),
        "version inconnue : pas d'étiquette"
    );

    // Créer de nouveau : le nom suivant.
    let again = generate::create(
        root,
        &generation,
        &["P1".into()],
        None,
        &Products::default(),
        &mut Undo::default(),
    )
    .unwrap();
    assert_eq!(again[0].folder, "Commandes/Créer une commande valide 2");
}

fn entry(passed: bool) -> HistoryEntry {
    HistoryEntry {
        id: Uuid::new_v4(),
        at: 0,
        environment: None,
        status: if passed { 409 } else { 200 },
        status_text: String::new(),
        total_ms: 10,
        size_bytes: 0,
        passed,
        assertions: Vec::new(),
        headers: Vec::new(),
        body: String::new(),
        truncated: false,
        sent: None,
    }
}

#[test]
fn ag3_analyse_lue_et_historique_compte_par_le_coeur() {
    let mut history: Vec<HistoryEntry> = (0..6).map(|_| entry(true)).collect();
    history.push(entry(false));
    assert_eq!(
        analyze::history_line(&history),
        "réussi aux 6 envois précédents"
    );
    assert_eq!(
        analyze::history_line(&[entry(false)]),
        "aucun envoi précédent gardé"
    );
    assert_eq!(
        analyze::history_line(&[entry(false), entry(false), entry(false)]),
        "déjà en échec aux 2 envois précédents"
    );

    let value = json!({
        "category": "product",
        "confidence": "high",
        "title": "Défaut produit probable",
        "explanation": "Le contrat dit 409, le service a répondu 200.",
        "expected": "status = 409",
        "obtained": "200 · « cancelled »",
        "suggestions": [
            { "kind": "anomaly", "label": "Créer une anomalie", "assertion": { "target": "", "operator": "equals", "value": "" } },
            { "kind": "fixAssertion", "label": "C'est le test : attendre 200", "assertion": { "target": "status", "operator": "equals", "value": "200" } },
            { "kind": "fixAssertion", "label": "illisible", "assertion": { "target": "status", "operator": "between", "value": "" } }
        ]
    });
    let a = analyze::read(
        &value,
        "Commandes/Annuler/annuler.yml",
        "h".into(),
        "s".into(),
        "m".into(),
    )
    .unwrap();
    assert_eq!(a.category, Category::Product);
    assert_eq!(
        a.suggestions.len(),
        2,
        "une assertion illisible est écartée"
    );
    assert_eq!(a.suggestions[1].kind, SuggestionKind::FixAssertion);
    assert_eq!(a.suggestions[1].assertion.as_ref().unwrap().value, "200");
    assert!(a.suggestions[0].assertion.is_none());
    let bad = analyze::read(
        &json!({ "category": "autre" }),
        "x",
        String::new(),
        String::new(),
        String::new(),
    );
    assert!(bad.is_err(), "R3");
}

#[test]
fn r1_contexte_d_un_echec_sans_cookie_ni_reussite() {
    use crate::http::HttpResponse;
    use crate::request::assertions::AssertionResult;
    use crate::results::RequestResult;
    use crate::workbench::{SendOutcome, Sent};
    let response = HttpResponse {
        status: 200,
        headers: vec![
            ("content-type".into(), "application/json".into()),
            ("Set-Cookie".into(), "session=secret".into()),
        ],
        body: "{\"status\":\"cancelled\"}".into(),
        status_text: "OK".into(),
        truncated: false,
        size_bytes: 22,
        wait_ms: 1,
        receive_ms: 1,
        total_ms: 2,
        timeline: Default::default(),
        websocket: None,
    };
    let failed = AssertionResult {
        id: "a1".into(),
        target: "status".into(),
        passed: false,
        message: Some("attendu 409".into()),
        actual: Some("200".into()),
        ignored: false,
    };
    let mut result = RequestResult {
        project_id: Uuid::new_v4(),
        path: "Commandes/Annuler/annuler.yml".into(),
        sending: false,
        outcome: Some(SendOutcome {
            response,
            assertions: vec![failed.clone()],
            passed: false,
            slow: false,
            sent: Some(Sent {
                environment: "Recette".into(),
                method: "POST".into(),
                url: "https://boutique.test/orders/1/cancel".into(),
                headers: vec![("Authorization".into(), "Bearer ••••".into())],
                body: None,
                drawn: Vec::new(),
                used: Vec::new(),
                extracted: Vec::new(),
                oauth2: None,
            }),
        }),
        error: None,
        failure: None,
        received_at: None,
        request: None,
    };
    let text = analyze::context(&result, "Annuler une commande payée", None, &[]).unwrap();
    assert!(text.contains("cancelled") && text.contains("attendu 409"));
    assert!(!text.contains("session=secret"), "R1 : pas de cookie");
    assert!(!text.contains("Bearer"), "R1 : pas d'authentification");
    if let Some(o) = result.outcome.as_mut() {
        o.assertions = vec![AssertionResult {
            passed: true,
            ..failed
        }];
    }
    let e = analyze::context(&result, "x", None, &[]).unwrap_err();
    assert!(e.message.contains("réussi"));
}

#[test]
fn ag3_assertion_corrigee_remplace_celle_de_meme_cible() {
    use crate::request::model::{Request, Scalar};
    let list = generate::read(&proposals()).unwrap();
    let mut request = generate::to_requests(&list[1]).unwrap().remove(0);
    let fix = generate::ProposedAssertion {
        target: "status".into(),
        operator: "equals".into(),
        value: "200".into(),
    };
    assert!(generate::fix_assertion(&mut request, &fix).unwrap());
    assert_eq!(request.assertions.len(), 1);
    assert_eq!(request.assertions[0].value, Some(Scalar::Int(200)));
    assert!(
        !generate::fix_assertion(&mut request, &fix).unwrap(),
        "déjà telle quelle"
    );
    let mut empty = Request::new("x");
    let added = generate::ProposedAssertion {
        target: "body.status".into(),
        operator: "equals".into(),
        value: "cancelled".into(),
    };
    assert!(generate::fix_assertion(&mut empty, &added).unwrap());
    assert_eq!(
        empty.assertions.last().unwrap().value,
        Some(Scalar::Text("cancelled".into()))
    );
    let bad = generate::ProposedAssertion {
        operator: "between".into(),
        ..added
    };
    assert!(generate::fix_assertion(&mut empty, &bad).is_err());
}
