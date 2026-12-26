//! Projets SoapUI (`docs/plan-v5.md`, lot C, cas SU1, règle R9, écran 2.3-e).
//!
//! `read` reconnaît un fichier `*-soapui-project.xml` (racine `con:soapui-project`), jamais
//! écrit ; `convert` (pur) en fait le même [`Converted`] que Bruno et Postman, plus ce qui est
//! propre à SoapUI ([`Extras`]) :
//!
//! - interface WSDL → contrat de service (`contracts/*.wsdl`, texte du cache de SoapUI) ;
//! - TestSuite → dossier, TestCase → test, propriétés → propriétés du dossier ;
//! - étape « request » → étape SOAP (enveloppe, action, version), assertions XPath, Contains,
//!   Not SOAP Fault, codes HTTP et SLA → assertions sans code ;
//! - transfert de propriétés → extraction XPath sur la requête source ;
//! - script Groovy (étape, Setup et TearDown) → étape à réécrire, avec la proposition sans code
//!   d'Arnod quand le script s'y prête (`flow::rewrite`) ;
//! - le reste (REST, mocks, attentes, assertions Groovy…) est signalé, jamais inventé.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::Path;

use serde_json::{Map, Value, json};

use crate::bruno::convert::{Converted, Extras, OutFile};
use crate::bruno::{ImportCounts, ItemKind, ItemStatus, ReportItem, StepRef};
use crate::error::{CommandError, CommandErrorKind};
use crate::flow::rewrite::analyze;
use crate::flow::{Action, Flow, FolderHooks, Rewrite, Step, request_id};
use crate::opencollection::request::{into_value, scalar_from};
use crate::opencollection::schema::{self, Part};
use crate::request::model::{
    Assertion, Extraction, ExtractionScope, Operator, Origin, Request, Scalar, SoapSpec,
    SoapVersion,
};
use crate::tree::{item_name, slug};
use crate::xml::{self, Element};

#[cfg(test)]
mod tests;

/// Langage des scripts de SoapUI.
pub const GROOVY: &str = "groovy";

/// Projet SoapUI lu.
#[derive(Debug, Clone, PartialEq)]
pub struct Project {
    pub name: String,
    /// Nom du fichier d'origine, cité par le rapport.
    pub file: String,
    pub root: Element,
}

/// Le texte est un projet SoapUI (racine `soapui-project`).
pub fn is_project(text: &str) -> bool {
    let head: String = text.chars().take(4096).collect();
    head.contains("soapui-project")
        && xml::parse(text).is_ok_and(|doc| doc.root.local_name() == "soapui-project")
}

/// Lit `path` s'il s'agit d'un projet SoapUI ; `None` sinon. Rien n'est écrit (R9).
pub fn read(path: &Path) -> Result<Option<Project>, CommandError> {
    let text = fs::read_to_string(path)
        .map_err(|error| CommandError::io("Lecture du fichier impossible", path, &error))?;
    if !text.contains("soapui-project") {
        return Ok(None);
    }
    let Ok(doc) = xml::parse(&text) else {
        return Ok(None);
    };
    if doc.root.local_name() != "soapui-project" {
        return Ok(None);
    }
    let file = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let name = doc
        .root
        .attribute("name")
        .map(str::trim)
        .filter(|n| !n.is_empty())
        .map_or_else(
            || {
                file.trim_end_matches(".xml")
                    .trim_end_matches("-soapui-project")
                    .to_owned()
            },
            str::to_owned,
        );
    Ok(Some(Project {
        name,
        file,
        root: doc.root,
    }))
}

/// Erreur d'un fichier qui n'est plus un projet SoapUI.
pub fn not_a_project(path: &Path) -> CommandError {
    CommandError::new(
        CommandErrorKind::NotAProject,
        format!("{} n'est pas un projet SoapUI lisible.", path.display()),
    )
}

/// Enfants d'un élément par nom local.
fn children<'a>(element: &'a Element, name: &'a str) -> impl Iterator<Item = &'a Element> + 'a {
    element.elements().filter(move |e| e.local_name() == name)
}

fn child_text(element: &Element, name: &str) -> String {
    element
        .child(name)
        .map(|e| e.text().trim().to_owned())
        .unwrap_or_default()
}

