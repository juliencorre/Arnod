//! Propositions de tests de l'agent (4.10-b, 4.10-c ; R2, R3) : lues dans la réponse, vérifiées,
//! regroupées par opération ou par critère, puis écrites à « Créer » comme des tests du
//! référentiel. Une proposition invalide est signalée et jamais écrite.

use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use super::prompt::{METHODS, OPERATORS};
use crate::error::{CommandError, CommandErrorKind};
use crate::recette::products::Products;
use crate::request::model::{
    Assertion, Body, BodyKind, Extraction, Method, Operator, Origin, Pair, Request, Scalar,
};
use crate::tree::{self, CreatedTest};

/// Tests proposés au plus par génération.
pub const MAX_PROPOSALS: usize = 40;
/// Étapes au plus par test proposé.
pub const MAX_STEPS: usize = 10;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ProposedAssertion {
    pub target: String,
    pub operator: String,
    #[serde(default)]
    pub value: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ProposedExtraction {
    pub name: String,
    pub source: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ProposedStep {
    pub name: String,
    pub method: String,
    pub path: String,
    #[serde(default)]
    pub body: String,
    #[serde(default)]
    pub assertions: Vec<ProposedAssertion>,
    #[serde(default)]
    pub extractions: Vec<ProposedExtraction>,
}

/// Un test proposé, tel que montré (4.10-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Proposal {
    /// `P1`, `P2`…
    #[serde(default)]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub intent: String,
    /// « nominal », « erreur », « enchaînement ».
    #[serde(default)]
    pub kind: String,
    /// Critère couvert (`C1`), vide hors exigence.
    #[serde(default)]
    pub criterion: String,
    pub steps: Vec<ProposedStep>,
    /// « POST /orders → GET /orders/{id} ».
    #[serde(default)]
    pub route: String,
    /// « status = 201 · body.id existe ».
    #[serde(default)]
    pub checks: String,
    /// Pourquoi elle ne peut pas être créée (R2) ; absente si elle est valide.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub problem: Option<String>,
}

/// Groupe de propositions : une opération (`POST /orders`) ou un critère (`C1`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ProposalGroup {
    pub key: String,
    pub label: String,
    pub proposals: Vec<String>,
}

/// D'où vient une génération.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum GenerationSource {
    Contract { path: String, title: String },
    Requirement { id: String, title: String },
}

/// Une génération : gardée en mémoire jusqu'à « Créer » (Q3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Generation {
    pub id: Uuid,
    pub project: Uuid,
    pub source: GenerationSource,
    /// Dossier du référentiel où les tests sont créés (créé au besoin).
    pub folder: String,
    pub proposals: Vec<Proposal>,
    pub groups: Vec<ProposalGroup>,
    /// Modèle qui a répondu (« Claude Opus 5.5 »).
    pub model: String,
}

fn operator_label(op: &str) -> &'static str {
    match op {
        "equals" => "=",
        "notEquals" => "≠",
        "exists" => "existe",
        "contains" => "contient",
        "notContains" => "ne contient pas",
        "lessThan" => "<",
        _ => ">",
    }
}

/// `/orders/{{order.id}}` → `/orders/{id}` pour l'affichage.
pub fn display_path(path: &str) -> String {
    let mut out = String::new();
    let mut rest = path;
    while let Some(start) = rest.find("{{") {
        out.push_str(&rest[..start]);
        let after = &rest[start + 2..];
        let Some(end) = after.find("}}") else {
            out.push_str(&rest[start..]);
            return out;
        };
        let name = after[..end].rsplit('.').next().unwrap_or_default();
        out.push('{');
        out.push_str(name);
        out.push('}');
        rest = &after[end + 2..];
    }
    out.push_str(rest);
    out
}

