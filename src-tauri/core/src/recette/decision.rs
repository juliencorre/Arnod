//! Critères de sortie d'une validation, décision et PV de recette (`docs/plan-v8.md`, lot A :
//! CS1 à CS5, R1 à R3 ; 6.5-a à e). Le modèle du projet vit dans `recette/criteres.yml` ; une
//! validation garde son environnement de décision, ses critères ajustés et ses décisions dans
//! `validation.yml`, ses PV dans `pv/` à côté. Un PV produit n'est jamais réécrit (R3).

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::RECETTE_DIR;
use super::anomalies::AnomalyStatus;
use super::camp_files::{self, VALIDATION_FILE};
use super::campaigns::{self, TestOutcome};
use super::criteria::{
    self, Criterion, CriterionResult, DecisionKind, Inputs, Model, OpenAnomaly, Reserve,
};
use super::products::Products;
use super::{ano_files, req_files, req_links, req_view, store};
use crate::error::{CommandError, CommandErrorKind};
use crate::statuses::Statuses;

/// Modèle des critères du projet, dans `recette/`.
pub const CRITERIA_FILE: &str = "criteres.yml";
/// Dossier des PV d'une validation.
pub const PV_DIR: &str = "pv";

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

fn not_found(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::NotFound, message)
}

fn criteria_file(root: &Path) -> PathBuf {
    root.join(RECETTE_DIR).join(CRITERIA_FILE)
}

/// Modèle du projet ; sans fichier, celui par défaut (6.5-a).
pub fn read_model(root: &Path) -> Result<Model, CommandError> {
    let file = criteria_file(root);
    if !file.exists() {
        return Ok(Model::default());
    }
    let model: Model = camp_files::read_yaml(root, &file)?;
    if model.format > criteria::FORMAT {
        return Err(CommandError::new(
            CommandErrorKind::NewerVersion,
            "recette/criteres.yml a été écrit par une version plus récente d'Arnod.",
        ));
    }
    Ok(model)
}

/// CS1 : enregistre le modèle du projet (un fichier illisible n'est jamais réécrit, R1 de la V7).
pub fn write_model(root: &Path, model: &Model) -> Result<(), CommandError> {
    criteria::check(&model.criteria)?;
    read_model(root)?;
    let mut model = model.clone();
    model.format = criteria::FORMAT;
    camp_files::write_yaml(&criteria_file(root), &model)
}

/// L'exécution sur laquelle se calculent les critères (6.5-b, « exécution E3 du 06/11 »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ExitExecution"))]
#[serde(rename_all = "camelCase")]
pub struct ExecutionRef {
    pub campaign: String,
    pub number: u32,
    /// Début, `AAAA-MM-JJTHH:MM` (UTC).
    pub started: String,
    pub passed: u32,
    /// Tests joués (réussis ou en échec).
    pub played: u32,
    /// Tests prévus sur l'environnement.
    pub planned: u32,
}

/// Le PV signé rattaché (6.5-e).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "SignedPv"))]
#[serde(rename_all = "camelCase")]
pub struct Signed {
    /// Chemin relatif au dossier de la validation : `pv/PV-BOUTIQUE-V3-01-signe.pdf`.
    pub file: String,
    /// Nom du fichier choisi.
    pub original: String,
    pub date: String,
    pub author: String,
}

/// Une décision prononcée (6.5-c), avec tout ce que son PV écrit (6.5-d).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DecisionRecord {
    pub number: u32,
    pub decision: DecisionKind,
    pub reserves: Vec<Reserve>,
    #[serde(default)]
    pub comment: String,
    pub environment: String,
    #[serde(default)]
    pub execution: Option<ExecutionRef>,
    pub criteria: Vec<CriterionResult>,
    pub author: String,
    /// `AAAA-MM-JJTHH:MM` (UTC).
    pub date: String,
    /// `PV-BOUTIQUE-V3-01`.
    pub reference: String,
    /// Chemin relatif au dossier de la validation : `pv/PV-BOUTIQUE-V3-01.pdf`.
    pub file: String,
    pub project: String,
    pub product_name: String,
    pub version_number: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub contracts: Vec<String>,
    #[serde(default)]
    pub signed: Option<Signed>,
}

/// Une réserve d'une décision et le statut de l'anomalie qu'elle suit (6.5-e).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ReserveView {
    pub text: String,
    pub anomaly: Option<String>,
    pub status: Option<AnomalyStatus>,
}

