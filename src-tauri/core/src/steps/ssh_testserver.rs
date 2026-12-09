//! Serveur SSH de test (V6 lot G) : `russh`, sur `127.0.0.1`, sans shell ni disque. Partagé par
//! les tests du cœur (`ssh_tests.rs`) et l'exemple `serveur_ssh` des e2e.
//!
//! - Authentification : `USER` avec `PASSWORD`, ou la clé de `client_key()`.
//! - Commande (`exec`) : un interprète factice, le même sous Linux et sous Windows. Un préfixe
//!   `cd '<dossier>' && ` est reconnu (`/introuvable` échoue) ; puis `echo …`, `pwd`, `exit N`,
//!   `sleep N`, `beaucoup` (100 Ko de sortie), `erreur` (sur la sortie d'erreur, code 3).
//!   Chaque commande reçue est gardée (`Running::commands`).
//! - SFTP : fichiers en mémoire (`Running::files`) ; `/interdit/…` refuse l'accès.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use russh::keys::PrivateKey;
use russh::keys::ssh_key::private::Ed25519Keypair;
use russh::server::{Auth, Msg, Session, VerifiedPublicKey};
use russh::{Channel, ChannelId};
use russh_sftp::protocol::{
    Attrs, Data, FileAttributes, Handle, OpenFlags, SftpHandle, SftpString, Status, StatusCode,
};

/// Utilisateur accepté.
pub const USER: &str = "recette";
/// Son mot de passe.
pub const PASSWORD: &str = "motdepasse-de-test";

/// Clé d'hôte tirée d'une graine : une graine, une clé.
pub fn host_key(seed: u8) -> PrivateKey {
    PrivateKey::from(Ed25519Keypair::from_seed(&[seed; 32]))
}

/// Clé du client acceptée par le serveur.
pub fn client_key() -> PrivateKey {
    PrivateKey::from(Ed25519Keypair::from_seed(&[42; 32]))
}

/// Clé du client au format OpenSSH, comme on la colle dans le champ secret.
pub fn client_key_text() -> String {
    client_key()
        .to_openssh(russh::keys::ssh_key::LineEnding::LF)
        .map(|text| text.to_string())
        .unwrap_or_default()
}

type Files = Arc<Mutex<HashMap<String, Vec<u8>>>>;

/// Serveur lancé : son port, ce qu'il a reçu.
#[derive(Clone)]
pub struct Running {
    pub port: u16,
    pub files: Files,
    pub commands: Arc<Mutex<Vec<String>>>,
}

impl Running {
    pub fn commands(&self) -> Vec<String> {
        self.commands.lock().map(|c| c.clone()).unwrap_or_default()
    }

    pub fn file(&self, path: &str) -> Option<Vec<u8>> {
        self.files.lock().ok().and_then(|f| f.get(path).cloned())
    }

    pub fn put(&self, path: &str, content: &[u8]) {
        if let Ok(mut files) = self.files.lock() {
            files.insert(path.to_owned(), content.to_vec());
        }
    }
}

/// Lance le serveur sur `127.0.0.1:port` (0 : port libre), sur un fil et un runtime à lui.
pub fn start(seed: u8, port: u16) -> std::io::Result<Running> {
    let listener = std::net::TcpListener::bind(("127.0.0.1", port))?;
    listener.set_nonblocking(true)?;
    let port = listener.local_addr()?.port();
    let key = host_key(seed);
    let running = Running {
        port,
        files: Arc::default(),
        commands: Arc::default(),
    };
    let shared = running.clone();
    std::thread::spawn(move || {
        let Ok(runtime) = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()
        else {
            return;
        };
        runtime.block_on(async move {
            let Ok(listener) = tokio::net::TcpListener::from_std(listener) else {
                return;
            };
            let config = Arc::new(russh::server::Config {
                keys: vec![key],
                auth_rejection_time: Duration::from_millis(10),
                auth_rejection_time_initial: Some(Duration::ZERO),
                inactivity_timeout: Some(Duration::from_secs(120)),
                ..Default::default()
            });
            while let Ok((stream, _)) = listener.accept().await {
                let handler = Connection {
                    state: shared.clone(),
                    channels: HashMap::new(),
                };
                let config = config.clone();
                tokio::spawn(async move {
                    if let Ok(session) = russh::server::run_stream(config, stream, handler).await {
                        let _ = session.await;
                    }
                });
            }
        });
    });
    Ok(running)
}