/// Attribut sans préfixe, nom exact (`type` n'est pas `xsi:type`).
fn attr(element: &Element, name: &str) -> String {
    element
        .attributes
        .iter()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.trim().to_owned())
        .unwrap_or_default()
}

fn disabled(element: &Element) -> bool {
    attr(element, "disabled") == "true"
}

/// Propriétés (`con:properties/con:property`) en variables OpenCollection.
fn properties(element: &Element) -> Vec<(String, String)> {
    element
        .child("properties")
        .into_iter()
        .flat_map(|p| children(p, "property"))
        .map(|p| (child_text(p, "name"), child_text(p, "value")))
        .filter(|(name, _)| !name.is_empty())
        .collect()
}

fn variables_value(props: &[(String, String)]) -> Value {
    Value::Array(
        props
            .iter()
            .map(|(name, value)| json!({ "name": name, "value": value }))
            .collect(),
    )
}

/// XPath de SoapUI → XPath d'Arnod : déclarations d'espaces de noms retirées (les noms se
/// comparent sans préfixe), `*:nom` → `nom`.
pub fn xpath_of(path: &str) -> String {
    let mut rest = path.trim();
    while let Some(after) = rest.strip_prefix("declare namespace") {
        rest = after.split_once(';').map_or("", |(_, r)| r).trim();
    }
    rest.replace("*:", "").trim().to_owned()
}

fn free(taken: &mut HashSet<String>, base: &str, ext: &str) -> String {
    let mut candidate = format!("{base}{ext}");
    let mut n = 2;
    while taken.contains(&candidate.to_lowercase()) {
        candidate = format!("{base}-{n}{ext}");
        n += 1;
    }
    taken.insert(candidate.to_lowercase());
    candidate
}

fn join(parent: &str, name: &str) -> String {
    if parent.is_empty() {
        name.to_owned()
    } else {
        format!("{parent}/{name}")
    }
}

/// Origine d'une adresse (`http://hôte:port`).
fn origin(url: &str) -> Option<String> {
    let (scheme, rest) = url.split_once("://")?;
    let host = rest.split(['/', '?', '#']).next()?;
    (!host.is_empty()).then(|| format!("{scheme}://{host}"))
}

/// Interface WSDL reprise.
struct Interface {
    contract: Option<String>,
    version: SoapVersion,
    actions: HashMap<String, String>,
}

/// Où se trouve l'élément converti.
struct At<'a> {
    name: &'a str,
    place: &'a str,
}

struct Ctx {
    file: String,
    counts: ImportCounts,
    items: Vec<ReportItem>,
    base_url: Option<String>,
}

impl Ctx {
    fn item(
        &mut self,
        at: &At<'_>,
        kind: ItemKind,
        status: ItemStatus,
        detail: impl Into<String>,
        code: Option<String>,
    ) {
        self.items.push(ReportItem {
            kind,
            status,
            name: at.name.to_owned(),
            place: at.place.to_owned(),
            file: self.file.clone(),
            block: None,
            request: None,
            detail: detail.into(),
            code,
            step: None,
            proposal: None,
        });
    }

    /// Propriétés `${#Portée#nom}` et `${nom}` → `{{nom}}` ; `props` : propriétés des étapes
    /// « Properties » du test (`${Étape#nom}`). Une expression Groovy (`${=…}`) ou la propriété
    /// d'une autre étape restent écrites, signalées.
    fn expand(&mut self, text: &str, props: &HashSet<String>, at: &At<'_>) -> String {
        let mut out = String::new();
        let mut rest = text;
        let mut unknown: Vec<String> = Vec::new();
        while let Some(start) = rest.find("${") {
            out.push_str(&rest[..start]);
            let after = &rest[start + 2..];
            let Some(end) = after.find('}') else {
                out.push_str(&rest[start..]);
                rest = "";
                break;
            };
            let inner = &after[..end];
            let name = if inner.starts_with('=') {
                None
            } else if let Some(scoped) = inner.strip_prefix('#') {
                scoped.split_once('#').map(|(_, n)| n.to_owned())
            } else if let Some((step, name)) = inner.split_once('#') {
                props.contains(step).then(|| name.to_owned())
            } else {
                Some(inner.to_owned())
            };
            match name.filter(|n| !n.is_empty() && !n.contains('#')) {
                Some(name) => out.push_str(&format!("{{{{{name}}}}}")),
                None => {
                    out.push_str(&rest[start..start + 2 + end + 1]);
                    unknown.push(format!("${{{inner}}}"));
                }
            }
            rest = &after[end + 1..];
        }
        out.push_str(rest);
        if !unknown.is_empty() {
            self.item(
                at,
                ItemKind::Option,
                ItemStatus::ToCheck,
                "Expansion de SoapUI sans équivalent, gardée telle quelle : remplacez-la par une variable ou une extraction.",
                Some(unknown.join("\n")),
            );
        }
        out
    }

