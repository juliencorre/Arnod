//! Tests de charge (`docs/plan-v9.md`, lot D : CH1, CH2 ; R5, R7 ; décision Q4 ; écrans 5.4-a et
//! 5.4-b). Un test est joué en boucle par des utilisateurs virtuels (montée, durée, pause) ;
//! chaque étape jouée donne une mesure. Les chiffres, les courbes par seconde, le détail par
//! étape et le verdict des seuils se calculent ici, sur toutes les mesures, sans échantillonnage
//! (R7). Le résultat est gardé sur le poste (`projects/<id>/charge/`, 20 derniers), jamais dans le
//! projet.

pub mod run;

#[cfg(test)]
mod tests;

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::contract::generate as contract_generate;
use crate::report::doc::{Doc, Table};
use crate::text::count;

/// Résultats gardés par projet (Q4).
pub const MAX_KEPT: usize = 20;
/// Utilisateurs virtuels au plus.
pub const MAX_USERS: u32 = 500;
/// Durée d'une charge au plus, en secondes (une heure).
pub const MAX_DURATION: u32 = 3600;
/// Pause entre deux tours au plus, en millisecondes.
pub const MAX_PAUSE: u32 = 60_000;

/// Profil d'une charge (5.4-a).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LoadProfile"))]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    /// Utilisateurs virtuels.
    pub users: u32,
    /// Montée : temps pour atteindre tous les utilisateurs, en secondes.
    pub ramp_secs: u32,
    /// Durée totale, en secondes, montée comprise.
    pub duration_secs: u32,
    /// Pause entre deux tours d'un utilisateur, en millisecondes.
    pub pause_ms: u32,
}

impl Default for Profile {
    fn default() -> Self {
        Self {
            users: 50,
            ramp_secs: 30,
            duration_secs: 120,
            pause_ms: 1000,
        }
    }
}

/// Seuils, le verdict de la charge (5.4-a) ; un seuil absent n'est pas jugé.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LoadThresholds"))]
#[serde(rename_all = "camelCase")]
pub struct Thresholds {
    /// Durée au 95e centile, au plus, en millisecondes.
    pub p95_ms: Option<u32>,
    /// Erreurs, au plus, en pourcentage des étapes jouées.
    pub errors_pct: Option<f64>,
    /// Débit moyen, au moins, en requêtes par seconde.
    pub throughput: Option<f64>,
}

impl Default for Thresholds {
    fn default() -> Self {
        Self {
            p95_ms: Some(500),
            errors_pct: Some(1.0),
            throughput: Some(40.0),
        }
    }
}

/// Réglages d'une charge : profil et seuils.
#[derive(Debug, Clone, Copy, PartialEq, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LoadSettings"))]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub profile: Profile,
    pub thresholds: Thresholds,
}

/// Refus en français d'un profil ou de seuils hors bornes.
pub fn validate(settings: &Settings) -> Result<(), String> {
    let p = settings.profile;
    if p.users == 0 || p.users > MAX_USERS {
        return Err(format!(
            "Choisissez entre 1 et {MAX_USERS} utilisateurs virtuels."
        ));
    }
    if p.duration_secs == 0 || p.duration_secs > MAX_DURATION {
        return Err("La durée va d'une seconde à une heure.".to_owned());
    }
    if p.ramp_secs > p.duration_secs {
        return Err("La montée ne peut pas dépasser la durée.".to_owned());
    }
    if p.pause_ms > MAX_PAUSE {
        return Err("La pause entre deux tours est d'une minute au plus.".to_owned());
    }
    let t = settings.thresholds;
    if t.errors_pct.is_some_and(|e| !(0.0..=100.0).contains(&e)) {
        return Err("Le seuil d'erreurs est un pourcentage, de 0 à 100.".to_owned());
    }
    if t.throughput.is_some_and(|d| d < 0.0 || !d.is_finite()) {
        return Err("Le seuil de débit est un nombre de requêtes par seconde.".to_owned());
    }
    Ok(())
}

