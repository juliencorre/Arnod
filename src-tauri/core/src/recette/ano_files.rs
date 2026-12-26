//! Fichiers et vues des anomalies (`docs/plan-v7.md`, lot E1, R1, R5) :
//! `recette/anomalies/<produit>/<version>/<environnement>/ANO-NNNN.yml`, pièces jointes dans
//! `ANO-NNNN/` à côté. Un fichier illisible est signalé (`problems`) et jamais réécrit.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use super::anomalies::{
    self, Anomaly, AnomalyDraft, AnomalyStatus, FORMAT, ID_PREFIX, Origin, Severity,
};
use super::products::Products;
use super::{RECETTE_DIR, REQUIREMENT_TAG, store, versions};
use crate::error::{CommandError, CommandErrorKind};
use crate::opencollection::yaml;
use crate::request::assertions::AssertionResult;
use crate::request::model::{Operator, Request, Scalar};
use crate::results::RequestResult;
use crate::tree::{self, undo::Undo};

/// Dossier des anomalies, dans `recette/`.
pub const ANOMALIES_DIR: &str = "anomalies";

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

fn not_found(id: &str) -> CommandError {
    CommandError::new(
        CommandErrorKind::NotFound,
        format!("L'anomalie {id} n'existe plus."),
    )
}

pub fn anomalies_dir(root: &Path) -> PathBuf {
    root.join(RECETTE_DIR).join(ANOMALIES_DIR)
}

fn relative(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

/// Segment de dossier d'un identifiant ou d'un nom d'environnement : jamais un chemin.
fn segment(text: &str) -> String {
    let s = tree::slug(text);
    if s.is_empty() {
        "sans-nom".to_owned()
    } else {
        s
    }
}

fn read_yaml<T: DeserializeOwned>(root: &Path, path: &Path) -> Result<T, CommandError> {
    let value = yaml::read(path)?;
    let newer = value
        .get("format")
        .and_then(serde_json::Value::as_u64)
        .is_some_and(|f| f > u64::from(FORMAT));
    if newer {
        return Err(CommandError::new(
            CommandErrorKind::NewerVersion,
            format!(
                "{} a été écrit par une version plus récente d'Arnod.",
                relative(root, path)
            ),
        ));
    }
    serde_json::from_value(value).map_err(|error| {
        CommandError::new(
            CommandErrorKind::CorruptState,
            format!("{} est illisible : {error}.", relative(root, path)),
        )
    })
}

fn write_yaml<T: Serialize>(path: &Path, value: &T) -> Result<(), CommandError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| CommandError::io("Écriture impossible", parent, &e))?;
    }
    let value = serde_json::to_value(value)
        .map_err(|error| invalid(format!("Contenu illisible : {error}.")))?;
    yaml::write(path, &value)
}

/// Fichiers `ANO-*.yml` sous `recette/anomalies/`, à toute profondeur.
fn anomaly_files(root: &Path) -> Vec<PathBuf> {
    fn visit(dir: &Path, out: &mut Vec<PathBuf>) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries.filter_map(Result::ok) {
            let path = entry.path();
            if path.is_dir() {
                visit(&path, out);
            } else if path.extension().is_some_and(|x| x == "yml")
                && path
                    .file_stem()
                    .is_some_and(|s| s.to_string_lossy().starts_with(ID_PREFIX))
            {
                out.push(path);
            }
        }
    }
    let mut out = Vec::new();
    visit(&anomalies_dir(root), &mut out);
    out.sort();
    out
}

/// Anomalies lues (fichier et contenu) et fichiers illisibles.
struct Read {
    items: Vec<(PathBuf, Anomaly)>,
    problems: Vec<String>,
    /// Identifiants pris, illisibles compris (R5).
    taken: Vec<String>,
}

fn read_all(root: &Path) -> Read {
    let mut out = Read {
        items: Vec::new(),
        problems: Vec::new(),
        taken: Vec::new(),
    };
    for file in anomaly_files(root) {
        let stem = file
            .file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_default();
        out.taken.push(stem.clone());
        match read_yaml::<Anomaly>(root, &file) {
            Ok(a) if a.id == stem => out.items.push((file, a)),
            Ok(a) => out.problems.push(format!(
                "{} porte l'identifiant {} : renommez le fichier.",
                relative(root, &file),
                a.id
            )),
            Err(error) => out.problems.push(error.message),
        }
    }
    out
}

