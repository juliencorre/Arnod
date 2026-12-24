//! Pourquoi un test échoue (`docs/plan-recette-courte.md`, R4) : l'étape, la cause, la catégorie,
//! les exigences qu'il couvre, l'anomalie qui le signale déjà et ses passages. La page d'une
//! campagne (6.3-c) et le tableau de bord (6.7-d) lisent la même chose.

use std::collections::BTreeMap;
use std::path::Path;

use serde::Serialize;

use super::anomalies::{Anomaly, AnomalyStatus};
use super::campaigns::{self, Evolution, ExecutedTest, Execution, TestOutcome};
use super::dashboard::FailureCategory;
use super::{ano_files, req_view};
use crate::opencollection::FOLDER_FILE;
use crate::request::{self, model::Request};

/// Un passage d'un test dans la campagne (6.3-c, 6.7-d, « Historique »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct HistoryPoint {
    pub number: u32,
    pub started: String,
    pub outcome: Option<TestOutcome>,
    /// Cause d'un passage en échec.
    pub cause: Option<String>,
    pub duration_ms: Option<u64>,
}

/// Un test en échec et ce qui l'explique (R4 ; TB4, 6.7-d).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct FailureRow {
    pub path: String,
    pub name: String,
    /// Exécution dont vient cet échec.
    pub number: u32,
    pub category: FailureCategory,
    pub recategorized: bool,
    pub cause: String,
    /// Étape fautive : son numéro, s'il a été gardé, et son nom.
    pub step_number: Option<usize>,
    pub step: Option<String>,
    /// La requête de l'étape en échec, si une anomalie peut partir de son dernier résultat
    /// ([`keep_reportable`]).
    pub request: Option<String>,
    /// Anomalie ouverte qui signale ce test sur l'environnement, et son statut.
    pub anomaly: Option<String>,
    pub anomaly_status: Option<AnomalyStatus>,
    /// Exigences que le test couvre (`EX-CMD-004`).
    pub covers: Vec<String>,
    /// « POST /orders » : d'après l'anomalie, sinon la requête de l'étape en échec.
    pub endpoint: Option<String>,
    pub history: Vec<HistoryPoint>,
    /// « Régression à E3 », « Toujours en échec »…
    pub evolution: Evolution,
    pub flaky: bool,
}

/// Ce que le projet sait des tests d'une version sur un environnement.
pub(super) struct Known {
    /// Anomalies ouvertes, les plus récentes d'abord.
    pub open: Vec<Anomaly>,
    /// Test → exigences couvertes.
    covers: BTreeMap<String, Vec<String>>,
}

impl Known {
    pub fn read(root: &Path, version: &str, environment: Option<&str>) -> Self {
        let mut covers: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for (test, links) in req_view::test_links(root).unwrap_or_default() {
            let list = covers.entry(test.path).or_default();
            for link in links {
                if !list.contains(&link.requirement) {
                    list.push(link.requirement);
                }
            }
        }
        Self {
            open: environment
                .map(|e| ano_files::open_in(root, version, e))
                .unwrap_or_default(),
            covers,
        }
    }

    /// Exigences que couvre le test `path`.
    pub fn covers(&self, path: &str) -> Vec<String> {
        self.covers.get(path).cloned().unwrap_or_default()
    }

    fn anomaly(&self, path: &str) -> Option<&Anomaly> {
        self.open.iter().find(|a| {
            a.origin.test.as_deref() == Some(path)
                || a.origin.request.starts_with(&format!("{path}/"))
        })
    }

    /// Pourquoi le test `executed` échoue à l'exécution `number` ; `series` : les exécutions de la
    /// campagne sur l'environnement, dans l'ordre.
    pub fn explain(
        &self,
        root: &Path,
        series: &[&Execution],
        number: u32,
        executed: &ExecutedTest,
        name: String,
        flaky: bool,
    ) -> FailureRow {
        let anomaly = self.anomaly(&executed.path);
        let request = executed
            .step
            .as_deref()
            .and_then(|step| request_named(root, &executed.path, step));
        FailureRow {
            path: executed.path.clone(),
            name,
            number,
            category: executed.category.unwrap_or(FailureCategory::Product),
            recategorized: executed.recategorized == Some(true),
            cause: executed.cause.clone().unwrap_or_default(),
            step_number: executed.step_number,
            step: executed.step.clone(),
            anomaly: anomaly.map(|a| a.id.clone()),
            anomaly_status: anomaly.map(|a| a.status),
            covers: self.covers(&executed.path),
            endpoint: anomaly
                .and_then(|a| a.origin.endpoint.clone())
                .or_else(|| request.as_ref().map(|(_, r)| ano_files::endpoint_of(r))),
            request: request.map(|(path, _)| path),
            history: history(series, &executed.path),
            evolution: evolution_of(series, &executed.path),
            flaky,
        }
    }
}

/// Ne garde la requête d'un échec que si `reportable` dit qu'une anomalie peut en partir : le cœur
/// ne propose « Créer une anomalie » que si elle aura de quoi se remplir.
pub fn keep_reportable<'a>(
    failures: impl IntoIterator<Item = &'a mut FailureRow>,
    reportable: impl Fn(&str) -> bool,
) {
    for failure in failures {
        failure.request = failure.request.take().filter(|path| reportable(path));
    }
}

/// Passages du test `path`, le plus récent d'abord.
pub(super) fn history(series: &[&Execution], path: &str) -> Vec<HistoryPoint> {
    series
        .iter()
        .rev()
        .map(|execution| {
            let found = execution.tests.iter().find(|t| t.path == path);
            HistoryPoint {
                number: execution.number,
                started: execution.started.clone(),
                outcome: found.map(|t| t.outcome),
                cause: found.and_then(|t| t.cause.clone()),
                duration_ms: found.and_then(|t| t.duration_ms),
            }
        })
        .collect()
}

/// Évolution du test `path` au fil des exécutions de la campagne.
pub(super) fn evolution_of(series: &[&Execution], path: &str) -> Evolution {
    let results: Vec<_> = series.iter().map(|e| (e.number, e.outcome(path))).collect();
    campaigns::evolution(&results)
}

/// La requête du test qui porte le nom d'une étape, et son chemin.
fn request_named(root: &Path, test: &str, step: &str) -> Option<(String, Request)> {
    let mut files: Vec<_> = std::fs::read_dir(root.join(test))
        .ok()?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.extension().is_some_and(|x| x == "yml")
                && path.file_name().is_some_and(|name| name != FOLDER_FILE)
        })
        .collect();
    files.sort();
    files.iter().find_map(|path| {
        let request = request::file::read(path).ok().filter(|r| r.name == step)?;
        let file = path.file_name()?.to_string_lossy();
        Some((format!("{test}/{file}"), request))
    })
}
