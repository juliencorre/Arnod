//! Certificat client d'un environnement (`docs/plan-v3.md`, lot D : AU1 ; R9, R10 ; écran 3.4-d).
//!
//! Le projet ne dit que **qu'un certificat est attendu** et pour quels serveurs : une entrée
//! `clientCertificates` par serveur, `type: pkcs12`, `pkcs12FilePath: "coffre:"` et rien d'autre
//! (R9). Chacun importe le sien sur son poste : le PFX est relu avec la phrase de passe saisie,
//! réécrit chiffré par un mot de passe tiré au hasard dans le dossier de données du poste
//! (`projects/<id>/certificats/`), et ce mot de passe va au coffre du système. Le PFX entier
//! ne tient pas dans le coffre de Windows (2 560 octets au plus par valeur) : c'est pourquoi
//! seul son mot de passe y va (décision du lot D).
//!
//! Le certificat n'est présenté qu'aux serveurs listés (R10, `*.` permis) : l'établi le joint à
//! l'envoi (`Prepared::client_cert`) quand l'hôte de l'adresse est listé, et le client qui le
//! porte ne suit pas une redirection vers un autre hôte.

use std::fs;
use std::path::{Path, PathBuf};

use p12_keystore::{KeyStore, KeyStoreEntry, Pkcs12ImportPolicy};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::cert;
use crate::error::{CommandError, CommandErrorKind};
use crate::secrets::{self, SecretStore};

/// Nom de l'entrée du coffre d'un environnement (jamais un nom de variable : `@` n'en est pas).
pub const SECRET: &str = "@certificatClient";

/// Valeur écrite dans `pkcs12FilePath` : le fichier est sur le poste, jamais dans le projet (R9).
pub const STORE_PATH: &str = "coffre:";

/// Dossier des certificats importés, sous le dossier du projet sur le poste.
const DIR: &str = "certificats";

/// Taille maximale d'un PFX importé.
const MAX_BYTES: usize = 1024 * 1024;

/// Certificat et clé prêts à être présentés (R10). La clé n'apparaît jamais dans `Debug`.
#[derive(Clone, PartialEq, Eq)]
pub struct ClientIdentity {
    /// Empreinte du certificat, clé du client HTTP qui le porte.
    pub fingerprint: String,
    /// Chaîne en DER, certificat du poste d'abord.
    pub chain: Vec<Vec<u8>>,
    /// Clé privée en PKCS#8 (DER).
    pub key: Vec<u8>,
    /// Serveurs auxquels le présenter.
    pub domains: Vec<String>,
}

impl std::fmt::Debug for ClientIdentity {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ClientIdentity")
            .field("fingerprint", &self.fingerprint)
            .field("domains", &self.domains)
            .finish_non_exhaustive()
    }
}

impl ClientIdentity {
    /// Le certificat est-il à présenter à `host` ? (R10)
    pub fn serves(&self, host: &str) -> bool {
        self.domains.iter().any(|domain| host_matches(domain, host))
    }
}

/// Certificat importé sur ce poste, tel que la carte le montre (3.4-d).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ClientCertInfo {
    /// Nom du fichier importé (« scoring-recette.pfx »).
    pub file_name: String,
    pub subject: String,
    pub issuer: String,
    /// Fin de validité, `jj/mm/aaaa`.
    pub not_after: String,
    pub fingerprint: String,
}

/// Certificat client d'un environnement : serveurs listés par le projet, certificat du poste.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ClientCert {
    /// Serveurs auxquels le présenter ; vide : aucun certificat attendu.
    pub domains: Vec<String>,
    /// Certificat importé sur ce poste, s'il y en a un.
    #[cfg_attr(feature = "ts", ts(optional))]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub installed: Option<ClientCertInfo>,
    /// Où le poste garde ce qui ouvre le certificat (« coffre de Windows »…).
    pub vault: String,
}

