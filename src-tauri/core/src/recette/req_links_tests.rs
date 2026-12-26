//! Liens, couverture et import (`docs/plan-v7.md`, lot B2 : EX3, EX4 ; R3).

use std::fs;
use std::path::Path;

use super::req_files;
use super::req_import;
use super::req_links::{self, NewCoveringTest};
use super::req_view::{self, RequirementStatus};
use super::requirements::{
    CriterionDraft, Criticality, NewRequirement, Requirement, RequirementDraft, RequirementKind,
};
use super::store;
use super::tests::{boutique, project};
use crate::error::CommandErrorKind;
use crate::statuses::{StatusBook, StatusFailure, Statuses};
use crate::tree::{self, undo::Undo};

const TEST: &str = "commandes/Créer une commande";

fn write(root: &Path, folder: &str, id: &str, since: &str, kind: RequirementKind, c: Criticality) {
    let draft = RequirementDraft {
        title: format!("Exigence {id}"),
        description: String::new(),
        kind,
        criticality: c,
        criteria: ["Premier critère", "Second critère"]
            .iter()
            .map(|t| CriterionDraft {
                id: None,
                text: (*t).to_owned(),
            })
            .collect(),
        folder: folder.to_owned(),
        source: String::new(),
        endpoints: vec!["POST /orders".to_owned()],
    };
    let r = Requirement::create(
        &NewRequirement {
            id: id.to_owned(),
            product: "boutique".to_owned(),
            since: since.to_owned(),
            draft,
        },
        &boutique(),
    )
    .unwrap();
    if !folder.is_empty() {
        fs::create_dir_all(req_files::folder_dir(root, folder).unwrap()).unwrap();
    }
    req_files::create(root, folder, &r).unwrap();
}

fn setup(root: &Path) {
    project(root);
    store::write(root, &boutique()).unwrap();
    write(
        root,
        "Commandes",
        "EX-CMD-001",
        "boutique-v1",
        RequirementKind::Business,
        Criticality::High,
    );
    write(
        root,
        "Commandes",
        "EX-CMD-002",
        "boutique-v3",
        RequirementKind::Business,
        Criticality::Medium,
    );
    write(
        root,
        "Sécurité",
        "EX-SEC-001",
        "boutique-v1",
        RequirementKind::Security,
        Criticality::Critical,
    );
}

fn tags(root: &Path, path: &str) -> Vec<String> {
    tree::folder_tags_raw(&root.join(path))
}

#[test]
fn ex3_couvre_un_test_lie_et_delie_une_exigence() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let products = store::read(root).unwrap();
    // Le test, sans version écrite, vaut la première version : seules les exigences en vigueur
    // en v1 sont proposées.
    let cov = req_links::test_coverage(root, &products, TEST).unwrap();
    assert_eq!(cov.version_number.as_deref(), Some("v1"));
    let ids: Vec<&str> = cov.candidates.iter().map(|c| c.id.as_str()).collect();
    assert_eq!(ids, ["EX-CMD-001", "EX-SEC-001"]);

    let mut undo = Undo::default();
    req_links::set_links(
        root,
        TEST,
        "EX-CMD-001",
        &["C2".to_owned()],
        false,
        &mut undo,
    )
    .unwrap();
    // Une exigence dont il ne couvre rien vient d'abord.
    let cov = req_links::test_coverage(root, &products, TEST).unwrap();
    let ids: Vec<&str> = cov.candidates.iter().map(|c| c.id.as_str()).collect();
    assert_eq!(ids, ["EX-SEC-001", "EX-CMD-001"]);
    req_links::set_links(root, TEST, "EX-SEC-001", &[], false, &mut undo).unwrap();
    assert_eq!(tags(root, TEST), ["exig:EX-CMD-001#C2", "exig:EX-SEC-001"]);
    let cov = req_links::test_coverage(root, &products, TEST).unwrap();
    assert_eq!(cov.links.len(), 2);
    assert_eq!(cov.links[0].criteria, ["C2"]);
    assert!(cov.links[1].criteria.is_empty());
    // Couverte par C2, l'exigence reste proposée pour C1 ; couverte entière, elle ne l'est plus.
    let proposed = |cov: &req_links::TestCoverage| -> Vec<(String, Vec<String>)> {
        let criteria =
            |c: &req_links::CoverCandidate| c.criteria.iter().map(|k| k.id.clone()).collect();
        cov.candidates
            .iter()
            .map(|c| (c.id.clone(), criteria(c)))
            .collect()
    };
    assert_eq!(
        proposed(&cov),
        [("EX-CMD-001".to_owned(), vec!["C1".to_owned()])]
    );

    // Un critère s'ajoute aux autres ; l'exigence entière les remplace tous, et les vaut.
    let mut widen = Undo::default();
    let mut cover = |criteria: &[&str]| {
        let criteria: Vec<String> = criteria.iter().map(|c| (*c).to_owned()).collect();
        req_links::set_links(root, TEST, "EX-CMD-001", &criteria, false, &mut widen).unwrap();
        tags(root, TEST)
    };
    assert_eq!(
        cover(&["C1", "C2"]),
        [
            "exig:EX-CMD-001#C2",
            "exig:EX-SEC-001",
            "exig:EX-CMD-001#C1"
        ]
    );
    assert_eq!(cover(&[]), ["exig:EX-SEC-001", "exig:EX-CMD-001"]);
    assert_eq!(cover(&["C1"]), ["exig:EX-SEC-001", "exig:EX-CMD-001"]);
    let cov = req_links::test_coverage(root, &products, TEST).unwrap();
    assert!(cov.candidates.is_empty());

    let err = req_links::set_links(
        root,
        TEST,
        "EX-CMD-001",
        &["C9".to_owned()],
        false,
        &mut undo,
    )
    .unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::InvalidRequest);

    req_links::set_links(root, TEST, "EX-CMD-001", &[], true, &mut undo).unwrap();
    assert_eq!(tags(root, TEST), ["exig:EX-SEC-001"]);
    undo.apply().unwrap();
    assert!(tags(root, TEST).is_empty());
}

