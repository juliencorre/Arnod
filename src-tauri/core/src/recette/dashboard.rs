//! Tableau de bord de la recette (`docs/plan-v8.md`, lot B : TB1 à TB5, R5, R6 ; 6.7-a, b, d,
//! 6.5-b bis). Trois niveaux, à la manière d'Allure : les produits, un produit par version, une
//! version sur un environnement (statut, tendance, catégories d'échec, exigences, instables,
//! critères, contexte, anomalies) et ses échecs. Tout se lit dans `recette/` : les exécutions des
//! campagnes, seules à garder un historique, portent la catégorie de chaque échec (Q5).

use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};

use super::anomalies::{AnomalyStatus, Severity};
use super::campaigns::{ExecutedTest, Execution, TestOutcome};
use super::decision::{self, ExitView};
use super::products::{Products, Version, VersionState};
use super::requirements::RequirementKind;
use super::{ano_files, camp_files, req_files, req_links, req_view};
use crate::error::CommandError;
use crate::flow::StepKind;
use crate::statuses::Statuses;
use crate::workbench::{ItemStatus, RunItem};

/// Catégorie d'un échec (R5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum FailureCategory {
    /// Une assertion fausse : l'application ne répond pas comme attendu.
    Product,
    /// Une erreur du test : variable absente, script en erreur, étape à configurer.
    Test,
    /// Le réseau : délai dépassé, connexion refusée, TLS, DNS.
    Environment,
}

impl FailureCategory {
    pub const ALL: [Self; 3] = [Self::Product, Self::Test, Self::Environment];

    pub const fn label(self) -> &'static str {
        match self {
            Self::Product => "Défaut produit",
            Self::Test => "Défaut de test",
            Self::Environment => "Environnement",
        }
    }
}

/// Coupe un texte d'échec à sa première ligne, 160 caractères au plus.
fn short(text: &str) -> String {
    let line = text.lines().next().unwrap_or("").trim();
    if line.chars().count() <= 160 {
        line.to_owned()
    } else {
        let mut out: String = line.chars().take(159).collect();
        out.push('…');
        out
    }
}

/// R5 : catégorie, cause et étape du premier échec des lignes d'un test, dans l'ordre joué.
pub fn classify(items: &[&RunItem]) -> Option<(FailureCategory, String, String)> {
    let item = items
        .iter()
        .find(|i| matches!(i.status, ItemStatus::Failed | ItemStatus::Error))?;
    if item.status == ItemStatus::Failed {
        let cause = item
            .assertions
            .iter()
            .find(|a| !a.passed && !a.ignored)
            .map_or_else(
                || {
                    item.error
                        .clone()
                        .unwrap_or_else(|| "Étape en échec.".to_owned())
                },
                |a| {
                    let detail = a
                        .message
                        .clone()
                        .or_else(|| a.actual.clone().map(|v| format!("reçu {v}")))
                        .unwrap_or_else(|| "faux".to_owned());
                    if a.target.is_empty() {
                        detail
                    } else {
                        format!("{} — {detail}", a.target)
                    }
                },
            );
        return Some((FailureCategory::Product, short(&cause), item.name.clone()));
    }
    let category = if item.flow.network {
        FailureCategory::Environment
    } else {
        FailureCategory::Test
    };
    let cause = item.error.clone().unwrap_or_else(|| match item.flow.kind {
        StepKind::Script => "Script en erreur.".to_owned(),
        _ => "Erreur dans le test.".to_owned(),
    });
    Some((category, short(&cause), item.name.clone()))
}

/// Test d'une exécution de campagne, d'après les lignes du run qui lui appartiennent.
pub fn executed_test(path: &str, outcome: TestOutcome, items: &[&RunItem]) -> ExecutedTest {
    let mut test = ExecutedTest::new(path, outcome);
    let durations: Vec<u64> = items.iter().filter_map(|i| i.duration_ms).collect();
    if !durations.is_empty() {
        test.duration_ms = Some(durations.iter().sum());
    }
    if outcome == TestOutcome::Failed
        && let Some((category, cause, step)) = classify(items)
    {
        test.category = Some(category);
        test.cause = Some(cause);
        test.step = Some(step);
    }
    test
}

// --- Vues ----------------------------------------------------------------------------------

/// État d'une version vu du tableau de bord.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "DashboardVersionState"))]
#[serde(rename_all = "camelCase")]
pub enum VersionStatus {
    Planned,
    InProgress,
    Validated,
    Delivered,
}

fn status_of(v: &Version) -> VersionStatus {
    if !v.validated.is_empty() {
        return VersionStatus::Validated;
    }
    match v.state {
        VersionState::Planned => VersionStatus::Planned,
        VersionState::InProgress => VersionStatus::InProgress,
        VersionState::Delivered => VersionStatus::Delivered,
    }
}

/// Une version sur la carte de son produit (6.7-a).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct VersionCard {
    pub id: String,
    pub number: String,
    pub state: VersionStatus,
    /// Réussite de la dernière exécution, tous environnements ; `None` : rien d'exécuté.
    pub pass_rate: Option<u32>,
}

