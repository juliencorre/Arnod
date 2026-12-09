//! Tests des contrôles de sécurité (SE1, SE2 ; R5, R6).

use std::sync::Arc;

use wiremock::matchers::{header, method, path, path_regex};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::*;
use crate::contract::file as contracts;
use crate::contract::parse::load;
use crate::environment::{self, Variable};
use crate::secrets::MemorySecretStore;
use crate::workbench::{ProjectCtx, Workbench};

const CONTRAT: &str = r#"
openapi: 3.0.3
info: { title: API Commandes, version: 1.0.0 }
servers: [{ url: "http://localhost:1" }]
security: [{ jeton: [] }]
components:
  securitySchemes:
    jeton: { type: http, scheme: bearer }
paths:
  /orders:
    get:
      summary: Lister les commandes
      parameters:
        - { name: status, in: query, schema: { type: string } }
        - { name: limit, in: query, schema: { type: integer } }
      responses: { "200": { description: ok } }
    post:
      summary: Créer une commande
      requestBody:
        content:
          application/json:
            schema:
              type: object
              properties:
                sku: { type: string, example: SKU-42 }
                quantity: { type: integer, example: 2 }
      responses: { "201": { description: créée } }
  /orders/{id}:
    get:
      summary: Lire une commande
      parameters: [{ name: id, in: path, required: true, schema: { type: string, example: ord_1 } }]
      responses: { "200": { description: ok } }
    delete:
      summary: Supprimer une commande
      parameters: [{ name: id, in: path, required: true, schema: { type: string } }]
      responses: { "204": { description: supprimée } }
  /health:
    get:
      summary: Santé
      security: []
      responses: { "200": { description: ok } }
"#;

fn seen<'a>(status: u16, headers: &'a [(String, String)], body: &'a str) -> Seen<'a> {
    Seen {
        status,
        headers,
        body,
        https: false,
    }
}

#[test]
fn se1_les_controles_sont_tires_du_contrat() {
    let contract = load(CONTRAT).unwrap();
    let probes = plan(&contract, false);
    let counts: Vec<(CheckKind, usize)> =
        kinds(&probes).iter().map(|k| (k.kind, k.count)).collect();
    assert_eq!(
        counts,
        vec![
            // Protégées : tout sauf /health (security: []).
            (CheckKind::NoAuth, 4),
            (CheckKind::BadToken, 4),
            // Lectures : GET /orders, GET /orders/{id}, GET /health.
            (CheckKind::Headers, 3),
            // Champs texte : sku du corps de POST /orders, status de GET /orders.
            (CheckKind::Injection, 2),
            (CheckKind::Idor, 1),
        ]
    );
    let fields: Vec<&str> = probes.iter().filter_map(|p| p.field.as_deref()).collect();
    assert_eq!(fields, vec!["query.status", "body.sku"]);
    assert!(kinds(&probes)[0].rule.contains("401 ou 403"));
}

#[test]
fn se1_sans_securite_declaree_l_authentification_du_projet_compte() {
    let open = CONTRAT
        .replace("security: [{ jeton: [] }]\n", "")
        .replace("      security: []\n", "");
    let contract = load(&open).unwrap();
    assert!(
        plan(&contract, false)
            .iter()
            .all(|p| p.kind != CheckKind::NoAuth)
    );
    assert_eq!(
        plan(&contract, true)
            .iter()
            .filter(|p| p.kind == CheckKind::NoAuth)
            .count(),
        5
    );
}

