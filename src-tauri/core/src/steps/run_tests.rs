//! Moteur WASM et nature SQL (V6 lot B, R2, R5, R6) : modules embarqués, adresses permises,
//! délai, résultat, puis la nature SQL contre un faux serveur PostgreSQL local.

use std::collections::BTreeMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use serde_json::json;

use super::definition::Engine;
use super::run::{self, StepRunResult};
use super::{find, index};
use crate::wasm;

fn sql() -> super::Definition {
    find("sql").expect("la nature SQL s'essaie")
}

fn values(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
    let given: BTreeMap<String, String> = pairs
        .iter()
        .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
        .collect();
    super::values::normalize(&sql(), &given).expect("valeurs valides")
}

#[test]
fn chaque_module_embarque_a_l_empreinte_de_l_index() {
    // R2 : un module livré correspond à l'empreinte de l'index embarqué.
    let mut embedded = 0;
    for entry in index::embedded().natures {
        if let Engine::Wasm { module, sha256, .. } = &entry.definition.engine
            && let Some(bytes) = run::module(module)
        {
            embedded += 1;
            assert_eq!(wasm::sha256_hex(bytes), *sha256, "empreinte de {module}");
        }
    }
    assert!(embedded >= 1);
    assert!(run::available(&sql()));
    assert!(index::runnable(&sql()));
}

#[test]
fn un_module_d_une_autre_empreinte_n_est_jamais_charge() {
    let bytes = run::module("sql.wasm").expect("module SQL embarqué");
    let error = wasm::run(
        bytes,
        &"0".repeat(64),
        &json!({}),
        Vec::new(),
        Duration::from_secs(1),
    )
    .expect_err("empreinte refusée");
    assert!(error.contains("empreinte"), "{error}");
}

#[test]
fn la_nature_sql_s_essaie_et_se_reconnait() {
    let catalog = super::build(
        &index::embedded(),
        index::IndexOrigin::Embedded,
        false,
        &index::LocalState::default(),
        None,
    );
    let sql = catalog
        .natures
        .iter()
        .find(|n| n.definition.id == "sql")
        .expect("SQL au catalogue");
    assert!(sql.trial && sql.runnable);
    let kafka = catalog
        .natures
        .iter()
        .find(|n| n.definition.id == "kafka")
        .expect("Kafka au catalogue");
    assert!(kafka.trial && kafka.runnable, "module Kafka livré (lot E1)");
    let detection = super::detect("select * from orders").expect("reconnue");
    assert_eq!(detection.nature, "sql");
}

#[test]
fn delai_saisi() {
    assert_eq!(run::parse_timeout(""), Ok(run::DEFAULT_TIMEOUT));
    assert_eq!(run::parse_timeout("30 s"), Ok(Duration::from_secs(30)));
    assert_eq!(run::parse_timeout("500 ms"), Ok(Duration::from_millis(500)));
    assert_eq!(run::parse_timeout("2 min"), Ok(Duration::from_secs(120)));
    assert_eq!(run::parse_timeout("45"), Ok(Duration::from_secs(45)));
    assert!(run::parse_timeout("bientôt").is_err());
    assert!(run::parse_timeout("0 s").is_err());
    assert!(run::parse_timeout("16 min").is_err());
}

#[test]
fn adresses_permises_tirees_de_la_connexion() {
    // R5 : le module ne joint que la base de la connexion.
    let definition = sql();
    let allowed = |connection: &str| {
        run::allowed(
            &definition,
            "SELECT 1",
            &values(&[("connection", connection), ("user", "u")]),
        )
    };
    assert_eq!(allowed("db.interne/boutique"), vec!["db.interne:5432"]);
    assert_eq!(allowed("DB.interne:6543/boutique"), vec!["db.interne:6543"]);
    assert_eq!(
        allowed("postgres://127.0.0.1:55432/b"),
        vec!["127.0.0.1:55432"]
    );
    assert!(allowed("").is_empty());
}

#[test]
fn le_module_ne_joint_aucune_autre_adresse() {
    let bytes = run::module("sql.wasm").expect("module SQL embarqué");
    let definition = sql();
    let Engine::Wasm { sha256, .. } = &definition.engine else {
        panic!("module attendu");
    };
    let input = json!({
        "subject": "SELECT 1",
        "values": values(&[("connection", "127.0.0.1:1/b"), ("user", "u")]),
    });
    let output = wasm::run(
        bytes,
        sha256,
        &input,
        vec!["db.interne:5432".to_owned()],
        Duration::from_secs(5),
    )
    .expect("le module répond");
    let result = run::result_of(&output, 0);
    assert!(!result.ok);
    let message = result.message.unwrap_or_default();
    assert!(message.contains("127.0.0.1:1"), "{message}");
    assert!(message.contains("pas le droit"), "{message}");
}