    /// Adresse d'une étape : `{{baseUrl}}` en tête quand elle vise l'origine du projet.
    fn url(&self, endpoint: &str) -> String {
        match (&self.base_url, origin(endpoint)) {
            (Some(base), Some(o)) if *base == o => {
                format!("{{{{baseUrl}}}}{}", &endpoint[o.len()..])
            }
            _ => endpoint.to_owned(),
        }
    }
}

/// Interfaces WSDL : contrat pris dans le cache de définition de SoapUI.
/// Schémas importés par un WSDL et laissés de côté : `n` d'entre eux, un au moins.
fn schemas_left_text(n: usize) -> String {
    let left = if n > 1 {
        format!("{n} schémas importés par le WSDL ne sont pas repris")
    } else {
        "1 schéma importé par le WSDL n'est pas repris".to_owned()
    };
    format!("{left} : les opérations restent, leurs exemples peuvent être incomplets.")
}

fn interfaces(project: &Project, extras: &mut Extras, ctx: &mut Ctx) -> HashMap<String, Interface> {
    let mut out = HashMap::new();
    let mut taken = HashSet::new();
    for interface in children(&project.root, "interface") {
        let name = attr(interface, "name");
        let at = At {
            name: &name,
            place: "interfaces",
        };
        if attr(interface, "type") != "wsdl" {
            ctx.item(
                &at,
                ItemKind::Contract,
                ItemStatus::Skipped,
                "Service REST de SoapUI non importé : ajoutez son contrat OpenAPI au projet.",
                None,
            );
            continue;
        }
        let version = if attr(interface, "soapVersion") == "1_2" {
            SoapVersion::V12
        } else {
            SoapVersion::V11
        };
        let actions = children(interface, "operation")
            .map(|op| (attr(op, "name"), attr(op, "action")))
            .collect();
        if ctx.base_url.is_none() {
            ctx.base_url = interface
                .child("endpoints")
                .and_then(|e| e.child("endpoint"))
                .and_then(|e| origin(e.text().trim()));
        }
        let cache = interface.child("definitionCache");
        let root_part = cache.map(|c| attr(c, "rootPart")).unwrap_or_default();
        let parts: Vec<&Element> = cache
            .into_iter()
            .flat_map(|c| children(c, "part"))
            .collect();
        let main = parts
            .iter()
            .find(|p| child_text(p, "url") == root_part)
            .or_else(|| parts.first());
        let text = main.map(|p| child_text(p, "content")).unwrap_or_default();
        let contract = if text.is_empty() {
            ctx.item(
                &at,
                ItemKind::Contract,
                ItemStatus::Skipped,
                "Le projet ne garde pas le WSDL de cette interface : ajoutez le contrat au projet, les étapes restent sans service.",
                None,
            );
            None
        } else {
            match crate::contract::wsdl::load(&text) {
                Ok(_) => {
                    let file = free(&mut taken, &slug(&name), ".wsdl");
                    let path = format!("{}/{file}", crate::contract::CONTRACTS_DIR);
                    extras.contracts.push((path.clone(), text));
                    ctx.counts.contracts += 1;
                    if parts.len() > 1 {
                        ctx.item(
                            &at,
                            ItemKind::Contract,
                            ItemStatus::ToCheck,
                            schemas_left_text(parts.len() - 1),
                            None,
                        );
                    }
                    Some(path)
                }
                Err(reason) => {
                    ctx.item(
                        &at,
                        ItemKind::Contract,
                        ItemStatus::Skipped,
                        format!("WSDL non repris : {reason}."),
                        None,
                    );
                    None
                }
            }
        };
        out.insert(
            name,
            Interface {
                contract,
                version,
                actions,
            },
        );
    }
    out
}

