//! Résolution des `{{variables}}` et préparation de l'envoi (R6, R9).

use super::upload::{Upload, UploadPart};
use std::collections::{BTreeMap, BTreeSet};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use percent_encoding::{AsciiSet, CONTROLS, NON_ALPHANUMERIC, utf8_percent_encode};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::{CommandError, CommandErrorKind};
use crate::request::dynamic::{self, Dice};
use crate::request::model::{
    ApiKeyLocation, Auth, AuthKind, BodyKind, CredentialsPlacement, Method, Pair, ParamKind,
    Protocol, Request, TokenPlacement,
};

/// Texte affiché à la place d'un secret (R9).
pub const MASK: &str = "••••";

/// Caractères conservés tels quels dans un paramètre d'adresse.
const UNRESERVED: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'.')
    .remove(b'_')
    .remove(b'~');

/// Comme `encodeURIComponent`, qu'un script peut appeler.
const COMPONENT: &AsciiSet = &UNRESERVED
    .remove(b'!')
    .remove(b'\'')
    .remove(b'(')
    .remove(b')')
    .remove(b'*');

/// Ce que reqwest encode dans une adresse écrite telle quelle : après `?`, puis dans le chemin.
const URL_QUERY: &AsciiSet = &CONTROLS
    .add(b' ')
    .add(b'"')
    .add(b'#')
    .add(b'\'')
    .add(b'<')
    .add(b'>');
const URL_PATH: &AsciiSet = &URL_QUERY
    .remove(b'\'')
    .add(b'?')
    .add(b'^')
    .add(b'`')
    .add(b'{')
    .add(b'}');

/// Variables de l'environnement actif, locales comprises (R6).
#[derive(Debug, Clone, Default)]
pub struct Variables {
    /// Valeur de chaque variable.
    pub values: BTreeMap<String, String>,
    /// Noms des variables secrètes (R9).
    pub secrets: BTreeSet<String>,
    /// Noms de l'environnement, ou du projet, utilisés dans les messages.
    pub environment: String,
}

impl Variables {
    /// Valeurs secrètes non vides, à masquer partout (R9), sous chacune de leurs formes (ES4),
    /// les plus longues d'abord : un secret contenu dans un autre ne le découpe pas, ce qui en
    /// laisserait la fin lisible.
    fn secret_values(&self) -> Vec<String> {
        let mut values: Vec<String> = self
            .secrets
            .iter()
            .filter_map(|name| self.values.get(name))
            .filter(|value| !value.is_empty())
            .flat_map(|value| written_forms(value))
            .collect();
        values.sort_unstable_by(|a, b| b.len().cmp(&a.len()).then_with(|| a.cmp(b)));
        values.dedup();
        values
    }

    /// Lot H : ajoute des valeurs à masquer partout (jeton OAuth 2, cookies `HttpOnly`).
    #[must_use]
    pub fn hiding(&self, values: &[String]) -> Self {
        let mut hidden = self.clone();
        for (index, value) in values.iter().enumerate() {
            let name = format!("\u{0}lot-h-{index}");
            hidden.values.insert(name.clone(), value.clone());
            hidden.secrets.insert(name);
        }
        hidden
    }

    /// Remplace chaque valeur secrète de `text` par `••••` (R9).
    pub fn mask(&self, text: &str) -> String {
        self.mask_owned(text.to_owned())
    }

    /// Comme [`Self::mask`], sans copier un texte où rien n'est à masquer
    /// (corps d'une réponse, jusqu'à 5 Mo).
    pub fn mask_owned(&self, mut text: String) -> String {
        for secret in self.secret_values() {
            if text.contains(&secret) {
                text = text.replace(&secret, MASK);
            }
        }
        text
    }
}

/// Formes sous lesquelles un secret part ou revient (ES4) : tel quel, encodé dans une adresse ou
/// un formulaire, échappé dans un JSON ou un XML, en base64.
fn written_forms(secret: &str) -> [String; 10] {
    let percent = |set| utf8_percent_encode(secret, set).to_string();
    let json = Value::from(secret).to_string();
    [
        secret.to_owned(),
        percent(UNRESERVED),
        percent(UNRESERVED).replace("%20", "+"),
        percent(COMPONENT),
        percent(URL_QUERY),
        percent(URL_PATH),
        json[1..json.len() - 1].to_owned(),
        crate::xml::escape_text(secret),
        crate::xml::escape_attribute(secret),
        STANDARD.encode(secret),
    ]
}

/// Identifiants des en-têtes `Basic` (ES4) : le base64 se relit comme un texte en clair, d'où
/// qu'ils viennent (onglet Auth, en-tête écrit à la main, script).
fn basic_credentials(headers: &[(String, String)]) -> Vec<String> {
    headers
        .iter()
        .filter(|(name, _)| {
            name.eq_ignore_ascii_case("Authorization")
                || name.eq_ignore_ascii_case("Proxy-Authorization")
        })
        .filter_map(|(_, value)| value.trim().split_once(' '))
        .filter(|(scheme, _)| scheme.eq_ignore_ascii_case("Basic"))
        .map(|(_, credentials)| credentials.trim().to_owned())
        .filter(|credentials| !credentials.is_empty())
        .collect()
}

