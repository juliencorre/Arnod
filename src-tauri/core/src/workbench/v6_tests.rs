//! V6 lot B2 : étape d'une nature du catalogue dans un test (Batch, SQL), secrets au coffre.

use std::collections::BTreeMap;
use std::time::Duration;

use super::*;
use crate::flow::edit::{self, Placement, VAULT};
use crate::flow::store as flows;
use crate::flow::{Action, END, Flow, OnFailure, Step, StepKind};
use crate::opencollection::ROOT_FILE;
use crate::secrets::MemorySecretStore;
use crate::steps::index;

struct Fixture {
    _dir: tempfile::TempDir,
    ctx: ProjectCtx,
    bench: Arc<Workbench>,
    store: Arc<MemorySecretStore>,
}

fn fixture() -> Fixture {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("projet");
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join(ROOT_FILE),
        "opencollection: 1.0.0\ninfo:\n  name: Traitements\n",
    )
    .unwrap();
    environment::init(&root).unwrap();
    tree::create_folder(&root, "", "nuit").unwrap();
    let store = Arc::new(MemorySecretStore::default());
    Fixture {
        ctx: ProjectCtx {
            id: Uuid::new_v4(),
            root,
            data_dir: dir.path().join("data"),
        },
        bench: Arc::new(Workbench::new(store.clone())),
        store,
        _dir: dir,
    }
}

fn pin(f: &Fixture, id: &str) {
    let index = index::embedded();
    let version = index
        .natures
        .iter()
        .find(|e| e.definition.id == id)
        .map(|e| e.definition.version.clone())
        .unwrap();
    index::pin(&f.ctx.root, &index, id, Some(&version)).unwrap();
}

fn nature(id: &str, name: &str, nature: &str, subject: &str, values: &[(&str, &str)]) -> Step {
    Step {
        id: id.into(),
        name: name.into(),
        action: Action::Nature {
            nature: nature.into(),
            subject: subject.into(),
            values: values
                .iter()
                .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
                .collect(),
        },
        next: None,
        on_failure: None,
        rewrite: None,
    }
}

async fn run(f: &Fixture, folder: &str) -> RunView {
    run_only(f, folder, None).await
}

/// Run de `folder`, limité à `only` s'il est donné.
async fn run_only(f: &Fixture, folder: &str, only: Option<Vec<String>>) -> RunView {
    let started = f
        .bench
        .start_run(&f.ctx, folder, "Local", only, false)
        .unwrap();
    for _ in 0..500 {
        let view = f.bench.run_status(started.id).unwrap();
        if view.finished {
            return view;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    panic!("run non terminé");
}

fn line<'a>(view: &'a RunView, name: &str) -> &'a RunItem {
    view.items
        .iter()
        .find(|i| i.name == name)
        .unwrap_or_else(|| panic!("ligne « {name} » absente : {:?}", view.items))
}

/// Un test de « nuit » : `steps` enchaînées dans l'ordre.
fn save(f: &Fixture, steps: Vec<Step>) {
    save_in(f, "nuit", steps);
}

fn save_in(f: &Fixture, folder: &str, mut steps: Vec<Step>) {
    let ids: Vec<String> = steps.iter().map(|s| s.id.clone()).collect();
    for (i, step) in steps.iter_mut().enumerate() {
        step.next = Some(ids.get(i + 1).cloned().unwrap_or_else(|| END.to_owned()));
    }
    let flow = Flow {
        on_failure: OnFailure::Stop,
        steps,
    };
    flows::save_flow(&f.ctx.root, folder, Some(&flow)).unwrap();
}

#[test]
fn b2_une_nature_hors_du_projet_ne_s_ajoute_pas() {
    let f = fixture();
    let refused = edit::add_nature(&f.ctx.root, "nuit", "batch", &Placement::End).unwrap_err();
    assert!(
        refused.message.contains("pas dans le projet"),
        "{}",
        refused.message
    );
    pin(&f, "batch");
    let added = edit::add_nature(&f.ctx.root, "nuit", "batch", &Placement::End).unwrap();
    let view = tree::test_view(&f.ctx.root, "nuit").unwrap();
    let step = view.flow.steps.iter().find(|s| s.id == added.step).unwrap();
    assert_eq!(step.name, "Batch");
    assert_eq!(step.action.step_kind(), StepKind::Nature);
    assert!(added.request.is_none());
}

