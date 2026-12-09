//! Critères de sortie, décision et PV (`docs/plan-v8.md`, lot A : CS1 à CS5, R1 à R3).

use std::fs;
use std::path::Path;

use super::camp_files::{self, NewCampaign, NewCampaignSource};
use super::campaigns::{ExecutedTest, TestOutcome};
use super::criteria::{Criterion, CriterionKind, DecisionKind, Model, Reserve};
use super::decision::{self, DecisionDraft};
use super::store;
use super::tests::{boutique, project};
use crate::error::CommandErrorKind;

const CREER: &str = "commandes/Créer une commande";
const PAYER: &str = "paiement/Payer";

fn add_test(root: &Path, path: &str) {
    let dir = root.join(path);
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join("etape.yml"),
        "info:\n  name: Étape\n  type: http\n  seq: 1\nhttp:\n  method: GET\n  url: https://exemple.test/\n",
    )
    .unwrap();
}

/// Boutique v2 : deux tests dans une campagne « Complète », deux environnements.
fn setup(root: &Path) -> (String, String) {
    project(root);
    add_test(root, PAYER);
    fs::create_dir_all(root.join("environments")).unwrap();
    fs::write(root.join("environments/recette.yml"), "name: Recette\n").unwrap();
    fs::write(root.join("environments/preprod.yml"), "name: Préprod\n").unwrap();
    let products = boutique();
    store::write(root, &products).unwrap();
    let v2 = products.products[0].versions[1].id.clone();
    camp_files::create_validation(root, &products, &v2, "2026-12-09").unwrap();
    let id = camp_files::create_campaign(
        root,
        &v2,
        &NewCampaign {
            name: "Complète".into(),
            source: NewCampaignSource::Tests {
                paths: vec![CREER.into(), PAYER.into()],
            },
        },
    )
    .unwrap();
    (v2, id)
}

fn record(root: &Path, v: &str, id: &str, env: &str, started: &str, creer: TestOutcome) {
    camp_files::record_execution(
        root,
        v,
        id,
        env,
        started.to_owned(),
        started.to_owned(),
        false,
        vec![
            ExecutedTest {
                path: CREER.into(),
                outcome: creer,
            },
            ExecutedTest {
                path: PAYER.into(),
                outcome: TestOutcome::Passed,
            },
        ],
    )
    .unwrap();
}

fn anomaly(root: &Path, id: &str, version: &str, env: &str, severity: &str, status: &str) {
    let dir = root
        .join("recette/anomalies/boutique")
        .join(version)
        .join("x");
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join(format!("{id}.yml")),
        format!(
            "format: 1\nid: {id}\ntitle: Titre {id}\nstatus: {status}\nseverity: {severity}\n\
             product: boutique\nversion: {version}\nenvironment: {env}\n\
             origin:\n  request: {CREER}/etape.yml\n"
        ),
    )
    .unwrap();
}

#[test]
fn cs1_le_modele_du_projet_par_defaut_puis_enregistre() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    assert_eq!(decision::read_model(root).unwrap(), Model::default());
    let mut model = Model::default();
    model.criteria.push(Criterion {
        kind: CriterionKind::Minor,
        threshold: 5,
    });
    model.environment = Some("Recette".into());
    decision::write_model(root, &model).unwrap();
    assert_eq!(decision::read_model(root).unwrap(), model);
    model.criteria.push(model.criteria[0]);
    assert!(decision::write_model(root, &model).is_err());
    // R1 de la V7 : un fichier illisible n'est jamais réécrit.
    fs::write(root.join("recette/criteres.yml"), "criteria: [oups").unwrap();
    assert!(decision::write_model(root, &Model::default()).is_err());
}

#[test]
fn r1_les_criteres_se_calculent_sur_la_derniere_execution_de_l_environnement() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let (v2, id) = setup(root);
    let products = store::read(root).unwrap();
    record(
        root,
        &v2,
        &id,
        "Recette",
        "2026-12-08T10:00",
        TestOutcome::Passed,
    );
    record(
        root,
        &v2,
        &id,
        "Recette",
        "2026-12-09T10:00",
        TestOutcome::Failed,
    );
    record(
        root,
        &v2,
        &id,
        "Préprod",
        "2026-12-07T10:00",
        TestOutcome::Passed,
    );
    anomaly(root, "ANO-0001", &v2, "Recette", "major", "inProgress");
    anomaly(root, "ANO-0002", &v2, "Recette", "major", "closed");
    anomaly(root, "ANO-0003", &v2, "Préprod", "blocking", "created");

    // Sans choix : l'environnement de la dernière exécution.
    let view = decision::exit(root, &products, &v2).unwrap();
    assert_eq!(view.environment.as_deref(), Some("Recette"));
    let e = view.execution.as_ref().unwrap();
    assert_eq!((e.number, e.passed, e.played, e.planned), (2, 1, 2, 2));
    assert_eq!(e.campaign, "Complète");
    assert_eq!(view.results[0].value, Some(50));
    assert!(!view.results[0].met);
    assert!(view.results[1].met, "la bloquante est sur Préprod");
    assert_eq!(view.results[2].anomalies, vec!["ANO-0001"]);
    assert_eq!(
        view.allowed,
        vec![DecisionKind::WithReserves, DecisionKind::Refused]
    );
    assert_eq!(view.proposed.len(), 2);

    // CS2 : un autre environnement, un seuil ajusté pour cette validation.
    let mut criteria = view.model.clone();
    criteria[1].threshold = 1;
    decision::set_exit(root, &v2, Some("Préprod".into()), Some(criteria)).unwrap();
    let view = decision::exit(root, &products, &v2).unwrap();
    assert_eq!(view.environment.as_deref(), Some("Préprod"));
    assert!(view.adjusted);
    assert!(view.results[1].adjusted && view.results[1].met);
    assert!(view.results.iter().all(|r| r.met));
    assert_eq!(view.allowed[0], DecisionKind::Validated);
    let err = decision::set_exit(root, &v2, Some("Inconnu".into()), None).unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::NotFound);
    // Revenir au modèle garde l'environnement choisi.
    decision::set_exit(root, &v2, None, None).unwrap();
    let view = decision::exit(root, &products, &v2).unwrap();
    assert!(!view.adjusted);
    assert_eq!(view.environment.as_deref(), Some("Préprod"));
}

