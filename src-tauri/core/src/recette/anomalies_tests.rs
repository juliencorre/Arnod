//! Anomalies (`docs/plan-v7.md`, lot E1 : AN1, AN2 ; R1, R5, R7).

use std::fs;
use std::path::Path;
use std::sync::Arc;

use uuid::Uuid;

use super::ano_files::{self, NewAnomalyPlace};
use super::anomalies::{self, AnomalyStatus, EventKind, Resolution, Severity, next_id, number_of};
use super::campaigns::Evolution;
use super::dashboard::FailureCategory;
use super::failures::{self, FailureRow};
use super::products::Products;
use super::store;
use super::tests::{boutique, project};
use crate::environment::{self, Variable};
use crate::error::CommandErrorKind;
use crate::http::HttpResponse;
use crate::request::assertions::AssertionResult;
use crate::request::model::{Assertion, Auth, AuthKind, Method, Operator, Request, Scalar};
use crate::results::RequestResult;
use crate::secrets::MemorySecretStore;
use crate::workbench::{ProjectCtx, SendOutcome, Sent, Workbench};

const REQUEST: &str = "commandes/Créer une commande/creer.yml";
const TEST: &str = "commandes/Créer une commande";

/// Résultat en échec : `headers.Location existe` sans en-tête Location.
fn failed_result() -> RequestResult {
    let mut request = Request::new("Créer");
    request.url = "{{baseUrl}}/orders".to_owned();
    request.tags = vec!["contract:commandes.yaml#createOrder".to_owned()];
    request.assertions = vec![
        Assertion {
            id: "a1".to_owned(),
            target: "status".to_owned(),
            operator: Operator::Equals,
            value: Some(Scalar::Int(201)),
            origin: Default::default(),
            enabled: true,
        },
        Assertion {
            id: "a2".to_owned(),
            target: "headers.Location".to_owned(),
            operator: Operator::Exists,
            value: None,
            origin: Default::default(),
            enabled: true,
        },
    ];
    RequestResult {
        project_id: Uuid::from_u128(1),
        path: REQUEST.to_owned(),
        sending: false,
        outcome: Some(SendOutcome {
            response: HttpResponse {
                status: 201,
                status_text: "Created".into(),
                headers: vec![("content-type".into(), "application/json".into())],
                body: "{\"id\":\"ord_8F2kQ\"}".into(),
                size_bytes: 18,
                truncated: false,
                wait_ms: 30,
                receive_ms: 2,
                total_ms: 42,
                timeline: Default::default(),
                websocket: None,
            },
            assertions: vec![
                AssertionResult {
                    id: "a1".to_owned(),
                    target: "status".to_owned(),
                    passed: true,
                    message: None,
                    actual: Some("201".to_owned()),
                    ignored: false,
                },
                AssertionResult {
                    id: "a2".to_owned(),
                    target: "headers.Location".to_owned(),
                    passed: false,
                    message: Some("En-tête Location attendu.".to_owned()),
                    actual: None,
                    ignored: false,
                },
            ],
            passed: false,
            slow: false,
            sent: Some(Sent {
                environment: "Recette fonctionnelle".to_owned(),
                method: "POST".to_owned(),
                url: "https://recette.exemple.test/orders".to_owned(),
                headers: vec![("Accept".into(), "application/json".into())],
                body: Some("{\"sku\":\"TSH-BLU-M\"}".into()),
                ..Default::default()
            }),
        }),
        error: None,
        failure: None,
        // 2026-11-06T10:05:12Z
        received_at: Some(1_762_423_512_000),
        request: Some(request),
    }
}

/// Boutique, le test « Créer une commande » en v3, lié à EX-CMD-004.
fn setup(root: &Path) -> super::products::Products {
    project(root);
    let products = boutique();
    store::write(root, &products).unwrap();
    let v3 = products.products[0].versions[3].id.clone();
    crate::tree::set_folder_tags_raw(
        root,
        TEST,
        &[format!("version:{v3}"), "exig:EX-CMD-004".to_owned()],
    )
    .unwrap();
    products
}

fn create(root: &Path, products: &super::products::Products) -> String {
    let proposal = ano_files::propose(root, products, &failed_result()).unwrap();
    ano_files::create(
        root,
        products,
        proposal.draft,
        Some(&failed_result()),
        "Julien",
        "2026-11-06T10:47",
    )
    .unwrap()
}

