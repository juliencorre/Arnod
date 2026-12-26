//! Test d'après une adresse ou une commande cURL collée dans l'accueil d'un projet
//! (`docs/plan-accueil-du-projet.md`, PA3, R2) : la saisie est comprise en entier, ou refusée.
//! Module pur : `Workbench::create_from_text` range les secrets au coffre et crée le test.

use std::collections::BTreeMap;

use crate::catalog::names::MAX_NAME_CHARS;
use crate::contract::generate::safe_name;
use crate::curl::{self, Ignored, Secret};
use crate::error::{CommandError, CommandErrorKind};
use crate::request::model::{Body, Method, Pair, Request};
use crate::steps::{detect, http};

/// Longueur du nom tiré d'une adresse : il reste la place du numéro d'un nom déjà pris.
const NAME_CHARS: usize = MAX_NAME_CHARS - 4;

/// Longueur de la saisie citée par un refus.
const QUOTED_CHARS: usize = 60;

/// Saisie comprise : un test d'une étape.
#[derive(Debug, Clone, PartialEq)]
pub struct Pasted {
    /// Nom du test et de son étape (« GET orders 42 »).
    pub name: String,
    pub request: Request,
    /// Secrets d'une commande cURL, remplacés par `{{nom}}` dans la requête : à ranger au coffre.
    pub secrets: Vec<Secret>,
    /// Options de la commande cURL sans équivalent, à dire.
    pub ignored: Vec<Ignored>,
}

fn invalid(message: String) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

/// Ce n'est ni une adresse ni une commande : la saisie est citée, raccourcie au besoin.
fn refusal(text: &str) -> CommandError {
    let mut quoted: String = text.chars().take(QUOTED_CHARS).collect();
    if text.chars().count() > QUOTED_CHARS {
        quoted = format!("{}…", quoted.trim_end());
    }
    invalid(format!(
        "« {quoted} » n'est ni une adresse complète (https://…) ni une commande cURL."
    ))
}

/// `text` est une adresse complète : `https://…`, où des variables peuvent tenir une place, ou
/// `{{baseUrl}}/…`, dont la variable porte le début. Deux adresses n'en font pas une.
fn is_address(text: &str) -> bool {
    let mut plain = String::new();
    let mut rest = text;
    while let Some(start) = rest.find("{{") {
        let Some(end) = rest[start..].find("}}") else {
            return false;
        };
        plain.push_str(&rest[..start]);
        // Un port est un nombre : une variable qui en tient la place aussi.
        let in_port = plain
            .rsplit_once(':')
            .is_some_and(|(_, port)| port.chars().all(|c| c.is_ascii_digit()));
        plain.push_str(match (plain.is_empty(), in_port) {
            (true, _) => "http://x",
            (false, true) => "1",
            (false, false) => "x",
        });
        rest = &rest[start + end + 2..];
    }
    plain.push_str(rest);
    let addresses = plain
        .split_whitespace()
        .filter(|word| word.contains("://"))
        .count();
    addresses == 1 && detect::is_url(&plain, &["http".to_owned(), "https".to_owned()])
}

/// Méthode écrite devant l'adresse (« POST https://… ») ; GET sinon.
fn split_method(text: &str) -> (Method, &str) {
    text.split_once(char::is_whitespace)
        .and_then(|(first, rest)| Some((Method::from_name(first)?, rest.trim())))
        .unwrap_or((Method::Get, text))
}

/// Serveur d'une adresse sans chemin, sans l'identifiant qui peut le précéder.
fn server(url: &str) -> &str {
    let rest = url.split_once("://").map_or(url, |(_, rest)| rest);
    let host = rest.split(['/', '?', '#']).next().unwrap_or_default();
    host.rsplit_once('@').map_or(host, |(_, host)| host)
}

/// Nom du test : sa méthode et le chemin de l'adresse (« GET orders 42 »), ou son serveur. Une
/// variable s'y lit comme dans un contrat : `{id}`.
fn name_of(method: Method, url: &str) -> String {
    let path = crate::search::request_path(url);
    let place = if path.trim_matches('/').is_empty() {
        server(url)
    } else {
        path.as_str()
    };
    let place = place.replace("{{", "{").replace("}}", "}");
    let name = safe_name(&format!("{} {place}", method.as_str()), "Nouveau test");
    let short: String = name.chars().take(NAME_CHARS).collect();
    short.trim_end_matches(['.', ' ']).to_owned()
}

fn pasted(method: Method, url: &str) -> Pasted {
    let name = name_of(method, url);
    let mut request = Request::new(name.clone());
    request.method = method;
    request.url = url.to_owned();
    Pasted {
        name,
        request,
        secrets: Vec::new(),
        ignored: Vec::new(),
    }
}

/// Lit `text` : une adresse, avec sa méthode devant au besoin, ou une commande cURL. `known` rend
/// les variables du projet et leur valeur ; il n'est appelé que pour nommer un secret (R3,
/// [`curl::take_secrets_among`]).
pub fn read(
    text: &str,
    known: impl FnOnce() -> Result<BTreeMap<String, Option<String>>, CommandError>,
) -> Result<Pasted, CommandError> {
    let text = text.trim();
    if text.is_empty() {
        return Err(invalid(
            "Collez d'abord une adresse ou une commande cURL.".to_owned(),
        ));
    }
    if !curl::is_curl(text) {
        let (method, url) = split_method(text);
        if !is_address(url) {
            return Err(refusal(text));
        }
        return Ok(pasted(method, url));
    }
    let command = curl::parse(text)
        .map_err(|reason| invalid(format!("Commande cURL illisible : {reason}.")))?;
    if !is_address(&command.url) {
        return Err(invalid(format!(
            "Commande cURL illisible : « {} » n'est pas une adresse complète.",
            command.url
        )));
    }
    let method = Method::from_name(&command.method).ok_or_else(|| {
        invalid(format!(
            "Arnod n'envoie pas la méthode « {} » de cette commande cURL.",
            command.method
        ))
    })?;
    let mut headers = command.headers.clone();
    let mut secrets = curl::take_secrets(&mut headers);
    if !secrets.is_empty() {
        headers = command.headers.clone();
        secrets = curl::take_secrets_among(&mut headers, &known()?);
    }
    let mut read = pasted(method, &command.url);
    read.request.headers = headers
        .into_iter()
        .map(|(name, value)| Pair::new(name, value))
        .collect();
    if let Some(body) = command.body.filter(|body| !body.trim().is_empty()) {
        let kind = http::body_kind(detect::body_type(&command.headers));
        read.request.body = Body::raw(kind, body);
    }
    read.secrets = secrets;
    read.ignored = command.ignored;
    Ok(read)
}

#[cfg(test)]
#[path = "paste_tests.rs"]
mod tests;