#[test]
fn une_variable_n_est_pas_remplacee_dans_un_essai() {
    let result = run::execute(
        &sql(),
        "SELECT 1",
        &values(&[("connection", "{{dbHost}}/b"), ("user", "u")]),
    );
    assert!(!result.ok);
    assert!(result.message.unwrap_or_default().contains("{{dbHost}}"));
}

#[test]
fn resultat_lu_dans_la_sortie() {
    let ok = run::result_of(
        &json!({
            "ok": true, "summary": "2 lignes · 3 ms", "columns": ["id", "nom"],
            "rows": [[1, "Ada"], [2, null]], "rowCount": 2, "truncated": false
        }),
        4,
    );
    assert!(ok.ok);
    assert_eq!(ok.summary, "2 lignes · 3 ms");
    let table = ok.table.expect("tableau");
    assert_eq!(table.columns, vec!["id", "nom"]);
    assert_eq!(
        table.rows[0],
        vec![Some("1".to_owned()), Some("Ada".to_owned())]
    );
    assert_eq!(table.rows[1][1], None);
    let failed = run::result_of(
        &json!({ "ok": false, "message": "La table « x » n'existe pas.", "code": "42P01" }),
        2,
    );
    assert!(!failed.ok);
    assert_eq!(failed.code.as_deref(), Some("42P01"));
    let json = serde_json::to_value(&failed).expect("sérialisable");
    assert_eq!(json["durationMs"], 2);
    assert!(json.get("table").is_none());
}

// --- Faux serveur PostgreSQL (protocole 3, mot de passe en clair) ---

fn read_exact(stream: &mut TcpStream, n: usize) -> Vec<u8> {
    let mut buf = vec![0u8; n];
    stream.read_exact(&mut buf).expect("lecture");
    buf
}

fn read_message(stream: &mut TcpStream) -> (u8, Vec<u8>) {
    let tag = read_exact(stream, 1)[0];
    let len = i32::from_be_bytes(read_exact(stream, 4).try_into().expect("longueur"));
    (
        tag,
        read_exact(stream, usize::try_from(len).expect("longueur") - 4),
    )
}

fn send(stream: &mut TcpStream, tag: u8, body: &[u8]) {
    let mut out = vec![tag];
    out.extend_from_slice(&i32::try_from(body.len() + 4).expect("taille").to_be_bytes());
    out.extend_from_slice(body);
    stream.write_all(&out).expect("écriture");
}

fn cstrings(body: &[u8]) -> Vec<String> {
    body.split(|&b| b == 0)
        .map(|s| String::from_utf8_lossy(s).into_owned())
        .collect()
}

/// Ce que le faux serveur a reçu : mot de passe, requête préparée, paramètres.
#[derive(Debug, Default)]
struct Received {
    password: String,
    query: String,
    params: Vec<String>,
}

fn fake_postgres() -> (u16, mpsc::Receiver<Received>) {
    let listener = TcpListener::bind("127.0.0.1:0").expect("port libre");
    let port = listener.local_addr().expect("adresse").port();
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let (mut stream, _) = listener.accept().expect("connexion");
        let mut received = Received::default();
        let len = i32::from_be_bytes(read_exact(&mut stream, 4).try_into().expect("longueur"));
        let _startup = read_exact(&mut stream, usize::try_from(len).expect("longueur") - 4);
        send(&mut stream, b'R', &3i32.to_be_bytes());
        let (_, body) = read_message(&mut stream);
        received.password = cstrings(&body)[0].clone();
        send(&mut stream, b'R', &0i32.to_be_bytes());
        send(&mut stream, b'Z', b"I");
        loop {
            let (tag, body) = read_message(&mut stream);
            match tag {
                b'P' => received.query = cstrings(&body)[1].clone(),
                b'B' => {
                    // portail, instruction, formats (0), nombre de paramètres.
                    let mut at = 2 + 2;
                    let count = usize::from(u16::from_be_bytes([body[at], body[at + 1]]));
                    at += 2;
                    for _ in 0..count {
                        let len = i32::from_be_bytes(body[at..at + 4].try_into().expect("len"));
                        at += 4;
                        let len = usize::try_from(len).expect("len");
                        received
                            .params
                            .push(String::from_utf8_lossy(&body[at..at + len]).into_owned());
                        at += len;
                    }
                }
                b'S' => break,
                _ => {}
            }
        }
        send(&mut stream, b'1', &[]);
        send(&mut stream, b'2', &[]);
        let mut description = 2u16.to_be_bytes().to_vec();
        for (name, oid) in [("id", 23i32), ("nom", 25)] {
            description.extend_from_slice(name.as_bytes());
            description.push(0);
            description.extend_from_slice(&0i32.to_be_bytes());
            description.extend_from_slice(&0i16.to_be_bytes());
            description.extend_from_slice(&oid.to_be_bytes());
            description.extend_from_slice(&4i16.to_be_bytes());
            description.extend_from_slice(&(-1i32).to_be_bytes());
            description.extend_from_slice(&0i16.to_be_bytes());
        }
        send(&mut stream, b'T', &description);
        for (id, nom) in [("42", Some("Clavier")), ("43", None)] {
            let mut row = 2u16.to_be_bytes().to_vec();
            row.extend_from_slice(&2i32.to_be_bytes());
            row.extend_from_slice(id.as_bytes());
            match nom {
                Some(nom) => {
                    row.extend_from_slice(&i32::try_from(nom.len()).expect("len").to_be_bytes());
                    row.extend_from_slice(nom.as_bytes());
                }
                None => row.extend_from_slice(&(-1i32).to_be_bytes()),
            }
            send(&mut stream, b'D', &row);
        }
        send(&mut stream, b'C', b"SELECT 2\0");
        send(&mut stream, b'Z', b"I");
        tx.send(received).expect("canal");
    });
    (port, rx)
}

