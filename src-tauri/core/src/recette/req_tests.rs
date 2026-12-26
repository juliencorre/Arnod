//! Règles des exigences (`docs/plan-v7.md`, lot B1 : EX1, EX2 ; R1, R3 à R5).

use std::fs;
use std::path::Path;

use super::req_files::{self, Scan};
use super::req_view::{self, RequirementStatus};
use super::requirements::{
    self, CriterionDraft, Criticality, NewRequirement, Requirement, RequirementDraft,
    RequirementKind,
};
use super::tests::{boutique, project};
use super::{REQUIREMENT_TAG, store};
use crate::error::CommandErrorKind;
use crate::statuses::Statuses;
use crate::tree::{self, undo::Undo};

fn draft(title: &str, criteria: &[&str]) -> RequirementDraft {
    RequirementDraft {
        title: title.to_owned(),
        description: String::new(),
        kind: RequirementKind::Business,
        criticality: Criticality::High,
        criteria: criteria
            .iter()
            .map(|t| CriterionDraft {
                id: None,
                text: (*t).to_owned(),
            })
            .collect(),
        folder: String::new(),
        source: String::new(),
        endpoints: Vec::new(),
    }
}

fn kept(r: &Requirement) -> Vec<CriterionDraft> {
    r.criteria
        .iter()
        .map(|c| CriterionDraft {
            id: Some(c.id.clone()),
            text: c.text.clone(),
        })
        .collect()
}

fn new(id: &str, since: &str, d: RequirementDraft) -> NewRequirement {
    NewRequirement {
        id: id.to_owned(),
        product: "boutique".to_owned(),
        since: since.to_owned(),
        draft: d,
    }
}

fn echeances() -> Requirement {
    Requirement::create(
        &new(
            "EX-PAI-012",
            "boutique-v3",
            draft(
                "Paiement en plusieurs fois",
                &[
                    "De 2 à 4 échéances",
                    "Commande de 100 € minimum",
                    "Somme égale au TTC",
                ],
            ),
        ),
        &boutique(),
    )
    .unwrap()
}

#[test]
fn ex1_identifiant_propose_d_apres_les_voisins_jamais_reutilise() {
    assert_eq!(
        requirements::prefix_for(&["EX-PAI-008", "EX-SEC-001"], "Paiement"),
        "PAI"
    );
    assert_eq!(requirements::prefix_for(&[], "Sécurité/Accès"), "SEC");
    assert_eq!(requirements::prefix_for(&[], ""), "GEN");
    assert_eq!(
        requirements::next_id("PAI", ["EX-PAI-008", "EX-PAI-015", "EX-SEC-020"]),
        "EX-PAI-016"
    );
    assert_eq!(requirements::next_id("SEC", []), "EX-SEC-001");
    assert_eq!(
        requirements::check_id(" ex-pai-016 ").unwrap(),
        "EX-PAI-016"
    );
    for bad in ["PAI-016", "EX-", "EX-PAI-", "EX-PA I", "EX--1"] {
        assert_eq!(
            requirements::check_id(bad).unwrap_err().kind,
            CommandErrorKind::InvalidName,
            "{bad}"
        );
    }
}

#[test]
fn ex1_creation_valide_produit_version_et_criteres_numerotes() {
    let r = echeances();
    assert_eq!(
        r.criteria.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
        ["C1", "C2", "C3"]
    );
    assert_eq!(r.last_criterion, 3);
    let p = boutique();
    let mut bad = new("EX-PAI-013", "inconnue", draft("X", &[]));
    assert!(Requirement::create(&bad, &p).is_err());
    bad.since = "boutique-v1".to_owned();
    bad.product = "autre".to_owned();
    assert!(Requirement::create(&bad, &p).is_err());
    let empty = new("EX-PAI-013", "boutique-v1", draft("  ", &[]));
    assert!(Requirement::create(&empty, &p).is_err());
}

#[test]
fn r3_en_vigueur_de_sa_creation_a_sa_fin_dans_l_ordre_de_la_liste() {
    let p = boutique();
    let product = &p.products[0];
    let mut r = echeances();
    assert!(!r.in_force(product, "boutique-v2"));
    assert!(r.in_force(product, "boutique-v3"));
    assert!(r.in_force(product, "boutique-v3-1"));
    r.terminate(product, Some("boutique-v3")).unwrap();
    assert!(r.ended());
    assert!(r.in_force(product, "boutique-v3"));
    assert!(!r.in_force(product, "boutique-v3-1"));
    // Jamais de fin avant la création.
    assert!(r.terminate(product, Some("boutique-v1")).is_err());
    r.terminate(product, None).unwrap();
    assert!(!r.ended());
}

