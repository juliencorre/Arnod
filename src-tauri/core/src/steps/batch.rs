//! Nature Batch sur ce poste (V6 lot B2, `docs/plan-v6.md`, NA2, 2.1-a quinquies) : une
//! commande lancée par l'interpréteur du système, dans un dossier de travail, avec un délai ;
//! réussie si son code de sortie est celui attendu. La sortie (standard et erreurs, mêlées dans
//! l'ordre d'arrivée de chaque flux) est gardée, coupée à [`MAX_OUTPUT`].
//!
//! L'interpréteur est pris par son chemin absolu, jamais cherché dans `PATH` (comme
//! `startup::open_external`) : `/bin/sh -c` ou `%SystemRoot%\System32\cmd.exe /d /s /c`. Sur
//! « Un serveur SSH » (lot G), la commande part par `ssh::run_command`.

use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use super::run::{StepRunResult, parse_timeout};

/// Octets de sortie gardés au plus.
pub const MAX_OUTPUT: usize = 64 * 1024;
/// Délai d'un traitement quand le champ est vide.
pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(15 * 60);
/// Valeur du champ « Où » pour ce poste.
pub const HERE: &str = "Ce poste";

/// Interpréteur du système et ses arguments avant la commande.
fn shell() -> (PathBuf, Vec<&'static str>) {
    if cfg!(windows) {
        let root = std::env::var_os("SystemRoot")
            .map_or_else(|| PathBuf::from(r"C:\Windows"), PathBuf::from);
        (
            root.join("System32").join("cmd.exe"),
            vec!["/d", "/s", "/c"],
        )
    } else {
        (PathBuf::from("/bin/sh"), vec!["-c"])
    }
}

/// Dossier de travail : la valeur saisie, relative à `base` (racine du projet, ou dossier
/// personnel pour un essai) ; vide, `base` elle-même.
pub fn working_dir(directory: &str, base: &Path) -> PathBuf {
    let directory = directory.trim();
    if directory.is_empty() {
        return base.to_path_buf();
    }
    let path = Path::new(directory);
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        base.join(path)
    }
}

/// Code de sortie attendu : vide vaut 0.
pub fn expected_code(text: &str) -> Result<i32, String> {
    let text = text.trim();
    if text.is_empty() {
        return Ok(0);
    }
    text.parse()
        .map_err(|_| format!("Code de sortie attendu « {text} » illisible : un nombre entier."))
}

/// Ajoute `chunk` à la sortie gardée, sans dépasser [`MAX_OUTPUT`] ; note qu'elle a été coupée.
fn keep(output: &Mutex<(Vec<u8>, bool)>, chunk: &[u8]) {
    let Ok(mut guard) = output.lock() else {
        return;
    };
    let room = MAX_OUTPUT.saturating_sub(guard.0.len());
    if chunk.len() > room {
        guard.1 = true;
    }
    let taken = chunk.len().min(room);
    guard.0.extend_from_slice(&chunk[..taken]);
}

/// Arrête le traitement et ce qu'il a lancé : son groupe de processus sous Unix, son arbre par
/// `taskkill /T` (chemin absolu) sous Windows.
fn stop_tree(child: &mut std::process::Child) {
    #[cfg(unix)]
    if let Ok(pid) = i32::try_from(child.id()) {
        // SAFETY : `kill` ne lit ni n'écrit de mémoire ; le groupe est celui créé au lancement.
        unsafe {
            libc::kill(-pid, libc::SIGKILL);
        }
    }
    #[cfg(windows)]
    {
        let root = std::env::var_os("SystemRoot")
            .map_or_else(|| PathBuf::from(r"C:\Windows"), PathBuf::from);
        let _ = Command::new(root.join("System32").join("taskkill.exe"))
            .args(["/T", "/F", "/PID", &child.id().to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

fn drain(
    mut source: impl Read + Send + 'static,
    output: Arc<Mutex<(Vec<u8>, bool)>>,
) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        let mut buffer = [0_u8; 8192];
        loop {
            match source.read(&mut buffer) {
                Ok(0) | Err(_) => break,
                Ok(read) => keep(&output, &buffer[..read]),
            }
        }
    })
}

/// Lance la commande sur ce poste (bloquant : à lancer hors du fil du runtime).
pub fn run_here(command: &str, values: &BTreeMap<String, String>, base: &Path) -> StepRunResult {
    let started = Instant::now();
    let elapsed =
        |started: Instant| u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    if command.trim().is_empty() {
        return StepRunResult::failed("Commande vide.", 0);
    }
    let get = |key: &str| values.get(key).map_or("", String::as_str);
    let timeout = if get("timeout").trim().is_empty() {
        DEFAULT_TIMEOUT
    } else {
        match parse_timeout(get("timeout")) {
            Ok(timeout) => timeout,
            Err(message) => return StepRunResult::failed(super::run::capitalize(&message), 0),
        }
    };
    let expected = match expected_code(get("exitCode")) {
        Ok(code) => code,
        Err(message) => return StepRunResult::failed(message, 0),
    };
    let dir = working_dir(get("directory"), base);
    if !dir.is_dir() {
        return StepRunResult::failed(
            format!("Dossier de travail introuvable : {}.", dir.display()),
            0,
        );
    }
    let (program, args) = shell();
    let mut builder = Command::new(&program);
    // Un groupe de processus à lui : son délai arrête aussi ce que la commande a lancé.
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut builder, 0);
    let child = builder
        .args(args)
        .arg(command)
        .current_dir(&dir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn();
    let mut child = match child {
        Ok(child) => child,
        Err(error) => {
            return StepRunResult::failed(
                format!(
                    "Impossible de lancer l'interpréteur {} : {error}.",
                    program.display()
                ),
                elapsed(started),
            );
        }
    };
    let output = Arc::new(Mutex::new((Vec::new(), false)));
    let readers: Vec<_> = [
        child.stdout.take().map(|out| drain(out, output.clone())),
        child.stderr.take().map(|err| drain(err, output.clone())),
    ]
    .into_iter()
    .flatten()
    .collect();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) if started.elapsed() >= timeout => {
                stop_tree(&mut child);
                break None;
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(20)),
            Err(_) => break None,
        }
    };
    // Après un arrêt, un descendant détaché peut tenir la sortie ouverte : on n'attend pas.
    if status.is_some() {
        for reader in readers {
            let _ = reader.join();
        }
    }
    let ms = elapsed(started);
    let (bytes, cut) = output
        .lock()
        .map(|guard| (guard.0.clone(), guard.1))
        .unwrap_or_default();
    let mut text = String::from_utf8_lossy(&bytes).into_owned();
    if cut {
        text.push_str("\n… sortie coupée à 64 Ko");
    }
    let mut result = match status {
        None => StepRunResult::failed(
            format!(
                "Délai dépassé ({}) : le traitement a été arrêté.",
                super::run::duration_label(timeout)
            ),
            ms,
        ),
        Some(status) => match status.code() {
            Some(code) if code == expected => StepRunResult {
                ok: true,
                summary: format!("Code de sortie {code} · {}", super::run::ms_label(ms)),
                message: None,
                code: Some(code.to_string()),
                table: None,
                output: None,
                duration_ms: ms,
            },
            Some(code) => {
                let mut failed = StepRunResult::failed(
                    format!("Code de sortie {code}, {expected} attendu."),
                    ms,
                );
                failed.code = Some(code.to_string());
                failed
            }
            None => StepRunResult::failed("Le traitement a été arrêté par un signal.", ms),
        },
    };
    result.output = Some(text);
    result
}