#[tokio::test]
async fn b2_une_etape_batch_joue_sa_commande_avec_les_variables_du_test() {
    let f = fixture();
    pin(&f, "batch");
    save(
        &f,
        vec![
            Step {
                id: "v".into(),
                name: "Lot".into(),
                action: Action::Variable {
                    variable: "lot".into(),
                    value: "L42".into(),
                },
                next: None,
                on_failure: None,
                rewrite: None,
            },
            nature("b", "Lancer le lot", "batch", "echo traite {{lot}}", &[]),
            nature("k", "Contrôle", "batch", "exit 3", &[]),
        ],
    );
    let view = run(&f, "nuit").await;
    let batch = line(&view, "Lancer le lot");
    assert_eq!(batch.status, ItemStatus::Passed, "{:?}", batch.error);
    assert_eq!(batch.flow.kind, StepKind::Nature);
    let detail = batch.flow.detail.as_deref().unwrap_or_default();
    assert!(detail.starts_with("Code de sortie 0"), "{detail}");
    assert!(detail.contains("traite L42"), "{detail}");
    let check = line(&view, "Contrôle");
    assert_eq!(check.status, ItemStatus::Failed);
    assert!(
        check
            .error
            .as_deref()
            .unwrap_or_default()
            .contains("Code de sortie 3"),
        "{:?}",
        check.error
    );
    assert_eq!(view.tests[0].status, ItemStatus::Failed);
}

/// R4 (`docs/plan-accueil-du-projet.md`) : un test sans requête et l'utilisation d'un template se
/// jouent depuis une sélection comme les autres, et leur verdict est retenu.
#[tokio::test]
async fn r4_une_selection_joue_un_test_sans_requete_et_un_template() {
    let f = fixture();
    let root = &f.ctx.root;
    pin(&f, "batch");
    save(&f, vec![nature("b", "Lancer", "batch", "echo ok", &[])]);
    crate::template::create(root, "nuit", "Traiter", "", &[], true).unwrap();
    tree::create_folder(root, "", "jour").unwrap();
    save_in(
        &f,
        "jour",
        vec![nature("b", "Lancer", "batch", "exit 3", &[])],
    );

    let chosen = ["jour".to_owned(), "nuit".to_owned()];
    let only = tree::batch::playable(root, &chosen).unwrap();
    let view = run_only(&f, "", Some(only)).await;
    let played: Vec<&str> = view.items.iter().map(|i| i.path.as_str()).collect();
    assert_eq!(played, ["jour#b", "nuit"]);
    let statuses = f.bench.statuses(&f.ctx);
    assert!(!statuses["jour"].passed);
    assert!(statuses["nuit"].passed);
}

#[tokio::test]
async fn b2_une_nature_retiree_du_projet_fait_echouer_l_etape() {
    let f = fixture();
    save(&f, vec![nature("b", "Lancer", "batch", "echo ok", &[])]);
    let view = run(&f, "nuit").await;
    let item = line(&view, "Lancer");
    assert_eq!(item.status, ItemStatus::Failed);
    assert!(
        item.error
            .as_deref()
            .unwrap_or_default()
            .contains("pas dans le projet"),
        "{:?}",
        item.error
    );
}