/// Requête prête à partir : variables résolues, authentification appliquée.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Prepared {
    pub method: Method,
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Option<String>,
    /// Délai ; `None` : aucun (R5).
    pub timeout_ms: Option<u64>,
    /// Redirections suivies au plus ; 0 : aucune (R3).
    pub max_redirects: u32,
    /// Valeurs dynamiques tirées, dans l'ordre (`docs/plan-mvp-e-tests-etapes.md`, R9).
    pub drawn: Vec<DrawnValue>,
    /// Variables lues, sans doublon, dans l'ordre de première lecture.
    pub used: Vec<String>,
    /// Lot H : jeton OAuth 2 à obtenir avant l'envoi (`docs/plan-mvp-h-reseau-auth.md`, R8).
    pub oauth2: Option<OAuth2Grant>,
    /// Valeurs ajoutées à l'envoi à masquer partout : identifiants `Basic` encodés (ES4), et,
    /// lot H, jeton et cookies `HttpOnly`.
    pub hidden: Vec<String>,
    /// V3 lot B : corps multipart ou fichier, construit juste avant l'envoi
    /// (`upload::load`) ; `body` montre alors ce qui part, fichiers remplacés par leur taille.
    pub upload: Option<Upload>,
    /// V3 lot B : octets du corps quand ils ne sont pas `body` (multipart, fichier).
    /// Partagés (`Bytes`) : l'envoi les passe à reqwest sans copie.
    pub bytes: Option<bytes::Bytes>,
    /// V3 lot D (R10) : certificat client présenté au serveur, choisi par l'établi d'après
    /// l'environnement et l'hôte de l'adresse.
    pub client_cert: Option<std::sync::Arc<crate::network::client_cert::ClientIdentity>>,
    /// V3 lot D (AU3) : identifiants NTLM, présentés en réponse au défi 401 par `network`.
    pub ntlm: Option<crate::network::ntlm::NtlmGrant>,
    /// V5 lot B (R7) : WS-Security à ajouter à l'enveloppe juste avant l'envoi
    /// (`Prepared::apply_security`), une fois le certificat client connu.
    pub wsse: Option<crate::soap::security::WsseGrant>,
}

impl Prepared {
    /// V3 lot B : lit les fichiers du corps, relatifs à `root` (R1, R3, R4).
    pub fn load_upload(&mut self, root: &std::path::Path) -> Result<(), CommandError> {
        if let Some(upload) = &self.upload {
            let loaded = super::upload::load(upload, root)?;
            self.bytes = Some(loaded.bytes.into());
            self.body = Some(loaded.shown);
        }
        Ok(())
    }

    /// V5 lot B (R7, R8) : ajoute l'en-tête `wsse:Security` à l'enveloppe (corps, ou racine
    /// d'un envoi MTOM), avec le certificat client déjà choisi pour la signature. Le mot de passe
    /// en clair est masqué partout. À appeler avant [`Self::load_upload`].
    pub fn apply_security(&mut self, now_ms: i64) -> Result<(), CommandError> {
        let Some(grant) = self.wsse.take() else {
            return Ok(());
        };
        let mut nonce = [0u8; 16];
        nonce.copy_from_slice(&uuid::Uuid::new_v4().as_bytes()[..]);
        let context = crate::soap::security::Context {
            now_ms,
            nonce,
            identity: self.client_cert.as_deref(),
        };
        let secure = |envelope: &str| {
            crate::soap::security::apply(envelope, &grant, &context)
                .map_err(|message| CommandError::new(CommandErrorKind::InvalidRequest, message))
        };
        if let Some(Upload::Related { envelope, .. }) = self.upload.as_mut() {
            *envelope = secure(envelope)?;
        }
        if let Some(body) = self.body.as_mut() {
            *body = secure(body)?;
        }
        if grant.options.username_token
            && !grant.options.digest
            && !grant.password.is_empty()
            && !self.hidden.contains(&grant.password)
        {
            self.hidden.push(grant.password.clone());
        }
        Ok(())
    }
}

/// Lot H : demande de jeton OAuth 2, variables résolues (R8, R11).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OAuth2Grant {
    pub token_url: String,
    pub client_id: String,
    pub client_secret: String,
    pub scope: String,
    pub credentials: CredentialsPlacement,
    pub placement: TokenPlacement,
    pub token_name: String,
    /// V3 lot D (AU2) : connexion par le navigateur (code d'autorisation) ; `None` : identifiants
    /// client.
    pub login: Option<LoginGrant>,
}

/// V3 lot D (AU2) : code d'autorisation, variables résolues.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoginGrant {
    pub authorization_url: String,
    /// Adresse de retour écrite ; vide : `http://127.0.0.1/callback`, port choisi par Arnod.
    pub callback_url: String,
    pub pkce: bool,
}

/// Valeur dynamique tirée à un envoi (R9, R10).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DrawnValue {
    /// Nom, avec son `$` (`$randomUUID`).
    pub name: String,
    pub value: String,
    /// Où la valeur est partie, si elle y forme seule une valeur
    /// (`request.body.ref`, `request.headers.X-Ref`) : de quoi la garder (R10).
    pub source: Option<String>,
}

/// Résolution en cours : variables connues, valeurs tirées, noms lus ou inconnus.
struct Resolver<'a> {
    variables: &'a Variables,
    dice: &'a mut Dice,
    unknown: BTreeSet<String>,
    drawn: Vec<DrawnValue>,
    used: Vec<String>,
}

