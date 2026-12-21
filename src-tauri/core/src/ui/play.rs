//! Joue les actions d'une étape IHM dans le navigateur du poste (R8) : chaque action attend sa
//! cible jusqu'à son délai, une capture est gardée après chaque action, la console et le réseau
//! de la page sont relevés. Rien n'est gardé dans le projet : les captures vont sur le poste.

use std::collections::BTreeMap;
use std::path::Path;
use std::time::{Duration, Instant};

use base64::Engine as _;
use serde_json::{Value, json};

use super::browser::{self, Browser};
use super::cdp::Cdp;
use super::{
    Action, ActionKind, ActionResult, By, ConsoleLine, DEFAULT_TIMEOUT_MS, OPEN_TIMEOUT_MS,
    Outcome, PageRequest, Run,
};

/// Intervalle entre deux essais d'une action qui attend sa cible.
const POLL: Duration = Duration::from_millis(100);
/// Délai d'un appel DevTools isolé.
const CALL: Duration = Duration::from_secs(10);
/// Délai de la première page vide : au premier lancement (Edge sur une machine chargée), le
/// navigateur ouvre DevTools avant que sa page sache répondre, parfois plus de 10 s avant.
const READY: Duration = Duration::from_secs(30);
/// Nombre de lignes gardées de la console et du réseau.
const MAX_LINES: usize = 200;

/// Fonction de la page qui trouve l'élément désigné (`by`, `target`), ou `null`.
const FINDER: &str = r#"(by, target) => {
  const visible = (e) => !!(e && (e.offsetWidth || e.offsetHeight || e.getClientRects().length));
  if (by === 'css') return document.querySelector(target);
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const wanted = norm(target);
  if (by === 'label') {
    for (const l of document.querySelectorAll('label')) {
      if (norm(l.textContent).includes(wanted) && l.control) return l.control;
    }
    for (const e of document.querySelectorAll('[aria-label],[placeholder]')) {
      if (norm(e.getAttribute('aria-label')).includes(wanted)
        || norm(e.getAttribute('placeholder')).includes(wanted)) return e;
    }
    return null;
  }
  let best = null;
  for (const e of document.querySelectorAll('body *')) {
    if (!visible(e)) continue;
    const text = norm(e.innerText || e.value);
    if (text.includes(wanted)) best = e;
  }
  if (best) {
    const exact = best.closest('button,a,[role=button],input,label');
    if (exact) return exact;
  }
  return best;
}"#;

fn by_name(by: By) -> &'static str {
    match by {
        By::Css => "css",
        By::Text => "text",
        By::Label => "label",
    }
}

/// Expression qui applique `body` (fonction de l'élément trouvé) ou rend `{missing: true}`.
fn on_element(action: &Action, body: &str) -> String {
    format!(
        "(() => {{ const find = {FINDER}; const el = find({by}, {target}); \
         if (!el) return {{ missing: true }}; return ({body})(el); }})()",
        by = json!(by_name(action.by)),
        target = json!(action.target),
    )
}

fn describe(action: &Action) -> String {
    match action.by {
        By::Css => format!("« {} »", action.target),
        By::Text => format!("le texte « {} »", action.target),
        By::Label => format!("le champ « {} »", action.target),
    }
}

/// Une page en cours : le navigateur et son client DevTools.
pub(super) struct Page {
    _browser: Browser,
    pub(super) cdp: Cdp,
}

impl Page {
    pub(super) fn open(headless: bool) -> Result<(Self, String), String> {
        let program = browser::find()?;
        let browser = browser::launch(&program, headless)?;
        let label = browser.version.clone();
        let socket = browser.page_socket()?;
        let mut cdp = Cdp::connect(&socket)?;
        let deadline = Instant::now() + READY;
        for domain in ["Page.enable", "Runtime.enable", "Network.enable"] {
            let wait = deadline.saturating_duration_since(Instant::now());
            cdp.call(domain, json!({}), wait).map_err(|error| {
                if Instant::now() >= deadline {
                    format!(
                        "Le navigateur n'a pas préparé sa page à temps ({} s).",
                        READY.as_secs()
                    )
                } else {
                    error
                }
            })?;
        }
        Ok((
            Self {
                _browser: browser,
                cdp,
            },
            label,
        ))
    }

    /// Répète `expression` jusqu'à ce qu'elle rende autre chose que `{missing: true}` ou `false`.
    fn poll(&mut self, expression: &str, deadline: Instant) -> Result<Option<Value>, String> {
        loop {
            let value = self.cdp.evaluate(expression, CALL)?;
            let missing = value.is_null()
                || value == Value::Bool(false)
                || value.get("missing").and_then(Value::as_bool) == Some(true);
            if !missing {
                return Ok(Some(value));
            }
            if Instant::now() >= deadline {
                return Ok(None);
            }
            std::thread::sleep(POLL);
        }
    }

