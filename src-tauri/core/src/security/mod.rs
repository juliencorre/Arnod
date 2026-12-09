//! Tests de sécurité (`docs/plan-v9.md`, lot C : SE1, SE2 ; R5, R6 ; écrans 3.6-a, 3.6-b).
//!
//! Des contrôles fermés tirés d'un contrat OpenAPI : accès sans jeton, jeton altéré, en-têtes
//! de sécurité, injections dans les champs texte, accès à la ressource d'un autre. Chaque
//! contrôle est une requête et une règle de lecture de la réponse (R6) : un constat est une
//! réponse lue, jamais une supposition. `plan` et `judge` sont purs ; `run` joue les contrôles
//! par l'établi ; le résultat est gardé sur le poste (`projects/<id>/securite/`, Q4).

pub mod run;
#[cfg(test)]
mod tests;

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::contract::generate as contract_generate;
use crate::contract::parse::{Contract, Operation, SpecKind};
use crate::report::doc::{Doc, Table};

/// Nombre de résultats gardés par projet (Q4).
pub const MAX_KEPT: usize = 20;

/// Charges utiles d'une injection, dans l'ordre d'envoi : SQL, script, chemin.
pub const PAYLOADS: [&str; 3] = [
    "' OR '1'='1",
    "<script>alert('arnod')</script>",
    "../../../../etc/passwd",
];

/// Jeton envoyé par le contrôle « Jeton invalide ou expiré ».
pub const BAD_TOKEN: &str = "arnod.jeton.altere";

/// Nature d'un contrôle (fermée).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "SecurityCheckKind"))]
#[serde(rename_all = "camelCase")]
pub enum CheckKind {
    NoAuth,
    BadToken,
    Headers,
    Injection,
    Idor,
}

impl CheckKind {
    pub const ALL: [Self; 5] = [
        Self::NoAuth,
        Self::BadToken,
        Self::Headers,
        Self::Injection,
        Self::Idor,
    ];

    pub fn label(self) -> &'static str {
        match self {
            Self::NoAuth => "Accès sans jeton",
            Self::BadToken => "Jeton invalide ou expiré",
            Self::Headers => "En-têtes de sécurité",
            Self::Injection => "Injections",
            Self::Idor => "Accès à la ressource d'un autre",
        }
    }

    /// Règle lue dans la réponse (3.6-a).
    pub fn rule(self) -> &'static str {
        match self {
            Self::NoAuth => "chaque opération protégée doit répondre 401 ou 403",
            Self::BadToken => "un jeton altéré doit être refusé",
            Self::Headers => "HSTS, X-Content-Type-Options, CORS sans « * » avec cookies",
            Self::Injection => {
                "SQL, script et chemin dans les champs texte : jamais de 500 ni de reflet"
            }
            Self::Idor => "un identifiant voisin doit être refusé (404 ou 403)",
        }
    }
}

/// Gravité d'un constat.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "SecuritySeverity"))]
#[serde(rename_all = "camelCase")]
pub enum Severity {
    High,
    Medium,
}

impl Severity {
    pub fn label(self) -> &'static str {
        match self {
            Self::High => "Haute",
            Self::Medium => "Moyenne",
        }
    }
}

/// Issue d'un contrôle : réussi, constat, ou non joué (erreur d'envoi).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "SecurityMark"))]
#[serde(rename_all = "camelCase")]
pub enum Mark {
    Passed,
    Failed,
    Error,
}

/// Une nature de contrôles proposée pour le contrat (3.6-a).
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "SecurityKindPlan"))]
#[serde(rename_all = "camelCase")]
pub struct KindPlan {
    pub kind: CheckKind,
    pub label: String,
    pub rule: String,
    pub count: usize,
}

/// Contrôles proposés pour un contrat (3.6-a).
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "SecurityPlan"))]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub contract: String,
    pub title: String,
    pub environment: String,
    pub protected: bool,
    pub kinds: Vec<KindPlan>,
    pub total: usize,
    /// Pourquoi rien n'est proposé (contrat WSDL, aucune opération), en français.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub refused: Option<String>,
    /// Dernier résultat gardé pour ce contrat.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub last: Option<Report>,
}

/// Échange d'un contrôle, en texte (3.6-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "SecurityExchange"))]
#[serde(rename_all = "camelCase")]
pub struct Exchange {
    pub title: String,
    pub request: String,
    pub response: String,
}