#[test]
fn r5_identifiants_suivants_jamais_repris() {
    assert_eq!(next_id([]), "ANO-0001");
    assert_eq!(next_id(["ANO-0041", "ANO-0007", "ANO-x"]), "ANO-0042");
    assert_eq!(number_of("ANO-0042"), Some(42));
    assert_eq!(number_of("EX-1"), None);
}

#[test]
fn an1_le_brouillon_reprend_tout_le_contexte_de_l_execution() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    let p = ano_files::propose(root, &products, &failed_result()).unwrap();
    let d = &p.draft;
    assert_eq!(d.title, "En-tête Location attendu");
    assert_eq!(d.environment, "Recette fonctionnelle");
    assert_eq!(
        d.version, products.products[0].versions[3].id,
        "version du test"
    );
    assert_eq!(d.origin.test.as_deref(), Some(TEST));
    assert_eq!(d.origin.name, "Créer une commande");
    assert_eq!(d.origin.endpoint.as_deref(), Some("POST /orders"));
    assert_eq!(d.origin.contract.as_deref(), Some("commandes.yaml"));
    assert_eq!(d.origin.requirement.as_deref(), Some("EX-CMD-004"));
    assert_eq!(d.origin.executed_at, "2025-11-06T10:05:12");
    // Seules les assertions en échec : attendu et obtenu.
    assert_eq!(d.expected, ["headers.Location existe"]);
    assert_eq!(d.obtained, ["En-tête Location attendu."]);
    assert_eq!(d.severity, Severity::Major);
    assert!(p.existing.is_none());
    assert_eq!(p.versions.len(), 5);
}

#[test]
fn an1_un_resultat_sans_echec_ne_se_signale_pas() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    let mut ok = failed_result();
    if let Some(o) = ok.outcome.as_mut() {
        o.assertions.retain(|a| a.passed);
    }
    let err = ano_files::propose(root, &products, &ok).unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::InvalidRequest);
    assert!(!ano_files::reportable(&ok, "Recette fonctionnelle"));
}

/// RE5 : « Créer une anomalie » n'est proposé que si le dernier résultat de la requête a de quoi la
/// remplir, sur l'environnement de l'exécution.
#[test]
fn re5_une_anomalie_ne_se_propose_que_pour_un_resultat_encore_en_echec() {
    let failed = failed_result();
    assert!(ano_files::reportable(&failed, "Recette fonctionnelle"));
    // Reçu ailleurs : il ne dit rien de cette exécution.
    assert!(!ano_files::reportable(&failed, "Local"));
    // Sa seule assertion en échec est ignorée : plus rien à signaler.
    let mut ignored = failed_result();
    for assertion in &mut ignored.outcome.as_mut().unwrap().assertions {
        assertion.ignored = true;
    }
    assert!(!ano_files::reportable(&ignored, "Recette fonctionnelle"));

    let row = |request: Option<&str>| FailureRow {
        path: TEST.to_owned(),
        name: "Créer une commande".to_owned(),
        number: 1,
        category: FailureCategory::Product,
        recategorized: false,
        cause: "En-tête Location attendu.".to_owned(),
        step_number: Some(1),
        step: Some("Créer".to_owned()),
        request: request.map(str::to_owned),
        anomaly: None,
        anomaly_status: None,
        covers: vec![],
        endpoint: None,
        history: vec![],
        evolution: Evolution::Failing { since: 1 },
        flaky: false,
    };
    let mut rows = [row(Some(REQUEST)), row(Some("autre/a.yml")), row(None)];
    failures::keep_reportable(&mut rows, |path| path == REQUEST);
    let kept: Vec<_> = rows.iter().map(|r| r.request.as_deref()).collect();
    assert_eq!(kept, [Some(REQUEST), None, None]);
}

