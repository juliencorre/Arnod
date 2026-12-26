//! Import SoapUI (V5 lot C, SU1, R9) sur le projet d'exemple `fixtures/`.

use std::path::{Path, PathBuf};

use super::*;
use crate::flow::HookPhase;
use crate::opencollection::request::from_value;

fn fixture() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("src/soapui/fixtures/paiements-soapui-project.xml")
}

fn converted() -> Converted {
    convert(&read(&fixture()).unwrap().unwrap())
}

fn file<'a>(c: &'a Converted, path: &str) -> &'a OutFile {
    c.files.iter().find(|f| f.path == path).unwrap_or_else(|| {
        panic!(
            "{path} absent : {:?}",
            c.files.iter().map(|f| &f.path).collect::<Vec<_>>()
        )
    })
}

#[test]
fn su1_projet_soapui_reconnu_sans_ecriture() {
    let text = std::fs::read_to_string(fixture()).unwrap();
    assert!(is_project(&text));
    assert!(!is_project("<a/>"));
    let project = read(&fixture()).unwrap().unwrap();
    assert_eq!(project.name, "Paiements partenaires");
    let dir = tempfile::tempdir().unwrap();
    let other = dir.path().join("autre.xml");
    std::fs::write(&other, "<racine/>").unwrap();
    assert!(read(&other).unwrap().is_none());
}

#[test]
fn les_schemas_laisses_de_cote_s_accordent_avec_leur_nombre() {
    let end = " : les opérations restent, leurs exemples peuvent être incomplets.";
    assert_eq!(
        schemas_left_text(1),
        format!("1 schéma importé par le WSDL n'est pas repris{end}")
    );
    assert_eq!(
        schemas_left_text(3),
        format!("3 schémas importés par le WSDL ne sont pas repris{end}")
    );
}

#[test]
fn su1_correspondances_du_rapport() {
    let c = converted();
    assert_eq!(
        c.counts.contracts, 1,
        "le service REST n'est pas un contrat"
    );
    assert_eq!(c.counts.folders, 3, "une TestSuite et deux TestCases");
    assert_eq!(c.counts.requests, 3, "étapes SOAP");
    assert_eq!(c.counts.extractions, 2, "transferts de propriétés");
    assert_eq!(c.counts.rewrites, 4, "scripts Groovy");
    assert_eq!(c.counts.proposals, 3, "réécritures proposées");
    // Not SOAP Fault ×2, XPath ×2, codes, SLA, Contains.
    assert_eq!(c.counts.assertions, 7);
    assert_eq!(c.extras.contracts.len(), 1);
    assert_eq!(c.extras.contracts[0].0, "contracts/paiementsoap.wsdl");
    assert!(crate::contract::wsdl::load(&c.extras.contracts[0].1).is_ok());
}

#[test]
fn su1_etape_soap_enveloppe_assertions_et_extractions() {
    let c = converted();
    let out = file(&c, "Cartes/Paiement en 3 fois/creer-le-panier.yml");
    let request = from_value(&out.value, "x").unwrap();
    assert_eq!(request.url, "{{baseUrl}}/paiement");
    let envelope = &request.body.variants[0].content;
    assert!(
        envelope.contains("<pai:client>{{client}}</pai:client>"),
        "{envelope}"
    );
    assert!(envelope.contains("{{montant}}"));
    let targets: Vec<(&str, Operator)> = request
        .assertions
        .iter()
        .map(|a| (a.target.as_str(), a.operator))
        .collect();
    assert!(targets.contains(&("//Fault", Operator::IsUndefined)));
    assert!(targets.contains(&("//pai:CreerPanierResponse/pai:panier", Operator::Exists)));
    assert!(targets.contains(&("status", Operator::Equals)));
    let sla = request
        .assertions
        .iter()
        .find(|a| a.target == "responseTime")
        .unwrap();
    assert_eq!(
        sla.value,
        Some(Scalar::Int(800)),
        "le SLA remplace la durée par défaut"
    );
    let names: Vec<(&str, &str)> = request
        .extractions
        .iter()
        .map(|e| (e.name.as_str(), e.source.as_str()))
        .collect();
    assert_eq!(names, [("panier", "//pai:panier"), ("total", "//total")]);
    let (path, spec) = &c.extras.soap[0];
    assert_eq!(path, "Cartes/Paiement en 3 fois/creer-le-panier.yml");
    assert_eq!(spec.service, "contracts/paiementsoap.wsdl");
    assert_eq!(spec.operation, "CreerPanier");
    assert_eq!(spec.action, "urn:exemple:paiement#CreerPanier");
    let env = &c.environments[0];
    assert_eq!(env["variables"][0]["value"], "http://localhost:8088");
    assert_eq!(c.defaults["variables"][0]["name"], "client");
}

#[test]
fn su1_groovy_en_etapes_a_reecrire_avec_proposition() {
    let c = converted();
    let (path, flow) = c
        .extras
        .flows
        .iter()
        .find(|(p, _)| p == "Cartes/Paiement en 3 fois")
        .unwrap();
    assert_eq!(path, "Cartes/Paiement en 3 fois");
    let ids: Vec<&str> = flow.steps.iter().map(|s| s.id.as_str()).collect();
    assert_eq!(ids, ["r:creer-le-panier.yml", "g1", "r:payer.yml"]);
    let groovy = &flow.steps[1];
    let rewrite = groovy.rewrite.as_ref().unwrap();
    assert_eq!(rewrite.language, "groovy");
    assert_eq!(
        rewrite.targets.get("Payer").map(String::as_str),
        Some("r:payer.yml")
    );
    let item = c
        .items
        .iter()
        .find(|i| i.name == "Contrôler le total")
        .unwrap();
    assert_eq!(item.status, ItemStatus::ToRewrite);
    assert!(item.proposal.as_ref().unwrap().complete());
    assert_eq!(item.step.as_ref().unwrap().id, "g1");
    let manual = c
        .items
        .iter()
        .find(|i| i.name == "Calculer l'échéancier")
        .unwrap();
    assert!(!manual.proposal.as_ref().unwrap().complete());
    // Setup et TearDown de la TestSuite : Avant et Après du dossier.
    let (dir, hooks) = &c.extras.hooks[0];
    assert_eq!(dir, "Cartes");
    assert_eq!(hooks.before_all[0].name, "Setup");
    assert_eq!(hooks.after_all[0].name, "TearDown");
    let setup = c.items.iter().find(|i| i.name == "Setup").unwrap();
    assert_eq!(
        setup.step.as_ref().unwrap().phase,
        Some(HookPhase::BeforeAll)
    );
    assert_eq!(setup.place, "Avant le dossier · Cartes");
}

#[test]
fn r9_rien_d_invente_ce_qui_manque_est_signale() {
    let c = converted();
    let skipped = |name: &str| {
        c.items
            .iter()
            .any(|i| i.name.contains(name) && i.status == ItemStatus::Skipped)
    };
    assert!(skipped("Partenaires REST"));
    assert!(skipped("Attendre"));
    assert!(skipped("Paiement simulé"));
    assert!(skipped("Payer · Script"), "assertion Groovy");
    // Chaque fichier produit est conforme au schéma.
    for f in &c.files {
        crate::opencollection::schema::check(f.part, &f.value).unwrap();
    }
}

#[test]
fn xpath_de_soapui_sans_declarations() {
    assert_eq!(
        xpath_of("declare namespace a='urn:a';\ndeclare namespace b='urn:b'; //a:x/b:y"),
        "//a:x/b:y"
    );
    assert_eq!(xpath_of("//*:statut"), "//statut");
}
