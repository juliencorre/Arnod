//! V7 lot D1 : étape manuelle dans un test (4.6-a à 4.6-c, 5.3-b) ; le test attend la réponse,
//! les autres continuent.

use std::time::Duration;

use super::*;
use crate::flow::store as flows;
use crate::flow::{
    Action, END, Flow, ManualAnswer, ManualStep, ManualVerdict, OnFailure, Step, StepKind,
};
use crate::opencollection::ROOT_FILE;
use crate::secrets::MemorySecretStore;
use crate::steps::index;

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
    tree::create_folder(&root, "", "achat").unwrap();
    tree::create_folder(&root, "", "nuit").unwrap();
    let batch = index::embedded()
        .natures
        .iter()
        .find(|e| e.definition.id == "batch")
        .map(|e| e.definition.version.clone())
        .unwrap();
    index::pin(&root, &index::embedded(), "batch", Some(&batch)).unwrap();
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

fn manual(id: &str, name: &str, action: &str, expected: &str) -> Step {
    step(
        id,
        name,
        Action::Manual {
            action: action.into(),
            expected: expected.into(),
        },
    )
}

fn save(f: &Fixture, folder: &str, mut steps: Vec<Step>) {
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

/// « achat » : une variable, l'étape manuelle, puis une étape ; « nuit » : un Batch seul.
fn parcours(f: &Fixture) {
    save(
        f,
        "achat",
        vec![
            step(
                "v",
                "Commande",
                Action::Variable {
                    variable: "commande".into(),
                    value: "ord_8F2kQ".into(),
                },
            ),
            manual(
                "m",
                "Vérifier le SMS",
                "Ouvrir le SMS reçu",
                "Le SMS cite la commande {{commande}}",
            ),
            step(
                "z",
                "Après",
                Action::Variable {
                    variable: "fin".into(),
                    value: "oui".into(),
                },
            ),
        ],
    );
    save(
        f,
        "nuit",
        vec![step(
            "b",
            "Lot",
            Action::Nature {
                nature: "batch".into(),
                subject: "echo ok".into(),
                values: BTreeMap::new(),
            },
        )],
    );
}

fn line<'a>(view: &'a RunView, name: &str) -> (usize, &'a RunItem) {
    view.items
        .iter()
        .enumerate()
        .find(|(_, i)| i.name == name)
        .unwrap_or_else(|| panic!("ligne « {name} » absente : {:?}", view.items))
}

