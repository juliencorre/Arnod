//! Réseau du poste (`docs/plan-mvp-h-reseau-auth.md`, lot H) : préférences (proxy, autorités,
//! délai de connexion), client HTTP reconstruit quand elles changent, échecs expliqués, jetons
//! OAuth 2 et cookies gardés par environnement.
//!
//! [`Network`] est tenu par l'établi (`Workbench::network`) et confié à Tauri pour les commandes
//! des préférences, des jetons et des cookies.

pub mod cert;
pub mod client_cert;
pub mod cookies;
pub mod failure;
pub mod ntlm;
pub mod oauth;
pub mod phases;
pub mod prefs;
pub mod project_auth;
pub mod proxy;
pub mod tls;

#[cfg(test)]
pub(crate) mod testcert;
#[cfg(test)]
mod tests;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock, RwLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use reqwest::Url;
use reqwest::redirect::Policy;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::http::{self, Cancel, Failed, HttpResponse, USER_AGENT};
use crate::request::model::{CredentialsPlacement, Method};
use crate::request::resolve::{OAuth2Grant, Prepared};
use crate::secrets::SecretStore;

use self::cert::CertificateInfo;
use self::cookies::{CookieJarView, ProjectJars};
use self::failure::Attempt;
use self::oauth::{Token, TokenCache, TokenKey, TokenStatus};
use self::prefs::{NetworkPrefs, PROXY_SECRET_KEY, ProxyPrefs, StoredAuthority};
use self::proxy::{EffectiveProxy, ProxyMode, SystemProxy, SystemProxySource};
use self::tls::Rejections;

/// Bornes du délai de connexion réglable (1 s à 5 min).
const CONNECT_TIMEOUT_RANGE: (u64, u64) = (1_000, 300_000);

/// Attente du retour du navigateur après la page de connexion OAuth 2 (V3 lot D, AU2).
const LOGIN_TIMEOUT: Duration = Duration::from_secs(300);

fn login_required() -> CommandError {
    CommandError::new(
        CommandErrorKind::InvalidRequest,
        "Connexion OAuth 2 requise : « Se connecter… » dans les réglages de l'authentification ouvre la page de connexion dans votre navigateur.",
    )
}

/// Attend, à l'adresse de retour, le navigateur revenu de la page de connexion ; répond par une
/// page qui dit de revenir dans Arnod. Les autres demandes (favicon…) reçoivent un 404.
async fn wait_return(listener: &tokio::net::TcpListener, path: &str) -> oauth::Returned {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    loop {
        let Ok((mut stream, _)) = listener.accept().await else {
            continue;
        };
        let mut head = Vec::new();
        let mut buf = [0u8; 1024];
        while !head.windows(4).any(|w| w == b"\r\n\r\n") && head.len() < 8192 {
            match stream.read(&mut buf).await {
                Ok(0) | Err(_) => break,
                Ok(n) => head.extend_from_slice(&buf[..n]),
            }
        }
        let text = String::from_utf8_lossy(&head);
        let target = text
            .lines()
            .next()
            .and_then(|line| line.split_whitespace().nth(1))
            .unwrap_or_default()
            .to_owned();
        let returned = oauth::parse_return(&target, path);
        let (status, page) = match &returned {
            None => ("404 Not Found", String::new()),
            Some(r) => (
                "200 OK",
                oauth::return_page(matches!(r, oauth::Returned::Code { .. })),
            ),
        };
        let response = format!(
            "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{page}",
            page.len()
        );
        let _ = stream.write_all(response.as_bytes()).await;
        let _ = stream.shutdown().await;
        if let Some(returned) = returned {
            return returned;
        }
    }
}

/// Redirections suivies par un téléchargement (les paquets des releases GitHub passent par une
/// adresse de stockage).
const DOWNLOAD_REDIRECTS: u32 = 10;

/// Réponse d'un [`Network::raw`] : statut, en-têtes (noms en minuscules), corps.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Exchange {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Exchange {
    /// Valeur d'un en-tête, sans casse sur son nom.
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(n, _)| n.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.as_str())
    }
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(0))
}

/// Où part un envoi : projet et environnement, pour les jetons et les cookies.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Session {
    pub project: Uuid,
    pub environment: String,
}

/// Autorité interne, telle que montrée dans les préférences.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AuthorityView {
    #[serde(flatten)]
    pub info: CertificateInfo,
    pub added_at: u64,
}

/// Préférences réseau vues par l'interface (1.6-e).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct NetworkView {
    pub proxy: ProxyPrefs,
    /// Un mot de passe du proxy est au coffre (jamais sa valeur).
    pub has_proxy_password: bool,
    /// Proxy du système détecté.
    pub system: SystemProxy,
    pub connect_timeout_ms: u64,
    /// Nombre d'autorités du système reconnues.
    pub system_authorities: usize,
    /// Autorités internes ajoutées.
    pub authorities: Vec<AuthorityView>,
}

/// Préférences modifiées par l'interface.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct NetworkPrefsInput {
    pub proxy: ProxyPrefs,
    /// `None` : inchangé ; vide : retiré du coffre.
    #[serde(default)]
    pub proxy_password: Option<String>,
    pub connect_timeout_ms: u64,
}

/// Client construit pour des préférences données.
struct Built {
    tls: rustls::ClientConfig,
    /// Autorités, pour les clients qui présentent un certificat (V3 lot D).
    roots: rustls::RootCertStore,
    proxy: EffectiveProxy,
    connect_timeout_ms: u64,
    /// Clients par redirections suivies et certificat client présenté.
    clients: HashMap<(u32, Option<String>), reqwest::Client>,
}