pub fn find(root: &Path, id: &str) -> Result<(PathBuf, Anomaly), CommandError> {
    let file = anomaly_files(root)
        .into_iter()
        .find(|f| f.file_stem().is_some_and(|s| s.to_string_lossy() == id))
        .ok_or_else(|| not_found(id))?;
    let a = read_yaml(root, &file)?;
    Ok((file, a))
}

/// Lit, change et écrit une anomalie ; un fichier illisible n'est jamais réécrit (R1).
pub fn update(
    root: &Path,
    id: &str,
    change: impl FnOnce(&mut Anomaly) -> Result<(), CommandError>,
) -> Result<Anomaly, CommandError> {
    let (file, mut a) = find(root, id)?;
    change(&mut a)?;
    a.format = FORMAT;
    write_yaml(&file, &a)?;
    Ok(a)
}

// --- Vues -----------------------------------------------------------------------------------

/// Une ligne du tableau des anomalies (6.4-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AnomalySummary {
    pub id: String,
    pub title: String,
    pub test: String,
    pub executed_at: String,
    pub created_at: String,
    pub severity: Severity,
    pub status: AnomalyStatus,
    pub product: String,
    pub version: String,
    pub environment: String,
    /// Test ou requête à rouvrir et à rejouer.
    pub request: String,
    pub test_path: Option<String>,
}

/// Un environnement d'une version, avec ses anomalies ouvertes (6.4-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AnomalyEnvCount {
    pub name: String,
    pub open: usize,
}

/// Une version d'un produit et ses anomalies (6.4-b, « anomalies par version »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AnomalyVersionCount {
    pub id: String,
    pub number: String,
    pub open: usize,
    pub closed: usize,
    pub environments: Vec<AnomalyEnvCount>,
}

/// Un produit et ses versions, du plus récent au plus ancien (6.4-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AnomalyProduct {
    pub id: String,
    pub name: String,
    pub versions: Vec<AnomalyVersionCount>,
}

/// Section « Anomalies » et tableau de 6.4-b.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AnomaliesView {
    pub products: Vec<AnomalyProduct>,
    pub anomalies: Vec<AnomalySummary>,
    /// Environnements du projet, dans l'ordre de la chaîne.
    pub environments: Vec<String>,
    pub problems: Vec<String>,
}

fn summary(a: &Anomaly) -> AnomalySummary {
    AnomalySummary {
        id: a.id.clone(),
        title: a.title.clone(),
        test: a.origin.name.clone(),
        executed_at: a.origin.executed_at.clone(),
        created_at: anomalies::created_at(a).to_owned(),
        severity: a.severity,
        status: a.status,
        product: a.product.clone(),
        version: a.version.clone(),
        environment: a.environment.clone(),
        request: a.origin.request.clone(),
        test_path: a.origin.test.clone(),
    }
}

/// Toutes les anomalies du projet, rangées par produit, version et environnement.
pub fn view(root: &Path, products: &Products) -> AnomaliesView {
    let read = read_all(root);
    let environments = super::camp_files::environments(root);
    let mut list: Vec<&Anomaly> = read.items.iter().map(|(_, a)| a).collect();
    // Les plus récentes d'abord.
    list.sort_by(|a, b| b.id.cmp(&a.id));
    let mut out_products = Vec::new();
    for p in &products.products {
        let mut versions = Vec::new();
        for v in p.versions.iter().rev() {
            let of: Vec<&&Anomaly> = list
                .iter()
                .filter(|a| a.product == p.id && a.version == v.id)
                .collect();
            let mut envs: Vec<String> = environments.clone();
            for a in &of {
                if !envs.contains(&a.environment) {
                    envs.push(a.environment.clone());
                }
            }
            versions.push(AnomalyVersionCount {
                id: v.id.clone(),
                number: v.number.clone(),
                open: of.iter().filter(|a| a.status.is_open()).count(),
                closed: of.iter().filter(|a| !a.status.is_open()).count(),
                environments: envs
                    .into_iter()
                    .map(|name| AnomalyEnvCount {
                        open: of
                            .iter()
                            .filter(|a| a.environment == name && a.status.is_open())
                            .count(),
                        name,
                    })
                    .collect(),
            });
        }
        out_products.push(AnomalyProduct {
            id: p.id.clone(),
            name: p.name.clone(),
            versions,
        });
    }
    AnomaliesView {
        products: out_products,
        anomalies: list.into_iter().map(summary).collect(),
        environments,
        problems: read.problems,
    }
}

