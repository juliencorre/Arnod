//! Note de qualité d'un test (`docs/plan-v9.md`, lot B : NQ1, NQ2, règle R4 ; écrans 4.11-a et
//! 4.11-b). Barème fixe sur 100 points, calculé sur les fichiers du test sans l'exécuter : chaque
//! critère manqué nomme l'action qui le reprend.
//!
//! Le calcul (`score`) est pur : il reçoit les étapes requêtes du test, dans l'ordre, et les
//! opérations des contrats du projet. `test` et `folder` lisent le disque.

#[cfg(test)]
mod tests;

use std::path::Path;

use serde::Serialize;
use serde_json::Value;

use crate::contract::file as contract_file;
use crate::error::CommandError;
use crate::request::model::{BodyKind, Origin, ParamKind, Request};
use crate::tree::{self, TreeNode};

/// Critères du barème, dans l'ordre d'affichage.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "QualityCriterionId"))]
#[serde(rename_all = "camelCase")]
pub enum CriterionId {
    Status,
    Body,
    Contract,
    Data,
    Literals,
    Duration,
}

impl CriterionId {
    /// Points du critère : 100 au total.
    pub fn max(self) -> u8 {
        match self {
            Self::Status | Self::Body => 20,
            _ => 15,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Status => "Code HTTP vérifié à chaque étape",
            Self::Body => "Corps de la réponse vérifié",
            Self::Contract => "Conformité au contrat",
            Self::Data => "Données passées d'une étape à l'autre",
            Self::Literals => "Valeurs écrites en dur",
            Self::Duration => "Durée bornée",
        }
    }

    /// Mot court de la colonne « Qualité » d'un dossier (4.11-b).
    fn short(self) -> &'static str {
        match self {
            Self::Status => "code HTTP",
            Self::Body => "corps non vérifié",
            Self::Contract => "contrat",
            Self::Data => "données",
            Self::Literals => "valeurs en dur",
            Self::Duration => "durée",
        }
    }
}

/// ✓ atteint, ○ en partie, ✕ manqué.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "QualityMark"))]
#[serde(rename_all = "camelCase")]
pub enum Mark {
    Met,
    Partial,
    Missed,
}

/// Action qui reprend un critère (R4) : ouvrir l'étape `step` (sur une assertion ajoutée si
/// `assertion`), ou le contrat `contract`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "QualityAction"))]
#[serde(rename_all = "camelCase")]
pub struct Action {
    pub label: String,
    pub step: String,
    pub assertion: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub contract: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "QualityCriterion"))]
#[serde(rename_all = "camelCase")]
pub struct Criterion {
    pub id: CriterionId,
    pub label: String,
    /// Ce qui a été lu : « 2 / 2 étapes », « l'étape 2 n'appelle aucune opération ».
    pub detail: String,
    pub points: u8,
    pub max: u8,
    pub mark: Mark,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub action: Option<Action>,
}

/// Note d'un test (4.11-a).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "TestQuality"))]
#[serde(rename_all = "camelCase")]
pub struct TestQuality {
    pub path: String,
    pub name: String,
    pub score: u8,
    /// A à E.
    pub grade: String,
    pub criteria: Vec<Criterion>,
    /// Critères à reprendre, en mots courts (« contrat, valeurs en dur »), vide si aucun.
    pub lost: String,
}

/// Notes des tests d'un dossier (4.11-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "FolderQuality"))]
#[serde(rename_all = "camelCase")]
pub struct FolderQuality {
    pub path: String,
    pub tests: Vec<TestQuality>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub average: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub grade: Option<String>,
    /// Nombre de tests notés A, B, C, D et E.
    pub distribution: Vec<u32>,
}

/// Une étape requête du test : chemin du fichier et requête lue.
pub struct Step<'a> {
    pub path: &'a str,
    pub request: &'a Request,
}

/// Une opération d'un contrat du projet : `POST /orders` et le chemin du contrat.
pub struct Operation<'a> {
    pub key: &'a str,
    pub contract: &'a str,
}

/// A ≥ 85, B ≥ 65, C ≥ 45, D ≥ 25, sinon E.
pub fn grade(score: u8) -> &'static str {
    match score {
        85.. => "A",
        65..=84 => "B",
        45..=64 => "C",
        25..=44 => "D",
        _ => "E",
    }
}

fn is_status(target: &str) -> bool {
    matches!(target, "status" | "res.status")
}