/// Critères de sortie et décisions d'une validation (6.5-b, c, e).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ExitView {
    pub version: String,
    /// Environnement de décision ; `None` : le projet n'en a aucun.
    pub environment: Option<String>,
    pub environments: Vec<String>,
    pub execution: Option<ExecutionRef>,
    pub results: Vec<CriterionResult>,
    /// Les critères de la validation diffèrent du modèle.
    pub adjusted: bool,
    /// Le modèle du projet (pour « Revenir au modèle »).
    pub model: Vec<Criterion>,
    pub allowed: Vec<DecisionKind>,
    /// Réserves proposées pour une nouvelle décision (R2).
    pub proposed: Vec<Reserve>,
    pub decisions: Vec<DecisionRecord>,
    /// Réserves de la dernière décision, avec le statut de leurs anomalies.
    pub reserves: Vec<ReserveView>,
    pub problems: Vec<String>,
}

/// Exigences critiques en vigueur sans test, pour la version (R1).
pub(super) fn critical_uncovered(root: &Path, products: &Products, version: &str) -> u32 {
    let Some((product, _)) = products.version(version) else {
        return 0;
    };
    let scan = req_files::scan(root);
    let Ok(links) = req_view::test_links(root) else {
        return 0;
    };
    req_links::coverage(
        &scan,
        &links,
        products,
        &product.id,
        version,
        &Statuses::default(),
    )
    .map_or(0, |c| c.critical_uncovered)
}

fn count(n: usize) -> u32 {
    u32::try_from(n).unwrap_or(u32::MAX)
}

/// R1 : la dernière exécution terminée de l'environnement, toutes campagnes.
fn last_execution(
    root: &Path,
    products: &Products,
    loaded: &camp_files::Loaded,
    version: &str,
    environment: &str,
    problems: &mut Vec<String>,
) -> Result<Option<ExecutionRef>, CommandError> {
    let known = camp_files::known_for(root, products, version)?;
    let plans = camp_files::plans(root, problems);
    let mut best: Option<ExecutionRef> = None;
    for (id, campaign) in &loaded.campaigns {
        let plan = campaign
            .plan
            .as_ref()
            .and_then(|p| plans.iter().find(|(i, _)| i == p).map(|(_, p)| p));
        let (tests, _) = campaigns::campaign_tests(campaign, plan, &known);
        let planned = count(campaigns::played_on(campaign, &tests, environment).len());
        for e in camp_files::executions(root, version, id, problems) {
            if e.environment != environment || e.finished.is_empty() || e.cancelled {
                continue;
            }
            if best.as_ref().is_some_and(|b| b.started >= e.started) {
                continue;
            }
            best = Some(ExecutionRef {
                campaign: campaign.name.clone(),
                number: e.number,
                started: e.started.clone(),
                passed: count(e.passed()),
                played: count(
                    e.tests
                        .iter()
                        .filter(|t| t.outcome != TestOutcome::NotRun)
                        .count(),
                ),
                planned: planned.max(count(e.tests.len())),
            });
        }
    }
    Ok(best)
}

/// Environnement de décision : celui de la validation, sinon celui du modèle, sinon celui de
/// la dernière exécution, sinon le premier de la chaîne.
fn decision_environment(
    root: &Path,
    loaded: &camp_files::Loaded,
    model: &Model,
    version: &str,
    environments: &[String],
) -> Option<String> {
    let known = |e: &String| environments.contains(e);
    if let Some(e) = loaded
        .validation
        .decision_environment
        .as_ref()
        .filter(|e| known(e))
    {
        return Some(e.clone());
    }
    if let Some(e) = model.environment.as_ref().filter(|e| known(e)) {
        return Some(e.clone());
    }
    let mut problems = Vec::new();
    let latest = loaded
        .campaigns
        .iter()
        .flat_map(|(id, _)| camp_files::executions(root, version, id, &mut problems))
        .filter(|e| known(&e.environment))
        .max_by(|a, b| a.started.cmp(&b.started))
        .map(|e| e.environment);
    latest.or_else(|| environments.first().cloned())
}

/// Ce que donne l'environnement de décision, et l'exécution retenue.
fn inputs(
    root: &Path,
    products: &Products,
    loaded: &camp_files::Loaded,
    version: &str,
    environment: Option<&str>,
    problems: &mut Vec<String>,
) -> Result<(Inputs, Option<ExecutionRef>), CommandError> {
    let Some(environment) = environment else {
        return Ok((
            Inputs {
                critical_uncovered: critical_uncovered(root, products, version),
                ..Inputs::default()
            },
            None,
        ));
    };
    let execution = last_execution(root, products, loaded, version, environment, problems)?;
    let anomalies = ano_files::open_in(root, version, environment)
        .into_iter()
        .map(|a| OpenAnomaly {
            id: a.id,
            severity: a.severity,
            title: a.title,
        })
        .collect();
    Ok((
        Inputs {
            execution: execution.as_ref().map(|e| (e.passed, e.played, e.planned)),
            anomalies,
            critical_uncovered: critical_uncovered(root, products, version),
        },
        execution,
    ))
}