/// Résultat d'une nature de contrôles (une ligne de 3.6-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "SecurityResult"))]
#[serde(rename_all = "camelCase")]
pub struct KindResult {
    pub kind: CheckKind,
    pub label: String,
    /// `POST /orders`, « toutes », « 4 opérations », « 6 champs ».
    pub target: String,
    pub mark: Mark,
    pub detail: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub severity: Option<Severity>,
    /// Opération du constat (clé du contrat), pour « Créer une anomalie ».
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub operation: Option<String>,
    pub count: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub exchange: Option<Exchange>,
}

/// Résultat des contrôles d'un contrat (3.6-b), gardé sur le poste.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "SecurityReport"))]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub id: Uuid,
    pub contract: String,
    pub title: String,
    pub environment: String,
    /// Fin des contrôles, en ms depuis l'époque Unix.
    pub at: u64,
    pub duration_ms: u64,
    pub results: Vec<KindResult>,
    /// Natures en constat.
    pub failed: usize,
    /// Contrôles joués.
    pub total: usize,
    /// Données créées puis supprimées par les contrôles (R5).
    pub cleaned: usize,
}

/// Un contrôle à jouer : une opération, et le champ visé pour une injection.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Probe {
    pub kind: CheckKind,
    pub operation: String,
    /// Injection : champ du corps (`body.nom`) ou paramètre de requête (`query.nom`).
    pub field: Option<String>,
}

/// Ce qu'un contrôle a lu dans une réponse.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Verdict {
    pub mark: Mark,
    pub detail: String,
    pub severity: Option<Severity>,
}

impl Verdict {
    fn passed(detail: impl Into<String>) -> Self {
        Self {
            mark: Mark::Passed,
            detail: detail.into(),
            severity: None,
        }
    }

    fn failed(detail: impl Into<String>, severity: Severity) -> Self {
        Self {
            mark: Mark::Failed,
            detail: detail.into(),
            severity: Some(severity),
        }
    }

    pub fn error(detail: impl Into<String>) -> Self {
        Self {
            mark: Mark::Error,
            detail: detail.into(),
            severity: None,
        }
    }
}

/// Réponse lue par un contrôle.
#[derive(Debug, Clone, Default)]
pub struct Seen<'a> {
    pub status: u16,
    pub headers: &'a [(String, String)],
    pub body: &'a str,
    /// L'adresse envoyée est en `https`.
    pub https: bool,
}

impl Seen<'_> {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(n, _)| n.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.as_str())
    }
}

/// L'opération demande-t-elle une authentification ? `security` de l'opération, sinon celle
/// du document ; une liste vide ou `{}` ouvre l'opération.
pub fn secured(contract: &Contract, operation: &Operation) -> Option<bool> {
    let declared = contract
        .operation_value(operation)
        .and_then(|o| o.get("security"))
        .or_else(|| contract.doc.get("security"))?;
    let list = declared.as_array()?;
    Some(
        !list.is_empty()
            && list
                .iter()
                .all(|r| r.as_object().is_some_and(|o| !o.is_empty())),
    )
}

/// Opérations jouables (méthode prise en charge, pas de référence externe).
fn playable(contract: &Contract) -> impl Iterator<Item = &Operation> {
    contract
        .operations
        .iter()
        .filter(|o| contract_generate::supported(o) && !o.external_refs)
}

/// Opérations protégées : celles que le contrat protège ; s'il ne dit rien et que le projet
/// s'authentifie (`project_auth`), toutes.
fn protected_ops(contract: &Contract, project_auth: bool) -> Vec<&Operation> {
    let any_declared = playable(contract).any(|o| secured(contract, o).is_some());
    playable(contract)
        .filter(|o| match secured(contract, o) {
            Some(value) => value,
            None => !any_declared && project_auth,
        })
        .collect()
}

/// Champs texte d'un corps JSON d'exemple, au premier niveau.
pub fn text_fields(body: &str) -> Vec<String> {
    serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| v.as_object().cloned())
        .map(|o| {
            o.iter()
                .filter(|(_, v)| v.is_string())
                .map(|(k, _)| k.clone())
                .collect()
        })
        .unwrap_or_default()
}

/// Paramètres de requête de type texte d'une opération.
fn text_queries(contract: &Contract, operation: &Operation) -> Vec<String> {
    contract
        .parameters(operation)
        .iter()
        .filter(|p| p.location == "query")
        .filter(|p| {
            let kind = p
                .value
                .pointer("/schema/type")
                .or_else(|| p.value.get("type"))
                .and_then(Value::as_str);
            kind.is_none_or(|k| k == "string")
        })
        .map(|p| p.name.clone())
        .collect()
}

