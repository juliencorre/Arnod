//! Ce qui part chez Claude (pur) : consignes, contexte et schémas JSON des réponses (R1).
//! Le contexte ne porte que des noms de variables, jamais leurs valeurs ; ni secret, ni réponse
//! enregistrée pour une génération ; pour une analyse, la requête envoyée est déjà masquée.

use serde::Serialize;
use serde_json::{Value, json};

/// Opérateurs que l'agent peut proposer (sous-ensemble de `request::model::Operator`).
pub const OPERATORS: [&str; 7] = [
    "equals",
    "notEquals",
    "exists",
    "contains",
    "notContains",
    "lessThan",
    "greaterThan",
];

pub const METHODS: [&str; 5] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/// Une opération d'un contrat, telle qu'envoyée.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationContext {
    /// `POST /orders`.
    pub key: String,
    pub summary: String,
    pub parameters: Vec<String>,
    /// Exemple de corps tiré du contrat, vide sans corps.
    pub request_body: String,
    pub success_status: Option<u16>,
    pub responses: Vec<String>,
}

/// Un critère d'acceptation, tel qu'envoyé.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct CriterionContext {
    pub id: String,
    pub text: String,
}

const GENERATE_SYSTEM: &str = "Tu es l'agent d'Arnod, un outil de test d'API. Tu proposes des tests \
fonctionnels d'API en français. Un test est une suite d'étapes HTTP jouées dans l'ordre. Chaque \
étape : méthode, chemin relatif commençant par « / » (l'adresse du serveur est {{baseUrl}}), corps \
JSON en texte (vide sans corps), assertions et extractions. Une valeur extraite d'une étape se \
réutilise dans les suivantes en {{nom}} (par exemple /orders/{{order.id}}). Une assertion a une \
cible (status, body.chemin, headers.Nom), un opérateur et une valeur en texte (vide pour exists). \
Une extraction a un nom de variable et une source (body.chemin, headers.Nom). N'utilise que les \
variables d'environnement listées ; n'invente aucun secret. Propose des cas nominaux, des erreurs \
attendues par le contrat et des enchaînements utiles, sans doublon, au plus 4 tests par opération.";

const ANALYZE_SYSTEM: &str = "Tu es l'agent d'Arnod, un outil de test d'API. On te donne une étape \
de test en échec : la requête envoyée (secrets masqués), la réponse, les assertions en échec, \
l'opération du contrat quand elle existe et l'historique des envois. Classe la cause probable : \
« product » (le service ne respecte pas ce qui est attendu), « test » (le test attend autre chose \
que le comportement voulu) ou « environment » (réseau, données ou serveur indisponible). Réponds \
en français, en peu de phrases, sans inventer de faits absents du contexte. Propose les actions \
qui suivent : « anomaly » pour un défaut produit, « fixAssertion » avec l'assertion corrigée pour \
un défaut de test, « rerun » pour un problème d'environnement.";

fn string() -> Value {
    json!({ "type": "string" })
}

fn object(properties: Value) -> Value {
    let required: Vec<String> = properties
        .as_object()
        .map(|o| o.keys().cloned().collect())
        .unwrap_or_default();
    json!({
        "type": "object",
        "additionalProperties": false,
        "required": required,
        "properties": properties,
    })
}

fn assertion_schema() -> Value {
    object(json!({
        "target": string(),
        "operator": { "type": "string", "enum": OPERATORS },
        "value": string(),
    }))
}

/// Schéma de la réponse d'une génération.
pub fn generate_schema() -> Value {
    let step = object(json!({
        "name": string(),
        "method": { "type": "string", "enum": METHODS },
        "path": string(),
        "body": string(),
        "assertions": { "type": "array", "items": assertion_schema() },
        "extractions": { "type": "array", "items": object(json!({
            "name": string(),
            "source": string(),
        })) },
    }));
    let test = object(json!({
        "name": string(),
        "intent": string(),
        "kind": { "type": "string", "enum": ["nominal", "erreur", "enchaînement"] },
        "criterion": string(),
        "steps": { "type": "array", "items": step },
    }));
    object(json!({ "tests": { "type": "array", "items": test } }))
}

/// Schéma de la réponse d'une analyse.
pub fn analyze_schema() -> Value {
    let suggestion = object(json!({
        "kind": { "type": "string", "enum": ["anomaly", "fixAssertion", "rerun"] },
        "label": string(),
        "assertion": assertion_schema(),
    }));
    object(json!({
        "category": { "type": "string", "enum": ["product", "test", "environment"] },
        "confidence": { "type": "string", "enum": ["high", "medium", "low"] },
        "title": string(),
        "explanation": string(),
        "expected": string(),
        "obtained": string(),
        "suggestions": { "type": "array", "items": suggestion },
    }))
}

pub fn generate_system() -> String {
    GENERATE_SYSTEM.to_owned()
}

pub fn analyze_system() -> String {
    ANALYZE_SYSTEM.to_owned()
}

/// Demande pour les opérations d'un contrat (4.10-a).
pub fn contract_request(
    title: &str,
    operations: &[OperationContext],
    variables: &[String],
) -> String {
    let context = json!({
        "contrat": title,
        "opérations": operations,
        "variablesDisponibles": variables,
    });
    format!(
        "Propose des tests pour ces opérations du contrat. Laisse « criterion » vide.\n\n{}",
        serde_json::to_string_pretty(&context).unwrap_or_default()
    )
}

/// Demande pour les critères d'une exigence (4.10-c).
pub fn requirement_request(
    id: &str,
    title: &str,
    description: &str,
    criteria: &[CriterionContext],
    operations: &[OperationContext],
    variables: &[String],
) -> String {
    let context = json!({
        "exigence": { "id": id, "titre": title, "description": description },
        "critères": criteria,
        "opérations": operations,
        "variablesDisponibles": variables,
    });
    format!(
        "Propose au moins un test par critère d'acceptation ; « criterion » porte l'identifiant \
du critère couvert (C1, C2…).\n\n{}",
        serde_json::to_string_pretty(&context).unwrap_or_default()
    )
}

/// Contexte d'une opération d'un contrat : paramètres, exemple de corps, réponses.
pub fn operation_context(
    contract: &crate::contract::parse::Contract,
    operation: &crate::contract::parse::Operation,
) -> OperationContext {
    let parameters = contract
        .parameters(operation)
        .iter()
        .filter(|p| p.location != "body")
        .map(|p| {
            format!(
                "{} ({}{})",
                p.name,
                p.location,
                if p.required { ", obligatoire" } else { "" }
            )
        })
        .collect();
    let request_body = crate::contract::generate::request_for(contract, operation, "")
        .ok()
        .and_then(|r| {
            r.body
                .variants
                .get(r.body.selected)
                .map(|v| v.content.clone())
        })
        .unwrap_or_default();
    let responses = contract
        .responses(operation)
        .map(|r| {
            r.iter()
                .map(|(code, v)| {
                    let d = v["description"].as_str().unwrap_or_default();
                    if d.is_empty() {
                        code.clone()
                    } else {
                        format!("{code} : {d}")
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    OperationContext {
        key: operation.key.clone(),
        summary: operation.summary.clone().unwrap_or_default(),
        parameters,
        request_body,
        success_status: contract.success_status(operation),
        responses,
    }
}