fn is_body(target: &str) -> bool {
    target == "body"
        || target.starts_with("body.")
        || target.starts_with("body[")
        || target.starts_with("res.body")
        || crate::xml::xpath::is_xpath(target)
}

fn is_duration(target: &str) -> bool {
    matches!(target, "responseTime" | "res.responseTime")
}

fn plural(n: usize, word: &str) -> String {
    if n == 1 {
        format!("1 {word}")
    } else {
        format!("{n} {word}s")
    }
}

/// Valeurs écrites en dur d'une étape : textes du corps JSON et paramètres de la requête qui ne
/// sont pas des variables.
fn literals(request: &Request) -> Vec<String> {
    fn walk(value: &Value, out: &mut Vec<String>) {
        match value {
            Value::String(s) if !s.contains("{{") && !s.trim().is_empty() => out.push(s.clone()),
            Value::Array(items) => items.iter().for_each(|v| walk(v, out)),
            Value::Object(map) => map.values().for_each(|v| walk(v, out)),
            _ => {}
        }
    }
    let mut out = Vec::new();
    if request.body.kind == BodyKind::Json
        && let Ok(value) = serde_json::from_str::<Value>(request.body.content())
    {
        walk(&value, &mut out);
    }
    for pair in request
        .params
        .iter()
        .filter(|p| p.enabled && p.kind == ParamKind::Query)
    {
        if !pair.value.contains("{{") && !pair.value.trim().is_empty() {
            out.push(pair.value.clone());
        }
    }
    out
}

/// Texte d'une étape où une variable peut être relue.
fn uses(request: &Request, name: &str) -> bool {
    let needle = format!("{{{{{name}}}}}");
    request.url.contains(&needle)
        || request.body.content().contains(&needle)
        || request
            .headers
            .iter()
            .chain(request.params.iter())
            .any(|p| p.value.contains(&needle))
}

fn criterion(id: CriterionId, detail: String, points: u8, action: Option<Action>) -> Criterion {
    let max = id.max();
    let mark = if points >= max {
        Mark::Met
    } else if points > 0 {
        Mark::Partial
    } else {
        Mark::Missed
    };
    Criterion {
        id,
        label: id.label().to_owned(),
        detail,
        points,
        max,
        mark,
        action: if points >= max { None } else { action },
    }
}

fn open(label: &str, step: &str, assertion: bool) -> Option<Action> {
    Some(Action {
        label: label.to_owned(),
        step: step.to_owned(),
        assertion,
        contract: None,
    })
}

/// Part de `max` pour `n` étapes sur `total`, arrondie vers le bas.
fn share(max: u8, n: usize, total: usize) -> u8 {
    if total == 0 {
        return 0;
    }
    u8::try_from(usize::from(max) * n / total).unwrap_or(max)
}