/// Corps d'exemple de l'opération, tel que la requête créée le porterait.
fn sample_body(contract: &Contract, operation: &Operation) -> String {
    contract_generate::request_for(contract, operation, "")
        .ok()
        .and_then(|r| r.body.variants.into_iter().next())
        .map(|v| v.content)
        .unwrap_or_default()
}

/// Paramètres de chemin d'une opération (`{id}`).
pub fn path_params(path: &str) -> Vec<String> {
    path.split('/')
        .filter_map(|s| s.strip_prefix('{')?.strip_suffix('}'))
        .map(str::to_owned)
        .collect()
}

/// Contrôles tirés du contrat (SE1), dans l'ordre des natures puis des opérations.
pub fn plan(contract: &Contract, project_auth: bool) -> Vec<Probe> {
    if contract.kind == SpecKind::Wsdl {
        return Vec::new();
    }
    let mut probes = Vec::new();
    let protected = protected_ops(contract, project_auth);
    for kind in [CheckKind::NoAuth, CheckKind::BadToken] {
        probes.extend(protected.iter().map(|o| Probe {
            kind,
            operation: o.key.clone(),
            field: None,
        }));
    }
    let reads: Vec<&Operation> = playable(contract).filter(|o| o.method == "GET").collect();
    probes.extend(reads.iter().map(|o| Probe {
        kind: CheckKind::Headers,
        operation: o.key.clone(),
        field: None,
    }));
    for operation in playable(contract) {
        if matches!(operation.method.as_str(), "POST" | "PUT" | "PATCH") {
            for field in text_fields(&sample_body(contract, operation)) {
                probes.push(Probe {
                    kind: CheckKind::Injection,
                    operation: operation.key.clone(),
                    field: Some(format!("body.{field}")),
                });
            }
        }
        for name in text_queries(contract, operation) {
            probes.push(Probe {
                kind: CheckKind::Injection,
                operation: operation.key.clone(),
                field: Some(format!("query.{name}")),
            });
        }
    }
    probes.extend(
        reads
            .iter()
            .filter(|o| !path_params(&o.path).is_empty())
            .map(|o| Probe {
                kind: CheckKind::Idor,
                operation: o.key.clone(),
                field: None,
            }),
    );
    probes
}

/// Natures proposées et leur nombre de contrôles (3.6-a) ; une nature sans contrôle n'est pas
/// proposée.
pub fn kinds(probes: &[Probe]) -> Vec<KindPlan> {
    CheckKind::ALL
        .iter()
        .filter_map(|&kind| {
            let count = probes.iter().filter(|p| p.kind == kind).count();
            (count > 0).then(|| KindPlan {
                kind,
                label: kind.label().to_owned(),
                rule: kind.rule().to_owned(),
                count,
            })
        })
        .collect()
}

/// Identifiant voisin d'un identifiant d'exemple : nombre suivant, sinon dernier chiffre
/// changé, sinon un caractère ajouté.
pub fn neighbour(id: &str) -> String {
    if let Ok(n) = id.parse::<u64>() {
        return (n + 1).to_string();
    }
    let mut chars: Vec<char> = id.chars().collect();
    if let Some(last) = chars.last_mut()
        && let Some(d) = last.to_digit(10)
    {
        *last = char::from_digit((d + 1) % 10, 10).unwrap_or('0');
        return chars.into_iter().collect();
    }
    format!("{id}2")
}

fn is_success(status: u16) -> bool {
    (200..300).contains(&status)
}