/// Une anomalie, telle que 6.4-c la montre.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AnomalyView {
    pub anomaly: Anomaly,
    pub product_name: String,
    pub version_number: String,
    /// Intitulé de l'exigence d'origine, si elle existe encore.
    pub requirement_title: Option<String>,
    /// « Clôturer » est permis : rejeu réussi (R7).
    pub can_close: bool,
}

pub fn anomaly(root: &Path, products: &Products, id: &str) -> Result<AnomalyView, CommandError> {
    let (_, a) = find(root, id)?;
    Ok(with_names(root, products, a))
}

pub fn with_names(root: &Path, products: &Products, a: Anomaly) -> AnomalyView {
    let (product_name, version_number) = products.version(&a.version).map_or_else(
        || (a.product.clone(), a.version.clone()),
        |(p, v)| (p.name.clone(), v.number.clone()),
    );
    let requirement_title = a.origin.requirement.as_deref().and_then(|req| {
        super::req_files::find(root, req)
            .ok()
            .map(|e| e.requirement.title)
    });
    AnomalyView {
        can_close: anomalies::can_close(&a),
        anomaly: a,
        product_name,
        version_number,
        requirement_title,
    }
}

// --- Création -------------------------------------------------------------------------------

/// Une version proposée pour ranger l'anomalie (6.4-a, « Version »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AnomalyVersionChoice {
    pub product: String,
    pub version: String,
    /// « Boutique v3 ».
    pub label: String,
}

/// Une anomalie ouverte sur le même test et le même environnement (6.4-a bis).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct OpenAnomaly {
    pub id: String,
    pub title: String,
}

/// Où ranger l'anomalie d'un projet sans version (6.4-a) : le produit et la version à créer avec
/// elle, saisis dans la fenêtre.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct NewAnomalyPlace {
    /// Nom du produit ; vide quand le projet n'en a pas à proposer.
    pub product: String,
    /// Numéro ou libellé de la version : « v1 ».
    pub version: String,
}

/// Le brouillon prérempli d'une anomalie depuis un résultat en échec (6.4-a).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AnomalyProposal {
    pub draft: AnomalyDraft,
    pub versions: Vec<AnomalyVersionChoice>,
    /// Aucune version où la ranger : le produit et la version proposés à la place de la liste.
    pub new_place: Option<NewAnomalyPlace>,
    /// Pièces jointes qui seront rangées avec l'anomalie.
    pub attachments: Vec<String>,
    /// Déjà signalé : « Ajouter à ANO-… » remplace la création (6.4-a bis).
    pub existing: Option<OpenAnomaly>,
}

fn scalar_text(value: &Scalar) -> String {
    match value {
        Scalar::Bool(b) => b.to_string(),
        Scalar::Int(i) => i.to_string(),
        Scalar::Float(f) => f.to_string(),
        Scalar::Text(t) => t.clone(),
    }
}

fn operator_text(op: Operator) -> &'static str {
    match op {
        Operator::Equals => "=",
        Operator::NotEquals => "≠",
        Operator::Exists => "existe",
        Operator::Contains => "contient",
        Operator::NotContains => "ne contient pas",
        Operator::LessThan => "<",
        Operator::LessOrEqual => "≤",
        Operator::GreaterThan => ">",
        Operator::GreaterOrEqual => "≥",
        Operator::In => "parmi",
        Operator::NotIn => "hors de",
        Operator::Between => "entre",
        Operator::StartsWith => "commence par",
        Operator::EndsWith => "finit par",
        Operator::Length => "longueur",
        Operator::Matches => "correspond à",
        Operator::NotMatches => "ne correspond pas à",
        Operator::IsNull => "est nul",
        Operator::IsUndefined => "n'existe pas",
        Operator::IsEmpty => "est vide",
        Operator::IsNotEmpty => "n'est pas vide",
        Operator::IsTruthy => "est vrai",
        Operator::IsFalsy => "est faux",
        Operator::IsJson => "est du JSON",
        Operator::IsNumber => "est un nombre",
        Operator::IsText => "est un texte",
        Operator::IsBoolean => "est un booléen",
        Operator::IsArray => "est une liste",
    }
}

