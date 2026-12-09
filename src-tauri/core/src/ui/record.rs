//! Enregistreur IHM (V6 lot D1, IH3, R9) : les gestes faits dans le navigateur du poste
//! deviennent des actions de l'étape. Un script posé dans chaque page relève clics et saisies
//! et les remet au cœur par une liaison DevTools (`Runtime.addBinding`) ; une navigation qui ne
//! suit pas un geste devient « Ouvrir ». Seuls des gestes sont gardés : clic, saisie, choix,
//! navigation. Une saisie dans un champ mot de passe n'est jamais lue : elle devient une variable
//! secrète `{{…}}` à déclarer.

use std::sync::mpsc::{self, Receiver, Sender, TryRecvError};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::play::Page;
use super::{Action, ActionKind, By, OPEN_TIMEOUT_MS};

/// Nom de la liaison appelée par le script de la page.
const BINDING: &str = "arnodRecord";
/// Délai d'un appel DevTools isolé.
const CALL: Duration = Duration::from_secs(10);
/// Une navigation dans ce délai après un geste en est la suite, pas une ouverture.
const AFTER_GESTURE: Duration = Duration::from_secs(3);
/// Texte d'un bouton au-delà duquel la cible est le sélecteur CSS.
const MAX_TEXT: usize = 40;

/// Script posé dans chaque page : relève les gestes et les passe à la liaison.
const SCRIPT: &str = r#"(() => {
  if (window.__arnodRecord) return;
  window.__arnodRecord = true;
  const send = (g) => { try { window.arnodRecord(JSON.stringify(g)); } catch (e) {} };
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const labelOf = (el) => {
    if (el.labels && el.labels[0]) {
      const copy = el.labels[0].cloneNode(true);
      copy.querySelectorAll('input,select,textarea').forEach((c) => c.remove());
      const text = norm(copy.textContent);
      if (text) return text;
    }
    return norm(el.getAttribute('aria-label') || el.getAttribute('placeholder') || '');
  };
  const cssOf = (el) => {
    if (el.id) return '#' + CSS.escape(el.id);
    if (el.name) return el.tagName.toLowerCase() + '[name="' + el.name + '"]';
    const path = [];
    let e = el;
    while (e && e.nodeType === 1 && e !== document.body && path.length < 4) {
      if (e.id) { path.unshift('#' + CSS.escape(e.id)); break; }
      let s = e.tagName.toLowerCase();
      const p = e.parentElement;
      if (p) {
        const same = Array.from(p.children).filter((c) => c.tagName === e.tagName);
        if (same.length > 1) s += ':nth-of-type(' + (same.indexOf(e) + 1) + ')';
      }
      path.unshift(s);
      e = p;
    }
    return path.join(' > ');
  };
  const field = 'input:not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]),textarea,select';
  document.addEventListener('click', (ev) => {
    if (!(ev.target instanceof Element)) return;
    const el = ev.target.closest('button,a,[role=button],input[type=submit],input[type=button],input[type=checkbox],input[type=radio],label') || ev.target;
    if (el.matches(field)) return;
    send({ kind: 'click', text: norm(el.innerText || el.value).slice(0, 200), label: labelOf(el), css: cssOf(el) });
  }, true);
  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (!(el instanceof Element) || !el.matches(field)) return;
    const password = el.type === 'password';
    send({ kind: 'fill', label: labelOf(el), css: cssOf(el), value: password ? '' : el.value, password });
  }, true);
})();"#;

/// Geste relevé par le script de la page.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Gesture {
    pub kind: String,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub css: String,
    #[serde(default)]
    pub value: String,
    #[serde(default)]
    pub password: bool,
}

/// Ce qui est enregistré jusqu'ici.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "UiRecording"))]
#[serde(rename_all = "camelCase")]
pub struct Recording {
    pub actions: Vec<Action>,
    /// Variables secrètes à déclarer (saisies dans un champ mot de passe), sans leur valeur.
    pub secrets: Vec<String>,
    /// Le navigateur a été fermé : l'enregistrement est fini.
    pub closed: bool,
}

