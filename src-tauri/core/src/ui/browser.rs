//! Navigateur du poste (R7) : Edge, Chrome ou Chromium, ou celui que nomme `ARNOD_NAVIGATEUR` ;
//! lancé avec DevTools sur un port tiré par le système et un profil temporaire, arrêté et effacé
//! quand le [`Browser`] est lâché.

use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use serde_json::Value;

/// Variable d'environnement qui choisit le navigateur.
pub const ENV: &str = "ARNOD_NAVIGATEUR";

/// Attente du port DevTools au lancement.
const START_TIMEOUT: Duration = Duration::from_secs(20);

/// Chemins connus, dans l'ordre (Edge d'abord sous Windows : toujours installé).
fn candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if cfg!(windows) {
        for var in ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"] {
            if let Some(base) = std::env::var_os(var) {
                let base = PathBuf::from(base);
                out.push(base.join(r"Microsoft\Edge\Application\msedge.exe"));
                out.push(base.join(r"Google\Chrome\Application\chrome.exe"));
                out.push(base.join(r"Chromium\Application\chrome.exe"));
            }
        }
    } else if cfg!(target_os = "macos") {
        for app in [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
        ] {
            out.push(PathBuf::from(app));
        }
    } else {
        let names = [
            "google-chrome",
            "google-chrome-stable",
            "chromium",
            "chromium-browser",
            "microsoft-edge",
            "microsoft-edge-stable",
        ];
        let dirs: Vec<PathBuf> = std::env::var_os("PATH")
            .map(|p| std::env::split_paths(&p).collect())
            .unwrap_or_default();
        for name in names {
            for dir in &dirs {
                out.push(dir.join(name));
            }
        }
    }
    out
}

/// Navigateur à lancer ; absent, l'étape échoue en le disant (R7).
pub fn find() -> Result<PathBuf, String> {
    if let Some(chosen) = std::env::var_os(ENV).filter(|v| !v.is_empty()) {
        let path = PathBuf::from(chosen);
        return if path.is_file() {
            Ok(path)
        } else {
            Err(format!(
                "Navigateur introuvable : {} ({ENV}).",
                path.display()
            ))
        };
    }
    candidates().into_iter().find(|p| p.is_file()).ok_or_else(|| {
        "Aucun navigateur trouvé sur ce poste : installez Edge, Chrome ou Chromium, ou nommez-le \
         dans ARNOD_NAVIGATEUR."
            .to_owned()
    })
}

/// Navigateur lancé ; arrêté et son profil effacé quand il est lâché.
pub struct Browser {
    child: Child,
    profile: PathBuf,
    pub port: u16,
    /// « Chrome 131 ».
    pub version: String,
}