/// « headers.Location existe », « status = 201 ».
fn expected_line(request: Option<&Request>, id: &str, target: &str) -> String {
    let Some(assertion) = request.and_then(|r| r.assertions.iter().find(|a| a.id == id)) else {
        return target.to_owned();
    };
    let op = operator_text(assertion.operator);
    match &assertion.value {
        Some(v) => format!("{} {op} {}", assertion.target, scalar_text(v)),
        None => format!("{} {op}", assertion.target),
    }
}

/// « POST /orders » : ce qu'appelle une requête, sans son serveur.
pub(super) fn endpoint_of(request: &Request) -> String {
    format!("{} {}", request.method.as_str(), url_path(&request.url))
}

/// Chemin d'une adresse : `{{baseUrl}}/orders/{{id}}` → `/orders/{{id}}`.
fn url_path(url: &str) -> String {
    let rest = url
        .strip_prefix("{{")
        .and_then(|r| r.split_once("}}").map(|(_, rest)| rest))
        .or_else(|| {
            url.split_once("://")
                .map(|(_, rest)| rest.find('/').map_or("", |i| &rest[i..]))
        })
        .unwrap_or(url);
    let path = rest.split(['?', '#']).next().unwrap_or("");
    if path.is_empty() {
        "/".to_owned()
    } else {
        path.to_owned()
    }
}

fn parent(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(p, _)| p)
}

/// Test qui contient la requête, sa version métier et ses étiquettes.
fn test_of(root: &Path, request: &str) -> Option<versions::TestTag> {
    let folder = parent(request);
    versions::test_tags(root)
        .ok()?
        .into_iter()
        .find(|t| t.path == folder)
}

/// « 2026-11-06T10:05:12 » (UTC) depuis des millisecondes.
pub fn stamp_seconds(ms: u64) -> String {
    format!("{}:{:02}", super::campaigns::stamp(ms), (ms / 1000) % 60)
}

/// Versions proposées et version choisie : `tagged` (celle du test), sinon la version en cours la
/// plus récente, sinon la dernière.
fn version_choices(
    products: &Products,
    tagged: Option<String>,
) -> (Vec<AnomalyVersionChoice>, String, String) {
    let mut versions = Vec::new();
    for p in &products.products {
        for v in &p.versions {
            versions.push(AnomalyVersionChoice {
                product: p.id.clone(),
                version: v.id.clone(),
                label: format!("{} {}", p.name, v.number),
            });
        }
    }
    let chosen = tagged
        .and_then(|id| {
            products
                .version(&id)
                .map(|(p, v)| (p.id.clone(), v.id.clone()))
        })
        .or_else(|| {
            products.products.iter().find_map(|p| {
                p.versions
                    .iter()
                    .rev()
                    .find(|v| v.state == super::products::VersionState::InProgress)
                    .or_else(|| p.versions.last())
                    .map(|v| (p.id.clone(), v.id.clone()))
            })
        });
    let (product, version) = chosen.unwrap_or_default();
    (versions, product, version)
}

/// Le produit et la version proposés à un projet qui n'a aucune version : son premier produit,
/// s'il en a un, et « v1 ».
fn new_place(products: &Products) -> Option<NewAnomalyPlace> {
    if products.products.iter().any(|p| !p.versions.is_empty()) {
        return None;
    }
    Some(NewAnomalyPlace {
        product: products
            .products
            .first()
            .map(|p| p.name.clone())
            .unwrap_or_default(),
        version: "v1".to_owned(),
    })
}

