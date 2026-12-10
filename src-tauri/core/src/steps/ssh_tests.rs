//! SSH des natures (V6 lot G, NA2, NA5, R5, R6) : Batch sur « Un serveur SSH » et SFTP, contre
//! le serveur de test `ssh_testserver` (russh, sur 127.0.0.1, sans shell ni disque).

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::OnceLock;

use super::run::{self, StepRunResult};
use super::ssh::{self, Server, parse_server};
use super::ssh_testserver::{self as server, PASSWORD, Running, USER};
use super::{definition::Definition, find};

/// `known_hosts` d'Arnod pour tous les tests du fichier (un serveur par port, donc une ligne
/// par serveur).
fn known_hosts() -> PathBuf {
    static FILE: OnceLock<(tempfile::TempDir, PathBuf)> = OnceLock::new();
    let (_, path) = FILE.get_or_init(|| {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("ssh").join("known_hosts");
        ssh::set_known_hosts(path.clone());
        (dir, path)
    });
    path.clone()
}

fn start(seed: u8) -> Running {
    known_hosts();
    server::start(seed, 0).expect("serveur SSH de test")
}

fn values(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
    pairs
        .iter()
        .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
        .collect()
}

fn batch() -> Definition {
    find("batch").expect("la nature Batch s'essaie")
}

fn sftp() -> Definition {
    find("sftp").expect("la nature SFTP s'essaie")
}

fn remote(running: &Running, extra: &[(&str, &str)]) -> BTreeMap<String, String> {
    let host = format!("127.0.0.1:{}", running.port);
    let mut all = values(&[
        ("where", "Un serveur SSH"),
        ("host", &host),
        ("user", USER),
        ("password", PASSWORD),
    ]);
    all.extend(values(extra));
    all
}

fn play_batch(running: &Running, command: &str, extra: &[(&str, &str)]) -> StepRunResult {
    let dir = tempfile::tempdir().unwrap();
    run::execute_in(&batch(), command, &remote(running, extra), dir.path())
}

#[test]
fn na5_adresses_d_un_serveur() {
    assert_eq!(
        parse_server("batch.recette.local").unwrap(),
        Server {
            host: "batch.recette.local".into(),
            port: 22,
            user: None,
            path: None
        }
    );
    assert_eq!(
        parse_server("exploit@10.0.0.4:2222").unwrap(),
        Server {
            host: "10.0.0.4".into(),
            port: 2222,
            user: Some("exploit".into()),
            path: None
        }
    );
    assert_eq!(
        parse_server("sftp://depot@[::1]:2022/entrant/commande.csv").unwrap(),
        Server {
            host: "::1".into(),
            port: 2022,
            user: Some("depot".into()),
            path: Some("/entrant/commande.csv".into())
        }
    );
    assert_eq!(parse_server("ssh://hote").unwrap().port, 22);
    assert!(parse_server("").unwrap_err().contains("Serveur vide"));
    assert!(parse_server("hote:abc").unwrap_err().contains("Port"));
    assert_eq!(
        ssh::remote_command("ls", "/data/l'été"),
        r"cd '/data/l'\''été' && ls"
    );
    assert_eq!(ssh::remote_command("ls", "  "), "ls");
}

#[test]
fn na2_batch_sur_un_serveur_reussit_avec_sa_sortie_et_son_dossier() {
    let running = start(1);
    let result = play_batch(&running, "pwd", &[("directory", "/data/factures")]);
    assert!(result.ok, "{result:?}");
    assert!(result.summary.starts_with("Code de sortie 0 · "));
    assert_eq!(result.output.as_deref(), Some("/data/factures\n"));
    assert_eq!(running.commands(), ["cd '/data/factures' && pwd"]);
    // Première connexion : la clé est retenue, et le résultat le dit.
    let message = result.message.unwrap_or_default();
    assert!(message.contains("Première connexion"), "{message}");
    assert!(message.contains("retenue"));
    let file = std::fs::read_to_string(known_hosts()).unwrap();
    assert!(file.contains(&format!("[127.0.0.1]:{} ssh-ed25519 ", running.port)));
    // Deuxième connexion : rien à dire.
    let again = play_batch(&running, "echo bonjour", &[]);
    assert!(again.ok);
    assert_eq!(again.message, None);
    assert_eq!(again.output.as_deref(), Some("bonjour\n"));
}