#[test]
fn an1_creee_rangee_par_produit_version_environnement_avec_ses_pieces_jointes() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    let id = create(root, &products);
    assert_eq!(id, "ANO-0001");
    let v3 = &products.products[0].versions[3].id;
    let file = root
        .join("recette/anomalies/boutique")
        .join(v3)
        .join("recette-fonctionnelle/ANO-0001.yml");
    assert!(file.exists(), "{}", file.display());
    let text = fs::read_to_string(&file).unwrap();
    assert!(text.contains("status: created"), "{text}");
    let reponse = ano_files::attachment(root, &id, "reponse-complete.txt").unwrap();
    assert!(reponse.starts_with("201 Created"), "{reponse}");
    assert!(reponse.contains("ord_8F2kQ"));
    let requete = ano_files::attachment(root, &id, "requete-envoyee.txt").unwrap();
    assert!(requete.starts_with("POST https://recette.exemple.test/orders"));
    assert!(ano_files::attachment(root, &id, "../produits.yml").is_err());

    let view = ano_files::view(root, &products);
    assert_eq!(view.anomalies.len(), 1);
    let v = view.products[0]
        .versions
        .iter()
        .find(|x| &x.id == v3)
        .unwrap();
    assert_eq!((v.open, v.closed), (1, 0));
    assert!(
        v.environments
            .iter()
            .any(|e| e.name == "Recette fonctionnelle" && e.open == 1)
    );
    // Le numéro suivant ne reprend jamais le précédent.
    assert_eq!(create(root, &products), "ANO-0002");
}

#[test]
fn an1_bis_deja_signale_sur_le_meme_test_et_le_meme_environnement() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    let id = create(root, &products);
    let p = ano_files::propose(root, &products, &failed_result()).unwrap();
    assert_eq!(
        p.existing.as_ref().map(|e| e.id.as_str()),
        Some(id.as_str())
    );
    ano_files::update(root, &id, |a| {
        anomalies::occurrence(a, "Constatée à nouveau", "Julien", "2026-11-07T08:00")
    })
    .unwrap();
    let view = ano_files::anomaly(root, &products, &id).unwrap();
    assert_eq!(view.anomaly.history.len(), 2);
    assert_eq!(view.anomaly.history[1].kind, EventKind::Occurrence);
    // Une autre environnement : pas le même signalement.
    let mut other = failed_result();
    if let Some(sent) = other.outcome.as_mut().and_then(|o| o.sent.as_mut()) {
        sent.environment = "Pré-production".to_owned();
    }
    assert!(
        ano_files::propose(root, &products, &other)
            .unwrap()
            .existing
            .is_none()
    );
}

// --- Signaler dans un projet sans version (docs/plan-creer-en-glissant.md, CG9) ---------------

fn place(product: &str, version: &str) -> NewAnomalyPlace {
    NewAnomalyPlace {
        product: product.to_owned(),
        version: version.to_owned(),
    }
}

/// Signale [`failed_result`] dans un projet sans version.
fn report(
    root: &Path,
    place: &NewAnomalyPlace,
    title: &str,
) -> Result<String, crate::error::CommandError> {
    let products = store::read(root).unwrap_or_default();
    let mut draft = ano_files::propose(root, &products, &failed_result())?.draft;
    draft.title = title.to_owned();
    ano_files::create_in_new_place(
        root,
        place,
        draft,
        Some(&failed_result()),
        "Moi",
        "2026-11-06T10:47",
    )
}

#[test]
fn cg9_sans_version_la_proposition_demande_un_produit_et_une_version() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    project(root);
    let new_place = |products: &Products| {
        ano_files::propose(root, products, &failed_result())
            .unwrap()
            .new_place
    };
    let mut products = Products::default();
    assert_eq!(new_place(&products), Some(place("", "v1")));
    // Un produit sans version est repris.
    products.create_product("Boutique").unwrap();
    assert_eq!(new_place(&products), Some(place("Boutique", "v1")));
    // Dès qu'une version existe, elle se choisit dans la liste.
    assert_eq!(new_place(&boutique()), None);
}

#[test]
fn cg9_le_produit_et_sa_version_naissent_avec_l_anomalie() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    project(root);
    fs::create_dir_all(root.join("contracts")).unwrap();
    fs::write(
        root.join("contracts/commandes.yaml"),
        "openapi: 3.1.0\ninfo:\n  title: Commandes\n  version: 2.5.0\npaths: {}\n",
    )
    .unwrap();
    let id = report(root, &place(" Boutique ", "v1"), "Location absent").unwrap();
    let products = store::read(root).unwrap();
    let product = &products.products[0];
    assert_eq!(
        (product.id.as_str(), product.name.as_str()),
        ("boutique", "Boutique")
    );
    let version = &product.versions[0];
    assert_eq!(
        (version.id.as_str(), version.number.as_str()),
        ("boutique-v1", "v1")
    );
    // Les contrats actuels du projet, comme « Nouvelle version » d'un premier produit.
    assert_eq!(version.contracts[0].file, "contracts/commandes.yaml");
    assert_eq!(version.contracts[0].version, "2.5.0");
    let anomaly = ano_files::anomaly(root, &products, &id).unwrap().anomaly;
    assert_eq!(
        (anomaly.product.as_str(), anomaly.version.as_str()),
        ("boutique", "boutique-v1")
    );
    assert_eq!(anomaly.attachments.len(), 4, "pièces jointes comprises");
}

