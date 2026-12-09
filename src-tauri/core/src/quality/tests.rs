//! Note de qualité (NQ1, NQ2, R4) : barème, actions, dossier sur disque.

use super::*;
use crate::request::model::{
    Assertion, Body, BodyKind, Extraction, Method, Operator, Origin, Scalar,
};

fn assertion(target: &str, value: Scalar) -> Assertion {
    Assertion {
        id: String::new(),
        target: target.to_owned(),
        operator: Operator::Equals,
        value: Some(value),
        origin: Origin::Manual,
        enabled: true,
    }
}

fn duration() -> Assertion {
    Assertion {
        operator: Operator::LessThan,
        ..assertion("responseTime", Scalar::Int(800))
    }
}

/// Créer puis lire une commande, comme 4.11-a : statut et corps vérifiés, id passé.
fn good_steps() -> (Request, Request) {
    let mut create = Request::new("Créer");
    create.method = Method::Post;
    create.url = "{{baseUrl}}/orders".to_owned();
    create.body = Body::raw(BodyKind::Json, r#"{"sku":"{{sku}}","qty":2}"#.to_owned());
    create.assertions = vec![
        assertion("status", Scalar::Int(201)),
        assertion("body.status", Scalar::Text("pending".to_owned())),
        duration(),
    ];
    create.extractions = vec![Extraction {
        name: "order.id".to_owned(),
        source: "body.id".to_owned(),
        enabled: true,
        scope: Default::default(),
    }];
    let mut read = Request::new("Lire");
    read.url = "{{baseUrl}}/orders/{{order.id}}".to_owned();
    read.assertions = vec![
        assertion("status", Scalar::Int(200)),
        assertion("body.id", Scalar::Text("{{order.id}}".to_owned())),
        duration(),
    ];
    (create, read)
}

fn ops() -> Vec<Operation<'static>> {
    vec![
        Operation {
            key: "POST /orders",
            contract: "contracts/boutique.yaml",
        },
        Operation {
            key: "GET /orders/{id}",
            contract: "contracts/boutique.yaml",
        },
    ]
}