#[test]
fn requete_sql_parametree_sur_un_serveur_local() {
    let (port, rx) = fake_postgres();
    let connection = format!("127.0.0.1:{port}/boutique");
    let result: StepRunResult = run::execute(
        &sql(),
        "SELECT id, nom FROM produits WHERE id >= :id AND nom <> ':pas'",
        &values(&[
            ("connection", &connection),
            ("user", "lecteur"),
            ("password", "motdepasse"),
            ("parameters", ":id = 42"),
            ("timeout", "5 s"),
        ]),
    );
    assert!(result.ok, "{result:?}");
    assert!(result.summary.starts_with("2 lignes"), "{}", result.summary);
    let table = result.table.expect("tableau");
    assert_eq!(table.columns, vec!["id", "nom"]);
    assert_eq!(
        table.rows[0],
        vec![Some("42".to_owned()), Some("Clavier".to_owned())]
    );
    assert_eq!(table.rows[1][1], None);
    assert_eq!(table.total, 2);
    let received = rx.recv_timeout(Duration::from_secs(5)).expect("reçu");
    assert_eq!(received.password, "motdepasse");
    assert_eq!(
        received.query,
        "SELECT id, nom FROM produits WHERE id >= $1 AND nom <> ':pas'"
    );
    assert_eq!(received.params, vec!["42"]);
}

#[test]
fn delai_depasse_sur_un_serveur_muet() {
    let listener = TcpListener::bind("127.0.0.1:0").expect("port libre");
    let port = listener.local_addr().expect("adresse").port();
    let handle = thread::spawn(move || {
        let accepted = listener.accept();
        thread::sleep(Duration::from_millis(1500));
        drop(accepted);
    });
    let connection = format!("127.0.0.1:{port}/b");
    let result = run::execute(
        &sql(),
        "SELECT 1",
        &values(&[
            ("connection", &connection),
            ("user", "u"),
            ("timeout", "300 ms"),
        ]),
    );
    assert!(!result.ok);
    assert!(result.duration_ms < 1400, "{}", result.duration_ms);
    let _ = handle.join();
}

/// Vraie base, si `ARNOD_PG_TEST` donne `hôte:port/base` (utilisateur `ARNOD_PG_USER`, mot de
/// passe `ARNOD_PG_PASSWORD`) : SCRAM-SHA-256, erreur SQLSTATE.
#[test]
fn vraie_base_postgresql_si_fournie() {
    let Ok(connection) = std::env::var("ARNOD_PG_TEST") else {
        return;
    };
    let user = std::env::var("ARNOD_PG_USER").unwrap_or_else(|_| "arnod".to_owned());
    let password = std::env::var("ARNOD_PG_PASSWORD").unwrap_or_default();
    let base = [
        ("connection", connection.as_str()),
        ("user", user.as_str()),
        ("password", password.as_str()),
    ];
    let ok = run::execute(
        &sql(),
        "SELECT n, 'ligne ' || n AS texte FROM generate_series(1, :fin) AS n",
        &values(&[
            base[0],
            base[1],
            base[2],
            ("parameters", ":fin = 3"),
            ("limit", "2"),
        ]),
    );
    assert!(ok.ok, "{ok:?}");
    let table = ok.table.expect("tableau");
    assert_eq!(table.rows.len(), 2);
    assert_eq!(table.total, 3);
    assert!(table.truncated);
    let failed = run::execute(&sql(), "SELECT * FROM absente", &values(&base));
    assert_eq!(failed.code.as_deref(), Some("42P01"), "{failed:?}");
    let refused = run::execute(
        &sql(),
        "SELECT 1",
        &values(&[base[0], base[1], ("password", "faux")]),
    );
    assert!(!refused.ok);
}

