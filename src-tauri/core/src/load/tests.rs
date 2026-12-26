//! Tests de la charge (CH1, CH2 ; R5, R7).

use std::sync::Arc;
use std::time::Duration;

use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::run::{self, Loads, Sink};
use super::*;
use crate::environment::{self, Variable};
use crate::secrets::MemorySecretStore;
use crate::workbench::{ProjectCtx, Workbench};

fn sample(at_ms: u64, step: usize, duration_ms: u32, ok: bool) -> Sample {
    Sample {
        at_ms,
        step,
        duration_ms,
        ok,
    }
}

fn empty_report(settings: Settings) -> Report {
    Report {
        id: Uuid::nil(),
        project: Uuid::nil(),
        test: "Commandes/Commander".into(),
        title: "Commander".into(),
        environment: "Local".into(),
        settings,
        state: State::Running,
        started_at: 0,
        elapsed_ms: 0,
        requests: 0,
        throughput: 0.0,
        median_ms: 0,
        p95_ms: 0,
        p99_ms: 0,
        errors_pct: 0.0,
        thresholds: Vec::new(),
        passed: true,
        breach: None,
        series: Vec::new(),
        steps: Vec::new(),
    }
}

#[test]
fn r7_percentiles_au_rang_le_plus_proche_sur_toutes_les_mesures() {
    let sorted: Vec<u32> = (1..=100).collect();
    assert_eq!(percentile(&sorted, 50.0), 50);
    assert_eq!(percentile(&sorted, 95.0), 95);
    assert_eq!(percentile(&sorted, 99.0), 99);
    assert_eq!(percentile(&[7], 95.0), 7);
    assert_eq!(percentile(&[], 95.0), 0);
    assert_eq!(percentile(&[10, 20, 30], 50.0), 20);
}

#[test]
fn la_montee_ajoute_les_utilisateurs_un_a_un() {
    let p = Profile {
        users: 10,
        ramp_secs: 10,
        duration_secs: 60,
        pause_ms: 0,
    };
    assert_eq!(users_at(&p, 0), 1);
    assert_eq!(users_at(&p, 999), 1);
    assert_eq!(users_at(&p, 1000), 2);
    assert_eq!(users_at(&p, 4500), 5);
    assert_eq!(users_at(&p, 10_000), 10);
    assert_eq!(start_of(&p, 0), 0);
    assert_eq!(start_of(&p, 9), 9000);
    let flat = Profile { ramp_secs: 0, ..p };
    assert_eq!(users_at(&flat, 0), 10);
}

#[test]
fn un_reglage_hors_bornes_est_refuse() {
    let ok = Settings::default();
    assert!(validate(&ok).is_ok());
    let mut s = ok;
    s.profile.users = 0;
    assert!(validate(&s).unwrap_err().contains("utilisateurs"));
    let mut s = ok;
    s.profile.ramp_secs = 500;
    assert_eq!(
        validate(&s).unwrap_err(),
        "La montée ne peut pas dépasser la durée."
    );
    let mut s = ok;
    s.thresholds.errors_pct = Some(120.0);
    assert!(validate(&s).is_err());
}

#[test]
fn ch2_chiffres_courbes_etapes_et_seuil_depasse() {
    let settings = Settings {
        profile: Profile {
            users: 4,
            ramp_secs: 4,
            duration_secs: 4,
            pause_ms: 0,
        },
        thresholds: Thresholds::default(),
    };
    let mut report = empty_report(settings);
    let mut samples = Vec::new();
    // Secondes 1 et 2 rapides, 3 et 4 lentes (au-delà de 500 ms) ; une erreur sur l'étape 2.
    for second in 0..4u64 {
        for i in 0..10u64 {
            let slow = second >= 2;
            samples.push(sample(
                second * 1000 + i * 50,
                (i % 2) as usize,
                if slow { 700 } else { 100 },
                !(second == 3 && i == 1),
            ));
        }
    }
    summarize(
        &mut report,
        &samples,
        &["Créer une commande".into(), "Payer".into()],
        4000,
    );
    assert_eq!(report.requests, 40);
    assert!((report.throughput - 10.0).abs() < 1e-9);
    assert_eq!(report.median_ms, 100);
    assert_eq!(report.p95_ms, 700);
    assert!((report.errors_pct - 2.5).abs() < 1e-9);
    assert_eq!(report.series.len(), 4);
    assert_eq!(report.series[2].p95_ms, 700);
    assert_eq!(report.series[0].users, 1);
    assert_eq!(report.series[3].users, 4);
    assert_eq!(report.steps[1].count, 20);
    assert!((report.steps[1].errors_pct - 5.0).abs() < 1e-9);
    assert!(!report.passed);
    let kinds: Vec<(ThresholdKind, bool)> = report
        .thresholds
        .iter()
        .map(|t| (t.kind, t.passed))
        .collect();
    assert_eq!(
        kinds,
        [
            (ThresholdKind::P95, false),
            (ThresholdKind::Errors, false),
            (ThresholdKind::Throughput, false),
        ]
    );
    assert_eq!(
        report.breach.as_deref(),
        Some("95e centile à 700 ms pour 500 ms au plus, à partir de 3 utilisateurs.")
    );
    // Dès la première seconde, un seul utilisateur est parti.
    let slow: Vec<Sample> = (0..10).map(|i| sample(i * 50, 0, 700, true)).collect();
    summarize(&mut report, &slow, &["Payer".into()], 4000);
    assert_eq!(
        report.breach.as_deref(),
        Some("95e centile à 700 ms pour 500 ms au plus, à partir de 1 utilisateur.")
    );
    assert_eq!(duration_text(1900.0), "1,9 s");
    assert_eq!(number_text(0.4), "0,4");
    assert_eq!(number_text(48.0), "48");
}