/// Carte d'un produit (6.7-a) : sa version en cours (sinon la plus récente) en chiffres.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ProductCard {
    pub id: String,
    pub name: String,
    pub requirements: u32,
    pub current: Option<String>,
    pub current_number: Option<String>,
    pub pass_rate: Option<u32>,
    pub coverage: Option<u32>,
    pub critical_uncovered: u32,
    /// La plus récente d'abord.
    pub versions: Vec<VersionCard>,
}

/// Une ligne de l'activité récente (6.7-a).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Activity {
    pub product_id: String,
    pub product: String,
    pub version: String,
    pub version_number: String,
    pub text: String,
    /// `AAAA-MM-JJTHH:MM` (UTC).
    pub at: String,
    pub failed: bool,
}

/// Tableau de bord des produits (TB1, 6.7-a).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DashboardView {
    pub products: Vec<ProductCard>,
    pub activity: Vec<Activity>,
    pub problems: Vec<String>,
}

/// Résultat d'une version sur un environnement de la chaîne (6.7-b).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum EnvOutcome {
    Passed,
    Failed,
    NotRun,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EnvState {
    pub environment: String,
    pub outcome: EnvOutcome,
}

/// Une version d'un produit (6.7-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct VersionRow {
    pub id: String,
    pub number: String,
    pub label: String,
    pub state: VersionStatus,
    pub due: String,
    pub validated: String,
    pub environments: Vec<EnvState>,
    pub pass_rate: Option<u32>,
    pub coverage: Option<u32>,
    pub requirements: u32,
    pub critical_uncovered: u32,
    /// Anomalies signalées sur la version, tous environnements.
    pub defects: u32,
}

/// Un produit par version (TB2, 6.7-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ProductDashboard {
    pub id: String,
    pub name: String,
    pub requirements: u32,
    /// La plus récente d'abord.
    pub versions: Vec<VersionRow>,
    pub environments: Vec<String>,
}

/// Exécution retenue pour une version sur un environnement (6.5-b bis, « Statut »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "DashboardExecution"))]
#[serde(rename_all = "camelCase")]
pub struct ExecutionSummary {
    pub campaign: String,
    pub campaign_id: String,
    pub number: u32,
    pub started: String,
    pub finished: String,
    pub passed: u32,
    /// En échec : défaut produit (ou sans catégorie).
    pub failed: u32,
    /// Cassés : défaut de test ou environnement (comme Allure).
    pub broken: u32,
    /// Non joués.
    pub skipped: u32,
    pub total: u32,
    pub by: String,
}

/// Un point de la tendance : une exécution de la campagne sur l'environnement.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TrendPoint {
    pub number: u32,
    pub started: String,
    pub passed: u32,
    pub failed: u32,
    pub broken: u32,
    pub total: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CategoryCount {
    pub category: FailureCategory,
    pub count: u32,
}

/// Un test instable ou récurrent sur les exécutions de la campagne (R6).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Flaky {
    pub path: String,
    pub name: String,
    /// Résultat à chaque exécution, dans l'ordre ; `None` : absent de l'exécution.
    pub outcomes: Vec<Option<TestOutcome>>,
    pub recurrent: bool,
    /// « réussi, réussi, échoué — régression à E3 ».
    pub text: String,
}

/// Couverture des exigences d'un type (6.5-b bis, « Exigences »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct KindShare {
    #[serde(rename = "type")]
    pub kind: RequirementKind,
    pub total: u32,
    pub covered: u32,
    pub failed: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RequirementsShare {
    pub in_force: u32,
    pub covered: u32,
    pub critical_uncovered: u32,
    pub by_type: Vec<KindShare>,
}

/// Contrat attendu par la version (« Contexte »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ContextContract {
    pub name: String,
    pub version: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DashboardContext {
    pub contracts: Vec<ContextContract>,
    /// « Arnod 0.9 · Windows ».
    pub tool: String,
    pub by: String,
}

/// Anomalie ouverte de la version sur l'environnement.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DashboardAnomaly {
    pub id: String,
    pub severity: Severity,
    pub status: AnomalyStatus,
    pub title: String,
}

/// Un passage d'un test dans la campagne (6.7-d, « Historique »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct HistoryPoint {
    pub number: u32,
    pub started: String,
    pub outcome: Option<TestOutcome>,
    pub duration_ms: Option<u64>,
}

/// Un test en échec de l'exécution retenue (TB4, 6.7-d).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct FailureRow {
    pub path: String,
    pub name: String,
    pub category: FailureCategory,
    pub recategorized: bool,
    pub cause: String,
    pub step: Option<String>,
    /// Anomalie ouverte qui signale ce test sur l'environnement.
    pub anomaly: Option<String>,
    /// Exigences que le test couvre (`EX-CMD-004`).
    pub covers: Vec<String>,
    /// Endpoint et contrat, d'après l'anomalie (« POST /orders »).
    pub endpoint: Option<String>,
    pub history: Vec<HistoryPoint>,
    /// Première exécution d'une suite d'échecs qui dure encore (« depuis E1 »).
    pub since: Option<u32>,
    pub flaky: bool,
}