// --- V6 lot B2 : Batch sur ce poste (NA2, 2.1-a quinquies) ---

fn batch_values(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
    pairs
        .iter()
        .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
        .collect()
}

fn batch() -> super::definition::Definition {
    super::find("batch").expect("Batch s'essaie depuis l'accueil")
}

#[test]
fn na2_batch_s_essaie_et_rend_sa_sortie_et_son_code() {
    let dir = tempfile::tempdir().unwrap();
    let result = super::run::execute_in(
        &batch(),
        "echo bonjour",
        &batch_values(&[("where", "Ce poste")]),
        dir.path(),
    );
    assert!(result.ok, "{result:?}");
    assert_eq!(result.code.as_deref(), Some("0"));
    assert!(
        result.summary.starts_with("Code de sortie 0"),
        "{}",
        result.summary
    );
    assert!(result.output.unwrap().contains("bonjour"));
}

#[test]
fn na2_un_autre_code_de_sortie_fait_echouer_sauf_s_il_est_attendu() {
    let dir = tempfile::tempdir().unwrap();
    let failed = super::run::execute_in(&batch(), "exit 3", &batch_values(&[]), dir.path());
    assert!(!failed.ok);
    assert_eq!(failed.code.as_deref(), Some("3"));
    assert_eq!(
        failed.message.as_deref(),
        Some("Code de sortie 3, 0 attendu.")
    );
    let expected = super::run::execute_in(
        &batch(),
        "exit 3",
        &batch_values(&[("exitCode", "3")]),
        dir.path(),
    );
    assert!(expected.ok, "{expected:?}");
}

#[test]
fn na2_le_dossier_de_travail_part_de_la_base() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::create_dir(dir.path().join("lots")).unwrap();
    std::fs::write(dir.path().join("lots").join("marque.txt"), "ici").unwrap();
    let command = if cfg!(windows) {
        "type marque.txt"
    } else {
        "cat marque.txt"
    };
    let result = super::run::execute_in(
        &batch(),
        command,
        &batch_values(&[("directory", "lots")]),
        dir.path(),
    );
    assert!(result.ok, "{result:?}");
    assert!(result.output.unwrap().contains("ici"));
    let missing = super::run::execute_in(
        &batch(),
        "echo x",
        &batch_values(&[("directory", "absent")]),
        dir.path(),
    );
    assert!(
        missing
            .message
            .unwrap()
            .starts_with("Dossier de travail introuvable")
    );
}

#[test]
fn na2_le_delai_arrete_le_traitement() {
    let dir = tempfile::tempdir().unwrap();
    let command = if cfg!(windows) {
        "ping -n 6 127.0.0.1 >nul"
    } else {
        "sleep 5"
    };
    let started = std::time::Instant::now();
    let result = super::run::execute_in(
        &batch(),
        command,
        &batch_values(&[("timeout", "300 ms")]),
        dir.path(),
    );
    assert!(started.elapsed() < std::time::Duration::from_secs(4));
    assert!(!result.ok);
    assert!(
        result
            .message
            .unwrap()
            .starts_with("Délai dépassé (300 ms)")
    );
}

#[test]
fn na2_ssh_sans_serveur_et_variables_sont_refuses_dans_un_essai() {
    let dir = tempfile::tempdir().unwrap();
    // « Un serveur SSH » passe par le client SSH (lot G) : sans serveur écrit, rien ne part.
    let ssh = super::run::execute_in(
        &batch(),
        "echo x",
        &batch_values(&[("where", "Un serveur SSH")]),
        dir.path(),
    );
    assert!(ssh.message.unwrap().contains("Serveur vide"));
    let variable = super::run::execute(&batch(), "./facturation.sh {{date}}", &batch_values(&[]));
    assert!(variable.message.unwrap().contains("{{date}}"));
}

#[test]
fn na2_une_sortie_trop_longue_est_coupee() {
    let dir = tempfile::tempdir().unwrap();
    let command = if cfg!(windows) {
        "for /L %i in (1,1,9000) do @echo 0123456789"
    } else {
        "i=0; while [ $i -lt 9000 ]; do echo 0123456789; i=$((i+1)); done"
    };
    let result = super::run::execute_in(&batch(), command, &batch_values(&[]), dir.path());
    assert!(result.ok, "{result:?}");
    let output = result.output.unwrap();
    assert!(output.ends_with("… sortie coupée à 64 Ko"));
    assert!(output.len() <= super::batch::MAX_OUTPUT + 40);
}
