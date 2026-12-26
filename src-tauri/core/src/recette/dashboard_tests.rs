//! Tableau de bord (`docs/plan-v8.md`, lot B : TB1 à TB5, R5, R6).

use std::path::Path;

use serde_json::json;

use super::camp_files;
use super::campaigns::{Evolution, ExecutedTest, TestOutcome};
use super::dashboard::{self, DashboardTarget, EnvOutcome, FailureCategory, VersionStatus};
use super::decision_tests::{CREER, PAYER, anomaly, record, setup};
use super::store;
use crate::workbench::{RunItem, TestFailure};

fn item(
    status: &str,
    assertions: serde_json::Value,
    error: Option<&str>,
    network: bool,
) -> RunItem {
    serde_json::from_value(json!({
        "path": "t/etape.yml",
        "name": "Créer",
        "method": "POST",
        "status": status,
        "httpStatus": null,
        "durationMs": 64,
        "slow": false,
        "assertions": assertions,
        "error": error,
        "network": network,
    }))
    .unwrap()
}

#[test]
fn r5_categorie_d_un_echec() {
    let ko = item(
        "failed",
        json!([{ "id": "a", "target": "headers.Location", "passed": false,
                 "message": "en-tête absent de la réponse", "actual": null }]),
        None,
        false,
    );
    assert_eq!(dashboard::category(&[&ko]), FailureCategory::Product);
    let net = item("error", json!([]), Some("Délai dépassé"), true);
    assert_eq!(dashboard::category(&[&net]), FailureCategory::Environment);
    let var = item(
        "error",
        json!([]),
        Some("Variable « token » absente"),
        false,
    );
    assert_eq!(dashboard::category(&[&var]), FailureCategory::Test);
    // Sans ligne en échec : allé jusqu'à une « Fin en échec », ou empêché de commencer.
    let ok = item("passed", json!([]), None, false);
    let skipped = item("skipped", json!([]), None, false);
    assert_eq!(dashboard::category(&[&ok]), FailureCategory::Product);
    assert_eq!(dashboard::category(&[&skipped]), FailureCategory::Test);
    // Un test réussi ne garde que sa durée.
    let t = dashboard::executed_test("t", TestOutcome::Passed, &[&ok], None);
    assert_eq!((t.category, t.duration_ms), (None, Some(64)));
    let failure = TestFailure {
        step_number: Some(2),
        step: Some("Créer".to_owned()),
        cause: "headers.Location — en-tête absent de la réponse".to_owned(),
    };
    let t = dashboard::executed_test("t", TestOutcome::Failed, &[&ok, &ko], Some(&failure));
    assert_eq!(t.category, Some(FailureCategory::Product));
    assert_eq!(t.cause, Some(failure.cause));
    assert_eq!((t.step_number, t.step), (failure.step_number, failure.step));
}

fn exec(n: u32, outcomes: &[(&str, TestOutcome)]) -> super::campaigns::Execution {
    serde_saphyr::from_str::<super::campaigns::Execution>(&format!(
        "environment: Recette\nnumber: {n}\nstarted: 2026-11-0{n}T10:00\nfinished: 2026-11-0{n}T10:01\ntests: []\n"
    ))
    .map(|mut e| {
        e.tests = outcomes
            .iter()
            .map(|(p, o)| ExecutedTest::new(*p, *o))
            .collect();
        e
    })
    .unwrap()
}

#[test]
fn r6_instables_et_recurrents() {
    use TestOutcome::{Failed as F, Passed as P};
    let e1 = exec(1, &[("a", P), ("b", P), ("c", F), ("d", F)]);
    let e2 = exec(2, &[("a", P), ("b", F), ("c", F), ("d", P)]);
    let e3 = exec(3, &[("a", P), ("b", F), ("c", F), ("d", P)]);
    let names = std::collections::BTreeMap::new();
    let flaky = dashboard::flaky(&[&e1, &e2, &e3], &names);
    let texts: Vec<(&str, &str, bool)> = flaky
        .iter()
        .map(|f| (f.path.as_str(), f.text.as_str(), f.recurrent))
        .collect();
    assert_eq!(
        texts,
        vec![
            ("b", "réussi, échoué, échoué", false),
            ("c", "toujours en échec depuis E1", true),
            ("d", "échoué, réussi, réussi", false),
        ]
    );
    let e4 = exec(4, &[("a", P), ("b", P), ("c", F), ("d", F)]);
    let flaky = dashboard::flaky(&[&e2, &e3, &e4], &names);
    let b = flaky.iter().find(|f| f.path == "b").unwrap();
    assert!(b.text.ends_with("corrigé à E4"), "{}", b.text);
    let d = flaky.iter().find(|f| f.path == "d").unwrap();
    assert!(d.text.ends_with("régression à E4"), "{}", d.text);
}

fn failed(path: &str, category: FailureCategory, cause: &str) -> ExecutedTest {
    let mut t = ExecutedTest::new(path, TestOutcome::Failed);
    t.category = Some(category);
    t.cause = Some(cause.into());
    t
}

fn record_tests(root: &Path, v: &str, id: &str, started: &str, tests: Vec<ExecutedTest>) {
    camp_files::record_execution(
        root,
        v,
        id,
        "Recette",
        started.into(),
        started.into(),
        false,
        tests,
    )
    .unwrap();
}