impl Resolver<'_> {
    /// Remplace `{{nom}}` ; une valeur dynamique est tirée à chaque occurrence
    /// (R9), un nom inconnu est ajouté à `unknown`.
    fn sub(&mut self, text: &str) -> String {
        let mut out = String::with_capacity(text.len());
        let mut rest = text;
        while let Some(start) = rest.find("{{") {
            out.push_str(&rest[..start]);
            let after = &rest[start + 2..];
            let Some(end) = after.find("}}") else {
                out.push_str(&rest[start..]);
                return out;
            };
            let name = after[..end].trim();
            let raw = &rest[start..start + 2 + end + 2];
            // Une valeur dynamique donnée par l'appelant (copie cURL : laissée telle quelle) prime.
            if dynamic::is_dynamic(name) && !self.variables.values.contains_key(name) {
                // Inconnue, elle part telle quelle : jamais signalée (R1 du plan d'ensemble).
                match dynamic::draw(name, self.dice) {
                    Some(value) => {
                        out.push_str(&value);
                        self.drawn.push(DrawnValue {
                            name: name.to_owned(),
                            value,
                            source: None,
                        });
                    }
                    None => out.push_str(raw),
                }
            } else {
                match self.variables.values.get(name) {
                    Some(value) => {
                        out.push_str(value);
                        if !self.used.iter().any(|n| n == name) {
                            self.used.push(name.to_owned());
                        }
                    }
                    None => {
                        self.unknown.insert(name.to_owned());
                        out.push_str(raw);
                    }
                }
            }
            rest = &after[end + 2..];
        }
        out.push_str(rest);
        out
    }
}

/// `{{$nom}}` seul dans un texte, espaces compris.
fn lone_placeholder(text: &str) -> Option<&str> {
    let inner = text.trim().strip_prefix("{{")?.strip_suffix("}}")?.trim();
    (dynamic::is_dynamic(inner) && !inner.contains("{{")).then_some(inner)
}

/// Met entre guillemets un `{{…}}` écrit hors d'une chaîne JSON (`"n": {{$randomInt}}`),
/// pour lire le modèle du corps comme du JSON.
fn quote_bare(template: &str) -> String {
    let mut out = String::with_capacity(template.len() + 8);
    let mut rest = template;
    while let Some(start) = rest.find("{{") {
        let before = &rest[..start];
        let Some(end) = rest[start..].find("}}").map(|e| start + e + 2) else {
            break;
        };
        out.push_str(before);
        let previous = out.trim_end().chars().last();
        let placeholder = &rest[start..end];
        if matches!(previous, Some(':' | ',' | '[')) {
            out.push('"');
            out.push_str(placeholder);
            out.push('"');
        } else {
            out.push_str(placeholder);
        }
        rest = &rest[end..];
    }
    out.push_str(rest);
    out
}

/// Feuilles d'un document JSON : chemin (`body.a[0].b`) et valeur.
fn leaves(value: &Value, path: &str, out: &mut Vec<(String, Value)>) {
    match value {
        Value::Object(map) => {
            for (key, child) in map {
                leaves(child, &format!("{path}.{key}"), out);
            }
        }
        Value::Array(items) => {
            for (index, child) in items.iter().enumerate() {
                leaves(child, &format!("{path}[{index}]"), out);
            }
        }
        other => out.push((path.to_owned(), other.clone())),
    }
}

fn leaf_text(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        other => other.to_string(),
    }
}

/// Sources des valeurs tirées (R10) : une feuille du corps JSON envoyé, ou un
/// en-tête, écrite `{{$nom}}` seule dans la requête.
fn locate_drawn(
    drawn: &mut [DrawnValue],
    template: &str,
    body: Option<&str>,
    templates: &[(String, String)],
    headers: &[(String, String)],
) {
    let mut taken: Vec<String> = Vec::new();
    let sent = body.and_then(|b| serde_json::from_str::<Value>(b).ok());
    let mut sent_leaves = Vec::new();
    if let Some(sent) = &sent {
        leaves(sent, "body", &mut sent_leaves);
    }
    // Feuilles du corps écrites `{{$nom}}` seules, si le modèle est du JSON.
    let lone: Vec<(String, String)> = serde_json::from_str::<Value>(&quote_bare(template))
        .ok()
        .map(|value| {
            let mut list = Vec::new();
            leaves(&value, "body", &mut list);
            list.into_iter()
                .filter_map(|(path, v)| {
                    let name = lone_placeholder(v.as_str()?)?.to_owned();
                    Some((path, name))
                })
                .collect()
        })
        .unwrap_or_default();
    for draw in drawn.iter_mut() {
        let in_body = sent_leaves.iter().find(|(path, value)| {
            !taken.contains(path)
                && leaf_text(value) == draw.value
                && lone.iter().any(|(p, name)| p == path && *name == draw.name)
        });
        if let Some((path, _)) = in_body {
            taken.push(path.clone());
            draw.source = Some(format!("request.{path}"));
            continue;
        }
        let header = headers
            .iter()
            .zip(templates)
            .find(|((name, value), (_, raw))| {
                *value == draw.value
                    && lone_placeholder(raw) == Some(draw.name.as_str())
                    && !taken.contains(name)
            });
        if let Some(((name, _), _)) = header {
            taken.push(name.clone());
            draw.source = Some(format!("request.headers.{name}"));
        }
    }
}