#[test]
fn cg9_un_produit_ou_une_version_du_meme_nom_sont_repris() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    project(root);
    store::update(root, |p| p.create_product("Boutique")).unwrap();
    report(root, &place("boutique", "v1"), "Location absent").unwrap();
    // Une autre fenêtre a créé la version entre-temps : elle sert aussi.
    report(root, &place("BOUTIQUE", "V1"), "Location absent encore").unwrap();
    // Une autre version se place après la dernière.
    report(root, &place("Boutique", "v2"), "Location absent en v2").unwrap();
    let products = store::read(root).unwrap();
    assert_eq!(products.products.len(), 1);
    let numbers: Vec<_> = products.products[0]
        .versions
        .iter()
        .map(|v| v.number.as_str())
        .collect();
    assert_eq!(numbers, ["v1", "v2"]);
    assert_eq!(ano_files::view(root, &products).anomalies.len(), 3);
}

#[test]
fn cg9_un_refus_ne_cree_rien() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    project(root);
    let refused = |place: &NewAnomalyPlace, title: &str| report(root, place, title).unwrap_err();
    assert_eq!(
        refused(&place("  ", "v1"), "Location absent").message,
        "Donnez un nom de produit."
    );
    assert_eq!(
        refused(&place("Boutique", ""), "Location absent").message,
        "Donnez un numéro ou libellé de version."
    );
    // Le produit serait créé, mais pas l'anomalie : ni l'un ni l'autre.
    refused(&place("Boutique", "v1"), " ");
    assert!(!store::path(root).exists());
    assert!(!root.join("recette/anomalies").exists());
    // Un fichier déjà là retrouve son texte, à l'octet près.
    let text = "# À nous\nformat: 1\nproducts:\n- id: boutique\n  name: Boutique\n  versions: []\n";
    fs::write(store::path(root), text).unwrap();
    refused(&place("Boutique", "v1"), " ");
    assert_eq!(fs::read_to_string(store::path(root)).unwrap(), text);
    // Illisible, il n'est jamais réécrit (R1).
    fs::write(store::path(root), "products: 12\n").unwrap();
    refused(&place("Boutique", "v1"), "Location absent");
    assert_eq!(
        fs::read_to_string(store::path(root)).unwrap(),
        "products: 12\n"
    );
}

// --- Statuts, rejeu et fichiers (AN2, R1) ---------------------------------------------------

#[test]
fn an2_statuts_dates_et_signes_cloture_par_le_seul_rejeu_reussi() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    let id = create(root, &products);
    let step = |to, comment: &str| {
        ano_files::update(root, &id, |a| {
            anomalies::set_status(a, to, comment, "Marc", "2026-11-06T14:02")
        })
    };
    step(AnomalyStatus::Acknowledged, "Reproduit").unwrap();
    step(AnomalyStatus::InProgress, "").unwrap();
    // Clôturer passe par le rejeu (R7).
    assert!(step(AnomalyStatus::Closed, "").is_err());
    step(AnomalyStatus::ToVerify, "").unwrap();
    let close = |a: &mut anomalies::Anomaly| {
        anomalies::close(
            a,
            Resolution {
                fixed_in: "livraison 3.0.4".to_owned(),
                info: "Le contrôleur ajoute l'en-tête.".to_owned(),
                ..Default::default()
            },
            "Julien",
            "2026-11-08T09:20",
        )
    };
    assert!(ano_files::update(root, &id, close).is_err(), "sans rejeu");
    // Rejeu en échec : clôture refusée, la réouverture vide le rejeu.
    ano_files::update(root, &id, |a| {
        anomalies::record_replay(
            a,
            false,
            vec!["headers.Location absent ✕".into()],
            "Julien",
            "2026-11-08T09:15",
        );
        Ok(())
    })
    .unwrap();
    let view = ano_files::anomaly(root, &products, &id).unwrap();
    assert!(!view.can_close);
    assert!(
        ano_files::update(root, &id, close).is_err(),
        "rejeu en échec"
    );
    step(AnomalyStatus::InProgress, "Toujours absent").unwrap();
    assert!(
        ano_files::anomaly(root, &products, &id)
            .unwrap()
            .anomaly
            .replay
            .is_none()
    );
    // Rejeu réussi : la clôture garde la résolution.
    ano_files::update(root, &id, |a| {
        anomalies::record_replay(
            a,
            true,
            vec!["headers.Location existe ✓".into()],
            "Julien",
            "2026-11-09T09:15",
        );
        Ok(())
    })
    .unwrap();
    assert!(ano_files::anomaly(root, &products, &id).unwrap().can_close);
    let closed = ano_files::update(root, &id, close).unwrap();
    assert_eq!(closed.status, AnomalyStatus::Closed);
    assert_eq!(
        closed.resolution.as_ref().map(|r| r.fixed_in.as_str()),
        Some("livraison 3.0.4")
    );
    let last = closed.history.last().unwrap();
    assert_eq!(
        (last.by.as_str(), last.at.as_str()),
        ("Julien", "2026-11-08T09:20")
    );
    // Clôturée : seule la réouverture en correction reste.
    assert!(step(AnomalyStatus::Acknowledged, "").is_err());
    assert!(ano_files::update(root, &id, |a| anomalies::occurrence(a, "", "J", "t")).is_err());
    let view = ano_files::view(root, &products);
    let v3 = &products.products[0].versions[3].id;
    let v = view.products[0]
        .versions
        .iter()
        .find(|x| &x.id == v3)
        .unwrap();
    assert_eq!((v.open, v.closed), (0, 1));
}

