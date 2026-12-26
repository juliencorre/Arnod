//! Tests et dossiers déposés sur une exigence, une campagne ou un plan de test
//! (`docs/plan-glisser-partout.md`, GP3, GP4 ; R1, R2, R3).

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use super::camp_files::{self, NewCampaign, NewCampaignSource};
use super::campaigns::{Campaign, FOLDERS_FORMAT, FORMAT, Plan};
use super::drop_targets::{self, DropRefusals};
use super::products::Products;
use super::req_files;
use super::req_links;
use super::requirements::{
    CriterionDraft, Criticality, NewRequirement, Requirement, RequirementDraft, RequirementKind,
};
use super::selection::{self, SelectionRefusal, SelectionTarget};
use super::store;
use super::tests::{boutique, project};
use crate::error::CommandError;
use crate::tree::{self, undo::Undo};

const CREER: &str = "commandes/Créer une commande";
const ANNULER: &str = "commandes/Annuler une commande";
const EXPIREE: &str = "commandes/refus/Carte expirée";
const PAYER: &str = "paiement/Payer";
const V2: &str = "boutique-v2";

fn add_test(root: &Path, path: &str) {
    let dir = root.join(path);
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join("etape.yml"),
        "info:\n  name: Étape\n  type: http\n  seq: 1\nhttp:\n  method: GET\n  url: https://exemple.test/\n",
    )
    .unwrap();
}

fn requirement(root: &Path, id: &str, until: Option<&str>) {
    let draft = RequirementDraft {
        title: format!("Exigence {id}"),
        description: String::new(),
        kind: RequirementKind::Business,
        criticality: Criticality::High,
        criteria: ["Premier", "Second"]
            .iter()
            .map(|text| CriterionDraft {
                id: None,
                text: (*text).to_owned(),
            })
            .collect(),
        folder: String::new(),
        source: String::new(),
        endpoints: Vec::new(),
    };
    let new = NewRequirement {
        id: id.to_owned(),
        product: "boutique".to_owned(),
        since: "boutique-v1".to_owned(),
        draft,
    };
    let mut created = Requirement::create(&new, &boutique()).unwrap();
    created.until = until.map(str::to_owned);
    req_files::create(root, "", &created).unwrap();
}

/// Boutique : quatre tests, un dossier sans test, deux exigences (la seconde terminée), la
/// validation de v2.
fn setup(root: &Path) -> Products {
    project(root);
    for test in [ANNULER, EXPIREE, PAYER] {
        add_test(root, test);
    }
    fs::create_dir_all(root.join("brouillons")).unwrap();
    let products = boutique();
    store::write(root, &products).unwrap();
    requirement(root, "EX-1", None);
    requirement(root, "EX-2", Some(V2));
    camp_files::create_validation(root, &products, V2, "2026-12-24").unwrap();
    products
}

fn tags(root: &Path, test: &str) -> Vec<String> {
    tree::folder_tags_raw(&root.join(test))
}

fn owned(items: &[&str]) -> Vec<String> {
    items.iter().map(|item| (*item).to_owned()).collect()
}

/// Tous les fichiers du projet, pour vérifier qu'un refus ou une annulation n'en change aucun.
fn files(root: &Path) -> BTreeMap<String, String> {
    fn visit(dir: &Path, out: &mut BTreeMap<String, String>) {
        for entry in fs::read_dir(dir).unwrap().flatten() {
            let path = entry.path();
            if path.is_dir() {
                visit(&path, out);
            } else {
                out.insert(
                    path.display().to_string(),
                    fs::read_to_string(&path).unwrap(),
                );
            }
        }
    }
    let mut out = BTreeMap::new();
    visit(root, &mut out);
    out
}

fn cover(
    root: &Path,
    id: &str,
    criterion: Option<&str>,
    tests: &[&str],
) -> Result<(Vec<String>, Undo), CommandError> {
    req_links::cover(root, id, criterion, &owned(tests))
}

/// Campagne de v2, sans aucun test, puis réglée par `change`.
fn campaign(root: &Path, name: &str, change: impl FnOnce(&mut Campaign)) -> SelectionTarget {
    let source = NewCampaignSource::Tests {
        paths: owned(&[CREER]),
    };
    let new = NewCampaign {
        name: name.to_owned(),
        source,
    };
    let id = camp_files::create_campaign(root, V2, &new).unwrap();
    let file = camp_files::campaign_file(root, V2, &id).unwrap();
    let mut written = camp_files::read_campaign(root, &file).unwrap();
    written.tests.clear();
    change(&mut written);
    written.format = written.needed_format();
    camp_files::write_yaml(&file, &written).unwrap();
    SelectionTarget::Campaign {
        version: V2.to_owned(),
        id,
    }
}

