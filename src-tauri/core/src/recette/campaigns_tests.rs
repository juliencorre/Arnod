//! Validations, campagnes, exécutions et plans (`docs/plan-v7.md`, lot C1 : CP1 à CP3).

use std::fs;
use std::path::Path;

use super::camp_files::{
    self, CampaignEdit, CampaignSource, EnvConclusion, EnvExclusions, MatrixCell, NewCampaign,
    NewCampaignSource,
};
use super::campaigns::{self, Evolution, ExecutedTest, Plan, TestOutcome, Verdict};
use super::products::ContractPin;
use super::store;
use super::tests::{boutique, project};
use crate::error::CommandErrorKind;
use crate::tree::{self, undo::Undo};

const CREER: &str = "commandes/Créer une commande";
const ANNULER: &str = "commandes/Annuler une commande";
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

/// Boutique : trois tests, deux environnements, `smoke` sur deux tests ; validation de v2.
fn setup(root: &Path) -> String {
    project(root);
    add_test(root, ANNULER);
    add_test(root, PAYER);
    fs::create_dir_all(root.join("environments")).unwrap();
    fs::write(root.join("environments/recette.yml"), "name: Recette\n").unwrap();
    fs::write(root.join("environments/preprod.yml"), "name: Préprod\n").unwrap();
    tree::set_folder_tags(root, CREER, &["smoke".to_owned()]).unwrap();
    tree::set_folder_tags(root, "paiement", &["smoke".to_owned()]).unwrap();
    let products = boutique();
    store::write(root, &products).unwrap();
    let v2 = products.products[0].versions[1].id.clone();
    camp_files::create_validation(root, &products, &v2, "2026-12-09").unwrap();
    v2
}

fn tests_of(view: &camp_files::CampaignView) -> Vec<&str> {
    view.tests.iter().map(|t| t.path.as_str()).collect()
}

fn record(root: &Path, v: &str, id: &str, env: &str, results: &[(&str, TestOutcome)]) -> u32 {
    camp_files::record_execution(
        root,
        v,
        id,
        env,
        "2026-12-09T10:00".to_owned(),
        "2026-12-09T10:05".to_owned(),
        false,
        results
            .iter()
            .map(|(p, o)| ExecutedTest::new(*p, *o))
            .collect(),
    )
    .unwrap()
}

#[test]
fn evolution_d_un_test_au_fil_des_executions() {
    use TestOutcome::{Failed as F, NotRun as N, Passed as P};
    assert_eq!(campaigns::evolution(&[]), Evolution::NotRun);
    assert_eq!(
        campaigns::evolution(&[(1, Some(N)), (2, None)]),
        Evolution::NotRun
    );
    assert_eq!(
        campaigns::evolution(&[(1, Some(P)), (2, Some(P))]),
        Evolution::Stable
    );
    assert_eq!(
        campaigns::evolution(&[(1, Some(F)), (2, Some(F))]),
        Evolution::AlwaysFailed
    );
    assert_eq!(
        campaigns::evolution(&[(1, Some(F))]),
        Evolution::Failing { since: 1 }
    );
    assert_eq!(
        campaigns::evolution(&[(1, Some(F)), (2, Some(F)), (3, Some(P)), (4, Some(P))]),
        Evolution::Fixed { since: 3 }
    );
    assert_eq!(
        campaigns::evolution(&[(1, Some(P)), (2, None), (3, Some(F)), (4, Some(F))]),
        Evolution::Regressed { since: 3 }
    );
    assert!(Evolution::Fixed { since: 2 }.changed());
    assert!(!Evolution::Stable.changed());
}

#[test]
fn horodatage_et_noms() {
    assert_eq!(campaigns::stamp(0), "1970-01-01T00:00");
    assert_eq!(campaigns::stamp(1_765_276_200_000), "2025-12-09T10:30");
    assert_eq!(
        campaigns::clean_name("  Smoke   v2 ", "la campagne").unwrap(),
        "Smoke v2"
    );
    assert!(campaigns::clean_name("   ", "la campagne").is_err());
}

