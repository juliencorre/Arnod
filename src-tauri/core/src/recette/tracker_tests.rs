//! Outil de suivi du fabricant (`docs/plan-v7.md`, lot E2 : AN3 ; R6, R7, R8).

use std::sync::Arc;

use serde_json::json;
use tempfile::TempDir;
use wiremock::matchers::{body_partial_json, body_string_contains, header, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::anomalies::{self, Anomaly, AnomalyDraft, AnomalyStatus, EventKind, Origin, Ticket};
use super::tracker::{
    self, Remote, RemoteComment, StatusMapping, TrackerConfig, TrackerKind, default_mapping,
};
use crate::error::CommandErrorKind;
use crate::network::Network;
use crate::network::proxy::{FixedProxySource, SystemProxy};
use crate::secrets::MemorySecretStore;

fn network() -> Network {
    Network::new(
        Arc::new(MemorySecretStore::default()),
        Box::new(FixedProxySource(SystemProxy::default())),
    )
}

fn config(kind: TrackerKind, host: &str, project: &str) -> TrackerConfig {
    TrackerConfig {
        format: 1,
        kind,
        host: host.to_owned(),
        project: project.to_owned(),
        user: if kind == TrackerKind::Jira {
            "recette@acme.fr".to_owned()
        } else {
            String::new()
        },
        mapping: Vec::new(),
    }
    .normalized()
    .unwrap()
}

fn anomaly() -> Anomaly {
    anomalies::create(
        AnomalyDraft {
            title: "Location absente après création".to_owned(),
            product: "boutique".to_owned(),
            version: "boutique-3-0".to_owned(),
            environment: "Recette".to_owned(),
            origin: Origin {
                request: "commandes/Créer/creer.yml".to_owned(),
                name: "Créer une commande".to_owned(),
                executed_at: "2026-12-09T10:00:00".to_owned(),
                endpoint: Some("POST /orders".to_owned()),
                ..Origin::default()
            },
            expected: vec!["headers.Location existe".to_owned()],
            obtained: vec!["absent".to_owned()],
            ..AnomalyDraft::default()
        },
        "ANO-0001".to_owned(),
        "Testeur",
        "2026-12-09T10:05",
    )
    .unwrap()
}

#[test]
fn an3_configuration_verifiee_et_correspondance_completee() {
    let refused = TrackerConfig {
        format: 0,
        kind: TrackerKind::Github,
        host: "github.com".into(),
        project: "boutique".into(),
        user: String::new(),
        mapping: Vec::new(),
    }
    .normalized()
    .unwrap_err();
    assert_eq!(refused.kind, CommandErrorKind::InvalidRequest);
    assert!(refused.message.contains("équipe/projet"));

    let jira = TrackerConfig {
        format: 0,
        kind: TrackerKind::Jira,
        host: " https://acme.atlassian.net/ ".into(),
        project: "bout".into(),
        user: "recette@acme.fr".into(),
        mapping: vec![StatusMapping {
            arnod: AnomalyStatus::InProgress,
            tracker: "In Progress".into(),
        }],
    }
    .normalized()
    .unwrap();
    assert_eq!(jira.host, "acme.atlassian.net");
    assert_eq!(jira.project, "BOUT");
    assert_eq!(jira.mapping.len(), 6);
    assert_eq!(
        jira.tracker_status(AnomalyStatus::InProgress),
        "In Progress"
    );
    assert_eq!(jira.tracker_status(AnomalyStatus::ToVerify), "Résolu");
    assert_eq!(jira.label(), "acme.atlassian.net · projet BOUT");
    assert_eq!(
        tracker::token_key(&jira),
        "arnod-outil:jira:acme.atlassian.net"
    );

    let no_user = TrackerConfig {
        user: String::new(),
        ..jira
    }
    .normalized()
    .unwrap_err();
    assert!(no_user.message.contains("compte"));
}

#[test]
fn r7_ferme_chez_le_fabricant_revient_a_verifier() {
    let c = config(TrackerKind::Jira, "acme.atlassian.net", "BOUT");
    assert_eq!(
        c.arnod_status("Fermé", AnomalyStatus::InProgress),
        Some(AnomalyStatus::ToVerify)
    );
    // « À faire » vaut pour Créée et Prise en compte : le statut en cours est gardé.
    assert_eq!(
        c.arnod_status("à faire", AnomalyStatus::Acknowledged),
        Some(AnomalyStatus::Acknowledged)
    );
    assert_eq!(c.arnod_status("Inconnu", AnomalyStatus::Created), None);
    assert_eq!(
        default_mapping(TrackerKind::Github)[3].tracker,
        "à vérifier"
    );
}

#[test]
fn an3_commentaires_envoyes_sauf_ceux_du_fabricant() {
    let mut a = anomaly();
    anomalies::comment(&mut a, "Vu en recette", "Testeur", "2026-12-09T10:10").unwrap();
    anomalies::set_status(
        &mut a,
        AnomalyStatus::Acknowledged,
        "",
        "Testeur",
        "2026-12-09T10:11",
    )
    .unwrap();
    a.ticket = Some(Ticket {
        key: "BOUT-12".into(),
        status: "À faire".into(),
        ..Ticket::default()
    });
    let c = config(TrackerKind::Jira, "acme.atlassian.net", "BOUT");
    let remote = Remote {
        status: "En cours".into(),
        comments: vec![RemoteComment {
            id: "c1".into(),
            author: "Léa".into(),
            at: "2026-12-09T11:00".into(),
            body: "Corrigé dans la branche".into(),
        }],
    };
    assert!(tracker::apply_remote(
        &mut a,
        &c,
        &remote,
        "2026-12-09T11:05"
    ));
    assert_eq!(a.status, AnomalyStatus::InProgress);
    let last = a.history.last().unwrap();
    assert_eq!(last.kind, EventKind::Status);
    assert_eq!(last.by, "(fabricant)");
    let vendor = &a.history[a.history.len() - 2];
    assert_eq!(vendor.by, "Léa (fabricant)");
    assert_eq!(vendor.text, "Corrigé dans la branche");

    let out = tracker::outgoing(&a.history);
    assert_eq!(
        out.len(),
        2,
        "création et événements du fabricant exclus : {out:?}"
    );
    assert!(out[0].1.starts_with("Vu en recette"));
    assert!(out[1].1.contains("Prise en compte"));

    // Relu une seconde fois : rien de nouveau.
    assert!(!tracker::apply_remote(
        &mut a,
        &c,
        &remote,
        "2026-12-09T11:06"
    ));
    // Une anomalie clôturée ne rouvre pas.
    a.status = AnomalyStatus::Closed;
    let reopened = Remote {
        status: "À faire".into(),
        comments: Vec::new(),
    };
    tracker::apply_remote(&mut a, &c, &reopened, "2026-12-09T12:00");
    assert_eq!(a.status, AnomalyStatus::Closed);
}

#[test]
fn r8_le_fichier_ne_garde_pas_le_jeton() {
    let dir = TempDir::new().unwrap();
    assert!(tracker::read(dir.path()).unwrap().is_none());
    let c = config(TrackerKind::Gitlab, "gitlab.acme.fr", "acme/boutique");
    tracker::write(dir.path(), &c).unwrap();
    let text = std::fs::read_to_string(tracker::path(dir.path())).unwrap();
    assert!(text.contains("gitlab.acme.fr"));
    assert!(!text.to_lowercase().contains("token") && !text.contains("jeton"));
    assert_eq!(tracker::read(dir.path()).unwrap(), Some(c));
    tracker::remove(dir.path()).unwrap();
    assert!(tracker::read(dir.path()).unwrap().is_none());
}

#[tokio::test]
async fn an3_github_ticket_cree_puis_synchronise() {
    let server = MockServer::start().await;
    let c = config(TrackerKind::Github, &server.uri(), "acme/boutique");
    Mock::given(method("GET"))
        .and(path("/api/v3/repos/acme/boutique"))
        .and(header("authorization", "Bearer jeton"))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(json!({ "full_name": "acme/boutique" })),
        )
        .mount(&server)
        .await;
    assert_eq!(
        tracker::check(&network(), &c, "jeton").await.unwrap(),
        "acme/boutique"
    );
    let refused = tracker::check(&network(), &c, "autre").await.unwrap_err();
    assert_eq!(refused.kind, CommandErrorKind::Network);

    Mock::given(method("POST"))
        .and(path("/api/v3/repos/acme/boutique/issues"))
        .and(body_partial_json(json!({ "labels": ["à faire"] })))
        .and(body_string_contains("ANO-0001 Location absente"))
        .respond_with(ResponseTemplate::new(201).set_body_json(json!({
            "number": 7,
            "html_url": "https://github.com/acme/boutique/issues/7",
        })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/api/v3/repos/acme/boutique/issues/7"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "state": "closed",
            "labels": [{ "name": "bug" }, { "name": "à faire" }],
        })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/api/v3/repos/acme/boutique/issues/7/comments"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!([
            { "id": 501, "user": { "login": "lea" }, "created_at": "2026-12-09T11:00:00Z",
              "body": "Corrigé en 3.0.4" },
        ])))
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/api/v3/repos/acme/boutique/issues/7/comments"))
        .respond_with(ResponseTemplate::new(201).set_body_json(json!({ "id": 502 })))
        .expect(1)
        .mount(&server)
        .await;
    // Le ticket fermé reste fermé : aucun changement de statut envoyé (R7).
    Mock::given(method("PATCH"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({})))
        .expect(0)
        .mount(&server)
        .await;

    let mut a = anomaly();
    let ticket = tracker::create_issue(&network(), &c, "jeton", &a, "Boutique")
        .await
        .unwrap();
    assert_eq!(ticket.key, "#7");
    assert_eq!(ticket.status, "fermé");
    a.ticket = Some(Ticket {
        status: "à faire".into(),
        seen: a.history.len(),
        ..ticket
    });
    anomalies::comment(&mut a, "Toujours présent", "Testeur", "2026-12-09T10:30").unwrap();
    let changed = tracker::sync(&network(), &c, "jeton", &mut a, "2026-12-09T11:10")
        .await
        .unwrap();
    assert!(changed);
    assert_eq!(a.status, AnomalyStatus::ToVerify);
    assert!(a.history.iter().any(|e| e.by == "lea (fabricant)"));
    let t = a.ticket.as_ref().unwrap();
    assert_eq!(t.status, "fermé");
    assert_eq!(t.seen, a.history.len());
    assert_eq!(t.synced_at, "2026-12-09T11:10");
    assert!(t.comments.contains(&"501".to_owned()) && t.comments.contains(&"502".to_owned()));
}

