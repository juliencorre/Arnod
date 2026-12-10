//! Tests de la conversion d'une collection Postman (docs/plan-v4-postman.md, PM1 à PM6).

use std::path::PathBuf;

use serde_json::{Value, json};

use super::{Collection, convert, is_collection, read};
use crate::bruno::convert::{Converted, OutFile};
use crate::bruno::{ItemKind, ItemStatus};
use crate::opencollection::schema::{self, Part};

pub(crate) fn fixture() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("src/postman/fixtures/boutique.postman_collection.json")
}

fn collection() -> Collection {
    read(&fixture()).expect("lecture").expect("collection")
}

fn converted() -> Converted {
    convert(&collection())
}

fn file<'a>(converted: &'a Converted, path: &str) -> &'a OutFile {
    converted
        .files
        .iter()
        .find(|f| f.path == path)
        .unwrap_or_else(|| {
            let paths: Vec<_> = converted.files.iter().map(|f| f.path.as_str()).collect();
            panic!("{path} absent : {paths:?}")
        })
}

#[test]
fn pm1_lecture_de_la_collection_et_de_ses_environnements() {
    let collection = collection();
    assert_eq!(collection.name, "Boutique");
    assert_eq!(collection.file, "boutique.postman_collection.json");
    assert_eq!(collection.environments.len(), 1);
    assert_eq!(
        collection.environments[0].0,
        "recette.postman_environment.json"
    );
    assert!(!is_collection(
        &json!({ "info": { "name": "x" }, "item": [] })
    ));
    assert!(!is_collection(&collection.environments[0].1));
}

