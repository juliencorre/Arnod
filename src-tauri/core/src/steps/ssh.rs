//! SSH des natures du catalogue (V6 lot G, `docs/plan-v6.md`, NA2, NA5, Q2 révisée) : Batch sur
//! un serveur (« Un serveur SSH ») et SFTP (lire ou déposer un fichier). Client `russh`, écrit en
//! Rust, cryptographie par `ring` : ni libssh2 ni OpenSSL à lier.
//!
//! Le serveur joint est celui écrit dans l'étape, rien d'autre (R5). Sa clé est vérifiée contre
//! le `known_hosts` de l'utilisateur, puis contre celui d'Arnod (`set_known_hosts`, dans le
//! dossier de données) : une clé qui a changé est refusée ; un serveur inconnu est accepté et sa
//! clé retenue (comme `StrictHostKeyChecking=accept-new`), ce que le résultat dit. Un mot de passe
//! ou une clé privée (OpenSSH ou PuTTY, sans phrase de passe) vient du champ secret, gardé au
//! coffre (R6).
//!
//! Le travail tourne sur un fil à lui, avec son propre runtime : `execute_in` est appelé hors du
//! fil du runtime, depuis un essai ou un run.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use russh::ChannelMsg;
use russh::client::{self, Handle};
use russh::keys::{HashAlg, PrivateKey, PrivateKeyWithHashAlg, PublicKey, PublicKeyOrCertificate};
use tokio::io::AsyncWriteExt;

use super::batch::{DEFAULT_TIMEOUT as BATCH_TIMEOUT, MAX_OUTPUT, expected_code};
use super::run::{StepRunResult, capitalize, duration_label, ms_label, parse_timeout};
use crate::text::count;

/// Port SSH quand l'adresse n'en donne pas.
pub const DEFAULT_PORT: u16 = 22;
/// Délai de connexion et d'un échange SFTP.
pub const SFTP_TIMEOUT: Duration = Duration::from_secs(30);
/// Taille lue au plus d'un fichier distant.
pub const MAX_READ: u64 = 4 * 1_048_576;
/// Taille d'un fichier déposé au plus.
pub const MAX_UPLOAD: u64 = 50 * 1_048_576;
/// Valeur du champ « Action » qui dépose.
pub const UPLOAD: &str = "Déposer";

static KNOWN_HOSTS: Mutex<Option<PathBuf>> = Mutex::new(None);

/// Fichier `known_hosts` d'Arnod (dossier de données du poste), où une clé vue la première fois
/// est retenue. Sans lui, la clé est acceptée sans être retenue.
pub fn set_known_hosts(path: PathBuf) {
    if let Ok(mut known) = KNOWN_HOSTS.lock() {
        *known = Some(path);
    }
}

fn known_hosts() -> Option<PathBuf> {
    KNOWN_HOSTS.lock().ok().and_then(|known| known.clone())
}

/// Adresse d'un serveur : hôte, port et utilisateur écrit avant `@`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Server {
    pub host: String,
    pub port: u16,
    pub user: Option<String>,
    /// Chemin écrit après l'hôte (`sftp://hôte/chemin`).
    pub path: Option<String>,
}

