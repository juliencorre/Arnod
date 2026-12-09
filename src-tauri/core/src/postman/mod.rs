//! Collections Postman 2.0 et 2.1 (docs/plan-v4-postman.md, R1 à R9).
//!
//! `read` lit le fichier `.json` et les environnements `*.postman_environment.json` du même
//! dossier (sans jamais les écrire) ; `convert` (pur) les traduit en fichiers OpenCollection
//! validés et en rapport, dans la même forme que l'import Bruno ([`Converted`]). L'écriture du
//! projet est dans [`crate::import`].

pub mod tests_code;

#[cfg(test)]
pub(crate) mod tests;

use std::collections::{BTreeSet, HashSet};
use std::fs;
use std::path::Path;

use serde_json::{Map, Value, json};

use crate::bruno::convert::{Converted, OutFile, SecretValue};
use crate::bruno::{ConversionExample, ImportCounts, ItemKind, ItemStatus, ReportItem};
use crate::error::{CommandError, CommandErrorKind};
use crate::opencollection::request::auth_value;
use crate::opencollection::schema::{self, Part};
use crate::request::model::{
    ApiKeyLocation, Auth, AuthKind, CredentialsPlacement, OAuth2, OAuth2Flow, TokenPlacement,
};
use crate::tree::{item_name, slug};

/// Suffixe des fichiers d'environnement exportés par Postman.
pub const ENVIRONMENT_SUFFIX: &str = ".postman_environment.json";

/// Collection lue, avec ses environnements trouvés à côté.
#[derive(Debug, Clone, PartialEq)]
pub struct Collection {
    pub name: String,
    /// Nom du fichier de la collection.
    pub file: String,
    pub value: Value,
    /// Nom de fichier et contenu de chaque environnement.
    pub environments: Vec<(String, Value)>,
}

/// Le JSON est-il une collection Postman 2.0 ou 2.1 (R1) ?
pub fn is_collection(value: &Value) -> bool {
    let schema = value
        .pointer("/info/schema")
        .and_then(Value::as_str)
        .unwrap_or("");
    schema.contains("schema.getpostman.com")
        && (schema.contains("v2.1") || schema.contains("v2.0"))
        && value.get("item").is_some_and(Value::is_array)
}

/// Lit une collection et les environnements de son dossier ; `None` si ce n'en est pas une.
pub fn read(path: &Path) -> Result<Option<Collection>, CommandError> {
    let text = fs::read_to_string(path)
        .map_err(|error| CommandError::io("Lecture du fichier impossible", path, &error))?;
    let Ok(value) = serde_json::from_str::<Value>(&text) else {
        return Ok(None);
    };
    if !is_collection(&value) {
        return Ok(None);
    }
    let file = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let name = value
        .pointer("/info/name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|n| !n.is_empty())
        .map_or_else(|| file.trim_end_matches(".json").to_owned(), str::to_owned);
    let mut environments = Vec::new();
    if let Some(dir) = path.parent()
        && let Ok(entries) = fs::read_dir(dir)
    {
        let mut found: Vec<_> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.file_name()
                    .is_some_and(|n| n.to_string_lossy().ends_with(ENVIRONMENT_SUFFIX))
            })
            .collect();
        found.sort();
        for env_path in found {
            let parsed = fs::read_to_string(&env_path)
                .ok()
                .and_then(|t| serde_json::from_str::<Value>(&t).ok())
                .filter(|v| v.get("values").is_some_and(Value::is_array));
            if let Some(env) = parsed {
                let env_file = env_path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default();
                environments.push((env_file, env));
            }
        }
    }
    Ok(Some(Collection {
        name,
        file,
        value,
        environments,
    }))
}

/// Erreur d'un fichier `.json` qui n'est pas une collection Postman lisible.
pub fn not_a_collection(path: &Path) -> CommandError {
    CommandError::new(
        CommandErrorKind::NotAProject,
        format!(
            "{} n'est pas une collection Postman 2.0 ou 2.1 : exportez-la depuis Postman (Export, Collection v2.1).",
            path.display()
        ),
    )
}