#[test]
fn pm1_un_json_quelconque_n_est_pas_une_collection() {
    let dir = tempfile::tempdir().expect("dossier");
    let path = dir.path().join("autre.json");
    std::fs::write(&path, r#"{"openapi": "3.1.0"}"#).expect("écriture");
    assert!(read(&path).expect("lecture").is_none());
    std::fs::write(&path, "pas du json").expect("écriture");
    assert!(read(&path).expect("lecture").is_none());
}

#[test]
fn pm2_tout_fichier_produit_est_valide_pour_le_schema() {
    let converted = converted();
    for file in &converted.files {
        assert!(
            schema::check(file.part, &file.value).is_ok(),
            "{} : {:?}",
            file.path,
            schema::check(file.part, &file.value)
        );
    }
    for env in &converted.environments {
        assert!(schema::check(Part::Environment, env).is_ok(), "{env}");
    }
    let root = json!({ "opencollection": "1.0.0", "info": { "name": "x" }, "request": converted.defaults });
    assert!(schema::check(Part::Root, &root).is_ok(), "{root}");
}

#[test]
fn pm2_dossiers_requetes_ordre_et_noms_reserves() {
    let converted = converted();
    assert_eq!(converted.folders[0], "Authentification");
    assert_eq!(converted.folders[1], "Commandes");
    // « contracts » est réservé à la racine du projet : le dossier est renommé.
    assert_eq!(converted.folders[2], "contracts-2");
    assert_eq!(converted.counts.folders, 3);
    let commandes = file(&converted, "Commandes/folder.yml");
    assert_eq!(commandes.value["info"]["seq"], json!(2));
    assert_eq!(commandes.value["docs"], json!("Gestion des commandes."));
    let lister = file(&converted, "Commandes/lister-les-commandes.yml");
    assert_eq!(lister.value["info"]["seq"], json!(1));
    assert_eq!(lister.value["http"]["method"], json!("GET"));
    assert_eq!(
        lister.value["http"]["url"],
        json!("{{baseUrl}}/orders?page=1&limit=20")
    );
    let params = lister.value["http"]["params"].as_array().expect("params");
    assert_eq!(params.len(), 2);
    assert_eq!(params[1]["disabled"], json!(true));
    assert_eq!(
        converted.docs.as_deref(),
        Some("API de la boutique de démonstration.")
    );
}

#[test]
fn pm2_corps_urlencoded_et_graphql() {
    let converted = converted();
    let creer = file(&converted, "Commandes/creer-une-commande.yml");
    assert_eq!(
        creer.value["http"]["body"]["type"],
        json!("form-urlencoded")
    );
    let gql = file(&converted, "Commandes/commande-par-graphql.yml");
    assert_eq!(gql.value["info"]["type"], json!("graphql"));
    assert_eq!(
        gql.value["graphql"]["body"]["query"],
        json!("query { order(id: 1) { id } }")
    );
    let jeton = file(&converted, "Authentification/obtenir-un-jeton.yml");
    assert_eq!(jeton.value["http"]["body"]["type"], json!("json"));
}

#[test]
fn pm3_authentification_et_heritage() {
    let converted = converted();
    assert_eq!(converted.defaults["auth"]["type"], json!("bearer"));
    assert_eq!(converted.defaults["auth"]["token"], json!("{{token}}"));
    // Sans authentification propre, la requête hérite de la collection.
    let lister = file(&converted, "Commandes/lister-les-commandes.yml");
    assert_eq!(lister.value["http"]["auth"], json!("inherit"));
    // « noauth » explicite : aucune authentification, pas d'héritage.
    let jeton = file(&converted, "Authentification/obtenir-un-jeton.yml");
    assert_ne!(jeton.value["http"].get("auth"), Some(&json!("inherit")));
    // Une authentification sans équivalent est signalée, jamais inventée.
    let aws = converted
        .items
        .iter()
        .find(|i| i.kind == ItemKind::Auth)
        .expect("awsv4 signalée");
    assert_eq!(aws.status, ItemStatus::Skipped);
    assert_eq!(aws.name, "Signature AWS");
}

#[test]
fn pm4_tests_reconnus_en_assertions_et_extractions() {
    let converted = converted();
    let jeton = file(&converted, "Authentification/obtenir-un-jeton.yml");
    let runtime = &jeton.value["runtime"];
    assert_eq!(
        runtime["assertions"],
        json!([{ "expression": "res.status", "operator": "eq", "value": "200" }])
    );
    let actions = runtime["actions"].as_array().expect("extractions");
    assert_eq!(actions[0]["variable"]["name"], json!("token"));
    assert_eq!(
        actions[0]["selector"]["expression"],
        json!("res.body.access_token")
    );
    // Tout a été reconnu : aucun script gardé.
    assert!(runtime.get("scripts").is_none(), "{runtime}");
    assert!(converted.counts.assertions >= 3);
    assert_eq!(converted.counts.extractions, 1);
}

#[test]
fn pm5_le_reste_des_scripts_est_garde_et_signale() {
    let converted = converted();
    let lister = file(&converted, "Commandes/lister-les-commandes.yml");
    let scripts = lister.value["runtime"]["scripts"]
        .as_array()
        .expect("scripts");
    assert_eq!(scripts.len(), 1);
    assert_eq!(scripts[0]["type"], json!("tests"));
    let code = scripts[0]["code"].as_str().expect("code");
    assert!(code.contains("console.log"), "{code}");
    assert!(!code.contains("to.be.above"), "{code}");
    // Le script avant la requête de la collection est gardé dans ses réglages.
    let root_scripts = converted.defaults["scripts"].as_array().expect("scripts");
    assert_eq!(root_scripts[0]["type"], json!("before-request"));
    let to_check: Vec<_> = converted
        .items
        .iter()
        .filter(|i| i.status == ItemStatus::ToCheck)
        .collect();
    assert_eq!(to_check.len(), 2, "{to_check:?}");
    assert!(to_check.iter().all(|i| i.code.is_some()));
    // Les exemples de réponse de Postman sont signalés.
    assert!(
        converted
            .items
            .iter()
            .any(|i| i.block.as_deref() == Some("response") && i.status == ItemStatus::Skipped)
    );
}

#[test]
fn pm6_environnements_et_secrets() {
    let converted = converted();
    assert_eq!(converted.environments.len(), 1);
    let recette = &converted.environments[0];
    assert_eq!(recette["name"], json!("Recette"));
    let vars = recette["variables"].as_array().expect("variables");
    let secret = vars
        .iter()
        .find(|v| v["name"] == json!("clientSecret"))
        .expect("clientSecret");
    assert_eq!(secret["secret"], json!(true));
    assert!(
        secret.get("value").is_none(),
        "jamais de valeur secrète dans le projet"
    );
    assert_eq!(converted.secrets.len(), 1);
    assert_eq!(converted.secrets[0].name, "clientSecret");
    assert_eq!(converted.secrets[0].environment, "Recette");
    let statuses: Vec<_> = converted
        .items
        .iter()
        .filter(|i| i.kind == ItemKind::Env)
        .map(|i| (i.name.as_str(), i.status))
        .collect();
    assert_eq!(
        statuses,
        [
            ("clientSecret", ItemStatus::Stored),
            ("token", ItemStatus::ToFill)
        ]
    );
    assert_eq!(converted.bru_files, 2);
}

#[test]
fn pm7_valeurs_dynamiques_gardees() {
    let converted = converted();
    let creer = file(&converted, "Commandes/creer-une-commande.yml");
    assert_eq!(
        creer.value["http"]["headers"][0]["value"],
        json!("{{$guid}}")
    );
    assert_eq!(converted.counts.dynamic_values, 1);
    let _: &Value = &creer.value;
}