/// Utilisateurs actifs `elapsed_ms` après le début : montée linéaire, un de plus à chaque
/// palier, tous à la fin de la montée.
pub fn users_at(profile: &Profile, elapsed_ms: u64) -> u32 {
    if profile.ramp_secs == 0 {
        return profile.users;
    }
    let ramp = u64::from(profile.ramp_secs) * 1000;
    if elapsed_ms >= ramp {
        return profile.users;
    }
    (start_offset_count(profile, elapsed_ms)).clamp(1, profile.users)
}

/// Nombre d'utilisateurs déjà partis à `elapsed_ms` : l'utilisateur `i` part à `ramp × i / n`.
fn start_offset_count(profile: &Profile, elapsed_ms: u64) -> u32 {
    let ramp = u64::from(profile.ramp_secs) * 1000;
    let n = u64::from(profile.users);
    // i part si ramp × i / n ≤ elapsed, soit i ≤ elapsed × n / ramp.
    let started = elapsed_ms.saturating_mul(n) / ramp + 1;
    u32::try_from(started.min(n)).unwrap_or(profile.users)
}

/// Départ de l'utilisateur `index` (à partir de 0), en millisecondes.
pub fn start_of(profile: &Profile, index: u32) -> u64 {
    if profile.users == 0 {
        return 0;
    }
    u64::from(profile.ramp_secs) * 1000 * u64::from(index) / u64::from(profile.users)
}

/// Une étape jouée : fin en ms depuis le début, étape, durée, issue.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Sample {
    pub at_ms: u64,
    pub step: usize,
    pub duration_ms: u32,
    pub ok: bool,
}

/// État d'une charge.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LoadState"))]
#[serde(rename_all = "camelCase")]
pub enum State {
    Running,
    Finished,
    /// Arrêtée par « Arrêter » avant la fin de sa durée.
    Stopped,
}

/// Seuil jugé.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LoadThresholdKind"))]
#[serde(rename_all = "camelCase")]
pub enum ThresholdKind {
    P95,
    Errors,
    Throughput,
}

/// Verdict d'un seuil.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LoadThresholdResult"))]
#[serde(rename_all = "camelCase")]
pub struct ThresholdResult {
    pub kind: ThresholdKind,
    pub limit: f64,
    pub actual: f64,
    pub passed: bool,
}

/// Une seconde de la charge (courbes de 5.4-b).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LoadSecond"))]
#[serde(rename_all = "camelCase")]
pub struct Second {
    /// Seconde écoulée, à partir de 1.
    pub t: u32,
    /// Étapes finies pendant cette seconde (débit, req/s).
    pub requests: u32,
    pub errors: u32,
    /// 95e centile des étapes finies pendant cette seconde ; 0 sans mesure.
    pub p95_ms: u32,
    pub users: u32,
}

/// Chiffres d'une étape (« Par étape », 5.4-b).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LoadStepStats"))]
#[serde(rename_all = "camelCase")]
pub struct StepStats {
    pub name: String,
    pub count: u64,
    pub median_ms: u32,
    pub p95_ms: u32,
    pub errors_pct: f64,
}

/// Une charge, en cours ou finie (5.4-b).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LoadReport"))]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub id: Uuid,
    pub project: Uuid,
    /// Chemin du test.
    pub test: String,
    pub title: String,
    pub environment: String,
    pub settings: Settings,
    pub state: State,
    /// Début, en ms depuis l'époque Unix.
    pub started_at: u64,
    /// Temps écoulé, en ms (la durée du profil au plus).
    pub elapsed_ms: u64,
    /// Étapes jouées.
    pub requests: u64,
    /// Débit moyen, en requêtes par seconde.
    pub throughput: f64,
    pub median_ms: u32,
    pub p95_ms: u32,
    pub p99_ms: u32,
    pub errors_pct: f64,
    pub thresholds: Vec<ThresholdResult>,
    /// Tous les seuils tenus.
    pub passed: bool,
    /// Le premier seuil dépassé, en clair (« 95e centile à 610 ms pour 500 ms au plus, à partir
    /// de 45 utilisateurs. »).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub breach: Option<String>,
    pub series: Vec<Second>,
    pub steps: Vec<StepStats>,
}