impl Drop for Browser {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        // Le navigateur peut tenir encore quelques fichiers un court instant (Windows).
        for _ in 0..10 {
            if std::fs::remove_dir_all(&self.profile).is_ok() || !self.profile.exists() {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
}

fn profile_dir() -> PathBuf {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    std::env::temp_dir().join(format!("arnod-ihm-{}-{stamp}", std::process::id()))
}

#[cfg(unix)]
fn needs_no_sandbox() -> bool {
    // SAFETY: geteuid n'a ni argument ni effet de bord.
    unsafe { libc::geteuid() == 0 }
}

#[cfg(not(unix))]
fn needs_no_sandbox() -> bool {
    false
}

/// Lance `program`, sans fenêtre si `headless`, sur une page vide.
pub fn launch(program: &Path, headless: bool) -> Result<Browser, String> {
    let profile = profile_dir();
    std::fs::create_dir_all(&profile)
        .map_err(|e| format!("Profil temporaire du navigateur impossible : {e}."))?;
    let mut command = Command::new(program);
    command
        .arg("--remote-debugging-port=0")
        .arg(format!("--user-data-dir={}", profile.display()))
        .args([
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-extensions",
            "--disable-background-networking",
            "--disable-sync",
            "--disable-popup-blocking",
            "--window-size=1280,800",
        ]);
    if headless {
        command.arg("--headless=new");
    }
    if needs_no_sandbox() {
        // Un navigateur lancé par root (conteneur) refuse son bac à sable.
        command.arg("--no-sandbox");
    }
    command
        .arg("about:blank")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let child = command.spawn().map_err(|e| {
        let _ = std::fs::remove_dir_all(&profile);
        format!(
            "Le navigateur ne démarre pas ({}) : {e}.",
            program.display()
        )
    })?;
    let mut browser = Browser {
        child,
        profile,
        port: 0,
        version: String::new(),
    };
    let file = browser.profile.join("DevToolsActivePort");
    let started = Instant::now();
    loop {
        if let Ok(text) = std::fs::read_to_string(&file)
            && let Some(port) = text.lines().next().and_then(|l| l.trim().parse().ok())
        {
            browser.port = port;
            break;
        }
        if let Ok(Some(status)) = browser.child.try_wait() {
            return Err(format!(
                "Le navigateur s'est arrêté au démarrage ({status})."
            ));
        }
        if started.elapsed() > START_TIMEOUT {
            return Err("Le navigateur n'a pas ouvert DevTools à temps (20 s).".to_owned());
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    browser.version = get_json(browser.port, "/json/version")
        .ok()
        .and_then(|v| v["Browser"].as_str().map(version_label))
        .unwrap_or_else(|| "Navigateur".to_owned());
    Ok(browser)
}

/// « Chrome/131.0.6778.85 » → « Chrome 131 » ; « HeadlessChrome/… » → « Chrome … ».
pub fn version_label(raw: &str) -> String {
    let (name, version) = raw.split_once('/').unwrap_or((raw, ""));
    let name = name.trim_start_matches("Headless");
    let name = match name {
        "Edg" => "Edge",
        other => other,
    };
    let major = version.split('.').next().unwrap_or("");
    if major.is_empty() {
        name.to_owned()
    } else {
        format!("{name} {major}")
    }
}

impl Browser {
    /// Adresse WebSocket de la page ouverte au lancement.
    pub fn page_socket(&self) -> Result<String, String> {
        let list = get_json(self.port, "/json/list")?;
        list.as_array()
            .and_then(|targets| {
                targets
                    .iter()
                    .find(|t| t["type"] == "page")
                    .and_then(|t| t["webSocketDebuggerUrl"].as_str())
            })
            .map(str::to_owned)
            .ok_or_else(|| "Aucune page ouverte dans le navigateur.".to_owned())
    }
}

/// GET sur le port DevTools local (HTTP/1.1 fermé après la réponse : Chrome refuse le 1.0).
fn get_json(port: u16, path: &str) -> Result<Value, String> {
    let mut stream = TcpStream::connect(("127.0.0.1", port))
        .map_err(|e| format!("DevTools injoignable : {e}."))?;
    stream
        .set_read_timeout(Some(Duration::from_secs(10)))
        .map_err(|e| e.to_string())?;
    write!(
        stream,
        "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
    )
    .map_err(|e| e.to_string())?;
    // Chrome peut garder la connexion ouverte : on lit jusqu'à la longueur annoncée.
    let mut raw = Vec::new();
    let mut chunk = [0u8; 16 * 1024];
    loop {
        if let Some(at) = raw.windows(4).position(|w| w == b"\r\n\r\n") {
            let head = String::from_utf8_lossy(&raw[..at]).to_ascii_lowercase();
            let length = head
                .lines()
                .find_map(|l| l.strip_prefix("content-length:"))
                .and_then(|v| v.trim().parse::<usize>().ok());
            if length.is_some_and(|n| raw.len() >= at + 4 + n) {
                break;
            }
        }
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(read) => raw.extend_from_slice(&chunk[..read]),
            Err(e) => return Err(format!("DevTools ne répond pas : {e}.")),
        }
    }
    let text = String::from_utf8_lossy(&raw);
    let body = text.split_once("\r\n\r\n").map_or("", |(_, b)| b);
    serde_json::from_str(body).map_err(|e| format!("Réponse DevTools illisible : {e}."))
}