#[test]
fn r6_un_constat_est_une_reponse_lue() {
    let none: Vec<(String, String)> = Vec::new();
    let v = judge(CheckKind::NoAuth, &seen(201, &none, "{}"), None);
    assert_eq!(v.mark, Mark::Failed);
    assert_eq!(v.detail, "201 sans Authorization");
    assert_eq!(v.severity, Some(Severity::High));
    assert_eq!(
        judge(CheckKind::NoAuth, &seen(401, &none, ""), None).mark,
        Mark::Passed
    );
    assert_eq!(
        judge(CheckKind::BadToken, &seen(403, &none, ""), None).detail,
        "403"
    );

    // En-têtes : HSTS seulement en https ; CORS « * » avec cookies.
    let nosniff = vec![("X-Content-Type-Options".to_owned(), "nosniff".to_owned())];
    assert_eq!(
        judge(CheckKind::Headers, &seen(200, &nosniff, ""), None).mark,
        Mark::Passed
    );
    let https = Seen {
        https: true,
        ..seen(200, &nosniff, "")
    };
    let v = judge(CheckKind::Headers, &https, None);
    assert_eq!(v.detail, "Strict-Transport-Security absent");
    assert_eq!(v.severity, Some(Severity::Medium));
    let cors = vec![
        ("x-content-type-options".to_owned(), "nosniff".to_owned()),
        ("Access-Control-Allow-Origin".to_owned(), "*".to_owned()),
        (
            "Access-Control-Allow-Credentials".to_owned(),
            "true".to_owned(),
        ),
    ];
    assert_eq!(
        judge(CheckKind::Headers, &seen(200, &cors, ""), None).detail,
        "CORS « * » avec cookies"
    );

    // Injection : 500, ou reflet hors JSON ; un écho JSON n'est pas un reflet.
    let script = PAYLOADS[1];
    assert_eq!(
        judge(
            CheckKind::Injection,
            &seen(500, &none, ""),
            Some(PAYLOADS[0])
        )
        .severity,
        Some(Severity::High)
    );
    let html = vec![("Content-Type".to_owned(), "text/html".to_owned())];
    let body = format!("<p>{script}</p>");
    assert_eq!(
        judge(CheckKind::Injection, &seen(200, &html, &body), Some(script)).mark,
        Mark::Failed
    );
    let json = vec![("content-type".to_owned(), "application/json".to_owned())];
    let echo = format!(r#"{{"sku":"{script}"}}"#);
    let v = judge(CheckKind::Injection, &seen(201, &json, &echo), Some(script));
    assert_eq!(v.mark, Mark::Passed);
    assert_eq!(v.detail, "201 sans reflet de la valeur");

    let v = judge(CheckKind::Idor, &seen(200, &none, ""), Some("ord_2"));
    assert_eq!(v.detail, "200 pour l'identifiant voisin « ord_2 »");
    assert_eq!(
        judge(CheckKind::Idor, &seen(404, &none, ""), Some("2")).mark,
        Mark::Passed
    );
}

#[test]
fn identifiant_voisin() {
    assert_eq!(neighbour("41"), "42");
    assert_eq!(neighbour("ord_1"), "ord_2");
    assert_eq!(neighbour("ord_9"), "ord_0");
    assert_eq!(neighbour("abc"), "abc2");
}

fn played(kind: CheckKind, op: &str, verdict: Verdict) -> Played {
    Played {
        probe: Probe {
            kind,
            operation: op.to_owned(),
            field: None,
        },
        verdict,
        exchange: None,
    }
}

#[test]
fn se2_une_ligne_par_nature_constats_en_tete() {
    let list = results(&[
        played(CheckKind::BadToken, "GET /a", Verdict::passed("401")),
        played(CheckKind::BadToken, "GET /b", Verdict::passed("401")),
        played(
            CheckKind::NoAuth,
            "POST /orders",
            Verdict::failed("201 sans Authorization", Severity::High),
        ),
        played(CheckKind::NoAuth, "GET /a", Verdict::passed("401")),
        played(
            CheckKind::Headers,
            "GET /a",
            Verdict::failed("X-Content-Type-Options absent", Severity::Medium),
        ),
        played(CheckKind::Idor, "GET /a/{id}", Verdict::passed("404")),
    ]);
    let rows: Vec<(&str, &str, &str, Mark)> = list
        .iter()
        .map(|r| {
            (
                r.label.as_str(),
                r.target.as_str(),
                r.detail.as_str(),
                r.mark,
            )
        })
        .collect();
    assert_eq!(
        rows,
        vec![
            (
                "Accès sans jeton",
                "POST /orders",
                "201 sans Authorization",
                Mark::Failed
            ),
            (
                "En-têtes de sécurité",
                "toutes",
                "X-Content-Type-Options absent",
                Mark::Failed
            ),
            (
                "Jeton invalide ou expiré",
                "2 opérations",
                "401 à chaque fois",
                Mark::Passed
            ),
            (
                "Accès à la ressource d'un autre",
                "GET /a/{id}",
                "404",
                Mark::Passed
            ),
        ]
    );
}

#[test]
fn q4_vingt_resultats_gardes_sur_le_poste() {
    let dir = tempfile::tempdir().unwrap();
    let project = Uuid::new_v4();
    for i in 0..(MAX_KEPT as u64 + 3) {
        let report = Report {
            id: Uuid::new_v4(),
            contract: if i % 2 == 0 { "a.yaml" } else { "b.yaml" }.to_owned(),
            title: "A".to_owned(),
            environment: "Local".to_owned(),
            at: 1_000 + i,
            duration_ms: 1,
            results: Vec::new(),
            failed: 0,
            total: 0,
            cleaned: 0,
        };
        save(dir.path(), project, &report).unwrap();
    }
    let kept = list(dir.path(), project);
    assert_eq!(kept.len(), MAX_KEPT);
    assert_eq!(
        kept[0].at,
        1_000 + MAX_KEPT as u64 + 2,
        "le plus récent d'abord"
    );
    assert_eq!(
        last(dir.path(), project, "b.yaml").unwrap().at,
        1_000 + MAX_KEPT as u64 + 1
    );
}

struct Fixture {
    _dir: tempfile::TempDir,
    ctx: ProjectCtx,
    bench: Arc<Workbench>,
}

fn fixture(base: &str, protected: bool) -> Fixture {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("projet");
    std::fs::create_dir_all(&root).unwrap();
    environment::init(&root).unwrap();
    let store = Arc::new(MemorySecretStore::default());
    let f = Fixture {
        ctx: ProjectCtx {
            id: Uuid::new_v4(),
            root,
            data_dir: dir.path().join("data"),
        },
        bench: Arc::new(Workbench::new(store)),
        _dir: dir,
    };
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.protected = protected;
    env.variables = vec![
        Variable {
            name: "baseUrl".into(),
            value: base.into(),
        },
        Variable {
            name: "token".into(),
            value: "secret".into(),
        },
    ];
    f.bench
        .save_environment(&f.ctx, &env, Some("Local"))
        .unwrap();
    f
}

/// Service qui crée une commande même sans jeton, refuse le reste sans le bon jeton.
async fn server() -> MockServer {
    let server = MockServer::start().await;
    let nosniff = |status: u16| {
        ResponseTemplate::new(status).insert_header("X-Content-Type-Options", "nosniff")
    };
    Mock::given(method("POST"))
        .and(path("/orders"))
        .respond_with(
            nosniff(201)
                .insert_header("Content-Type", "application/json")
                .set_body_string(r#"{ "id": "ord_9Qx", "status": "pending" }"#),
        )
        .mount(&server)
        .await;
    Mock::given(method("DELETE"))
        .and(path("/orders/ord_9Qx"))
        .respond_with(ResponseTemplate::new(204))
        .expect(5)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path_regex("^/orders/.+$"))
        .and(header("authorization", "Bearer secret"))
        .respond_with(nosniff(404))
        .with_priority(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(header("authorization", "Bearer secret"))
        .respond_with(nosniff(200).set_body_string("[]"))
        .with_priority(2)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/health"))
        .respond_with(nosniff(200))
        .with_priority(3)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .respond_with(nosniff(401))
        .with_priority(10)
        .mount(&server)
        .await;
    server
}

#[tokio::test]
async fn se2_r5_les_controles_lisent_les_reponses_et_suppriment_ce_qu_ils_creent() {
    let server = server().await;
    let f = fixture(&server.uri(), false);
    let file = contracts::add(&f.ctx.root, CONTRAT).unwrap();
    let report = run::run(&f.bench, &f.ctx, &file, "Local", &CheckKind::ALL, false)
        .await
        .unwrap();
    assert_eq!(report.total, 14);
    assert_eq!(report.failed, 2, "{:#?}", report.results);
    let first = &report.results[0];
    assert_eq!(first.label, "Accès sans jeton");
    assert_eq!(first.target, "POST /orders");
    assert_eq!(first.detail, "201 sans Authorization");
    let exchange = first.exchange.as_ref().unwrap();
    assert_eq!(exchange.title, "Accès sans jeton · POST /orders");
    assert!(
        exchange.request.starts_with("POST /orders"),
        "{}",
        exchange.request
    );
    assert!(exchange.request.contains("(aucun en-tête Authorization)"));
    assert!(exchange.response.starts_with("HTTP/1.1 201"));
    assert!(exchange.response.contains("ord_9Qx"));
    assert_eq!(report.results[1].label, "Jeton invalide ou expiré");
    assert_eq!(report.results[1].detail, "201 avec un jeton altéré");
    let passed: Vec<(&str, &str)> = report.results[2..]
        .iter()
        .map(|r| (r.label.as_str(), r.detail.as_str()))
        .collect();
    assert_eq!(
        passed,
        vec![
            ("En-têtes de sécurité", "en-têtes présents"),
            ("Injections", "200, 201 sans reflet de la valeur"),
            ("Accès à la ressource d'un autre", "404"),
        ]
    );
    // Sans jeton, jeton altéré, et une injection par charge utile sur `sku` : 1 + 1 + ... ;
    // chaque commande créée est supprimée (R5). Le contrôle des appels est fait par `expect`.
    assert_eq!(report.cleaned, 5);
    assert_eq!(
        last(&f.ctx.data_dir, f.ctx.id, &file).unwrap().id,
        report.id,
        "gardé sur le poste"
    );
}

#[tokio::test]
async fn r5_un_environnement_protege_demande_confirmation() {
    let server = MockServer::start().await;
    let f = fixture(&server.uri(), true);
    let file = contracts::add(&f.ctx.root, CONTRAT).unwrap();
    let error = run::run(&f.bench, &f.ctx, &file, "Local", &CheckKind::ALL, false)
        .await
        .unwrap_err();
    assert_eq!(
        error.kind,
        crate::error::CommandErrorKind::ProtectedEnvironment
    );
    assert!(
        server.received_requests().await.unwrap().is_empty(),
        "rien n'est parti"
    );
    // Seulement des lectures : pas de confirmation.
    let report = run::run(
        &f.bench,
        &f.ctx,
        &file,
        "Local",
        &[CheckKind::Headers],
        false,
    )
    .await
    .unwrap();
    assert_eq!(report.total, 3);
}

#[test]
fn un_contrat_wsdl_est_refuse() {
    let dir = tempfile::tempdir().unwrap();
    let ctx = ProjectCtx {
        id: Uuid::new_v4(),
        root: dir.path().to_path_buf(),
        data_dir: dir.path().join("data"),
    };
    assert!(run::probes(&ctx, "contracts/absent.yaml").is_err());
}