/// Nom de variable tiré d'un libellé : « Mot de passe » → `motDePasse`.
pub fn variable_name(label: &str) -> String {
    let plain: String = label
        .chars()
        .map(|c| match c {
            'à' | 'â' | 'ä' | 'À' | 'Â' | 'Ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' | 'É' | 'È' | 'Ê' | 'Ë' => 'e',
            'î' | 'ï' | 'Î' | 'Ï' => 'i',
            'ô' | 'ö' | 'Ô' | 'Ö' => 'o',
            'ù' | 'û' | 'ü' | 'Ù' | 'Û' | 'Ü' => 'u',
            'ç' | 'Ç' => 'c',
            other => other,
        })
        .collect();
    let mut name = String::new();
    for word in plain
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty())
    {
        let lower = word.to_ascii_lowercase();
        if name.is_empty() {
            if lower.starts_with(|c: char| c.is_ascii_digit()) {
                name.push('v');
            }
            name.push_str(&lower);
        } else {
            let mut chars = lower.chars();
            if let Some(first) = chars.next() {
                name.push(first.to_ascii_uppercase());
                name.extend(chars);
            }
        }
    }
    if name.is_empty() {
        "motDePasse".to_owned()
    } else {
        name
    }
}

impl Recording {
    /// Commence par l'ouverture de `url`.
    pub fn starting_at(url: &str) -> Self {
        Self {
            actions: vec![Action {
                kind: ActionKind::Open,
                value: url.to_owned(),
                ..Action::default()
            }],
            ..Self::default()
        }
    }

    /// Ajoute un geste ; une saisie dans le même champ remplace la précédente. Rend `false` si le
    /// geste ne donne pas d'action (rien pour le désigner).
    pub fn add(&mut self, gesture: &Gesture) -> bool {
        match gesture.kind.as_str() {
            "click" => {
                let (by, target) =
                    if !gesture.text.is_empty() && gesture.text.chars().count() <= MAX_TEXT {
                        (By::Text, gesture.text.clone())
                    } else if !gesture.label.is_empty() {
                        (By::Label, gesture.label.clone())
                    } else {
                        (By::Css, gesture.css.clone())
                    };
                if target.is_empty() {
                    return false;
                }
                self.actions.push(Action {
                    kind: ActionKind::Click,
                    by,
                    target,
                    ..Action::default()
                });
                true
            }
            "fill" => {
                let (by, target) = if gesture.label.is_empty() {
                    (By::Css, gesture.css.clone())
                } else {
                    (By::Label, gesture.label.clone())
                };
                if target.is_empty() {
                    return false;
                }
                let value = if gesture.password {
                    let name = variable_name(&gesture.label);
                    if !self.secrets.contains(&name) {
                        self.secrets.push(name.clone());
                    }
                    format!("{{{{{name}}}}}")
                } else {
                    gesture.value.clone()
                };
                if let Some(last) = self.actions.last_mut()
                    && last.kind == ActionKind::Fill
                    && last.by == by
                    && last.target == target
                {
                    last.value = value;
                    return true;
                }
                self.actions.push(Action {
                    kind: ActionKind::Fill,
                    by,
                    target,
                    value,
                    ..Action::default()
                });
                true
            }
            _ => false,
        }
    }

    /// Une navigation hors geste vers `url` devient une ouverture (sauf la page déjà ouverte).
    pub fn navigated(&mut self, url: &str) -> bool {
        if url.is_empty() || url == "about:blank" || url.starts_with("chrome") {
            return false;
        }
        let last_open = self
            .actions
            .iter()
            .rev()
            .find(|a| a.kind == ActionKind::Open)
            .map(|a| a.value.trim_end_matches('/'));
        if self.actions.last().map(|a| a.kind) == Some(ActionKind::Open)
            && last_open == Some(url.trim_end_matches('/'))
        {
            return false;
        }
        self.actions.push(Action {
            kind: ActionKind::Open,
            value: url.to_owned(),
            ..Action::default()
        });
        true
    }
}

/// Prévenu de chaque geste enregistré (et de la fermeture du navigateur).
pub type Sink = Arc<dyn Fn(&Recording) + Send + Sync>;

enum Command {
    Stop,
    #[cfg(test)]
    Play(Action, Sender<Result<(), String>>),
}

/// Enregistrement en cours : le navigateur, sur un fil à lui.
pub struct Recorder {
    commands: Sender<Command>,
    thread: Option<JoinHandle<()>>,
    recording: Arc<Mutex<Recording>>,
    /// Version du navigateur (« Chrome 131 »).
    pub browser: String,
}