/// V9 lot C (3.6-b) : brouillon d'une anomalie tirée d'un constat de sécurité ; elle n'a pas de
/// requête d'origine, son endpoint et son contrat la situent.
pub fn propose_finding(
    products: &Products,
    report: &crate::security::Report,
    finding: &crate::security::KindResult,
) -> AnomalyProposal {
    let (versions, product, version) = version_choices(products, None);
    let severity = match finding.severity {
        Some(crate::security::Severity::High) => Severity::Blocking,
        _ => Severity::Major,
    };
    AnomalyProposal {
        draft: AnomalyDraft {
            title: format!("{} : {}", finding.label, finding.detail),
            severity,
            assignee: String::new(),
            product,
            version,
            environment: report.environment.clone(),
            origin: Origin {
                request: String::new(),
                test: None,
                name: format!("Sécurité · {}", report.title),
                executed_at: stamp_seconds(report.at),
                endpoint: finding.operation.clone(),
                contract: Some(report.contract.clone()),
                requirement: None,
            },
            expected: vec![finding.kind.rule().to_owned()],
            obtained: vec![finding.detail.clone()],
        },
        versions,
        new_place: new_place(products),
        attachments: Vec::new(),
        existing: None,
    }
}

/// Assertions en échec d'un résultat : ce qu'une anomalie signale (AN1).
fn failed_checks(result: &RequestResult) -> Vec<&AssertionResult> {
    result.outcome.as_ref().map_or_else(Vec::new, |outcome| {
        outcome
            .assertions
            .iter()
            .filter(|a| !a.passed && !a.ignored)
            .collect()
    })
}

/// Une anomalie peut partir de ce résultat, reçu sur `environment`.
pub fn reportable(result: &RequestResult, environment: &str) -> bool {
    let sent = result.outcome.as_ref().and_then(|o| o.sent.as_ref());
    sent.is_some_and(|s| s.environment == environment) && !failed_checks(result).is_empty()
}

/// Ce que porte un résultat en échec, et le brouillon d'une anomalie (AN1, 6.4-a).
pub fn propose(
    root: &Path,
    products: &Products,
    result: &RequestResult,
) -> Result<AnomalyProposal, CommandError> {
    let Some(outcome) = result.outcome.as_ref() else {
        return Err(invalid(
            "Envoyez d'abord la requête : l'anomalie part d'un résultat en échec.",
        ));
    };
    let failed = failed_checks(result);
    if failed.is_empty() {
        return Err(invalid(
            "Ce résultat n'a pas d'assertion en échec : rien à signaler.",
        ));
    }
    let request = result.request.as_ref();
    let test = test_of(root, &result.path);
    let environment = outcome
        .sent
        .as_ref()
        .map(|s| s.environment.clone())
        .unwrap_or_default();

    let tagged = test.as_ref().and_then(|t| t.version.clone());
    let (versions, product, version) = version_choices(products, tagged);

    let requirement = test.as_ref().and_then(|t| {
        t.tags.iter().find_map(|tag| {
            tag.strip_prefix(REQUIREMENT_TAG)
                .map(|r| r.split('#').next().unwrap_or(r).to_owned())
        })
    });
    let contract = request.and_then(|r| {
        r.tags.iter().find_map(|t| {
            t.strip_prefix("contract:")
                .map(|c| c.split('#').next().unwrap_or(c).to_owned())
        })
    });
    let endpoint = outcome
        .sent
        .as_ref()
        .map(|s| format!("{} {}", s.method, url_path(&s.url)))
        .or_else(|| request.map(endpoint_of));
    let name = test
        .as_ref()
        .map(|t| t.name.clone())
        .or_else(|| request.map(|r| r.name.clone()))
        .unwrap_or_else(|| result.path.clone());

    let expected: Vec<String> = failed
        .iter()
        .map(|a| expected_line(request, &a.id, &a.target))
        .collect();
    let obtained: Vec<String> = failed
        .iter()
        .map(|a| match (&a.actual, &a.message) {
            (Some(actual), _) => format!("{} = {actual}", a.target),
            (None, Some(message)) => message.clone(),
            (None, None) => format!("{} absent", a.target),
        })
        .collect();
    let title = failed
        .first()
        .and_then(|a| a.message.clone())
        .map(|m| m.trim_end_matches('.').to_owned())
        .unwrap_or_default();
    let executed_at = result.received_at.map(stamp_seconds).unwrap_or_default();

    let test_path = test.as_ref().map(|t| t.path.clone());
    let existing = read_all(root)
        .items
        .into_iter()
        .map(|(_, a)| a)
        .filter(|a| a.status.is_open() && a.environment == environment)
        .filter(|a| match (&test_path, &a.origin.test) {
            (Some(t), Some(at)) => t == at,
            _ => a.origin.request == result.path,
        })
        .max_by(|a, b| a.id.cmp(&b.id))
        .map(|a| OpenAnomaly {
            id: a.id,
            title: a.title,
        });

    Ok(AnomalyProposal {
        draft: AnomalyDraft {
            title,
            severity: Severity::Major,
            assignee: String::new(),
            product,
            version,
            environment,
            origin: Origin {
                request: result.path.clone(),
                test: test_path,
                name,
                executed_at,
                endpoint,
                contract,
                requirement,
            },
            expected,
            obtained,
        },
        versions,
        new_place: new_place(products),
        attachments: attachment_names(request.is_some()),
        existing,
    })
}