#[tokio::test]
async fn an3_jira_statut_par_transition() {
    let server = MockServer::start().await;
    let c = config(TrackerKind::Jira, &server.uri(), "BOUT");
    Mock::given(method("GET"))
        .and(path("/rest/api/2/issue/BOUT-12"))
        .and(header(
            "authorization",
            "Basic cmVjZXR0ZUBhY21lLmZyOmpldG9u",
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "fields": { "status": { "name": "À faire" }, "comment": { "comments": [] } },
        })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/rest/api/2/issue/BOUT-12/transitions"))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(json!({ "transitions": [
            { "id": "11", "name": "Démarrer", "to": { "name": "En cours" } },
            { "id": "31", "name": "Résoudre", "to": { "name": "Résolu" } },
        ] })),
        )
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/rest/api/2/issue/BOUT-12/transitions"))
        .and(body_partial_json(json!({ "transition": { "id": "11" } })))
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/rest/api/2/issue/BOUT-12/comment"))
        .respond_with(ResponseTemplate::new(201).set_body_json(json!({ "id": "10001" })))
        .expect(1)
        .mount(&server)
        .await;

    let mut a = anomaly();
    a.ticket = Some(Ticket {
        key: "BOUT-12".into(),
        url: format!("{}/browse/BOUT-12", server.uri()),
        status: "À faire".into(),
        seen: a.history.len(),
        ..Ticket::default()
    });
    anomalies::set_status(
        &mut a,
        AnomalyStatus::InProgress,
        "",
        "Testeur",
        "2026-12-09T10:40",
    )
    .unwrap();
    tracker::sync(&network(), &c, "jeton", &mut a, "2026-12-09T10:41")
        .await
        .unwrap();
    assert_eq!(a.ticket.as_ref().unwrap().status, "En cours");
    assert_eq!(a.status, AnomalyStatus::InProgress);
}