fn check_step(step: &ProposedStep) -> Option<String> {
    if !METHODS.contains(&step.method.as_str()) {
        return Some(format!("méthode « {} » inconnue", step.method));
    }
    if !step.path.starts_with('/') {
        return Some(format!("chemin « {} » sans « / » en tête", step.path));
    }
    if step.name.trim().is_empty() {
        return Some("une étape n'a pas de nom".to_owned());
    }
    if let Some(a) = step
        .assertions
        .iter()
        .find(|a| !OPERATORS.contains(&a.operator.as_str()) || a.target.trim().is_empty())
    {
        return Some(format!(
            "assertion « {} {} » illisible",
            a.target, a.operator
        ));
    }
    if let Some(e) = step
        .extractions
        .iter()
        .find(|e| e.name.trim().is_empty() || e.source.trim().is_empty())
    {
        return Some(format!("extraction « {} » incomplète", e.name));
    }
    if !step.body.trim().is_empty() && serde_json::from_str::<Value>(&step.body).is_err() {
        return Some(format!("le corps de « {} » n'est pas du JSON", step.name));
    }
    None
}

fn finish(mut p: Proposal, index: usize) -> Proposal {
    p.id = format!("P{}", index + 1);
    p.route = p
        .steps
        .iter()
        .map(|s| format!("{} {}", s.method, display_path(&s.path)))
        .collect::<Vec<_>>()
        .join(" → ");
    p.checks = p
        .steps
        .first()
        .map(|s| {
            s.assertions
                .iter()
                .map(|a| {
                    if a.operator == "exists" {
                        format!("{} existe", a.target)
                    } else {
                        format!("{} {} {}", a.target, operator_label(&a.operator), a.value)
                    }
                })
                .collect::<Vec<_>>()
                .join(" · ")
        })
        .unwrap_or_default();
    p.problem = if p.name.trim().is_empty() {
        Some("le test n'a pas de nom".to_owned())
    } else if p.steps.is_empty() {
        Some("le test n'a pas d'étape".to_owned())
    } else if p.steps.len() > MAX_STEPS {
        Some(format!("plus de {MAX_STEPS} étapes"))
    } else {
        p.steps.iter().find_map(check_step)
    };
    p
}

/// Lit les propositions de la réponse de l'agent (R3 : un JSON hors schéma est refusé).
pub fn read(reply: &Value) -> Result<Vec<Proposal>, CommandError> {
    let tests = reply["tests"].as_array().ok_or_else(|| {
        CommandError::new(
            CommandErrorKind::InvalidRequest,
            "La réponse de l'agent ne suit pas le format attendu : rien n'est proposé.",
        )
    })?;
    let mut out = Vec::new();
    for (index, test) in tests.iter().take(MAX_PROPOSALS).enumerate() {
        let proposal: Proposal = serde_json::from_value(test.clone()).map_err(|_| {
            CommandError::new(
                CommandErrorKind::InvalidRequest,
                "La réponse de l'agent ne suit pas le format attendu : rien n'est proposé.",
            )
        })?;
        out.push(finish(proposal, index));
    }
    if out.is_empty() {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "L'agent n'a proposé aucun test.",
        ));
    }
    Ok(out)
}

/// `POST /orders/{{order.id}}` vise l'opération `POST /orders/{id}` : un segment variable du
/// contrat vaut tout segment.
pub fn matches_operation(method: &str, path: &str, key: &str) -> bool {
    let Some((m, p)) = key.split_once(' ') else {
        return false;
    };
    if !m.eq_ignore_ascii_case(method) {
        return false;
    }
    let path = path.split('?').next().unwrap_or_default();
    let ours: Vec<&str> = path.trim_matches('/').split('/').collect();
    let theirs: Vec<&str> = p.trim_matches('/').split('/').collect();
    ours.len() == theirs.len()
        && ours
            .iter()
            .zip(&theirs)
            .all(|(a, b)| a == b || (b.starts_with('{') && b.ends_with('}')))
}

