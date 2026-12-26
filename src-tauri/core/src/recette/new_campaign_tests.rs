//! « Nouvelle campagne » et « tout le référentiel » (`docs/plan-recette-courte.md`, RE1 à RE4,
//! règles R1 à R3).

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use super::camp_files::{self, CampaignEdit, CampaignSource, NewCampaign, NewCampaignSource};
use super::campaigns::{ExecutedTest, Plan, TestOutcome};
use super::new_campaign::{self, CampaignDraft, CampaignField, CampaignProposal};
use super::products::{ContractsFrom, NewVersion, Products, VersionState};
use super::tests::{boutique, project};
use super::versions::{self, TestTag};
use super::{VERSION_TAG, store};
use crate::error::CommandErrorKind;
use crate::tree;

const CREER: &str = "commandes/Créer une commande";
const ANNULER: &str = "commandes/Annuler une commande";
const PAYER: &str = "paiement/Payer";
const TODAY: &str = "2026-12-24";

fn add_test(root: &Path, path: &str) {
    let dir = root.join(path);
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join("etape.yml"),
        "info:\n  name: Étape\n  type: http\n  seq: 1\nhttp:\n  method: GET\n  url: https://exemple.test/\n",
    )
    .unwrap();
}

/// Trois tests, deux environnements, aucun produit.
fn setup(root: &Path) {
    project(root);
    add_test(root, ANNULER);
    add_test(root, PAYER);
    fs::create_dir_all(root.join("environments")).unwrap();
    fs::write(root.join("environments/local.yml"), "name: Local\n").unwrap();
    fs::write(root.join("environments/recette.yml"), "name: Recette\n").unwrap();
}

/// Chaque fichier du projet et son contenu, pour dire que rien n'a bougé.
fn files(root: &Path) -> BTreeMap<String, String> {
    fn visit(root: &Path, dir: &Path, out: &mut BTreeMap<String, String>) {
        for entry in fs::read_dir(dir).unwrap().map(Result::unwrap) {
            let path = entry.path();
            if path.is_dir() {
                visit(root, &path, out);
            } else {
                let name = path.strip_prefix(root).unwrap().display().to_string();
                out.insert(name, fs::read_to_string(&path).unwrap_or_default());
            }
        }
    }
    let mut out = BTreeMap::new();
    visit(root, root, &mut out);
    out
}

fn draft(product: &str, version: &str) -> CampaignDraft {
    CampaignDraft {
        product: Some(product.to_owned()),
        version: Some(version.to_owned()),
        ..CampaignDraft::default()
    }
}

fn propose(root: &Path, draft: &CampaignDraft) -> CampaignProposal {
    new_campaign::propose(root, &store::read(root).unwrap(), draft).unwrap()
}

fn fields(proposal: &CampaignProposal) -> Vec<(CampaignField, &str)> {
    proposal
        .problems
        .iter()
        .map(|p| (p.field, p.message.as_str()))
        .collect()
}

fn launched(root: &Path, version: &str, id: &str, environment: &str) -> Vec<String> {
    let products = store::read(root).unwrap();
    camp_files::launch_tests(root, &products, version, id, environment).unwrap()
}

fn tag(path: &str, version: Option<&str>) -> TestTag {
    TestTag {
        path: path.to_owned(),
        name: path.rsplit('/').next().unwrap().to_owned(),
        version: version.map(str::to_owned),
        tags: Vec::new(),
    }
}

// --- R3 : tout le référentiel -----------------------------------------------------------------

