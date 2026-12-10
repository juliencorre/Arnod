//! V6 lot C : étape IHM dans un test, jouée dans le navigateur du poste (4.3-h, 4.3-i).

use std::sync::atomic::Ordering;
use std::time::Duration;

use super::*;
use crate::flow::edit::{self, Placement};
use crate::flow::store as flows;
use crate::flow::{Action, END, Flow, OnFailure, Step, StepKind};
use crate::opencollection::ROOT_FILE;
use crate::secrets::MemorySecretStore;
use crate::steps::index;
use crate::ui::{self, ActionKind, By};

struct Fixture {
    _dir: tempfile::TempDir,
    ctx: ProjectCtx,
    bench: Arc<Workbench>,
}

fn fixture() -> Fixture {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("projet");
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join(ROOT_FILE),
        "opencollection: 1.0.0\ninfo:\n  name: Boutique\n",
    )
    .unwrap();
    environment::init(&root).unwrap();
    tree::create_folder(&root, "", "paiement").unwrap();
    Fixture {
        ctx: ProjectCtx {
            id: Uuid::new_v4(),
            root,
            data_dir: dir.path().join("data"),
        },
        bench: Arc::new(Workbench::new(Arc::new(MemorySecretStore::default()))),
        _dir: dir,
    }
}

fn step(id: &str, name: &str, action: Action) -> Step {
    Step {
        id: id.into(),
        name: name.into(),
        action,
        next: None,
        on_failure: None,
        rewrite: None,
    }
}

fn action(kind: ActionKind, by: By, target: &str, value: &str) -> ui::Action {
    ui::Action {
        kind,
        by,
        target: target.into(),
        value: value.into(),
        ..ui::Action::default()
    }
}

fn save(f: &Fixture, mut steps: Vec<Step>) {
    let ids: Vec<String> = steps.iter().map(|s| s.id.clone()).collect();
    for (i, step) in steps.iter_mut().enumerate() {
        step.next = Some(ids.get(i + 1).cloned().unwrap_or_else(|| END.to_owned()));
    }
    let flow = Flow {
        on_failure: OnFailure::Stop,
        steps,
    };
    flows::save_flow(&f.ctx.root, "paiement", Some(&flow)).unwrap();
}