/// Conversion en cours : rapport, exemples, noms pris.
struct Ctx {
    counts: ImportCounts,
    items: Vec<ReportItem>,
    examples: Vec<ConversionExample>,
    shown: HashSet<String>,
    dynamic: BTreeSet<String>,
    file: String,
}

/// Où se trouve l'élément converti.
struct At<'a> {
    name: &'a str,
    /// Chemin Postman (« Commandes / Créer une commande »).
    place: &'a str,
    request: Option<&'a str>,
}

impl Ctx {
    fn item(
        &mut self,
        at: &At<'_>,
        kind: ItemKind,
        status: ItemStatus,
        block: Option<&str>,
        detail: impl Into<String>,
        code: Option<String>,
    ) {
        self.items.push(ReportItem {
            kind,
            status,
            name: at.name.to_owned(),
            place: at.place.to_owned(),
            file: self.file.clone(),
            block: block.map(str::to_owned),
            request: at.request.map(str::to_owned),
            detail: detail.into(),
            code,
            step: None,
            proposal: None,
        });
    }

    fn example(&mut self, before: String, after: String) {
        if self.examples.len() < 6 && self.shown.insert(after.clone()) {
            self.examples.push(ConversionExample { before, after });
        }
    }

    /// Valeurs dynamiques `{{$nom}}` (R7) : gardées telles quelles, comptées.
    fn scan(&mut self, text: &str) {
        let mut rest = text;
        while let Some(start) = rest.find("{{") {
            let after = &rest[start + 2..];
            let Some(end) = after.find("}}") else { break };
            let name = after[..end].trim();
            if name.starts_with('$') && name.len() > 1 {
                self.counts.dynamic_values += 1;
                if self.dynamic.insert(name.to_owned()) && self.dynamic.len() == 1 {
                    self.example(
                        format!("{{{{{name}}}}}"),
                        "valeur dynamique, même nom".to_owned(),
                    );
                }
            }
            rest = &after[end + 2..];
        }
    }
}

fn text(value: Option<&Value>) -> String {
    match value {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

/// Description Postman : texte, ou `{ content }`.
fn description(value: Option<&Value>) -> Option<String> {
    let content = match value {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Object(map)) => text(map.get("content")),
        _ => String::new(),
    };
    let content = content.trim().to_owned();
    (!content.is_empty()).then_some(content)
}

fn is_disabled(value: &Value) -> bool {
    value.get("disabled").and_then(Value::as_bool) == Some(true)
}

/// Paires `{ key, value, disabled, description }` → `{ name, value, disabled, description }`.
fn pairs(list: Option<&Value>, ctx: &mut Ctx) -> Vec<Value> {
    list.and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|p| !text(p.get("key")).is_empty())
        .map(|p| {
            let value = text(p.get("value"));
            ctx.scan(&value);
            let mut map = Map::new();
            map.insert("name".to_owned(), Value::from(text(p.get("key"))));
            map.insert("value".to_owned(), Value::from(value));
            if let Some(d) = description(p.get("description")) {
                map.insert("description".to_owned(), Value::from(d));
            }
            if is_disabled(p) {
                map.insert("disabled".to_owned(), Value::Bool(true));
            }
            Value::Object(map)
        })
        .collect()
}

/// Paramètres d'une authentification : liste `{ key, value }` (2.1) ou objet (2.0).
fn auth_params(auth: &Value, kind: &str) -> Map<String, Value> {
    match auth.get(kind) {
        Some(Value::Array(list)) => list
            .iter()
            .filter_map(|p| {
                let key = text(p.get("key"));
                (!key.is_empty()).then(|| (key, p.get("value").cloned().unwrap_or(Value::Null)))
            })
            .collect(),
        Some(Value::Object(map)) => map.clone(),
        _ => Map::new(),
    }
}