#[test]
fn r3_seule_la_version_d_un_test_qui_s_applique_est_jouee() {
    let mut products = boutique();
    let other = products.create_product("Paiement").unwrap();
    let new = NewVersion {
        number: "v1".to_owned(),
        label: String::new(),
        after: None,
        due: String::new(),
        contracts: ContractsFrom::None,
    };
    let paiement = products.add_version(&other, &new, &[]).unwrap();
    let tests = [
        tag("a/Commander", None),
        tag("a/Commander (v2)", Some("boutique-v2")),
        tag("a/Commander (v3)", Some("boutique-v3")),
        tag("a/Rembourser", Some("boutique-v3")),
        tag("b/Sans version", None),
        tag("b/Débiter", Some(&paiement)),
        tag("b/Ancien", Some("version-supprimée")),
    ];
    let applies = |version: &str| -> Vec<String> {
        let found = versions::applicable(&products, version, &tests).unwrap();
        tests
            .iter()
            .map(|t| t.path.clone())
            .filter(|p| found.contains(p))
            .collect()
    };
    assert_eq!(
        applies("boutique-v1"),
        ["a/Commander", "b/Sans version", "b/Ancien"]
    );
    assert_eq!(
        applies("boutique-v2"),
        ["a/Commander (v2)", "b/Sans version", "b/Ancien"]
    );
    assert_eq!(
        applies("boutique-v3-1"),
        [
            "a/Commander (v3)",
            "a/Rembourser",
            "b/Sans version",
            "b/Ancien"
        ]
    );
    // Vu de l'autre produit, seuls comptent ses tests et ceux qui n'ont pas de version.
    assert_eq!(
        applies(&paiement),
        ["a/Commander", "b/Sans version", "b/Débiter", "b/Ancien"]
    );
    let err = versions::applicable(&products, "inconnue", &tests).unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::NotFound);
}

#[test]
fn r3_une_campagne_complete_suit_le_referentiel_et_fige_ce_qu_elle_a_joue() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let (made, _) = new_campaign::create(root, &draft("Boutique", "v1"), TODAY).unwrap();
    let products = store::read(root).unwrap();
    let view = camp_files::campaign(root, &products, &made.version, &made.id, "Local").unwrap();
    assert_eq!(view.name, "Complète");
    assert_eq!(view.source, CampaignSource::All);
    assert_eq!(
        launched(root, &made.version, &made.id, "Local"),
        [ANNULER, CREER, PAYER]
    );
    camp_files::record_execution(
        root,
        &made.version,
        &made.id,
        "Local",
        "2026-12-24T10:00".to_owned(),
        "2026-12-24T10:05".to_owned(),
        false,
        [ANNULER, CREER, PAYER]
            .iter()
            .map(|p| ExecutedTest::new(*p, TestOutcome::Passed))
            .collect(),
    )
    .unwrap();

    // Un test ajouté rejoint la prochaine exécution ; celle qui est faite garde sa liste.
    add_test(root, "paiement/Rembourser");
    assert_eq!(
        launched(root, &made.version, &made.id, "Local"),
        [ANNULER, CREER, PAYER, "paiement/Rembourser"]
    );
    let view = camp_files::campaign(root, &products, &made.version, &made.id, "Local").unwrap();
    assert_eq!(view.tests.len(), 4);
    assert_eq!(view.executions[0].total, 3);

    // Une nouvelle version d'un test remplace l'ancienne à partir d'elle.
    tree::set_folder_tags_raw(root, PAYER, &[format!("{VERSION_TAG}{}", made.version)]).unwrap();
    let (next, _) = new_campaign::create(root, &draft("boutique", "v2"), TODAY).unwrap();
    versions::new_test_version(root, &store::read(root).unwrap(), PAYER, &next.version).unwrap();
    assert_eq!(
        launched(root, &made.version, &made.id, "Local"),
        [ANNULER, CREER, PAYER, "paiement/Rembourser"]
    );
    assert_eq!(
        launched(root, &next.version, &next.id, "Local"),
        [ANNULER, CREER, "paiement/Payer (v2)", "paiement/Rembourser"]
    );
}