/// Réglage et lancement d'une charge sur un test (5.4-a).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LoadPlan"))]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub test: String,
    pub title: String,
    pub environment: String,
    pub protected: bool,
    /// Étapes jouées en boucle, par leur nom.
    pub steps: Vec<String>,
    /// Réglages de la dernière charge de ce test, sinon ceux par défaut.
    pub settings: Settings,
    /// Pourquoi ce test ne se joue pas en charge.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub refused: Option<String>,
    /// Dernière charge gardée de ce test.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub last: Option<Report>,
    /// Charge en cours de ce test.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub running: Option<Report>,
}

/// Rang le plus proche (sans interpolation) : la plus petite mesure dont au moins `p` % des
/// mesures sont inférieures ou égales. `sorted` est trié ; 0 sans mesure.
pub fn percentile(sorted: &[u32], p: f64) -> u32 {
    if sorted.is_empty() {
        return 0;
    }
    let rank = ((p / 100.0) * sorted.len() as f64).ceil() as usize;
    sorted[rank.clamp(1, sorted.len()) - 1]
}

fn pct(part: u64, whole: u64) -> f64 {
    if whole == 0 {
        0.0
    } else {
        part as f64 * 100.0 / whole as f64
    }
}

/// Durée en clair : « 610 ms », « 1,9 s ».
pub fn duration_text(ms: f64) -> String {
    if ms >= 1000.0 {
        format!("{:.1} s", ms / 1000.0).replace('.', ",")
    } else {
        format!("{} ms", ms.round() as u64)
    }
}

/// Nombre en clair, une décimale au plus, virgule française : « 0,4 », « 48 ».
pub fn number_text(value: f64) -> String {
    let rounded = (value * 10.0).round() / 10.0;
    if rounded.fract() == 0.0 {
        format!("{}", rounded as i64)
    } else {
        format!("{rounded:.1}").replace('.', ",")
    }
}

/// Courbes par seconde : étapes finies pendant chaque seconde écoulée.
pub fn series(samples: &[Sample], profile: &Profile, elapsed_ms: u64) -> Vec<Second> {
    let seconds = elapsed_ms.div_ceil(1000).max(1);
    let mut buckets: Vec<Vec<&Sample>> = vec![Vec::new(); seconds as usize];
    for sample in samples {
        let index = ((sample.at_ms / 1000) as usize).min(buckets.len() - 1);
        buckets[index].push(sample);
    }
    buckets
        .iter()
        .enumerate()
        .map(|(i, bucket)| {
            let mut durations: Vec<u32> = bucket.iter().map(|s| s.duration_ms).collect();
            durations.sort_unstable();
            let t = i as u32 + 1;
            Second {
                t,
                requests: bucket.len() as u32,
                errors: bucket.iter().filter(|s| !s.ok).count() as u32,
                p95_ms: percentile(&durations, 95.0),
                // Utilisateurs partis pendant la seconde (jusqu'à sa dernière milliseconde).
                users: users_at(profile, (u64::from(t) * 1000 - 1).min(elapsed_ms)),
            }
        })
        .collect()
}

/// Calcule chiffres, courbes, détail par étape et verdict (R7 : toutes les mesures).
pub fn summarize(report: &mut Report, samples: &[Sample], step_names: &[String], elapsed_ms: u64) {
    let mut durations: Vec<u32> = samples.iter().map(|s| s.duration_ms).collect();
    durations.sort_unstable();
    let requests = samples.len() as u64;
    let errors = samples.iter().filter(|s| !s.ok).count() as u64;
    let seconds = (elapsed_ms as f64 / 1000.0).max(0.001);
    report.elapsed_ms = elapsed_ms;
    report.requests = requests;
    report.throughput = requests as f64 / seconds;
    report.median_ms = percentile(&durations, 50.0);
    report.p95_ms = percentile(&durations, 95.0);
    report.p99_ms = percentile(&durations, 99.0);
    report.errors_pct = pct(errors, requests);
    report.series = series(samples, &report.settings.profile, elapsed_ms);
    report.steps = step_names
        .iter()
        .enumerate()
        .map(|(index, name)| {
            let mine: Vec<&Sample> = samples.iter().filter(|s| s.step == index).collect();
            let mut d: Vec<u32> = mine.iter().map(|s| s.duration_ms).collect();
            d.sort_unstable();
            StepStats {
                name: name.clone(),
                count: mine.len() as u64,
                median_ms: percentile(&d, 50.0),
                p95_ms: percentile(&d, 95.0),
                errors_pct: pct(
                    mine.iter().filter(|s| !s.ok).count() as u64,
                    mine.len() as u64,
                ),
            }
        })
        .collect();
    judge(report);
}