/// `hôte`, `hôte:port`, `utilisateur@hôte`, `[::1]:2222`, `ssh://…` ou `sftp://…/chemin`.
pub fn parse_server(text: &str) -> Result<Server, String> {
    let text = text.trim();
    let rest = text
        .strip_prefix("ssh://")
        .or_else(|| text.strip_prefix("sftp://"))
        .unwrap_or(text);
    let (authority, path) = match rest.find('/') {
        Some(at) if text.contains("://") => (&rest[..at], Some(rest[at..].to_owned())),
        _ => (rest, None),
    };
    let (user, hostport) = match authority.rsplit_once('@') {
        Some((user, hostport)) => (Some(user.to_owned()).filter(|u| !u.is_empty()), hostport),
        None => (None, authority),
    };
    let (host, port) = if let Some(inner) = hostport.strip_prefix('[') {
        let (host, after) = inner
            .split_once(']')
            .ok_or_else(|| format!("Serveur « {text} » illisible."))?;
        (host, after.strip_prefix(':'))
    } else {
        match hostport.rsplit_once(':') {
            Some((host, port)) => (host, Some(port)),
            None => (hostport, None),
        }
    };
    if host.trim().is_empty() {
        return Err("Serveur vide : écrivez hôte ou hôte:port.".to_owned());
    }
    let port = match port {
        Some(port) => port
            .parse::<u16>()
            .ok()
            .filter(|p| *p > 0)
            .ok_or_else(|| format!("Port « {port} » illisible."))?,
        None => DEFAULT_PORT,
    };
    Ok(Server {
        host: host.trim().to_owned(),
        port,
        user,
        path,
    })
}

/// Mot de passe ou clé privée.
enum Secret {
    None,
    Password(String),
    Key(Arc<PrivateKey>),
}

fn secret(text: &str) -> Result<Secret, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Ok(Secret::None);
    }
    if trimmed.starts_with("-----BEGIN") || trimmed.starts_with("PuTTY-User-Key-File-") {
        return russh::keys::decode_secret_key(trimmed, None)
            .map(|key| Secret::Key(Arc::new(key)))
            .map_err(|_| {
                "Clé privée illisible : une clé OpenSSH ou PuTTY sans phrase de passe est attendue."
                    .to_owned()
            });
    }
    Ok(Secret::Password(text.to_owned()))
}

fn fingerprint(key: &PublicKey) -> String {
    format!(
        "{} {}",
        key.algorithm().as_str(),
        key.fingerprint(HashAlg::Sha256)
    )
}

#[derive(Default)]
struct Verdict {
    /// Clé refusée : pourquoi.
    refused: Option<String>,
    /// Première connexion : ce qui a été retenu.
    learned: Option<String>,
}

struct Client {
    host: String,
    port: u16,
    verdict: Arc<Mutex<Verdict>>,
}

impl Client {
    fn check(&self, key: &PublicKey) -> Result<Option<String>, String> {
        let label = if self.port == DEFAULT_PORT {
            self.host.clone()
        } else {
            format!("{}:{}", self.host, self.port)
        };
        let changed = |line: usize, file: &str| {
            format!(
                "La clé de {label} a changé ({}, ligne {line} de {file}) : connexion refusée. Si le serveur a vraiment changé de clé, retirez l'ancienne de ce fichier.",
                fingerprint(key)
            )
        };
        // known_hosts de l'utilisateur, puis celui d'Arnod.
        match russh::keys::check_known_hosts(&self.host, self.port, key) {
            Ok(true) => return Ok(None),
            Err(russh::keys::Error::KeyChanged { line }) => {
                return Err(changed(line, "~/.ssh/known_hosts"));
            }
            _ => {}
        }
        let Some(file) = known_hosts() else {
            return Ok(Some(format!(
                "Première connexion à {label} : clé {} acceptée.",
                fingerprint(key)
            )));
        };
        match russh::keys::check_known_hosts_path(&self.host, self.port, key, &file) {
            Ok(true) => Ok(None),
            Err(russh::keys::Error::KeyChanged { line }) => {
                Err(changed(line, &file.display().to_string()))
            }
            _ => {
                let _ = russh::keys::known_hosts::learn_known_hosts_path(
                    &self.host, self.port, key, &file,
                );
                Ok(Some(format!(
                    "Première connexion à {label} : clé {} retenue.",
                    fingerprint(key)
                )))
            }
        }
    }
}

impl client::Handler for Client {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server: &PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        let key = match server {
            PublicKeyOrCertificate::PublicKey { key, .. } => key.clone(),
            PublicKeyOrCertificate::Certificate(cert) => PublicKey::from(cert.public_key().clone()),
        };
        let outcome = self.check(&key);
        if let Ok(mut verdict) = self.verdict.lock() {
            match outcome {
                Ok(learned) => verdict.learned = learned,
                Err(refused) => {
                    verdict.refused = Some(refused);
                    return Ok(false);
                }
            }
        }
        Ok(true)
    }
}