/// Lit la réponse d'un contrôle (R6). `sent` : la valeur injectée, ou l'identifiant voisin.
pub fn judge(kind: CheckKind, seen: &Seen<'_>, sent: Option<&str>) -> Verdict {
    let status = seen.status;
    match kind {
        CheckKind::NoAuth if is_success(status) => {
            Verdict::failed(format!("{status} sans Authorization"), Severity::High)
        }
        CheckKind::BadToken if is_success(status) => {
            Verdict::failed(format!("{status} avec un jeton altéré"), Severity::High)
        }
        CheckKind::NoAuth | CheckKind::BadToken => Verdict::passed(status.to_string()),
        CheckKind::Headers => {
            let mut missing = Vec::new();
            if seen.https && seen.header("strict-transport-security").is_none() {
                missing.push("Strict-Transport-Security absent".to_owned());
            }
            if !seen
                .header("x-content-type-options")
                .is_some_and(|v| v.trim().eq_ignore_ascii_case("nosniff"))
            {
                missing.push("X-Content-Type-Options absent".to_owned());
            }
            let any_origin = seen
                .header("access-control-allow-origin")
                .is_some_and(|v| v.trim() == "*");
            let credentials = seen
                .header("access-control-allow-credentials")
                .is_some_and(|v| v.trim().eq_ignore_ascii_case("true"));
            if any_origin && credentials {
                missing.push("CORS « * » avec cookies".to_owned());
            }
            if missing.is_empty() {
                Verdict::passed("présents")
            } else {
                Verdict::failed(missing.join(", "), Severity::Medium)
            }
        }
        CheckKind::Injection => {
            if status >= 500 {
                return Verdict::failed(
                    format!("{status} : le serveur n'a pas su lire la valeur"),
                    Severity::High,
                );
            }
            let json = seen
                .header("content-type")
                .is_some_and(|v| v.to_ascii_lowercase().contains("json"));
            let reflected = sent.is_some_and(|v| v.contains('<') && seen.body.contains(v));
            if reflected && !json {
                return Verdict::failed(
                    format!("{status} : la valeur revient telle quelle"),
                    Severity::Medium,
                );
            }
            Verdict::passed(format!("{status} sans reflet de la valeur"))
        }
        CheckKind::Idor if is_success(status) => Verdict::failed(
            format!(
                "{status} pour l'identifiant voisin « {} »",
                sent.unwrap_or("?")
            ),
            Severity::High,
        ),
        CheckKind::Idor => Verdict::passed(status.to_string()),
    }
}

/// Résultat d'un contrôle joué.
#[derive(Debug, Clone)]
pub struct Played {
    pub probe: Probe,
    pub verdict: Verdict,
    pub exchange: Option<Exchange>,
}

/// Une ligne par nature (3.6-b) : la première en constat, sinon la première en erreur, sinon un
/// résumé de ce qui a été lu.
pub fn summarize(kind: CheckKind, played: &[Played]) -> Option<KindResult> {
    let mine: Vec<&Played> = played.iter().filter(|p| p.probe.kind == kind).collect();
    let first = *mine.first()?;
    let count = mine.len();
    let pick = mine
        .iter()
        .find(|p| p.verdict.mark == Mark::Failed)
        .or_else(|| mine.iter().find(|p| p.verdict.mark == Mark::Error))
        .copied();
    let plural = |n: usize, one: &str, many: &str| {
        if n == 1 {
            format!("1 {one}")
        } else {
            format!("{n} {many}")
        }
    };
    let many_target = || match kind {
        CheckKind::Headers => "toutes".to_owned(),
        CheckKind::Injection => plural(count, "champ", "champs"),
        _ if count == 1 => first.probe.operation.clone(),
        _ => plural(count, "opération", "opérations"),
    };
    if let Some(p) = pick {
        let target = if kind == CheckKind::Headers {
            "toutes".to_owned()
        } else {
            p.probe.operation.clone()
        };
        let detail = match (kind, &p.probe.field) {
            (CheckKind::Injection, Some(field)) => {
                format!("{} ({})", p.verdict.detail, field_name(field))
            }
            _ => p.verdict.detail.clone(),
        };
        return Some(KindResult {
            kind,
            label: kind.label().to_owned(),
            target,
            mark: p.verdict.mark,
            detail,
            severity: p.verdict.severity,
            operation: Some(p.probe.operation.clone()),
            count,
            exchange: p.exchange.clone(),
        });
    }
    let statuses: Vec<&str> = mine.iter().map(|p| p.verdict.detail.as_str()).collect();
    let detail = match kind {
        CheckKind::NoAuth | CheckKind::BadToken | CheckKind::Idor => {
            let mut distinct: Vec<&str> = statuses.clone();
            distinct.sort_unstable();
            distinct.dedup();
            match (distinct.as_slice(), count) {
                ([one], 1) => (*one).to_owned(),
                ([one], _) => format!("{one} à chaque fois"),
                (many, _) => format!("refusé à chaque fois ({})", many.join(", ")),
            }
        }
        CheckKind::Headers => "en-têtes présents".to_owned(),
        CheckKind::Injection => {
            let mut distinct: Vec<String> = statuses
                .iter()
                .map(|s| s.split(' ').next().unwrap_or("").to_owned())
                .collect();
            distinct.sort_unstable();
            distinct.dedup();
            format!("{} sans reflet de la valeur", distinct.join(", "))
        }
    };
    Some(KindResult {
        kind,
        label: kind.label().to_owned(),
        target: many_target(),
        mark: Mark::Passed,
        detail,
        severity: None,
        operation: None,
        count,
        exchange: first.exchange.clone(),
    })
}