#[test]
fn cp1_validation_creee_une_seule_fois_et_listee() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let v2 = setup(root);
    let products = store::read(root).unwrap();
    let err = camp_files::create_validation(root, &products, &v2, "2026-12-09").unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::NameTaken);
    assert!(camp_files::create_validation(root, &products, "inconnue", "2026-12-09").is_err());
    let list = camp_files::validations(root, &products);
    assert_eq!(list.validations.len(), 1);
    assert_eq!(list.validations[0].version_number, "v2");
    let view = camp_files::validation(root, &products, &v2).unwrap();
    assert_eq!(view.environments, ["Préprod", "Recette"]);
    assert!(view.campaigns.is_empty());
    assert!(view.matrix.is_empty());
}

#[test]
fn cp2_campagne_par_etiquettes_par_plan_et_a_la_main() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let v2 = setup(root);
    let products = store::read(root).unwrap();
    let new = |name: &str, source| NewCampaign {
        name: name.to_owned(),
        source,
    };
    // 4.9-c : par étiquettes, celles des dossiers comprises.
    let smoke = camp_files::create_campaign(
        root,
        &v2,
        &new(
            "Smoke",
            NewCampaignSource::Tags {
                tags: vec!["#SMOKE".to_owned()],
            },
        ),
    )
    .unwrap();
    assert_eq!(smoke, "smoke");
    let view = camp_files::campaign(root, &products, &v2, &smoke, "Recette").unwrap();
    assert_eq!(tests_of(&view), [CREER, PAYER]);
    assert!(matches!(view.source, CampaignSource::Tags { .. }));
    // Nom déjà pris, sans casse.
    let err = camp_files::create_campaign(
        root,
        &v2,
        &new("smoke", NewCampaignSource::Tests { paths: vec![] }),
    )
    .unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::NameTaken);
    // 6.3-e : plan (un dossier entier et un test choisi).
    let plan = camp_files::save_plan(
        root,
        None,
        &Plan {
            name: "Commandes".to_owned(),
            folders: vec!["commandes".to_owned()],
            ..Plan::default()
        },
    )
    .unwrap();
    let complete = camp_files::create_campaign(
        root,
        &v2,
        &new("Complète", NewCampaignSource::Plan { id: plan.clone() }),
    )
    .unwrap();
    let view = camp_files::campaign(root, &products, &v2, &complete, "Recette").unwrap();
    assert_eq!(tests_of(&view), [ANNULER, CREER]);
    // Un test ajouté au dossier du plan entre seul.
    add_test(root, "commandes/Modifier une commande");
    let view = camp_files::campaign(root, &products, &v2, &complete, "Recette").unwrap();
    assert_eq!(view.tests.len(), 3);
    let plan_view = camp_files::plan(root, &products, &plan).unwrap();
    assert_eq!(plan_view.used_by.len(), 1);
    assert!(plan_view.used_by[0].title.contains("Complète"));
    // Reprise d'une autre campagne, puis choix à la main avec un test disparu.
    let copy = camp_files::create_campaign(
        root,
        &v2,
        &new("Reprise", NewCampaignSource::Campaign { id: smoke.clone() }),
    )
    .unwrap();
    let view = camp_files::campaign(root, &products, &v2, &copy, "Recette").unwrap();
    assert_eq!(tests_of(&view), [CREER, PAYER]);
    add_test(root, "disparu/Test");
    let hand = camp_files::create_campaign(
        root,
        &v2,
        &new(
            "Main",
            NewCampaignSource::Tests {
                paths: vec![PAYER.to_owned(), "disparu/Test".to_owned()],
            },
        ),
    )
    .unwrap();
    fs::remove_dir_all(root.join("disparu")).unwrap();
    let view = camp_files::campaign(root, &products, &v2, &hand, "Recette").unwrap();
    assert_eq!(tests_of(&view), [PAYER]);
    assert_eq!(view.missing, ["disparu/Test"]);
    let list = camp_files::validations(root, &products);
    assert_eq!(list.validations[0].campaigns.len(), 4);
    assert_eq!(list.plans[0].tests, 3);
}