/// Authentification Postman (R3) ; `None` : aucune. Une authentification sans équivalent est
/// signalée et non reprise.
fn auth(auth: &Value, at: &At<'_>, ctx: &mut Ctx) -> Option<Value> {
    let kind = text(auth.get("type"));
    let params = auth_params(auth, &kind);
    let get = |key: &str| text(params.get(key));
    let model = match kind.as_str() {
        "" | "noauth" => return None,
        "inherit" => return Some(Value::from("inherit")),
        "basic" => Auth {
            kind: AuthKind::Basic,
            username: get("username"),
            password: get("password"),
            ..Auth::default()
        },
        "bearer" => Auth {
            kind: AuthKind::Bearer,
            token: get("token"),
            ..Auth::default()
        },
        "apikey" => Auth {
            kind: AuthKind::ApiKey,
            name: get("key"),
            value: get("value"),
            location: if get("in") == "query" {
                ApiKeyLocation::Query
            } else {
                ApiKeyLocation::Header
            },
            ..Auth::default()
        },
        "ntlm" => Auth {
            kind: AuthKind::Ntlm,
            username: get("username"),
            password: get("password"),
            domain: get("domain"),
            ..Auth::default()
        },
        "oauth2"
            if matches!(
                get("grant_type").as_str(),
                "" | "client_credentials" | "authorization_code" | "authorization_code_with_pkce"
            ) =>
        {
            let grant = get("grant_type");
            let code = grant.starts_with("authorization_code");
            if code {
                ctx.item(
                    at,
                    ItemKind::Auth,
                    ItemStatus::ToCheck,
                    Some("auth:oauth2"),
                    "OAuth 2 avec connexion : réglez-la sur le projet, puis « Se connecter… » sur la carte du jeton.",
                    None,
                );
            }
            Auth {
                kind: AuthKind::OAuth2,
                oauth2: OAuth2 {
                    flow: if code {
                        OAuth2Flow::AuthorizationCode
                    } else {
                        OAuth2Flow::ClientCredentials
                    },
                    authorization_url: get("authUrl"),
                    callback_url: get("redirect_uri"),
                    pkce_disabled: code && grant != "authorization_code_with_pkce",
                    access_token_url: get("accessTokenUrl"),
                    client_id: get("clientId"),
                    client_secret: get("clientSecret"),
                    scope: get("scope"),
                    credentials: if get("client_authentication") == "body" {
                        CredentialsPlacement::Body
                    } else {
                        CredentialsPlacement::BasicAuthHeader
                    },
                    token_placement: if get("addTokenTo") == "queryParams" {
                        TokenPlacement::Query
                    } else {
                        TokenPlacement::Header
                    },
                    token_name: if get("addTokenTo") == "queryParams" {
                        "access_token".to_owned()
                    } else {
                        "Authorization".to_owned()
                    },
                },
                ..Auth::default()
            }
        }
        other => {
            let label = match other {
                "oauth2" => "OAuth 2 (mot de passe ou implicite)",
                "oauth1" => "OAuth 1",
                "digest" => "digest",
                "awsv4" => "AWS Signature v4",
                "hawk" => "Hawk",
                "edgegrid" => "Akamai EdgeGrid",
                "jwt" => "JWT",
                "asap" => "ASAP",
                other => other,
            };
            ctx.item(
                at,
                ItemKind::Auth,
                ItemStatus::Skipped,
                Some(&format!("auth:{other}")),
                format!("Authentification {label} non reprise : à régler dans l'onglet Auth."),
                Some(
                    params
                        .keys()
                        .map(|k| format!("{k}: …"))
                        .collect::<Vec<_>>()
                        .join("\n"),
                ),
            );
            return None;
        }
    };
    let value = auth_value(&model, None)?;
    if let Value::Object(map) = &value {
        for t in map.values().filter_map(Value::as_str) {
            ctx.scan(t);
        }
    }
    Some(value)
}