#[test]
fn ex3_un_lien_vers_une_exigence_terminee_est_signale() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let mut entry = req_files::find(root, "EX-CMD-001").unwrap();
    entry.requirement.until = Some("boutique-v2".to_owned());
    req_files::write_file(&entry.file, &entry.requirement).unwrap();
    tree::set_folder_tags_raw(
        root,
        TEST,
        &[
            "version:boutique-v3".to_owned(),
            "exig:EX-CMD-001".to_owned(),
            "exig:EX-CMD-002#C1".to_owned(),
        ],
    )
    .unwrap();
    let products = store::read(root).unwrap();
    let cov = req_links::test_coverage(root, &products, TEST).unwrap();
    assert_eq!(cov.version_number.as_deref(), Some("v3"));
    assert!(
        cov.links
            .iter()
            .find(|l| l.id == "EX-CMD-001")
            .unwrap()
            .ended
    );
    assert!(
        !cov.links
            .iter()
            .find(|l| l.id == "EX-CMD-002")
            .unwrap()
            .ended
    );
    // 6.2-b : le test couvre encore une exigence terminée.
    let detail = req_view::detail(root, &products, "EX-CMD-002", &Statuses::new()).unwrap();
    assert_eq!(detail.tests[0].ended_links, ["EX-CMD-001"]);
}

/// Statuts du poste après ces exécutions de requêtes.
fn played(requests: &[(&str, bool)]) -> StatusBook {
    let mut book = StatusBook::default();
    for (path, passed) in requests {
        book.record(path, *passed, None, 1);
    }
    book
}

#[test]
fn ex3_le_dernier_resultat_d_un_test_est_son_verdict() {
    let (creer, payer) = (format!("{TEST}/creer.yml"), format!("{TEST}/payer.yml"));
    let result = |book: &StatusBook| req_links::test_result(TEST, &book.published());
    assert_eq!(result(&StatusBook::default()), None);
    let mut book = played(&[(&creer, true), ("commandes/Autre/x.yml", false)]);
    assert_eq!(result(&book), Some(true));
    assert_eq!(
        result(&played(&[(&creer, true), (&payer, false)])),
        Some(false)
    );
    // Une étape qui n'est pas une requête le met aussi en échec (PA10).
    book.record_test(TEST, false, Some(StatusFailure::default()), 2);
    assert_eq!(result(&book), Some(false));
}

#[test]
fn re8_le_referentiel_dit_les_exigences_dont_un_test_echoue() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    tree::set_folder_tags_raw(root, TEST, &["exig:EX-CMD-002#C1".to_owned()]).unwrap();
    let step = format!("{TEST}/creer.yml");
    let failed = |statuses: &Statuses| -> Vec<String> {
        req_view::view(root, statuses)
            .requirements
            .into_iter()
            .filter(|r| r.failed)
            .map(|r| r.id)
            .collect()
    };
    assert!(failed(&Statuses::new()).is_empty());
    assert!(failed(&played(&[(&step, true)]).published()).is_empty());
    // Seule l'exigence que couvre le test en échec le dit.
    assert_eq!(
        failed(&played(&[(&step, false)]).published()),
        ["EX-CMD-002"]
    );
}