fn assertion(target: &str, operator: Operator, value: Option<Scalar>, enabled: bool) -> Assertion {
    Assertion {
        id: String::new(),
        target: target.to_owned(),
        operator,
        value,
        origin: Origin::Manual,
        enabled,
    }
}

/// Assertions SoapUI d'une requête → assertions sans code (R9).
fn assertions(config: &Element, request: &mut Request, at: &At<'_>, ctx: &mut Ctx) {
    for (index, a) in children(config, "assertion").enumerate() {
        let enabled = !disabled(a);
        let kind = attr(a, "type");
        let conf = a.child("configuration");
        let get = |name: &str| conf.map(|c| child_text(c, name)).unwrap_or_default();
        let added = match kind.as_str() {
            "SOAP Response" => {
                // La réponse est une enveloppe : rien à ajouter.
                continue;
            }
            "Not SOAP Fault" => {
                // « SOAP Fault absent » est déjà là (R2).
                if let Some(fault) = request
                    .assertions
                    .iter_mut()
                    .find(|a| a.target == "//Fault")
                {
                    fault.enabled = enabled;
                }
                ctx.counts.assertions += 1;
                continue;
            }
            "SOAP Fault" => {
                request.assertions.retain(|a| a.target != "//Fault");
                Some(assertion("//Fault", Operator::Exists, None, enabled))
            }
            "Simple Contains" | "Simple NotContains" => {
                let token = get("token");
                let regex = get("useRegEx") == "true";
                let operator = match (kind.as_str(), regex) {
                    ("Simple Contains", false) => Operator::Contains,
                    ("Simple Contains", true) => Operator::Matches,
                    (_, false) => Operator::NotContains,
                    (_, true) => Operator::NotMatches,
                };
                (!token.is_empty())
                    .then(|| assertion("body", operator, Some(Scalar::Text(token)), enabled))
            }
            "XPath Match" => {
                let path = xpath_of(&get("path"));
                let content = get("content");
                (!path.is_empty()).then(|| {
                    if content == "*" && get("allowWildcards") == "true" {
                        assertion(&path, Operator::Exists, None, enabled)
                    } else {
                        assertion(
                            &path,
                            Operator::Equals,
                            Some(scalar_from(&content)),
                            enabled,
                        )
                    }
                })
            }
            "Valid HTTP Status Codes" | "Invalid HTTP Status Codes" => {
                let codes: Vec<i64> = get("codes")
                    .split(',')
                    .filter_map(|c| c.trim().parse().ok())
                    .collect();
                match codes.as_slice() {
                    [code] => Some(assertion(
                        "status",
                        if kind.starts_with("Valid") {
                            Operator::Equals
                        } else {
                            Operator::NotEquals
                        },
                        Some(Scalar::Int(*code)),
                        enabled,
                    )),
                    _ => None,
                }
            }
            "Response SLA Assertion" => get("SLA").parse::<i64>().ok().map(|sla| {
                request.assertions.retain(|a| a.target != "responseTime");
                assertion(
                    "responseTime",
                    Operator::LessThan,
                    Some(Scalar::Int(sla)),
                    enabled,
                )
            }),
            _ => None,
        };
        match added {
            Some(mut a) => {
                a.id = format!("a{}", index + 1);
                request.assertions.push(a);
                ctx.counts.assertions += 1;
            }
            None => {
                let code = conf
                    .and_then(|c| c.child("scriptText"))
                    .map(|s| s.text().trim().to_owned());
                let detail = if kind == "Script Assertion" {
                    "Assertion Groovy non reprise : écrivez-la sans code dans l'onglet Assertions de l'étape.".to_owned()
                } else {
                    format!("Assertion « {kind} » sans équivalent : non reprise.")
                };
                ctx.item(
                    &At {
                        name: &format!("{} · {}", at.name, attr(a, "name")),
                        place: at.place,
                    },
                    ItemKind::Assertion,
                    ItemStatus::Skipped,
                    detail,
                    code,
                );
            }
        }
    }
}