fn read_campaign(root: &Path, target: &SelectionTarget) -> Campaign {
    let SelectionTarget::Campaign { version, id } = target else {
        panic!("une campagne");
    };
    let file = camp_files::campaign_file(root, version, id).unwrap();
    camp_files::read_campaign(root, &file).unwrap()
}

fn launched(root: &Path, target: &SelectionTarget) -> Vec<String> {
    let SelectionTarget::Campaign { version, id } = target else {
        panic!("une campagne");
    };
    let products = store::read(root).unwrap();
    camp_files::launch_tests(root, &products, version, id, "Recette").unwrap()
}

fn plan(root: &Path, name: &str, folders: &[&str], tests: &[&str]) -> SelectionTarget {
    let draft = Plan {
        format: FORMAT,
        name: name.to_owned(),
        description: "À garder".to_owned(),
        folders: owned(folders),
        tests: owned(tests),
    };
    SelectionTarget::Plan {
        id: camp_files::save_plan(root, None, &draft).unwrap(),
    }
}

#[test]
fn gp3_un_lien_de_plus_garde_les_autres_et_s_annule_a_l_octet() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let before = ["smoke", "version:boutique-v2", "exig:EX-1#C1"];
    tree::set_folder_tags_raw(root, CREER, &owned(&before)).unwrap();
    let all = files(root);

    let (linked, undo) = cover(root, "EX-1", Some("C2"), &[CREER]).unwrap();
    assert_eq!(linked, [CREER]);
    assert_eq!(
        tags(root, CREER),
        [
            "smoke",
            "version:boutique-v2",
            "exig:EX-1#C1",
            "exig:EX-1#C2"
        ]
    );
    undo.apply().unwrap();
    assert_eq!(files(root), all);

    // Un test sans `folder.yml` le retrouve absent.
    let (_, undo) = cover(root, "EX-1", None, &[PAYER]).unwrap();
    assert_eq!(tags(root, PAYER), ["exig:EX-1"]);
    undo.apply().unwrap();
    assert_eq!(files(root), all);
}

#[test]
fn gp3_plusieurs_tests_d_un_coup_sans_ceux_qui_sont_deja_lies() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    tree::set_folder_tags_raw(root, CREER, &owned(&["exig:EX-1"])).unwrap();
    let all = files(root);
    let (linked, undo) = cover(root, "EX-1", Some("C1"), &[CREER, PAYER, ANNULER]).unwrap();
    assert_eq!(linked, [PAYER, ANNULER]);
    assert_eq!(tags(root, CREER), ["exig:EX-1"]);
    assert_eq!(tags(root, PAYER), ["exig:EX-1#C1"]);
    undo.apply().unwrap();
    assert_eq!(files(root), all);
}

#[test]
fn r2_un_lien_sans_effet_ou_impossible_se_refuse_sans_rien_ecrire() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    tree::set_folder_tags_raw(root, CREER, &owned(&["exig:EX-1"])).unwrap();
    tree::set_folder_tags_raw(root, PAYER, &owned(&["exig:EX-1#C1"])).unwrap();
    let all = files(root);
    for (id, criterion, tests, message) in [
        (
            "EX-1",
            Some("C2"),
            vec![CREER],
            "« Créer une commande » est déjà lié à EX-1 · C2.",
        ),
        ("EX-1", None, vec![PAYER], "« Payer » est déjà lié à EX-1."),
        (
            "EX-1",
            Some("C1"),
            vec![CREER, PAYER],
            "Ces tests sont déjà liés à EX-1 · C1.",
        ),
        (
            "EX-2",
            None,
            vec![ANNULER],
            "EX-2 est terminée : un test ne peut plus la couvrir.",
        ),
        (
            "EX-1",
            Some("C9"),
            vec![ANNULER],
            "EX-1 n'a pas de critère C9.",
        ),
        (
            "EX-1",
            None,
            vec![ANNULER, "commandes"],
            "Ce test n'existe plus, ou ce dossier n'est pas un test.",
        ),
        (
            "EX-9",
            None,
            vec![ANNULER],
            "L'exigence EX-9 n'existe plus dans ce projet.",
        ),
    ] {
        assert_eq!(
            cover(root, id, criterion, &tests).unwrap_err().message,
            message
        );
    }
    assert_eq!(files(root), all);
}