/// Texte d'un script : `exec` en lignes ou en texte.
fn script_code(event: &Value) -> String {
    match event.pointer("/script/exec") {
        Some(Value::Array(lines)) => lines
            .iter()
            .map(|l| l.as_str().unwrap_or(""))
            .collect::<Vec<_>>()
            .join("\n"),
        Some(Value::String(s)) => s.clone(),
        _ => String::new(),
    }
}

/// Scripts d'un élément (R5, R6) : tests reconnus en assertions et extractions, le reste en
/// `runtime.scripts` (ou `request.scripts`), exécuté à chaque envoi.
struct Scripts {
    scripts: Vec<Value>,
    assertions: Vec<Value>,
    extractions: Vec<Value>,
}

fn scripts(events: Option<&Value>, at: &At<'_>, ctx: &mut Ctx, recognize: bool) -> Scripts {
    let mut out = Scripts {
        scripts: Vec::new(),
        assertions: Vec::new(),
        extractions: Vec::new(),
    };
    for event in events.and_then(Value::as_array).into_iter().flatten() {
        if is_disabled(event) {
            continue;
        }
        let listen = text(event.get("listen"));
        let code = script_code(event);
        if code.trim().is_empty() {
            continue;
        }
        let (kind, item, block) = match listen.as_str() {
            "prerequest" => ("before-request", ItemKind::PreRequest, "prerequest"),
            "test" => ("tests", ItemKind::Tests, "test"),
            _ => continue,
        };
        let mut rest = code.clone();
        if recognize && listen == "test" {
            let found = tests_code::recognize(&code);
            ctx.counts.assertions += found.assertions.len();
            ctx.counts.extractions += found.extractions.len();
            for (before, after) in found.examples {
                ctx.example(before, after);
            }
            out.assertions.extend(found.assertions);
            out.extractions.extend(found.extractions);
            rest = found.rest;
        }
        if rest.trim().is_empty() {
            continue;
        }
        let rest = rest.trim_end().to_owned();
        out.scripts.push(json!({ "type": kind, "code": rest }));
        ctx.counts.scripts += 1;
        ctx.item(
            at,
            item,
            ItemStatus::ToCheck,
            Some(block),
            "Arnod exécute ce script à chaque envoi (pm émulé) : vérifiez-le, puis « Marquer comme vérifié ».",
            Some(rest),
        );
    }
    out
}

/// Adresse Postman : texte, ou objet (`raw`, `query`, `variable`).
fn url_of(url: Option<&Value>, ctx: &mut Ctx) -> (String, Vec<Value>) {
    let Some(url) = url else {
        return (String::new(), Vec::new());
    };
    if let Some(raw) = url.as_str() {
        ctx.scan(raw);
        return (raw.to_owned(), Vec::new());
    }
    let raw = match url.get("raw").and_then(Value::as_str) {
        Some(raw) => raw.to_owned(),
        None => {
            let host = match url.get("host") {
                Some(Value::Array(parts)) => parts
                    .iter()
                    .map(|p| p.as_str().unwrap_or(""))
                    .collect::<Vec<_>>()
                    .join("."),
                other => text(other),
            };
            let path = match url.get("path") {
                Some(Value::Array(parts)) => parts
                    .iter()
                    .map(|p| p.as_str().unwrap_or(""))
                    .collect::<Vec<_>>()
                    .join("/"),
                other => text(other),
            };
            let protocol = text(url.get("protocol"));
            let base = if protocol.is_empty() {
                host
            } else {
                format!("{protocol}://{host}")
            };
            if path.is_empty() {
                base
            } else {
                format!("{base}/{path}")
            }
        }
    };
    ctx.scan(&raw);
    let mut params = Vec::new();
    for (list, kind) in [(url.get("query"), "query"), (url.get("variable"), "path")] {
        for mut p in pairs(list, ctx) {
            if let Value::Object(map) = &mut p {
                map.insert("type".to_owned(), Value::from(kind));
            }
            params.push(p);
        }
    }
    (raw, params)
}