#[test]
fn na2_code_de_sortie_attendu_et_sortie_d_erreur() {
    let running = start(2);
    let failed = play_batch(&running, "erreur", &[]);
    assert!(!failed.ok);
    assert_eq!(
        failed.message.as_deref(),
        Some("Code de sortie 3, 0 attendu.")
    );
    assert_eq!(failed.code.as_deref(), Some("3"));
    assert!(failed.output.unwrap().contains("mal tourne"));
    let expected = play_batch(&running, "exit 4", &[("exitCode", "4")]);
    assert!(expected.ok, "{expected:?}");
    let missing = play_batch(&running, "echo x", &[("directory", "/introuvable")]);
    assert!(!missing.ok);
    assert!(missing.output.unwrap().contains("No such file"));
}

#[test]
fn na2_delai_depasse_et_sortie_coupee() {
    let running = start(3);
    let slow = play_batch(&running, "sleep 5", &[("timeout", "500 ms")]);
    assert!(!slow.ok);
    assert!(
        slow.message
            .as_deref()
            .unwrap()
            .starts_with("Délai dépassé (500 ms)"),
        "{slow:?}"
    );
    assert!(slow.duration_ms < 4_000);
    let long = play_batch(&running, "beaucoup", &[]);
    assert!(long.ok);
    let output = long.output.unwrap();
    assert!(output.ends_with("… sortie coupée à 64 Ko"));
    assert!(output.len() < 70 * 1024);
}

#[test]
fn r6_mot_de_passe_refuse_et_cle_privee_acceptee() {
    let running = start(4);
    let refused = play_batch(&running, "echo x", &[("password", "mauvais")]);
    assert!(!refused.ok);
    let message = refused.message.unwrap();
    assert!(
        message.starts_with(&format!("Authentification refusée pour « {USER} »")),
        "{message}"
    );
    // Une clé OpenSSH collée dans le champ secret.
    let key = server::client_key_text();
    assert!(key.starts_with("-----BEGIN OPENSSH PRIVATE KEY-----"));
    let with_key = play_batch(&running, "echo cle", &[("password", &key)]);
    assert!(with_key.ok, "{with_key:?}");
    let unreadable = play_batch(
        &running,
        "echo x",
        &[("password", "-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n")],
    );
    assert!(
        unreadable
            .message
            .unwrap()
            .starts_with("Clé privée illisible")
    );
    // L'utilisateur peut venir de l'adresse.
    let host = format!("{USER}@127.0.0.1:{}", running.port);
    let from_host = play_batch(&running, "echo x", &[("user", ""), ("host", &host)]);
    assert!(from_host.ok, "{from_host:?}");
    let no_user = play_batch(&running, "echo x", &[("user", "")]);
    assert!(no_user.message.unwrap().starts_with("Utilisateur vide"));
}

#[test]
fn r5_aucun_serveur_sur_le_port() {
    known_hosts();
    let free = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = free.local_addr().unwrap().port();
    drop(free);
    let dir = tempfile::tempdir().unwrap();
    let result = run::execute_in(
        &batch(),
        "echo x",
        &values(&[
            ("where", "Un serveur SSH"),
            ("host", &format!("127.0.0.1:{port}")),
            ("user", USER),
            ("password", PASSWORD),
        ]),
        dir.path(),
    );
    assert_eq!(
        result.message.as_deref(),
        Some(
            format!("127.0.0.1:{port} refuse la connexion : aucun serveur SSH sur ce port ?")
                .as_str()
        )
    );
}

#[test]
fn une_cle_d_hote_qui_a_change_est_refusee() {
    let running = start(5);
    // Une autre clé retenue pour ce serveur, comme après une réinstallation.
    russh::keys::known_hosts::learn_known_hosts_path(
        "127.0.0.1",
        running.port,
        server::host_key(6).public_key(),
        known_hosts(),
    )
    .unwrap();
    let result = play_batch(&running, "echo x", &[]);
    assert!(!result.ok);
    let message = result.message.unwrap();
    assert!(
        message.starts_with(&format!("La clé de 127.0.0.1:{} a changé", running.port)),
        "{message}"
    );
    assert!(running.commands().is_empty(), "rien n'est parti");
}

fn sftp_values(running: &Running, extra: &[(&str, &str)]) -> BTreeMap<String, String> {
    let host = format!("127.0.0.1:{}", running.port);
    let mut all = values(&[
        ("mode", "Lire"),
        ("host", &host),
        ("user", USER),
        ("password", PASSWORD),
    ]);
    all.extend(values(extra));
    all
}