#[test]
fn r3_son_fichier_est_refuse_par_une_version_qui_ne_la_connait_pas() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let (made, _) = new_campaign::create(root, &draft("Boutique", "v1"), TODAY).unwrap();
    let file = camp_files::campaign_file(root, &made.version, &made.id).unwrap();
    assert!(fs::read_to_string(&file).unwrap().contains("format: 2"));
    // La modifier garde ce qu'elle suit.
    let edit = CampaignEdit {
        closed: Some(true),
        ..CampaignEdit::default()
    };
    camp_files::edit_campaign(root, &made.version, &made.id, &edit).unwrap();
    let text = fs::read_to_string(&file).unwrap();
    assert!(
        text.contains("format: 2") && text.contains("folders:"),
        "{text}"
    );
    // Une campagne sans dossier reste lisible par toutes les versions.
    let hand = camp_files::create_campaign(
        root,
        &made.version,
        &NewCampaign {
            name: "Smoke".to_owned(),
            source: NewCampaignSource::Tests {
                paths: vec![CREER.to_owned()],
            },
        },
    )
    .unwrap();
    let hand = camp_files::campaign_file(root, &made.version, &hand).unwrap();
    let text = fs::read_to_string(hand).unwrap();
    assert!(
        text.contains("format: 1") && !text.contains("folders"),
        "{text}"
    );
    // Un format que cette version ne connaît pas est signalé, jamais réécrit.
    let newer = fs::read_to_string(&file)
        .unwrap()
        .replace("format: 2", "format: 3");
    fs::write(&file, &newer).unwrap();
    let err = camp_files::edit_campaign(root, &made.version, &made.id, &edit).unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::NewerVersion);
    assert_eq!(fs::read_to_string(&file).unwrap(), newer);
}

// --- R1 et R2 : tout ou rien, un nom connu est repris -------------------------------------------

#[test]
fn re1_une_premiere_campagne_cree_ce_qui_lui_manque_et_annuler_retire_tout() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let before = files(root);
    let (made, undo) = new_campaign::create(root, &draft(" Boutique ", "v1"), TODAY).unwrap();
    let products = store::read(root).unwrap();
    let (product, version) = products.version(&made.version).unwrap();
    assert_eq!(
        (product.name.as_str(), version.number.as_str()),
        ("Boutique", "v1")
    );
    assert_eq!(version.state, VersionState::Planned);
    let list = camp_files::validations(root, &products);
    assert_eq!(list.validations.len(), 1);
    assert_eq!(list.validations[0].campaigns[0].name, "Complète");

    // « Annuler » les retire ensemble, même après une première exécution.
    camp_files::record_execution(
        root,
        &made.version,
        &made.id,
        "Local",
        "2026-12-24T10:00".to_owned(),
        "2026-12-24T10:05".to_owned(),
        false,
        vec![ExecutedTest::new(CREER, TestOutcome::Passed)],
    )
    .unwrap();
    undo.apply().unwrap();
    assert_eq!(files(root), before);

    // Une exécution qui finit après « Annuler » ne laisse rien derrière elle.
    let late = camp_files::record_execution(
        root,
        &made.version,
        &made.id,
        "Local",
        "2026-12-24T10:00".to_owned(),
        "2026-12-24T10:05".to_owned(),
        true,
        Vec::new(),
    )
    .unwrap_err();
    assert_eq!(late.kind, CommandErrorKind::NotFound);
    assert_eq!(files(root), before);
}

#[test]
fn r1_annuler_ne_retire_que_ce_que_la_campagne_a_cree() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    new_campaign::create(root, &draft("Boutique", "v1"), TODAY).unwrap();
    let before = files(root);
    // Même version : la validation et la première campagne restent.
    let (second, undo) = new_campaign::create(root, &draft("Boutique", "v1"), TODAY).unwrap();
    assert_eq!(second.id, "complete-2");
    undo.apply().unwrap();
    assert_eq!(files(root), before);
    // Autre version : produits.yml retrouve son texte.
    let (_, undo) = new_campaign::create(root, &draft("Boutique", "v2"), TODAY).unwrap();
    assert_ne!(files(root), before);
    undo.apply().unwrap();
    assert_eq!(files(root), before);
}