/// Étape Groovy à réécrire.
fn groovy_step(id: &str, name: &str, code: &str, targets: &BTreeMap<String, String>) -> Step {
    Step {
        id: id.to_owned(),
        name: name.to_owned(),
        action: Action::Script {
            code: String::new(),
        },
        next: None,
        on_failure: None,
        rewrite: Some(Rewrite {
            language: GROOVY.to_owned(),
            code: code.to_owned(),
            targets: targets.clone(),
        }),
    }
}

/// Signale une étape à réécrire et sa proposition.
fn groovy_item(ctx: &mut Ctx, at: &At<'_>, code: &str, step: StepRef) {
    let analysis = analyze(code);
    ctx.counts.rewrites += 1;
    let complete = analysis.view.complete();
    if complete {
        ctx.counts.proposals += 1;
    }
    ctx.items.push(ReportItem {
        kind: ItemKind::Groovy,
        status: ItemStatus::ToRewrite,
        name: at.name.to_owned(),
        place: at.place.to_owned(),
        file: ctx.file.clone(),
        block: None,
        request: None,
        detail: if complete {
            format!(
                "Proposition sans code : {} instruction(s) sur {} couvertes.",
                analysis.view.covered, analysis.view.total
            )
        } else {
            format!(
                "À réécrire à la main : {} instruction(s) sur {} ont un équivalent sans code.",
                analysis.view.covered, analysis.view.total
            )
        },
        code: Some(code.to_owned()),
        step: Some(step),
        proposal: Some(analysis.view),
    });
}