#[test]
fn na5_sftp_lit_un_fichier_distant() {
    let running = start(7);
    running.put("/sortant/factures.csv", b"numero;montant\nF-1;12,50\n");
    let dir = tempfile::tempdir().unwrap();
    let read = run::execute_in(
        &sftp(),
        "/sortant/factures.csv",
        &sftp_values(&running, &[]),
        dir.path(),
    );
    assert!(read.ok, "{read:?}");
    assert!(read.summary.starts_with("Lu · 25 octets · "));
    assert_eq!(read.output.as_deref(), Some("numero;montant\nF-1;12,50\n"));
    // Binaire : décrit, pas montré.
    running.put("/sortant/image.png", &[0x89, b'P', b'N', b'G', 0xff, 0xfe]);
    let binary = run::execute_in(
        &sftp(),
        "/sortant/image.png",
        &sftp_values(&running, &[]),
        dir.path(),
    );
    assert_eq!(
        binary.output.as_deref(),
        Some("(contenu binaire, 6 octets)")
    );
    // L'adresse complète dans le sujet, sans « Serveur ».
    let subject = format!(
        "sftp://{USER}@127.0.0.1:{}/sortant/factures.csv",
        running.port
    );
    let from_subject = run::execute_in(
        &sftp(),
        &subject,
        &values(&[("mode", "Lire"), ("password", PASSWORD)]),
        dir.path(),
    );
    assert!(from_subject.ok, "{from_subject:?}");
}

#[test]
fn na5_sftp_fichier_absent_ou_interdit() {
    let running = start(8);
    let dir = tempfile::tempdir().unwrap();
    let missing = run::execute_in(
        &sftp(),
        "/sortant/absent.csv",
        &sftp_values(&running, &[]),
        dir.path(),
    );
    assert_eq!(
        missing.message.as_deref(),
        Some("« /sortant/absent.csv » n'existe pas sur le serveur.")
    );
    let denied = run::execute_in(
        &sftp(),
        "/interdit/secret.txt",
        &sftp_values(&running, &[]),
        dir.path(),
    );
    assert_eq!(
        denied.message.as_deref(),
        Some("Accès refusé à « /interdit/secret.txt ».")
    );
}

#[test]
fn na5_sftp_depose_un_fichier_du_projet_sans_en_sortir() {
    let running = start(9);
    let project = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(project.path().join("fichiers")).unwrap();
    std::fs::write(
        project.path().join("fichiers/commande.csv"),
        "sku;qte\nA-1;2\n",
    )
    .unwrap();
    let upload = run::execute_in(
        &sftp(),
        "/entrant/commande.csv",
        &sftp_values(
            &running,
            &[("mode", "Déposer"), ("file", "fichiers/commande.csv")],
        ),
        project.path(),
    );
    assert!(upload.ok, "{upload:?}");
    assert!(upload.summary.starts_with("Déposé · 14 octets · "));
    assert_eq!(
        running.file("/entrant/commande.csv").as_deref(),
        Some(&b"sku;qte\nA-1;2\n"[..])
    );
    // Hors du projet : refusé avant toute connexion.
    let outside = tempfile::tempdir().unwrap();
    std::fs::write(outside.path().join("autre.txt"), "x").unwrap();
    let escape = format!(
        "../{}/autre.txt",
        outside.path().file_name().unwrap().to_string_lossy()
    );
    let refused = run::execute_in(
        &sftp(),
        "/entrant/autre.txt",
        &sftp_values(&running, &[("mode", "Déposer"), ("file", &escape)]),
        project.path(),
    );
    assert!(refused.message.unwrap().contains("hors du projet"));
    let absent = run::execute_in(
        &sftp(),
        "/entrant/x.csv",
        &sftp_values(&running, &[("mode", "Déposer"), ("file", "fichiers/x.csv")]),
        project.path(),
    );
    assert_eq!(
        absent.message.as_deref(),
        Some("Fichier « fichiers/x.csv » introuvable.")
    );
    assert!(running.file("/entrant/autre.txt").is_none());
}

#[test]
fn sftp_et_batch_distant_sont_livres() {
    let index = super::index::embedded();
    for id in ["sftp", "batch"] {
        let entry = index
            .natures
            .iter()
            .find(|e| e.definition.id == id)
            .unwrap();
        assert!(run::available(&entry.definition), "{id}");
    }
}