    /// Attend que le document soit chargé (une navigation lancée par un clic comprise).
    pub(super) fn settle(&mut self, deadline: Instant) -> Result<(), String> {
        let _ = self.poll("document.readyState === 'complete'", deadline)?;
        Ok(())
    }

    pub(super) fn play(
        &mut self,
        action: &Action,
        values: &mut BTreeMap<String, String>,
    ) -> Result<Option<String>, String> {
        if let Some(missing) = action.missing() {
            return Err(format!("Il manque {missing}."));
        }
        let timeout = action.timeout_ms.unwrap_or(match action.kind {
            ActionKind::Open => OPEN_TIMEOUT_MS,
            _ => DEFAULT_TIMEOUT_MS,
        });
        let deadline = Instant::now() + Duration::from_millis(timeout);
        let not_found = || {
            format!(
                "{} introuvable après {} s.",
                capitalize(&describe(action)),
                timeout / 1000
            )
        };
        match action.kind {
            ActionKind::Open => {
                // `Page.navigate` ne répond qu'une fois la page engagée (réponse du serveur
                // reçue) : il attend au délai de l'action, pas à celui d'un appel isolé. Un
                // navigateur lent (Edge sur une machine chargée) dépassait les 10 s d'un appel.
                let wait = deadline.saturating_duration_since(Instant::now());
                let result = self
                    .cdp
                    .call("Page.navigate", json!({ "url": action.value }), wait)
                    .map_err(|error| {
                        if Instant::now() >= deadline {
                            format!(
                                "Page « {} » toujours sans réponse après {} s.",
                                action.value,
                                timeout / 1000
                            )
                        } else {
                            error
                        }
                    })?;
                if let Some(error) = result.get("errorText").and_then(Value::as_str) {
                    return Err(format!("Page « {} » inaccessible : {error}.", action.value));
                }
                std::thread::sleep(POLL);
                self.settle(deadline)?;
                Ok(None)
            }
            ActionKind::Fill => {
                let body = format!(
                    "(el) => {{ el.focus(); \
                     const proto = Object.getPrototypeOf(el); \
                     const setter = Object.getOwnPropertyDescriptor(proto, 'value'); \
                     if (setter && setter.set) setter.set.call(el, {value}); else el.value = {value}; \
                     el.dispatchEvent(new Event('input', {{ bubbles: true }})); \
                     el.dispatchEvent(new Event('change', {{ bubbles: true }})); return true; }}",
                    value = json!(action.value)
                );
                self.poll(&on_element(action, &body), deadline)?
                    .ok_or_else(not_found)?;
                Ok(None)
            }
            ActionKind::Click => {
                let body = "(el) => { el.scrollIntoView({ block: 'center' }); \
                            const r = el.getBoundingClientRect(); \
                            if (!r.width && !r.height) return { missing: true }; \
                            return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }";
                let point = self
                    .poll(&on_element(action, body), deadline)?
                    .ok_or_else(not_found)?;
                let (x, y) = (point["x"].clone(), point["y"].clone());
                for kind in ["mousePressed", "mouseReleased"] {
                    self.cdp.call(
                        "Input.dispatchMouseEvent",
                        json!({ "type": kind, "x": x, "y": y, "button": "left", "clickCount": 1 }),
                        CALL,
                    )?;
                }
                std::thread::sleep(POLL);
                self.settle(deadline)?;
                Ok(None)
            }
            ActionKind::Check => {
                let wanted = json!(action.value);
                let expression = if action.target.trim().is_empty() {
                    format!("(document.body && document.body.innerText || '').includes({wanted})")
                } else {
                    on_element(
                        action,
                        &format!(
                            "(el) => (el.innerText || el.value || '').includes({wanted}) || {{ missing: true }}"
                        ),
                    )
                };
                if self.poll(&expression, deadline)?.is_none() {
                    let place = if action.target.trim().is_empty() {
                        "la page".to_owned()
                    } else {
                        describe(action)
                    };
                    return Err(format!(
                        "Texte « {} » absent de {place} après {} s.",
                        action.value,
                        timeout / 1000
                    ));
                }
                Ok(None)
            }
            ActionKind::Read => {
                let body = "(el) => ({ value: ('value' in el && el.tagName !== 'BUTTON') \
                            ? String(el.value) : (el.innerText || '').trim() })";
                let found = self
                    .poll(&on_element(action, body), deadline)?
                    .ok_or_else(not_found)?;
                let value = found["value"].as_str().unwrap_or_default().to_owned();
                values.insert(action.variable.trim().to_owned(), value.clone());
                Ok(Some(value))
            }
            ActionKind::Wait => {
                let body = "(el) => { const visible = !!(el.offsetWidth || el.offsetHeight \
                            || el.getClientRects().length); return visible || { missing: true }; }";
                self.poll(&on_element(action, body), deadline)?
                    .ok_or_else(not_found)?;
                Ok(None)
            }
        }
    }

