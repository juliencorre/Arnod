//! Ce qui est propre à une requête SOAP, dans `extensions.arnod` de la racine
//! (`docs/plan-v5.md`, Q1) : le fichier de la requête reste une requête HTTP (`POST`, corps
//! `xml`) lisible par tout outil.
//!
//! ```yaml
//! extensions:
//!   arnod:
//!     soap:
//!       scoring/verifier.yml:
//!         operation: CheckCredit
//!         version: "1.1"
//!         action: urn:scoring#CheckCredit
//!         addressing: true
//!         attachments: [fichiers/releve.pdf]
//! ```
//!
//! Renommages, déplacements, copies et suppressions faits dans Arnod suivent par
//! `flow::store` (même clé de chemin).

use std::path::Path;

use serde_json::Value;

use crate::error::CommandError;
use crate::flow::store::set_entry;
use crate::opencollection::collection;
use crate::request::model::{Method, Protocol, Request, SoapSpec};

/// Clé des requêtes SOAP dans `extensions.arnod`.
pub const SOAP: &str = "soap";

/// Une requête lue de `path` est SOAP si la racine en garde l'entrée : son protocole et sa
/// description SOAP sont remis.
pub fn merge(root: &Path, path: &str, request: &mut Request) {
    if request.protocol != Protocol::Http {
        return;
    }
    let stored = collection::read_arnod(root)
        .and_then(|arnod| arnod.get(SOAP)?.get(path).cloned())
        .and_then(|value| serde_json::from_value::<SoapSpec>(value).ok());
    if let Some(spec) = stored {
        request.protocol = Protocol::Soap;
        request.soap = spec;
    }
}

/// Écrit la description SOAP d'une requête ; une autre requête retire son entrée. Rien n'est
/// écrit sans changement.
pub fn save(root: &Path, path: &str, request: &Request) -> Result<(), CommandError> {
    let current = collection::read_arnod(root).and_then(|a| a.get(SOAP)?.get(path).cloned());
    let wanted: Option<Value> = (request.protocol == Protocol::Soap)
        .then(|| serde_json::to_value(&request.soap).ok())
        .flatten();
    if current == wanted || !collection::exists(root) {
        return Ok(());
    }
    collection::update_arnod(root, |arnod| set_entry(arnod, SOAP, path, wanted))
}

/// Une requête SOAP part toujours en `POST` (R3).
pub fn normalize(request: &mut Request) {
    if request.protocol == Protocol::Soap {
        request.method = Method::Post;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::request::model::SoapVersion;

    fn project() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(
            dir.path().join("opencollection.yml"),
            "opencollection: 1.0.0\ninfo:\n  name: Projet\nextensions:\n  arnod:\n    version: 1\n    id: 6c1f4e0a-2b3c-4d5e-8f90-0a1b2c3d4e5f\n",
        )
        .unwrap();
        dir
    }

    #[test]
    fn so3_description_soap_gardee_dans_la_racine() {
        let dir = project();
        let mut request = Request::soap("Vérifier la solvabilité");
        request.soap = SoapSpec {
            service: "contracts/scoring.wsdl".to_owned(),
            operation: "CheckCredit".to_owned(),
            version: SoapVersion::V12,
            action: "urn:scoring#CheckCredit".to_owned(),
            addressing: true,
            attachments: vec!["fichiers/releve.pdf".to_owned()],
            security: crate::request::model::WsSecurity {
                sign: true,
                ..Default::default()
            },
        };
        save(dir.path(), "verifier.yml", &request).unwrap();
        let mut back = Request::new("Vérifier la solvabilité");
        merge(dir.path(), "verifier.yml", &mut back);
        assert_eq!(back.protocol, Protocol::Soap);
        assert_eq!(back.soap, request.soap);
        let root = crate::opencollection::yaml::read(&dir.path().join("opencollection.yml"));
        crate::opencollection::schema::check(
            crate::opencollection::schema::Part::Root,
            &root.unwrap(),
        )
        .unwrap();
        // Une requête HTTP ordinaire n'est pas touchée.
        let mut other = Request::new("Autre");
        merge(dir.path(), "autre.yml", &mut other);
        assert_eq!(other.protocol, Protocol::Http);
        // Repassée en HTTP : l'entrée est retirée.
        back.protocol = Protocol::Http;
        save(dir.path(), "verifier.yml", &back).unwrap();
        assert!(
            collection::read_arnod(dir.path())
                .and_then(|a| a.get(SOAP)?.get("verifier.yml").cloned())
                .is_none()
        );
    }

    #[test]
    fn so3_un_renommage_fait_suivre() {
        let dir = project();
        save(dir.path(), "a.yml", &Request::soap("A")).unwrap();
        crate::flow::store::follow(dir.path(), "a.yml", "b.yml").unwrap();
        let mut back = Request::new("A");
        merge(dir.path(), "b.yml", &mut back);
        assert_eq!(back.protocol, Protocol::Soap);
    }
}