/// Note d'un test d'après ses étapes requêtes (R4). `None` sans étape requête.
pub fn score(
    path: &str,
    name: &str,
    steps: &[Step<'_>],
    operations: &[Operation<'_>],
) -> Option<TestQuality> {
    let first = steps.first()?;
    let total = steps.len();
    let number = |i: usize| format!("l'étape {}", i + 1);
    let mut criteria = Vec::new();

    // Code HTTP vérifié à chaque étape.
    let without_status: Vec<usize> = (0..total)
        .filter(|&i| {
            !steps[i]
                .request
                .assertions
                .iter()
                .any(|a| a.enabled && is_status(&a.target))
        })
        .collect();
    let with = total - without_status.len();
    criteria.push(criterion(
        CriterionId::Status,
        format!("{with} / {}", plural(total, "étape")),
        share(CriterionId::Status.max(), with, total),
        without_status
            .first()
            .and_then(|&i| open("Vérifier le code HTTP", steps[i].path, true)),
    ));

    // Corps de la réponse vérifié.
    let body_counts: Vec<usize> = steps
        .iter()
        .map(|s| {
            s.request
                .assertions
                .iter()
                .filter(|a| a.enabled && is_body(&a.target))
                .count()
        })
        .collect();
    let assertions: usize = body_counts.iter().sum();
    let checked = body_counts.iter().filter(|&&n| n > 0).count();
    let detail = if assertions == 0 {
        "aucune assertion sur le corps".to_owned()
    } else {
        format!(
            "{} sur {}",
            plural(assertions, "assertion"),
            plural(checked, "étape")
        )
    };
    criteria.push(criterion(
        CriterionId::Body,
        detail,
        share(CriterionId::Body.max(), checked, total),
        body_counts
            .iter()
            .position(|&n| n == 0)
            .and_then(|i| open("Ajouter une assertion sur le corps", steps[i].path, true)),
    ));

    // Conformité au contrat : chaque étape appelle une opération d'un contrat du projet.
    let called: Vec<Option<&Operation<'_>>> = steps
        .iter()
        .map(|s| {
            let method = s.request.method.as_str();
            let path = crate::search::request_path(&s.request.url);
            operations.iter().find(|o| {
                o.key.split_once(' ').is_some_and(|(m, template)| {
                    m.eq_ignore_ascii_case(method) && crate::search::path_served(template, &path)
                })
            })
        })
        .collect();
    let linked = called.iter().filter(|o| o.is_some()).count();
    let missing = called.iter().position(Option::is_none);
    let detail = match missing {
        _ if operations.is_empty() => "aucun contrat dans le projet".to_owned(),
        None => format!("{linked} / {} d'un contrat", plural(total, "étape")),
        Some(i) => format!("{} n'appelle aucune opération d'un contrat", number(i)),
    };
    let action = match missing {
        _ if operations.is_empty() => None,
        None => None,
        Some(i) => {
            // Le contrat qui sert la même ressource, sinon le premier.
            let path = crate::search::request_path(&steps[i].request.url);
            let resource = crate::search::segments(&path)
                .into_iter()
                .find(|s| !crate::search::is_variable(s));
            let contract = operations
                .iter()
                .find(|o| {
                    o.key.split_once(' ').is_some_and(|(_, t)| {
                        resource
                            .as_ref()
                            .is_some_and(|r| crate::search::segments(t).contains(r))
                    })
                })
                .or_else(|| operations.first())
                .map(|o| o.contract.to_owned());
            Some(Action {
                label: "Voir le contrat".to_owned(),
                step: steps[i].path.to_owned(),
                assertion: false,
                contract,
            })
        }
    };
    criteria.push(criterion(
        CriterionId::Contract,
        detail,
        share(CriterionId::Contract.max(), linked, total),
        action,
    ));

    // Données passées d'une étape à l'autre.
    let (points, detail) = if total == 1 {
        (CriterionId::Data.max(), "une seule étape".to_owned())
    } else {
        let passed: Vec<String> = steps
            .iter()
            .enumerate()
            .flat_map(|(i, s)| {
                s.request
                    .extractions
                    .iter()
                    .filter(|e| e.enabled)
                    .filter(move |e| steps[i + 1..].iter().any(|n| uses(n.request, &e.name)))
                    .map(|e| e.name.clone())
            })
            .collect();
        match passed.first() {
            Some(name) => (CriterionId::Data.max(), format!("{name} extrait puis relu")),
            None => (0, "aucune valeur extraite puis relue".to_owned()),
        }
    };
    criteria.push(criterion(
        CriterionId::Data,
        detail,
        points,
        open("Extraire une valeur", first.path, false),
    ));

    // Valeurs écrites en dur.
    let found: Vec<(usize, String)> = steps
        .iter()
        .enumerate()
        .flat_map(|(i, s)| literals(s.request).into_iter().map(move |v| (i, v)))
        .collect();
    let detail = match found.len() {
        0 => "toutes les valeurs viennent de variables".to_owned(),
        n => {
            let shown: Vec<String> = found
                .iter()
                .take(2)
                .map(|(_, v)| format!("« {v} »"))
                .collect();
            let more = if n > 2 { ", …" } else { "" };
            format!("{} : {}{more}", plural(n, "valeur"), shown.join(", "))
        }
    };
    criteria.push(criterion(
        CriterionId::Literals,
        detail,
        if found.is_empty() {
            CriterionId::Literals.max()
        } else {
            0
        },
        found
            .first()
            .and_then(|(i, _)| open("En faire des variables", steps[*i].path, false)),
    ));

    // Durée bornée : une assertion de durée écrite (pas celle par défaut).
    let bounded = steps
        .iter()
        .filter(|s| {
            s.request
                .assertions
                .iter()
                .any(|a| a.enabled && is_duration(&a.target) && a.origin != Origin::Default)
        })
        .count();
    let defaults = steps.iter().any(|s| {
        s.request
            .assertions
            .iter()
            .any(|a| a.enabled && is_duration(&a.target) && a.origin == Origin::Default)
    });
    let detail = if bounded == total {
        "durée fixée à chaque étape".to_owned()
    } else if defaults {
        "durée par défaut (5 s)".to_owned()
    } else {
        "aucune durée vérifiée".to_owned()
    };
    let unbounded = steps.iter().position(|s| {
        !s.request
            .assertions
            .iter()
            .any(|a| a.enabled && is_duration(&a.target) && a.origin != Origin::Default)
    });
    criteria.push(criterion(
        CriterionId::Duration,
        detail,
        share(CriterionId::Duration.max(), bounded, total),
        unbounded.and_then(|i| open("Fixer une durée", steps[i].path, true)),
    ));

    let score: u8 = criteria.iter().map(|c| c.points).sum();
    let lost: Vec<&str> = criteria
        .iter()
        .filter(|c| c.mark != Mark::Met)
        .map(|c| c.id.short())
        .collect();
    Some(TestQuality {
        path: path.to_owned(),
        name: name.to_owned(),
        score,
        grade: grade(score).to_owned(),
        criteria,
        lost: lost.join(", "),
    })
}

/// Opérations des contrats lisibles du projet : (clé, chemin du contrat).
fn operations(root: &Path) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for summary in contract_file::list(root) {
        if let Ok(contract) = contract_file::read(root, &summary.path) {
            for op in &contract.operations {
                out.push((op.key.clone(), summary.path.clone()));
            }
        }
    }
    out
}

fn find<'a>(nodes: &'a [TreeNode], path: &str) -> Option<&'a TreeNode> {
    for node in nodes {
        if let TreeNode::Folder {
            path: p, children, ..
        } = node
        {
            if p == path {
                return Some(node);
            }
            if let Some(found) = find(children, path) {
                return Some(found);
            }
        }
    }
    None
}