#[test]
fn r1_un_fichier_illisible_est_signale_et_jamais_reecrit() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    let id = create(root, &products);
    let file = fs::read_dir(root.join("recette/anomalies/boutique"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path()
        .join("recette-fonctionnelle")
        .join(format!("{id}.yml"));
    fs::write(&file, "id: [").unwrap();
    let view = ano_files::view(root, &products);
    assert!(view.anomalies.is_empty());
    assert_eq!(view.problems.len(), 1);
    assert!(ano_files::update(root, &id, |a| anomalies::comment(a, "x", "J", "t")).is_err());
    assert_eq!(fs::read_to_string(&file).unwrap(), "id: [");
    // Son numéro reste pris (R5).
    assert_eq!(create(root, &products), "ANO-0002");
}

/// ES4 : une anomalie reprend la requête envoyée, secrets masqués sous toutes leurs formes.
#[tokio::test]
async fn es4_aucun_secret_encode_dans_la_piece_jointe() {
    let server = wiremock::MockServer::start().await;
    wiremock::Mock::given(wiremock::matchers::method("POST"))
        .respond_with(wiremock::ResponseTemplate::new(201).set_body_string("{}"))
        .mount(&server)
        .await;
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("projet");
    fs::create_dir_all(&root).unwrap();
    environment::init(&root).unwrap();
    let products = setup(&root);
    let ctx = ProjectCtx {
        id: Uuid::from_u128(1),
        root: root.clone(),
        data_dir: dir.path().join("data"),
    };
    let bench = Workbench::new(Arc::new(MemorySecretStore::default()));
    let mut env = environment::list(&root).remove(0);
    env.variables = vec![Variable {
        name: "baseUrl".into(),
        value: server.uri(),
    }];
    env.locals = vec!["motDePasse".into()];
    let name = env.name.clone();
    bench.save_environment(&ctx, &env, Some(&name)).unwrap();
    bench
        .set_local(&ctx, &name, "motDePasse", "S3cret!pass word", true)
        .unwrap();
    let mut result = failed_result();
    let mut request = result.request.clone().unwrap();
    request.method = Method::Post;
    request.auth = Auth {
        kind: AuthKind::Basic,
        username: "alice".into(),
        password: "{{motDePasse}}".into(),
        ..Auth::default()
    };
    let outcome = bench
        .send(&ctx, Uuid::new_v4(), &name, request, false)
        .await
        .unwrap();
    result.outcome = Some(outcome);
    let draft = ano_files::propose(&root, &products, &result).unwrap().draft;
    let id = ano_files::create(
        &root,
        &products,
        draft,
        Some(&result),
        "J",
        "2026-11-06T10:47",
    )
    .unwrap();
    let text = ano_files::attachment(&root, &id, "requete-envoyee.txt").unwrap();
    assert!(text.contains("Authorization: Basic ••••\n"), "{text}");
    // « alice:S3cret!pass word »
    assert!(!text.contains("YWxpY2U6UzNjcmV0IXBhc3Mgd29yZA"), "{text}");
}