#[test]
fn r5_un_critere_retire_n_est_jamais_reutilise() {
    let mut r = echeances();
    let mut d = draft("Paiement en plusieurs fois", &[]);
    d.criteria = kept(&r);
    d.criteria.remove(2);
    d.criteria.push(CriterionDraft {
        id: None,
        text: "Carte valide jusqu'à la dernière échéance".to_owned(),
    });
    r.correct(&d).unwrap();
    assert_eq!(
        r.criteria.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
        ["C1", "C2", "C4"]
    );
    // Un identifiant inconnu est refusé.
    d.criteria[0].id = Some("C9".to_owned());
    assert!(r.correct(&d).is_err());
}

#[test]
fn ex2_seuls_criteres_type_et_criticite_changent_le_sens() {
    let r = echeances();
    let mut d = draft("Payer en plusieurs fois", &[]);
    d.description = "Nouvelle description".to_owned();
    d.criteria = kept(&r);
    d.folder = "Paiement".to_owned();
    assert!(r.changes(&d).unwrap().is_empty());
    d.criteria[1].text = "Commande de 150 € minimum".to_owned();
    d.criticality = Criticality::Critical;
    let changes = r.changes(&d).unwrap();
    assert_eq!(changes.len(), 2);
    assert_eq!(changes[0].what, "C2");
    assert_eq!(changes[0].before, "Commande de 100 € minimum");
    assert_eq!(changes[0].after, "Commande de 150 € minimum");
    assert_eq!(changes[1].what, "Criticité");
    assert_eq!(changes[1].after, "Critique");
}

#[test]
fn r4_la_regle_change_fin_et_remplacante_a_la_version_suivante() {
    let p = boutique();
    let product = &p.products[0];
    let mut r = echeances();
    let mut d = draft("Paiement en plusieurs fois", &[]);
    d.criteria = kept(&r);
    d.criteria[1].text = "Commande de 150 € minimum".to_owned();
    let next = r.replace(product, &d, "boutique-v3", "EX-PAI-017").unwrap();
    assert_eq!(r.until.as_deref(), Some("boutique-v3"));
    assert_eq!(r.replaced_by.as_deref(), Some("EX-PAI-017"));
    assert_eq!(r.criteria[1].text, "Commande de 100 € minimum");
    assert_eq!(next.since, "boutique-v3-1");
    assert_eq!(next.replaces.as_deref(), Some("EX-PAI-012"));
    assert_eq!(next.criteria[1].id, "C2");
    assert_eq!(next.criteria[1].text, "Commande de 150 € minimum");
    // Remplacée : elle reste terminée.
    assert!(r.terminate(product, None).is_err());
    // Sans version suivante, rien n'est remplacé.
    let mut last = echeances();
    let err = last
        .replace(product, &d, "boutique-v3-1", "EX-PAI-018")
        .unwrap_err();
    assert!(
        err.message.contains("Aucune version ne suit v3.1"),
        "{}",
        err.message
    );
    assert!(!last.ended());
}

#[test]
fn r4_fin_proposee_derniere_version_commencee() {
    use super::products::VersionState;
    let mut p = boutique();
    let r = echeances();
    assert_eq!(
        requirements::suggested_end(&p.products[0], &r).as_deref(),
        Some("boutique-v3")
    );
    p.set_state(
        "boutique",
        "boutique-v3-1",
        VersionState::InProgress,
        "2026-12-01",
    )
    .unwrap();
    assert_eq!(
        requirements::suggested_end(&p.products[0], &r).as_deref(),
        Some("boutique-v3-1")
    );
}

fn write(root: &Path, folder: &str, r: &Requirement) {
    if !folder.is_empty() {
        fs::create_dir_all(req_files::folder_dir(root, folder).unwrap()).unwrap();
    }
    req_files::create(root, folder, r).unwrap();
}

fn ids(scan: &Scan) -> Vec<(String, String)> {
    scan.entries
        .iter()
        .map(|e| (e.folder.clone(), e.requirement.id.clone()))
        .collect()
}

