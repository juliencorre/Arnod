//! Règles de la recette (`docs/plan-v7.md`), lot A : produits et versions (PV1 à PV3, R1, R2).

use std::fs;
use std::path::Path;

use super::products::{
    ContractPin, ContractsFrom, NewVersion, Products, VersionEdit, VersionState,
};
use super::versions::{self, TestTag};
use super::{VERSION_TAG, store};
use crate::error::CommandErrorKind;

fn version(number: &str, after: Option<&str>) -> NewVersion {
    NewVersion {
        number: number.to_owned(),
        label: String::new(),
        after: after.map(str::to_owned),
        due: String::new(),
        contracts: ContractsFrom::None,
    }
}

/// Boutique : v1, v2, Lot remboursement, v3, v3.1 (6.1-a).
pub(super) fn boutique() -> Products {
    let mut p = Products::default();
    let id = p.create_product("Boutique").unwrap();
    let mut after: Option<String> = None;
    for n in ["v1", "v2", "Lot remboursement", "v3", "v3.1"] {
        after = Some(
            p.add_version(&id, &version(n, after.as_deref()), &[])
                .unwrap(),
        );
    }
    p
}

fn numbers(p: &Products) -> Vec<&str> {
    p.products[0]
        .versions
        .iter()
        .map(|v| v.number.as_str())
        .collect()
}

#[test]
fn pv1_un_produit_a_un_nom_unique_et_un_identifiant_stable() {
    let mut p = Products::default();
    let id = p.create_product("  Boutique  ").unwrap();
    assert_eq!(id, "boutique");
    assert_eq!(p.products[0].name, "Boutique");
    let err = p.create_product("boutique").unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::NameTaken);
    assert!(p.create_product("  ").is_err());
    p.rename_product(&id, "Boutique en ligne").unwrap();
    assert_eq!(p.products[0].id, "boutique");
    let other = p.create_product("Back-office").unwrap();
    assert!(p.rename_product(&other, "BOUTIQUE EN LIGNE").is_err());
    p.delete_product(&other).unwrap();
    assert_eq!(p.products.len(), 1);
}

#[test]
fn pv2_une_version_se_place_ou_l_on_veut_et_l_ordre_fait_foi() {
    let mut p = boutique();
    assert_eq!(numbers(&p), ["v1", "v2", "Lot remboursement", "v3", "v3.1"]);
    // En tête, puis après v2.
    p.add_version("boutique", &version("v0", None), &[])
        .unwrap();
    p.add_version("boutique", &version("v2.5", Some("boutique-v2")), &[])
        .unwrap();
    assert_eq!(
        numbers(&p),
        ["v0", "v1", "v2", "v2.5", "Lot remboursement", "v3", "v3.1"]
    );
    // Même numéro refusé, sans tenir compte de la casse.
    let err = p
        .add_version("boutique", &version("V3", None), &[])
        .unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::NameTaken);
    // ⋮⋮ : une permutation seulement.
    let mut ids: Vec<String> = p.products[0]
        .versions
        .iter()
        .map(|v| v.id.clone())
        .collect();
    ids.reverse();
    p.reorder("boutique", &ids).unwrap();
    assert_eq!(numbers(&p)[0], "v3.1");
    assert!(p.reorder("boutique", &ids[1..]).is_err());
    let mut twice = ids.clone();
    twice[0] = twice[1].clone();
    assert!(p.reorder("boutique", &twice).is_err());
}

#[test]
fn pv2_identifiants_uniques_dans_le_projet() {
    let mut p = boutique();
    assert_eq!(p.products[0].versions[2].id, "boutique-lot-remboursement");
    assert_eq!(p.products[0].versions[4].id, "boutique-v3-1");
    // Un second produit au nom proche garde ses identifiants à lui.
    let id = p.create_product("Boutique!").unwrap();
    assert_eq!(id, "boutique-2");
    let v = p.add_version(&id, &version("v1", None), &[]).unwrap();
    assert_eq!(v, "boutique-2-v1");
    // Renommer une version ne change pas son identifiant.
    p.edit_version(
        "boutique",
        "boutique-v1",
        &VersionEdit {
            number: "v1.0".into(),
            label: "Catalogue et commande".into(),
            due: "2026-09-20".into(),
        },
    )
    .unwrap();
    let (_, v1) = p.version("boutique-v1").unwrap();
    assert_eq!(v1.number, "v1.0");
    assert_eq!(v1.label, "Catalogue et commande");
}