#[test]
fn un_seuil_absent_n_est_pas_juge() {
    let mut report = empty_report(Settings {
        profile: Profile::default(),
        thresholds: Thresholds {
            p95_ms: None,
            errors_pct: None,
            throughput: Some(1.0),
        },
    });
    summarize(&mut report, &[sample(10, 0, 30, true)], &["A".into()], 1000);
    assert_eq!(report.thresholds.len(), 1);
    assert!(report.passed);
    assert!(report.breach.is_none());
}

#[test]
fn q4_vingt_charges_gardees_sur_le_poste() {
    let dir = tempfile::tempdir().unwrap();
    let project = Uuid::new_v4();
    for i in 0..23u64 {
        let mut r = empty_report(Settings::default());
        r.id = Uuid::new_v4();
        r.project = project;
        r.started_at = 1000 + i;
        r.test = if i == 22 { "Autre".into() } else { "T".into() };
        save(dir.path(), &r).unwrap();
    }
    let all = list(dir.path(), project);
    assert_eq!(all.len(), MAX_KEPT);
    assert_eq!(all[0].started_at, 1022);
    assert_eq!(last(dir.path(), project, "T").unwrap().started_at, 1021);
    assert!(find(dir.path(), project, all[3].id).is_some());
}

// ---------------------------------------------------------------- moteur

struct Fixture {
    _dir: tempfile::TempDir,
    ctx: ProjectCtx,
    bench: Arc<Workbench>,
}

const CREER: &str = "info:\n  name: Créer une commande\n  type: http\n  seq: 1\nhttp:\n  method: POST\n  url: \"{{baseUrl}}/orders\"\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: \"201\"\n  actions:\n    - type: set-variable\n      phase: after-response\n      selector:\n        expression: res.body.id\n        method: jsonq\n      variable:\n        name: order.id\n        scope: runtime\n";
const LIRE: &str = "info:\n  name: Lire la commande\n  type: http\n  seq: 2\nhttp:\n  method: GET\n  url: \"{{baseUrl}}/orders/{{order.id}}\"\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: \"200\"\n";

fn fixture(base: &str, protected: bool) -> Fixture {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("projet");
    std::fs::create_dir_all(root.join("Commandes/Commander")).unwrap();
    environment::init(&root).unwrap();
    std::fs::write(root.join("Commandes/Commander/1-creer.yml"), CREER).unwrap();
    std::fs::write(root.join("Commandes/Commander/2-lire.yml"), LIRE).unwrap();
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
    env.protected = protected;
    env.variables = vec![Variable {
        name: "baseUrl".into(),
        value: base.into(),
    }];
    f.bench
        .save_environment(&f.ctx, &env, Some("Local"))
        .unwrap();
    f
}