/// Un TestCase → un test : requêtes, schéma, propriétés.
#[allow(clippy::too_many_lines)]
fn test_case(
    case: &Element,
    seq: usize,
    out: &str,
    suite_place: &str,
    interfaces: &HashMap<String, Interface>,
    converted: &mut Converted,
    ctx: &mut Ctx,
) {
    let name = attr(case, "name");
    let place = format!("{suite_place} / {name}");
    let at = At {
        name: &name,
        place: &place,
    };
    converted.folders.push(out.to_owned());
    ctx.counts.folders += 1;
    let mut info = Map::new();
    info.insert("name".to_owned(), Value::from(name.clone()));
    info.insert("type".to_owned(), Value::from("folder"));
    info.insert("seq".to_owned(), json!(seq));
    let mut folder = Map::new();
    folder.insert("info".to_owned(), Value::Object(info));
    let props = properties(case);
    if !props.is_empty() {
        folder.insert(
            "request".to_owned(),
            json!({ "variables": variables_value(&props) }),
        );
    }
    push(
        converted,
        ctx,
        OutFile {
            path: join(out, crate::opencollection::FOLDER_FILE),
            part: Part::Folder,
            value: Value::Object(folder),
        },
        &at,
    );
    if disabled(case) {
        ctx.item(
            &at,
            ItemKind::Option,
            ItemStatus::ToCheck,
            "Test désactivé dans SoapUI : importé, il s'exécute dans Arnod.",
            None,
        );
    }
    let steps: Vec<&Element> = children(case, "testStep").collect();
    // Étapes « Properties » : leurs propriétés deviennent des variables (`${Étape#nom}`).
    let prop_steps: HashSet<String> = steps
        .iter()
        .filter(|s| attr(s, "type") == "properties")
        .map(|s| attr(s, "name"))
        .collect();
    // Noms et fichiers des requêtes, avant les renvois et les transferts.
    let mut taken: HashSet<String> = HashSet::new();
    taken.insert(crate::opencollection::FOLDER_FILE.to_owned());
    let mut files: HashMap<String, String> = HashMap::new();
    let mut targets: BTreeMap<String, String> = BTreeMap::new();
    let mut ids: Vec<String> = Vec::new();
    let mut groovy_n = 0;
    let mut other_n = 0;
    for step in &steps {
        let step_name = attr(step, "name");
        let id = match attr(step, "type").as_str() {
            "request" => {
                let file = free(&mut taken, &slug(&step_name), ".yml");
                files.insert(step_name.clone(), file.clone());
                request_id(&file)
            }
            "groovy" => {
                groovy_n += 1;
                format!("g{groovy_n}")
            }
            _ => {
                other_n += 1;
                format!("s{other_n}")
            }
        };
        targets.insert(step_name, id.clone());
        ids.push(id);
    }
    // Transferts : une extraction sur la requête source.
    let mut extractions: HashMap<String, Vec<Extraction>> = HashMap::new();
    for step in steps.iter().filter(|s| attr(s, "type") == "transfer") {
        let step_name = attr(step, "name");
        for transfer in step
            .child("config")
            .into_iter()
            .flat_map(|c| children(c, "transfers"))
        {
            let source = child_text(transfer, "sourceStep");
            let target = child_text(transfer, "targetStep");
            let variable = child_text(transfer, "targetType");
            let path = xpath_of(&child_text(transfer, "sourcePath"));
            let to_scope = target.starts_with('#') || prop_steps.contains(&target);
            let ok = child_text(transfer, "sourceType") == "Response"
                && files.contains_key(&source)
                && to_scope
                && !variable.is_empty()
                && !path.is_empty();
            if ok {
                extractions.entry(source).or_default().push(Extraction {
                    name: variable,
                    source: path,
                    enabled: !disabled(transfer),
                    scope: ExtractionScope::Runtime,
                });
                ctx.counts.extractions += 1;
            } else {
                ctx.item(
                    &At {
                        name: &format!("{step_name} · {}", child_text(transfer, "name")),
                        place: &place,
                    },
                    ItemKind::Extraction,
                    ItemStatus::Skipped,
                    "Transfert sans équivalent (source autre qu'une réponse, ou cible dans une autre étape) : non repris.",
                    None,
                );
            }
        }
    }
    let mut flow_steps: Vec<Step> = Vec::new();
    let mut seq_n = 0;
    let test_ref = |id: &str| StepRef {
        path: out.to_owned(),
        phase: None,
        id: id.to_owned(),
    };
    if let Some(code) = case
        .child("setupScript")
        .map(|s| s.text().trim().to_owned())
        && !code.is_empty()
    {
        flow_steps.push(groovy_step("setup", "Setup", &code, &targets));
        groovy_item(
            ctx,
            &At {
                name: "Setup",
                place: &place,
            },
            &code,
            test_ref("setup"),
        );
    }
    for (step, id) in steps.iter().zip(&ids) {
        let step_name = attr(step, "name");
        let step_at = At {
            name: &step_name,
            place: &place,
        };
        let config = step.child("config");
        match attr(step, "type").as_str() {
            "request" => {
                let Some(config) = config else { continue };
                let Some(req) = config.child("request") else {
                    continue;
                };
                let interface_name = child_text(config, "interface");
                let operation = child_text(config, "operation");
                let interface = interfaces.get(&interface_name);
                let mut request = Request::soap(step_name.clone());
                let endpoint = child_text(req, "endpoint");
                let endpoint = ctx.expand(&endpoint, &prop_steps, &step_at);
                request.url = ctx.url(&endpoint);
                request.body.variants[0].content =
                    ctx.expand(&child_text(req, "request"), &prop_steps, &step_at);
                seq_n += 1;
                request.seq = Some(seq_n as f64);
                request.soap = SoapSpec {
                    service: interface
                        .and_then(|i| i.contract.clone())
                        .unwrap_or_default(),
                    operation: operation.clone(),
                    version: interface.map_or(SoapVersion::V11, |i| i.version),
                    action: interface
                        .and_then(|i| i.actions.get(&operation).cloned())
                        .unwrap_or_default(),
                    ..SoapSpec::default()
                };
                assertions(req, &mut request, &step_at, ctx);
                for (i, a) in request.assertions.iter_mut().enumerate() {
                    if a.id.is_empty() {
                        a.id = format!("a{i}");
                    }
                }
                request.extractions = extractions.remove(&step_name).unwrap_or_default();
                if let Some(credentials) = req.child("credentials") {
                    let auth = child_text(credentials, "authType");
                    if !auth.is_empty() && auth != "No Authorization" {
                        ctx.item(
                            &step_at,
                            ItemKind::Auth,
                            ItemStatus::ToCheck,
                            format!(
                                "Authentification « {auth} » non reprise : réglez-la dans l'onglet Auth de l'étape (WS-Security pour une requête SOAP)."
                            ),
                            None,
                        );
                    }
                }
                let Some(file) = files.get(&step_name) else {
                    continue;
                };
                let path = join(out, file);
                let value = into_value(&request, None);
                if push(
                    converted,
                    ctx,
                    OutFile {
                        path: path.clone(),
                        part: Part::HttpRequest,
                        value,
                    },
                    &step_at,
                ) {
                    ctx.counts.requests += 1;
                    converted.extras.soap.push((path, request.soap.clone()));
                    let mut s = Step::request(file);
                    s.id.clone_from(id);
                    flow_steps.push(s);
                }
            }
            "groovy" => {
                let code = config
                    .and_then(|c| c.child("script"))
                    .map(|s| s.text().trim().to_owned())
                    .unwrap_or_default();
                flow_steps.push(groovy_step(id, &step_name, &code, &targets));
                groovy_item(ctx, &step_at, &code, test_ref(id));
            }
            "properties" => {
                let props = config.map(properties).unwrap_or_default();
                for (i, (name, value)) in props.into_iter().enumerate() {
                    flow_steps.push(Step {
                        id: if i == 0 {
                            id.clone()
                        } else {
                            format!("{id}-{}", i + 1)
                        },
                        name: format!("Définir {name}"),
                        action: Action::Variable {
                            variable: name,
                            value,
                        },
                        next: None,
                        on_failure: None,
                        rewrite: None,
                    });
                }
            }
            "transfer" => {}
            other => {
                let detail = match other {
                    "delay" => "Attente fixe de SoapUI sans équivalent : non reprise ; une étape « Attente » attend une condition.".to_owned(),
                    "gotostep" => "Branchement conditionnel de SoapUI non repris : ajoutez une étape « Condition ».".to_owned(),
                    _ => format!("Étape « {other} » de SoapUI sans équivalent : non reprise."),
                };
                ctx.item(
                    &step_at,
                    ItemKind::Request,
                    ItemStatus::Skipped,
                    detail,
                    None,
                );
            }
        }
    }
    if let Some(code) = case
        .child("tearDownScript")
        .map(|s| s.text().trim().to_owned())
        && !code.is_empty()
    {
        flow_steps.push(groovy_step("teardown", "TearDown", &code, &targets));
        groovy_item(
            ctx,
            &At {
                name: "TearDown",
                place: &place,
            },
            &code,
            test_ref("teardown"),
        );
    }
    let flow = Flow {
        on_failure: crate::flow::OnFailure::Stop,
        steps: flow_steps,
    };
    let request_files: Vec<String> = flow
        .steps
        .iter()
        .filter_map(|s| match &s.action {
            Action::Request { file } => Some(file.clone()),
            _ => None,
        })
        .collect();
    let linear = flow.is_linear(&request_files)
        && flow
            .steps
            .iter()
            .all(|s| s.id == request_id(s.file().unwrap_or_default()));
    if !linear {
        converted.extras.flows.push((out.to_owned(), flow));
    }
}