#[test]
fn r1_fichiers_lus_par_dossier_illisible_signale() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    write(root, "Paiement/Fractionné/Échéances", &echeances());
    let text = fs::read_to_string(
        root.join("recette/exigences/Paiement/Fractionné/Échéances/EX-PAI-012.yml"),
    )
    .unwrap();
    assert!(text.contains("id: EX-PAI-012"), "{text}");
    assert!(text.contains("type: business"), "{text}");
    assert!(text.contains("since: boutique-v3"), "{text}");
    assert!(!text.contains("until"), "{text}");
    fs::write(
        root.join("recette/exigences/Paiement/EX-PAI-020.yml"),
        "id: [\n",
    )
    .unwrap();
    let scan = req_files::scan(root);
    assert_eq!(
        scan.folders,
        [
            "Paiement",
            "Paiement/Fractionné",
            "Paiement/Fractionné/Échéances"
        ]
    );
    assert_eq!(
        ids(&scan),
        [(
            "Paiement/Fractionné/Échéances".to_owned(),
            "EX-PAI-012".to_owned()
        )]
    );
    assert_eq!(scan.problems.len(), 1);
    assert_eq!(
        scan.problems[0].path,
        "recette/exigences/Paiement/EX-PAI-020.yml"
    );
    // Un fichier illisible bloque son identifiant et n'est jamais réécrit.
    assert!(req_files::check_free(root, &scan, "EX-PAI-020").is_err());
    assert_eq!(
        req_files::find(root, "EX-PAI-020").unwrap_err().kind,
        CommandErrorKind::CorruptState
    );
}

#[test]
fn r5_identifiant_supprime_retire_et_jamais_repropose() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    write(root, "Paiement", &echeances());
    let scan = req_files::scan(root);
    assert_eq!(req_files::propose_id(root, &scan, "Paiement"), "EX-PAI-013");
    assert_eq!(req_files::propose_id(root, &scan, "Sécurité"), "EX-SEC-001");
    assert_eq!(req_files::propose_id(root, &scan, ""), "EX-PAI-013");
    let mut undo = Undo::default();
    req_files::delete(root, "EX-PAI-012", &mut undo).unwrap();
    let scan = req_files::scan(root);
    assert!(scan.entries.is_empty());
    assert_eq!(req_files::propose_id(root, &scan, "Paiement"), "EX-PAI-013");
    assert_eq!(
        req_files::check_free(root, &scan, "EX-PAI-012")
            .unwrap_err()
            .kind,
        CommandErrorKind::NameTaken
    );
    undo.apply().unwrap();
    assert_eq!(ids(&req_files::scan(root)).len(), 1);
}

#[test]
fn ex1_dossiers_crees_renommes_deplaces_sans_changer_les_identifiants() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    assert_eq!(
        req_files::create_folder(root, "", "Paiement").unwrap(),
        "Paiement"
    );
    assert_eq!(
        req_files::create_folder(root, "Paiement", "Fractionné").unwrap(),
        "Paiement/Fractionné"
    );
    assert_eq!(
        req_files::create_folder(root, "Paiement", "fractionné")
            .unwrap_err()
            .kind,
        CommandErrorKind::NameTaken
    );
    assert!(req_files::create_folder(root, "Absent", "X").is_err());
    req_files::create(root, "Paiement/Fractionné", &echeances()).unwrap();
    assert_eq!(
        req_files::rename_folder(root, "Paiement/Fractionné", "En plusieurs fois").unwrap(),
        "Paiement/En plusieurs fois"
    );
    req_files::create_folder(root, "", "Sécurité").unwrap();
    assert_eq!(
        req_files::move_folder(root, "Paiement/En plusieurs fois", "Sécurité").unwrap(),
        "Sécurité/En plusieurs fois"
    );
    assert!(req_files::move_folder(root, "Sécurité", "Sécurité/En plusieurs fois").is_err());
    assert_eq!(
        ids(&req_files::scan(root)),
        [(
            "Sécurité/En plusieurs fois".to_owned(),
            "EX-PAI-012".to_owned()
        )]
    );
    req_files::move_requirement(root, "EX-PAI-012", "Paiement").unwrap();
    assert_eq!(
        ids(&req_files::scan(root)),
        [("Paiement".to_owned(), "EX-PAI-012".to_owned())]
    );
    // Hors du référentiel : refusé.
    assert!(req_files::folder_dir(root, "../contracts").is_err());
}