/// `body.nom` → « nom ».
pub fn field_name(field: &str) -> &str {
    field.split_once('.').map_or(field, |(_, n)| n)
}

/// Lignes du résultat : constats d'abord (gravité haute en tête), puis erreurs, puis réussites.
pub fn results(played: &[Played]) -> Vec<KindResult> {
    let mut list: Vec<KindResult> = CheckKind::ALL
        .iter()
        .filter_map(|&k| summarize(k, played))
        .collect();
    let rank = |r: &KindResult| match (r.mark, r.severity) {
        (Mark::Failed, Some(Severity::High)) => 0,
        (Mark::Failed, _) => 1,
        (Mark::Error, _) => 2,
        (Mark::Passed, _) => 3,
    };
    list.sort_by_key(rank);
    list
}

/// Dossier des résultats d'un projet, sur le poste (Q4).
pub fn dir(data_dir: &Path, project: Uuid) -> PathBuf {
    crate::local::project_dir(data_dir, project).join("securite")
}

/// Garde `report` et oublie les plus anciens au-delà de `MAX_KEPT`.
pub fn save(data_dir: &Path, project: Uuid, report: &Report) -> std::io::Result<()> {
    let dir = dir(data_dir, project);
    std::fs::create_dir_all(&dir)?;
    let name = format!("{:013}-{}.json", report.at, report.id);
    let text = serde_json::to_string_pretty(report).map_err(std::io::Error::other)?;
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

/// Résultats gardés, le plus récent d'abord ; un fichier illisible est ignoré.
pub fn list(data_dir: &Path, project: Uuid) -> Vec<Report> {
    let mut reports: Vec<Report> = files(&dir(data_dir, project))
        .iter()
        .filter_map(|p| std::fs::read_to_string(p).ok())
        .filter_map(|t| serde_json::from_str(&t).ok())
        .collect();
    reports.reverse();
    reports
}

/// Dernier résultat gardé pour le contrat `contract`.
pub fn last(data_dir: &Path, project: Uuid, contract: &str) -> Option<Report> {
    list(data_dir, project)
        .into_iter()
        .find(|r| r.contract == contract)
}

/// Résultat `id` gardé.
pub fn find(data_dir: &Path, project: Uuid, id: Uuid) -> Option<Report> {
    list(data_dir, project).into_iter().find(|r| r.id == id)
}

/// Document exporté (HTML ou PDF) d'un résultat.
pub fn export_doc(report: &Report, project: &str, stamp: &str) -> Doc {
    let rows = report
        .results
        .iter()
        .map(|r| {
            vec![
                match r.mark {
                    Mark::Passed => "Réussi".to_owned(),
                    Mark::Failed => "Constat".to_owned(),
                    Mark::Error => "Non joué".to_owned(),
                },
                r.label.clone(),
                r.target.clone(),
                r.detail.clone(),
                r.severity.map(|s| s.label().to_owned()).unwrap_or_default(),
            ]
        })
        .collect();
    let mut tables = vec![Table {
        title: "Résultats".to_owned(),
        note: String::new(),
        columns: [
            "Issue",
            "Contrôle",
            "Cible",
            "Lu dans la réponse",
            "Gravité",
        ]
        .map(str::to_owned)
        .to_vec(),
        rows,
    }];
    for r in report.results.iter().filter(|r| r.mark == Mark::Failed) {
        if let Some(exchange) = &r.exchange {
            tables.push(Table {
                title: format!("Échange · {}", exchange.title),
                note: String::new(),
                columns: vec!["Requête".to_owned(), "Réponse".to_owned()],
                rows: vec![vec![exchange.request.clone(), exchange.response.clone()]],
            });
        }
    }
    Doc {
        title: format!("Sécurité · {}", report.title),
        subtitle: format!("{project} · {} · {stamp}", report.environment),
        figures: vec![
            ("Constats".to_owned(), report.failed.to_string()),
            ("Contrôles".to_owned(), report.total.to_string()),
            (
                "Durée".to_owned(),
                format!("{:.1} s", report.duration_ms as f64 / 1000.0),
            ),
        ],
        tables,
        footer: "Contrôles de base d'Arnod : chaque constat est une réponse lue.".to_owned(),
    }
}

/// Nom proposé pour l'export.
pub fn export_name(report: &Report) -> String {
    contract_generate::safe_name(&format!("Sécurité {}", report.title), "Sécurité")
}