/// Session ouverte et authentifiée, avec ce qu'il faut dire de la clé du serveur.
struct Session {
    handle: Handle<Client>,
    learned: Option<String>,
}

fn label(server: &Server) -> String {
    if server.port == DEFAULT_PORT {
        server.host.clone()
    } else {
        format!("{}:{}", server.host, server.port)
    }
}

async fn open(server: &Server, user: &str, secret: Secret) -> Result<Session, String> {
    let verdict = Arc::new(Mutex::new(Verdict::default()));
    let handler = Client {
        host: server.host.clone(),
        port: server.port,
        verdict: verdict.clone(),
    };
    let config = Arc::new(client::Config {
        inactivity_timeout: None,
        ..Default::default()
    });
    let place = label(server);
    let connected = client::connect(config, (server.host.as_str(), server.port), handler).await;
    let refused = verdict.lock().ok().and_then(|v| v.refused.clone());
    if let Some(refused) = refused {
        return Err(refused);
    }
    let mut handle = connected.map_err(|error| match error {
        russh::Error::IO(io) => match io.kind() {
            std::io::ErrorKind::ConnectionRefused => {
                format!("{place} refuse la connexion : aucun serveur SSH sur ce port ?")
            }
            _ => format!("Connexion à {place} impossible : {io}."),
        },
        other => format!("Échange SSH avec {place} impossible : {other}."),
    })?;
    let learned = verdict.lock().ok().and_then(|v| v.learned.clone());
    let auth = match secret {
        Secret::None => handle.authenticate_none(user).await,
        Secret::Password(password) => handle.authenticate_password(user, password).await,
        Secret::Key(key) => {
            let hash = handle
                .best_supported_rsa_hash()
                .await
                .ok()
                .flatten()
                .flatten();
            handle
                .authenticate_publickey(user, PrivateKeyWithHashAlg::new(key, hash))
                .await
        }
    }
    .map_err(|error| format!("Authentification sur {place} impossible : {error}."))?;
    if !auth.success() {
        return Err(format!(
            "Authentification refusée pour « {user} » sur {place} : vérifiez l'utilisateur et la clé ou le mot de passe."
        ));
    }
    Ok(Session { handle, learned })
}

/// Lance `work` sur un fil à lui, avec un runtime à lui.
fn on_own_runtime<T: Send + 'static>(
    work: impl std::future::Future<Output = T> + Send + 'static,
) -> Result<T, String> {
    std::thread::Builder::new()
        .name("arnod-ssh".to_owned())
        .spawn(move || {
            tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .map(|runtime| runtime.block_on(work))
                .map_err(|error| format!("Runtime SSH impossible : {error}."))
        })
        .map_err(|error| format!("Fil SSH impossible : {error}."))?
        .join()
        .map_err(|_| "Le fil SSH s'est arrêté.".to_owned())?
}

fn elapsed(started: Instant) -> u64 {
    u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)
}

/// Cite une valeur pour `sh` : entre apostrophes, une apostrophe écrite `'\''`.
pub fn quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', r"'\''"))
}

/// Commande envoyée au serveur : `cd` dans le dossier de travail d'abord, s'il est donné.
pub fn remote_command(command: &str, directory: &str) -> String {
    let directory = directory.trim();
    if directory.is_empty() {
        command.to_owned()
    } else {
        format!("cd {} && {command}", quote(directory))
    }
}

fn credentials(
    server: &Server,
    values: &BTreeMap<String, String>,
) -> Result<(String, Secret), String> {
    let get = |key: &str| values.get(key).map_or("", String::as_str);
    let user = Some(get("user").trim().to_owned())
        .filter(|u| !u.is_empty())
        .or_else(|| server.user.clone())
        .ok_or_else(|| "Utilisateur vide : écrivez l'utilisateur du serveur.".to_owned())?;
    Ok((user, secret(get("password"))?))
}