/// Nom du coffre du système, tel que la carte le montre.
pub fn vault_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "coffre de Windows"
    } else if cfg!(target_os = "macos") {
        "trousseau de macOS"
    } else {
        "coffre du système"
    }
}

/// Ce que garde le coffre : mot de passe du fichier réécrit, fichier, nom d'origine.
#[derive(Serialize, Deserialize)]
struct Stored {
    password: String,
    file: String,
    name: String,
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

/// Serveur écrit dans `domain`, réduit à son hôte en minuscules (sans schéma, port ni chemin).
pub fn normalize_domain(domain: &str) -> String {
    let text = domain.trim();
    let text = text.split_once("://").map_or(text, |(_, rest)| rest);
    let text = text.split(['/', '?', '#']).next().unwrap_or_default();
    let host = match text.rsplit_once(':') {
        Some((host, port)) if port.chars().all(|c| c.is_ascii_digit()) => host,
        _ => text,
    };
    host.trim_end_matches('.').to_ascii_lowercase()
}

/// `host` est-il couvert par `domain` ? `*.exemple.fr` couvre les sous-domaines (R10).
pub fn host_matches(domain: &str, host: &str) -> bool {
    let domain = normalize_domain(domain);
    let host = host.trim_end_matches('.').to_ascii_lowercase();
    if domain.is_empty() || host.is_empty() {
        return false;
    }
    match domain.strip_prefix("*.") {
        Some(parent) => host.len() > parent.len() + 1 && host.ends_with(&format!(".{parent}")),
        None => host == domain,
    }
}

/// Chaîne et clé d'un PFX, ouvert avec `passphrase`.
fn open(bytes: &[u8], passphrase: &str) -> Result<KeyStore, CommandError> {
    KeyStore::from_pkcs12(bytes, passphrase, Pkcs12ImportPolicy::Strict).map_err(|_| {
        invalid("Ce fichier ne s'ouvre pas : phrase de passe incorrecte, ou ce n'est pas un PFX.")
    })
}

/// Chaîne (DER) et clé (PKCS#8) d'un magasin ouvert ; refus expliqué s'il n'a pas de clé.
fn material(store: &KeyStore) -> Result<(Vec<Vec<u8>>, Vec<u8>), CommandError> {
    let (_, chain) = store
        .private_key_chain()
        .ok_or_else(|| invalid("Ce fichier ne contient pas de clé privée avec son certificat."))?;
    let certs: Vec<Vec<u8>> = chain.certs().iter().map(|c| c.as_der().to_vec()).collect();
    if certs.is_empty() {
        return Err(invalid(
            "Ce fichier ne contient pas de clé privée avec son certificat.",
        ));
    }
    let key = chain.key().as_der().to_vec();
    let der = rustls::pki_types::PrivateKeyDer::Pkcs8(key.clone().into());
    #[allow(deprecated)] // ring, comme `tls::provider`
    rustls::crypto::ring::sign::any_supported_type(&der)
        .map_err(|_| invalid("Le type de clé de ce certificat n'est pas pris en charge."))?;
    Ok((certs, key))
}

fn info(name: &str, chain: &[Vec<u8>]) -> Result<ClientCertInfo, CommandError> {
    let leaf = chain
        .first()
        .ok_or_else(|| invalid("Ce fichier ne contient pas de certificat."))?;
    let parsed = cert::parse_der(leaf)?;
    Ok(ClientCertInfo {
        file_name: name.to_owned(),
        subject: parsed.subject,
        issuer: parsed.issuer,
        not_after: parsed.not_after,
        fingerprint: parsed.fingerprint,
    })
}

fn dir(data_dir: &Path, project: Uuid) -> PathBuf {
    crate::local::project_dir(data_dir, project).join(DIR)
}

fn read_stored(
    secrets: &dyn SecretStore,
    project: Uuid,
    environment: &str,
) -> Result<Option<Stored>, CommandError> {
    let text = secrets.get(&secrets::key(project, environment, SECRET))?;
    Ok(text.and_then(|t| serde_json::from_str(&t).ok()))
}

/// Mot de passe tiré au hasard pour le fichier réécrit.
fn random_password() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

/// Importe le PFX `bytes` (nom `name`) pour `environment` : ouvert avec `passphrase`, réécrit
/// sous un mot de passe tiré au hasard, gardé sur le poste ; le mot de passe va au coffre (R9).
/// Remplace le certificat déjà importé.
pub fn import(
    data_dir: &Path,
    secrets: &dyn SecretStore,
    project: Uuid,
    environment: &str,
    name: &str,
    bytes: &[u8],
    passphrase: &str,
) -> Result<ClientCertInfo, CommandError> {
    if bytes.len() > MAX_BYTES {
        return Err(invalid(
            "Ce fichier est trop gros pour un certificat (1 Mo au plus).",
        ));
    }
    let store = open(bytes, passphrase)?;
    let (chain, _) = material(&store)?;
    let shown = info(name, &chain)?;
    let (alias, entry) = store
        .private_key_chain()
        .ok_or_else(|| invalid("Ce fichier ne contient pas de clé privée avec son certificat."))?;
    let mut kept = KeyStore::new();
    kept.add_entry(alias, KeyStoreEntry::PrivateKeyChain(entry.clone()));
    let password = random_password();
    let written = kept
        .writer(&password)
        .write()
        .map_err(|e| invalid(format!("Le certificat n'a pas pu être réécrit : {e}.")))?;
    let folder = dir(data_dir, project);
    fs::create_dir_all(&folder)
        .map_err(|e| CommandError::io("Création du dossier impossible", &folder, &e))?;
    let file = format!("{}.p12", Uuid::new_v4().simple());
    let path = folder.join(&file);
    fs::write(&path, &written)
        .map_err(|e| CommandError::io("Écriture du certificat impossible", &path, &e))?;
    let previous = read_stored(secrets, project, environment)?;
    let stored = Stored {
        password,
        file,
        name: name.to_owned(),
    };
    let text = serde_json::to_string(&stored)
        .map_err(|e| invalid(format!("Le certificat n'a pas pu être gardé : {e}.")))?;
    if let Err(error) = secrets.set(&secrets::key(project, environment, SECRET), &text) {
        let _ = fs::remove_file(&path);
        return Err(error);
    }
    if let Some(previous) = previous {
        let _ = fs::remove_file(folder.join(previous.file));
    }
    Ok(shown)
}

/// Certificat lu : informations, chaîne (DER), clé (PKCS#8).
pub type Loaded = (ClientCertInfo, Vec<Vec<u8>>, Vec<u8>);

/// Certificat importé pour `environment`, s'il y en a un lisible : informations, chaîne, clé.
pub fn load(
    data_dir: &Path,
    secrets: &dyn SecretStore,
    project: Uuid,
    environment: &str,
) -> Result<Option<Loaded>, CommandError> {
    let Some(stored) = read_stored(secrets, project, environment)? else {
        return Ok(None);
    };
    let Ok(bytes) = fs::read(dir(data_dir, project).join(&stored.file)) else {
        return Ok(None);
    };
    let store = open(&bytes, &stored.password)?;
    let (chain, key) = material(&store)?;
    Ok(Some((info(&stored.name, &chain)?, chain, key)))
}

/// Retire le certificat importé pour `environment` : coffre et fichier.
pub fn remove(
    data_dir: &Path,
    secrets: &dyn SecretStore,
    project: Uuid,
    environment: &str,
) -> Result<(), CommandError> {
    if let Some(stored) = read_stored(secrets, project, environment)? {
        let _ = fs::remove_file(dir(data_dir, project).join(stored.file));
    }
    secrets.delete(&secrets::key(project, environment, SECRET))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::network::testcert::{self, Key, Spec, certificate};
    use crate::secrets::MemorySecretStore;

    /// PFX de test : certificat client signé par lui-même, clé ECDSA P-256.
    fn pfx(subject: &str, passphrase: &str) -> (Vec<u8>, Vec<u8>, Vec<u8>) {
        let key = Key::generate();
        let mut spec = Spec::server(subject);
        spec.dns = Vec::new();
        let der = certificate(&spec, &key, None);
        (testcert::pfx(&der, &key, passphrase), der, key.pkcs8)
    }

    #[test]
    fn r10_serveurs_listes_seulement() {
        assert!(host_matches(
            "scoring.recette.partenaire.fr",
            "Scoring.Recette.Partenaire.fr"
        ));
        assert!(host_matches("https://scoring.fr:8443/api", "scoring.fr"));
        assert!(!host_matches("scoring.fr", "autre.fr"));
        assert!(host_matches("*.partenaire.fr", "scoring.partenaire.fr"));
        assert!(host_matches("*.partenaire.fr", "a.b.partenaire.fr"));
        assert!(!host_matches("*.partenaire.fr", "partenaire.fr"));
        assert!(!host_matches("*.partenaire.fr", "faux-partenaire.fr"));
        assert!(!host_matches("", "scoring.fr"));
    }

    #[test]
    fn r9_import_hors_du_projet_mot_de_passe_au_coffre() {
        let data = tempfile::tempdir().unwrap();
        let secrets = MemorySecretStore::default();
        let project = Uuid::new_v4();
        let (bytes, der, pkcs8) = pfx("Poste de Julien", "phrase");

        let error = import(
            data.path(),
            &secrets,
            project,
            "Recette",
            "a.pfx",
            &bytes,
            "faux",
        )
        .unwrap_err();
        assert!(error.message.contains("phrase de passe incorrecte"));

        let info = import(
            data.path(),
            &secrets,
            project,
            "Recette",
            "scoring-recette.pfx",
            &bytes,
            "phrase",
        )
        .unwrap();
        assert_eq!(info.file_name, "scoring-recette.pfx");
        assert_eq!(info.subject, "Poste de Julien");
        assert_eq!(info.not_after, "02/01/2046");
        let kept = secrets
            .get(&secrets::key(project, "Recette", SECRET))
            .unwrap()
            .unwrap();
        assert!(
            !kept.contains("phrase\""),
            "la phrase saisie n'est pas gardée"
        );
        assert!(kept.len() < 2_560, "tient dans le coffre de Windows");
        let files: Vec<_> = fs::read_dir(dir(data.path(), project)).unwrap().collect();
        assert_eq!(files.len(), 1);

        let (loaded, chain, key) = load(data.path(), &secrets, project, "Recette")
            .unwrap()
            .unwrap();
        assert_eq!(loaded, info);
        assert_eq!(chain, vec![der]);
        assert_eq!(key, pkcs8);

        // Remplacer : l'ancien fichier part.
        let (other, _, _) = pfx("Autre poste", "x");
        import(
            data.path(),
            &secrets,
            project,
            "Recette",
            "b.pfx",
            &other,
            "x",
        )
        .unwrap();
        let files: Vec<_> = fs::read_dir(dir(data.path(), project)).unwrap().collect();
        assert_eq!(files.len(), 1);

        remove(data.path(), &secrets, project, "Recette").unwrap();
        assert!(
            load(data.path(), &secrets, project, "Recette")
                .unwrap()
                .is_none()
        );
        assert_eq!(fs::read_dir(dir(data.path(), project)).unwrap().count(), 0);
    }

    #[test]
    fn la_cle_n_apparait_pas_dans_debug() {
        let identity = ClientIdentity {
            fingerprint: "AB".into(),
            chain: vec![vec![1]],
            key: vec![0x42; 4],
            domains: vec!["scoring.fr".into()],
        };
        let shown = format!("{identity:?}");
        assert!(shown.contains("scoring.fr"));
        assert!(!shown.contains("66"));
        assert!(identity.serves("scoring.fr"));
        assert!(!identity.serves("autre.fr"));
    }
}