async fn until(f: &Fixture, run: Uuid, done: impl Fn(&RunView) -> bool) -> RunView {
    for _ in 0..500 {
        let view = f.bench.run_status(run).unwrap();
        if done(&view) {
            return view;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    panic!("état attendu non atteint : {:?}", f.bench.run_status(run));
}

fn waiting(view: &RunView) -> bool {
    view.items
        .iter()
        .any(|i| i.flow.manual.as_ref().is_some_and(|m| m.waiting))
}

#[tokio::test]
async fn d1_le_test_attend_la_reponse_les_autres_continuent() {
    let f = fixture();
    parcours(&f);
    let run = f.bench.start_run(&f.ctx, "", "Local", None, false).unwrap();
    // La consigne est résolue et le Batch d'un autre test finit pendant l'attente.
    let view = until(&f, run.id, |v| {
        waiting(v)
            && v.items
                .iter()
                .any(|i| i.name == "Lot" && i.status == ItemStatus::Passed)
    })
    .await;
    assert!(!view.finished);
    let (index, item) = line(&view, "Vérifier le SMS");
    assert_eq!(item.status, ItemStatus::Running);
    assert_eq!(item.flow.kind, StepKind::Manual);
    let ask = item.flow.manual.clone().unwrap();
    assert_eq!(ask.expected, "Le SMS cite la commande ord_8F2kQ");
    assert_eq!(ask.test, "achat");
    assert_eq!(
        item.flow.detail.as_deref(),
        Some("en attente d'intervention")
    );

    f.bench
        .answer_manual(
            run.id,
            index,
            ManualAnswer {
                verdict: ManualVerdict::Failed,
                comment: " SMS absent ".into(),
            },
        )
        .unwrap();
    let view = until(&f, run.id, |v| v.finished).await;
    let (_, item) = line(&view, "Vérifier le SMS");
    assert_eq!(item.status, ItemStatus::Failed);
    assert_eq!(item.error.as_deref(), Some("Échec : SMS absent"));
    let manual = item.flow.manual.as_ref().unwrap();
    assert!(!manual.waiting);
    assert_eq!(manual.verdict, Some(ManualVerdict::Failed));
    assert_eq!(line(&view, "Après").1.status, ItemStatus::Skipped);
    // Une réponse de trop est refusée.
    assert!(
        f.bench
            .answer_manual(
                run.id,
                index,
                ManualAnswer {
                    verdict: ManualVerdict::Passed,
                    comment: String::new(),
                },
            )
            .is_err()
    );
}

#[tokio::test]
async fn d1_reussi_poursuit_le_test_bloque_est_une_erreur() {
    for (verdict, status, after) in [
        (
            ManualVerdict::Passed,
            ItemStatus::Passed,
            ItemStatus::Passed,
        ),
        (
            ManualVerdict::Blocked,
            ItemStatus::Error,
            ItemStatus::Skipped,
        ),
    ] {
        let f = fixture();
        parcours(&f);
        let run = f
            .bench
            .start_run(&f.ctx, "achat", "Local", None, false)
            .unwrap();
        let view = until(&f, run.id, waiting).await;
        let (index, _) = line(&view, "Vérifier le SMS");
        f.bench
            .answer_manual(
                run.id,
                index,
                ManualAnswer {
                    verdict,
                    comment: String::new(),
                },
            )
            .unwrap();
        let view = until(&f, run.id, |v| v.finished).await;
        assert_eq!(line(&view, "Vérifier le SMS").1.status, status);
        assert_eq!(line(&view, "Après").1.status, after);
    }
}

#[tokio::test]
async fn d1_annuler_le_run_libere_l_etape_en_attente() {
    let f = fixture();
    parcours(&f);
    let run = f
        .bench
        .start_run(&f.ctx, "achat", "Local", None, false)
        .unwrap();
    until(&f, run.id, waiting).await;
    f.bench.cancel_run(run.id).unwrap();
    let view = until(&f, run.id, |v| v.finished).await;
    assert!(view.cancelled);
}

struct Terminal;

impl ManualAsker for Terminal {
    fn ask(&self, ask: ManualStep) -> crate::flow::engine::BoxFuture<'static, ManualAnswer> {
        Box::pin(async move {
            ManualAnswer {
                verdict: ManualVerdict::Passed,
                comment: format!("vu : {}", ask.expected),
            }
        })
    }
}

/// 5.3-b : la ligne de commande répond par son propre `ManualAsker` (le terminal).
#[tokio::test]
async fn d1_un_asker_repond_a_la_place_de_l_application() {
    let f = fixture();
    parcours(&f);
    f.bench.set_manual_asker(Arc::new(Terminal));
    let run = f
        .bench
        .start_run(&f.ctx, "achat", "Local", None, false)
        .unwrap();
    let view = until(&f, run.id, |v| v.finished).await;
    let (_, item) = line(&view, "Vérifier le SMS");
    assert_eq!(item.status, ItemStatus::Passed);
    assert_eq!(
        item.flow.manual.as_ref().unwrap().comment,
        "vu : Le SMS cite la commande ord_8F2kQ"
    );
}

#[test]
fn d1_une_etape_manuelle_sans_consigne_est_a_configurer() {
    let f = fixture();
    save(&f, "achat", vec![manual("m", "Vérifier", "", "")]);
    let view = tree::test_view(&f.ctx.root, "achat").unwrap();
    assert!(
        view.flow
            .steps
            .iter()
            .any(|s| s.action.step_kind() == StepKind::Manual)
    );
    let nodes = tree::read(&f.ctx.root).unwrap();
    assert!(
        nodes.iter().any(
            |n| matches!(n, tree::TreeNode::Folder { path, test: true, .. } if path == "achat")
        ),
        "un dossier qui ne porte qu'une étape manuelle est un test"
    );
    assert_eq!(
        crate::flow::reconcile::incomplete(&view.flow.steps[0]),
        Some("décrivez ce que la personne fait")
    );
}