/// Une version sur un environnement (TB3, 6.5-b bis) et ses échecs (TB4, 6.7-d).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct VersionDashboard {
    pub product: String,
    pub product_name: String,
    pub version: String,
    pub version_number: String,
    pub state: VersionStatus,
    pub environment: Option<String>,
    pub environments: Vec<String>,
    pub execution: Option<ExecutionSummary>,
    pub trend: Vec<TrendPoint>,
    pub categories: Vec<CategoryCount>,
    pub requirements: Option<RequirementsShare>,
    pub flaky: Vec<Flaky>,
    /// Critères de sortie sur cet environnement ; `None` sans validation.
    pub exit: Option<ExitView>,
    pub context: DashboardContext,
    pub anomalies: Vec<DashboardAnomaly>,
    pub failures: Vec<FailureRow>,
    pub problems: Vec<String>,
}

// --- Calculs purs --------------------------------------------------------------------------

fn count(n: usize) -> u32 {
    u32::try_from(n).unwrap_or(u32::MAX)
}

/// Pourcentage arrondi ; `None` sur un total nul.
pub fn percent(part: u32, total: u32) -> Option<u32> {
    (total > 0).then(|| {
        let p = (f64::from(part) * 100.0 / f64::from(total)).round();
        // Un pourcentage tient dans u32.
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        let p = p as u32;
        p
    })
}

/// Joués (hors « non joués ») et réussis d'une exécution.
fn played(e: &Execution) -> (u32, u32) {
    let played = count(
        e.tests
            .iter()
            .filter(|t| t.outcome != TestOutcome::NotRun)
            .count(),
    );
    (count(e.passed()), played)
}

fn is_broken(t: &ExecutedTest) -> bool {
    t.outcome == TestOutcome::Failed
        && matches!(
            t.category,
            Some(FailureCategory::Test | FailureCategory::Environment)
        )
}

/// Statut d'une exécution : réussis, en échec, cassés, non joués.
pub fn split(e: &Execution) -> (u32, u32, u32, u32) {
    let mut out = (0, 0, 0, 0);
    for t in &e.tests {
        match t.outcome {
            TestOutcome::Passed => out.0 += 1,
            TestOutcome::NotRun => out.3 += 1,
            TestOutcome::Failed if is_broken(t) => out.2 += 1,
            TestOutcome::Failed => out.1 += 1,
        }
    }
    out
}

/// Échecs de l'exécution par catégorie (un échec sans catégorie compte en défaut produit).
pub fn categories(e: Option<&Execution>) -> Vec<CategoryCount> {
    FailureCategory::ALL
        .iter()
        .map(|&category| CategoryCount {
            category,
            count: e.map_or(0, |e| {
                count(
                    e.tests
                        .iter()
                        .filter(|t| {
                            t.outcome == TestOutcome::Failed
                                && t.category.unwrap_or(FailureCategory::Product) == category
                        })
                        .count(),
                )
            }),
        })
        .collect()
}

fn word(outcome: Option<TestOutcome>) -> &'static str {
    match outcome {
        Some(TestOutcome::Passed) => "réussi",
        Some(TestOutcome::Failed) => "échoué",
        Some(TestOutcome::NotRun) => "non joué",
        None => "absent",
    }
}

/// R6 : tests instables (le résultat change) ou récurrents (en échec à chaque exécution) sur
/// les exécutions données, dans l'ordre ; `names` donne le nom de chaque chemin.
pub fn flaky(execs: &[&Execution], names: &BTreeMap<String, String>) -> Vec<Flaky> {
    let mut paths: Vec<String> = Vec::new();
    for e in execs {
        for t in &e.tests {
            if !paths.contains(&t.path) {
                paths.push(t.path.clone());
            }
        }
    }
    let mut out = Vec::new();
    for path in paths {
        let outcomes: Vec<Option<TestOutcome>> = execs.iter().map(|e| e.outcome(&path)).collect();
        let joués: Vec<(u32, TestOutcome)> = execs
            .iter()
            .zip(&outcomes)
            .filter_map(|(e, o)| {
                o.filter(|o| *o != TestOutcome::NotRun)
                    .map(|o| (e.number, o))
            })
            .collect();
        let has = |x: TestOutcome| joués.iter().any(|(_, o)| *o == x);
        let recurrent = joués.len() >= 2 && !has(TestOutcome::Passed);
        let unstable = has(TestOutcome::Passed) && has(TestOutcome::Failed);
        if !recurrent && !unstable {
            continue;
        }
        let name = names
            .get(&path)
            .cloned()
            .unwrap_or_else(|| path.rsplit('/').next().unwrap_or(&path).to_owned());
        let text = if recurrent {
            let first = joués.first().map_or(0, |(n, _)| *n);
            format!("toujours en échec depuis E{first}")
        } else {
            let list = outcomes
                .iter()
                .map(|o| word(*o))
                .collect::<Vec<_>>()
                .join(", ");
            let mut tail = String::new();
            if let [.., (_, before), (n, last)] = joués.as_slice() {
                if *before == TestOutcome::Passed && *last == TestOutcome::Failed {
                    tail = format!(" — régression à E{n}");
                } else if *before == TestOutcome::Failed && *last == TestOutcome::Passed {
                    tail = format!(" — corrigé à E{n}");
                }
            }
            format!("{list}{tail}")
        };
        out.push(Flaky {
            path,
            name,
            outcomes,
            recurrent,
            text,
        });
    }
    out
}