struct Connection {
    state: Running,
    channels: HashMap<ChannelId, Channel<Msg>>,
}

/// Ce que l'interprète factice répond : sortie, sortie d'erreur, code, attente.
struct Reply {
    out: Vec<u8>,
    err: Vec<u8>,
    code: u32,
    wait: Duration,
}

fn interpret(line: &str) -> Reply {
    let mut reply = Reply {
        out: Vec::new(),
        err: Vec::new(),
        code: 0,
        wait: Duration::ZERO,
    };
    let mut dir = format!("/home/{USER}");
    let mut command = line.trim();
    if let Some(rest) = command.strip_prefix("cd '")
        && let Some((written, after)) = rest.split_once("' && ")
    {
        dir = written.replace(r"'\''", "'");
        command = after.trim();
        if dir == "/introuvable" {
            reply.err = format!("sh: cd: {dir}: No such file or directory\n").into_bytes();
            reply.code = 2;
            return reply;
        }
    }
    let (name, args) = command.split_once(' ').unwrap_or((command, ""));
    match name {
        "echo" => reply.out = format!("{args}\n").into_bytes(),
        "pwd" => reply.out = format!("{dir}\n").into_bytes(),
        "exit" => reply.code = args.trim().parse().unwrap_or(1),
        "sleep" => reply.wait = Duration::from_secs(args.trim().parse().unwrap_or(1)),
        "beaucoup" => reply.out = vec![b'x'; 100 * 1024],
        "erreur" => {
            reply.err = b"quelque chose a mal tourne\n".to_vec();
            reply.code = 3;
        }
        _ => {
            reply.err = format!("sh: {name}: not found\n").into_bytes();
            reply.code = 127;
        }
    }
    reply
}

impl russh::server::Handler for Connection {
    type Error = russh::Error;

    async fn auth_password(&mut self, user: &str, password: &str) -> Result<Auth, Self::Error> {
        Ok(if user == USER && password == PASSWORD {
            Auth::Accept
        } else {
            Auth::reject()
        })
    }

    async fn auth_publickey(
        &mut self,
        user: &str,
        key: VerifiedPublicKey<'_>,
    ) -> Result<Auth, Self::Error> {
        Ok(
            if user == USER && key.public_key.key_data() == client_key().public_key().key_data() {
                Auth::Accept
            } else {
                Auth::reject()
            },
        )
    }

    async fn channel_open_session(
        &mut self,
        channel: Channel<Msg>,
        reply: russh::server::ChannelOpenHandle,
        _session: &mut Session,
    ) -> Result<(), Self::Error> {
        self.channels.insert(channel.id(), channel);
        reply.accept().await;
        Ok(())
    }

    async fn exec_request(
        &mut self,
        channel: ChannelId,
        data: &[u8],
        session: &mut Session,
    ) -> Result<(), Self::Error> {
        let line = String::from_utf8_lossy(data).into_owned();
        if let Ok(mut commands) = self.state.commands.lock() {
            commands.push(line.clone());
        }
        session.channel_success(channel)?;
        let handle = session.handle();
        tokio::spawn(async move {
            let reply = interpret(&line);
            if !reply.wait.is_zero() {
                tokio::time::sleep(reply.wait).await;
            }
            if !reply.out.is_empty() {
                let _ = handle.data(channel, reply.out).await;
            }
            if !reply.err.is_empty() {
                let _ = handle.extended_data(channel, 1, reply.err).await;
            }
            let _ = handle.exit_status_request(channel, reply.code).await;
            let _ = handle.eof(channel).await;
            let _ = handle.close(channel).await;
        });
        Ok(())
    }

    async fn subsystem_request(
        &mut self,
        channel_id: ChannelId,
        name: &str,
        session: &mut Session,
    ) -> Result<(), Self::Error> {
        match self.channels.remove(&channel_id) {
            Some(channel) if name == "sftp" => {
                session.channel_success(channel_id)?;
                let sftp = Sftp {
                    files: self.state.files.clone(),
                    open: HashMap::new(),
                    next: 0,
                };
                tokio::spawn(russh_sftp::server::run(channel.into_stream(), sftp));
            }
            _ => session.channel_failure(channel_id)?,
        }
        Ok(())
    }
}