/// Ajoute un fichier valide pour le schéma ; sinon, le signale.
fn push(converted: &mut Converted, ctx: &mut Ctx, file: OutFile, at: &At<'_>) -> bool {
    match schema::check(file.part, &file.value) {
        Ok(()) => {
            converted.files.push(file);
            true
        }
        Err(reason) => {
            ctx.item(
                at,
                ItemKind::Request,
                ItemStatus::Skipped,
                format!("Non importé : {reason}."),
                None,
            );
            false
        }
    }
}

/// Convertit un projet SoapUI (R9). Pur : rien n'est lu ni écrit.
pub fn convert(project: &Project) -> Converted {
    let mut converted = Converted {
        name: project.name.clone(),
        bru_files: 1,
        ..Converted::default()
    };
    let mut ctx = Ctx {
        file: project.file.clone(),
        counts: ImportCounts::default(),
        items: Vec::new(),
        base_url: None,
    };
    let mut extras = Extras::default();
    let interfaces = interfaces(project, &mut extras, &mut ctx);
    converted.extras = extras;
    let props = properties(&project.root);
    if !props.is_empty() {
        converted
            .defaults
            .insert("variables".to_owned(), variables_value(&props));
    }
    let mut taken: HashSet<String> = crate::tree::RESERVED_DIRS
        .iter()
        .map(|d| d.to_lowercase())
        .collect();
    taken.insert(crate::opencollection::FOLDER_FILE.to_owned());
    for (index, suite) in children(&project.root, "testSuite").enumerate() {
        let name = attr(suite, "name");
        let dir = item_name(&name).unwrap_or_else(|_| slug(&name));
        let dir = free(&mut taken, &dir, "");
        let at = At {
            name: &name,
            place: &name,
        };
        converted.folders.push(dir.clone());
        ctx.counts.folders += 1;
        let mut folder = Map::new();
        folder.insert(
            "info".to_owned(),
            json!({ "name": name, "type": "folder", "seq": index + 1 }),
        );
        let suite_props = properties(suite);
        if !suite_props.is_empty() {
            folder.insert(
                "request".to_owned(),
                json!({ "variables": variables_value(&suite_props) }),
            );
        }
        push(
            &mut converted,
            &mut ctx,
            OutFile {
                path: join(&dir, crate::opencollection::FOLDER_FILE),
                part: Part::Folder,
                value: Value::Object(folder),
            },
            &at,
        );
        let mut case_taken: HashSet<String> = HashSet::new();
        case_taken.insert(crate::opencollection::FOLDER_FILE.to_owned());
        for (seq, case) in children(suite, "testCase").enumerate() {
            let case_name = attr(case, "name");
            let case_dir = item_name(&case_name).unwrap_or_else(|_| slug(&case_name));
            let case_dir = free(&mut case_taken, &case_dir, "");
            test_case(
                case,
                seq + 1,
                &join(&dir, &case_dir),
                &name,
                &interfaces,
                &mut converted,
                &mut ctx,
            );
        }
        // Setup et TearDown de la TestSuite : Avant et Après du dossier.
        let mut hooks = FolderHooks::default();
        for (tag, label, id, before) in [
            ("setupScript", "Setup", "setup", true),
            ("tearDownScript", "TearDown", "teardown", false),
        ] {
            let Some(code) = suite.child(tag).map(|s| s.text().trim().to_owned()) else {
                continue;
            };
            if code.is_empty() {
                continue;
            }
            let phase = if before {
                crate::flow::HookPhase::BeforeAll
            } else {
                crate::flow::HookPhase::AfterAll
            };
            hooks
                .phase_mut(phase)
                .push(groovy_step(id, label, &code, &BTreeMap::new()));
            groovy_item(
                &mut ctx,
                &At {
                    name: label,
                    place: &format!("{} · {name}", phase.label()),
                },
                &code,
                StepRef {
                    path: dir.clone(),
                    phase: Some(phase),
                    id: id.to_owned(),
                },
            );
        }
        if !hooks.is_empty() {
            converted.extras.hooks.push((dir.clone(), hooks));
        }
    }
    for (tag, what) in [
        (
            "mockService",
            "Mock SoapUI non importé : les mocks d'Arnod arrivent avec la suite de la version 5.",
        ),
        ("restMockService", "Mock REST de SoapUI non importé."),
        ("loadTest", "Test de charge de SoapUI non importé."),
    ] {
        for element in children(&project.root, tag) {
            let name = attr(element, "name");
            ctx.item(
                &At {
                    name: &name,
                    place: "projet",
                },
                ItemKind::Option,
                ItemStatus::Skipped,
                what,
                None,
            );
        }
    }
    for tag in ["setupScript", "tearDownScript", "afterLoadScript"] {
        if let Some(code) = project.root.child(tag).map(|s| s.text().trim().to_owned())
            && !code.is_empty()
        {
            ctx.item(
                &At {
                    name: tag,
                    place: "projet",
                },
                ItemKind::Groovy,
                ItemStatus::Skipped,
                "Script du projet SoapUI non repris : placez son travail dans les Avant / Après d'un dossier.",
                Some(code),
            );
        }
    }
    if let Some(base) = &ctx.base_url {
        converted.environments.push(json!({
            "name": "Local",
            "color": "gray",
            "variables": [{ "name": "baseUrl", "value": base }],
        }));
        ctx.counts.environments += 1;
    }
    converted.counts = ctx.counts;
    converted.items = ctx.items;
    converted
}