#[test]
fn cp3_executions_evolution_et_matrice() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let v2 = setup(root);
    let products = store::read(root).unwrap();
    let id = camp_files::create_campaign(
        root,
        &v2,
        &NewCampaign {
            name: "Recette complète".to_owned(),
            source: NewCampaignSource::Tests {
                paths: vec![CREER.to_owned(), ANNULER.to_owned(), PAYER.to_owned()],
            },
        },
    )
    .unwrap();
    // Payer n'est pas joué en préprod.
    camp_files::edit_campaign(
        root,
        &v2,
        &id,
        &CampaignEdit {
            excluded: Some(EnvExclusions {
                environment: "Préprod".to_owned(),
                tests: vec![PAYER.to_owned()],
            }),
            ..CampaignEdit::default()
        },
    )
    .unwrap();
    let launch = camp_files::launch_tests(root, &products, &v2, &id, "Préprod").unwrap();
    assert_eq!(launch, [ANNULER, CREER]);
    assert_eq!(
        camp_files::launch_tests(root, &products, &v2, &id, "Recette")
            .unwrap()
            .len(),
        3
    );

    use TestOutcome::{Failed as F, Passed as P};
    assert_eq!(
        record(
            root,
            &v2,
            &id,
            "Recette",
            &[(CREER, F), (ANNULER, P), (PAYER, F)]
        ),
        1
    );
    assert_eq!(
        record(
            root,
            &v2,
            &id,
            "Recette",
            &[(CREER, P), (ANNULER, F), (PAYER, F)]
        ),
        2
    );
    assert_eq!(camp_files::next_number(root, &v2, &id, "Recette"), 3);
    assert_eq!(camp_files::next_number(root, &v2, &id, "Préprod"), 1);

    let view = camp_files::campaign(root, &products, &v2, &id, "Recette").unwrap();
    assert_eq!(view.executions.len(), 2);
    assert_eq!(view.executions[1].passed, 1);
    let evo: Vec<(&str, &Evolution)> = view
        .rows
        .iter()
        .map(|r| (r.path.as_str(), &r.evolution))
        .collect();
    assert!(evo.contains(&(CREER, &Evolution::Fixed { since: 2 })));
    assert!(evo.contains(&(ANNULER, &Evolution::Regressed { since: 2 })));
    assert!(evo.contains(&(PAYER, &Evolution::AlwaysFailed)));

    let validation = camp_files::validation(root, &products, &v2).unwrap();
    let summary = &validation.campaigns[0];
    assert!(summary.launched);
    assert_eq!(summary.excluded[0].environment, "Préprod");
    let recette = summary
        .results
        .iter()
        .find(|r| r.environment == "Recette")
        .unwrap();
    assert_eq!(
        (recette.passed, recette.total, recette.last),
        (1, 3, Some(2))
    );
    let preprod = summary
        .results
        .iter()
        .find(|r| r.environment == "Préprod")
        .unwrap();
    assert_eq!((preprod.total, preprod.last), (2, None));
    // Matrice : Préprod d'abord (ordre des environnements), puis Recette.
    let payer = validation.matrix.iter().find(|r| r.path == PAYER).unwrap();
    assert_eq!(payer.cells, [MatrixCell::Excluded, MatrixCell::Failed]);
    let creer = validation.matrix.iter().find(|r| r.path == CREER).unwrap();
    assert_eq!(creer.cells, [MatrixCell::Planned, MatrixCell::Passed]);

    // Clôturée : plus de lancement.
    camp_files::edit_campaign(
        root,
        &v2,
        &id,
        &CampaignEdit {
            closed: Some(true),
            ..CampaignEdit::default()
        },
    )
    .unwrap();
    assert!(camp_files::launch_tests(root, &products, &v2, &id, "Recette").is_err());
}