async fn server() -> MockServer {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/orders"))
        .respond_with(ResponseTemplate::new(201).set_body_json(serde_json::json!({ "id": 7 })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/orders/7"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(serde_json::json!({ "id": 7 }))
                .set_delay(Duration::from_millis(20)),
        )
        .mount(&server)
        .await;
    server
}

fn channel() -> (Sink, tokio::sync::mpsc::UnboundedReceiver<Report>) {
    let (tx, rx) = tokio::sync::mpsc::unbounded_channel();
    let sink: Sink = Arc::new(move |r: &Report| {
        let _ = tx.send(r.clone());
    });
    (sink, rx)
}

async fn until_done(rx: &mut tokio::sync::mpsc::UnboundedReceiver<Report>) -> (Report, usize) {
    let mut ticks = 0;
    loop {
        let r = tokio::time::timeout(Duration::from_secs(20), rx.recv())
            .await
            .expect("la charge finit")
            .expect("un état");
        if r.state != State::Running {
            return (r, ticks);
        }
        ticks += 1;
    }
}

fn settings(duration_secs: u32) -> Settings {
    Settings {
        profile: Profile {
            users: 3,
            ramp_secs: 1,
            duration_secs,
            pause_ms: 50,
        },
        thresholds: Thresholds::default(),
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn ch1_ch2_chaque_utilisateur_joue_le_test_en_boucle_avec_ses_variables() {
    let server = server().await;
    let f = fixture(&server.uri(), false);
    let loads = Arc::new(Loads::default());
    let plan = run::plan(&loads, &f.bench, &f.ctx, "Commandes/Commander", "Local").unwrap();
    assert_eq!(plan.steps, ["Créer une commande", "Lire la commande"]);
    assert!(plan.refused.is_none());
    assert_eq!(plan.settings, Settings::default());
    let (sink, mut rx) = channel();
    let first = run::start(
        loads.clone(),
        f.bench.clone(),
        f.ctx.clone(),
        "Commandes/Commander".into(),
        "Local".into(),
        settings(2),
        false,
        sink,
    )
    .await
    .unwrap();
    assert_eq!(first.state, State::Running);
    assert!(loads.running_for(f.ctx.id, "Commandes/Commander").is_some());
    let (report, ticks) = until_done(&mut rx).await;
    assert!(ticks >= 1, "suivi chaque seconde");
    assert_eq!(report.state, State::Finished);
    assert_eq!(report.elapsed_ms, 2000);
    assert!(report.requests >= 6, "{} étapes", report.requests);
    // L'étape 2 lit l'identifiant extrait par l'étape 1 de son utilisateur.
    assert!(report.steps[1].count > 0);
    assert!(report.steps[1].errors_pct.abs() < 1e-9);
    assert!(report.steps[1].median_ms >= 20);
    assert!(loads.running_for(f.ctx.id, "Commandes/Commander").is_none());
    // Gardée sur le poste, jamais dans le projet (Q4) ; les réglages sont repris.
    assert_eq!(
        last(&f.ctx.data_dir, f.ctx.id, "Commandes/Commander")
            .unwrap()
            .id,
        report.id
    );
    assert!(!f.ctx.root.join("charge").exists());
    let again = run::plan(&loads, &f.bench, &f.ctx, "Commandes/Commander", "Local").unwrap();
    assert_eq!(again.settings, settings(2));
}

#[tokio::test(flavor = "multi_thread")]
async fn r7_arreter_met_fin_a_la_charge() {
    let server = server().await;
    let f = fixture(&server.uri(), false);
    let loads = Arc::new(Loads::default());
    let (sink, mut rx) = channel();
    let first = run::start(
        loads.clone(),
        f.bench.clone(),
        f.ctx.clone(),
        "Commandes/Commander".into(),
        "Local".into(),
        settings(60),
        false,
        sink,
    )
    .await
    .unwrap();
    tokio::time::sleep(Duration::from_millis(400)).await;
    assert!(loads.stop(first.id));
    let (report, _) = until_done(&mut rx).await;
    assert_eq!(report.state, State::Stopped);
    assert!(report.elapsed_ms < 5000);
    assert!(!loads.stop(first.id), "déjà finie");
}

#[tokio::test(flavor = "multi_thread")]
async fn r5_un_environnement_protege_demande_confirmation() {
    let server = MockServer::start().await;
    let f = fixture(&server.uri(), true);
    let loads = Arc::new(Loads::default());
    let (sink, _rx) = channel();
    let error = run::start(
        loads,
        f.bench.clone(),
        f.ctx.clone(),
        "Commandes/Commander".into(),
        "Local".into(),
        settings(1),
        false,
        sink,
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.kind,
        crate::error::CommandErrorKind::ProtectedEnvironment
    );
    assert!(server.received_requests().await.unwrap().is_empty());
}

#[test]
fn un_dossier_qui_n_est_pas_un_test_est_refuse() {
    let f = fixture("http://localhost:1", false);
    let loads = Loads::default();
    let plan = run::plan(&loads, &f.bench, &f.ctx, "Commandes", "Local").unwrap();
    assert_eq!(
        plan.refused.as_deref(),
        Some("Une charge se règle sur un test et ses étapes.")
    );
}