/// Remplace les `{{…}}` d'un texte (étape variable d'un schéma, `docs/plan-v4.md`) ; une
/// variable inconnue est nommée dans l'erreur.
pub fn substitute(text: &str, variables: &Variables) -> Result<String, CommandError> {
    let mut dice = Dice::new();
    let mut resolver = Resolver {
        variables,
        dice: &mut dice,
        unknown: BTreeSet::new(),
        drawn: Vec::new(),
        used: Vec::new(),
    };
    let out = resolver.sub(text);
    if resolver.unknown.is_empty() {
        return Ok(out);
    }
    let names: Vec<String> = resolver
        .unknown
        .iter()
        .map(|name| format!("« {name} »"))
        .collect();
    Err(CommandError::new(
        CommandErrorKind::UnknownVariable,
        format!(
            "{} sans valeur.",
            if names.len() == 1 {
                format!("Variable {}", names[0])
            } else {
                format!("Variables {}", names.join(", "))
            }
        ),
    ))
}

/// Noms des variables `{{…}}` d'un texte (B6).
pub fn variable_names(text: &str) -> Vec<String> {
    let mut names = Vec::new();
    let mut rest = text;
    while let Some(start) = rest.find("{{") {
        let after = &rest[start + 2..];
        let Some(end) = after.find("}}") else {
            break;
        };
        names.push(after[..end].trim().to_owned());
        rest = &after[end + 2..];
    }
    names
}

fn encode(text: &str) -> String {
    utf8_percent_encode(text, UNRESERVED).to_string()
}

fn active(pairs: &[Pair]) -> impl Iterator<Item = &Pair> {
    pairs
        .iter()
        .filter(|pair| pair.enabled && !pair.name.trim().is_empty())
}

/// Remplace le segment `:name` ou `{name}` d'une adresse (suivi de `/`, `?`,
/// `#` ou de la fin), R1.
fn replace_path_param(url: &str, name: &str, value: &str) -> String {
    let url = replace_marker(url, &format!(":{name}"), value);
    replace_marker(&url, &format!("{{{name}}}"), value)
}

fn replace_marker(url: &str, marker: &str, value: &str) -> String {
    let mut out = String::new();
    let mut rest = url;
    while let Some(index) = rest.find(marker) {
        let after = &rest[index + marker.len()..];
        let boundary = after.is_empty() || after.starts_with(['/', '?', '#']);
        let segment = rest[..index].ends_with('/');
        out.push_str(&rest[..index]);
        if boundary && segment {
            out.push_str(value);
        } else {
            out.push_str(marker);
        }
        rest = after;
    }
    out.push_str(rest);
    out
}

fn has_header(headers: &[(String, String)], name: &str) -> bool {
    headers
        .iter()
        .any(|(header, _)| header.eq_ignore_ascii_case(name))
}

/// Prépare l'envoi (R6) : variables, paramètres, authentification, corps.
///
/// Une variable inconnue bloque l'envoi et est nommée dans le message.
pub fn prepare(request: &Request, variables: &Variables) -> Result<Prepared, CommandError> {
    prepare_with(request, variables, &mut Dice::new())
}

/// V3 lot A : corps JSON d'une requête GraphQL (R5) ; des variables qui ne sont pas un objet
/// JSON arrêtent l'envoi.
pub fn graphql_payload(query: &str, variables: &str) -> Result<String, CommandError> {
    let mut payload = serde_json::Map::new();
    payload.insert("query".to_owned(), Value::from(query));
    if !variables.trim().is_empty() {
        let parsed: Value = serde_json::from_str(variables).map_err(|e| {
            CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!("Les variables GraphQL ne sont pas un JSON lisible : {e}."),
            )
        })?;
        if !parsed.is_object() {
            return Err(CommandError::new(
                CommandErrorKind::InvalidRequest,
                "Les variables GraphQL doivent être un objet JSON ({ \"nom\": valeur }).",
            ));
        }
        payload.insert("variables".to_owned(), parsed);
    }
    Ok(Value::Object(payload).to_string())
}