#[test]
fn cs3_a_cs5_decision_pv_produit_puis_signe() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let (v2, id) = setup(root);
    let products = store::read(root).unwrap();
    record(
        root,
        &v2,
        &id,
        "Recette",
        "2026-12-09T10:00",
        TestOutcome::Failed,
    );
    anomaly(root, "ANO-0001", &v2, "Recette", "major", "inProgress");

    // R2 : « Validée » refusée tant qu'un critère manque.
    let draft = |decision| DecisionDraft {
        decision,
        reserves: vec![],
        comment: String::new(),
    };
    let err = decision::decide(
        root,
        &products,
        "boutique-tests",
        &v2,
        &draft(DecisionKind::Validated),
        "2026-12-09T14:52",
    )
    .unwrap_err();
    assert!(
        err.message.contains("critères non atteints"),
        "{}",
        err.message
    );

    let view = decision::exit(root, &products, &v2).unwrap();
    let made = decision::decide(
        root,
        &products,
        "boutique-tests",
        &v2,
        &DecisionDraft {
            decision: DecisionKind::WithReserves,
            reserves: [
                view.proposed.clone(),
                vec![Reserve {
                    text: "  Revoir l'aide en ligne ".into(),
                    anomaly: None,
                }],
            ]
            .concat(),
            comment: "Mise en production possible après correction.".into(),
        },
        "2026-12-09T14:52",
    )
    .unwrap();
    assert_eq!(made.number, 1);
    assert_eq!(made.reference, "PV-BOUTIQUE-V2-01");
    assert_eq!(made.reserves.len(), 3);
    assert_eq!(made.reserves[2].text, "Revoir l'aide en ligne");
    let pdf = decision::pv_path(root, &v2, 1, false).unwrap();
    let bytes = fs::read(&pdf).unwrap();
    if let Ok(out) = std::env::var("ARNOD_PV_SORTIE") {
        fs::write(out, &bytes).unwrap();
    }
    assert!(bytes.starts_with(b"%PDF-1.4"));
    if let Ok(out) = std::process::Command::new("pdftotext")
        .args(["-enc", "UTF-8"])
        .arg(&pdf)
        .arg("-")
        .output()
    {
        let text = String::from_utf8_lossy(&out.stdout);
        assert!(text.contains("PROCÈS-VERBAL DE RECETTE"), "{text}");
        assert!(text.contains("Décision : AVEC RÉSERVES"), "{text}");
        assert!(
            text.contains("ANO-0001 · Majeure · Titre ANO-0001"),
            "{text}"
        );
        assert!(
            text.contains("campagne Complète : 2 tests, 1 réussis, 1 en échec"),
            "{text}"
        );
        assert!(text.contains("réf. PV-BOUTIQUE-V2-01"), "{text}");
    }
    assert!(decision::pv_path(root, &v2, 1, true).is_err());

    // CS5 : le PV signé rattaché pose la date de validation de la version (Q4).
    let signed = root.join("signé.PDF");
    fs::write(&signed, b"%PDF signe").unwrap();
    let after = decision::attach(root, &v2, 1, &signed, "2026-12-10", "2026-12-10T09:00").unwrap();
    let s = after.signed.unwrap();
    assert_eq!(s.file, "pv/PV-BOUTIQUE-V2-01-signe.pdf");
    assert_eq!(s.original, "signé.PDF");
    assert_eq!(
        fs::read(decision::pv_path(root, &v2, 1, true).unwrap()).unwrap(),
        b"%PDF signe"
    );
    let products = store::read(root).unwrap();
    assert_eq!(products.version(&v2).unwrap().1.validated, "2026-12-10");
    let view = decision::exit(root, &products, &v2).unwrap();
    assert_eq!(view.decisions.len(), 1);
    assert_eq!(view.reserves[0].status, None);
    assert_eq!(view.reserves[1].anomaly.as_deref(), Some("ANO-0001"));
    assert_eq!(
        view.reserves[1].status,
        Some(super::anomalies::AnomalyStatus::InProgress)
    );

    // R3 : une nouvelle décision produit un nouveau PV ; l'ancienne ne se signe plus.
    let again = decision::decide(
        root,
        &products,
        "boutique-tests",
        &v2,
        &draft(DecisionKind::Refused),
        "2026-12-11T08:00",
    )
    .unwrap();
    assert_eq!(again.reference, "PV-BOUTIQUE-V2-02");
    assert!(decision::pv_path(root, &v2, 1, false).is_ok());
    assert!(decision::attach(root, &v2, 1, &signed, "2026-12-11", "2026-12-11T08:00").is_err());
}