#[test]
fn gp4_un_test_rejoint_une_campagne_qui_le_joue_ensuite() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    let smoke = campaign(root, "Smoke", |c| {
        c.tests = owned(&[CREER]);
        c.tags = owned(&["critique"]);
    });
    let all = files(root);
    let paths = owned(&[PAYER, CREER]);
    let (added, undo) = selection::add(root, &products, &smoke, &paths).unwrap();
    assert_eq!(added, [PAYER], "sans celui qu'elle jouait déjà");
    let written = read_campaign(root, &smoke);
    assert_eq!(written.tests, [CREER, PAYER]);
    assert_eq!(written.tags, ["critique"]);
    assert_eq!(written.format, FORMAT);
    assert_eq!(launched(root, &smoke), [CREER, PAYER]);
    undo.apply().unwrap();
    assert_eq!(files(root), all);
}

#[test]
fn gp4_un_dossier_est_suivi_et_remplace_ce_qu_il_contient() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    // Une version du test qui ne vaut pas pour v2 : le dossier ne la jouerait pas, elle reste choisie.
    let v3 = "commandes/Annuler une commande (v3)";
    add_test(root, v3);
    tree::set_folder_tags_raw(root, v3, &owned(&["version:boutique-v3"])).unwrap();
    let gone = "commandes/Disparu";
    let target = campaign(root, "Smoke", |c| {
        c.tests = owned(&[CREER, v3, gone, PAYER]);
        c.folders = owned(&["commandes/refus"]);
    });
    let paths = owned(&["commandes", ANNULER]);
    let (added, undo) = selection::add(root, &products, &target, &paths).unwrap();
    assert_eq!(added, ["commandes"], "le test est dans le dossier");
    let written = read_campaign(root, &target);
    assert_eq!(written.folders, ["commandes"]);
    assert_eq!(written.tests, [v3, gone, PAYER]);
    assert_eq!(written.format, FOLDERS_FORMAT);
    // Un test ajouté au dossier rejoint l'exécution suivante.
    add_test(root, "commandes/Nouveau");
    assert!(launched(root, &target).contains(&"commandes/Nouveau".to_owned()));
    undo.apply().unwrap();
    assert_eq!(read_campaign(root, &target).folders, ["commandes/refus"]);
}

#[test]
fn gp4_un_plan_de_test_recoit_tests_et_dossiers() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    let target = plan(root, "Non-régression", &["commandes/refus"], &[CREER]);
    let all = files(root);
    let paths = owned(&["commandes", PAYER]);
    let (added, undo) = selection::add(root, &products, &target, &paths).unwrap();
    assert_eq!(added, ["commandes", PAYER]);
    let SelectionTarget::Plan { id } = &target else {
        panic!("un plan");
    };
    let written = camp_files::read_plan(root, id).unwrap();
    assert_eq!(written.folders, ["commandes"]);
    assert_eq!(written.tests, [PAYER]);
    assert_eq!(written.description, "À garder");
    undo.apply().unwrap();
    assert_eq!(files(root), all);
}

#[test]
fn r2_un_ajout_sans_effet_se_refuse_et_dit_pourquoi() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    tree::set_folder_tags(root, CREER, &owned(&["critique"])).unwrap();
    let smoke = campaign(root, "Smoke", |c| c.tags = owned(&["critique"]));
    let whole = campaign(root, "Complète", |c| c.folders = owned(&[""]));
    let closed = campaign(root, "Ancienne", |c| c.closed = true);
    let release = plan(root, "Non-régression", &["paiement"], &[]);
    let from_plan = campaign(root, "Du plan", |c| {
        c.plan = Some("non-regression".to_owned())
    });
    let all = files(root);
    for (target, paths, message) in [
        (
            &smoke,
            vec![CREER],
            "La campagne « Smoke » joue déjà « Créer une commande ».",
        ),
        (
            &whole,
            vec!["commandes"],
            "La campagne « Complète » joue déjà « commandes ».",
        ),
        (
            &whole,
            vec![CREER, PAYER],
            "La campagne « Complète » joue déjà tous ces tests.",
        ),
        (
            &closed,
            vec![CREER],
            "La campagne « Ancienne » est clôturée : rouvrez-la pour y ajouter un test.",
        ),
        (
            &release,
            vec![PAYER],
            "Le plan « Non-régression » joue déjà « Payer ».",
        ),
        (
            &from_plan,
            vec!["paiement"],
            "La campagne « Du plan » joue déjà « paiement ».",
        ),
        (
            &smoke,
            vec!["brouillons"],
            "« brouillons » ne contient aucun test.",
        ),
        (
            &smoke,
            vec![PAYER, "commandes/Créer une commande/creer.yml"],
            "Seuls des tests, ou des dossiers qui en contiennent, se jouent ici.",
        ),
    ] {
        let refused = selection::add(root, &products, target, &owned(&paths)).unwrap_err();
        assert_eq!(refused.message, message);
    }
    assert_eq!(files(root), all);
}

