//! Moteur de charge (`docs/plan-v9.md`, CH1, CH2 ; R5, R7) : chaque utilisateur virtuel joue
//! les étapes du test en boucle, avec ses propres variables, par l'établi ; une mesure par étape
//! jouée. Les chiffres sont recalculés chaque seconde et diffusés ; la charge s'arrête à la fin
//! de sa durée ou sur « Arrêter » (R7), puis son résultat est gardé sur le poste.

use std::collections::{BTreeMap, HashMap};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use uuid::Uuid;

use super::{Plan, Report, Sample, Settings, State, last, save, start_of, summarize, validate};
use crate::error::{CommandError, CommandErrorKind};
use crate::http::Cancel;
use crate::request::model::Request;
use crate::request::{file, inherit};
use crate::tree::{self, TreeNode};
use crate::workbench::{Measured, ProjectCtx, Workbench, now_ms};

/// Reçoit l'état de la charge chaque seconde, puis à la fin.
pub type Sink = Arc<dyn Fn(&Report) + Send + Sync>;

fn refused(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

/// Charges en cours sur le poste.
#[derive(Default)]
pub struct Loads {
    running: Mutex<HashMap<Uuid, Handle>>,
}

struct Handle {
    project: Uuid,
    test: String,
    cancel: Arc<Cancel>,
    stopped: Arc<AtomicBool>,
    latest: Arc<Mutex<Report>>,
}

impl Loads {
    /// Charge en cours du test `test`, dans son dernier état.
    pub fn running_for(&self, project: Uuid, test: &str) -> Option<Report> {
        let running = self.running.lock().ok()?;
        running
            .values()
            .find(|h| h.project == project && h.test == test)
            .and_then(|h| h.latest.lock().ok().map(|r| r.clone()))
    }

    /// « Arrêter » : rend `false` si la charge est déjà finie.
    pub fn stop(&self, id: Uuid) -> bool {
        let Ok(running) = self.running.lock() else {
            return false;
        };
        let Some(handle) = running.get(&id) else {
            return false;
        };
        handle.stopped.store(true, Ordering::SeqCst);
        handle.cancel.cancel();
        true
    }

    /// Arrête toutes les charges (sortie d'Arnod).
    pub fn stop_all(&self) {
        if let Ok(running) = self.running.lock() {
            for handle in running.values() {
                handle.stopped.store(true, Ordering::SeqCst);
                handle.cancel.cancel();
            }
        }
    }

    fn forget(&self, id: Uuid) {
        if let Ok(mut running) = self.running.lock() {
            running.remove(&id);
        }
    }
}

fn find_folder<'a>(nodes: &'a [TreeNode], wanted: &str) -> Option<&'a TreeNode> {
    for node in nodes {
        if let TreeNode::Folder { path, children, .. } = node {
            if path == wanted {
                return Some(node);
            }
            if let Some(found) = find_folder(children, wanted) {
                return Some(found);
            }
        }
    }
    None
}

/// Étapes du test `test`, dans l'ordre : chemin et requête (héritage compris). Seules les
/// étapes requêtes se jouent en charge.
pub fn steps(ctx: &ProjectCtx, test: &str) -> Result<Vec<(String, Request)>, CommandError> {
    let nodes = tree::read(&ctx.root)?;
    let Some(TreeNode::Folder {
        test: is_test,
        flow_steps,
        ..
    }) = find_folder(&nodes, test)
    else {
        return Err(CommandError::new(
            CommandErrorKind::NotFound,
            "Ce test n'existe plus dans le projet.",
        ));
    };
    if !is_test || flow_steps.is_empty() {
        return Err(refused("Une charge se règle sur un test et ses étapes."));
    }
    let mut out = Vec::new();
    for step in flow_steps {
        let Some(name) = &step.file else {
            return Err(refused(format!(
                "La charge joue les étapes requêtes : « {} » ne se joue pas en charge.",
                step.name
            )));
        };
        let path = format!("{test}/{name}");
        let mut request = tree::resolve(&ctx.root, &path).and_then(|p| file::read(&p))?;
        request.inherited = inherit::resolve(&ctx.root, &path);
        out.push((path, request));
    }
    Ok(out)
}

