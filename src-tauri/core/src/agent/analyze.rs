//! Analyse d'un échec (4.10-d ; R1, R3) : contexte envoyé (la requête telle qu'envoyée, déjà
//! masquée, la réponse sans ses cookies, les assertions en échec, l'opération du contrat,
//! l'historique), puis lecture de l'analyse. L'historique affiché est compté par le cœur, jamais
//! repris du modèle.

use serde::Serialize;
use serde_json::{Value, json};

use super::generate::ProposedAssertion;
use super::prompt::{OPERATORS, OperationContext};
use crate::error::{CommandError, CommandErrorKind};
use crate::history::HistoryEntry;
use crate::results::RequestResult;

/// Corps de réponse envoyé au plus, en caractères.
pub const MAX_BODY: usize = 8_000;
/// Envois de l'historique cités au plus.
pub const MAX_HISTORY: usize = 10;

/// En-têtes jamais envoyés (R1).
const HIDDEN_HEADERS: [&str; 4] = [
    "set-cookie",
    "cookie",
    "authorization",
    "proxy-authorization",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnalysisCategory"))]
#[serde(rename_all = "camelCase")]
pub enum Category {
    Product,
    Test,
    Environment,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnalysisConfidence"))]
#[serde(rename_all = "camelCase")]
pub enum Confidence {
    High,
    Medium,
    Low,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnalysisSuggestionKind"))]
#[serde(rename_all = "camelCase")]
pub enum SuggestionKind {
    Anomaly,
    FixAssertion,
    Rerun,
}

/// Action proposée par l'analyse.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnalysisSuggestion"))]
#[serde(rename_all = "camelCase")]
pub struct Suggestion {
    pub kind: SuggestionKind,
    pub label: String,
    /// Pour `fixAssertion` : l'assertion corrigée.
    pub assertion: Option<ProposedAssertion>,
}

/// L'analyse d'un échec (4.10-d).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Analysis {
    /// Requête analysée.
    pub path: String,
    pub category: Category,
    pub confidence: Confidence,
    pub title: String,
    pub explanation: String,
    pub expected: String,
    pub obtained: String,
    /// « réussi aux 6 envois précédents », compté par le cœur.
    pub history: String,
    pub suggestions: Vec<Suggestion>,
    /// Ce qui est parti chez Claude (R1).
    pub sent: String,
    pub model: String,
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

fn cut(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_owned();
    }
    let mut out: String = text.chars().take(max).collect();
    out.push_str("\n… (coupé)");
    out
}

/// Historique des envois précédents, le plus récent d'abord (`entries` : le plus ancien
/// d'abord, comme dans `history.rs`) ; l'envoi analysé (le dernier) n'en fait pas partie.
pub fn history_line(entries: &[HistoryEntry]) -> String {
    let previous: Vec<&HistoryEntry> = entries.iter().rev().skip(1).take(MAX_HISTORY).collect();
    if previous.is_empty() {
        return "aucun envoi précédent gardé".to_owned();
    }
    let passed_streak = previous.iter().take_while(|e| e.passed).count();
    let n = previous.len();
    if passed_streak == n {
        if n == 1 {
            "réussi à l'envoi précédent".to_owned()
        } else {
            format!("réussi aux {n} envois précédents")
        }
    } else if passed_streak == 0 {
        let failed = previous.iter().take_while(|e| !e.passed).count();
        if failed == 1 {
            "déjà en échec à l'envoi précédent".to_owned()
        } else {
            format!("déjà en échec aux {failed} envois précédents")
        }
    } else {
        format!("réussi aux {passed_streak} derniers envois, en échec avant")
    }
}

/// Contexte d'un échec envoyé à l'agent ; refusé s'il n'y a rien à analyser.
pub fn context(
    result: &RequestResult,
    name: &str,
    operation: Option<&OperationContext>,
    history: &[HistoryEntry],
) -> Result<String, CommandError> {
    let mut ctx = json!({ "étape": name });
    if let Some(outcome) = &result.outcome {
        let failed: Vec<Value> = outcome
            .assertions
            .iter()
            .filter(|a| !a.passed && !a.ignored)
            .map(|a| json!({ "cible": a.target, "message": a.message, "obtenu": a.actual }))
            .collect();
        if failed.is_empty() {
            return Err(invalid("Cette étape a réussi : rien à analyser."));
        }
        let expected: Vec<Value> = result
            .request
            .as_ref()
            .map(|r| {
                r.assertions
                    .iter()
                    .filter(|a| a.enabled)
                    .map(|a| json!({ "cible": a.target, "opérateur": a.operator, "valeur": a.value }))
                    .collect()
            })
            .unwrap_or_default();
        if let Some(sent) = &outcome.sent {
            ctx["requête"] = json!({
                "méthode": sent.method,
                "adresse": sent.url,
                "entêtes": sent.headers.iter()
                    .filter(|(n, _)| !HIDDEN_HEADERS.contains(&n.to_ascii_lowercase().as_str()))
                    .collect::<Vec<_>>(),
                "corps": sent.body.as_deref().map(|b| cut(b, MAX_BODY)),
            });
        }
        let response = &outcome.response;
        ctx["réponse"] = json!({
            "statut": response.status,
            "entêtes": response.headers.iter()
                .filter(|(n, _)| !HIDDEN_HEADERS.contains(&n.to_ascii_lowercase().as_str()))
                .collect::<Vec<_>>(),
            "corps": cut(&response.body, MAX_BODY),
            "duréeMs": response.total_ms,
        });
        ctx["assertionsÉcrites"] = Value::Array(expected);
        ctx["assertionsEnÉchec"] = Value::Array(failed);
    } else if let Some(error) = &result.error {
        ctx["erreur"] = json!(error);
    } else {
        return Err(invalid("Envoyez d'abord la requête : rien à analyser."));
    }
    if let Some(op) = operation {
        ctx["opérationDuContrat"] = json!(op);
    }
    let previous: Vec<Value> = history
        .iter()
        .rev()
        .skip(1)
        .take(MAX_HISTORY)
        .map(|e| json!({ "statut": e.status, "réussi": e.passed }))
        .collect();
    ctx["historique"] = json!({ "résumé": history_line(history), "envois": previous });
    Ok(format!(
        "Analyse cet échec.\n\n{}",
        serde_json::to_string_pretty(&ctx).unwrap_or_default()
    ))
}

/// Ce que dit la carte de ce qui est parti (R1).
pub fn sent_summary(operation: bool) -> String {
    let op = if operation {
        "l'opération du contrat, "
    } else {
        ""
    };
    format!(
        "Envoyé à Claude : l'étape, la requête et la réponse masquées, {op}l'historique de l'étape."
    )
}

fn text(v: &Value, key: &str) -> String {
    v[key].as_str().unwrap_or_default().trim().to_owned()
}

/// Lit l'analyse de l'agent (R3 : une catégorie inconnue est refusée).
pub fn read(
    reply: &Value,
    path: &str,
    history: String,
    sent: String,
    model: String,
) -> Result<Analysis, CommandError> {
    let bad =
        || invalid("La réponse de l'agent ne suit pas le format attendu : rien n'est proposé.");
    let category = match reply["category"].as_str() {
        Some("product") => Category::Product,
        Some("test") => Category::Test,
        Some("environment") => Category::Environment,
        _ => return Err(bad()),
    };
    let confidence = match reply["confidence"].as_str() {
        Some("high") => Confidence::High,
        Some("medium") => Confidence::Medium,
        Some("low") => Confidence::Low,
        _ => return Err(bad()),
    };
    let mut suggestions = Vec::new();
    for s in reply["suggestions"].as_array().into_iter().flatten() {
        let kind = match s["kind"].as_str() {
            Some("anomaly") => SuggestionKind::Anomaly,
            Some("fixAssertion") => SuggestionKind::FixAssertion,
            Some("rerun") => SuggestionKind::Rerun,
            _ => continue,
        };
        let assertion = (kind == SuggestionKind::FixAssertion)
            .then(|| ProposedAssertion {
                target: text(&s["assertion"], "target"),
                operator: text(&s["assertion"], "operator"),
                value: text(&s["assertion"], "value"),
            })
            .filter(|a| !a.target.is_empty() && OPERATORS.contains(&a.operator.as_str()));
        if kind == SuggestionKind::FixAssertion && assertion.is_none() {
            continue;
        }
        suggestions.push(Suggestion {
            kind,
            label: text(s, "label"),
            assertion,
        });
    }
    let title = text(reply, "title");
    let explanation = text(reply, "explanation");
    if explanation.is_empty() {
        return Err(bad());
    }
    Ok(Analysis {
        path: path.to_owned(),
        category,
        confidence,
        title,
        explanation,
        expected: text(reply, "expected"),
        obtained: text(reply, "obtained"),
        history,
        suggestions,
        sent,
        model,
    })
}