fn attachment_names(with_request: bool) -> Vec<String> {
    let mut names = vec![
        "requete-envoyee.txt".to_owned(),
        "reponse-complete.txt".to_owned(),
        "chronologie.txt".to_owned(),
    ];
    if with_request {
        names.push("test.yml".to_owned());
    }
    names
}

/// Contenu des pièces jointes d'un résultat (6.4-a : « requête envoyée », « réponse complète »,
/// « chronologie », « test (YAML) »).
fn attachments(root: &Path, result: &RequestResult) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let Some(outcome) = result.outcome.as_ref() else {
        return out;
    };
    if let Some(sent) = &outcome.sent {
        let mut text = format!("{} {}\n", sent.method, sent.url);
        for (k, v) in &sent.headers {
            text.push_str(&format!("{k}: {v}\n"));
        }
        if let Some(body) = &sent.body {
            text.push('\n');
            text.push_str(body);
            text.push('\n');
        }
        out.push(("requete-envoyee.txt".to_owned(), text));
    }
    let r = &outcome.response;
    let mut text = format!("{} {}\n", r.status, r.status_text);
    for (k, v) in &r.headers {
        text.push_str(&format!("{k}: {v}\n"));
    }
    text.push('\n');
    text.push_str(&r.body);
    if r.truncated {
        text.push_str("\n[corps coupé à 5 Mo]");
    }
    out.push(("reponse-complete.txt".to_owned(), text));
    let t = &r.timeline;
    out.push((
        "chronologie.txt".to_owned(),
        format!(
            "DNS : {} ms\nConnexion et TLS : {} ms\nAttente du serveur : {} ms\nRéception : {} ms\nTotal : {} ms\n",
            t.dns_ms.unwrap_or(0),
            t.connect_ms.unwrap_or(0),
            t.server_ms,
            t.receive_ms,
            t.total_ms
        ),
    ));
    if let Ok(text) = fs::read_to_string(root.join(&result.path)) {
        out.push(("test.yml".to_owned(), text));
    }
    out
}

/// AN1 : crée l'anomalie (numéro attribué à l'écriture, R5) et range ses pièces jointes.
pub fn create(
    root: &Path,
    products: &Products,
    draft: AnomalyDraft,
    result: Option<&RequestResult>,
    by: &str,
    at: &str,
) -> Result<String, CommandError> {
    let (product, _) = products.version(&draft.version).ok_or_else(|| {
        invalid("Choisissez la version du produit où l'anomalie a été constatée.")
    })?;
    if product.id != draft.product {
        return Err(invalid("Cette version n'appartient pas à ce produit."));
    }
    let read = read_all(root);
    let id = anomalies::next_id(read.taken.iter().map(String::as_str));
    let mut a = anomalies::create(draft, id.clone(), by, at)?;
    let dir = anomalies_dir(root)
        .join(segment(&a.product))
        .join(segment(&a.version))
        .join(segment(&a.environment));
    if let Some(result) = result {
        let files = attachments(root, result);
        let folder = dir.join(&id);
        fs::create_dir_all(&folder)
            .map_err(|e| CommandError::io("Écriture impossible", &folder, &e))?;
        for (name, text) in &files {
            crate::contract::file::write_text(&folder.join(name), text)?;
        }
        a.attachments = files.into_iter().map(|(n, _)| n).collect();
    }
    write_yaml(&dir.join(format!("{id}.yml")), &a)?;
    Ok(id)
}

