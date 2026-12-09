//! Index signé du catalogue (V6 lot A, `docs/plan-v6.md`, R1 à R4).

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use ring::signature::{Ed25519KeyPair, KeyPair};

use super::index::{self, CheckOutcome, IndexOrigin, LocalState};
use super::{Origin, build};

fn keypair() -> (Ed25519KeyPair, String) {
    let rng = ring::rand::SystemRandom::new();
    let pkcs8 = Ed25519KeyPair::generate_pkcs8(&rng).unwrap();
    let pair = Ed25519KeyPair::from_pkcs8(pkcs8.as_ref()).unwrap();
    let public = STANDARD.encode(pair.public_key().as_ref());
    (pair, public)
}

fn signed(pair: &Ed25519KeyPair, version: &str) -> (Vec<u8>, String) {
    let mut index = index::embedded();
    index.version = version.to_owned();
    let bytes = serde_json::to_vec(&index).unwrap();
    let signature = STANDARD.encode(pair.sign(&bytes).as_ref());
    (bytes, signature)
}

fn project() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(
        dir.path().join("opencollection.yml"),
        "opencollection: 1.0.0\ninfo:\n  name: Boutique\nextensions:\n  arnod:\n    version: 1\n    id: 6c1f4e0a-2b3c-4d5e-8f90-0a1b2c3d4e5f\n",
    )
    .unwrap();
    dir
}

#[test]
fn l_index_embarque_est_valide_et_complet() {
    let index = index::embedded();
    assert!(index::is_index_version(&index.version));
    let ids: Vec<&str> = index
        .natures
        .iter()
        .map(|e| e.definition.id.as_str())
        .collect();
    assert_eq!(
        ids,
        [
            "soap", "ui", "script", "batch", "kafka", "sql", "grpc", "sftp"
        ]
    );
}

#[test]
fn r1_signature_verifiee_avec_la_cle() {
    let (pair, public) = keypair();
    let (bytes, signature) = signed(&pair, "2026.12.01");
    assert!(index::verify(&bytes, &signature, &public).is_ok());
    let mut tampered = bytes.clone();
    tampered[10] ^= 1;
    assert!(index::verify(&tampered, &signature, &public).is_err());
    let (_, other) = keypair();
    assert!(index::verify(&bytes, &signature, &other).is_err());
}

#[test]
fn r1_un_index_plus_recent_et_signe_est_mis_en_service() {
    let data = tempfile::tempdir().unwrap();
    let (pair, public) = keypair();
    let (bytes, signature) = signed(&pair, "2026.12.01");
    let check = index::receive(data.path(), &public, &bytes, &signature, 42).unwrap();
    assert_eq!(check.outcome, CheckOutcome::Updated);
    let (current, origin) = index::current(data.path(), Some(&public));
    assert_eq!(current.version, "2026.12.01");
    assert_eq!(origin, IndexOrigin::Downloaded);
    assert_eq!(index::local_state(data.path()).checked_at, Some(42));
    // Sans la clé, le cache n'est pas cru.
    assert_eq!(index::current(data.path(), None).1, IndexOrigin::Embedded);
    // Le même index : à jour.
    let again = index::receive(data.path(), &public, &bytes, &signature, 43).unwrap();
    assert_eq!(again.outcome, CheckOutcome::Current);
}

#[test]
fn r1_un_index_mal_signe_ou_plus_ancien_est_refuse_sans_rien_ecrire() {
    let data = tempfile::tempdir().unwrap();
    let (pair, public) = keypair();
    let (bytes, _) = signed(&pair, "2026.12.01");
    let (other, _) = keypair();
    let wrong = STANDARD.encode(other.sign(&bytes).as_ref());
    let error = index::receive(data.path(), &public, &bytes, &wrong, 1).unwrap_err();
    assert!(error.message.contains("signature"), "{}", error.message);
    assert!(!data.path().join("steps/index.json").exists());
    let (old, signature) = signed(&pair, "2026.10.01");
    let error = index::receive(data.path(), &public, &old, &signature, 1).unwrap_err();
    assert!(error.message.contains("plus ancien"), "{}", error.message);
    assert!(!data.path().join("steps/index.json").exists());
}

#[test]
fn ca1_les_natures_arrivees_depuis_la_derniere_visite_sont_nouvelles() {
    let index = index::embedded();
    let fresh = build(
        &index,
        IndexOrigin::Embedded,
        false,
        &LocalState::default(),
        None,
    );
    let new: Vec<&str> = fresh
        .natures
        .iter()
        .filter(|n| n.new)
        .map(|n| n.definition.id.as_str())
        .collect();
    assert_eq!(new, ["kafka", "sql", "grpc"]);
    let seen = LocalState {
        seen: Some(index.version.clone()),
        checked_at: None,
    };
    let after = build(&index, IndexOrigin::Embedded, false, &seen, None);
    assert!(after.natures.iter().all(|n| !n.new));
    let data = tempfile::tempdir().unwrap();
    index::mark_seen(data.path(), &index.version).unwrap();
    assert_eq!(index::local_state(data.path()), seen);
}

#[test]
fn r3_r4_epingler_une_nature_l_ajoute_au_projet_et_signale_une_mise_a_jour() {
    let dir = project();
    let index = index::embedded();
    let none = build(
        &index,
        IndexOrigin::Embedded,
        false,
        &LocalState::default(),
        Some(index::pins(dir.path())),
    );
    let in_project: Vec<&str> = none
        .natures
        .iter()
        .filter(|n| n.in_project)
        .map(|n| n.definition.id.as_str())
        .collect();
    assert_eq!(in_project, ["rest", "soap", "script"]);
    assert!(none.natures.iter().all(|n| n.origin == Origin::Builtin
        || n.definition.id != "rest" && !index::ALWAYS.contains(&n.definition.id.as_str())));

    index::pin(dir.path(), &index, "kafka", Some("1.0.2")).unwrap();
    index::pin(dir.path(), &index, "batch", Some("0.9.0")).unwrap();
    let pins = index::pins(dir.path());
    assert_eq!(pins.get("kafka").map(String::as_str), Some("1.0.2"));
    let catalog = build(
        &index,
        IndexOrigin::Embedded,
        false,
        &LocalState::default(),
        Some(pins),
    );
    let kafka = catalog
        .natures
        .iter()
        .find(|n| n.definition.id == "kafka")
        .unwrap();
    assert!(kafka.in_project && !kafka.update && !kafka.runnable);
    let batch = catalog
        .natures
        .iter()
        .find(|n| n.definition.id == "batch")
        .unwrap();
    assert!(batch.update, "0.9.0 épinglée, 1.0.0 au catalogue");

    index::pin(dir.path(), &index, "kafka", None).unwrap();
    assert!(!index::pins(dir.path()).contains_key("kafka"));
    assert!(index::pin(dir.path(), &index, "rest", Some("1.0.0")).is_err());
    assert!(index::pin(dir.path(), &index, "inconnue", Some("1.0.0")).is_err());
    assert!(index::pin(dir.path(), &index, "sql", Some("1.0")).is_err());
}

#[test]
fn les_versions_se_comparent_par_nombre() {
    assert!(index::older("0.9.0", "0.10.0"));
    assert!(!index::older("1.0.2", "1.0.2"));
    assert!(index::older("x", "1.0.0"));
    assert!(index::is_index_version("2026.11.07"));
    assert!(!index::is_index_version("2026-11-07"));
}