#[test]
fn pv2_contrats_repris_d_une_version_ou_du_projet() {
    let mut p = boutique();
    let pins = vec![ContractPin {
        file: "contracts/commandes.yaml".into(),
        version: "2.4.0".into(),
    }];
    let mut new = version("v4", Some("boutique-v3-1"));
    new.contracts = ContractsFrom::Project;
    let v4 = p.add_version("boutique", &new, &pins).unwrap();
    assert_eq!(p.version(&v4).unwrap().1.contracts, pins);
    let mut next = version("v5", Some(&v4));
    next.contracts = ContractsFrom::Version { id: v4.clone() };
    let v5 = p.add_version("boutique", &next, &[]).unwrap();
    assert_eq!(p.version(&v5).unwrap().1.contracts, pins);
    // Une version inconnue est refusée.
    next.number = "v6".into();
    next.contracts = ContractsFrom::Version { id: "nulle".into() };
    assert!(p.add_version("boutique", &next, &[]).is_err());
}

#[test]
fn pv3_marquer_livree_pose_la_date_du_jour() {
    let mut p = boutique();
    p.set_state(
        "boutique",
        "boutique-v3",
        VersionState::Delivered,
        "2026-12-09",
    )
    .unwrap();
    let v3 = p.version("boutique-v3").unwrap().1;
    assert_eq!(v3.state, VersionState::Delivered);
    assert_eq!(v3.delivered, "2026-12-09");
    // Une date déjà posée reste ; revenue en cours, la version la perd.
    p.set_state(
        "boutique",
        "boutique-v3",
        VersionState::Delivered,
        "2026-12-10",
    )
    .unwrap();
    assert_eq!(p.version("boutique-v3").unwrap().1.delivered, "2026-12-09");
    p.set_state(
        "boutique",
        "boutique-v3",
        VersionState::InProgress,
        "2026-12-10",
    )
    .unwrap();
    assert!(p.version("boutique-v3").unwrap().1.delivered.is_empty());
}

#[test]
fn dates_au_format_aaaa_mm_jj() {
    let mut p = boutique();
    let mut new = version("v9", None);
    new.due = "13/12".into();
    assert!(p.add_version("boutique", &new, &[]).is_err());
    new.due = "2026-13-01".into();
    assert!(p.add_version("boutique", &new, &[]).is_err());
    new.due = "2026-12-13".into();
    assert!(p.add_version("boutique", &new, &[]).is_ok());
}

fn tag(path: &str, version: Option<&str>) -> TestTag {
    TestTag {
        path: path.to_owned(),
        name: path.rsplit('/').next().unwrap().to_owned(),
        version: version.map(str::to_owned),
        tags: Vec::new(),
    }
}

#[test]
fn pv3_la_version_retenue_est_la_plus_recente_anterieure_ou_egale() {
    let p = boutique();
    let product = &p.products[0];
    let tests = vec![
        tag("commandes/Créer une commande", Some("boutique-v2")),
        tag("commandes/Créer une commande (v3)", Some("boutique-v3")),
        tag("paiements/Rembourser", Some("boutique-lot-remboursement")),
        tag("paiements/Payer en 4 fois", Some("boutique-v3-1")),
        // Sans étiquette nulle part : vaut pour toutes les versions, pas listé.
        tag("catalogue/Lister", None),
        // Version d'un autre produit : ignorée.
        tag("autre/Exporter", Some("back-office-v1")),
    ];
    let applied = versions::applied(product, "boutique-v3", &tests).unwrap();
    let rows: Vec<(&str, Vec<&str>, Option<&str>, &str)> = applied
        .tests
        .iter()
        .map(|t| {
            (
                t.name.as_str(),
                t.versions.iter().map(|v| v.version.as_str()).collect(),
                t.retained_version.as_deref(),
                t.reason.as_str(),
            )
        })
        .collect();
    assert_eq!(
        rows,
        vec![
            (
                "Créer une commande",
                vec!["v2", "v3"],
                Some("v3"),
                "la plus récente ≤ v3"
            ),
            (
                "Rembourser",
                vec!["Lot remboursement"],
                Some("Lot remboursement"),
                "placé avant v3"
            ),
            ("Payer en 4 fois", vec!["v3.1"], None, "v3.1 vient après v3"),
        ]
    );
    assert_eq!(
        applied.tests[0].retained.as_deref(),
        Some("commandes/Créer une commande (v3)")
    );
    // R2 : l'ordre de la liste, pas le texte du numéro. En v2, la copie v3 n'est pas retenue.
    let v2 = versions::applied(product, "boutique-v2", &tests).unwrap();
    assert_eq!(v2.tests[0].retained_version.as_deref(), Some("v2"));
    assert_eq!(v2.tests[1].reason, "Lot remboursement vient après v2");
}

