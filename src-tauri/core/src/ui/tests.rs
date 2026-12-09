//! Étape IHM jouée dans le navigateur du poste, contre une page servie en local. Sans
//! navigateur installé, les tests qui en ont besoin le disent et passent.

use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use super::{Action, ActionKind, By, browser, play};

const PAGE: &str = r#"<!doctype html><html><head><title>Paiement</title></head><body>
<h1>Commande 1042</h1>
<form id="f" onsubmit="event.preventDefault(); document.getElementById('ok').hidden = false;
  document.getElementById('ref').textContent = 'PAY-' + document.getElementById('card').value.slice(-4);
  console.log('payé'); fetch('/api/pay', { method: 'POST' });">
  <label for="card">Numéro de carte</label><input id="card">
  <button type="submit">Payer</button>
</form>
<p id="ok" hidden>Paiement accepté <span id="ref"></span></p>
</body></html>"#;

/// Serveur HTTP minimal : la page pour `/`, `{}` pour le reste.
pub(crate) fn serve() -> (String, Arc<AtomicBool>) {
    let listener = TcpListener::bind("127.0.0.1:0").expect("port libre");
    let address = format!("http://{}/", listener.local_addr().expect("adresse"));
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            if flag.load(Ordering::Relaxed) {
                break;
            }
            let Ok(mut stream) = stream else { continue };
            let mut buf = [0u8; 4096];
            let read = stream.read(&mut buf).unwrap_or(0);
            let request = String::from_utf8_lossy(&buf[..read]);
            let (kind, body) = if request.starts_with("GET / ") {
                ("text/html; charset=utf-8", PAGE)
            } else {
                ("application/json", "{}")
            };
            let _ = write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
        }
    });
    (address, stop)
}

fn action(kind: ActionKind, by: By, target: &str, value: &str) -> Action {
    Action {
        kind,
        by,
        target: target.to_owned(),
        value: value.to_owned(),
        ..Action::default()
    }
}

pub(crate) fn browser_here() -> bool {
    match browser::find() {
        Ok(_) => true,
        Err(message) => {
            eprintln!("Test sauté, pas de navigateur : {message}");
            false
        }
    }
}

#[test]
fn une_action_incomplete_dit_ce_qui_manque() {
    assert_eq!(
        action(ActionKind::Open, By::Css, "", "").missing(),
        Some("une adresse à ouvrir")
    );
    assert_eq!(
        action(ActionKind::Click, By::Text, " ", "").missing(),
        Some("une cible")
    );
    let mut read = action(ActionKind::Read, By::Css, "#ref", "");
    assert_eq!(read.missing(), Some("une variable"));
    read.variable = "reference".to_owned();
    assert_eq!(read.missing(), None);
    assert_eq!(
        action(ActionKind::Check, By::Css, "", "Payé").missing(),
        None
    );
}

#[test]
fn forme_json_d_une_action() {
    let json = serde_json::to_value(action(ActionKind::Fill, By::Label, "Carte", "4242"))
        .expect("sérialisable");
    assert_eq!(
        json,
        serde_json::json!({ "kind": "fill", "by": "label", "target": "Carte", "value": "4242" })
    );
    let css =
        serde_json::to_value(action(ActionKind::Click, By::Css, "#go", "")).expect("sérialisable");
    assert_eq!(css, serde_json::json!({ "kind": "click", "target": "#go" }));
}

#[test]
fn r8_un_paiement_se_joue_dans_le_navigateur_du_poste() {
    if !browser_here() {
        return;
    }
    let (address, stop) = serve();
    let captures = tempfile::tempdir().expect("dossier");
    let mut read = action(ActionKind::Read, By::Css, "#ref", "");
    read.variable = "reference".to_owned();
    let actions = vec![
        action(ActionKind::Open, By::Css, "", &address),
        action(
            ActionKind::Fill,
            By::Label,
            "Numéro de carte",
            "4242424242424242",
        ),
        action(ActionKind::Click, By::Text, "Payer", ""),
        action(ActionKind::Check, By::Css, "", "Paiement accepté"),
        read,
    ];
    let outcome = play::run(&actions, true, captures.path());
    stop.store(true, Ordering::Relaxed);
    assert!(outcome.passed, "{:?}", outcome.error);
    assert_eq!(outcome.values["reference"], "PAY-4242");
    let run = outcome.run.expect("exécution");
    assert_eq!(run.actions.len(), 5);
    assert!(run.actions.iter().all(|a| a.ok));
    assert_eq!(run.title, "Paiement");
    assert_eq!(run.actions[4].value.as_deref(), Some("PAY-4242"));
    for (i, result) in run.actions.iter().enumerate() {
        let name = format!("{:02}.png", i + 1);
        assert_eq!(result.capture.as_deref(), Some(name.as_str()));
        let bytes = std::fs::read(captures.path().join(&name)).expect("capture");
        assert!(bytes.starts_with(b"\x89PNG"));
    }
    assert!(
        run.console.iter().any(|l| l.text == "payé"),
        "{:?}",
        run.console
    );
    assert!(
        run.network
            .iter()
            .any(|r| r.method == "POST" && r.url.ends_with("/api/pay")),
        "{:?}",
        run.network
    );
}

#[test]
fn r8_une_cible_absente_arrete_l_etape_a_son_delai() {
    if !browser_here() {
        return;
    }
    let (address, stop) = serve();
    let captures = tempfile::tempdir().expect("dossier");
    let mut missing = action(ActionKind::Click, By::Text, "Rembourser", "");
    missing.timeout_ms = Some(600);
    let actions = vec![
        action(ActionKind::Open, By::Css, "", &address),
        missing,
        action(ActionKind::Check, By::Css, "", "jamais"),
    ];
    let outcome = play::run(&actions, true, captures.path());
    stop.store(true, Ordering::Relaxed);
    assert!(!outcome.passed);
    let error = outcome.error.expect("erreur");
    assert!(error.contains("Action 2 (Cliquer)"), "{error}");
    assert!(
        error.contains("Le texte « Rembourser » introuvable"),
        "{error}"
    );
    let run = outcome.run.expect("exécution");
    assert_eq!(run.actions.len(), 2, "la troisième n'est pas jouée");
    assert!(run.actions[1].capture.is_some());
}
