//! Variables connues et inconnues d'une requête (5.1-b ter, R1, R2).

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;

use crate::environment::Environment;
use crate::local::LocalVar;
use crate::request::model::{AuthKind, BodyKind, InheritedVariable, Pair, Request};
use crate::request::resolve::variable_names;

/// Environnement où une variable inconnue de l'environnement actif est définie.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct VariableSource {
    pub environment: String,
    /// Valeur d'une variable partagée ; `None` pour une variable locale.
    pub value: Option<String>,
}

/// Variable utilisée par la requête et absente de l'environnement actif (R2).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UnknownVariable {
    pub name: String,
    /// Autres environnements qui la définissent, dans l'ordre de la chaîne.
    pub defined_in: Vec<VariableSource>,
}

/// Valeur dynamique (`$guid`, `$timestamp`…) : tirée à l'envoi, jamais inconnue
/// (R1 du plan de finalisation).
pub fn is_dynamic(name: &str) -> bool {
    name.starts_with('$')
}

/// Variables connues dans l'environnement `env` (R1) : partagées, locales
/// renseignées sur ce poste (un secret est au coffre), puis `inherited`
/// (dossiers et collection).
pub fn known_names(env: &Environment, locals: &[LocalVar], inherited: &[String]) -> Vec<String> {
    let mut known: BTreeSet<String> = env.variables.iter().map(|v| v.name.clone()).collect();
    for name in &env.locals {
        let set = locals
            .iter()
            .find(|var| var.name == *name)
            .is_some_and(|var| var.secret || var.value.is_some());
        if set {
            known.insert(name.clone());
        }
    }
    known.extend(inherited.iter().cloned());
    known.into_iter().collect()
}

/// Variable connue proposée à la frappe de `{{` (5.1-h, X12 de l'étude des parcours) : d'où
/// vient la valeur retenue à l'envoi, et cette valeur, jamais celle d'un secret.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct KnownVariable {
    pub name: String,
    /// « Recette » (environnement), « locale », « dossier « v2 » », « extraite avant »,
    /// « extraite », « jeu de données ».
    pub source: String,
    /// Valeur connue ; `None` pour un secret, une valeur pas encore extraite ou propre à
    /// chaque cas.
    pub value: Option<String>,
    /// Secret du coffre : sa valeur n'est jamais lue ici.
    pub secret: bool,
}

/// Ce que `request_input` a lu pour nommer la source de chaque variable connue.
pub struct KnownSources<'a> {
    /// Environnement actif.
    pub env: &'a Environment,
    /// Variables locales de cet environnement sur ce poste.
    pub locals: &'a [LocalVar],
    /// Propriétés des dossiers puis variables de la collection, de la plus proche à la plus
    /// lointaine (`Inherited.variables`).
    pub inherited: &'a [InheritedVariable],
    /// Variables extraites par les étapes précédentes du test.
    pub extracted: &'a [String],
    /// Variables d'exécution de la session (valeurs extraites).
    pub runtime: &'a BTreeMap<String, String>,
    /// Colonnes du jeu de données de la requête.
    pub columns: &'a [String],
}

/// Variables connues avec leur source et leur valeur (5.1-h), triées par nom. Pour un même nom,
/// la source qui l'emporte à l'envoi (R15 du plan V4) : cas du jeu de données, variables
/// d'exécution, propriétés du plus proche dossier au plus lointain, environnement, collection.
/// Mêmes noms que `known_names` complété par `request_input` (R1).
pub fn known_variables(sources: &KnownSources) -> Vec<KnownVariable> {
    let mut found: BTreeMap<String, KnownVariable> = BTreeMap::new();
    let mut put = |name: &str, source: &str, value: Option<String>, secret: bool| {
        found.insert(
            name.to_owned(),
            KnownVariable {
                name: name.to_owned(),
                source: source.to_owned(),
                value,
                secret,
            },
        );
    };
    // Du moins prioritaire au plus prioritaire : chaque source remplace la précédente.
    for var in sources.inherited.iter().filter(|v| v.folder.is_empty()) {
        put(&var.name, &var.source, Some(var.value.clone()), false);
    }
    for var in &sources.env.variables {
        put(&var.name, &sources.env.name, Some(var.value.clone()), false);
    }
    for name in &sources.env.locals {
        match sources.locals.iter().find(|var| var.name == *name) {
            Some(var) if var.secret => put(name, "locale", None, true),
            Some(var) if var.value.is_some() => put(name, "locale", var.value.clone(), false),
            _ => {}
        }
    }
    for var in sources
        .inherited
        .iter()
        .filter(|v| !v.folder.is_empty())
        .rev()
    {
        put(&var.name, &var.source, Some(var.value.clone()), false);
    }
    for (name, value) in sources.runtime {
        put(name, "extraite", Some(value.clone()), false);
    }
    for name in sources.extracted {
        put(
            name,
            "extraite avant",
            sources.runtime.get(name).cloned(),
            false,
        );
    }
    for column in sources.columns {
        put(column, "jeu de données", None, false);
    }
    found.into_values().collect()
}