#[test]
fn ex1_supprimer_un_dossier_ne_supprime_jamais_d_exigence() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    write(root, "Paiement/Fractionné/Échéances", &echeances());
    let mut other = echeances();
    other.id = "EX-PAI-008".to_owned();
    write(root, "Paiement/Fractionné", &other);
    let mut undo = Undo::default();
    assert!(
        req_files::delete_folder(
            root,
            "Paiement/Fractionné",
            Some("Paiement/Fractionné/Échéances"),
            &mut undo
        )
        .is_err()
    );
    let moved = req_files::delete_folder(root, "Paiement/Fractionné", None, &mut undo).unwrap();
    assert_eq!(moved, 2);
    let scan = req_files::scan(root);
    assert_eq!(scan.folders, ["Paiement"]);
    assert_eq!(
        ids(&scan),
        [
            ("Paiement".to_owned(), "EX-PAI-008".to_owned()),
            ("Paiement".to_owned(), "EX-PAI-012".to_owned())
        ]
    );
    undo.apply().unwrap();
    let scan = req_files::scan(root);
    assert_eq!(
        ids(&scan),
        [
            ("Paiement/Fractionné".to_owned(), "EX-PAI-008".to_owned()),
            (
                "Paiement/Fractionné/Échéances".to_owned(),
                "EX-PAI-012".to_owned()
            )
        ]
    );
}

#[test]
fn ex2_liens_des_tests_comptes_et_retires() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    project(root);
    store::write(root, &boutique()).unwrap();
    write(root, "Paiement", &echeances());
    assert_eq!(
        req_view::parse_link("exig:EX-PAI-012#C2")
            .unwrap()
            .criterion
            .as_deref(),
        Some("C2")
    );
    assert!(req_view::parse_link("version:boutique-v3").is_none());
    let view = req_view::view(root, &Statuses::new());
    assert_eq!(view.requirements[0].status, RequirementStatus::Uncovered);
    tree::set_folder_tags_raw(
        root,
        "commandes/Créer une commande",
        &[
            format!("{REQUIREMENT_TAG}EX-PAI-012#C1"),
            "version:boutique-v3".to_owned(),
        ],
    )
    .unwrap();
    let view = req_view::view(root, &Statuses::new());
    assert_eq!(view.requirements[0].tests, 1);
    assert_eq!(view.requirements[0].status, RequirementStatus::Partial);
    let detail = req_view::detail(
        root,
        &store::read(root).unwrap(),
        "EX-PAI-012",
        &Default::default(),
    )
    .unwrap();
    assert_eq!(detail.criteria[0].tests, 1);
    assert_eq!(detail.criteria[1].tests, 0);
    assert_eq!(detail.tests[0].name, "Créer une commande");
    assert_eq!(detail.tests[0].criteria, ["C1"]);
    assert_eq!(detail.tests[0].version.as_deref(), Some("boutique-v3"));
    assert_eq!(detail.file, "recette/exigences/Paiement/EX-PAI-012.yml");
    assert_eq!(detail.suggested_end.as_deref(), Some("boutique-v3"));
    let mut undo = Undo::default();
    assert_eq!(
        req_view::remove_links(root, "EX-PAI-012", &mut undo).unwrap(),
        1
    );
    assert_eq!(
        tree::folder_tags_raw(&root.join("commandes/Créer une commande")),
        ["version:boutique-v3"]
    );
    undo.apply().unwrap();
    assert_eq!(
        req_view::view(root, &Statuses::new()).requirements[0].tests,
        1
    );
}

#[test]
fn ex2_couverte_entiere_ou_critere_par_critere_terminee_d_abord() {
    let mut r = echeances();
    let whole = req_view::Link {
        requirement: r.id.clone(),
        criterion: None,
    };
    let c = |id: &str| req_view::Link {
        requirement: "EX-PAI-012".to_owned(),
        criterion: Some(id.to_owned()),
    };
    let (c1, c2, c3) = (c("C1"), c("C2"), c("C3"));
    assert_eq!(req_view::status(&r, &[&whole]), RequirementStatus::Covered);
    assert_eq!(
        req_view::status(&r, &[&c1, &c2]),
        RequirementStatus::Partial
    );
    assert_eq!(
        req_view::status(&r, &[&c1, &c2, &c3]),
        RequirementStatus::Covered
    );
    r.until = Some("boutique-v3".to_owned());
    assert_eq!(req_view::status(&r, &[&whole]), RequirementStatus::Ended);
}