#[test]
fn compte_rendu_genere_depuis_les_executions() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let v2 = setup(root);
    let products = store::read(root).unwrap();
    let id = camp_files::create_campaign(
        root,
        &v2,
        &NewCampaign {
            name: "Smoke".to_owned(),
            source: NewCampaignSource::Tags {
                tags: vec!["smoke".to_owned()],
            },
        },
    )
    .unwrap();
    let before = camp_files::report(root, &products, &v2, &id, "Recette", "maintenant").unwrap();
    assert_eq!(before.verdict, Verdict::NotRun);
    use TestOutcome::{Failed as F, Passed as P};
    record(root, &v2, &id, "Recette", &[(CREER, F), (PAYER, F)]);
    // Aucun test réussi : « Non validée », jamais « avec réserves ».
    let failed = camp_files::report(root, &products, &v2, &id, "Recette", "maintenant").unwrap();
    assert_eq!(failed.verdict, Verdict::NotValidated);
    record(root, &v2, &id, "Recette", &[(CREER, P), (PAYER, F)]);
    camp_files::edit_campaign(
        root,
        &v2,
        &id,
        &CampaignEdit {
            conclusion: Some(EnvConclusion {
                environment: "Recette".to_owned(),
                text: "  Paiement accepté avec réserve.  ".to_owned(),
            }),
            ..CampaignEdit::default()
        },
    )
    .unwrap();
    let report =
        camp_files::report(root, &products, &v2, &id, "Recette", "2026-12-09T11:00").unwrap();
    assert_eq!(report.verdict, Verdict::WithReserves);
    assert_eq!((report.tests, report.passed, report.executions), (2, 1, 2));
    assert_eq!(report.remaining.len(), 1);
    assert_eq!(report.remaining[0].since, "E1 (toujours)");
    assert_eq!(report.fixed[0].since, 2);
    assert_eq!(report.conclusion, "Paiement accepté avec réserve.");
    let md = campaigns::report_markdown(&report);
    assert!(md.contains("**Validée avec réserves**"), "{md}");
    assert!(md.contains("| Payer | — | E1 (toujours) |"), "{md}");
    assert!(md.contains("- Créer une commande (E2)"), "{md}");
    assert!(md.contains("Paiement accepté avec réserve."), "{md}");
    // Chaque nombre s'accorde avec ce qu'il compte.
    assert!(md.contains("- 2 tests de la campagne\n"), "{md}");
    assert!(md.contains("- 1 réussi à la dernière exécution\n"), "{md}");
    assert!(
        md.contains("- 1 corrigé pendant la campagne\n- 2 exécutions, du"),
        "{md}"
    );
}

/// Un contrat sans version (un WSDL n'en a pas) s'écrit par son seul nom, jamais « scoring v ».
#[test]
fn un_contrat_sans_version_s_ecrit_par_son_nom() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let v2 = setup(root);
    let mut products = store::read(root).unwrap();
    let pin = |file: &str, version: &str| ContractPin {
        file: file.to_owned(),
        version: version.to_owned(),
    };
    products.products[0].versions[1].contracts = vec![
        pin("contracts/commandes.yaml", "2.4.0"),
        pin("contracts/paiements.json", "v1.3.0"),
        pin("contracts/scoring.wsdl", ""),
    ];
    let view = camp_files::validation(root, &products, &v2).unwrap();
    assert_eq!(
        view.contracts,
        ["commandes v2.4.0", "paiements v1.3.0", "scoring"]
    );
}

#[test]
fn suppressions_annulables_et_fichiers_illisibles() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let v2 = setup(root);
    let products = store::read(root).unwrap();
    let id = camp_files::create_campaign(
        root,
        &v2,
        &NewCampaign {
            name: "Smoke".to_owned(),
            source: NewCampaignSource::Tests {
                paths: vec![CREER.to_owned()],
            },
        },
    )
    .unwrap();
    record(root, &v2, &id, "Recette", &[(CREER, TestOutcome::Passed)]);
    let mut undo = Undo::default();
    camp_files::delete_campaign(root, &v2, &id, &mut undo).unwrap();
    assert!(camp_files::campaign(root, &products, &v2, &id, "Recette").is_err());
    undo.apply().unwrap();
    let view = camp_files::campaign(root, &products, &v2, &id, "Recette").unwrap();
    assert_eq!(view.executions.len(), 1);

    let mut undo = Undo::default();
    camp_files::delete_validation(root, &v2, &mut undo).unwrap();
    assert!(
        camp_files::validations(root, &products)
            .validations
            .is_empty()
    );
    undo.apply().unwrap();
    assert_eq!(
        camp_files::validations(root, &products).validations.len(),
        1
    );

    // Une campagne d'un format plus récent est signalée et jamais réécrite (R1).
    let file = camp_files::validations_dir(root)
        .join(&v2)
        .join("future.yml");
    fs::write(&file, "format: 9\nname: Future\n").unwrap();
    let view = camp_files::validation(root, &products, &v2).unwrap();
    assert_eq!(view.problems.len(), 1);
    let err = camp_files::edit_campaign(
        root,
        &v2,
        "future",
        &CampaignEdit {
            closed: Some(true),
            ..CampaignEdit::default()
        },
    )
    .unwrap_err();
    assert!(!err.message.is_empty());
    assert_eq!(
        fs::read_to_string(&file).unwrap(),
        "format: 9\nname: Future\n"
    );
    // Identifiants refusés.
    assert!(camp_files::edit_campaign(root, &v2, "../x", &CampaignEdit::default()).is_err());
    assert!(camp_files::read_plan(root, "validation/../x").is_err());
}