#[test]
fn ex3_creer_un_test_depuis_un_critere() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let products = store::read(root).unwrap();
    tree::set_folder_tags_raw(root, TEST, &["exig:EX-CMD-002#C1".to_owned()]).unwrap();
    let proposal = req_links::propose_test(root, &products, "EX-CMD-002", Some("C2")).unwrap();
    assert_eq!(proposal.name, "Second critère");
    assert_eq!(proposal.checked, ["C2"]);
    assert_eq!(proposal.folder, "commandes");
    assert_eq!(proposal.folder_tests, 1);
    assert_eq!(proposal.version_number.as_deref(), Some("v3"));
    assert_eq!(proposal.endpoints, ["POST /orders"]);
    assert_eq!(proposal.criteria[0].tests, 1);
    assert!(proposal.folders.contains(&"commandes".to_owned()));
    assert!(!proposal.folders.contains(&TEST.to_owned()));

    let mut undo = Undo::default();
    let created = req_links::create_test(
        root,
        &products,
        "EX-CMD-002",
        &NewCoveringTest {
            name: proposal.name.clone(),
            folder: proposal.folder.clone(),
            criteria: vec!["C2".to_owned()],
            endpoint: Some("POST /orders".to_owned()),
        },
        &mut undo,
    )
    .unwrap();
    assert_eq!(created.folder, "commandes/Second critère");
    assert_eq!(
        tags(root, &created.folder),
        ["version:boutique-v3", "exig:EX-CMD-002#C2"]
    );
    let step = crate::request::file::read(&root.join(&created.step)).unwrap();
    assert_eq!(step.method.as_str(), "POST");
    assert_eq!(step.url, "{{baseUrl}}/orders");
    let detail = req_view::detail(root, &products, "EX-CMD-002", &Statuses::new()).unwrap();
    assert_eq!(detail.status, RequirementStatus::Covered);
    undo.apply().unwrap();
    assert!(!root.join(&created.folder).exists());
}

#[test]
fn ex4_couverture_d_une_version_compte_les_exigences_en_vigueur() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let products = store::read(root).unwrap();
    tree::set_folder_tags_raw(root, TEST, &["exig:EX-CMD-001".to_owned()]).unwrap();
    let statuses = played(&[(&format!("{TEST}/creer.yml"), false)]).published();
    let scan = req_files::scan(root);
    let links = req_view::test_links(root).unwrap();

    // En v1, EX-CMD-002 (créée en v3) ne compte pas (R3).
    let v1 = req_links::coverage(
        &scan,
        &links,
        &products,
        "boutique",
        "boutique-v1",
        &statuses,
    )
    .unwrap();
    assert_eq!(v1.in_force, 2);
    assert_eq!(v1.covered, 1);
    assert_eq!(v1.failed, 1);
    assert_eq!(v1.uncovered, 1);
    assert_eq!(v1.critical_uncovered, 1);
    assert_eq!(v1.excluded, ["EX-CMD-002"]);
    let ids: Vec<&str> = v1.priorities.iter().map(|r| r.id.as_str()).collect();
    assert_eq!(ids, ["EX-SEC-001", "EX-CMD-001"]);
    assert_eq!(v1.priorities[1].failed_test.as_deref(), Some(TEST));
    assert_eq!(v1.by_type.len(), 2);

    let v3 = req_links::coverage(
        &scan,
        &links,
        &products,
        "boutique",
        "boutique-v3",
        &statuses,
    )
    .unwrap();
    assert_eq!(v3.in_force, 3);
    assert!(v3.excluded.is_empty());

    let csv = req_links::coverage_csv(&v1);
    assert!(csv.starts_with("Identifiant;Exigence;Type"), "{csv}");
    assert!(
        csv.contains("EX-CMD-001;Exigence EX-CMD-001;Métier;Haute;Couverte;1;En échec"),
        "{csv}"
    );
}