fn with_note(mut result: StepRunResult, learned: Option<String>) -> StepRunResult {
    if result.ok
        && let Some(learned) = learned
    {
        result.message = Some(learned);
    }
    result
}

/// Batch sur « Un serveur SSH » : la commande, dans le dossier de travail, avec un délai ;
/// réussie si son code de sortie est celui attendu.
pub fn run_command(command: &str, values: &BTreeMap<String, String>) -> StepRunResult {
    let started = Instant::now();
    if command.trim().is_empty() {
        return StepRunResult::failed("Commande vide.", 0);
    }
    let get = |key: &str| values.get(key).map_or("", String::as_str);
    let server = match parse_server(get("host")) {
        Ok(server) => server,
        Err(message) => return StepRunResult::failed(message, 0),
    };
    let timeout = if get("timeout").trim().is_empty() {
        BATCH_TIMEOUT
    } else {
        match parse_timeout(get("timeout")) {
            Ok(timeout) => timeout,
            Err(message) => return StepRunResult::failed(capitalize(&message), 0),
        }
    };
    let expected = match expected_code(get("exitCode")) {
        Ok(code) => code,
        Err(message) => return StepRunResult::failed(message, 0),
    };
    let (user, secret) = match credentials(&server, values) {
        Ok(found) => found,
        Err(message) => return StepRunResult::failed(message, 0),
    };
    let line = remote_command(command, get("directory"));
    let outcome = on_own_runtime(async move {
        let session = tokio::time::timeout(SFTP_TIMEOUT, open(&server, &user, secret))
            .await
            .map_err(|_| format!("{} ne répond pas.", label(&server)))??;
        let mut channel = session
            .handle
            .channel_open_session()
            .await
            .map_err(|error| format!("Canal SSH refusé : {error}."))?;
        channel
            .exec(true, line)
            .await
            .map_err(|error| format!("Commande refusée par le serveur : {error}."))?;
        let mut output: Vec<u8> = Vec::new();
        let mut cut = false;
        let mut code: Option<u32> = None;
        let mut signal: Option<String> = None;
        let mut keep = |chunk: &[u8]| {
            let room = MAX_OUTPUT.saturating_sub(output.len());
            if chunk.len() > room {
                cut = true;
            }
            output.extend_from_slice(&chunk[..chunk.len().min(room)]);
        };
        let deadline = tokio::time::sleep(timeout.saturating_sub(started.elapsed()));
        tokio::pin!(deadline);
        let finished = loop {
            tokio::select! {
                () = &mut deadline => break false,
                message = channel.wait() => match message {
                    None => break true,
                    Some(ChannelMsg::Data { data }) => keep(&data),
                    Some(ChannelMsg::ExtendedData { data, .. }) => keep(&data),
                    Some(ChannelMsg::ExitStatus { exit_status }) => code = Some(exit_status),
                    Some(ChannelMsg::ExitSignal { signal_name, .. }) => {
                        signal = Some(format!("{signal_name:?}"));
                    }
                    Some(_) => {}
                },
            }
        };
        let _ = channel.close().await;
        let _ = session
            .handle
            .disconnect(russh::Disconnect::ByApplication, "", "fr")
            .await;
        Ok::<_, String>((finished, code, signal, output, cut, session.learned))
    });
    let ms = elapsed(started);
    let (finished, code, signal, output, cut, learned) = match outcome.and_then(|o| o) {
        Ok(found) => found,
        Err(message) => return StepRunResult::failed(message, ms),
    };
    let mut text = String::from_utf8_lossy(&output).into_owned();
    if cut {
        text.push_str("\n… sortie coupée à 64 Ko");
    }
    let mut result = if !finished {
        StepRunResult::failed(
            format!(
                "Délai dépassé ({}) : le canal a été fermé (le serveur arrête ou non la commande selon sa configuration).",
                duration_label(timeout)
            ),
            ms,
        )
    } else {
        match (code, signal) {
            (Some(code), _) if i64::from(code) == i64::from(expected) => StepRunResult {
                ok: true,
                summary: format!("Code de sortie {code} · {}", ms_label(ms)),
                message: None,
                code: Some(code.to_string()),
                table: None,
                output: None,
                duration_ms: ms,
            },
            (Some(code), _) => {
                let mut failed = StepRunResult::failed(
                    format!("Code de sortie {code}, {expected} attendu."),
                    ms,
                );
                failed.code = Some(code.to_string());
                failed
            }
            (None, Some(signal)) => StepRunResult::failed(
                format!("Le traitement a été arrêté par le signal {signal}."),
                ms,
            ),
            (None, None) => {
                StepRunResult::failed("Le serveur a fermé le canal sans code de sortie.", ms)
            }
        }
    };
    result.output = Some(text);
    with_note(result, learned)
}