/// Réseau du poste.
pub struct Network {
    data_dir: OnceLock<PathBuf>,
    secrets: Arc<dyn SecretStore>,
    system: Box<dyn SystemProxySource>,
    prefs: RwLock<NetworkPrefs>,
    built: Mutex<Option<Built>>,
    rejections: Rejections,
    tokens: Mutex<TokenCache>,
    jars: Mutex<HashMap<Uuid, ProjectJars>>,
}

/// V3 lot D (AU3) : remplace l'en-tête `Authorization` de `prepared` par `value`.
fn set_authorization(prepared: &mut Prepared, value: String) {
    prepared
        .headers
        .retain(|(name, _)| !name.eq_ignore_ascii_case("authorization"));
    prepared.headers.push(("Authorization".to_owned(), value));
}

fn busy() -> CommandError {
    CommandError::new(
        CommandErrorKind::Io,
        "L'état du réseau est indisponible : redémarrez l'application.",
    )
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

impl Network {
    pub fn new(secrets: Arc<dyn SecretStore>, system: Box<dyn SystemProxySource>) -> Self {
        Self {
            data_dir: OnceLock::new(),
            secrets,
            system,
            prefs: RwLock::new(NetworkPrefs::default()),
            built: Mutex::new(None),
            rejections: Arc::default(),
            tokens: Mutex::new(TokenCache::default()),
            jars: Mutex::new(HashMap::new()),
        }
    }

    /// Branche le dossier de données : préférences lues, cookies persistants écrits (R1).
    pub fn attach(&self, data_dir: &Path) {
        let _ = self.data_dir.set(data_dir.to_path_buf());
        if let Ok(mut current) = self.prefs.write() {
            *current = prefs::load(data_dir);
        }
        self.invalidate();
    }

    /// Ligne de commande (V2, lot D, R5) : préférences du poste lues (proxy, autorités
    /// internes), sans rien écrire ensuite (ni préférences ni cookies : ceux du run restent en
    /// mémoire).
    pub fn read_prefs(&self, data_dir: &Path) {
        if let Ok(mut current) = self.prefs.write() {
            *current = prefs::load(data_dir);
        }
        self.invalidate();
    }

    fn invalidate(&self) {
        if let Ok(mut built) = self.built.lock() {
            *built = None;
        }
    }

    pub fn prefs(&self) -> NetworkPrefs {
        self.prefs.read().map(|p| p.clone()).unwrap_or_default()
    }

    /// Modifie les préférences, les écrit et reconstruit le client (R1).
    fn update(&self, edit: impl FnOnce(&mut NetworkPrefs)) -> Result<(), CommandError> {
        let mut next = self.prefs();
        edit(&mut next);
        if let Some(dir) = self.data_dir.get() {
            prefs::save(dir, &next)?;
        }
        *self.prefs.write().map_err(|_| busy())? = next;
        self.invalidate();
        Ok(())
    }

    fn proxy_password(&self) -> Option<String> {
        self.secrets.get(PROXY_SECRET_KEY).ok().flatten()
    }

    /// Proxy effectif des envois (R2).
    pub fn effective_proxy(&self) -> EffectiveProxy {
        let prefs = self.prefs();
        match prefs.proxy.mode {
            ProxyMode::None => EffectiveProxy::default(),
            ProxyMode::System => {
                let system = self.system.detect();
                EffectiveProxy {
                    http: system.http,
                    https: system.https,
                    no_proxy: system.no_proxy,
                    ..EffectiveProxy::default()
                }
            }
            ProxyMode::Manual => {
                let manual = prefs.proxy.manual;
                let url = Some(manual.url.trim().to_owned()).filter(|u| !u.is_empty());
                EffectiveProxy {
                    http: url.clone(),
                    https: url,
                    no_proxy: manual.no_proxy,
                    password: (!manual.username.trim().is_empty())
                        .then(|| self.proxy_password())
                        .flatten(),
                    username: manual.username.trim().to_owned(),
                }
            }
        }
    }

    /// Vue des préférences (1.6-e).
    pub fn view(&self) -> NetworkView {
        let prefs = self.prefs();
        NetworkView {
            has_proxy_password: self.proxy_password().is_some_and(|p| !p.is_empty()),
            system: self.system.detect(),
            connect_timeout_ms: prefs.connect_timeout_ms,
            system_authorities: tls::system_root_count(),
            authorities: prefs
                .authorities
                .iter()
                .filter_map(|a| {
                    cert::parse_pem(&a.pem).ok().map(|(_, info)| AuthorityView {
                        info,
                        added_at: a.added_at,
                    })
                })
                .collect(),
            proxy: prefs.proxy,
        }
    }

    /// Enregistre le proxy et le délai de connexion (PR3, PR4).
    pub fn save(&self, input: NetworkPrefsInput) -> Result<NetworkView, CommandError> {
        let url = input.proxy.manual.url.trim();
        if !url.is_empty() && Url::parse(&proxy::normalize(url)).is_err() {
            return Err(invalid(format!(
                "L'adresse du proxy « {url} » est invalide : écrivez hôte:port, par exemple proxy.entreprise.local:8080."
            )));
        }
        match input.proxy_password.as_deref() {
            Some("") => self.secrets.delete(PROXY_SECRET_KEY)?,
            Some(password) => self.secrets.set(PROXY_SECRET_KEY, password)?,
            None => {}
        }
        let timeout = input
            .connect_timeout_ms
            .clamp(CONNECT_TIMEOUT_RANGE.0, CONNECT_TIMEOUT_RANGE.1);
        self.update(|prefs| {
            prefs.proxy = input.proxy;
            prefs.connect_timeout_ms = timeout;
        })?;
        Ok(self.view())
    }

    /// Ajoute une autorité interne (R4, PR5, EC1).
    pub fn add_authority(&self, pem: &str) -> Result<NetworkView, CommandError> {
        let (der, info) = cert::parse_pem(pem)?;
        let known =
            self.prefs().authorities.iter().any(|a| {
                cert::parse_pem(&a.pem).is_ok_and(|(_, i)| i.fingerprint == info.fingerprint)
            });
        if !known {
            let pem = cert::to_pem(&der);
            self.update(|prefs| {
                prefs.authorities.push(StoredAuthority {
                    pem,
                    added_at: now_ms(),
                });
            })?;
        }
        Ok(self.view())
    }

    /// Retire une autorité interne (PR6).
    pub fn remove_authority(&self, fingerprint: &str) -> Result<NetworkView, CommandError> {
        let before = self.prefs().authorities.len();
        self.update(|prefs| {
            prefs.authorities.retain(|a| {
                cert::parse_pem(&a.pem).is_ok_and(|(_, i)| i.fingerprint != fingerprint)
            });
        })?;
        if self.prefs().authorities.len() == before {
            return Err(CommandError::new(
                CommandErrorKind::NotFound,
                "Cette autorité n'est plus dans les préférences.",
            ));
        }
        Ok(self.view())
    }

    /// Client des envois pour `max_redirects`, avec le proxy et le délai de connexion ; avec
    /// `identity`, il présente ce certificat client et ne suit pas une redirection vers un
    /// serveur qui n'est pas listé (V3 lot D, R10).
    fn client(
        &self,
        max_redirects: u32,
        identity: Option<&client_cert::ClientIdentity>,
    ) -> Result<(reqwest::Client, EffectiveProxy, u64), CommandError> {
        let mut built = self.built.lock().map_err(|_| busy())?;
        if built.is_none() {
            let prefs = self.prefs();
            let internal: Vec<Vec<u8>> = prefs
                .authorities
                .iter()
                .filter_map(|a| cert::parse_pem(&a.pem).ok().map(|(der, _)| der))
                .collect();
            let roots = tls::root_store(true, &internal);
            *built = Some(Built {
                tls: tls::client_config(roots.clone(), self.rejections.clone(), None)?,
                roots,
                proxy: self.effective_proxy(),
                connect_timeout_ms: prefs.connect_timeout_ms,
                clients: HashMap::new(),
            });
        }
        let Some(built) = built.as_mut() else {
            return Err(busy());
        };
        let cache_key = (
            max_redirects,
            identity.map(|i| format!("{} {}", i.fingerprint, i.domains.join(" "))),
        );
        if let Some(client) = built.clients.get(&cache_key) {
            return Ok((
                client.clone(),
                built.proxy.clone(),
                built.connect_timeout_ms,
            ));
        }
        let policy = match (max_redirects, identity) {
            (0, _) => Policy::none(),
            (max, None) => Policy::limited(max as usize),
            (max, Some(identity)) => {
                let identity = identity.clone();
                Policy::custom(move |attempt| {
                    if attempt.previous().len() > max as usize {
                        attempt.error("Trop de redirections.")
                    } else if attempt
                        .url()
                        .host_str()
                        .is_some_and(|host| identity.serves(host))
                    {
                        attempt.follow()
                    } else {
                        attempt.stop()
                    }
                })
            }
        };
        let tls = match identity {
            None => built.tls.clone(),
            Some(identity) => tls::client_config(
                built.roots.clone(),
                self.rejections.clone(),
                Some((&identity.chain, &identity.key)),
            )?,
        };
        let mut builder = reqwest::Client::builder()
            .redirect(policy)
            .user_agent(USER_AGENT)
            .connect_timeout(Duration::from_millis(built.connect_timeout_ms))
            .use_preconfigured_tls(tls)
            // Lot K (5.1-c) : DNS et connexion chronométrés pour la chronologie.
            .dns_resolver(std::sync::Arc::new(phases::TimedResolver))
            .connector_layer(phases::TimedConnectLayer);
        if built.proxy.is_direct() {
            builder = builder.no_proxy();
        } else {
            let effective = built.proxy.clone();
            let mut proxy = reqwest::Proxy::custom(move |url| {
                effective
                    .for_url(url.scheme(), url.host_str().unwrap_or_default())
                    .and_then(|p| Url::parse(&p).ok())
            });
            if !built.proxy.username.is_empty() {
                proxy = proxy.basic_auth(
                    &built.proxy.username,
                    built.proxy.password.as_deref().unwrap_or_default(),
                );
            }
            builder = builder.proxy(proxy);
        }
        let client = builder.build().map_err(|e| {
            CommandError::new(
                CommandErrorKind::Network,
                format!("Client HTTP indisponible : {e}."),
            )
        })?;
        built.clients.insert(cache_key, client.clone());
        Ok((client, built.proxy.clone(), built.connect_timeout_ms))
    }

    /// Échange `prepared`, échec expliqué (R5 à R7).
    async fn exchange(
        &self,
        prepared: &Prepared,
        cancel: &Cancel,
    ) -> Result<HttpResponse, CommandError> {
        let url = Url::parse(&prepared.url).ok();
        let host = url
            .as_ref()
            .and_then(|u| u.host_str().map(str::to_ascii_lowercase))
            .unwrap_or_default();
        // R10 : le certificat client ne part qu'aux serveurs listés.
        let identity = prepared.client_cert.as_deref().filter(|i| i.serves(&host));
        let (client, effective, connect_timeout_ms) =
            self.client(prepared.max_redirects, identity)?;
        let used_proxy = url
            .as_ref()
            .and_then(|u| effective.for_url(u.scheme(), &host));
        let started = Instant::now();
        let (sent, measured) =
            phases::measured(&prepared.url, http::send_with(&client, prepared, cancel)).await;
        match sent {
            Ok(mut response) => {
                response.timeline = http::Timeline::of(&response, measured, &prepared.url);
                if response.status == 407
                    && let Some(proxy) = &used_proxy
                {
                    return Err(failure::proxy_auth_response(
                        &prepared.url,
                        proxy,
                        connect_timeout_ms,
                        response.total_ms,
                        measured,
                    ));
                }
                Ok(response)
            }
            Err(Failed::Command(error)) => Err(error),
            Err(Failed::Http(error, elapsed_ms)) => Err(self.explain(
                &error,
                &prepared.url,
                used_proxy,
                connect_timeout_ms,
                (started, elapsed_ms, measured),
            )),
        }
    }

    /// Explique l'échec du client pour `url` (R5 à R7) : certificat refusé depuis `started`,
    /// proxy utilisé, délai de connexion, phases mesurées jusqu'à l'échec (5.1-i).
    fn explain(
        &self,
        error: &reqwest::Error,
        url: &str,
        proxy: Option<String>,
        connect_timeout_ms: u64,
        (started, elapsed_ms, phases): (Instant, u64, phases::Phases),
    ) -> CommandError {
        let host = Url::parse(url)
            .ok()
            .and_then(|u| u.host_str().map(str::to_ascii_lowercase))
            .unwrap_or_default();
        let rejection = self
            .rejections
            .lock()
            .ok()
            .and_then(|mut all| all.remove(&host))
            .filter(|r| r.at >= started);
        failure::classify(
            error,
            &Attempt {
                url,
                proxy,
                connect_timeout_ms,
                elapsed_ms,
                rejection,
                phases,
            },
        )
    }

    /// V2, lot E (R9) : un échange HTTP quelconque par le client du poste (proxy, autorités
    /// internes), pour le transport Git et l'API des forges. Le corps de la réponse est lu en
    /// entier, au plus `max_bytes` ; le statut est rendu tel quel, même en erreur.
    pub async fn raw(
        &self,
        method: &str,
        url: &str,
        headers: &[(String, String)],
        body: Option<Vec<u8>>,
        max_bytes: u64,
    ) -> Result<Exchange, CommandError> {
        let (client, effective, connect_timeout_ms) = self.client(DOWNLOAD_REDIRECTS, None)?;
        let parsed = Url::parse(url).map_err(|_| {
            CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!("L'adresse « {url} » est invalide."),
            )
        })?;
        let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
        let used_proxy = effective.for_url(parsed.scheme(), &host);
        let started = Instant::now();
        let millis = || u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
        let method = reqwest::Method::from_bytes(method.as_bytes()).map_err(|_| {
            CommandError::new(CommandErrorKind::InvalidRequest, "Méthode HTTP invalide.")
        })?;
        let mut request = client.request(method, parsed);
        for (name, value) in headers {
            request = request.header(name.as_str(), value.as_str());
        }
        if let Some(body) = body {
            request = request.body(body);
        }
        let outcome = async {
            let mut response = request.send().await?;
            let status = response.status().as_u16();
            let headers: Vec<(String, String)> = response
                .headers()
                .iter()
                .map(|(name, value)| {
                    (
                        name.as_str().to_owned(),
                        String::from_utf8_lossy(value.as_bytes()).into_owned(),
                    )
                })
                .collect();
            let mut bytes = Vec::new();
            while let Some(chunk) = response.chunk().await? {
                if (bytes.len() + chunk.len()) as u64 > max_bytes {
                    return Ok(Err(CommandError::new(
                        CommandErrorKind::InvalidRequest,
                        format!(
                            "La réponse de {host} dépasse {} Mo : elle est refusée.",
                            max_bytes / (1024 * 1024)
                        ),
                    )));
                }
                bytes.extend_from_slice(&chunk);
            }
            Ok(Ok(Exchange {
                status,
                headers,
                body: bytes,
            }))
        };
        match outcome.await {
            Ok(result) => result,
            Err(error) => Err(self.explain(
                &error,
                url,
                used_proxy,
                connect_timeout_ms,
                (started, millis(), phases::Phases::default()),
            )),
        }
    }

    /// Lot L (`docs/plan-mvp-l-mises-a-jour.md`, R4) : télécharge `url` en binaire par le client
    /// du poste (proxy, autorités internes, délai de connexion), redirections comprises.
    /// `progress(reçus, total annoncé)` suit chaque morceau. Refusé : un statut autre que 2xx,
    /// plus de `max_bytes`, aucune donnée pendant `stall`. `cancel` l'interrompt.
    pub async fn download(
        &self,
        url: &str,
        max_bytes: u64,
        stall: Duration,
        cancel: &Cancel,
        mut progress: impl FnMut(u64, Option<u64>) + Send,
    ) -> Result<Vec<u8>, CommandError> {
        let (client, effective, connect_timeout_ms) = self.client(DOWNLOAD_REDIRECTS, None)?;
        let parsed = Url::parse(url).map_err(|_| {
            CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!("L'adresse du téléchargement « {url} » est invalide."),
            )
        })?;
        let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
        let used_proxy = effective.for_url(parsed.scheme(), &host);
        let started = Instant::now();
        let millis = || u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
        let too_big = || {
            Failed::Command(CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!(
                    "Le fichier téléchargé dépasse {} Mo : il est refusé.",
                    max_bytes / (1024 * 1024)
                ),
            ))
        };
        let fetch = async {
            let mut response = client
                .get(parsed.clone())
                .header(reqwest::header::ACCEPT, "application/octet-stream")
                .send()
                .await
                .map_err(|e| Failed::Http(e, millis()))?;
            let status = response.status();
            if !status.is_success() {
                return Err(Failed::Command(CommandError::new(
                    CommandErrorKind::Network,
                    format!(
                        "Le téléchargement a échoué : réponse {} de {host}.",
                        status.as_u16()
                    ),
                )));
            }
            let total = response.content_length();
            if total.is_some_and(|t| t > max_bytes) {
                return Err(too_big());
            }
            let capacity = usize::try_from(total.unwrap_or(0).min(max_bytes)).unwrap_or(0);
            let mut bytes: Vec<u8> = Vec::with_capacity(capacity);
            loop {
                let chunk = tokio::time::timeout(stall, response.chunk())
                    .await
                    .map_err(|_| {
                        Failed::Command(CommandError::new(
                            CommandErrorKind::Timeout,
                            format!(
                                "Le téléchargement s'est arrêté : rien reçu de {host} depuis {} s.",
                                stall.as_secs()
                            ),
                        ))
                    })?
                    .map_err(|e| Failed::Http(e, millis()))?;
                let Some(chunk) = chunk else { break };
                if (bytes.len() + chunk.len()) as u64 > max_bytes {
                    return Err(too_big());
                }
                bytes.extend_from_slice(&chunk);
                progress(bytes.len() as u64, total);
            }
            Ok(bytes)
        };
        let result = tokio::select! {
            biased;
            () = cancel.cancelled() => Err(Failed::Command(CommandError::new(
                CommandErrorKind::Cancelled,
                "Téléchargement annulé.",
            ))),
            result = fetch => result,
        };
        result.map_err(|failed| match failed {
            Failed::Command(error) => error,
            Failed::Http(error, elapsed_ms) => self.explain(
                &error,
                url,
                used_proxy,
                connect_timeout_ms,
                (started, elapsed_ms, phases::Phases::default()),
            ),
        })
    }

    /// Envoie `prepared` : jeton OAuth 2 et cookies ajoutés, cookies reçus gardés (R9, R12).
    /// Les valeurs ajoutées à masquer vont dans `prepared.hidden`.
    pub async fn send(
        &self,
        prepared: &mut Prepared,
        session: Option<&Session>,
        cancel: &Cancel,
    ) -> Result<HttpResponse, CommandError> {
        self.authorize(prepared, session, cancel).await?;
        let url = Url::parse(&prepared.url).ok();
        let Some(grant) = prepared.ntlm.clone() else {
            let response = self.exchange(prepared, cancel).await?;
            self.keep_cookies(prepared, session, url.as_ref(), &response);
            return Ok(response);
        };
        // V3 lot D (AU3) : négociation NTLM, puis réponse au défi sur la même connexion
        // (le client garde la connexion ouverte entre les deux échanges).
        set_authorization(prepared, ntlm::negotiate());
        let first = self.exchange(prepared, cancel).await?;
        self.keep_cookies(prepared, session, url.as_ref(), &first);
        let Some(challenge) = (first.status == 401)
            .then(|| ntlm::challenge_of(&first.headers))
            .flatten()
        else {
            return Ok(first);
        };
        let answer = ntlm::authenticate(&grant, &challenge);
        if let Some(token) = answer.strip_prefix("NTLM ") {
            prepared.hidden.push(token.to_owned());
        }
        set_authorization(prepared, answer);
        let response = self.exchange(prepared, cancel).await?;
        self.keep_cookies(prepared, session, url.as_ref(), &response);
        Ok(response)
    }

    /// Jeton OAuth 2 et cookies du magasin ajoutés à `prepared` (R9, R12).
    async fn authorize(
        &self,
        prepared: &mut Prepared,
        session: Option<&Session>,
        cancel: &Cancel,
    ) -> Result<(), CommandError> {
        if let Some(grant) = prepared.oauth2.clone() {
            let token = self.token(session, &grant, false, cancel).await?;
            oauth::apply(prepared, &grant, &token.access_token);
        }
        let url = Url::parse(&prepared.url).ok();
        if let (Some(session), Some(url)) = (session, url.as_ref())
            && !prepared
                .headers
                .iter()
                .any(|(n, _)| n.eq_ignore_ascii_case("cookie"))
        {
            let cookie = self.with_jar(session, |jar| jar.header_for(url, now_ms()));
            if let Some((header, hidden)) = cookie.flatten() {
                prepared.headers.push(("Cookie".to_owned(), header));
                prepared.hidden.extend(hidden);
            }
        }
        Ok(())
    }

    /// Cookies reçus dans `response` gardés (R12).
    fn keep_cookies(
        &self,
        prepared: &Prepared,
        session: Option<&Session>,
        url: Option<&Url>,
        response: &HttpResponse,
    ) {
        if let (Some(session), Some(url)) = (session, url) {
            let set_cookies: Vec<&str> = response
                .headers
                .iter()
                .filter(|(n, _)| n.eq_ignore_ascii_case("set-cookie"))
                .map(|(_, v)| v.as_str())
                .collect();
            if !set_cookies.is_empty() {
                let origin = format!("{} {}", prepared.method.as_str(), url.path());
                self.change_jar(session, |jar| {
                    jar.store(url, &set_cookies, &origin, now_ms());
                });
            }
        }
    }

    /// V3 lot C (4.5-c, R7) : connexion WebSocket par le client du poste (proxy, autorités
    /// internes, cookies, jeton OAuth 2). Poignée de main sur `prepared.url` (`ws://` ou
    /// `wss://`), puis le message `prepared.body`, l'attente `wait` (valeurs résolues) et la
    /// fermeture selon `spec`. La réponse est la 101 de la poignée de main, son corps le message
    /// attendu (sinon le dernier reçu), son fil dans `websocket`.
    pub async fn websocket(
        &self,
        prepared: &mut Prepared,
        session: Option<&Session>,
        spec: &crate::request::model::WebsocketSpec,
        wait: Option<&crate::request::model::Assertion>,
        cancel: &Cancel,
    ) -> Result<HttpResponse, CommandError> {
        let invalid =
            |message: String| CommandError::new(CommandErrorKind::InvalidRequest, message);
        let address = crate::websocket::http_url(prepared.url.trim()).map_err(invalid)?;
        self.authorize(prepared, session, cancel).await?;
        let url = Url::parse(&address)
            .map_err(|_| invalid(format!("L'adresse « {} » est invalide.", prepared.url)))?;
        let host = url
            .host_str()
            .map(str::to_ascii_lowercase)
            .unwrap_or_default();
        let identity = prepared.client_cert.as_deref().filter(|i| i.serves(&host));
        let (client, effective, connect_timeout_ms) = self.client(0, identity)?;
        let used_proxy = effective.for_url(url.scheme(), &host);
        let key = crate::websocket::handshake_key();
        let mut builder = client.get(url.clone());
        for (name, value) in http::checked_headers(&prepared.headers)? {
            builder = builder.header(name, value);
        }
        builder = builder
            .header("Connection", "Upgrade")
            .header("Upgrade", "websocket")
            .header("Sec-WebSocket-Version", "13")
            .header("Sec-WebSocket-Key", &key);
        let started = Instant::now();
        let millis = |d: Duration| u64::try_from(d.as_millis()).unwrap_or(u64::MAX);
        let handshake = async {
            match prepared.timeout_ms {
                Some(ms) => tokio::time::timeout(Duration::from_millis(ms), builder.send())
                    .await
                    .map_err(|_| None)?
                    .map_err(Some),
                None => builder.send().await.map_err(Some),
            }
        };
        let sent = tokio::select! {
            biased;
            () = cancel.cancelled() => {
                return Err(CommandError::new(CommandErrorKind::Cancelled, "Envoi annulé."));
            }
            sent = handshake => sent,
        };
        let response = match sent {
            Ok(response) => response,
            Err(None) => {
                return Err(CommandError::new(
                    CommandErrorKind::Network,
                    format!(
                        "La poignée de main WebSocket n'a pas abouti en {}.",
                        crate::websocket::seconds(prepared.timeout_ms.unwrap_or(0))
                    ),
                ));
            }
            Err(Some(error)) => {
                return Err(self.explain(
                    &error,
                    &address,
                    used_proxy,
                    connect_timeout_ms,
                    (
                        started,
                        millis(started.elapsed()),
                        phases::Phases::default(),
                    ),
                ));
            }
        };
        let wait_ms = millis(started.elapsed());
        let status = response.status();
        let headers: Vec<(String, String)> = response
            .headers()
            .iter()
            .map(|(n, v)| {
                (
                    n.as_str().to_owned(),
                    String::from_utf8_lossy(v.as_bytes()).into_owned(),
                )
            })
            .collect();
        let mut result = HttpResponse {
            status: status.as_u16(),
            status_text: status.canonical_reason().unwrap_or("").to_owned(),
            headers,
            body: String::new(),
            truncated: false,
            size_bytes: 0,
            wait_ms,
            receive_ms: 0,
            total_ms: wait_ms,
            timeline: http::Timeline {
                secure: url.scheme() == "https",
                server_ms: wait_ms,
                total_ms: wait_ms,
                ..http::Timeline::default()
            },
            websocket: None,
        };
        self.keep_cookies(prepared, session, Some(&url), &result);
        if status.as_u16() != 101 {
            return Err(CommandError::new(
                CommandErrorKind::Network,
                format!(
                    "Le serveur a refusé la connexion WebSocket (HTTP {}).",
                    status.as_u16()
                ),
            ));
        }
        let accepted = result
            .headers
            .iter()
            .find(|(n, _)| n.eq_ignore_ascii_case("sec-websocket-accept"))
            .map(|(_, v)| v.trim().to_owned());
        if accepted.as_deref() != Some(crate::websocket::accept_of(&key).as_str()) {
            return Err(CommandError::new(
                CommandErrorKind::Network,
                "Le serveur n'a pas accepté la connexion WebSocket (clé de la poignée de main incorrecte).",
            ));
        }
        let mut stream = response.upgrade().await.map_err(|e| {
            CommandError::new(
                CommandErrorKind::Network,
                format!("La connexion WebSocket n'a pas pu s'ouvrir : {e}."),
            )
        })?;
        let message = prepared.body.clone().unwrap_or_default();
        let transcript = crate::websocket::converse(&mut stream, spec, &message, wait, cancel)
            .await
            .map_err(|e| {
                CommandError::new(
                    CommandErrorKind::Network,
                    format!("La connexion WebSocket s'est interrompue : {e}."),
                )
            })?;
        result.body = transcript.body();
        result.size_bytes = result.body.len();
        result.total_ms = wait_ms + transcript.connected_ms;
        result.receive_ms = transcript.connected_ms;
        result.timeline.receive_ms = transcript.connected_ms;
        result.timeline.total_ms = result.total_ms;
        result.websocket = Some(transcript);
        Ok(result)
    }

    // ------------------------------------------------------------ jetons OAuth 2

    /// Jeton de `grant` : celui gardé s'il est frais, sinon demandé (R9).
    pub async fn token(
        &self,
        session: Option<&Session>,
        grant: &OAuth2Grant,
        force: bool,
        cancel: &Cancel,
    ) -> Result<Token, CommandError> {
        let key = TokenKey::of(
            session.map_or(Uuid::nil(), |s| s.project),
            session.map_or("", |s| s.environment.as_str()),
            grant,
        );
        let now = now_ms();
        let kept = self
            .tokens
            .lock()
            .ok()
            .and_then(|cache| cache.get(&key).cloned());
        if !force && let Some(token) = kept.as_ref().filter(|t| t.is_fresh(now)) {
            return Ok(token.clone());
        }
        let token = if grant.login.is_some() {
            // V3 lot D (AU2) : sans connexion, seul le jeton de rafraîchissement renouvelle.
            let Some(refresh) = kept.and_then(|t| t.refresh_token) else {
                return Err(login_required());
            };
            let form = oauth::refresh_form(&refresh, &grant.scope);
            let mut token = self
                .post_token(grant, form, cancel)
                .await
                .map_err(|_| login_required())?;
            token.refresh_token.get_or_insert(refresh);
            token
        } else {
            self.post_token(grant, oauth::form(grant, false), cancel)
                .await?
        };
        if let Ok(mut cache) = self.tokens.lock() {
            cache.put(key, token.clone());
        }
        Ok(token)
    }

    /// V3 lot D (AU2) : connexion par le navigateur du système (code d'autorisation, PKCE S256
    /// sauf s'il est coupé). Le retour est attendu sur ce poste (`127.0.0.1`), 5 minutes au plus ;
    /// le jeton obtenu est gardé en mémoire comme celui des identifiants client. `open` ouvre la
    /// page de connexion (le navigateur du système dans l'application).
    pub async fn login(
        &self,
        session: Option<&Session>,
        grant: &OAuth2Grant,
        open: &(dyn Fn(&str) -> Result<(), String> + Send + Sync),
        cancel: &Cancel,
    ) -> Result<Token, CommandError> {
        let Some(login) = grant.login.as_ref() else {
            return Err(invalid(
                "Cette authentification OAuth 2 ne se connecte pas par le navigateur.",
            ));
        };
        if login.authorization_url.is_empty() {
            return Err(invalid(
                "Renseignez l'URL d'autorisation OAuth 2 dans les réglages de l'authentification.",
            ));
        }
        if grant.token_url.is_empty() {
            return Err(invalid(
                "Renseignez l'URL du jeton OAuth 2 dans les réglages de l'authentification.",
            ));
        }
        let callback = oauth::callback_of(&login.callback_url).map_err(invalid)?;
        let listener = tokio::net::TcpListener::bind(("127.0.0.1", callback.port))
            .await
            .map_err(|e| {
                CommandError::new(
                    CommandErrorKind::Network,
                    format!(
                        "Le retour de la connexion ne peut pas être attendu sur le port {} de ce poste : {e}.",
                        callback.port
                    ),
                )
            })?;
        let port = listener
            .local_addr()
            .map_err(|e| CommandError::new(CommandErrorKind::Network, e.to_string()))?
            .port();
        let redirect = format!("http://127.0.0.1:{port}{}", callback.path);
        let (verifier, challenge) = if login.pkce {
            let (verifier, challenge) = oauth::pkce_pair();
            (Some(verifier), Some(challenge))
        } else {
            (None, None)
        };
        let state = Uuid::new_v4().simple().to_string();
        let page = oauth::authorization_request(
            &login.authorization_url,
            grant,
            &redirect,
            &state,
            challenge.as_deref(),
        );
        open(&page).map_err(|e| {
            CommandError::new(
                CommandErrorKind::Io,
                format!("Le navigateur ne s'est pas ouvert : {e}."),
            )
        })?;
        let returned = tokio::select! {
            biased;
            () = cancel.cancelled() => {
                return Err(CommandError::new(CommandErrorKind::Cancelled, "Connexion annulée."));
            }
            () = tokio::time::sleep(LOGIN_TIMEOUT) => {
                return Err(CommandError::new(
                    CommandErrorKind::Network,
                    "Aucune réponse du navigateur en 5 minutes : la connexion est abandonnée.",
                ));
            }
            returned = wait_return(&listener, &callback.path) => returned,
        };
        let code = match returned {
            oauth::Returned::Refused(reason) => {
                return Err(CommandError::new(
                    CommandErrorKind::Network,
                    format!("Le serveur a refusé la connexion : {reason}."),
                ));
            }
            oauth::Returned::Code { code, state: got } if got == state => code,
            oauth::Returned::Code { .. } => {
                return Err(CommandError::new(
                    CommandErrorKind::Network,
                    "La réponse de connexion ne correspond pas à la demande : recommencez.",
                ));
            }
        };
        let form = oauth::code_form(&code, &redirect, verifier.as_deref());
        let token = self.post_token(grant, form, cancel).await?;
        let key = TokenKey::of(
            session.map_or(Uuid::nil(), |s| s.project),
            session.map_or("", |s| s.environment.as_str()),
            grant,
        );
        if let Ok(mut cache) = self.tokens.lock() {
            cache.put(key, token.clone());
        }
        Ok(token)
    }

    /// Demande un jeton au serveur avec le formulaire `form`, identifiants du client présentés
    /// selon `grant.credentials` (un client public, sans secret, ne donne que son identifiant).
    async fn post_token(
        &self,
        grant: &OAuth2Grant,
        mut form: Vec<(String, String)>,
        cancel: &Cancel,
    ) -> Result<Token, CommandError> {
        if grant.token_url.is_empty() {
            return Err(invalid(
                "Renseignez l'URL du jeton OAuth 2 dans les réglages du projet.",
            ));
        }
        let public = grant.login.is_some() && grant.client_secret.is_empty();
        let in_body = grant.credentials == CredentialsPlacement::Body || public;
        if in_body {
            form.push(("client_id".to_owned(), grant.client_id.clone()));
            if !public {
                form.push(("client_secret".to_owned(), grant.client_secret.clone()));
            }
        }
        let encode = oauth::url_encode;
        let body = form
            .iter()
            .map(|(k, v)| format!("{}={}", encode(k), encode(v)))
            .collect::<Vec<_>>()
            .join("&");
        let mut headers = vec![
            (
                "Content-Type".to_owned(),
                "application/x-www-form-urlencoded".to_owned(),
            ),
            ("Accept".to_owned(), "application/json".to_owned()),
        ];
        if !in_body {
            use base64::Engine;
            let credentials = format!(
                "{}:{}",
                encode(&grant.client_id),
                encode(&grant.client_secret)
            );
            headers.push((
                "Authorization".to_owned(),
                format!(
                    "Basic {}",
                    base64::engine::general_purpose::STANDARD.encode(credentials)
                ),
            ));
        }
        let request = Prepared {
            method: Method::Post,
            url: grant.token_url.clone(),
            headers,
            body: Some(body),
            timeout_ms: Some(30_000),
            max_redirects: 0,
            drawn: Vec::new(),
            used: Vec::new(),
            oauth2: None,
            hidden: Vec::new(),
            upload: None,
            bytes: None,
            client_cert: None,
            ntlm: None,
            wsse: None,
        };
        let response = self.exchange(&request, cancel).await?;
        oauth::parse_response(response.status, &response.body, now_ms()).map_err(|reason| {
            CommandError::new(
                CommandErrorKind::Network,
                format!(
                    "Le jeton OAuth 2 n'a pas été obtenu de {} : {reason}. Vérifiez l'identifiant, le secret et la portée dans les réglages du projet.",
                    grant.token_url
                ),
            )
        })
    }

    /// État du jeton d'un environnement (OA3).
    pub fn token_status(&self, project: Uuid, environment: &str) -> Option<TokenStatus> {
        self.tokens
            .lock()
            .ok()
            .and_then(|cache| cache.status(project, environment))
    }

    /// Oublie les jetons d'un environnement (OA3).
    pub fn forget_tokens(&self, project: Uuid, environment: &str) {
        if let Ok(mut cache) = self.tokens.lock() {
            cache.forget(project, environment);
        }
    }

    // ------------------------------------------------------------ cookies

    fn with_jar<T>(&self, session: &Session, read: impl FnOnce(&cookies::Jar) -> T) -> Option<T> {
        let mut all = self.jars.lock().ok()?;
        let jars = self.project_jars(&mut all, session.project);
        Some(read(jars.entry(session.environment.clone()).or_default()))
    }

    fn project_jars<'a>(
        &self,
        all: &'a mut HashMap<Uuid, ProjectJars>,
        project: Uuid,
    ) -> &'a mut ProjectJars {
        all.entry(project).or_insert_with(|| {
            self.data_dir
                .get()
                .map(|dir| cookies::load(dir, project, now_ms()))
                .unwrap_or_default()
        })
    }

    /// Modifie les cookies d'un environnement et écrit les persistants.
    fn change_jar(&self, session: &Session, change: impl FnOnce(&mut cookies::Jar)) {
        let Ok(mut all) = self.jars.lock() else {
            return;
        };
        let jars = self.project_jars(&mut all, session.project);
        let jar = jars.entry(session.environment.clone()).or_default();
        change(jar);
        jar.purge(now_ms());
        if let Some(dir) = self.data_dir.get() {
            let _ = cookies::save(dir, session.project, jars);
        }
    }

    /// Cookies gardés d'un environnement, ceux qui couvrent `host` (CK2).
    pub fn cookies(&self, session: &Session, host: Option<&str>) -> CookieJarView {
        self.with_jar(session, |jar| {
            jar.view(&session.environment, host, now_ms())
        })
        .unwrap_or_else(|| cookies::Jar::default().view(&session.environment, host, now_ms()))
    }

    /// Vide les cookies d'un domaine, ou tous (CK3).
    pub fn clear_cookies(&self, session: &Session, domain: Option<&str>) {
        self.change_jar(session, |jar| jar.clear(domain));
    }

    /// Renvoie ou non les cookies d'un domaine (CK4).
    pub fn set_cookie_sending(&self, session: &Session, domain: &str, enabled: bool) {
        self.change_jar(session, |jar| jar.set_sending(domain, enabled));
    }
}