#[test]
fn r1_un_refus_ne_laisse_aucun_fichier() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let before = files(root);
    let refused = |draft: &CampaignDraft| {
        let error = new_campaign::create(root, draft, TODAY).unwrap_err();
        assert_eq!(files(root), before, "{}", error.message);
        error.message
    };
    assert_eq!(refused(&draft("  ", "v1")), "Donnez un nom de produit.");
    assert_eq!(
        refused(&draft("Boutique", "")),
        "Donnez un numéro ou libellé de version."
    );
    let source = |source: NewCampaignSource| CampaignDraft {
        source,
        ..draft("Boutique", "v1")
    };
    assert_eq!(
        refused(&source(NewCampaignSource::Tests { paths: vec![] })),
        "Choisissez au moins un test."
    );
    assert_eq!(
        refused(&source(NewCampaignSource::Tags {
            tags: vec![" # ".to_owned()]
        })),
        "Choisissez au moins une étiquette."
    );
    assert_eq!(
        refused(&source(NewCampaignSource::Plan { id: String::new() })),
        "Choisissez un plan de test."
    );
    // Lancer une campagne qui n'a rien à jouer est refusé avant d'écrire.
    assert_eq!(
        refused(&CampaignDraft {
            launch: Some("Local".to_owned()),
            ..source(NewCampaignSource::Tags {
                tags: vec!["inconnue".to_owned()]
            })
        }),
        "Aucun test de cette campagne n'est joué sur « Local »."
    );

    // Une écriture qui échoue après celle du produit la remet comme avant.
    fs::create_dir_all(root.join("recette")).unwrap();
    fs::write(root.join("recette/validations"), "un fichier").unwrap();
    let before = files(root);
    new_campaign::create(root, &draft("Boutique", "v1"), TODAY).unwrap_err();
    assert_eq!(files(root), before);
}

#[test]
fn r2_un_nom_connu_est_repris_et_une_version_nouvelle_vient_apres() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    store::write(root, &boutique()).unwrap();
    let known = propose(root, &draft("BOUTIQUE", "V3"));
    assert_eq!(
        (known.product.as_str(), known.version.as_str()),
        ("Boutique", "v3")
    );
    assert!(!known.new_product && !known.new_version);
    let new = propose(root, &draft("boutique", "v4"));
    assert_eq!(
        (new.product.as_str(), new.version.as_str()),
        ("Boutique", "v4")
    );
    assert!(!new.new_product && new.new_version);

    let text = fs::read_to_string(store::path(root)).unwrap();
    new_campaign::create(root, &draft("BOUTIQUE", "V3"), TODAY).unwrap();
    assert_eq!(fs::read_to_string(store::path(root)).unwrap(), text);
    let (made, _) = new_campaign::create(root, &draft("boutique", "v4"), TODAY).unwrap();
    let products = store::read(root).unwrap();
    assert_eq!(products.products.len(), 1);
    let last = products.products[0].versions.last().unwrap();
    assert_eq!(
        (last.id.as_str(), last.number.as_str()),
        (made.version.as_str(), "v4")
    );
    assert_eq!(last.state, VersionState::Planned);
}

// --- RE2 et RE3 : ce que la fenêtre propose -----------------------------------------------------

#[test]
fn re2_le_produit_et_la_version_en_cours_sont_deja_ecrits() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    let place = |draft: &CampaignDraft| {
        let p = propose(root, draft);
        (p.product, p.version)
    };
    let of = |product: &str, version: &str| (product.to_owned(), version.to_owned());
    // Aucun produit : rien n'est inventé, seule la première version est proposée.
    assert_eq!(place(&CampaignDraft::default()), of("", "v1"));
    let empty = propose(root, &CampaignDraft::default());
    assert!(!empty.new_product);
    assert_eq!(
        fields(&empty),
        [(CampaignField::Product, "Donnez un nom de produit.")]
    );

    // La dernière version, sauf si une autre se valide ou est en cours.
    let mut products: Products = boutique();
    store::write(root, &products).unwrap();
    assert_eq!(place(&CampaignDraft::default()), of("Boutique", "v3.1"));
    camp_files::create_validation(root, &products, "boutique-v2", TODAY).unwrap();
    assert_eq!(place(&CampaignDraft::default()), of("Boutique", "v2"));
    products.products[0].versions[3].state = VersionState::InProgress;
    store::write(root, &products).unwrap();
    assert_eq!(place(&CampaignDraft::default()), of("Boutique", "v3"));
    products.products[0].versions[3].validated = TODAY.to_owned();
    store::write(root, &products).unwrap();
    assert_eq!(place(&CampaignDraft::default()), of("Boutique", "v2"));

    // Un autre produit propose sa version ; un produit nouveau, « v1 ».
    let other = CampaignDraft {
        product: Some("Paiement".to_owned()),
        ..CampaignDraft::default()
    };
    assert_eq!(place(&other), of("Paiement", "v1"));
    let id = products.create_product("Paiement").unwrap();
    store::write(root, &products).unwrap();
    assert_eq!(place(&other), of("Paiement", "v1"));
    products.ensure_version("Paiement", "2026.1", &[]).unwrap();
    assert_eq!(products.product(&id).unwrap().versions.len(), 1);
    store::write(root, &products).unwrap();
    assert_eq!(place(&other), of("Paiement", "2026.1"));
}