/// Première exécution de la suite d'échecs qui finit à la dernière.
fn failing_since(history: &[HistoryPoint]) -> Option<u32> {
    let mut since = None;
    for h in history {
        match h.outcome {
            Some(TestOutcome::Failed) => {
                if since.is_none() {
                    since = Some(h.number);
                }
            }
            Some(TestOutcome::Passed) => since = None,
            _ => {}
        }
    }
    since
}

// --- Lecture --------------------------------------------------------------------------------

/// Exécutions d'une version : `(identifiant de campagne, nom, exécution)`, terminées et non
/// annulées.
fn finished_executions(
    root: &Path,
    version: &str,
    problems: &mut Vec<String>,
) -> Vec<(String, String, Execution)> {
    let Ok(loaded) = camp_files::load(root, version) else {
        return Vec::new();
    };
    problems.extend(loaded.problems.iter().cloned());
    let mut out = Vec::new();
    for (id, campaign) in &loaded.campaigns {
        for e in camp_files::executions(root, version, id, problems) {
            if !e.finished.is_empty() && !e.cancelled {
                out.push((id.clone(), campaign.name.clone(), e));
            }
        }
    }
    out.sort_by(|a, b| a.2.started.cmp(&b.2.started));
    out
}

fn last_pass_rate(execs: &[(String, String, Execution)]) -> Option<u32> {
    let (_, _, e) = execs.last()?;
    let (passed, played) = played(e);
    percent(passed, played)
}

/// Couverture des exigences d'une version (pour les tableaux de bord).
fn coverage(root: &Path, products: &Products, version: &str) -> Option<req_links::Coverage> {
    let (product, _) = products.version(version)?;
    let scan = req_files::scan(root);
    let links = req_view::test_links(root).ok()?;
    req_links::coverage(
        &scan,
        &links,
        products,
        &product.id,
        version,
        &Statuses::default(),
    )
    .ok()
}

fn coverage_rate(c: &req_links::Coverage) -> Option<u32> {
    percent(c.covered, c.in_force)
}

/// La version qui représente le produit : la première en cours, sinon la plus récente.
fn current(versions: &[Version]) -> Option<&Version> {
    versions
        .iter()
        .rev()
        .find(|v| v.state == VersionState::InProgress && v.validated.is_empty())
        .or_else(|| versions.last())
}

/// TB1 : tableau de bord des produits (6.7-a).
pub fn products_view(root: &Path, products: &Products) -> DashboardView {
    let mut problems = Vec::new();
    let mut cards = Vec::new();
    let mut activity = Vec::new();
    for p in &products.products {
        let mut versions = Vec::new();
        for v in p.versions.iter().rev() {
            let execs = finished_executions(root, &v.id, &mut problems);
            for (_, name, e) in &execs {
                let (passed, played) = played(e);
                let failed = played - passed;
                activity.push(Activity {
                    product_id: p.id.clone(),
                    product: p.name.clone(),
                    version: v.id.clone(),
                    version_number: v.number.clone(),
                    text: if failed > 0 {
                        format!(
                            "{name} · {} · E{} · {failed} échec{}",
                            e.environment,
                            e.number,
                            if failed > 1 { "s" } else { "" }
                        )
                    } else {
                        format!(
                            "{name} · {} · E{} · {passed}/{played}",
                            e.environment, e.number
                        )
                    },
                    at: e.finished.clone(),
                    failed: failed > 0,
                });
            }
            if !v.validated.is_empty() {
                activity.push(Activity {
                    product_id: p.id.clone(),
                    product: p.name.clone(),
                    version: v.id.clone(),
                    version_number: v.number.clone(),
                    text: "Version validée".to_owned(),
                    at: format!("{}T00:00", v.validated),
                    failed: false,
                });
            }
            versions.push(VersionCard {
                id: v.id.clone(),
                number: v.number.clone(),
                state: status_of(v),
                pass_rate: last_pass_rate(&execs),
            });
        }
        let cur = current(&p.versions);
        let cov = cur.and_then(|v| coverage(root, products, &v.id));
        cards.push(ProductCard {
            id: p.id.clone(),
            name: p.name.clone(),
            requirements: cov.as_ref().map_or(0, |c| c.in_force),
            current: cur.map(|v| v.id.clone()),
            current_number: cur.map(|v| v.number.clone()),
            pass_rate: cur.and_then(|v| {
                versions
                    .iter()
                    .find(|c| c.id == v.id)
                    .and_then(|c| c.pass_rate)
            }),
            coverage: cov.as_ref().and_then(coverage_rate),
            critical_uncovered: cov.as_ref().map_or(0, |c| c.critical_uncovered),
            versions,
        });
    }
    activity.sort_by(|a, b| b.at.cmp(&a.at));
    activity.truncate(8);
    DashboardView {
        products: cards,
        activity,
        problems,
    }
}