fn active(pairs: &[Pair]) -> impl Iterator<Item = &Pair> {
    pairs.iter().filter(|pair| pair.enabled)
}

/// Textes d'une requête qui partent à l'envoi : adresse, paramètres et en-têtes
/// actifs, hérités compris, authentification, corps sélectionné.
fn sent_texts(request: &Request) -> Vec<&str> {
    let mut texts: Vec<&str> = vec![&request.url];
    for pair in active(&request.params).chain(active(&request.headers)) {
        texts.push(&pair.name);
        texts.push(&pair.value);
    }
    for header in &request.inherited.headers {
        texts.push(&header.name);
        texts.push(&header.value);
    }
    let auth = match request.auth.kind {
        AuthKind::Inherit => request
            .inherited
            .auth
            .as_ref()
            .map_or(&request.auth, |inherited| &inherited.auth),
        _ => &request.auth,
    };
    match auth.kind {
        AuthKind::Basic | AuthKind::Wsse => {
            texts.extend([auth.username.as_str(), auth.password.as_str()]);
        }
        AuthKind::Ntlm => texts.extend([
            auth.username.as_str(),
            auth.password.as_str(),
            auth.domain.as_str(),
        ]),
        AuthKind::Bearer => texts.push(&auth.token),
        AuthKind::ApiKey => texts.extend([auth.name.as_str(), auth.value.as_str()]),
        // Lot H : OAuth 2 (docs/plan-mvp-h-reseau-auth.md).
        AuthKind::OAuth2 => texts.extend([
            auth.oauth2.access_token_url.as_str(),
            auth.oauth2.client_id.as_str(),
            auth.oauth2.client_secret.as_str(),
            auth.oauth2.scope.as_str(),
        ]),
        AuthKind::None | AuthKind::Inherit | AuthKind::Other => {}
    }
    if request.protocol == crate::request::model::Protocol::Graphql {
        texts.push(&request.graphql.query);
        texts.push(&request.graphql.variables);
        return texts;
    }
    match request.body.kind {
        BodyKind::Json | BodyKind::Xml | BodyKind::Text => texts.push(request.body.content()),
        BodyKind::Form => {
            for pair in active(request.body.fields()) {
                texts.push(&pair.name);
                texts.push(&pair.value);
            }
        }
        BodyKind::Multipart => {
            for part in request.body.parts().iter().filter(|p| p.enabled) {
                texts.push(&part.name);
                texts.push(&part.value);
                texts.push(&part.content_type);
            }
        }
        BodyKind::File => texts.push(
            request
                .body
                .current()
                .map_or("", |variant| variant.file.as_str()),
        ),
        BodyKind::None | BodyKind::Other => {}
    }
    texts
}

/// Variables `{{…}}` de ce qui part à l'envoi, dans l'ordre de leur première
/// apparition, valeurs dynamiques comprises.
pub fn written_names(request: &Request) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for text in sent_texts(request) {
        for name in variable_names(text) {
            if !name.is_empty() && !names.contains(&name) {
                names.push(name);
            }
        }
    }
    names
}

/// Variables utilisées par ce qui part à l'envoi, sans les valeurs dynamiques (R1).
pub fn used_names(request: &Request) -> Vec<String> {
    written_names(request)
        .into_iter()
        .filter(|name| !is_dynamic(name))
        .collect()
}

/// Variables utilisées et inconnues (R2), avec les autres environnements de la
/// chaîne qui les définissent.
pub fn unknown(
    used: &[String],
    known: &[String],
    all: &[Environment],
    active: &str,
) -> Vec<UnknownVariable> {
    used.iter()
        .filter(|name| !known.contains(name))
        .map(|name| UnknownVariable {
            name: name.clone(),
            defined_in: all
                .iter()
                .filter(|env| env.name != active)
                .filter_map(|env| {
                    if let Some(var) = env.variables.iter().find(|v| v.name == *name) {
                        Some(VariableSource {
                            environment: env.name.clone(),
                            value: Some(var.value.clone()),
                        })
                    } else {
                        env.locals.contains(name).then(|| VariableSource {
                            environment: env.name.clone(),
                            value: None,
                        })
                    }
                })
                .collect(),
        })
        .collect()
}
