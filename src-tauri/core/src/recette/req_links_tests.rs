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
use crate::statuses::{RequestStatus, Statuses};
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
    req_links::set_links(root, TEST, "EX-SEC-001", &[], false, &mut undo).unwrap();
    assert_eq!(tags(root, TEST), ["exig:EX-CMD-001#C2", "exig:EX-SEC-001"]);
    let cov = req_links::test_coverage(root, &products, TEST).unwrap();
    assert_eq!(cov.links.len(), 2);
    assert_eq!(cov.links[0].criteria, ["C2"]);
    assert!(cov.links[1].criteria.is_empty());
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

fn status(passed: bool) -> RequestStatus {
    RequestStatus {
        passed,
        at: 1,
        http_status: None,
    }
}

#[test]
fn ex3_le_dernier_resultat_d_un_test_se_lit_sur_ses_requetes() {
    let mut statuses = Statuses::new();
    assert_eq!(req_links::test_result(TEST, &statuses), None);
    statuses.insert(format!("{TEST}/creer.yml"), status(true));
    statuses.insert("commandes/Autre/x.yml".to_owned(), status(false));
    assert_eq!(req_links::test_result(TEST, &statuses), Some(true));
    statuses.insert(format!("{TEST}/payer.yml"), status(false));
    assert_eq!(req_links::test_result(TEST, &statuses), Some(false));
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
    let mut statuses = Statuses::new();
    statuses.insert(format!("{TEST}/creer.yml"), status(false));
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
