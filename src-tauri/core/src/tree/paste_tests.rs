//! PA3 (`docs/plan-accueil-du-projet.md`, R2, R3) : ce qu'Arnod comprend d'une saisie collée.

use super::*;
use crate::request::model::BodyKind;

/// Lecture dans un projet sans aucune variable.
fn read_alone(text: &str) -> Result<Pasted, CommandError> {
    read(text, || Ok(BTreeMap::new()))
}

/// Méthode, adresse et nom du test lus de `text`.
fn summary(text: &str) -> (Method, String, String) {
    let read = read_alone(text).unwrap_or_else(|e| panic!("{text} : {}", e.message));
    assert_eq!(read.name, read.request.name);
    (read.request.method, read.request.url, read.name)
}

#[test]
fn pa3_une_adresse_donne_un_test_nomme_d_apres_son_chemin() {
    for (text, method, url, name) in [
        (
            "https://api.boutique.test/orders/42?detail=1",
            Method::Get,
            "https://api.boutique.test/orders/42?detail=1",
            "GET orders 42",
        ),
        (
            "  POST   http://localhost:3000/orders ",
            Method::Post,
            "http://localhost:3000/orders",
            "POST orders",
        ),
        (
            "delete https://api.boutique.test/orders/42",
            Method::Delete,
            "https://api.boutique.test/orders/42",
            "DELETE orders 42",
        ),
        (
            "{{baseUrl}}/orders/{{id}}",
            Method::Get,
            "{{baseUrl}}/orders/{{id}}",
            "GET orders {id}",
        ),
        (
            "PATCH {{ baseUrl }}/orders",
            Method::Patch,
            "{{ baseUrl }}/orders",
            "PATCH orders",
        ),
        (
            "https://{{hote}}:{{port}}/health",
            Method::Get,
            "https://{{hote}}:{{port}}/health",
            "GET health",
        ),
        (
            "http://boutique.{{domaine}}:80{{n}}/health",
            Method::Get,
            "http://boutique.{{domaine}}:80{{n}}/health",
            "GET health",
        ),
        (
            "https://api.boutique.test/",
            Method::Get,
            "https://api.boutique.test/",
            "GET api.boutique.test",
        ),
        (
            "https://api.boutique.test/retour?vers=https://boutique.test/fin",
            Method::Get,
            "https://api.boutique.test/retour?vers=https://boutique.test/fin",
            "GET retour",
        ),
    ] {
        assert_eq!(
            summary(text),
            (method, url.to_owned(), name.to_owned()),
            "{text}"
        );
    }
}

/// Le nom sert de dossier : borné, sans caractère interdit, sans l'identifiant d'une adresse.
#[test]
fn pa3_le_nom_reste_celui_d_un_dossier() {
    let long = format!("https://api.boutique.test/{}", "segment/".repeat(20));
    let (_, _, name) = summary(&long);
    assert!(name.chars().count() <= NAME_CHARS && !name.ends_with(' '));
    assert!(
        crate::tree::item_name(&format!("{name} 999")).is_ok(),
        "{name}"
    );
    let (_, _, name) = summary("https://camille:s3cret@api.boutique.test");
    assert_eq!(name, "GET api.boutique.test");
    let (_, _, name) = summary("https://api.boutique.test/v1/fin...");
    assert_eq!(name, "GET v1 fin");
}

#[test]
fn pa3_une_commande_curl_donne_methode_en_tetes_et_corps() {
    let read = read_alone(
        "curl --compressed -X PUT 'https://api.boutique.test/orders/42' \\\n  \
         -H 'Content-Type: application/json' -H 'X-Canal: web' \\\n  \
         --data-raw '{\"statut\":\"payée\"}'",
    )
    .unwrap();
    assert_eq!(read.name, "PUT orders 42");
    assert_eq!(read.request.method, Method::Put);
    let headers: Vec<(&str, &str)> = read
        .request
        .headers
        .iter()
        .map(|h| (h.name.as_str(), h.value.as_str()))
        .collect();
    assert_eq!(
        headers,
        [("Content-Type", "application/json"), ("X-Canal", "web")]
    );
    assert_eq!(read.request.body.kind, BodyKind::Json);
    assert_eq!(read.request.body.content(), "{\"statut\":\"payée\"}");
    assert_eq!(read.ignored.len(), 1);
    assert_eq!(read.ignored[0].option, "--compressed");
    assert!(read.secrets.is_empty());
    // La variable d'une commande copiée d'Arnod ou d'une documentation est gardée.
    let read = read_alone("curl {{baseUrl}}/orders").unwrap();
    assert_eq!(read.request.url, "{{baseUrl}}/orders");
}