impl Recorder {
    /// Ouvre le navigateur sur `url` et commence à enregistrer. `headless` ne sert qu'aux tests.
    pub fn start(url: &str, headless: bool, sink: Sink) -> Result<Self, String> {
        let url = url.trim();
        if url.is_empty() {
            return Err("Écrivez d'abord l'adresse de la page à ouvrir.".to_owned());
        }
        let (mut page, browser) = Page::open(headless)?;
        page.cdp
            .call("Runtime.addBinding", json!({ "name": BINDING }), CALL)?;
        page.cdp.call(
            "Page.addScriptToEvaluateOnNewDocument",
            json!({ "source": SCRIPT }),
            CALL,
        )?;
        let result = page
            .cdp
            .call("Page.navigate", json!({ "url": url }), CALL)?;
        if let Some(error) = result.get("errorText").and_then(Value::as_str) {
            return Err(format!("Page « {url} » inaccessible : {error}."));
        }
        page.settle(Instant::now() + Duration::from_millis(OPEN_TIMEOUT_MS))?;
        // Le script est aussi posé dans la page déjà chargée.
        page.cdp.evaluate(SCRIPT, CALL)?;
        page.cdp.events.clear();
        let recording = Arc::new(Mutex::new(Recording::starting_at(url)));
        let (commands, receiver) = mpsc::channel();
        let shared = Arc::clone(&recording);
        let thread = std::thread::Builder::new()
            .name("arnod-enregistreur".to_owned())
            .spawn(move || listen(page, &receiver, &shared, &sink))
            .map_err(|e| format!("Enregistreur impossible à lancer : {e}."))?;
        Ok(Self {
            commands,
            thread: Some(thread),
            recording,
            browser,
        })
    }

    /// Ce qui est enregistré jusqu'ici.
    pub fn recording(&self) -> Recording {
        self.recording.lock().map(|r| r.clone()).unwrap_or_default()
    }

    /// Arrête : ferme le navigateur et rend ce qui est enregistré.
    pub fn stop(mut self) -> Recording {
        let _ = self.commands.send(Command::Stop);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
        self.recording()
    }

    /// Joue une action dans la page enregistrée, comme un geste (tests).
    #[cfg(test)]
    pub fn act(&self, action: Action) -> Result<(), String> {
        let (reply, answer) = mpsc::channel();
        self.commands
            .send(Command::Play(action, reply))
            .map_err(|e| e.to_string())?;
        answer
            .recv_timeout(Duration::from_secs(20))
            .map_err(|e| e.to_string())?
    }
}

impl Drop for Recorder {
    fn drop(&mut self) {
        let _ = self.commands.send(Command::Stop);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

/// Fil de l'enregistreur : commandes, puis événements de la page.
fn listen(mut page: Page, commands: &Receiver<Command>, recording: &Mutex<Recording>, sink: &Sink) {
    let mut last_gesture: Option<Instant> = None;
    loop {
        match commands.try_recv() {
            Ok(Command::Stop) | Err(TryRecvError::Disconnected) => return,
            #[cfg(test)]
            Ok(Command::Play(action, reply)) => {
                let mut values = std::collections::BTreeMap::new();
                let _ = reply.send(page.play(&action, &mut values).map(|_| ()));
            }
            Err(TryRecvError::Empty) => {}
        }
        let event = match page.cdp.next_event(Duration::from_millis(100)) {
            Ok(Some(event)) => event,
            Ok(None) => continue,
            Err(_) => {
                // Fenêtre fermée : l'enregistrement est fini.
                if let Ok(mut r) = recording.lock() {
                    r.closed = true;
                    sink(&r);
                }
                return;
            }
        };
        let changed = match event["method"].as_str() {
            Some("Runtime.bindingCalled") if event["params"]["name"] == BINDING => {
                let gesture = event["params"]["payload"]
                    .as_str()
                    .and_then(|p| serde_json::from_str::<Gesture>(p).ok());
                gesture.is_some_and(|g| {
                    last_gesture = Some(Instant::now());
                    recording.lock().is_ok_and(|mut r| r.add(&g))
                })
            }
            Some("Page.frameNavigated") if event["params"]["frame"]["parentId"].is_null() => {
                let follows = last_gesture.is_some_and(|t| t.elapsed() < AFTER_GESTURE);
                let url = event["params"]["frame"]["url"].as_str().unwrap_or("");
                !follows && recording.lock().is_ok_and(|mut r| r.navigated(url))
            }
            _ => false,
        };
        if changed && let Ok(r) = recording.lock() {
            sink(&r);
        }
    }
}