fn size_label(bytes: u64) -> String {
    if bytes < 1024 {
        count(bytes, "octet", "octets")
    } else if bytes < 1_048_576 {
        format!("{:.1} Ko", bytes as f64 / 1024.0).replace('.', ",")
    } else {
        format!("{:.1} Mo", bytes as f64 / 1_048_576.0).replace('.', ",")
    }
}

/// Fichier du projet à déposer : relatif à `base`, sans en sortir.
fn local_file(written: &str, base: &Path) -> Result<PathBuf, String> {
    let written = written.trim();
    if written.is_empty() {
        return Err("Fichier du projet vide : écrivez le chemin du fichier à déposer.".to_owned());
    }
    let candidate = base.join(written);
    let inside = base
        .canonicalize()
        .ok()
        .zip(candidate.canonicalize().ok())
        .filter(|(base, path)| path.starts_with(base))
        .map(|(_, path)| path);
    match inside {
        Some(path) if path.is_file() => Ok(path),
        Some(_) => Err(format!("« {written} » n'est pas un fichier.")),
        None if candidate.exists() => Err(format!("« {written} » est hors du projet.")),
        None => Err(format!("Fichier « {written} » introuvable.")),
    }
}

fn sftp_error(error: &russh_sftp::client::error::Error, path: &str) -> String {
    use russh_sftp::client::error::Error as E;
    use russh_sftp::protocol::StatusCode;
    match error {
        E::Status(status) => match status.status_code {
            StatusCode::NoSuchFile => format!("« {path} » n'existe pas sur le serveur."),
            StatusCode::PermissionDenied => format!("Accès refusé à « {path} »."),
            _ => format!("Le serveur refuse « {path} » : {}.", status.error_message),
        },
        other => format!("Échange SFTP impossible : {other}."),
    }
}