/// R3 : le secret sort de la requête ; un nom déjà pris n'est pas repris, sauf pour la même valeur.
#[test]
fn r3_le_secret_d_une_commande_sort_de_la_requete() {
    let curl = "curl https://api.boutique.test/orders -H 'Authorization: Bearer eyJ.abc'";
    let taken = |value: Option<&str>| {
        let known = BTreeMap::from([("token".to_owned(), value.map(str::to_owned))]);
        let read = read(curl, || Ok(known)).unwrap();
        let names: Vec<String> = read.secrets.iter().map(|s| s.name.clone()).collect();
        (read.request.headers[0].value.clone(), names)
    };
    let alone = read_alone(curl).unwrap();
    assert_eq!(alone.request.headers[0].value, "Bearer {{token}}");
    assert_eq!(alone.secrets[0].value, "eyJ.abc");
    assert!(!format!("{:?}", alone.request).contains("eyJ.abc"));
    assert_eq!(
        taken(Some("autre")),
        ("Bearer {{token2}}".to_owned(), vec!["token2".to_owned()])
    );
    // Déjà rangé sous ce nom : rien à ranger de plus.
    assert_eq!(
        taken(Some("eyJ.abc")),
        ("Bearer {{token}}".to_owned(), Vec::new())
    );
    // Valeur de la session, qui s'en ira avec elle : le nom est pris.
    assert_eq!(
        taken(None),
        ("Bearer {{token2}}".to_owned(), vec!["token2".to_owned()])
    );
}

/// Les variables du projet, et donc le coffre, ne se lisent que pour un secret.
#[test]
fn r3_sans_secret_les_variables_ne_sont_pas_lues() {
    for text in [
        "https://api.boutique.test/orders",
        "curl https://api.boutique.test/orders -H 'Accept: text/plain'",
        "curl https://api.boutique.test/orders -H 'Authorization: Bearer {{token}}'",
        "curl https://api.boutique.test/orders -H \"Authorization: Bearer $TOKEN\"",
    ] {
        read(text, || panic!("variables lues pour {text}")).unwrap();
    }
}

#[test]
fn r2_une_saisie_incomprise_est_refusee_et_citee() {
    let message = |text: &str| {
        let error = read_alone(text).unwrap_err();
        assert_eq!(error.kind, CommandErrorKind::InvalidRequest);
        error.message
    };
    assert_eq!(
        message("bonjour"),
        "« bonjour » n'est ni une adresse complète (https://…) ni une commande cURL."
    );
    for text in [
        "/orders/42",
        "api.boutique.test/orders",
        "https://",
        "https:///orders",
        "ftp://boutique.test/x",
        "voir {{baseUrl}}/orders",
        "{{baseUrl/orders",
        "https://a.test/1 https://a.test/2",
        "curl",
    ] {
        assert!(message(text).contains("ni une adresse"), "{text}");
    }
    assert_eq!(
        message("   "),
        "Collez d'abord une adresse ou une commande cURL."
    );
    assert_eq!(
        message("curl 'https://api.boutique.test/orders"),
        "Commande cURL illisible : guillemet simple non fermé."
    );
    assert_eq!(
        message("curl -H 'Accept: */*'"),
        "Commande cURL illisible : la commande ne donne aucune adresse."
    );
    assert_eq!(
        message("curl ^https://api.boutique.test/orders^"),
        "Commande cURL illisible : « ^https://api.boutique.test/orders^ » n'est pas une adresse \
         complète."
    );
    assert_eq!(
        message("curl -X PURGE https://api.boutique.test/cache"),
        "Arnod n'envoie pas la méthode « PURGE » de cette commande cURL."
    );
    // Une longue saisie est raccourcie dans le message.
    let long = message(&"mot ".repeat(40));
    assert!(long.contains('…') && long.chars().count() < 160, "{long}");
}