/// Verdict des seuils (5.4-b) et le premier seuil dépassé, en clair.
pub fn judge(report: &mut Report) {
    let t = report.settings.thresholds;
    let mut results = Vec::new();
    let mut breach = None;
    if let Some(limit) = t.p95_ms {
        let passed = report.p95_ms <= limit;
        results.push(ThresholdResult {
            kind: ThresholdKind::P95,
            limit: f64::from(limit),
            actual: f64::from(report.p95_ms),
            passed,
        });
        if !passed && breach.is_none() {
            let from = report
                .series
                .iter()
                .find(|s| s.p95_ms > limit)
                .map(|s| {
                    format!(
                        ", à partir de {}",
                        count(s.users, "utilisateur", "utilisateurs")
                    )
                })
                .unwrap_or_default();
            breach = Some(format!(
                "95e centile à {} pour {} au plus{from}.",
                duration_text(f64::from(report.p95_ms)),
                duration_text(f64::from(limit)),
            ));
        }
    }
    if let Some(limit) = t.errors_pct {
        let passed = report.errors_pct <= limit;
        results.push(ThresholdResult {
            kind: ThresholdKind::Errors,
            limit,
            actual: report.errors_pct,
            passed,
        });
        if !passed && breach.is_none() {
            breach = Some(format!(
                "{} % d'erreurs pour {} % au plus.",
                number_text(report.errors_pct),
                number_text(limit),
            ));
        }
    }
    if let Some(limit) = t.throughput {
        let passed = report.throughput >= limit;
        results.push(ThresholdResult {
            kind: ThresholdKind::Throughput,
            limit,
            actual: report.throughput,
            passed,
        });
        if !passed && breach.is_none() {
            breach = Some(format!(
                "Débit de {} req/s pour {} req/s au moins.",
                number_text(report.throughput),
                number_text(limit),
            ));
        }
    }
    report.passed = results.iter().all(|r| r.passed);
    report.thresholds = results;
    report.breach = breach;
}

// ---------------------------------------------------------------- résultats gardés (Q4)

pub fn dir(data_dir: &Path, project: Uuid) -> PathBuf {
    crate::local::project_dir(data_dir, project).join("charge")
}

/// Garde `report` et oublie les plus anciens au-delà de `MAX_KEPT`.
pub fn save(data_dir: &Path, report: &Report) -> std::io::Result<()> {
    let dir = dir(data_dir, report.project);
    std::fs::create_dir_all(&dir)?;
    let name = format!("{:013}-{}.json", report.started_at, report.id);
    let text = serde_json::to_string(report).map_err(std::io::Error::other)?;
    let tmp = dir.join(format!("{name}.tmp"));
    std::fs::write(&tmp, text)?;
    std::fs::rename(&tmp, dir.join(&name))?;
    let mut files = files(&dir);
    while files.len() > MAX_KEPT {
        let oldest = files.remove(0);
        let _ = std::fs::remove_file(oldest);
    }
    Ok(())
}

fn files(dir: &Path) -> Vec<PathBuf> {
    let mut list: Vec<PathBuf> = std::fs::read_dir(dir)
        .map(|entries| {
            entries
                .filter_map(Result::ok)
                .map(|e| e.path())
                .filter(|p| p.extension().is_some_and(|e| e == "json"))
                .collect()
        })
        .unwrap_or_default();
    list.sort();
    list
}