/// R2 : ce qui se refuse au survol est exactement ce que le dépôt refuserait.
#[test]
fn r2_le_survol_dit_la_meme_chose_que_le_depot() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    tree::set_folder_tags_raw(root, CREER, &owned(&["exig:EX-1"])).unwrap();
    tree::set_folder_tags_raw(root, PAYER, &owned(&["exig:EX-1#C1"])).unwrap();
    let release = plan(root, "Non-régression", &["paiement"], &[]);
    let campaigns = [
        campaign(root, "Smoke", |c| c.tests = owned(&[CREER])),
        campaign(root, "Complète", |c| c.folders = owned(&[""])),
        campaign(root, "Ancienne", |c| c.closed = true),
        campaign(root, "Du plan", |c| {
            c.plan = Some("non-regression".to_owned())
        }),
    ];
    let all = files(root);
    let mut refused = 0;
    for paths in [
        vec![CREER],
        vec![PAYER],
        vec![ANNULER],
        vec![CREER, PAYER],
        vec!["paiement"],
        vec!["commandes", PAYER],
        vec!["brouillons"],
    ] {
        let paths = owned(&paths);
        let said = drop_targets::refusals(root, &products, &paths).unwrap();
        let mut agree =
            |said: bool, done: Result<(Vec<String>, Undo), CommandError>, what: &str| {
                assert_eq!(said, done.is_err(), "{what} : {paths:?}");
                refused += usize::from(said);
                if let Ok((_, undo)) = done {
                    undo.apply().unwrap();
                }
            };
        for target in campaigns.iter().chain([&release]) {
            let done = selection::add(root, &products, target, &paths);
            agree(refuses(&said, target), done, "campagne ou plan");
        }
        if paths
            .iter()
            .all(|path| [CREER, PAYER, ANNULER].contains(&path.as_str()))
        {
            for id in ["EX-1", "EX-2"] {
                let entry = said.requirements.iter().find(|r| r.id == id);
                let done = req_links::cover(root, id, None, &paths);
                agree(entry.is_some(), done, id);
                for criterion in ["C1", "C2"] {
                    let said = entry.is_some_and(|r| r.criteria.iter().any(|c| c == criterion));
                    let done = req_links::cover(root, id, Some(criterion), &paths);
                    agree(said, done, criterion);
                }
            }
        } else {
            assert!(said.requirements.is_empty());
        }
    }
    assert!(refused > 20, "des refus et des accords : {refused}");
    assert_eq!(files(root), all);
}

fn refuses(said: &DropRefusals, target: &SelectionTarget) -> bool {
    match target {
        SelectionTarget::Campaign { version, id } => said
            .campaigns
            .iter()
            .any(|c| &c.version == version && &c.id == id),
        SelectionTarget::Plan { id } => said.plans.iter().any(|p| &p.id == id),
    }
}

#[test]
fn r2_le_survol_dit_pourquoi() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let products = setup(root);
    campaign(root, "Ancienne", |c| c.closed = true);
    campaign(root, "Complète", |c| c.folders = owned(&[""]));
    let reasons = |path: &str| -> Vec<(String, SelectionRefusal)> {
        let said = drop_targets::refusals(root, &products, &owned(&[path])).unwrap();
        let mut found: Vec<_> = said
            .campaigns
            .into_iter()
            .map(|c| (c.id, c.reason))
            .collect();
        found.sort_by(|a, b| a.0.cmp(&b.0));
        found
    };
    assert_eq!(
        reasons(CREER),
        [
            ("ancienne".to_owned(), SelectionRefusal::Closed),
            ("complete".to_owned(), SelectionRefusal::Played),
        ]
    );
    assert_eq!(reasons("brouillons")[1].1, SelectionRefusal::NoTest);
    let said = drop_targets::refusals(root, &products, &owned(&[CREER])).unwrap();
    assert_eq!(said.requirements.len(), 1);
    assert!(said.requirements[0].ended);
    assert_eq!(said.requirements[0].criteria, ["C1", "C2"]);
}