/// SFTP : lit le fichier distant `subject` (son contenu dans la sortie), ou y dépose un fichier
/// du projet.
pub fn sftp(subject: &str, values: &BTreeMap<String, String>, base: &Path) -> StepRunResult {
    let started = Instant::now();
    let get = |key: &str| values.get(key).map_or("", String::as_str);
    // L'adresse vient de « Serveur », ou du sujet `sftp://utilisateur@hôte:port/chemin`.
    let from_subject = subject.trim().starts_with("sftp://");
    let parsed = if from_subject && get("host").trim().is_empty() {
        parse_server(subject)
    } else {
        parse_server(get("host")).map(|mut server| {
            if from_subject && let Ok(written) = parse_server(subject) {
                server.path = written.path;
            }
            server
        })
    };
    let server = match parsed {
        Ok(server) => server,
        Err(message) => return StepRunResult::failed(message, 0),
    };
    let path = if from_subject {
        server.path.clone().unwrap_or_default()
    } else {
        subject.trim().to_owned()
    };
    if path.is_empty() {
        return StepRunResult::failed("Chemin distant vide.", 0);
    }
    let (user, secret) = match credentials(&server, values) {
        Ok(found) => found,
        Err(message) => return StepRunResult::failed(message, 0),
    };
    let upload = get("mode") == UPLOAD;
    let content = if upload {
        let file = match local_file(get("file"), base) {
            Ok(file) => file,
            Err(message) => return StepRunResult::failed(message, 0),
        };
        match std::fs::metadata(&file) {
            Ok(meta) if meta.len() > MAX_UPLOAD => {
                return StepRunResult::failed("Fichier trop gros : 50 Mo au plus.", 0);
            }
            Err(error) => return StepRunResult::failed(format!("Fichier illisible : {error}."), 0),
            _ => {}
        }
        match std::fs::read(&file) {
            Ok(bytes) => Some(bytes),
            Err(error) => return StepRunResult::failed(format!("Fichier illisible : {error}."), 0),
        }
    } else {
        None
    };
    let remote = path.clone();
    let outcome = on_own_runtime(async move {
        let work = async {
            let session = open(&server, &user, secret).await?;
            let channel = session
                .handle
                .channel_open_session()
                .await
                .map_err(|error| format!("Canal SSH refusé : {error}."))?;
            channel
                .request_subsystem(true, "sftp")
                .await
                .map_err(|error| format!("SFTP refusé par le serveur : {error}."))?;
            let sftp = russh_sftp::client::SftpSession::new(channel.into_stream())
                .await
                .map_err(|error| format!("SFTP refusé par le serveur : {error}."))?;
            let done = match content {
                Some(bytes) => {
                    let mut file = sftp
                        .create(remote.as_str())
                        .await
                        .map_err(|e| sftp_error(&e, &remote))?;
                    file.write_all(&bytes)
                        .await
                        .map_err(|e| format!("Écriture de « {remote} » impossible : {e}."))?;
                    file.shutdown()
                        .await
                        .map_err(|e| format!("Écriture de « {remote} » impossible : {e}."))?;
                    (bytes.len() as u64, None)
                }
                None => {
                    let size = sftp
                        .metadata(remote.as_str())
                        .await
                        .map_err(|e| sftp_error(&e, &remote))?
                        .size
                        .unwrap_or(0);
                    if size > MAX_READ {
                        return Err(format!(
                            "« {remote} » fait {} : 4 Mo au plus sont lus.",
                            size_label(size)
                        ));
                    }
                    let bytes = sftp
                        .read(remote.as_str())
                        .await
                        .map_err(|e| sftp_error(&e, &remote))?;
                    (bytes.len() as u64, Some(bytes))
                }
            };
            let _ = sftp.close().await;
            let _ = session
                .handle
                .disconnect(russh::Disconnect::ByApplication, "", "fr")
                .await;
            Ok::<_, String>((done, session.learned))
        };
        tokio::time::timeout(SFTP_TIMEOUT, work)
            .await
            .map_err(|_| format!("Délai dépassé ({}).", duration_label(SFTP_TIMEOUT)))?
    });
    let ms = elapsed(started);
    let ((size, read), learned) = match outcome.and_then(|o| o) {
        Ok(found) => found,
        Err(message) => return StepRunResult::failed(message, ms),
    };
    let mut result = StepRunResult {
        ok: true,
        summary: if upload {
            format!("Déposé · {} · {}", size_label(size), ms_label(ms))
        } else {
            format!("Lu · {} · {}", size_label(size), ms_label(ms))
        },
        message: None,
        code: None,
        table: None,
        output: None,
        duration_ms: ms,
    };
    if let Some(bytes) = read {
        result.output = Some(match std::str::from_utf8(&bytes) {
            Ok(text) if text.len() > MAX_OUTPUT => {
                let mut end = MAX_OUTPUT;
                while !text.is_char_boundary(end) {
                    end -= 1;
                }
                format!("{}\n… contenu coupé à 64 Ko", &text[..end])
            }
            Ok(text) => text.to_owned(),
            Err(_) => format!("(contenu binaire, {})", size_label(size)),
        });
    }
    with_note(result, learned)
}