/// Résultat d'une version sur un environnement : sa dernière exécution.
fn env_outcome(execs: &[(String, String, Execution)], environment: &str) -> EnvOutcome {
    execs
        .iter()
        .rev()
        .find(|(_, _, e)| e.environment == environment)
        .map_or(EnvOutcome::NotRun, |(_, _, e)| {
            let (passed, played) = played(e);
            if played > 0 && passed == played {
                EnvOutcome::Passed
            } else {
                EnvOutcome::Failed
            }
        })
}

/// TB2 : un produit par version (6.7-b).
pub fn product_view(
    root: &Path,
    products: &Products,
    product: &str,
) -> Result<ProductDashboard, CommandError> {
    let p = products
        .products
        .iter()
        .find(|p| p.id == product)
        .ok_or_else(|| {
            CommandError::new(
                crate::error::CommandErrorKind::NotFound,
                "Ce produit n'existe plus.",
            )
        })?;
    let environments = camp_files::environments(root);
    let anomalies = |version: &str| count(ano_files::in_version(root, version).len());
    let mut problems = Vec::new();
    let mut rows = Vec::new();
    for v in p.versions.iter().rev() {
        let execs = finished_executions(root, &v.id, &mut problems);
        let cov = coverage(root, products, &v.id);
        rows.push(VersionRow {
            id: v.id.clone(),
            number: v.number.clone(),
            label: v.label.clone(),
            state: status_of(v),
            due: v.due.clone(),
            validated: v.validated.clone(),
            environments: environments
                .iter()
                .map(|e| EnvState {
                    environment: e.clone(),
                    outcome: env_outcome(&execs, e),
                })
                .collect(),
            pass_rate: last_pass_rate(&execs),
            coverage: cov.as_ref().and_then(coverage_rate),
            requirements: cov.as_ref().map_or(0, |c| c.in_force),
            critical_uncovered: cov.as_ref().map_or(0, |c| c.critical_uncovered),
            defects: anomalies(&v.id),
        });
    }
    let requirements = current(&p.versions)
        .and_then(|v| rows.iter().find(|r| r.id == v.id))
        .map_or(0, |r| r.requirements);
    Ok(ProductDashboard {
        id: p.id.clone(),
        name: p.name.clone(),
        requirements,
        versions: rows,
        environments,
    })
}