#[test]
fn r6_un_champ_secret_va_au_coffre_et_jamais_dans_le_schema() {
    let f = fixture();
    let mut steps = vec![
        nature("q", "Lire", "sql", "select 1", &[("password", "s3cr3t-pg")]),
        nature(
            "r",
            "Lire bis",
            "sql",
            "select 1",
            &[("password", "{{pgPassword}}")],
        ),
    ];
    edit::stash_secrets(&mut steps, f.ctx.id, "nuit", f.store.as_ref()).unwrap();
    let Action::Nature { values, .. } = &steps[0].action else {
        unreachable!()
    };
    assert_eq!(values.get("password").map(String::as_str), Some(VAULT));
    let key = edit::step_secret_key(f.ctx.id, "nuit", "q", "password");
    assert_eq!(f.store.get(&key).unwrap().as_deref(), Some("s3cr3t-pg"));
    // Une référence à une variable reste écrite telle quelle.
    let Action::Nature { values, .. } = &steps[1].action else {
        unreachable!()
    };
    assert_eq!(
        values.get("password").map(String::as_str),
        Some("{{pgPassword}}")
    );
    // Écrit puis relu : le schéma ne garde que « coffre: ».
    save(&f, steps.clone());
    let text = std::fs::read_to_string(f.ctx.root.join(ROOT_FILE)).unwrap();
    assert!(!text.contains("s3cr3t-pg"));
    // Vidé : la valeur quitte le coffre.
    if let Action::Nature { values, .. } = &mut steps[0].action {
        values.insert("password".into(), String::new());
    }
    edit::stash_secrets(&mut steps, f.ctx.id, "nuit", f.store.as_ref()).unwrap();
    assert_eq!(f.store.get(&key).unwrap(), None);
}

#[tokio::test]
async fn r6_un_secret_absent_du_coffre_arrete_l_etape_avant_tout_envoi() {
    let f = fixture();
    pin(&f, "sql");
    let values: BTreeMap<&str, &str> = [
        ("connection", "127.0.0.1:1/boutique"),
        ("user", "lecteur"),
        ("password", VAULT),
    ]
    .into();
    let values: Vec<(&str, &str)> = values.into_iter().collect();
    save(&f, vec![nature("q", "Lire", "sql", "select 1", &values)]);
    let view = run(&f, "nuit").await;
    let item = line(&view, "Lire");
    assert_eq!(item.status, ItemStatus::Failed);
    let error = item.error.as_deref().unwrap_or_default();
    assert!(error.contains("n'est pas dans le coffre"), "{error}");
    // Rangé au coffre : l'étape part (et échoue ici sur la connexion, pas sur le secret).
    let key = edit::step_secret_key(f.ctx.id, "nuit", "q", "password");
    f.store.set(&key, "s3cr3t-pg").unwrap();
    let view = run(&f, "nuit").await;
    let error = line(&view, "Lire").error.clone().unwrap_or_default();
    assert!(!error.contains("coffre"), "{error}");
}

#[test]
fn b2_le_champ_principal_s_enregistre_dans_un_test_sans_requete() {
    let f = fixture();
    pin(&f, "batch");
    let added = edit::add_nature(&f.ctx.root, "nuit", "batch", &Placement::End).unwrap();
    let mut flow = tree::test_view(&f.ctx.root, "nuit").unwrap().flow;
    if let Action::Nature { subject, .. } = &mut flow.steps[0].action {
        *subject = "echo nuit".into();
    }
    edit::save(&f.ctx.root, "nuit", &flow).unwrap();
    let view = tree::test_view(&f.ctx.root, "nuit").unwrap();
    let step = view.flow.steps.iter().find(|s| s.id == added.step).unwrap();
    assert!(matches!(&step.action, Action::Nature { subject, .. } if subject == "echo nuit"));
}

/// Coffre indisponible (poste sans keyring) : toute lecture ou écriture échoue.
struct NoVault;

impl crate::secrets::SecretStore for NoVault {
    fn get(&self, _key: &str) -> Result<Option<String>, CommandError> {
        Err(CommandError::new(
            CommandErrorKind::SecretStore,
            "indisponible",
        ))
    }
    fn set(&self, _key: &str, _value: &str) -> Result<(), CommandError> {
        Err(CommandError::new(
            CommandErrorKind::SecretStore,
            "indisponible",
        ))
    }
    fn delete(&self, _key: &str) -> Result<(), CommandError> {
        Err(CommandError::new(
            CommandErrorKind::SecretStore,
            "indisponible",
        ))
    }
}

#[test]
fn r6_sans_secret_saisi_le_schema_s_enregistre_meme_sans_coffre() {
    let mut steps = vec![nature("b", "Lancer", "batch", "echo ok", &[])];
    edit::stash_secrets(&mut steps, Uuid::new_v4(), "nuit", &NoVault).unwrap();
    let mut typed = vec![nature("q", "Lire", "sql", "select 1", &[("password", "x")])];
    assert!(edit::stash_secrets(&mut typed, Uuid::new_v4(), "nuit", &NoVault).is_err());
}