#[tokio::test]
async fn an3_gitlab_ticket_et_echec_garde_le_reste_a_envoyer() {
    let server = MockServer::start().await;
    let c = config(TrackerKind::Gitlab, &server.uri(), "acme/boutique");
    Mock::given(method("POST"))
        .and(path("/api/v4/projects/acme%2Fboutique/issues"))
        .respond_with(ResponseTemplate::new(201).set_body_json(json!({
            "iid": 3, "web_url": "https://gitlab.acme.fr/acme/boutique/-/issues/3",
        })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/api/v4/projects/acme%2Fboutique/issues/3"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "state": "opened", "labels": ["à faire"],
        })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/api/v4/projects/acme%2Fboutique/issues/3/notes"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!([
            { "id": 9, "system": true, "author": { "username": "bot" }, "body": "added label" },
        ])))
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/api/v4/projects/acme%2Fboutique/issues/3/notes"))
        .respond_with(ResponseTemplate::new(500))
        .mount(&server)
        .await;

    let mut a = anomaly();
    let ticket = tracker::create_issue(&network(), &c, "jeton", &a, "Boutique")
        .await
        .unwrap();
    assert_eq!(ticket.key, "#3");
    assert_eq!(ticket.status, "à faire");
    let seen = a.history.len();
    a.ticket = Some(Ticket { seen, ..ticket });
    anomalies::comment(&mut a, "Bloquant en recette", "Testeur", "2026-12-09T10:50").unwrap();
    let err = tracker::sync(&network(), &c, "jeton", &mut a, "2026-12-09T10:51")
        .await
        .unwrap_err();
    assert!(err.message.contains("500"));
    let t = a.ticket.as_ref().unwrap();
    assert_eq!(t.seen, seen, "le commentaire non envoyé reste à envoyer");
    assert!(t.synced_at.is_empty());
    assert!(
        !a.history.iter().any(|e| e.by.contains("bot")),
        "note système ignorée"
    );
}