/// Fichier ouvert : son chemin, son contenu en cours d'écriture.
struct Open {
    path: String,
    write: bool,
    content: Vec<u8>,
}

struct Sftp {
    files: Files,
    open: HashMap<Vec<u8>, Open>,
    next: u32,
}

fn status(id: u32) -> Status {
    Status {
        id,
        status_code: StatusCode::Ok,
        error_message: "Ok".to_owned(),
        language_tag: "en-US".to_owned(),
    }
}

impl Sftp {
    fn size_of(&self, path: &str) -> Result<FileAttributes, StatusCode> {
        if path.starts_with("/interdit/") {
            return Err(StatusCode::PermissionDenied);
        }
        let files = self.files.lock().map_err(|_| StatusCode::Failure)?;
        let content = files.get(path).ok_or(StatusCode::NoSuchFile)?;
        Ok(FileAttributes {
            size: Some(content.len() as u64),
            permissions: Some(0o100_644),
            ..Default::default()
        })
    }
}

impl russh_sftp::server::Handler for Sftp {
    type Error = StatusCode;

    fn unimplemented(&self) -> Self::Error {
        StatusCode::OpUnsupported
    }

    async fn open(
        &mut self,
        id: u32,
        filename: SftpString,
        pflags: OpenFlags,
        _attrs: FileAttributes,
    ) -> Result<Handle, Self::Error> {
        let path = filename;
        if path.starts_with("/interdit/") {
            return Err(StatusCode::PermissionDenied);
        }
        let write = pflags.contains(OpenFlags::WRITE);
        let content = if write {
            Vec::new()
        } else {
            let files = self.files.lock().map_err(|_| StatusCode::Failure)?;
            files.get(&path).cloned().ok_or(StatusCode::NoSuchFile)?
        };
        self.next += 1;
        let handle = self.next.to_string().into_bytes();
        self.open.insert(
            handle.clone(),
            Open {
                path,
                write,
                content,
            },
        );
        Ok(Handle {
            id,
            handle: SftpHandle::from(handle),
        })
    }

    async fn close(&mut self, id: u32, handle: SftpHandle) -> Result<Status, Self::Error> {
        if let Some(open) = self.open.remove(handle.as_bytes())
            && open.write
            && let Ok(mut files) = self.files.lock()
        {
            files.insert(open.path, open.content);
        }
        Ok(status(id))
    }

    async fn read(
        &mut self,
        id: u32,
        handle: SftpHandle,
        offset: u64,
        len: u32,
    ) -> Result<Data, Self::Error> {
        let open = self
            .open
            .get(handle.as_bytes())
            .ok_or(StatusCode::Failure)?;
        let start = usize::try_from(offset).map_err(|_| StatusCode::Failure)?;
        if start >= open.content.len() {
            return Err(StatusCode::Eof);
        }
        let end = open.content.len().min(start + len as usize);
        Ok(Data {
            id,
            data: open.content[start..end].to_vec(),
        })
    }

    async fn write(
        &mut self,
        id: u32,
        handle: SftpHandle,
        offset: u64,
        data: Vec<u8>,
    ) -> Result<Status, Self::Error> {
        let open = self
            .open
            .get_mut(handle.as_bytes())
            .ok_or(StatusCode::Failure)?;
        let start = usize::try_from(offset).map_err(|_| StatusCode::Failure)?;
        if open.content.len() < start + data.len() {
            open.content.resize(start + data.len(), 0);
        }
        open.content[start..start + data.len()].copy_from_slice(&data);
        Ok(status(id))
    }

    async fn stat(&mut self, id: u32, path: SftpString) -> Result<Attrs, Self::Error> {
        let attrs = self.size_of(&path)?;
        Ok(Attrs { id, attrs })
    }

    async fn lstat(&mut self, id: u32, path: SftpString) -> Result<Attrs, Self::Error> {
        let attrs = self.size_of(&path)?;
        Ok(Attrs { id, attrs })
    }

    async fn fstat(&mut self, id: u32, handle: SftpHandle) -> Result<Attrs, Self::Error> {
        let open = self
            .open
            .get(handle.as_bytes())
            .ok_or(StatusCode::Failure)?;
        Ok(Attrs {
            id,
            attrs: FileAttributes {
                size: Some(open.content.len() as u64),
                permissions: Some(0o100_644),
                ..Default::default()
            },
        })
    }
}