async fn run(f: &Fixture) -> RunView {
    let started = f
        .bench
        .start_run(&f.ctx, "paiement", "Local", None, false)
        .unwrap();
    // Au-delà du délai d'ouverture des tests (`OPEN_CI_MS`), avec la marge du lancement du
    // navigateur, des captures et des autres actions.
    let deadline = std::time::Instant::now()
        + Duration::from_millis(ui::tests::OPEN_CI_MS)
        + Duration::from_secs(60);
    while std::time::Instant::now() < deadline {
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

#[test]
fn c1_la_nature_ihm_du_projet_donne_une_etape_ihm() {
    let f = fixture();
    assert!(edit::add_nature(&f.ctx.root, "paiement", "ui", &Placement::End).is_err());
    let index = index::embedded();
    let version = index
        .natures
        .iter()
        .find(|e| e.definition.id == "ui")
        .map(|e| e.definition.version.clone())
        .unwrap();
    index::pin(&f.ctx.root, &index, "ui", Some(&version)).unwrap();
    let added = edit::add_nature(&f.ctx.root, "paiement", "ui", &Placement::End).unwrap();
    let view = tree::test_view(&f.ctx.root, "paiement").unwrap();
    let step = view.flow.steps.iter().find(|s| s.id == added.step).unwrap();
    assert_eq!(step.action.step_kind(), StepKind::Ui);
    let Action::Ui { headless, actions } = &step.action else {
        panic!("étape IHM attendue");
    };
    assert!(*headless);
    assert_eq!(actions.len(), 1);
    assert_eq!(actions[0].kind, ActionKind::Open);
    // Une action sans adresse : l'étape est « à configurer ».
    assert_eq!(
        crate::flow::reconcile::incomplete(step),
        Some("complétez chaque action")
    );
    // Un dossier dont le schéma n'a qu'une étape IHM est un test.
    let tree = tree::read(&f.ctx.root).unwrap();
    assert!(
        tree.iter().any(
            |n| matches!(n, tree::TreeNode::Folder { name, test, .. } if name == "paiement" && *test)
        ),
        "{:?}",
        tree
    );
}

#[tokio::test(flavor = "multi_thread")]
#[allow(
    clippy::await_holding_lock,
    reason = "le verrou réserve le navigateur au test entier ; aucune autre tâche de ce runtime ne le prend"
)]
async fn c1_ih2_l_etape_ihm_passe_ce_qu_elle_lit_aux_etapes_suivantes() {
    let Some(_seul) = ui::tests::browser_here() else {
        return;
    };
    let (address, stop) = ui::tests::serve();
    let f = fixture();
    let mut read = action(ActionKind::Read, By::Css, "#ref", "");
    read.variable = "reference".into();
    save(
        &f,
        vec![
            step(
                "v",
                "Carte",
                Action::Variable {
                    variable: "carte".into(),
                    value: "4242424242424242".into(),
                },
            ),
            step(
                "u",
                "Payer sur la page",
                Action::Ui {
                    headless: true,
                    actions: vec![
                        ui::tests::open(&address),
                        action(ActionKind::Fill, By::Label, "Numéro de carte", "{{carte}}"),
                        action(ActionKind::Click, By::Text, "Payer", ""),
                        action(ActionKind::Check, By::Css, "", "Paiement accepté"),
                        read,
                    ],
                },
            ),
            step(
                "r",
                "Référence",
                Action::Variable {
                    variable: "recu".into(),
                    value: "{{reference}}".into(),
                },
            ),
        ],
    );
    let view = run(&f).await;
    stop.store(true, Ordering::Relaxed);
    let item = line(&view, "Payer sur la page");
    assert_eq!(item.status, ItemStatus::Passed, "{:?}", item.error);
    assert_eq!(item.flow.kind, StepKind::Ui);
    assert_eq!(item.flow.detail.as_deref(), Some("5/5 actions"));
    let run_ui = item.flow.ui.as_ref().expect("exécution IHM gardée");
    assert_eq!(run_ui.title, "Paiement");
    assert_eq!(run_ui.actions[4].value.as_deref(), Some("PAY-4242"));
    assert!(item.extracted.iter().any(|e| e.name == "reference"));
    // Les captures sont sur le poste, sous le dossier du projet, jamais dans le projet (R8).
    let root = ui::captures_root(&f.ctx.data_dir, f.ctx.id);
    let capture = run_ui.actions[0].capture.as_deref().expect("capture");
    assert!(root.join(capture).is_file());
    assert!(
        ui::capture_data_url(&root, capture)
            .unwrap()
            .starts_with("data:image/png;base64,")
    );
    assert!(ui::capture_data_url(&root, "../secret.png").is_err());
    let next = line(&view, "Référence");
    assert_eq!(next.status, ItemStatus::Passed, "{:?}", next.error);
    assert_eq!(
        next.extracted
            .iter()
            .find(|e| e.name == "recu")
            .and_then(|e| e.value.clone())
            .as_deref(),
        Some("PAY-4242")
    );
}

#[tokio::test(flavor = "multi_thread")]
#[allow(
    clippy::await_holding_lock,
    reason = "le verrou réserve le navigateur au test entier ; aucune autre tâche de ce runtime ne le prend"
)]
async fn c1_r8_une_action_en_echec_arrete_le_test_avec_sa_capture() {
    let Some(_seul) = ui::tests::browser_here() else {
        return;
    };
    let (address, stop) = ui::tests::serve();
    let f = fixture();
    let mut missing = action(ActionKind::Click, By::Text, "Rembourser", "");
    missing.timeout_ms = Some(500);
    save(
        &f,
        vec![
            step(
                "u",
                "Rembourser",
                Action::Ui {
                    headless: true,
                    actions: vec![ui::tests::open(&address), missing],
                },
            ),
            step(
                "v",
                "Après",
                Action::Variable {
                    variable: "x".into(),
                    value: "1".into(),
                },
            ),
        ],
    );
    let view = run(&f).await;
    stop.store(true, Ordering::Relaxed);
    let item = line(&view, "Rembourser");
    assert_eq!(item.status, ItemStatus::Failed);
    let error = item.error.as_deref().unwrap_or_default();
    assert!(error.contains("Action 2 (Cliquer)"), "{error}");
    assert_eq!(item.flow.detail.as_deref(), Some("1/2 actions"));
    let ui_run = item.flow.ui.as_ref().unwrap();
    assert!(!ui_run.actions[1].ok);
    assert!(ui_run.actions[1].capture.is_some());
    assert_eq!(line(&view, "Après").status, ItemStatus::Skipped);
}