#[test]
fn re3_le_nom_et_le_nombre_de_tests_suivent_la_source() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    tree::set_folder_tags(root, "paiement", &["smoke".to_owned()]).unwrap();
    let plan = camp_files::save_plan(
        root,
        None,
        &Plan {
            name: "Non-régression".to_owned(),
            folders: vec!["commandes".to_owned()],
            ..Plan::default()
        },
    )
    .unwrap();
    let ask = |source: NewCampaignSource| {
        let p = propose(
            root,
            &CampaignDraft {
                source,
                ..draft("Boutique", "v1")
            },
        );
        (p.name, p.tests, p.all)
    };
    let of = |name: &str, tests: usize| (name.to_owned(), tests, 3);
    assert_eq!(ask(NewCampaignSource::All), of("Complète", 3));
    assert_eq!(
        ask(NewCampaignSource::Plan { id: plan.clone() }),
        of("Non-régression", 2)
    );
    let tags = |tags: &[&str]| NewCampaignSource::Tags {
        tags: tags.iter().map(|t| (*t).to_owned()).collect(),
    };
    assert_eq!(ask(tags(&["#smoke"])), of("#smoke", 1));
    assert_eq!(ask(tags(&["smoke", "lent"])), of("#smoke #lent", 1));
    assert_eq!(ask(tags(&[])), of("Par étiquettes", 0));
    let hand = |paths: &[&str]| NewCampaignSource::Tests {
        paths: paths.iter().map(|p| (*p).to_owned()).collect(),
    };
    assert_eq!(ask(hand(&[CREER, PAYER])), of("Sélection", 2));
    // Trop d'étiquettes pour un nom : on garde celles qui tiennent.
    let many: Vec<String> = (0..40).map(|n| format!("étiquette-{n}")).collect();
    let (name, _, _) = ask(NewCampaignSource::Tags { tags: many });
    assert!(name.starts_with("#étiquette-0 #étiquette-1") && name.chars().count() <= 80);

    // Un nom pris est numéroté, une campagne reprise passe au numéro suivant.
    new_campaign::create(root, &draft("Boutique", "v1"), TODAY).unwrap();
    assert_eq!(ask(NewCampaignSource::All), of("Complète 2", 3));
    let (sprint, _) = new_campaign::create(
        root,
        &CampaignDraft {
            name: Some("Sprint 12".to_owned()),
            source: tags(&["smoke"]),
            ..draft("Boutique", "v1")
        },
        TODAY,
    )
    .unwrap();
    assert_eq!(
        ask(NewCampaignSource::Campaign {
            id: sprint.id.clone()
        }),
        of("Sprint 13", 1)
    );
    let again = propose(root, &draft("Boutique", "v1"));
    let siblings: Vec<_> = again
        .campaigns
        .iter()
        .map(|c| (c.name.as_str(), c.tests))
        .collect();
    assert_eq!(siblings, [("Complète", 3), ("Sprint 12", 1)]);
    // Dans une autre version, le nom est de nouveau libre.
    assert_eq!(propose(root, &draft("Boutique", "v2")).name, "Complète");
}