fn score_node(root: &Path, node: &TreeNode, ops: &[(String, String)]) -> Option<TestQuality> {
    let TreeNode::Folder {
        name,
        path,
        children,
        test: true,
        ..
    } = node
    else {
        return None;
    };
    let mut read: Vec<(String, Request)> = Vec::new();
    for child in children {
        if let TreeNode::Request { path, .. } = child
            && let Ok(file) = tree::resolve(root, path)
            && let Ok(request) = crate::request::file::read(&file)
        {
            read.push((path.clone(), request));
        }
    }
    let steps: Vec<Step<'_>> = read
        .iter()
        .map(|(path, request)| Step { path, request })
        .collect();
    let operations: Vec<Operation<'_>> = ops
        .iter()
        .map(|(key, contract)| Operation { key, contract })
        .collect();
    score(path, name, &steps, &operations)
}

/// Note du test `path` (4.11-a) ; `None` si ce n'est pas un test fait de requêtes.
pub fn test(root: &Path, path: &str) -> Result<Option<TestQuality>, CommandError> {
    let nodes = tree::read(root)?;
    Ok(find(&nodes, path).and_then(|node| score_node(root, node, &operations(root))))
}

fn collect(root: &Path, node: &TreeNode, ops: &[(String, String)], out: &mut Vec<TestQuality>) {
    if let Some(q) = score_node(root, node, ops) {
        out.push(q);
    } else if let TreeNode::Folder { children, .. } = node {
        for child in children {
            collect(root, child, ops, out);
        }
    }
}

/// Résume des notes : moyenne et répartition A à E.
pub fn summarize(path: &str, tests: Vec<TestQuality>) -> FolderQuality {
    let mut distribution = vec![0_u32; 5];
    for t in &tests {
        let i = match t.grade.as_str() {
            "A" => 0,
            "B" => 1,
            "C" => 2,
            "D" => 3,
            _ => 4,
        };
        distribution[i] += 1;
    }
    let average = (!tests.is_empty()).then(|| {
        let sum: usize = tests.iter().map(|t| usize::from(t.score)).sum();
        u8::try_from((sum + tests.len() / 2) / tests.len()).unwrap_or(100)
    });
    FolderQuality {
        path: path.to_owned(),
        tests,
        grade: average.map(|a| grade(a).to_owned()),
        average,
        distribution,
    }
}

/// Notes des tests d'un dossier, sous-dossiers compris (4.11-b).
pub fn folder(root: &Path, path: &str) -> Result<FolderQuality, CommandError> {
    let nodes = tree::read(root)?;
    let ops = operations(root);
    let mut tests = Vec::new();
    match find(&nodes, path) {
        Some(node) => collect(root, node, &ops, &mut tests),
        None if path.is_empty() => nodes
            .iter()
            .for_each(|n| collect(root, n, &ops, &mut tests)),
        None => {}
    }
    Ok(summarize(path, tests))
}