/// [`prepare`] avec un hasard donné (tests des valeurs dynamiques).
pub fn prepare_with(
    request: &Request,
    variables: &Variables,
    dice: &mut Dice,
) -> Result<Prepared, CommandError> {
    let mut resolver = Resolver {
        variables,
        dice,
        unknown: BTreeSet::new(),
        drawn: Vec::new(),
        used: Vec::new(),
    };
    let mut sub = |text: &str| resolver.sub(text);

    let settings = request.settings.resolve(&request.inherited.settings);
    // Adresse non encodée : les valeurs partent telles quelles (R5).
    let enc = |text: &str| {
        if settings.encode_url {
            encode(text)
        } else {
            text.to_owned()
        }
    };

    let mut url = sub(&request.url);
    // Paramètres de chemin (S8, R1) : `:nom` ou `{nom}` remplacé par la valeur.
    for pair in active(&request.params).filter(|p| p.kind == ParamKind::Path) {
        url = replace_path_param(&url, &sub(&pair.name), &enc(&sub(&pair.value)));
    }
    let mut query: Vec<String> = active(&request.params)
        .filter(|pair| pair.kind == ParamKind::Query)
        .map(|pair| format!("{}={}", enc(&sub(&pair.name)), enc(&sub(&pair.value))))
        .collect();

    let own: Vec<(String, String)> = active(&request.headers)
        .map(|pair| (sub(&pair.name), sub(&pair.value)))
        .collect();
    // Valeurs écrites des en-têtes propres, pour situer une valeur tirée (R10).
    let own_templates: Vec<(String, String)> = active(&request.headers)
        .map(|pair| (pair.name.clone(), pair.value.clone()))
        .collect();
    // En-têtes hérités d'abord, sauf ceux que la requête redéfinit (R4).
    let mut headers: Vec<(String, String)> = request
        .inherited
        .headers
        .iter()
        .filter(|h| !h.name.trim().is_empty() && !has_header(&own, &h.name))
        .map(|h| (sub(&h.name), sub(&h.value)))
        .collect();
    let own_sent = own.clone();
    headers.extend(own);

    // Authentification héritée : celle du dossier ou de la collection (R4).
    let auth: &Auth = match request.auth.kind {
        AuthKind::Inherit => request
            .inherited
            .auth
            .as_ref()
            .map_or(&request.auth, |inherited| &inherited.auth),
        _ => &request.auth,
    };
    let mut oauth2 = None;
    let mut ntlm = None;
    let mut wsse = None;
    match auth.kind {
        // Aucune, héritée sans source, ou autre (non gérée) : rien n'est envoyé.
        AuthKind::None | AuthKind::Inherit | AuthKind::Other => {}
        // V5 lot B (R7) : ajouté à l'enveloppe au dernier moment ; sans effet hors SOAP.
        AuthKind::Wsse => {
            if request.protocol == Protocol::Soap {
                wsse = Some(crate::soap::security::WsseGrant {
                    options: request.soap.security.clone(),
                    username: sub(&auth.username),
                    password: sub(&auth.password),
                });
            }
        }
        AuthKind::Basic => {
            let credentials = format!("{}:{}", sub(&auth.username), sub(&auth.password));
            headers.push((
                "Authorization".to_owned(),
                format!("Basic {}", STANDARD.encode(credentials)),
            ));
        }
        AuthKind::Bearer => {
            headers.push((
                "Authorization".to_owned(),
                format!("Bearer {}", sub(&auth.token)),
            ));
        }
        AuthKind::ApiKey if !auth.name.trim().is_empty() => match auth.location {
            ApiKeyLocation::Header => headers.push((sub(&auth.name), sub(&auth.value))),
            ApiKeyLocation::Query => {
                query.push(format!(
                    "{}={}",
                    enc(&sub(&auth.name)),
                    enc(&sub(&auth.value))
                ));
            }
        },
        AuthKind::ApiKey => {}
        // V3 lot D (AU3) : la négociation se fait à l'envoi, par `network`.
        AuthKind::Ntlm => {
            ntlm = Some(crate::network::ntlm::NtlmGrant {
                username: sub(&auth.username),
                password: sub(&auth.password),
                domain: sub(&auth.domain).trim().to_owned(),
            });
        }
        // Lot H : le jeton est demandé par `network` juste avant l'envoi (R9).
        AuthKind::OAuth2 => {
            let o = &auth.oauth2;
            oauth2 = Some(OAuth2Grant {
                token_url: sub(&o.access_token_url).trim().to_owned(),
                client_id: sub(&o.client_id),
                client_secret: sub(&o.client_secret),
                scope: sub(&o.scope).trim().to_owned(),
                credentials: o.credentials,
                placement: o.token_placement,
                token_name: o.token_name.trim().to_owned(),
                login: (o.flow == crate::request::model::OAuth2Flow::AuthorizationCode).then(
                    || LoginGrant {
                        authorization_url: sub(&o.authorization_url).trim().to_owned(),
                        callback_url: sub(&o.callback_url).trim().to_owned(),
                        pkce: !o.pkce_disabled,
                    },
                ),
            });
        }
    }

    // Seule la variante sélectionnée part (R2).
    let body = &request.body;
    let mut upload = None;
    let mut upload_type = String::new();
    match body.kind {
        BodyKind::Multipart => {
            let boundary = super::upload::boundary();
            upload_type = format!("multipart/form-data; boundary={boundary}");
            let parts = body
                .parts()
                .iter()
                .filter(|p| p.enabled && !p.name.trim().is_empty())
                .map(|p| UploadPart {
                    name: sub(&p.name),
                    value: sub(&p.value),
                    file: p.file,
                    content_type: sub(&p.content_type),
                })
                .collect();
            upload = Some(Upload::Multipart { boundary, parts });
        }
        BodyKind::File => {
            // Chemin et type résolus d'abord : le type se déduit du chemin envoyé.
            let path = sub(body.current().map_or("", |v| v.file.as_str()));
            let written = sub(body.current().map_or("", |v| v.content_type.as_str()));
            upload_type = if written.trim().is_empty() {
                super::upload::guess_type(&path).to_owned()
            } else {
                written.trim().to_owned()
            };
            upload = Some(Upload::File {
                path,
                content_type: upload_type.clone(),
            });
        }
        _ => {}
    }
    // V3 lot A : une requête GraphQL part en JSON `{ query, variables }` (R5).
    let graphql = if request.protocol == Protocol::Graphql {
        let query = sub(&request.graphql.query);
        let variables = sub(&request.graphql.variables);
        Some(graphql_payload(&query, &variables)?)
    } else {
        None
    };
    // V3 lot C : le message d'une connexion WebSocket, envoyé après la poignée de main (R7).
    let websocket =
        (request.protocol == Protocol::Websocket).then(|| sub(&request.websocket.message));
    // V5 lot A : action et pièces jointes d'une requête SOAP ; en-têtes SOAP avant le type de
    // contenu par défaut d'un corps XML (R3).
    let soap = (request.protocol == Protocol::Soap).then(|| {
        let action = sub(&request.soap.action);
        let attachments: Vec<String> = request.soap.attachments.iter().map(|a| sub(a)).collect();
        crate::soap::envelope::add_headers(request.soap.version, &action, &mut headers);
        (action, attachments)
    });
    let (body, content_type) = match body.kind {
        _ if graphql.is_some() => (graphql, Some("application/json")),
        _ if websocket.is_some() => (websocket.filter(|m| !m.is_empty()), None),
        BodyKind::None | BodyKind::Other => (None, None),
        _ if body.is_blank() && soap.is_none() => (None, None),
        BodyKind::Multipart | BodyKind::File => (None, Some(upload_type.as_str())),
        BodyKind::Xml => (Some(sub(body.content())), Some("application/xml")),
        BodyKind::Json => (Some(sub(body.content())), Some("application/json")),
        BodyKind::Text => (Some(sub(body.content())), Some("text/plain; charset=utf-8")),
        BodyKind::Form => {
            let fields: Vec<String> = active(body.fields())
                .map(|pair| format!("{}={}", encode(&sub(&pair.name)), encode(&sub(&pair.value))))
                .collect();
            (
                Some(fields.join("&")),
                Some("application/x-www-form-urlencoded"),
            )
        }
    };
    if let Some(content_type) = content_type
        && !has_header(&headers, "Content-Type")
    {
        headers.push(("Content-Type".to_owned(), content_type.to_owned()));
    }

    let Resolver {
        unknown,
        mut drawn,
        used,
        ..
    } = resolver;
    if !drawn.is_empty() {
        let template = matches!(request.body.kind, BodyKind::Json)
            .then(|| request.body.content())
            .unwrap_or_default();
        let sent_json = matches!(request.body.kind, BodyKind::Json)
            .then_some(body.as_deref())
            .flatten();
        locate_drawn(&mut drawn, template, sent_json, &own_templates, &own_sent);
    }
    if !unknown.is_empty() {
        let names: Vec<String> = unknown.iter().map(|name| format!("« {name} »")).collect();
        return Err(CommandError::new(
            CommandErrorKind::UnknownVariable,
            format!(
                "{} absente de l'environnement {}.",
                if names.len() == 1 {
                    format!("Variable {}", names[0])
                } else {
                    format!("Variables {}", names.join(", "))
                },
                variables.environment
            ),
        ));
    }

    if !query.is_empty() {
        let separator = if url.contains('?') { '&' } else { '?' };
        url.push(separator);
        url.push_str(&query.join("&"));
    }
    let lower = url.to_ascii_lowercase();
    if request.protocol == Protocol::Websocket {
        if !lower.starts_with("ws://") && !lower.starts_with("wss://") {
            return Err(CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!(
                    "L'adresse « {} » doit commencer par ws:// ou wss://.",
                    variables.mask(&url)
                ),
            ));
        }
    } else if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!(
                "L'adresse « {} » doit commencer par http:// ou https://. Renseignez la variable baseUrl de l'environnement ou écrivez l'adresse complète.",
                variables.mask(&url)
            ),
        ));
    }

    let (mut body, mut upload) = (body, upload);
    if let Some((action, attachments)) = soap {
        let message_id = format!("urn:uuid:{}", uuid::Uuid::new_v4());
        let out = crate::soap::envelope::prepare(
            &request.soap,
            body.as_deref().unwrap_or_default(),
            &action,
            &attachments,
            &url,
            &message_id,
        )
        .map_err(|message| CommandError::new(CommandErrorKind::InvalidRequest, message))?;
        if let Some(content_type) = out.content_type {
            headers.retain(|(name, _)| !name.eq_ignore_ascii_case("Content-Type"));
            headers.push(("Content-Type".to_owned(), content_type));
        }
        body = Some(out.body);
        upload = out.upload;
    }

    let hidden = basic_credentials(&headers);
    Ok(Prepared {
        method: request.method,
        url,
        headers,
        body,
        timeout_ms: (settings.timeout_ms > 0).then_some(settings.timeout_ms),
        max_redirects: if settings.follow_redirects {
            settings.max_redirects
        } else {
            0
        },
        drawn,
        used,
        oauth2,
        hidden,
        upload,
        bytes: None,
        client_cert: None,
        ntlm,
        wsse,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::request::model::*;

    fn vars(pairs: &[(&str, &str)], secrets: &[&str]) -> Variables {
        Variables {
            values: pairs
                .iter()
                .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
                .collect(),
            secrets: secrets.iter().map(|s| (*s).to_owned()).collect(),
            environment: "Recette".to_owned(),
        }
    }

    fn request(url: &str) -> Request {
        let mut request = Request::new("t");
        request.url = url.to_owned();
        request
    }

    #[test]
    fn remplace_les_variables_avec_ou_sans_espaces() {
        let v = vars(&[("baseUrl", "https://api.test"), ("id", "42")], &[]);
        let prepared = prepare(&request("{{ baseUrl }}/orders/{{id}}"), &v).unwrap();
        assert_eq!(prepared.url, "https://api.test/orders/42");
    }

    #[test]
    fn variable_inconnue_bloque_et_est_nommee() {
        let v = vars(&[("baseUrl", "https://api.test")], &[]);
        let mut r = request("{{baseUrl}}/x");
        r.auth = Auth {
            kind: AuthKind::Bearer,
            token: "{{token}}".to_owned(),
            ..Auth::default()
        };
        let error = prepare(&r, &v).unwrap_err();
        assert_eq!(error.kind, CommandErrorKind::UnknownVariable);
        assert!(error.message.contains("« token »"), "{}", error.message);
        assert!(error.message.contains("Recette"));
    }

    #[test]
    fn parametres_actifs_encodes() {
        let v = vars(&[("baseUrl", "https://api.test")], &[]);
        let mut r = request("{{baseUrl}}/s");
        r.params = vec![
            Pair::new("q", "a b&c"),
            Pair {
                enabled: false,
                ..Pair::new("off", "x")
            },
        ];
        assert_eq!(
            prepare(&r, &v).unwrap().url,
            "https://api.test/s?q=a%20b%26c"
        );
        r.url = "{{baseUrl}}/s?x=1".into();
        assert_eq!(
            prepare(&r, &v).unwrap().url,
            "https://api.test/s?x=1&q=a%20b%26c"
        );
    }

    #[test]
    fn authentification_basic_bearer_et_cle_dapi() {
        let v = vars(&[("baseUrl", "https://api.test")], &[]);
        let mut r = request("{{baseUrl}}/x");
        r.auth = Auth {
            kind: AuthKind::Basic,
            username: "a".into(),
            password: "b".into(),
            ..Auth::default()
        };
        let p = prepare(&r, &v).unwrap();
        assert!(
            p.headers
                .contains(&("Authorization".into(), "Basic YTpi".into()))
        );
        r.auth = Auth {
            kind: AuthKind::Bearer,
            token: "tok".into(),
            ..Auth::default()
        };
        assert!(
            prepare(&r, &v)
                .unwrap()
                .headers
                .contains(&("Authorization".into(), "Bearer tok".into()))
        );
        r.auth = Auth {
            kind: AuthKind::ApiKey,
            name: "X-Key".into(),
            value: "k".into(),
            ..Auth::default()
        };
        assert!(
            prepare(&r, &v)
                .unwrap()
                .headers
                .contains(&("X-Key".into(), "k".into()))
        );
        r.auth.location = ApiKeyLocation::Query;
        assert_eq!(prepare(&r, &v).unwrap().url, "https://api.test/x?X-Key=k");
    }

    #[test]
    fn corps_et_content_type() {
        let v = vars(&[("baseUrl", "https://api.test")], &[]);
        let mut r = request("{{baseUrl}}/x");
        r.method = Method::Post;
        r.body = Body::raw(BodyKind::Json, "{}");
        let p = prepare(&r, &v).unwrap();
        assert_eq!(p.body.as_deref(), Some("{}"));
        assert!(
            p.headers
                .contains(&("Content-Type".into(), "application/json".into()))
        );
        r.headers
            .push(Pair::new("content-type", "application/vnd.x+json"));
        let p = prepare(&r, &v).unwrap();
        assert_eq!(
            p.headers
                .iter()
                .filter(|(k, _)| k.eq_ignore_ascii_case("content-type"))
                .count(),
            1
        );
    }

    /// `docs/plan-requete-allegee.md`, R1.
    #[test]
    fn ra4_un_corps_json_ou_xml_vide_ne_part_pas() {
        let v = vars(&[("baseUrl", "https://api.test")], &[]);
        let mut r = request("{{baseUrl}}/x");
        r.method = Method::Post;
        let typed = |p: &Prepared| {
            p.headers
                .iter()
                .any(|(name, _)| name.eq_ignore_ascii_case("content-type"))
        };
        for kind in [BodyKind::Json, BodyKind::Xml] {
            for blank in ["", " \n\t"] {
                r.body = Body::raw(kind, blank);
                let p = prepare(&r, &v).unwrap();
                assert_eq!(p.body, None, "{kind:?}");
                assert!(!typed(&p), "{kind:?}");
            }
        }
        // Un type écrit à la main reste ; un texte vide est un choix : il part.
        r.headers
            .push(Pair::new("Content-Type", "application/json"));
        assert!(typed(&prepare(&r, &v).unwrap()));
        r.headers.clear();
        r.body = Body::raw(BodyKind::Text, "");
        let p = prepare(&r, &v).unwrap();
        assert_eq!(p.body.as_deref(), Some(""));
        assert!(typed(&p));
        // Une enveloppe SOAP vidée garde son type : le service dira ce qui manque.
        let mut soap = Request::soap("s");
        soap.url = "https://api.test/soap".to_owned();
        soap.body = Body::raw(BodyKind::Xml, "");
        let p = prepare(&soap, &v).unwrap();
        assert_eq!(p.body.as_deref(), Some(""));
        assert!(
            p.headers
                .contains(&("Content-Type".into(), "text/xml; charset=utf-8".into()))
        );
    }

    #[test]
    fn adresse_sans_schema_refusee() {
        let v = vars(&[("baseUrl", "")], &[]);
        let error = prepare(&request("{{baseUrl}}/x"), &v).unwrap_err();
        assert_eq!(error.kind, CommandErrorKind::InvalidRequest);
    }

    #[test]
    fn les_secrets_sont_masques() {
        let v = vars(&[("token", "s3cret")], &["token"]);
        assert_eq!(v.mask("Bearer s3cret et s3cret"), "Bearer •••• et ••••");
        assert_eq!(v.mask("rien"), "rien");
        assert_eq!(v.mask_owned("Bearer s3cret".to_owned()), "Bearer ••••");
    }

    /// ES4 : un secret encodé se relit ; il est masqué sous chacune des formes où il part.
    #[test]
    fn es4_un_secret_encode_reste_masque() {
        let v = vars(&[("motDePasse", "S3cret & \"d'été\"?<{}")], &["motDePasse"]);
        for (form, text) in [
            (
                "paramètre d'adresse ou formulaire",
                "S3cret%20%26%20%22d%27%C3%A9t%C3%A9%22%3F%3C%7B%7D",
            ),
            (
                "formulaire, espaces en +",
                "S3cret+%26+%22d%27%C3%A9t%C3%A9%22%3F%3C%7B%7D",
            ),
            (
                "encodeURIComponent",
                "S3cret%20%26%20%22d'%C3%A9t%C3%A9%22%3F%3C%7B%7D",
            ),
            (
                "adresse, après ?",
                "S3cret%20&%20%22d%27%C3%A9t%C3%A9%22?%3C{}",
            ),
            (
                "adresse, dans le chemin",
                "S3cret%20&%20%22d'%C3%A9t%C3%A9%22%3F%3C%7B%7D",
            ),
            ("texte JSON", r#"S3cret & \"d'été\"?<{}"#),
            ("texte XML", "S3cret &amp; \"d'été\"?&lt;{}"),
            ("attribut XML", "S3cret &amp; &quot;d'été&quot;?&lt;{}"),
            ("base64", "UzNjcmV0ICYgImQnw6l0w6kiPzx7fQ=="),
        ] {
            assert_eq!(v.mask(&format!("[{text}]")), format!("[{MASK}]"), "{form}");
        }
    }

    /// ES4 : le base64 d'un en-tête `Basic` rend l'identifiant et le mot de passe.
    #[test]
    fn es4_identifiants_basic_a_masquer() {
        let v = vars(
            &[("baseUrl", "https://api.test"), ("motDePasse", "s3cret")],
            &["motDePasse"],
        );
        let shown = |request: &Request| {
            let p = prepare(request, &v).unwrap();
            let v = v.hiding(&p.hidden);
            p.headers
                .iter()
                .map(|(name, value)| format!("{name}: {}", v.mask(value)))
                .collect::<Vec<_>>()
        };
        let mut r = request("{{baseUrl}}/x");
        r.auth = Auth {
            kind: AuthKind::Basic,
            username: "alice".into(),
            password: "{{motDePasse}}".into(),
            ..Auth::default()
        };
        assert_eq!(shown(&r), [format!("Authorization: Basic {MASK}")]);
        // En-tête écrit à la main, ou par un script : « alice:s3cret ».
        r.auth = Auth::default();
        r.headers = vec![
            Pair::new("authorization", "basic YWxpY2U6czNjcmV0"),
            Pair::new("X-Ref", "YWxpY2U"),
        ];
        assert_eq!(
            shown(&r),
            [
                format!("authorization: basic {MASK}"),
                "X-Ref: YWxpY2U".to_owned()
            ]
        );
    }

    #[test]
    fn liste_les_noms_de_variables() {
        assert_eq!(variable_names("{{a}}/x/{{ b }}"), ["a", "b"]);
    }

    #[test]
    fn r9_valeurs_dynamiques_tirees_a_chaque_occurrence() {
        let v = vars(&[("baseUrl", "https://api.test")], &[]);
        let mut r = request("{{baseUrl}}/o/{{$randomInt}}?t={{$timestamp}}");
        r.method = Method::Post;
        r.headers.push(Pair::new("X-Ref", "{{ $guid }}"));
        r.body = Body::raw(
            BodyKind::Json,
            r#"{"ref": "{{$randomUUID}}", "copie": "{{$randomUUID}}", "n": {{$randomInt}}, "x": "{{$hasard}}"}"#,
        );
        let mut dice = Dice::seeded(7, 1_794_495_731_000);
        let p = prepare_with(&r, &v, &mut dice).unwrap();
        let names: Vec<&str> = p.drawn.iter().map(|d| d.name.as_str()).collect();
        assert_eq!(
            names,
            [
                "$randomInt",
                "$timestamp",
                "$guid",
                "$randomUUID",
                "$randomUUID",
                "$randomInt"
            ]
        );
        assert!(p.url.ends_with("?t=1794495731"), "{}", p.url);
        // Une valeur par occurrence ; un nom inconnu part tel quel, sans erreur.
        assert_ne!(p.drawn[3].value, p.drawn[4].value);
        let body = p.body.unwrap();
        assert!(body.contains(&p.drawn[3].value) && body.contains("{{$hasard}}"));
        // Sources (R10) : feuilles du corps et en-tête écrits seuls.
        let sources: Vec<Option<&str>> = p.drawn.iter().map(|d| d.source.as_deref()).collect();
        assert_eq!(
            sources,
            [
                None,
                None,
                Some("request.headers.X-Ref"),
                Some("request.body.ref"),
                Some("request.body.copie"),
                Some("request.body.n"),
            ]
        );
        assert_eq!(p.used, ["baseUrl"]);
    }

    #[test]
    fn un_secret_contenu_dans_un_autre_ne_le_devoile_pas() {
        let v = vars(
            &[("court", "abc"), ("long", "abcdef-123")],
            &["court", "long"],
        );
        assert_eq!(
            v.mask("jeton abcdef-123 puis abc"),
            format!("jeton {MASK} puis {MASK}")
        );
    }
}