fn title_of(test: &str) -> String {
    test.rsplit('/').next().unwrap_or(test).to_owned()
}

/// Réglage d'une charge sur le test `test` (5.4-a) : étapes, réglages de la dernière charge,
/// charge en cours.
pub fn plan(
    loads: &Loads,
    bench: &Workbench,
    ctx: &ProjectCtx,
    test: &str,
    env: &str,
) -> Result<Plan, CommandError> {
    let (_, environment) = bench.variables(ctx, env)?;
    let last = last(&ctx.data_dir, ctx.id, test);
    let (names, refused) = match steps(ctx, test) {
        Ok(list) => (list.into_iter().map(|(_, r)| r.name).collect(), None),
        Err(error) => (Vec::new(), Some(error.message)),
    };
    Ok(Plan {
        test: test.to_owned(),
        title: title_of(test),
        environment: environment.name,
        protected: environment.protected,
        steps: names,
        settings: last.as_ref().map(|r| r.settings).unwrap_or_default(),
        refused,
        last,
        running: loads.running_for(ctx.id, test),
    })
}

/// Lance une charge (CH1) ; refusée sans `confirmed` sur un environnement protégé (R5). Rend
/// l'état de départ ; la suite arrive par `sink`.
#[allow(clippy::too_many_arguments)]
pub async fn start(
    loads: Arc<Loads>,
    bench: Arc<Workbench>,
    ctx: ProjectCtx,
    test: String,
    env: String,
    settings: Settings,
    confirmed: bool,
    sink: Sink,
) -> Result<Report, CommandError> {
    validate(&settings).map_err(refused)?;
    let (base, environment) = bench.variables(&ctx, &env)?;
    if environment.protected && !confirmed {
        return Err(CommandError::new(
            CommandErrorKind::ProtectedEnvironment,
            format!(
                "L'environnement « {} » est protégé : confirmez pour y lancer une charge.",
                environment.name
            ),
        ));
    }
    if loads.running_for(ctx.id, &test).is_some() {
        return Err(refused("Une charge de ce test est déjà en cours."));
    }
    let steps = steps(&ctx, &test)?;
    let names: Vec<String> = steps.iter().map(|(_, r)| r.name.clone()).collect();
    let mut report = Report {
        id: Uuid::new_v4(),
        project: ctx.id,
        test: test.clone(),
        title: title_of(&test),
        environment: environment.name.clone(),
        settings,
        state: State::Running,
        started_at: now_ms(),
        elapsed_ms: 0,
        requests: 0,
        throughput: 0.0,
        median_ms: 0,
        p95_ms: 0,
        p99_ms: 0,
        errors_pct: 0.0,
        thresholds: Vec::new(),
        passed: true,
        breach: None,
        series: Vec::new(),
        steps: Vec::new(),
    };
    summarize(&mut report, &[], &names, 0);
    let cancel = Arc::new(Cancel::new());
    let stopped = Arc::new(AtomicBool::new(false));
    let latest = Arc::new(Mutex::new(report.clone()));
    if let Ok(mut running) = loads.running.lock() {
        running.insert(
            report.id,
            Handle {
                project: ctx.id,
                test,
                cancel: cancel.clone(),
                stopped: stopped.clone(),
                latest: latest.clone(),
            },
        );
    }
    let first = report.clone();
    let requests: Arc<Vec<Request>> = Arc::new(steps.into_iter().map(|(_, r)| r).collect());
    tokio::spawn(drive(Drive {
        loads,
        bench,
        ctx,
        base: Arc::new(base),
        requests,
        names,
        report,
        cancel,
        stopped,
        latest,
        sink,
    }));
    Ok(first)
}

struct Drive {
    loads: Arc<Loads>,
    bench: Arc<Workbench>,
    ctx: ProjectCtx,
    base: Arc<crate::request::resolve::Variables>,
    requests: Arc<Vec<Request>>,
    names: Vec<String>,
    report: Report,
    cancel: Arc<Cancel>,
    stopped: Arc<AtomicBool>,
    latest: Arc<Mutex<Report>>,
    sink: Sink,
}