/// TB3, TB4 : une version sur un environnement (`None` : celui de décision) et ses échecs.
pub fn version_view(
    root: &Path,
    products: &Products,
    version: &str,
    environment: Option<&str>,
) -> Result<VersionDashboard, CommandError> {
    let (product, v) = products.version(version).ok_or_else(|| {
        CommandError::new(
            crate::error::CommandErrorKind::NotFound,
            "Cette version métier n'existe plus.",
        )
    })?;
    let mut problems = Vec::new();
    let environments = camp_files::environments(root);
    let exit = decision::exit_on(root, products, version, environment).ok();
    let environment = environment
        .filter(|e| environments.iter().any(|k| k == e))
        .map(str::to_owned)
        .or_else(|| exit.as_ref().and_then(|x| x.environment.clone()))
        .or_else(|| environments.first().cloned());
    let execs = finished_executions(root, version, &mut problems);
    let on_env: Vec<&(String, String, Execution)> = execs
        .iter()
        .filter(|(_, _, e)| Some(&e.environment) == environment.as_ref())
        .collect();
    let last = on_env.last().copied();
    // Tendance et instables : les exécutions de la campagne de la dernière, sur l'environnement.
    let series: Vec<&Execution> = last.map_or_else(Vec::new, |(id, _, _)| {
        let mut s: Vec<&Execution> = on_env
            .iter()
            .filter(|(c, _, _)| c == id)
            .map(|(_, _, e)| e)
            .collect();
        s.sort_by_key(|e| e.number);
        s
    });
    let names: BTreeMap<String, String> = camp_files::known_tests(root, products)
        .unwrap_or_default()
        .into_iter()
        .map(|t| (t.path, t.name))
        .collect();
    let name_of = |path: &str| {
        names
            .get(path)
            .cloned()
            .unwrap_or_else(|| path.rsplit('/').next().unwrap_or(path).to_owned())
    };
    let execution = last.map(|(id, name, e)| {
        let (passed, failed, broken, skipped) = split(e);
        ExecutionSummary {
            campaign: name.clone(),
            campaign_id: id.clone(),
            number: e.number,
            started: e.started.clone(),
            finished: e.finished.clone(),
            passed,
            failed,
            broken,
            skipped,
            total: count(e.tests.len()),
            by: e.by.clone(),
        }
    });
    let trend = series
        .iter()
        .map(|e| {
            let (passed, failed, broken, skipped) = split(e);
            TrendPoint {
                number: e.number,
                started: e.started.clone(),
                passed,
                failed,
                broken,
                total: passed + failed + broken + skipped,
            }
        })
        .collect();
    let flaky_tests = flaky(&series, &names);
    let cov = coverage(root, products, version);
    let requirements = cov.as_ref().map(|c| RequirementsShare {
        in_force: c.in_force,
        covered: c.covered,
        critical_uncovered: c.critical_uncovered,
        by_type: c
            .by_type
            .iter()
            .map(|k| KindShare {
                kind: k.kind,
                total: k.total,
                covered: k.covered,
                failed: k.failed,
            })
            .collect(),
    });
    let open = environment
        .as_deref()
        .map(|e| ano_files::open_in(root, version, e))
        .unwrap_or_default();
    let anomaly_of = |path: &str| {
        open.iter().find(|a| {
            a.origin.test.as_deref() == Some(path)
                || a.origin.request.starts_with(&format!("{path}/"))
        })
    };
    let links = req_view::test_links(root).unwrap_or_default();
    let covers_of = |path: &str| -> Vec<String> {
        let mut out: Vec<String> = links
            .iter()
            .filter(|(t, _)| t.path == path)
            .flat_map(|(_, l)| l.iter().map(|l| l.requirement.clone()))
            .collect();
        out.dedup();
        out
    };
    let failures = last.map_or_else(Vec::new, |(_, _, e)| {
        e.tests
            .iter()
            .filter(|t| t.outcome == TestOutcome::Failed)
            .map(|t| {
                let history: Vec<HistoryPoint> = series
                    .iter()
                    .rev()
                    .map(|x| {
                        let found = x.tests.iter().find(|y| y.path == t.path);
                        HistoryPoint {
                            number: x.number,
                            started: x.started.clone(),
                            outcome: found.map(|y| y.outcome),
                            duration_ms: found.and_then(|y| y.duration_ms),
                        }
                    })
                    .collect();
                let mut ordered = history.clone();
                ordered.reverse();
                let anomaly = anomaly_of(&t.path);
                FailureRow {
                    path: t.path.clone(),
                    name: name_of(&t.path),
                    category: t.category.unwrap_or(FailureCategory::Product),
                    recategorized: t.recategorized == Some(true),
                    cause: t.cause.clone().unwrap_or_default(),
                    step: t.step.clone(),
                    anomaly: anomaly.map(|a| a.id.clone()),
                    covers: covers_of(&t.path),
                    endpoint: anomaly.and_then(|a| a.origin.endpoint.clone()),
                    since: failing_since(&ordered),
                    flaky: flaky_tests.iter().any(|f| f.path == t.path && !f.recurrent),
                    history,
                }
            })
            .collect()
    });
    let context = DashboardContext {
        contracts: v
            .contracts
            .iter()
            .map(|c| ContextContract {
                name: Path::new(&c.file)
                    .file_stem()
                    .map_or_else(|| c.file.clone(), |s| s.to_string_lossy().into_owned()),
                version: c.version.clone(),
            })
            .collect(),
        tool: format!("Arnod {} · {}", env!("CARGO_PKG_VERSION"), os_name()),
        by: execution.as_ref().map(|e| e.by.clone()).unwrap_or_default(),
    };
    Ok(VersionDashboard {
        product: product.id.clone(),
        product_name: product.name.clone(),
        version: version.to_owned(),
        version_number: v.number.clone(),
        state: status_of(v),
        environment,
        environments,
        categories: categories(last.map(|(_, _, e)| e)),
        execution,
        trend,
        requirements,
        flaky: flaky_tests,
        exit,
        context,
        anomalies: open
            .iter()
            .map(|a| DashboardAnomaly {
                id: a.id.clone(),
                severity: a.severity,
                status: a.status,
                title: a.title.clone(),
            })
            .collect(),
        failures,
        problems,
    })
}

fn os_name() -> &'static str {
    match std::env::consts::OS {
        "windows" => "Windows",
        "macos" => "macOS",
        "linux" => "Linux",
        other => other,
    }
}

// --- Exports (TB5) ---------------------------------------------------------------------------

/// Niveau du tableau de bord affiché, pour l'export.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "level", rename_all = "camelCase")]
pub enum DashboardTarget {
    Products,
    Product {
        product: String,
    },
    Version {
        version: String,
        #[serde(default)]
        environment: Option<String>,
        /// La liste des échecs (6.7-d) plutôt que la version.
        #[serde(default)]
        failures: bool,
    },
}