/// CS2 : critères de sortie et décisions d'une validation (6.5-b).
pub fn exit(root: &Path, products: &Products, version: &str) -> Result<ExitView, CommandError> {
    exit_on(root, products, version, None)
}

/// Critères calculés sur `environment` (tableau de bord, 6.5-b bis), sinon sur l'environnement de
/// décision.
pub fn exit_on(
    root: &Path,
    products: &Products,
    version: &str,
    environment: Option<&str>,
) -> Result<ExitView, CommandError> {
    let loaded = camp_files::load(root, version)?;
    let mut problems = loaded.problems.clone();
    let model = read_model(root).unwrap_or_else(|e| {
        problems.push(e.message);
        Model::default()
    });
    let environments = camp_files::environments(root);
    let environment = environment
        .filter(|e| environments.iter().any(|k| k == e))
        .map(str::to_owned)
        .or_else(|| decision_environment(root, &loaded, &model, version, &environments));
    let (inputs, execution) = inputs(
        root,
        products,
        &loaded,
        version,
        environment.as_deref(),
        &mut problems,
    )?;
    let criteria = loaded
        .validation
        .criteria
        .clone()
        .unwrap_or_else(|| model.criteria.clone());
    let results = criteria::evaluate(&criteria, &model.criteria, &inputs);
    let statuses = ano_files::statuses(root);
    let reserves = loaded
        .validation
        .decisions
        .last()
        .map(|d| {
            d.reserves
                .iter()
                .map(|r| ReserveView {
                    text: r.text.clone(),
                    anomaly: r.anomaly.clone(),
                    status: r.anomaly.as_ref().and_then(|a| statuses.get(a).copied()),
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(ExitView {
        version: version.to_owned(),
        environment,
        environments,
        execution,
        adjusted: loaded.validation.criteria.is_some(),
        model: model.criteria,
        allowed: criteria::allowed(&results),
        proposed: criteria::proposed_reserves(&results, &inputs),
        results,
        decisions: loaded.validation.decisions.clone(),
        reserves,
        problems,
    })
}

fn validation_file(root: &Path, version: &str) -> Result<PathBuf, CommandError> {
    Ok(camp_files::validation_dir(root, version)?.join(VALIDATION_FILE))
}

/// CS2 : environnement de décision et critères ajustés (`None` : ceux du modèle).
pub fn set_exit(
    root: &Path,
    version: &str,
    environment: Option<String>,
    criteria: Option<Vec<Criterion>>,
) -> Result<(), CommandError> {
    if let Some(c) = &criteria {
        criteria::check(c)?;
    }
    if let Some(e) = &environment
        && !camp_files::environments(root).contains(e)
    {
        return Err(not_found(format!("L'environnement « {e} » n'existe plus.")));
    }
    let mut loaded = camp_files::load(root, version)?;
    if environment.is_some() {
        loaded.validation.decision_environment = environment;
    }
    loaded.validation.criteria = criteria;
    camp_files::write_yaml(&validation_file(root, version)?, &loaded.validation)
}

/// Une décision à prononcer (6.5-c).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DecisionDraft {
    pub decision: DecisionKind,
    pub reserves: Vec<Reserve>,
    #[serde(default)]
    pub comment: String,
}

fn write_bytes(path: &Path, bytes: &[u8]) -> Result<(), CommandError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| CommandError::io("Écriture impossible", parent, &e))?;
    }
    fs::write(path, bytes).map_err(|e| CommandError::io("Écriture impossible", path, &e))?;
    crate::watch::record_write(path, bytes);
    Ok(())
}