/// Regroupe par opération (de la première étape), dans l'ordre des opérations données ; une
/// proposition qui n'en vise aucune va dans « Autres ».
pub fn by_operation(proposals: &[Proposal], operations: &[(String, String)]) -> Vec<ProposalGroup> {
    let mut groups: Vec<ProposalGroup> = operations
        .iter()
        .map(|(key, label)| ProposalGroup {
            key: key.clone(),
            label: label.clone(),
            proposals: Vec::new(),
        })
        .collect();
    let mut others = Vec::new();
    for p in proposals {
        let first = p.steps.first();
        let group = first.and_then(|s| {
            groups
                .iter_mut()
                .find(|g| matches_operation(&s.method, &s.path, &g.key))
        });
        match group {
            Some(g) => g.proposals.push(p.id.clone()),
            None => others.push(p.id.clone()),
        }
    }
    groups.retain(|g| !g.proposals.is_empty());
    if !others.is_empty() {
        groups.push(ProposalGroup {
            key: String::new(),
            label: "Autres".to_owned(),
            proposals: others,
        });
    }
    groups
}

/// Regroupe par critère, dans l'ordre des critères ; un critère inconnu va dans « Autres ».
pub fn by_criterion(proposals: &[Proposal], criteria: &[(String, String)]) -> Vec<ProposalGroup> {
    let mut groups: Vec<ProposalGroup> = criteria
        .iter()
        .map(|(id, text)| ProposalGroup {
            key: id.clone(),
            label: text.clone(),
            proposals: Vec::new(),
        })
        .collect();
    let mut others = Vec::new();
    for p in proposals {
        match groups.iter_mut().find(|g| g.key == p.criterion) {
            Some(g) => g.proposals.push(p.id.clone()),
            None => others.push(p.id.clone()),
        }
    }
    if !others.is_empty() {
        groups.push(ProposalGroup {
            key: String::new(),
            label: "Autres".to_owned(),
            proposals: others,
        });
    }
    groups
}

fn scalar(value: &str) -> Scalar {
    let v = value.trim();
    if let Ok(i) = v.parse::<i64>() {
        Scalar::Int(i)
    } else if let Ok(f) = v.parse::<f64>() {
        Scalar::Float(f)
    } else if v == "true" || v == "false" {
        Scalar::Bool(v == "true")
    } else {
        Scalar::Text(value.to_owned())
    }
}

fn operator(op: &str) -> Operator {
    serde_json::from_value(Value::String(op.to_owned())).unwrap_or(Operator::Equals)
}

/// Les requêtes d'une proposition valide (R2).
pub fn to_requests(p: &Proposal) -> Result<Vec<Request>, CommandError> {
    if let Some(problem) = &p.problem {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!("« {} » ne peut pas être créé : {problem}.", p.name),
        ));
    }
    Ok(p.steps
        .iter()
        .map(|s| {
            let mut r = Request::new(s.name.trim());
            r.method = Method::from_name(&s.method).unwrap_or(Method::Get);
            r.url = format!("{{{{baseUrl}}}}{}", s.path);
            if !s.body.trim().is_empty() {
                r.body = Body::raw(BodyKind::Json, s.body.clone());
                r.headers
                    .push(Pair::new("Content-Type", "application/json"));
            }
            r.assertions = s
                .assertions
                .iter()
                .map(|a| Assertion {
                    id: String::new(),
                    target: a.target.trim().to_owned(),
                    operator: operator(&a.operator),
                    value: (a.operator != "exists").then(|| scalar(&a.value)),
                    origin: Origin::default(),
                    enabled: true,
                })
                .collect();
            r.extractions = s
                .extractions
                .iter()
                .map(|e| Extraction {
                    name: e.name.trim().to_owned(),
                    source: e.source.trim().to_owned(),
                    enabled: true,
                    scope: Default::default(),
                })
                .collect();
            r
        })
        .collect())
}