#[test]
fn tb1_tb2_produits_et_versions() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let (v2, id) = setup(root);
    record(
        root,
        &v2,
        &id,
        "Recette",
        "2026-11-04T09:12",
        TestOutcome::Failed,
    );
    anomaly(root, "ANO-0001", &v2, "Recette", "major", "created");
    let products = store::read(root).unwrap();
    let view = dashboard::products_view(root, &products);
    let card = &view.products[0];
    assert_eq!(card.name, "Boutique");
    let v = card.versions.iter().find(|c| c.id == v2).unwrap();
    assert_eq!(v.pass_rate, Some(50));
    assert_eq!(view.activity[0].text, "Complète · Recette · E1 · 1 échec");
    assert!(view.activity[0].failed);

    let product = dashboard::product_view(root, &products, "boutique").unwrap();
    let row = product.versions.iter().find(|r| r.id == v2).unwrap();
    assert_eq!(row.defects, 1);
    let states: Vec<(&str, EnvOutcome)> = row
        .environments
        .iter()
        .map(|e| (e.environment.as_str(), e.outcome))
        .collect();
    assert!(states.contains(&("Recette", EnvOutcome::Failed)));
    assert!(states.contains(&("Préprod", EnvOutcome::NotRun)));
    assert!(dashboard::product_view(root, &products, "inconnu").is_err());
}

#[test]
fn tb3_tb4_une_version_ses_echecs_et_la_categorie_changee() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let (v2, id) = setup(root);
    record_tests(
        root,
        &v2,
        &id,
        "2026-11-04T09:12",
        vec![
            failed(CREER, FailureCategory::Product, "headers.Location — absent"),
            ExecutedTest::new(PAYER, TestOutcome::Passed),
        ],
    );
    record_tests(
        root,
        &v2,
        &id,
        "2026-11-05T14:40",
        vec![
            failed(CREER, FailureCategory::Product, "headers.Location — absent"),
            failed(PAYER, FailureCategory::Environment, "Délai dépassé"),
        ],
    );
    anomaly(root, "ANO-0042", &v2, "Recette", "major", "created");
    let products = store::read(root).unwrap();
    let view = dashboard::version_view(root, &products, &v2, Some("Recette")).unwrap();
    assert_eq!(view.environment.as_deref(), Some("Recette"));
    let e = view.execution.as_ref().unwrap();
    assert_eq!((e.number, e.passed, e.failed, e.broken), (2, 0, 1, 1));
    assert_eq!(view.trend.len(), 2);
    let counts: Vec<u32> = view.categories.iter().map(|c| c.count).collect();
    assert_eq!(counts, vec![1, 0, 1]);
    assert_eq!(view.failures.len(), 2);
    let creer = view.failures.iter().find(|f| f.path == CREER).unwrap();
    assert_eq!(creer.anomaly.as_deref(), Some("ANO-0042"));
    assert_eq!(creer.evolution, Evolution::AlwaysFailed);
    assert_eq!(creer.history.len(), 2);
    assert_eq!(creer.history[0].number, 2, "le plus récent d'abord");
    let payer = view.failures.iter().find(|f| f.path == PAYER).unwrap();
    assert!(payer.flaky);
    assert_eq!(view.anomalies.len(), 1);
    assert!(view.exit.is_some());
    assert_eq!(view.state, VersionStatus::Planned);

    camp_files::set_category(
        root,
        &v2,
        &id,
        "Recette",
        2,
        PAYER,
        FailureCategory::Product,
    )
    .unwrap();
    let view = dashboard::version_view(root, &products, &v2, Some("Recette")).unwrap();
    let payer = view.failures.iter().find(|f| f.path == PAYER).unwrap();
    assert_eq!(payer.category, FailureCategory::Product);
    assert!(payer.recategorized);
    assert!(
        camp_files::set_category(root, &v2, &id, "Recette", 1, PAYER, FailureCategory::Test)
            .is_err(),
        "un test réussi n'a pas de catégorie"
    );
}

#[test]
fn tb5_exports_html_et_pdf() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let (v2, id) = setup(root);
    record(
        root,
        &v2,
        &id,
        "Recette",
        "2026-11-04T09:12",
        TestOutcome::Failed,
    );
    let products = store::read(root).unwrap();
    for target in [
        DashboardTarget::Products,
        DashboardTarget::Product {
            product: "boutique".into(),
        },
        DashboardTarget::Version {
            version: v2.clone(),
            environment: Some("Recette".into()),
            failures: false,
        },
        DashboardTarget::Version {
            version: v2.clone(),
            environment: None,
            failures: true,
        },
    ] {
        let doc = dashboard::export_doc(root, &products, &target, "boutique-tests", "09/12/2026")
            .unwrap();
        let html = doc.to_html();
        assert!(html.contains("boutique-tests"));
        assert!(!html.contains("<script"));
        assert!(doc.to_pdf().starts_with(b"%PDF-"));
        assert!(!dashboard::export_name(&target, &products).is_empty());
        if matches!(target, DashboardTarget::Product { .. }) {
            assert_eq!(doc.subtitle, "5 versions métier · 0 exigence en vigueur");
        }
    }
    let target: DashboardTarget =
        serde_json::from_value(json!({ "level": "version", "version": v2 })).unwrap();
    assert_eq!(
        dashboard::export_name(&target, &products),
        "tableau-de-bord-boutique-v2"
    );
}