/// Corps Postman (R4) ; une GraphQL rend `(None, Some(requête, variables))`.
fn body(
    body: Option<&Value>,
    at: &At<'_>,
    ctx: &mut Ctx,
) -> (Option<Value>, Option<(String, String)>) {
    let Some(body) = body.filter(|b| !is_disabled(b)) else {
        return (None, None);
    };
    let mode = text(body.get("mode"));
    match mode.as_str() {
        "raw" => {
            let data = text(body.get("raw"));
            if data.is_empty() {
                return (None, None);
            }
            ctx.scan(&data);
            let language = body
                .pointer("/options/raw/language")
                .and_then(Value::as_str)
                .unwrap_or("text");
            let kind = match language {
                "json" => "json",
                "xml" => "xml",
                _ => "text",
            };
            (Some(json!({ "type": kind, "data": data })), None)
        }
        "urlencoded" => (
            Some(json!({ "type": "form-urlencoded", "data": pairs(body.get("urlencoded"), ctx) })),
            None,
        ),
        "formdata" => {
            let mut parts = Vec::new();
            for p in body
                .get("formdata")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                let name = text(p.get("key"));
                if name.is_empty() {
                    continue;
                }
                let mut map = Map::new();
                map.insert("name".to_owned(), Value::from(name.clone()));
                if text(p.get("type")) == "file" {
                    let files: Vec<Value> = match p.get("src") {
                        Some(Value::Array(list)) => list.clone(),
                        Some(Value::String(s)) if !s.is_empty() => vec![Value::from(s.clone())],
                        _ => Vec::new(),
                    };
                    map.insert("type".to_owned(), Value::from("file"));
                    map.insert("value".to_owned(), Value::Array(files));
                    ctx.item(
                        at,
                        ItemKind::Body,
                        ItemStatus::ToCheck,
                        Some("body:formdata"),
                        format!("Fichier de la partie « {name} » : choisissez-le dans l'onglet Corps, il sera rangé dans fichiers/ du projet."),
                        None,
                    );
                } else {
                    let value = text(p.get("value"));
                    ctx.scan(&value);
                    map.insert("type".to_owned(), Value::from("text"));
                    map.insert("value".to_owned(), Value::from(value));
                }
                let content_type = text(p.get("contentType"));
                if !content_type.is_empty() {
                    map.insert("contentType".to_owned(), Value::from(content_type));
                }
                if is_disabled(p) {
                    map.insert("disabled".to_owned(), Value::Bool(true));
                }
                parts.push(Value::Object(map));
            }
            (
                Some(json!({ "type": "multipart-form", "data": parts })),
                None,
            )
        }
        "file" => {
            let src = text(body.pointer("/file/src"));
            ctx.item(
                at,
                ItemKind::Body,
                ItemStatus::ToCheck,
                Some("body:file"),
                "Fichier du corps : choisissez-le dans l'onglet Corps, il sera rangé dans fichiers/ du projet.",
                (!src.is_empty()).then(|| src.clone()),
            );
            (
                Some(json!({
                    "type": "file",
                    "data": [{ "filePath": src, "contentType": "application/octet-stream", "selected": true }],
                })),
                None,
            )
        }
        "graphql" => {
            let query = text(body.pointer("/graphql/query"));
            let variables = text(body.pointer("/graphql/variables"));
            ctx.scan(&query);
            ctx.scan(&variables);
            (None, Some((query, variables)))
        }
        "" => (None, None),
        other => {
            ctx.item(
                at,
                ItemKind::Body,
                ItemStatus::Skipped,
                Some(&format!("body:{other}")),
                format!("Corps « {other} » sans équivalent, non repris."),
                None,
            );
            (None, None)
        }
    }
}