// --- `docs/plan-recette-courte.md` : pourquoi un test échoue, un test disparu -------------------

fn failed(path: &str, step: &str, cause: &str) -> ExecutedTest {
    ExecutedTest {
        category: Some(super::dashboard::FailureCategory::Environment),
        cause: Some(cause.to_owned()),
        step: Some(step.to_owned()),
        step_number: Some(1),
        duration_ms: Some(120),
        ..ExecutedTest::new(path, TestOutcome::Failed)
    }
}

fn execute(root: &Path, v: &str, id: &str, day: u32, cancelled: bool, tests: Vec<ExecutedTest>) {
    camp_files::record_execution(
        root,
        v,
        id,
        "Recette",
        format!("2026-12-{day:02}T10:00"),
        format!("2026-12-{day:02}T10:05"),
        cancelled,
        tests,
    )
    .unwrap();
}

#[test]
fn r4_la_campagne_dit_pourquoi_un_test_echoue_comme_le_tableau_de_bord() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let v2 = setup(root);
    let products = store::read(root).unwrap();
    tree::set_folder_tags_raw(
        root,
        PAYER,
        &[
            "exig:EX-PAI-001#C1".to_owned(),
            "exig:EX-PAI-001#C2".to_owned(),
        ],
    )
    .unwrap();
    let id = camp_files::create_campaign(
        root,
        &v2,
        &NewCampaign {
            name: "Complète".to_owned(),
            source: NewCampaignSource::All,
        },
    )
    .unwrap();
    let ok = |path: &str| ExecutedTest::new(path, TestOutcome::Passed);
    execute(root, &v2, &id, 1, false, vec![ok(CREER), ok(PAYER)]);
    execute(
        root,
        &v2,
        &id,
        2,
        false,
        vec![ok(CREER), failed(PAYER, "Étape", "status = 503")],
    );

    let view = camp_files::campaign(root, &products, &v2, &id, "Recette").unwrap();
    let row = |view: &camp_files::CampaignView, path: &str| {
        view.rows.iter().find(|r| r.path == path).unwrap().clone()
    };
    let payer = row(&view, PAYER);
    let why = payer.failure.clone().unwrap();
    assert_eq!(why.number, 2);
    assert_eq!(
        (why.step_number, why.step.as_deref()),
        (Some(1), Some("Étape"))
    );
    assert_eq!(why.cause, "status = 503");
    // Sans anomalie, l'endpoint est celui de la requête en échec.
    assert_eq!(why.endpoint.as_deref(), Some("GET /"));
    assert_eq!(why.category, super::dashboard::FailureCategory::Environment);
    assert_eq!(why.request.as_deref(), Some("paiement/Payer/etape.yml"));
    assert_eq!(why.covers, ["EX-PAI-001"]);
    assert_eq!(why.evolution, Evolution::Regressed { since: 2 });
    assert!(why.flaky);
    let points: Vec<_> = why
        .history
        .iter()
        .map(|h| (h.number, h.outcome, h.cause.as_deref(), h.duration_ms))
        .collect();
    assert_eq!(
        points,
        [
            (
                2,
                Some(TestOutcome::Failed),
                Some("status = 503"),
                Some(120)
            ),
            (1, Some(TestOutcome::Passed), None, None),
        ]
    );
    // Le tableau de bord lit la même chose.
    let board = super::dashboard::version_view(root, &products, &v2, Some("Recette")).unwrap();
    assert_eq!(board.failures, [why]);

    // Un test réussi garde ses passages et ses exigences, sans échec.
    let creer = row(&view, CREER);
    assert!(creer.failure.is_none() && creer.covers.is_empty());
    assert_eq!(creer.history.len(), 2);
    // Jamais joué : rien à expliquer.
    let annuler = row(&view, ANNULER);
    assert!(annuler.failure.is_none());
    assert_eq!(annuler.history[0].outcome, None);

    // Une exécution arrêtée avant lui ne fait pas oublier son échec ; une réussite, si.
    execute(
        root,
        &v2,
        &id,
        3,
        true,
        vec![ok(CREER), ExecutedTest::new(PAYER, TestOutcome::NotRun)],
    );
    let view = camp_files::campaign(root, &products, &v2, &id, "Recette").unwrap();
    assert_eq!(row(&view, PAYER).failure.unwrap().number, 2);
    execute(root, &v2, &id, 4, false, vec![ok(CREER), ok(PAYER)]);
    let view = camp_files::campaign(root, &products, &v2, &id, "Recette").unwrap();
    assert!(row(&view, PAYER).failure.is_none());
}