fn run(steps: &[(&str, &Request)], operations: &[Operation<'_>]) -> TestQuality {
    let steps: Vec<Step<'_>> = steps
        .iter()
        .map(|(path, request)| Step { path, request })
        .collect();
    score("Commandes/Commander", "Commander", &steps, operations).expect("note")
}

#[test]
fn nq1_un_test_complet_vaut_a_100() {
    let (create, read) = good_steps();
    let q = run(&[("c.yml", &create), ("l.yml", &read)], &ops());
    assert_eq!(q.score, 100);
    assert_eq!(q.grade, "A");
    assert!(
        q.criteria
            .iter()
            .all(|c| c.mark == Mark::Met && c.action.is_none())
    );
    assert_eq!(q.lost, "");
    assert_eq!(q.criteria[3].detail, "order.id extrait puis relu");
}

#[test]
fn nq1_chaque_point_perdu_nomme_son_action() {
    let (mut create, mut read) = good_steps();
    // Valeur en dur, durée par défaut, aucune opération pour la lecture, corps non vérifié.
    create.body = Body::raw(
        BodyKind::Json,
        r#"{"sku":"SKU-42","price":"59.90"}"#.to_owned(),
    );
    read.url = "{{baseUrl}}/commandes/{{order.id}}".to_owned();
    read.assertions = vec![
        assertion("status", Scalar::Int(200)),
        Request::new("x").assertions.remove(0),
    ];
    create.assertions.retain(|a| a.target != "responseTime");
    let q = run(&[("c.yml", &create), ("l.yml", &read)], &ops());
    let by = |id| q.criteria.iter().find(|c| c.id == id).expect("critère");

    assert_eq!(by(CriterionId::Status).points, 20);
    let body = by(CriterionId::Body);
    assert_eq!((body.points, body.mark), (10, Mark::Partial));
    let action = body.action.as_ref().expect("action");
    assert_eq!((action.step.as_str(), action.assertion), ("l.yml", true));
    let contract = by(CriterionId::Contract);
    assert_eq!(
        contract.detail,
        "l'étape 2 n'appelle aucune opération d'un contrat"
    );
    assert_eq!(contract.points, 7);
    assert_eq!(
        contract.action.as_ref().and_then(|a| a.contract.as_deref()),
        Some("contracts/boutique.yaml")
    );
    let literals = by(CriterionId::Literals);
    assert_eq!(literals.detail, "2 valeurs : « SKU-42 », « 59.90 »");
    assert_eq!(literals.points, 0);
    let duration = by(CriterionId::Duration);
    assert_eq!(duration.detail, "durée par défaut (5 s)");
    assert_eq!(duration.mark, Mark::Missed);
    assert_eq!(
        duration.action.as_ref().map(|a| a.label.as_str()),
        Some("Fixer une durée")
    );
    assert_eq!(q.score, 20 + 10 + 7 + 15);
    assert_eq!(q.grade, "C");
    assert_eq!(q.lost, "corps non vérifié, contrat, valeurs en dur, durée");
}

#[test]
fn nq1_sans_contrat_ni_donnees_passees() {
    let (create, mut read) = good_steps();
    read.url = "{{baseUrl}}/orders/1".to_owned();
    read.assertions.retain(|a| a.target != "body.id");
    let q = run(&[("c.yml", &create), ("l.yml", &read)], &[]);
    let data = &q.criteria[3];
    assert_eq!(data.mark, Mark::Missed);
    assert_eq!(data.action.as_ref().map(|a| a.step.as_str()), Some("c.yml"));
    assert_eq!(q.criteria[2].detail, "aucun contrat dans le projet");
    assert!(q.criteria[2].action.is_none());
}

#[test]
fn nq1_bareme() {
    assert_eq!(
        [100, 85, 84, 65, 64, 45, 44, 25, 24, 0].map(grade),
        ["A", "A", "B", "B", "C", "C", "D", "D", "E", "E"]
    );
    let total: u8 = [
        CriterionId::Status,
        CriterionId::Body,
        CriterionId::Contract,
        CriterionId::Data,
        CriterionId::Literals,
        CriterionId::Duration,
    ]
    .iter()
    .map(|c| c.max())
    .sum();
    assert_eq!(total, 100);
}

#[test]
fn nq2_dossier_moyenne_et_repartition_sur_disque() {
    let dir = tempfile::tempdir().expect("dossier");
    let root = dir.path();
    std::fs::write(
        root.join("opencollection.yml"),
        "opencollection: 1.0.0\ninfo:\n  name: boutique-tests\n",
    )
    .expect("projet");
    let (create, read) = good_steps();
    let write = |path: &str, request: &Request| {
        let file = root.join(path);
        std::fs::create_dir_all(file.parent().expect("parent")).expect("dossier");
        crate::request::file::write(&file, request).expect("écrit");
    };
    write("Commandes/Commander/c.yml", &create);
    write("Commandes/Commander/l.yml", &read);
    let mut bare = Request::new("Lister");
    bare.assertions = vec![assertion("status", Scalar::Int(200))];
    write("Commandes/Lister/l.yml", &bare);

    let one = super::test(root, "Commandes/Commander")
        .expect("lu")
        .expect("test");
    assert_eq!(one.name, "Commander");
    assert_eq!(one.criteria[0].detail, "2 / 2 étapes");

    let folder = folder(root, "Commandes").expect("dossier");
    assert_eq!(folder.tests.len(), 2);
    let scores: Vec<u8> = folder.tests.iter().map(|t| t.score).collect();
    let average = folder.average.expect("moyenne");
    assert_eq!(
        usize::from(average),
        (usize::from(scores[0]) + usize::from(scores[1])).div_ceil(2)
    );
    assert_eq!(folder.distribution.iter().sum::<u32>(), 2);
    assert!(super::test(root, "Commandes").expect("lu").is_none());
}