/// Crée l'anomalie d'un projet sans version avec le produit et la version saisis (6.4-a). Tout ou
/// rien : un refus laisse `recette/produits.yml` comme il était.
pub fn create_in_new_place(
    root: &Path,
    place: &NewAnomalyPlace,
    draft: AnomalyDraft,
    result: Option<&RequestResult>,
    by: &str,
    at: &str,
) -> Result<String, CommandError> {
    let file = store::path(root);
    let mut undo = Undo::default();
    match fs::read_to_string(&file) {
        Ok(text) => undo.restored(file, text),
        Err(_) => undo.created(file),
    }
    let contracts = store::project_contracts(root);
    let ((product, version), _) = store::update(root, |p| {
        p.ensure_version(&place.product, &place.version, &contracts)
    })?;
    let draft = AnomalyDraft {
        product,
        version,
        ..draft
    };
    let id = store::read(root).and_then(|p| create(root, &p, draft, result, by, at));
    if id.is_err() {
        undo.apply()?;
    }
    id
}

/// Une pièce jointe, en texte (« 📎 réponse complète »).
pub fn attachment(root: &Path, id: &str, name: &str) -> Result<String, CommandError> {
    let (file, a) = find(root, id)?;
    if !a.attachments.iter().any(|n| n == name) {
        return Err(CommandError::new(
            CommandErrorKind::NotFound,
            format!("{id} n'a pas de pièce jointe « {name} »."),
        ));
    }
    let path = file.with_extension("").join(name);
    fs::read_to_string(&path).map_err(|e| CommandError::io("Lecture impossible", &path, &e))
}

/// Ce que montre un rejeu : les assertions vérifiées ou toujours en échec.
pub fn replay_checks(results: &[(bool, String)]) -> Vec<String> {
    results
        .iter()
        .map(|(passed, text)| format!("{text} {}", if *passed { "✓" } else { "✕" }))
        .collect()
}

/// Anomalies par identifiant (pour la barre latérale : celles d'une requête).
pub fn open_by_request(root: &Path) -> BTreeMap<String, Vec<String>> {
    let mut out: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for (_, a) in read_all(root).items {
        if a.status.is_open() {
            out.entry(a.origin.request.clone()).or_default().push(a.id);
        }
    }
    out
}

/// Statut à poser (6.4-c, « Changer le statut ▾ »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AnomalyStatusChange {
    pub status: AnomalyStatus,
    #[serde(default)]
    pub comment: String,
}

/// Anomalies ouvertes d'une version sur un environnement (critères de sortie, V8 lot A, R1),
/// les plus récentes d'abord.
pub fn open_in(root: &Path, version: &str, environment: &str) -> Vec<Anomaly> {
    let mut out: Vec<Anomaly> = read_all(root)
        .items
        .into_iter()
        .map(|(_, a)| a)
        .filter(|a| a.version == version && a.environment == environment && a.status.is_open())
        .collect();
    out.sort_by(|a, b| b.id.cmp(&a.id));
    out
}

/// Anomalies ouvertes du projet, toutes versions (analyse d'impact, IM4).
pub fn open_all(root: &Path) -> Vec<Anomaly> {
    let mut out: Vec<Anomaly> = read_all(root)
        .items
        .into_iter()
        .map(|(_, a)| a)
        .filter(|a| a.status.is_open())
        .collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}

/// Anomalies d'une version métier, tous environnements (tableau de bord, 6.7).
pub fn in_version(root: &Path, version: &str) -> Vec<Anomaly> {
    let mut out: Vec<Anomaly> = read_all(root)
        .items
        .into_iter()
        .map(|(_, a)| a)
        .filter(|a| a.version == version)
        .collect();
    out.sort_by(|a, b| b.id.cmp(&a.id));
    out
}

/// Statut de chaque anomalie du projet (réserves d'une décision, 6.5-e).
pub fn statuses(root: &Path) -> BTreeMap<String, AnomalyStatus> {
    read_all(root)
        .items
        .into_iter()
        .map(|(_, a)| (a.id, a.status))
        .collect()
}