    fn capture(&mut self, dir: &Path, index: usize) -> Option<String> {
        let shot = self
            .cdp
            .call("Page.captureScreenshot", json!({ "format": "png" }), CALL)
            .ok()?;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(shot["data"].as_str()?)
            .ok()?;
        let name = format!("{:02}.png", index + 1);
        std::fs::create_dir_all(dir).ok()?;
        std::fs::write(dir.join(&name), bytes).ok()?;
        Some(name)
    }

    fn finish(&mut self, run: &mut Run) {
        if let Ok(value) = self
            .cdp
            .evaluate("({ url: location.href, title: document.title })", CALL)
        {
            run.url = value["url"].as_str().unwrap_or_default().to_owned();
            run.title = value["title"].as_str().unwrap_or_default().to_owned();
        }
        let events = std::mem::take(&mut self.cdp.events);
        collect(&events, run);
    }
}

fn capitalize(text: &str) -> String {
    let mut chars = text.chars();
    chars.next().map_or_else(String::new, |first| {
        first.to_uppercase().chain(chars).collect()
    })
}

/// Console et réseau tirés des événements DevTools reçus.
fn collect(events: &[Value], run: &mut Run) {
    let mut requests: Vec<(String, PageRequest)> = Vec::new();
    for event in events {
        let params = &event["params"];
        match event["method"].as_str().unwrap_or_default() {
            "Runtime.consoleAPICalled" => {
                let text = params["args"]
                    .as_array()
                    .map(|args| {
                        args.iter()
                            .map(|a| match &a["value"] {
                                Value::String(s) => s.clone(),
                                Value::Null => {
                                    a["description"].as_str().unwrap_or_default().to_owned()
                                }
                                other => other.to_string(),
                            })
                            .collect::<Vec<_>>()
                            .join(" ")
                    })
                    .unwrap_or_default();
                run.console.push(ConsoleLine {
                    level: params["type"].as_str().unwrap_or("log").to_owned(),
                    text,
                });
            }
            "Runtime.exceptionThrown" => {
                let details = &params["exceptionDetails"];
                let text = details["exception"]["description"]
                    .as_str()
                    .or_else(|| details["text"].as_str())
                    .unwrap_or("exception");
                run.console.push(ConsoleLine {
                    level: "error".to_owned(),
                    text: text.lines().next().unwrap_or(text).to_owned(),
                });
            }
            "Network.requestWillBeSent" => {
                let url = params["request"]["url"].as_str().unwrap_or_default();
                if url.starts_with("data:") {
                    continue;
                }
                requests.push((
                    params["requestId"].as_str().unwrap_or_default().to_owned(),
                    PageRequest {
                        method: params["request"]["method"]
                            .as_str()
                            .unwrap_or("GET")
                            .to_owned(),
                        url: url.to_owned(),
                        status: None,
                    },
                ));
            }
            "Network.responseReceived" => {
                let id = params["requestId"].as_str().unwrap_or_default();
                let status = params["response"]["status"]
                    .as_u64()
                    .and_then(|s| u16::try_from(s).ok());
                if let Some((_, request)) = requests.iter_mut().rev().find(|(r, _)| r == id) {
                    request.status = status;
                }
            }
            _ => {}
        }
    }
    run.console.truncate(MAX_LINES);
    run.network = requests
        .into_iter()
        .map(|(_, r)| r)
        .take(MAX_LINES)
        .collect();
}

/// Joue `actions` ; les captures vont dans `captures` (`01.png`, `02.png`…). La première
/// action en échec arrête l'étape ; les suivantes ne sont pas jouées.
pub fn run(actions: &[Action], headless: bool, captures: &Path) -> Outcome {
    let started = Instant::now();
    let elapsed = || u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    let mut outcome = Outcome::default();
    if actions.is_empty() {
        outcome.error = Some("L'étape n'a aucune action.".to_owned());
        return outcome;
    }
    let (mut page, label) = match Page::open(headless) {
        Ok(page) => page,
        Err(message) => {
            outcome.error = Some(message);
            outcome.duration_ms = elapsed();
            return outcome;
        }
    };
    let mut run = Run {
        browser: label,
        headless,
        ..Run::default()
    };
    let mut passed = true;
    for (index, action) in actions.iter().enumerate() {
        let begun = Instant::now();
        let result = page.play(action, &mut outcome.values);
        let capture = page.capture(captures, index);
        let duration_ms = u64::try_from(begun.elapsed().as_millis()).unwrap_or(u64::MAX);
        match result {
            Ok(value) => run.actions.push(ActionResult {
                ok: true,
                duration_ms,
                message: None,
                value,
                capture,
            }),
            Err(message) => {
                outcome.error = Some(format!(
                    "Action {} ({}) : {message}",
                    index + 1,
                    action.kind.label()
                ));
                run.actions.push(ActionResult {
                    ok: false,
                    duration_ms,
                    message: Some(message),
                    value: None,
                    capture,
                });
                passed = false;
                break;
            }
        }
    }
    page.finish(&mut run);
    outcome.passed = passed;
    outcome.run = Some(run);
    outcome.duration_ms = elapsed();
    outcome
}