#[test]
fn ex1_import_csv_propose_les_identifiants_et_dit_les_refus() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let products = store::read(root).unwrap();
    let text = "Identifiant;Intitulé;Type;Criticité;Critères;Dossier;Création;Couleur\n\
        ;Annuler une commande;Métier;Haute;\"Avant expédition\nRemboursement intégral\";Commandes;v2;bleu\n\
        EX-CMD-001;Doublon;;;;;;\n\
        ;Chiffrer les cartes;Sécurité;Critique;;Sécurité / Cartes;;\n\
        ;Sans type;Inconnu;;;;;\n";
    let (preview, planned) = req_import::plan(
        root,
        &products,
        "boutique",
        "boutique-v1",
        "",
        "exigences.csv",
        "/tmp/exigences.csv",
        text,
    )
    .unwrap();
    assert_eq!(preview.ready, 2);
    assert_eq!(preview.ignored, ["Couleur"]);
    assert_eq!(preview.rows[0].id, "EX-CMD-003");
    assert_eq!(preview.rows[0].folder, "Commandes");
    assert!(
        preview.rows[1]
            .problem
            .as_deref()
            .unwrap()
            .contains("existe déjà")
    );
    assert_eq!(preview.rows[2].folder, "Sécurité/Cartes");
    assert!(preview.rows[3].problem.as_deref().unwrap().contains("type"));
    assert_eq!(planned[0].1.since, "boutique-v2");
    assert_eq!(planned[0].1.criteria.len(), 2);

    let mut undo = Undo::default();
    let ids = req_import::apply(root, &planned, &mut undo).unwrap();
    assert_eq!(ids.len(), 2);
    assert!(req_files::find(root, &ids[1]).unwrap().folder == "Sécurité/Cartes");
    undo.apply().unwrap();
    assert!(req_files::find(root, "EX-CMD-003").is_err());
    assert!(
        !req_files::folder_dir(root, "Sécurité/Cartes")
            .unwrap()
            .exists()
    );

    let err = req_import::plan(
        root,
        &products,
        "boutique",
        "boutique-v1",
        "",
        "x.csv",
        "x",
        "Nom;Type\na;b\n",
    )
    .unwrap_err();
    assert!(err.message.contains("Intitulé"));
}

// --- Analyse d'impact (V8 lot C : IM1, IM2, IM4) -----------------------------------------------

#[test]
fn im1_une_exigence_modifiee_marque_ses_tests_a_revoir() {
    use super::review;
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let mut undo = Undo::default();
    req_links::set_links(
        root,
        TEST,
        "EX-CMD-001",
        &["C2".to_owned()],
        false,
        &mut undo,
    )
    .unwrap();
    let mut entry = req_files::find(root, "EX-CMD-001").unwrap();
    let before = entry.requirement.clone();
    let mut draft = RequirementDraft {
        title: before.title.clone(),
        description: String::new(),
        kind: before.kind,
        criticality: before.criticality,
        criteria: before
            .criteria
            .iter()
            .map(|c| CriterionDraft {
                id: Some(c.id.clone()),
                text: c.text.clone(),
            })
            .collect(),
        folder: entry.folder.clone(),
        source: String::new(),
        endpoints: Vec::new(),
    };
    draft.criteria[1].text = "Second critère, seuil 50 €".to_owned();
    let changes = entry.requirement.changes(&draft).unwrap();
    entry.requirement.correct(&draft).unwrap();
    req_files::write_file(&entry.file, &entry.requirement).unwrap();
    let cause = review::mark_requirement(
        root,
        &before,
        &entry.requirement,
        changes,
        "2026-12-09T13:10".to_owned(),
    )
    .unwrap()
    .unwrap();
    assert_eq!(cause.summary, "C2 modifié");
    assert_eq!(cause.tests[0].path, TEST);
    assert_eq!(cause.tests[0].reason, "EX-CMD-001 C2 modifié");

    let products = store::read(root).unwrap();
    let detail = req_view::detail(root, &products, "EX-CMD-001", &Statuses::new()).unwrap();
    assert!(detail.tests[0].review);
    let shown = detail.review.unwrap();
    assert_eq!(shown.previous.unwrap().criteria[1].text, "Second critère");
    // Une autre exigence n'a pas de bandeau.
    let other = req_view::detail(root, &products, "EX-SEC-001", &Statuses::new()).unwrap();
    assert!(other.review.is_none());
}

#[test]
fn im2_un_contrat_qui_change_de_version_marque_les_tests_qui_l_appellent() {
    use super::review;
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let v1 = "openapi: 3.0.3\ninfo: { title: API Commandes, version: 2.4.0 }\npaths:\n  /orders:\n    post:\n      requestBody:\n        content:\n          application/json:\n            schema:\n              type: object\n              properties:\n                qty: { type: integer }\n      responses: { '201': { description: ok } }\n";
    let v2 = v1.replace("2.4.0", "2.5.0").replace(
        "              properties:",
        "              required: [qty]\n              properties:",
    );
    // Même version : rien n'est comparé.
    assert!(
        review::contract_saved(root, "contracts/c.yaml", Some(v1), v1)
            .unwrap()
            .is_none()
    );
    let cause = review::contract_saved(root, "contracts/c.yaml", Some(v1), &v2)
        .unwrap()
        .unwrap();
    assert_eq!(cause.title, "API Commandes");
    assert_eq!(cause.tests.len(), 1);
    assert_eq!(cause.tests[0].path, TEST);
    assert_eq!(
        cause.tests[0].reason,
        "POST /orders : qty devient obligatoire"
    );
    assert_eq!(cause.tests[0].endpoint.as_deref(), Some("POST /orders"));
    let view = review::view(root).unwrap();
    assert_eq!(
        view.contracts[0].comparison.as_ref().unwrap().previous,
        "2.4.0"
    );
    // R7 : enregistrer une étape du test lève le repère ; la comparaison reste.
    assert_eq!(
        review::lift_on_save(root, &format!("{TEST}/creer.yml")).unwrap(),
        1
    );
    let view = review::view(root).unwrap();
    assert!(view.tests.is_empty());
    assert_eq!(view.contracts.len(), 1);
}