/// Dossier proposé pour les tests d'un contrat : son titre sans « API » (« Commandes »).
pub fn folder_for_contract(title: &str) -> String {
    let t = title.trim();
    let t = t
        .strip_prefix("API ")
        .or_else(|| t.strip_prefix("Api "))
        .unwrap_or(t)
        .trim();
    let name = crate::contract::generate::safe_name(t, "Tests");
    if name.is_empty() {
        "Tests".to_owned()
    } else {
        name
    }
}

/// Le dossier `folder` (un seul niveau sous la racine accepté s'il manque) existe ou est créé.
fn ensure_folder(
    root: &Path,
    folder: &str,
    undo: &mut tree::undo::Undo,
) -> Result<(), CommandError> {
    if folder.is_empty() || tree::resolve(root, folder)?.is_dir() {
        return Ok(());
    }
    let (parent, name) = folder.rsplit_once('/').unwrap_or(("", folder));
    let created = tree::create_folder(root, parent, name)?;
    undo.created_dir(tree::resolve(root, &created)?);
    Ok(())
}

/// « Créer N tests » (R2) : écrit les propositions choisies dans `folder`. Pour une exigence,
/// chaque test porte `exig:<id>#<critère>` et la version métier de l'exigence (« Couvre »).
pub fn create(
    root: &Path,
    generation: &Generation,
    chosen: &[String],
    requirement: Option<(&str, &str)>,
    products: &Products,
    undo: &mut tree::undo::Undo,
) -> Result<Vec<CreatedTest>, CommandError> {
    let picked: Vec<&Proposal> = generation
        .proposals
        .iter()
        .filter(|p| chosen.contains(&p.id))
        .collect();
    if picked.is_empty() {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Cochez au moins une proposition.",
        ));
    }
    // Tout est vérifié avant la première écriture (R2).
    let mut all = Vec::new();
    for p in &picked {
        all.push((*p, to_requests(p)?));
    }
    ensure_folder(root, &generation.folder, undo)?;
    let mut created = Vec::new();
    for (p, requests) in all {
        let test = tree::create_test_from(root, &generation.folder, &p.name, requests)?;
        undo.created_dir(tree::resolve(root, &test.folder)?);
        if let Some((id, since)) = requirement {
            let mut tags = Vec::new();
            if products.version(since).is_some() {
                tags.push(format!("version:{since}"));
            }
            if p.criterion.is_empty() {
                tags.push(format!("exig:{id}"));
            } else {
                tags.push(format!("exig:{id}#{}", p.criterion));
            }
            tree::set_folder_tags_raw(root, &test.folder, &tags)?;
        }
        created.push(test);
    }
    Ok(created)
}

/// « C'est le test : attendre 200 » (4.10-d) : l'assertion corrigée remplace la première de même
/// cible, sinon elle s'ajoute. Rend `false` si la requête l'avait déjà telle quelle.
pub fn fix_assertion(request: &mut Request, fix: &ProposedAssertion) -> Result<bool, CommandError> {
    if !OPERATORS.contains(&fix.operator.as_str()) || fix.target.trim().is_empty() {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "L'assertion proposée est illisible : rien n'est changé.",
        ));
    }
    let wanted = Assertion {
        id: String::new(),
        target: fix.target.trim().to_owned(),
        operator: operator(&fix.operator),
        value: (fix.operator != "exists").then(|| scalar(&fix.value)),
        origin: Origin::default(),
        enabled: true,
    };
    match request
        .assertions
        .iter_mut()
        .find(|a| a.target == wanted.target)
    {
        Some(a) if a.operator == wanted.operator && a.value == wanted.value && a.enabled => {
            Ok(false)
        }
        Some(a) => {
            a.operator = wanted.operator;
            a.value = wanted.value;
            a.enabled = true;
            Ok(true)
        }
        None => {
            request.assertions.push(wanted);
            Ok(true)
        }
    }
}