async fn drive(d: Drive) {
    let profile = d.report.settings.profile;
    let duration = Duration::from_secs(u64::from(profile.duration_secs));
    let started = Instant::now();
    let samples: Arc<Mutex<Vec<Sample>>> = Arc::new(Mutex::new(Vec::new()));
    // Fin de la durée (R7) : les envois en cours sont annulés, ils ne comptent pas.
    let timer = {
        let cancel = d.cancel.clone();
        tokio::spawn(async move {
            tokio::select! {
                () = tokio::time::sleep(duration) => cancel.cancel(),
                () = cancel.cancelled() => {}
            }
        })
    };
    let mut users = Vec::new();
    for index in 0..profile.users {
        let delay = Duration::from_millis(start_of(&profile, index));
        let user = User {
            bench: d.bench.clone(),
            ctx: d.ctx.clone(),
            base: d.base.clone(),
            requests: d.requests.clone(),
            cancel: d.cancel.clone(),
            samples: samples.clone(),
            started,
            pause: Duration::from_millis(u64::from(profile.pause_ms)),
        };
        users.push(tokio::spawn(async move {
            tokio::select! {
                () = tokio::time::sleep(delay) => user.play().await,
                () = user.cancel.cancelled() => {}
            }
        }));
    }
    let mut report = d.report;
    let mut tick = tokio::time::interval(Duration::from_secs(1));
    tick.tick().await;
    loop {
        tokio::select! {
            _ = tick.tick() => {
                let elapsed = elapsed_ms(started, duration);
                let taken = samples.lock().map(|s| s.clone()).unwrap_or_default();
                summarize(&mut report, &taken, &d.names, elapsed);
                if let Ok(mut latest) = d.latest.lock() {
                    *latest = report.clone();
                }
                (d.sink)(&report);
            }
            () = d.cancel.cancelled() => break,
        }
    }
    for user in users {
        let _ = user.await;
    }
    let _ = timer.await;
    let elapsed = elapsed_ms(started, duration);
    let taken = samples.lock().map(|s| s.clone()).unwrap_or_default();
    summarize(&mut report, &taken, &d.names, elapsed);
    report.state = if d.stopped.load(Ordering::SeqCst) {
        State::Stopped
    } else {
        State::Finished
    };
    let _ = save(&d.ctx.data_dir, &report);
    d.loads.forget(report.id);
    (d.sink)(&report);
}

fn elapsed_ms(started: Instant, duration: Duration) -> u64 {
    let elapsed = started.elapsed().min(duration);
    u64::try_from(elapsed.as_millis()).unwrap_or(u64::MAX)
}

/// Un utilisateur virtuel : le test en boucle, ses variables à lui.
struct User {
    bench: Arc<Workbench>,
    ctx: ProjectCtx,
    base: Arc<crate::request::resolve::Variables>,
    requests: Arc<Vec<Request>>,
    cancel: Arc<Cancel>,
    samples: Arc<Mutex<Vec<Sample>>>,
    started: Instant,
    pause: Duration,
}

impl User {
    async fn play(&self) {
        while !self.cancel.is_cancelled() {
            let mut own = BTreeMap::new();
            for (step, request) in self.requests.iter().enumerate() {
                let begun = Instant::now();
                let measured = self
                    .bench
                    .play_measured(
                        &self.ctx,
                        &self.cancel,
                        &self.base,
                        &mut own,
                        request.clone(),
                    )
                    .await;
                if measured == Measured::Cancelled {
                    return;
                }
                let sample = Sample {
                    at_ms: u64::try_from(self.started.elapsed().as_millis()).unwrap_or(u64::MAX),
                    step,
                    duration_ms: u32::try_from(begun.elapsed().as_millis()).unwrap_or(u32::MAX),
                    ok: measured == Measured::Passed,
                };
                if let Ok(mut samples) = self.samples.lock() {
                    samples.push(sample);
                }
                // Comme un test : une étape en échec arrête le tour.
                if measured == Measured::Failed {
                    break;
                }
            }
            tokio::select! {
                () = tokio::time::sleep(self.pause) => {}
                () = self.cancel.cancelled() => return,
            }
        }
    }
}