#[test]
fn pv3_un_test_sans_etiquette_vaut_la_premiere_version() {
    let p = boutique();
    let tests = vec![tag("Payer", None), tag("Payer (v3)", Some("boutique-v3"))];
    let v2 = versions::applied(&p.products[0], "boutique-v2", &tests).unwrap();
    assert_eq!(v2.tests[0].versions[0].version, "v1");
    assert_eq!(v2.tests[0].retained.as_deref(), Some("Payer"));
    assert_eq!(v2.tests[0].reason, "placé avant v2");
}

pub(super) fn project(dir: &Path) {
    fs::write(
        dir.join("opencollection.yml"),
        "opencollection: 1.0.0\ninfo:\n  name: boutique-tests\n",
    )
    .unwrap();
    let test = dir.join("commandes").join("Créer une commande");
    fs::create_dir_all(&test).unwrap();
    fs::write(
        test.join("creer.yml"),
        "info:\n  name: Créer\n  type: http\n  seq: 1\nhttp:\n  method: POST\n  url: https://exemple.test/orders\n",
    )
    .unwrap();
}

#[test]
fn r1_produits_ecrits_dans_recette_et_relus() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    assert_eq!(store::read(root).unwrap(), Products::default());
    let (id, before) = store::update(root, |p| p.create_product("Boutique")).unwrap();
    assert!(before.products.is_empty());
    store::update(root, |p| p.add_version(&id, &version("v1", None), &[])).unwrap();
    let text = fs::read_to_string(store::path(root)).unwrap();
    assert!(text.contains("name: Boutique"), "{text}");
    assert!(text.contains("number: v1"), "{text}");
    assert_eq!(numbers(&store::read(root).unwrap()), ["v1"]);
}

#[test]
fn r1_un_fichier_illisible_n_est_jamais_reecrit() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    fs::create_dir_all(root.join("recette")).unwrap();
    fs::write(store::path(root), "products: 12\n").unwrap();
    let view = store::view(root);
    assert!(view.error.as_deref().unwrap().contains("illisible"));
    assert!(store::update(root, |p| p.create_product("Boutique")).is_err());
    assert_eq!(
        fs::read_to_string(store::path(root)).unwrap(),
        "products: 12\n"
    );
    // Écrit par une version plus récente.
    fs::write(store::path(root), "format: 9\nproducts: []\n").unwrap();
    assert_eq!(
        store::read(root).unwrap_err().kind,
        CommandErrorKind::NewerVersion
    );
}

#[test]
fn q1_recette_est_un_dossier_reserve() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    project(root);
    store::update(root, |p| p.create_product("Boutique")).unwrap();
    let nodes = crate::tree::read(root).unwrap();
    assert!(
        nodes
            .iter()
            .all(|n| !matches!(n, crate::tree::TreeNode::Folder { name, .. } if name == "recette")),
        "{nodes:?}"
    );
    assert!(crate::tree::create_folder(root, "", "recette").is_err());
}

#[test]
fn q3_nouvelle_version_d_un_test_copie_soeur_etiquetee() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    project(root);
    let mut p = boutique();
    store::write(root, &p).unwrap();
    let test = "commandes/Créer une commande";
    versions::set_test_version(root, &p, test, Some("boutique-v2")).unwrap();
    let copy = versions::new_test_version(root, &p, test, "boutique-v3").unwrap();
    assert_eq!(copy, "commandes/Créer une commande (v3)");
    let tags = versions::test_tags(root).unwrap();
    let found: Vec<(&str, Option<&str>)> = tags
        .iter()
        .map(|t| (t.path.as_str(), t.version.as_deref()))
        .collect();
    assert!(found.contains(&(test, Some("boutique-v2"))), "{found:?}");
    assert!(
        found.contains(&(copy.as_str(), Some("boutique-v3"))),
        "{found:?}"
    );
    // L'étiquette n'est jamais montrée parmi les étiquettes du dossier.
    let raw = crate::tree::folder_tags_raw(&root.join(&copy));
    assert_eq!(raw, vec![format!("{VERSION_TAG}boutique-v3")]);
    let nodes = crate::tree::read(root).unwrap();
    let shown = format!("{nodes:?}");
    assert!(!shown.contains("version:"), "{shown}");
    // Deux fois la même copie : refusé.
    assert!(versions::new_test_version(root, &p, test, "boutique-v3").is_err());
    // Retirer la version ; une version inconnue est refusée.
    versions::set_test_version(root, &p, test, None).unwrap();
    assert!(crate::tree::folder_tags_raw(&root.join(test)).is_empty());
    assert!(versions::set_test_version(root, &p, test, Some("nulle")).is_err());
    p.delete_version("boutique", "boutique-v3").unwrap();
    assert!(p.version("boutique-v3").is_none());
}