#[test]
fn r4_une_etape_qui_n_est_pas_une_requete_n_en_designe_aucune() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let v2 = setup(root);
    let products = store::read(root).unwrap();
    let id = camp_files::create_campaign(
        root,
        &v2,
        &NewCampaign {
            name: "Complète".to_owned(),
            source: NewCampaignSource::All,
        },
    )
    .unwrap();
    // « Payer » est aussi le nom du dossier du test : ce n'est pas une requête.
    execute(
        root,
        &v2,
        &id,
        1,
        false,
        vec![
            failed(PAYER, "Payer", "Bloqué"),
            failed(CREER, "Calculer", "Faux"),
        ],
    );
    let view = camp_files::campaign(root, &products, &v2, &id, "Recette").unwrap();
    for row in view.rows.iter().filter(|r| r.failure.is_some()) {
        assert_eq!(row.failure.as_ref().unwrap().request, None, "{}", row.path);
    }
}

#[test]
fn re6_retirer_un_test_disparu_ne_retire_que_lui() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let v2 = setup(root);
    let products = store::read(root).unwrap();
    let file = |id: &str| camp_files::campaign_file(root, &v2, id).unwrap();
    let id = camp_files::create_campaign(
        root,
        &v2,
        &NewCampaign {
            name: "Smoke".to_owned(),
            source: NewCampaignSource::Tags {
                tags: vec!["smoke".to_owned()],
            },
        },
    )
    .unwrap();
    // Un test choisi en plus des étiquettes, puis supprimé, et exclu d'un environnement.
    let gone = "commandes/Supprimé";
    camp_files::edit_campaign(
        root,
        &v2,
        &id,
        &CampaignEdit {
            tests: Some(vec![ANNULER.to_owned(), gone.to_owned()]),
            excluded: Some(EnvExclusions {
                environment: "Recette".to_owned(),
                tests: vec![gone.to_owned()],
            }),
            ..CampaignEdit::default()
        },
    )
    .unwrap();
    let view = camp_files::campaign(root, &products, &v2, &id, "Recette").unwrap();
    assert_eq!(view.missing, [gone]);
    camp_files::edit_campaign(
        root,
        &v2,
        &id,
        &CampaignEdit {
            drop: Some(gone.to_owned()),
            ..CampaignEdit::default()
        },
    )
    .unwrap();
    let view = camp_files::campaign(root, &products, &v2, &id, "Recette").unwrap();
    assert!(view.missing.is_empty());
    assert_eq!(tests_of(&view), [ANNULER, CREER, PAYER]);
    assert_eq!(
        view.source,
        CampaignSource::Tags {
            tags: vec!["smoke".to_owned()]
        }
    );
    let text = fs::read_to_string(file(&id)).unwrap();
    assert!(!text.contains("Supprimé"), "{text}");
}

/// `docs/plan-recette-courte.md`, Q4 : une campagne se renomme dans sa barre ; deux campagnes d'une
/// validation ne portent pas le même nom.
#[test]
fn q4_une_campagne_ne_prend_pas_le_nom_d_une_autre() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let v2 = setup(root);
    let products = store::read(root).unwrap();
    let create = |name: &str| {
        camp_files::create_campaign(
            root,
            &v2,
            &NewCampaign {
                name: name.to_owned(),
                source: NewCampaignSource::All,
            },
        )
        .unwrap()
    };
    let complete = create("Complète");
    create("Smoke");
    let rename = |name: &str| {
        camp_files::edit_campaign(
            root,
            &v2,
            &complete,
            &CampaignEdit {
                name: Some(name.to_owned()),
                ..CampaignEdit::default()
            },
        )
    };
    let refused = rename(" smoke ").unwrap_err();
    assert_eq!(refused.kind, CommandErrorKind::NameTaken);
    // Le sien, écrit autrement, reste libre.
    rename("COMPLÈTE").unwrap();
    rename("Non-régression").unwrap();
    let view = camp_files::campaign(root, &products, &v2, &complete, "Recette").unwrap();
    assert_eq!(view.name, "Non-régression");
}