/// Requête Postman → fichier OpenCollection (HTTP ou GraphQL) ; `None` si elle n'est pas reprise.
fn request(
    item: &Value,
    name: &str,
    seq: usize,
    place: &str,
    out_path: &str,
    inherits: bool,
    ctx: &mut Ctx,
) -> Option<Value> {
    let at = At {
        name,
        place,
        request: Some(out_path),
    };
    let request = item.get("request")?;
    // Une requête écrite en texte seul est un GET de cette adresse.
    let request = match request {
        Value::String(url) => json!({ "method": "GET", "url": url }),
        other => other.clone(),
    };
    let method = text(request.get("method")).to_uppercase();
    let method = if method.is_empty() {
        "GET".to_owned()
    } else {
        method
    };
    let (url, params) = url_of(request.get("url"), ctx);
    let headers = pairs(request.get("header"), ctx);
    let (body, graphql) = body(request.get("body"), &at, ctx);

    let mut info = Map::new();
    info.insert("name".to_owned(), Value::from(name));
    info.insert(
        "type".to_owned(),
        Value::from(if graphql.is_some() { "graphql" } else { "http" }),
    );
    info.insert("seq".to_owned(), json!(seq));
    if let Some(d) = description(request.get("description")) {
        info.insert("description".to_owned(), Value::from(d));
    }

    let mut http = Map::new();
    http.insert("method".to_owned(), Value::from(method));
    http.insert("url".to_owned(), Value::from(url));
    if !headers.is_empty() {
        http.insert("headers".to_owned(), Value::Array(headers));
    }
    if !params.is_empty() {
        http.insert("params".to_owned(), Value::Array(params));
    }
    match (&graphql, body) {
        (Some((query, variables)), _) => {
            let mut gql = Map::new();
            gql.insert("query".to_owned(), Value::from(query.clone()));
            if !variables.trim().is_empty() {
                gql.insert("variables".to_owned(), Value::from(variables.clone()));
            }
            http.insert("body".to_owned(), Value::Object(gql));
        }
        (None, Some(body)) => {
            http.insert("body".to_owned(), body);
        }
        (None, None) => {}
    }
    match request.get("auth") {
        Some(a) => {
            if let Some(a) = auth(a, &at, ctx) {
                http.insert("auth".to_owned(), a);
            }
        }
        // Sans authentification propre, Postman reprend celle du dossier ou de la collection.
        None if inherits => {
            http.insert("auth".to_owned(), Value::from("inherit"));
        }
        None => {}
    }

    let found = scripts(item.get("event"), &at, ctx, true);
    let mut runtime = Map::new();
    if !found.scripts.is_empty() {
        runtime.insert("scripts".to_owned(), Value::Array(found.scripts));
    }
    if !found.assertions.is_empty() {
        runtime.insert("assertions".to_owned(), Value::Array(found.assertions));
    }
    if !found.extractions.is_empty() {
        runtime.insert("actions".to_owned(), Value::Array(found.extractions));
    }
    let responses = item
        .get("response")
        .and_then(Value::as_array)
        .map_or(0, Vec::len);
    if responses > 0 {
        ctx.item(
            &at,
            ItemKind::Option,
            ItemStatus::Skipped,
            Some("response"),
            format!("{responses} exemple(s) de réponse enregistrés dans Postman, non repris."),
            None,
        );
    }

    let mut value = Map::new();
    value.insert("info".to_owned(), Value::Object(info));
    value.insert(
        if graphql.is_some() { "graphql" } else { "http" }.to_owned(),
        Value::Object(http),
    );
    if !runtime.is_empty() {
        value.insert("runtime".to_owned(), Value::Object(runtime));
    }
    Some(Value::Object(value))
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

fn place_of(parent: &str, name: &str) -> String {
    if parent.is_empty() {
        name.to_owned()
    } else {
        format!("{parent} / {name}")
    }
}

/// Ajoute un fichier valide pour le schéma ; sinon, le signale (R2).
fn push(converted: &mut Converted, ctx: &mut Ctx, file: OutFile, name: &str, place: &str) -> bool {
    match schema::check(file.part, &file.value) {
        Ok(()) => {
            converted.files.push(file);
            true
        }
        Err(reason) => {
            ctx.item(
                &At {
                    name,
                    place,
                    request: None,
                },
                ItemKind::Request,
                ItemStatus::Skipped,
                None,
                format!("Non importé : {reason}."),
                None,
            );
            false
        }
    }
}

/// Réglages d'un dossier ou de la collection : authentification, scripts, variables.
fn defaults(source: &Value, at: &At<'_>, ctx: &mut Ctx) -> Map<String, Value> {
    let mut map = Map::new();
    if let Some(a) = source.get("auth").and_then(|a| auth(a, at, ctx)) {
        map.insert("auth".to_owned(), a);
    }
    let variables: Vec<Value> = pairs(source.get("variable"), ctx);
    if !variables.is_empty() {
        map.insert("variables".to_owned(), Value::Array(variables));
    }
    // Les tests d'un dossier valent pour chaque requête : gardés en script, sans conversion.
    let found = scripts(source.get("event"), at, ctx, false);
    if !found.scripts.is_empty() {
        map.insert("scripts".to_owned(), Value::Array(found.scripts));
    }
    map
}

fn has_auth(source: &Value) -> bool {
    source
        .get("auth")
        .is_some_and(|a| !matches!(text(a.get("type")).as_str(), "" | "noauth"))
}

/// Convertit les éléments d'un niveau ; `out` est son chemin d'arrivée.
fn items(
    list: &[Value],
    out: &str,
    place: &str,
    inherits: bool,
    converted: &mut Converted,
    ctx: &mut Ctx,
) {
    let mut taken: HashSet<String> = HashSet::new();
    if out.is_empty() {
        for reserved in crate::tree::RESERVED_DIRS {
            taken.insert(reserved.to_lowercase());
        }
    }
    taken.insert(crate::opencollection::FOLDER_FILE.to_owned());
    for (index, item) in list.iter().enumerate() {
        let name = text(item.get("name")).trim().to_owned();
        let name = if name.is_empty() {
            format!("Élément {}", index + 1)
        } else {
            name
        };
        let item_place = place_of(place, &name);
        if let Some(children) = item.get("item").and_then(Value::as_array) {
            let dir = item_name(&name).unwrap_or_else(|_| slug(&name));
            let dir = free(&mut taken, &dir, "");
            let child_out = join(out, &dir);
            converted.folders.push(child_out.clone());
            ctx.counts.folders += 1;
            let at = At {
                name: &name,
                place: &item_place,
                request: None,
            };
            let mut info = Map::new();
            info.insert("name".to_owned(), Value::from(name.clone()));
            info.insert("type".to_owned(), Value::from("folder"));
            info.insert("seq".to_owned(), json!(index + 1));
            let mut value = Map::new();
            let request = defaults(item, &at, ctx);
            if !request.is_empty() {
                value.insert("request".to_owned(), Value::Object(request));
            }
            if let Some(d) = description(item.get("description")) {
                value.insert("docs".to_owned(), Value::from(d));
            }
            value.insert("info".to_owned(), Value::Object(info));
            push(
                converted,
                ctx,
                OutFile {
                    path: join(&child_out, crate::opencollection::FOLDER_FILE),
                    part: Part::Folder,
                    value: Value::Object(value),
                },
                &name,
                &item_place,
            );
            items(
                children,
                &child_out,
                &item_place,
                inherits || has_auth(item),
                converted,
                ctx,
            );
        } else if item.get("request").is_some() {
            let file_name = free(&mut taken, &slug(&name), ".yml");
            let out_path = join(out, &file_name);
            if let Some(value) = request(item, &name, index + 1, place, &out_path, inherits, ctx)
                && push(
                    converted,
                    ctx,
                    OutFile {
                        path: out_path,
                        part: Part::HttpRequest,
                        value,
                    },
                    &name,
                    &item_place,
                )
            {
                ctx.counts.requests += 1;
            }
        }
    }
}

/// Environnement Postman → `$defs/Environment` (R8) : une valeur `secret` devient une variable
/// locale, sa valeur va au coffre.
fn environment(file: &str, env: &Value, converted: &mut Converted, ctx: &mut Ctx) {
    let name = text(env.get("name")).trim().to_owned();
    let name = if name.is_empty() {
        file.trim_end_matches(ENVIRONMENT_SUFFIX).to_owned()
    } else {
        name
    };
    let at = At {
        name: &name,
        place: &name,
        request: None,
    };
    let mut variables = Vec::new();
    for v in env
        .get("values")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        let key = text(v.get("key"));
        if key.is_empty() {
            continue;
        }
        let value = text(v.get("value"));
        let enabled = v.get("enabled").and_then(Value::as_bool) != Some(false);
        let mut map = Map::new();
        map.insert("name".to_owned(), Value::from(key.clone()));
        if text(v.get("type")) == "secret" {
            map.insert("secret".to_owned(), Value::Bool(true));
            ctx.counts.secrets += 1;
            let known = !value.is_empty() && enabled;
            if known {
                converted.secrets.push(SecretValue {
                    environment: name.clone(),
                    name: key.clone(),
                    value,
                });
            }
            ctx.items.push(ReportItem {
                kind: ItemKind::Env,
                status: if known {
                    ItemStatus::Stored
                } else {
                    ItemStatus::ToFill
                },
                name: key,
                place: name.clone(),
                file: file.to_owned(),
                block: Some("secret".to_owned()),
                request: None,
                detail: if known {
                    "Valeur secrète de Postman : variable locale, rangée au coffre du poste, jamais dans le projet.".to_owned()
                } else {
                    "Valeur secrète sans valeur exportée : renseignez-la dans les environnements du projet.".to_owned()
                },
                code: None,
                step: None,
                proposal: None,
            });
        } else {
            ctx.scan(&value);
            map.insert("value".to_owned(), Value::from(value));
        }
        if !enabled {
            map.insert("disabled".to_owned(), Value::Bool(true));
        }
        variables.push(Value::Object(map));
    }
    let mut value = Map::new();
    value.insert("name".to_owned(), Value::from(name.clone()));
    value.insert("color".to_owned(), Value::from("gray"));
    if !variables.is_empty() {
        value.insert("variables".to_owned(), Value::Array(variables));
    }
    let value = Value::Object(value);
    match schema::check(Part::Environment, &value) {
        Ok(()) => {
            converted.environments.push(value);
            ctx.counts.environments += 1;
        }
        Err(reason) => ctx.item(
            &at,
            ItemKind::Env,
            ItemStatus::Skipped,
            None,
            format!("Environnement non importé : {reason}."),
            None,
        ),
    }
}

/// Convertit une collection Postman lue (R2 à R8).
pub fn convert(collection: &Collection) -> Converted {
    let mut converted = Converted {
        name: collection.name.clone(),
        bru_files: 1 + collection.environments.len(),
        ..Converted::default()
    };
    let mut ctx = Ctx {
        counts: ImportCounts::default(),
        items: Vec::new(),
        examples: Vec::new(),
        shown: HashSet::new(),
        dynamic: BTreeSet::new(),
        file: collection.file.clone(),
    };
    let root = &collection.value;
    let at = At {
        name: &collection.name,
        place: "réglages de la collection",
        request: None,
    };
    converted.defaults = defaults(root, &at, &mut ctx);
    converted.docs = description(root.pointer("/info/description"));
    if let Some(list) = root.get("item").and_then(Value::as_array) {
        items(list, "", "", has_auth(root), &mut converted, &mut ctx);
    }
    for (file, env) in &collection.environments {
        ctx.file = file.clone();
        environment(file, env, &mut converted, &mut ctx);
    }
    converted.counts = ctx.counts;
    converted.items = ctx.items;
    converted.examples = ctx.examples;
    converted
}
