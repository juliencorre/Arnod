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
  <label>Code secret <input id="code" type="password"></label>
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
            // Une connexion par fil, lecture bornée : le navigateur ouvre des connexions
            // d'avance sans rien y envoyer, qui bloquaient la vraie requête derrière elles
            // (« Le navigateur ne répond plus » sous Windows).
            std::thread::spawn(move || {
                let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(5)));
                let mut buf = [0u8; 4096];
                let read = stream.read(&mut buf).unwrap_or(0);
                if read == 0 {
                    return;
                }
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
            });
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

/// Délai de l'ouverture dans les tests qui jouent le navigateur : sur une machine de CI chargée
/// (Edge sous Windows), la première page d'un profil neuf dépasse le délai par défaut.
pub(crate) const OPEN_CI_MS: u64 = 60_000;

/// « Ouvrir `address` », au délai des tests.
pub(crate) fn open(address: &str) -> Action {
    let mut open = action(ActionKind::Open, By::Css, "", address);
    open.timeout_ms = Some(OPEN_CI_MS);
    open
}

/// Un seul navigateur à la fois : lancés ensemble au milieu des autres tests, ils n'ouvraient
/// pas DevTools dans le délai sur une machine de CI chargée.
static BROWSER: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Le navigateur du poste, réservé au test appelant tant que le verrou rendu vit ; `None` (test
/// sauté) sans navigateur installé.
pub(crate) fn browser_here() -> Option<std::sync::MutexGuard<'static, ()>> {
    match browser::find() {
        Ok(_) => Some(
            BROWSER
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner),
        ),
        Err(message) => {
            eprintln!("Test sauté, pas de navigateur : {message}");
            None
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
    let Some(_seul) = browser_here() else {
        return;
    };
    let (address, stop) = serve();
    let captures = tempfile::tempdir().expect("dossier");
    let mut read = action(ActionKind::Read, By::Css, "#ref", "");
    read.variable = "reference".to_owned();
    let actions = vec![
        open(&address),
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
    let Some(_seul) = browser_here() else {
        return;
    };
    let (address, stop) = serve();
    let captures = tempfile::tempdir().expect("dossier");
    let mut missing = action(ActionKind::Click, By::Text, "Rembourser", "");
    missing.timeout_ms = Some(600);
    let actions = vec![
        open(&address),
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

mod record {
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};

    use super::super::record::{Gesture, Recorder, Recording, variable_name};
    use super::{ActionKind, By, action, browser_here, serve};

    fn gesture(kind: &str, text: &str, label: &str, css: &str, value: &str) -> Gesture {
        Gesture {
            kind: kind.to_owned(),
            text: text.to_owned(),
            label: label.to_owned(),
            css: css.to_owned(),
            value: value.to_owned(),
            password: false,
        }
    }

    #[test]
    fn r9_nom_de_variable_tire_du_libelle() {
        assert_eq!(variable_name("Mot de passe"), "motDePasse");
        assert_eq!(variable_name("Clé d'API"), "cleDApi");
        assert_eq!(variable_name("  "), "motDePasse");
        assert_eq!(variable_name("2e code"), "v2eCode");
    }

    #[test]
    fn r9_les_gestes_deviennent_des_actions() {
        let mut r = Recording::starting_at("http://boutique.test/pay");
        assert!(r.add(&gesture("click", "Payer", "", "button", "")));
        let long = "Un très long texte de lien qui dépasse largement quarante caractères";
        assert!(r.add(&gesture("click", long, "", "#lien", "")));
        assert!(r.add(&gesture("fill", "", "Numéro de carte", "#card", "4242")));
        // Une seconde saisie dans le même champ remplace la première.
        assert!(r.add(&gesture(
            "fill",
            "",
            "Numéro de carte",
            "#card",
            "4242 4242"
        )));
        assert!(r.add(&gesture("fill", "", "", "input[name=\"q\"]", "chaussettes")));
        // Rien pour désigner l'élément : pas d'action.
        assert!(!r.add(&gesture("click", "", "", "", "")));
        assert!(!r.add(&gesture("scroll", "", "", "body", "")));
        let kinds: Vec<_> = r
            .actions
            .iter()
            .map(|a| (a.kind, a.by, a.target.as_str()))
            .collect();
        assert_eq!(
            kinds,
            vec![
                (ActionKind::Open, By::Css, ""),
                (ActionKind::Click, By::Text, "Payer"),
                (ActionKind::Click, By::Css, "#lien"),
                (ActionKind::Fill, By::Label, "Numéro de carte"),
                (ActionKind::Fill, By::Css, "input[name=\"q\"]"),
            ]
        );
        assert_eq!(r.actions[3].value, "4242 4242");
    }

    #[test]
    fn r9_un_mot_de_passe_devient_une_variable_secrete() {
        let mut r = Recording::starting_at("http://boutique.test/");
        let mut secret = gesture("fill", "", "Mot de passe", "#pwd", "");
        secret.password = true;
        assert!(r.add(&secret));
        assert!(r.add(&secret));
        assert_eq!(r.actions[1].value, "{{motDePasse}}");
        assert_eq!(r.actions.len(), 2);
        assert_eq!(r.secrets, vec!["motDePasse".to_owned()]);
        let json = serde_json::to_value(&r).unwrap();
        assert_eq!(json["secrets"], serde_json::json!(["motDePasse"]));
        assert_eq!(json["closed"], false);
    }

    #[test]
    fn r9_une_navigation_hors_geste_devient_une_ouverture() {
        let mut r = Recording::starting_at("http://boutique.test/pay");
        assert!(!r.navigated("http://boutique.test/pay/"));
        assert!(!r.navigated("about:blank"));
        assert!(r.navigated("http://boutique.test/compte"));
        assert_eq!(r.actions.len(), 2);
        assert_eq!(r.actions[1].value, "http://boutique.test/compte");
    }

    #[test]
    fn ih3_une_adresse_vide_est_refusee() {
        let sink = Arc::new(|_: &Recording| {});
        let error = Recorder::start("  ", true, sink).err().unwrap();
        assert!(error.contains("adresse"), "{error}");
    }

    #[test]
    fn ih3_les_gestes_faits_dans_le_navigateur_sont_enregistres() {
        let Some(_seul) = browser_here() else {
            return;
        };
        let (url, _stop) = serve();
        let seen: Arc<Mutex<Vec<usize>>> = Arc::default();
        let log = seen.clone();
        let sink = Arc::new(move |r: &Recording| {
            log.lock().unwrap().push(r.actions.len());
        });
        let recorder = Recorder::start(&url, true, sink).expect("enregistreur");
        assert!(
            recorder.browser.contains(char::is_numeric),
            "{}",
            recorder.browser
        );
        recorder
            .act(action(
                ActionKind::Fill,
                By::Label,
                "Numéro de carte",
                "4242",
            ))
            .unwrap();
        recorder
            .act(action(ActionKind::Fill, By::Css, "#code", "1234"))
            .unwrap();
        recorder
            .act(action(ActionKind::Click, By::Text, "Payer", ""))
            .unwrap();
        let deadline = Instant::now() + Duration::from_secs(5);
        while recorder.recording().actions.len() < 4 && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(50));
        }
        let recording = recorder.stop();
        let got: Vec<_> = recording
            .actions
            .iter()
            .map(|a| (a.kind, a.by, a.target.clone(), a.value.clone()))
            .collect();
        assert_eq!(
            got,
            vec![
                (ActionKind::Open, By::Css, String::new(), url.clone()),
                (
                    ActionKind::Fill,
                    By::Label,
                    "Numéro de carte".to_owned(),
                    "4242".to_owned()
                ),
                (
                    ActionKind::Fill,
                    By::Label,
                    "Code secret".to_owned(),
                    "{{codeSecret}}".to_owned()
                ),
                (
                    ActionKind::Click,
                    By::Text,
                    "Payer".to_owned(),
                    String::new()
                ),
            ]
        );
        assert_eq!(recording.secrets, vec!["codeSecret".to_owned()]);
        assert_eq!(seen.lock().unwrap().last(), Some(&4));
        assert!(!recording.closed);
    }
}

#[test]
fn r8_une_page_lente_attend_le_delai_de_l_ouverture() {
    let Some(_seul) = browser_here() else {
        return;
    };
    // La page ne répond qu'après 1,5 s : « Ouvrir » attend jusqu'à son délai (2 s) au lieu d'un
    // délai d'appel fixe, puis le dit en clair au-delà (1 s).
    let listener = TcpListener::bind("127.0.0.1:0").expect("port libre");
    let address = format!("http://{}/", listener.local_addr().expect("adresse"));
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            std::thread::spawn(move || {
                let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(5)));
                let mut buf = [0u8; 4096];
                if stream.read(&mut buf).unwrap_or(0) == 0 {
                    return;
                }
                std::thread::sleep(std::time::Duration::from_millis(1_500));
                let body = "<!doctype html><title>Lente</title><p>Enfin</p>";
                let _ = write!(
                    stream,
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
            });
        }
    });
    let captures = tempfile::tempdir().expect("dossier");
    let mut short = action(ActionKind::Open, By::Css, "", &address);
    short.timeout_ms = Some(1_000);
    let outcome = play::run(&[short], true, captures.path());
    let error = outcome.error.expect("erreur");
    assert!(
        error.contains(&format!(
            "Page « {address} » toujours sans réponse après 1 s."
        )),
        "{error}"
    );
    let captures = tempfile::tempdir().expect("dossier");
    let outcome = play::run(
        &[
            open(&address),
            action(ActionKind::Check, By::Css, "", "Enfin"),
        ],
        true,
        captures.path(),
    );
    assert!(outcome.passed, "{:?}", outcome.error);
}