#[test]
fn im4_l_anomalie_ouverte_d_un_test_lie_est_sur_la_ligne_de_couverture() {
    use super::anomalies::{Anomaly, AnomalyStatus, Origin, Severity};
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let mut undo = Undo::default();
    req_links::set_links(root, TEST, "EX-CMD-001", &[], false, &mut undo).unwrap();
    let anomaly = |id: &str, status| Anomaly {
        format: 1,
        id: id.to_owned(),
        title: "Le total est faux".to_owned(),
        status,
        severity: Severity::default(),
        assignee: String::new(),
        product: "boutique".to_owned(),
        version: "boutique-v1".to_owned(),
        environment: "Recette".to_owned(),
        origin: Origin {
            request: format!("{TEST}/creer.yml"),
            test: Some(TEST.to_owned()),
            name: "Créer une commande".to_owned(),
            executed_at: String::new(),
            endpoint: None,
            contract: None,
            requirement: None,
        },
        expected: Vec::new(),
        obtained: Vec::new(),
        attachments: Vec::new(),
        history: Vec::new(),
        replay: None,
        resolution: None,
        ticket: None,
    };
    let open = vec![anomaly("ANO-0040", AnomalyStatus::default())];
    let links = req_view::test_links(root).unwrap();
    let scan = req_files::scan(root);
    let products = store::read(root).unwrap();
    let mut cov = req_links::coverage(
        &scan,
        &links,
        &products,
        "boutique",
        "boutique-v1",
        &Statuses::new(),
    )
    .unwrap();
    req_links::attach_anomalies(&mut cov, &open, &links);
    let row = cov.rows.iter().find(|r| r.id == "EX-CMD-001").unwrap();
    assert_eq!(row.anomalies, ["ANO-0040"]);
    let row = cov.rows.iter().find(|r| r.id == "EX-SEC-001").unwrap();
    assert!(row.anomalies.is_empty());
}

#[test]
fn matrice_de_couverture_par_environnement() {
    use super::campaigns::Execution;
    use super::req_links::CoverageCell;
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let mut undo = Undo::default();
    req_links::set_links(root, TEST, "EX-CMD-001", &[], false, &mut undo).unwrap();
    let links = req_view::test_links(root).unwrap();
    let scan = req_files::scan(root);
    let products = store::read(root).unwrap();
    let mut cov = req_links::coverage(
        &scan,
        &links,
        &products,
        "boutique",
        "boutique-v1",
        &Statuses::new(),
    )
    .unwrap();
    let execution = |env: &str, n: u32, started: &str, outcome: &str| -> Execution {
        serde_json::from_value(serde_json::json!({
            "format": 1,
            "environment": env,
            "number": n,
            "started": started,
            "finished": started,
            "tests": [{ "path": TEST, "outcome": outcome }],
        }))
        .unwrap()
    };
    let executions = vec![
        execution("Local", 1, "2026-12-01T10:00", "failed"),
        execution("Local", 2, "2026-12-02T10:00", "passed"),
        execution("Recette", 1, "2026-12-03T10:00", "failed"),
    ];
    req_links::attach_matrix(
        &mut cov,
        vec!["Local".into(), "Recette".into(), "Préprod".into()],
        &executions,
        &links,
    );
    let row = cov.rows.iter().find(|r| r.id == "EX-CMD-001").unwrap();
    assert_eq!(
        row.cells,
        [
            CoverageCell::Passed,
            CoverageCell::Failed,
            CoverageCell::NotRun
        ]
    );
    // La dernière exécution qui l'a jouée (Recette) a échoué : pas validée.
    assert!(!row.validated);
    let none = cov.rows.iter().find(|r| r.id == "EX-SEC-001").unwrap();
    assert_eq!(none.cells, [CoverageCell::NoTest; 3]);
    assert_eq!(cov.validated, 0);
}