#[test]
fn gp8_une_campagne_nait_d_un_test_d_un_dossier_ou_d_une_selection() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    fs::create_dir_all(root.join("archives")).unwrap();
    let from = |paths: &[&str]| CampaignDraft {
        source: NewCampaignSource::Tests {
            paths: paths.iter().map(|p| (*p).to_owned()).collect(),
        },
        ..draft("Boutique", "v1")
    };
    let create = |paths: &[&str]| {
        let (created, _) = new_campaign::create(root, &from(paths), TODAY).unwrap();
        let file = camp_files::campaign_file(root, &created.version, &created.id).unwrap();
        (created, camp_files::read_campaign(root, &file).unwrap())
    };

    // Un seul élément donne son nom ; plusieurs, « Sélection ».
    let (_, one) = create(&[CREER]);
    assert_eq!(one.name, "Créer une commande");
    assert_eq!((one.tests, one.folders), (vec![CREER.to_owned()], vec![]));
    let (_, mixed) = create(&[PAYER, "commandes", ANNULER]);
    assert_eq!(mixed.name, "Sélection");
    // Ce que le dossier contient déjà n'est pas répété.
    assert_eq!(
        (mixed.tests, mixed.folders),
        (vec![PAYER.to_owned()], vec!["commandes".to_owned()])
    );

    // Un dossier est suivi : un test qui y arrive plus tard est joué.
    let (folder, followed) = create(&["commandes"]);
    assert_eq!(followed.name, "commandes");
    assert_eq!(
        (followed.tests, followed.folders),
        (vec![], vec!["commandes".to_owned()])
    );
    add_test(root, "commandes/Relancer");
    let mut played = launched(root, &folder.version, &folder.id, "Local");
    played.sort();
    assert_eq!(played, [ANNULER, CREER, "commandes/Relancer"]);

    // Un dossier sans test ne fait pas une campagne.
    let refused = propose(root, &from(&["archives"]));
    assert_eq!(
        fields(&refused),
        [(CampaignField::Tests, "« archives » ne contient aucun test.")]
    );
}

#[test]
fn re1_chaque_refus_dit_son_champ() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    setup(root);
    new_campaign::create(root, &draft("Boutique", "v1"), TODAY).unwrap();
    let all = propose(
        root,
        &CampaignDraft {
            name: Some("complète".to_owned()),
            source: NewCampaignSource::Plan {
                id: "disparu".to_owned(),
            },
            ..draft("Boutique", "v1")
        },
    );
    assert_eq!(
        fields(&all),
        [
            (CampaignField::Tests, "Ce plan de test n'existe plus."),
            (
                CampaignField::Name,
                "La campagne « complète » existe déjà dans cette validation."
            ),
        ]
    );
    let long = propose(root, &draft(&"x".repeat(61), &"y".repeat(61)));
    assert_eq!(
        fields(&long),
        [
            (
                CampaignField::Product,
                "Le nom de produit ne dépasse pas 60 caractères."
            ),
            (
                CampaignField::Version,
                "Le numéro ou libellé de version ne dépasse pas 60 caractères."
            ),
        ]
    );
    // La sélection d'une autre campagne est reprise avec ses exclusions.
    let copy = |environment: &str| {
        propose(
            root,
            &CampaignDraft {
                source: NewCampaignSource::Campaign {
                    id: "complete".to_owned(),
                },
                launch: Some(environment.to_owned()),
                ..draft("Boutique", "v1")
            },
        )
    };
    let products = store::read(root).unwrap();
    let version = products.products[0].versions[0].id.clone();
    camp_files::edit_campaign(
        root,
        &version,
        "complete",
        &CampaignEdit {
            excluded: Some(camp_files::EnvExclusions {
                environment: "Recette".to_owned(),
                tests: vec![ANNULER.to_owned(), CREER.to_owned(), PAYER.to_owned()],
            }),
            ..CampaignEdit::default()
        },
    )
    .unwrap();
    assert!(copy("Local").problems.is_empty());
    assert_eq!(
        fields(&copy("Recette")),
        [(
            CampaignField::Tests,
            "Aucun test de cette campagne n'est joué sur « Recette »."
        )]
    );
}