fn rate(p: Option<u32>) -> String {
    p.map_or_else(|| "—".to_owned(), |p| format!("{p} %"))
}

const fn status_label(s: VersionStatus) -> &'static str {
    match s {
        VersionStatus::Planned => "prévue",
        VersionStatus::InProgress => "en cours",
        VersionStatus::Validated => "validée",
        VersionStatus::Delivered => "livrée",
    }
}

const fn outcome_label(o: Option<TestOutcome>) -> &'static str {
    match o {
        Some(TestOutcome::Passed) => "réussi",
        Some(TestOutcome::Failed) => "en échec",
        Some(TestOutcome::NotRun) => "non joué",
        None => "—",
    }
}

const fn severity_label(s: Severity) -> &'static str {
    match s {
        Severity::Blocking => "Bloquante",
        Severity::Major => "Majeure",
        Severity::Minor => "Mineure",
    }
}

/// Nom de fichier proposé à l'export, sans extension.
pub fn export_name(target: &DashboardTarget, products: &Products) -> String {
    let slug = |s: &str| crate::tree::slug(s);
    match target {
        DashboardTarget::Products => "tableau-de-bord".to_owned(),
        DashboardTarget::Product { product } => format!("tableau-de-bord-{}", slug(product)),
        DashboardTarget::Version {
            version, failures, ..
        } => {
            let name = products.version(version).map_or_else(
                || version.clone(),
                |(p, v)| format!("{}-{}", p.name, v.number),
            );
            format!(
                "{}-{}",
                if *failures {
                    "echecs"
                } else {
                    "tableau-de-bord"
                },
                slug(&name)
            )
        }
    }
}