/// CS3, CS4 : prononce la décision et produit son PV (R2, R3) ; `now` : `AAAA-MM-JJTHH:MM`.
pub fn decide(
    root: &Path,
    products: &Products,
    project: &str,
    version: &str,
    draft: &DecisionDraft,
    now: &str,
) -> Result<DecisionRecord, CommandError> {
    let view = exit(root, products, version)?;
    let environment = view
        .environment
        .clone()
        .ok_or_else(|| invalid("Le projet n'a pas d'environnement où décider."))?;
    let reserves: Vec<Reserve> = draft
        .reserves
        .iter()
        .filter(|r| !r.text.trim().is_empty())
        .map(|r| Reserve {
            text: r.text.trim().to_owned(),
            anomaly: r.anomaly.clone(),
        })
        .collect();
    criteria::check_decision(draft.decision, &view.results, &reserves)?;
    let (product, v) = products
        .version(version)
        .ok_or_else(|| not_found("La version métier de cette validation n'existe plus."))?;
    let mut loaded = camp_files::load(root, version)?;
    let number = count(loaded.validation.decisions.len()) + 1;
    let reference = criteria::reference(&product.name, &v.number, number);
    let file = format!("{PV_DIR}/{reference}.pdf");
    let record = DecisionRecord {
        number,
        decision: draft.decision,
        reserves: if draft.decision == DecisionKind::Validated {
            Vec::new()
        } else {
            reserves
        },
        comment: draft.comment.trim().to_owned(),
        environment,
        execution: view.execution,
        criteria: view.results,
        author: super::author(),
        date: now.to_owned(),
        reference,
        file: file.clone(),
        project: project.to_owned(),
        product_name: product.name.clone(),
        version_number: v.number.clone(),
        label: v.label.clone(),
        contracts: camp_files::validation(root, products, version)
            .map(|v| v.contracts)
            .unwrap_or_default(),
        signed: None,
    };
    let dir = camp_files::validation_dir(root, version)?;
    let pdf = crate::report::pv::render(&record);
    let path = dir.join(&file);
    if path.exists() {
        return Err(CommandError::new(
            CommandErrorKind::NameTaken,
            format!("{file} existe déjà : un PV n'est jamais réécrit."),
        ));
    }
    write_bytes(&path, &pdf)?;
    loaded.validation.decisions.push(record.clone());
    camp_files::write_yaml(&dir.join(VALIDATION_FILE), &loaded.validation)?;
    Ok(record)
}

/// Chemin d'un PV d'une décision (`signed` : le PV signé rattaché).
pub fn pv_path(
    root: &Path,
    version: &str,
    number: u32,
    signed: bool,
) -> Result<PathBuf, CommandError> {
    let loaded = camp_files::load(root, version)?;
    let record = loaded
        .validation
        .decisions
        .iter()
        .find(|d| d.number == number)
        .ok_or_else(|| not_found("Cette décision n'existe plus."))?;
    let file = if signed {
        &record
            .signed
            .as_ref()
            .ok_or_else(|| not_found("Aucun PV signé n'est rattaché à cette décision."))?
            .file
    } else {
        &record.file
    };
    let path = camp_files::validation_dir(root, version)?.join(file);
    if !path.exists() {
        return Err(not_found(format!("{file} n'existe plus.")));
    }
    Ok(path)
}

/// CS5 : rattache le PV signé (copié à côté du PV produit) ; une décision validée ou avec
/// réserves pose la date de validation de la version (Q4). Rend la décision.
pub fn attach(
    root: &Path,
    version: &str,
    number: u32,
    source: &Path,
    today: &str,
    now: &str,
) -> Result<DecisionRecord, CommandError> {
    let bytes = fs::read(source).map_err(|e| CommandError::io("Lecture impossible", source, &e))?;
    let dir = camp_files::validation_dir(root, version)?;
    let mut loaded = camp_files::load(root, version)?;
    let latest = loaded.validation.decisions.iter().map(|d| d.number).max();
    if latest.is_some_and(|n| n > number) {
        return Err(invalid(
            "Une décision plus récente a été prononcée : rattachez le PV signé à celle-ci.",
        ));
    }
    let record = loaded
        .validation
        .decisions
        .iter_mut()
        .find(|d| d.number == number)
        .ok_or_else(|| not_found("Cette décision n'existe plus."))?;
    let ext = source
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .filter(|e| !e.is_empty() && e.chars().all(|c| c.is_ascii_alphanumeric()))
        .unwrap_or_else(|| "pdf".to_owned());
    let file = format!("{PV_DIR}/{}-signe.{ext}", record.reference);
    write_bytes(&dir.join(&file), &bytes)?;
    record.signed = Some(Signed {
        file,
        original: source
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        date: now.to_owned(),
        author: super::author(),
    });
    let out = record.clone();
    camp_files::write_yaml(&dir.join(VALIDATION_FILE), &loaded.validation)?;
    if out.decision != DecisionKind::Refused {
        store::update(root, |products| {
            for p in &mut products.products {
                for v in &mut p.versions {
                    if v.id == version {
                        v.validated = today.to_owned();
                    }
                }
            }
            Ok(())
        })?;
    }
    Ok(out)
}