/// Charges gardées, la plus récente d'abord ; un fichier illisible est ignoré.
pub fn list(data_dir: &Path, project: Uuid) -> Vec<Report> {
    let mut reports: Vec<Report> = files(&dir(data_dir, project))
        .iter()
        .filter_map(|p| std::fs::read_to_string(p).ok())
        .filter_map(|t| serde_json::from_str(&t).ok())
        .collect();
    reports.reverse();
    reports
}

/// Dernière charge gardée du test `test`.
pub fn last(data_dir: &Path, project: Uuid, test: &str) -> Option<Report> {
    list(data_dir, project).into_iter().find(|r| r.test == test)
}

/// Charge `id` gardée.
pub fn find(data_dir: &Path, project: Uuid, id: Uuid) -> Option<Report> {
    list(data_dir, project).into_iter().find(|r| r.id == id)
}

fn threshold_label(kind: ThresholdKind) -> &'static str {
    match kind {
        ThresholdKind::P95 => "Durée au 95e centile",
        ThresholdKind::Errors => "Erreurs",
        ThresholdKind::Throughput => "Débit",
    }
}

fn threshold_value(kind: ThresholdKind, value: f64) -> String {
    match kind {
        ThresholdKind::P95 => duration_text(value),
        ThresholdKind::Errors => format!("{} %", number_text(value)),
        ThresholdKind::Throughput => format!("{} req/s", number_text(value)),
    }
}

/// Document exporté (HTML ou PDF) d'une charge.
pub fn export_doc(report: &Report, project: &str, stamp: &str) -> Doc {
    let p = report.settings.profile;
    let thresholds = Table {
        title: "Seuils".to_owned(),
        note: report.breach.clone().unwrap_or_default(),
        columns: ["Seuil", "Limite", "Mesuré", "Verdict"]
            .map(str::to_owned)
            .to_vec(),
        rows: report
            .thresholds
            .iter()
            .map(|t| {
                vec![
                    threshold_label(t.kind).to_owned(),
                    format!(
                        "{} {}",
                        if t.kind == ThresholdKind::Throughput {
                            "au moins"
                        } else {
                            "au plus"
                        },
                        threshold_value(t.kind, t.limit)
                    ),
                    threshold_value(t.kind, t.actual),
                    if t.passed { "Tenu" } else { "Dépassé" }.to_owned(),
                ]
            })
            .collect(),
    };
    let steps = Table {
        title: "Par étape".to_owned(),
        note: String::new(),
        columns: ["Étape", "Jouées", "Médiane", "95e centile", "Erreurs"]
            .map(str::to_owned)
            .to_vec(),
        rows: report
            .steps
            .iter()
            .enumerate()
            .map(|(i, s)| {
                vec![
                    format!("{} · {}", i + 1, s.name),
                    s.count.to_string(),
                    duration_text(f64::from(s.median_ms)),
                    duration_text(f64::from(s.p95_ms)),
                    format!("{} %", number_text(s.errors_pct)),
                ]
            })
            .collect(),
    };
    Doc {
        title: format!("Charge · {}", report.title),
        subtitle: format!(
            "{project} · {} · {} utilisateurs, montée {} s, {} s · {stamp}",
            report.environment, p.users, p.ramp_secs, p.duration_secs
        ),
        figures: vec![
            (
                "Débit moyen".to_owned(),
                format!("{} req/s", number_text(report.throughput)),
            ),
            (
                "Médiane".to_owned(),
                duration_text(f64::from(report.median_ms)),
            ),
            (
                "95e centile".to_owned(),
                duration_text(f64::from(report.p95_ms)),
            ),
            (
                "99e centile".to_owned(),
                duration_text(f64::from(report.p99_ms)),
            ),
            (
                "Erreurs".to_owned(),
                format!("{} %", number_text(report.errors_pct)),
            ),
        ],
        tables: vec![thresholds, steps],
        footer: "Charge d'Arnod : percentiles calculés sur toutes les mesures.".to_owned(),
    }
}

/// Nom proposé pour l'export.
pub fn export_name(report: &Report) -> String {
    contract_generate::safe_name(&format!("Charge {}", report.title), "Charge")
}