/// TB5 : le niveau affiché, en document à exporter (HTML ou PDF).
pub fn export_doc(
    root: &Path,
    products: &Products,
    target: &DashboardTarget,
    project: &str,
    stamp: &str,
) -> Result<crate::report::doc::Doc, CommandError> {
    use crate::report::doc::{Doc, Table};
    let footer = format!("Produit par Arnod le {stamp} · projet {project}");
    match target {
        DashboardTarget::Products => {
            let view = products_view(root, products);
            Ok(Doc {
                title: "Tableau de bord".to_owned(),
                subtitle: format!(
                    "{project} · {} produit{}",
                    view.products.len(),
                    if view.products.len() > 1 { "s" } else { "" }
                ),
                figures: Vec::new(),
                tables: vec![
                    Table {
                        title: "Produits".to_owned(),
                        note: "Version en cours, sinon la plus récente.".to_owned(),
                        columns: [
                            "Produit",
                            "Version",
                            "Réussite",
                            "Exigences couvertes",
                            "Critiques sans test",
                        ]
                        .map(String::from)
                        .to_vec(),
                        rows: view
                            .products
                            .iter()
                            .map(|p| {
                                vec![
                                    p.name.clone(),
                                    p.current_number.clone().unwrap_or_else(|| "—".to_owned()),
                                    rate(p.pass_rate),
                                    rate(p.coverage),
                                    p.critical_uncovered.to_string(),
                                ]
                            })
                            .collect(),
                    },
                    Table {
                        title: "Activité récente".to_owned(),
                        note: String::new(),
                        columns: ["Version", "Activité", "Date"].map(String::from).to_vec(),
                        rows: view
                            .activity
                            .iter()
                            .map(|a| {
                                vec![
                                    format!("{} {}", a.product, a.version_number),
                                    a.text.clone(),
                                    a.at.replace('T', " "),
                                ]
                            })
                            .collect(),
                    },
                ],
                footer,
            })
        }
        DashboardTarget::Product { product } => {
            let view = product_view(root, products, product)?;
            Ok(Doc {
                title: format!("Tableau de bord · {}", view.name),
                subtitle: format!(
                    "{} version{} métier · {} exigences en vigueur",
                    view.versions.len(),
                    if view.versions.len() > 1 { "s" } else { "" },
                    view.requirements
                ),
                figures: Vec::new(),
                tables: vec![Table {
                    title: "Versions".to_owned(),
                    note: format!(
                        "Environnements dans l'ordre de la chaîne : {}",
                        view.environments.join(" · ")
                    ),
                    columns: [
                        "Version",
                        "État",
                        "Environnements",
                        "Réussite",
                        "Couverture",
                        "Exigences",
                        "Critiques",
                        "Défauts",
                    ]
                    .map(String::from)
                    .to_vec(),
                    rows: view
                        .versions
                        .iter()
                        .map(|v| {
                            vec![
                                format!("{} {}", v.number, v.label).trim().to_owned(),
                                status_label(v.state).to_owned(),
                                v.environments
                                    .iter()
                                    .map(|e| match e.outcome {
                                        EnvOutcome::Passed => "validé",
                                        EnvOutcome::Failed => "en échec",
                                        EnvOutcome::NotRun => "à lancer",
                                    })
                                    .collect::<Vec<_>>()
                                    .join(", "),
                                rate(v.pass_rate),
                                rate(v.coverage),
                                v.requirements.to_string(),
                                v.critical_uncovered.to_string(),
                                v.defects.to_string(),
                            ]
                        })
                        .collect(),
                }],
                footer,
            })
        }
        DashboardTarget::Version {
            version,
            environment,
            failures,
        } => {
            let view = version_view(root, products, version, environment.as_deref())?;
            let title = format!("{} {}", view.product_name, view.version_number);
            let env = view.environment.clone().unwrap_or_else(|| "—".to_owned());
            let failure_rows: Vec<Vec<String>> = view
                .failures
                .iter()
                .map(|f| {
                    vec![
                        f.name.clone(),
                        f.category.label().to_owned(),
                        f.cause.clone(),
                        f.anomaly.clone().unwrap_or_default(),
                        f.history
                            .iter()
                            .rev()
                            .map(|h| format!("E{} {}", h.number, outcome_label(h.outcome)))
                            .collect::<Vec<_>>()
                            .join(", "),
                    ]
                })
                .collect();
            let failure_table = Table {
                title: format!("Échecs · {}", view.failures.len()),
                note: String::new(),
                columns: ["Test", "Catégorie", "Cause", "Anomalie", "Historique"]
                    .map(String::from)
                    .to_vec(),
                rows: failure_rows,
            };
            if *failures {
                return Ok(Doc {
                    title: format!("Échecs · {title}"),
                    subtitle: env,
                    figures: Vec::new(),
                    tables: vec![failure_table],
                    footer,
                });
            }
            let mut figures = Vec::new();
            if let Some(e) = &view.execution {
                let played = e.passed + e.failed + e.broken;
                figures.push(("réussite".to_owned(), rate(percent(e.passed, played))));
                figures.push(("réussis".to_owned(), e.passed.to_string()));
                figures.push(("en échec".to_owned(), e.failed.to_string()));
                figures.push(("cassés".to_owned(), e.broken.to_string()));
                figures.push(("non joués".to_owned(), e.skipped.to_string()));
            }
            let mut tables = Vec::new();
            tables.push(Table {
                title: "Tendance".to_owned(),
                note: view.execution.as_ref().map_or_else(String::new, |e| {
                    format!("Exécutions de la campagne {}", e.campaign)
                }),
                columns: ["Exécution", "Réussis", "En échec", "Cassés", "Total"]
                    .map(String::from)
                    .to_vec(),
                rows: view
                    .trend
                    .iter()
                    .map(|t| {
                        vec![
                            format!("E{}", t.number),
                            t.passed.to_string(),
                            t.failed.to_string(),
                            t.broken.to_string(),
                            t.total.to_string(),
                        ]
                    })
                    .collect(),
            });
            tables.push(Table {
                title: "Catégories d'échec".to_owned(),
                note: String::new(),
                columns: ["Catégorie", "Échecs"].map(String::from).to_vec(),
                rows: view
                    .categories
                    .iter()
                    .map(|c| vec![c.category.label().to_owned(), c.count.to_string()])
                    .collect(),
            });
            if let Some(x) = &view.exit {
                tables.push(Table {
                    title: "Critères de sortie".to_owned(),
                    note: String::new(),
                    columns: ["Critère", "Seuil", "Obtenu", "Atteint"]
                        .map(String::from)
                        .to_vec(),
                    rows: x
                        .results
                        .iter()
                        .map(|r| {
                            vec![
                                r.kind.label().to_owned(),
                                super::criteria::threshold_text(r.kind, r.threshold),
                                super::criteria::value_text(r),
                                if r.met { "oui" } else { "non" }.to_owned(),
                            ]
                        })
                        .collect(),
                });
            }
            tables.push(failure_table);
            tables.push(Table {
                title: "Instables et récurrents".to_owned(),
                note: String::new(),
                columns: ["Test", "Résultats"].map(String::from).to_vec(),
                rows: view
                    .flaky
                    .iter()
                    .map(|f| vec![f.name.clone(), f.text.clone()])
                    .collect(),
            });
            tables.push(Table {
                title: "Anomalies ouvertes".to_owned(),
                note: String::new(),
                columns: ["Anomalie", "Gravité", "Statut", "Titre"]
                    .map(String::from)
                    .to_vec(),
                rows: view
                    .anomalies
                    .iter()
                    .map(|a| {
                        vec![
                            a.id.clone(),
                            severity_label(a.severity).to_owned(),
                            a.status.label().to_owned(),
                            a.title.clone(),
                        ]
                    })
                    .collect(),
            });
            Ok(Doc {
                title: format!("Tableau de bord · {title}"),
                subtitle: format!(
                    "{env}{}",
                    view.execution
                        .as_ref()
                        .map_or_else(String::new, |e| format!(
                            " · {} · E{} · {}",
                            e.campaign,
                            e.number,
                            e.started.replace('T', " ")
                        ))
                ),
                figures,
                tables,
                footer,
            })
        }
    }
}
