//! Envois réels sur des serveurs locaux : chaque cause d'échec (R5 à R7), jetons OAuth 2 (R9),
//! cookies (R12) et préférences (R1).

use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::Arc;
use std::time::Duration;

use rustls::pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer};
use wiremock::matchers::{body_string_contains, header, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::failure::FailureCause;
use super::proxy::{FixedProxySource, ProxyMode, SystemProxy};
use super::testcert::{Key, Spec, certificate, mtls_server};
use super::tls::CertificateProblem;
use super::*;
use crate::request::model::{Method, TokenPlacement};
use crate::secrets::MemorySecretStore;

fn network() -> Network {
    Network::new(
        Arc::new(MemorySecretStore::default()),
        Box::new(FixedProxySource(SystemProxy::default())),
    )
}

fn prepared(url: impl Into<String>) -> Prepared {
    Prepared {
        method: Method::Get,
        url: url.into(),
        headers: Vec::new(),
        body: None,
        timeout_ms: Some(5_000),
        max_redirects: 0,
        drawn: Vec::new(),
        used: Vec::new(),
        oauth2: None,
        hidden: Vec::new(),
        upload: None,
        bytes: None,
        client_cert: None,
        ntlm: None,
        wsse: None,
    }
}

fn session() -> Session {
    Session {
        project: Uuid::nil(),
        environment: "Recette".into(),
    }
}

async fn fail(net: &Network, url: &str) -> CommandError {
    net.send(&mut prepared(url), None, &Cancel::new())
        .await
        .unwrap_err()
}

// ------------------------------------------------------------------ TLS

struct Ca {
    spec: Spec<'static>,
    key: Key,
    der: Vec<u8>,
}

fn ca(name: &'static str) -> Ca {
    let spec = Spec::authority(name);
    let key = Key::generate();
    let der = certificate(&spec, &key, None);
    Ca { spec, key, der }
}

fn leaf(ca: &Ca, name: &'static str, expired: bool) -> (CertificateDer<'static>, Key) {
    let mut spec = Spec::server(name);
    if expired {
        spec.not_before = "20200101";
        spec.not_after = "20210101";
    }
    let key = Key::generate();
    let der = certificate(&spec, &key, Some((&ca.spec, &ca.key)));
    (CertificateDer::from(der), key)
}

/// Serveur https minimal qui répond 200 « ok » avec la chaîne `chain`.
#[allow(deprecated)] // ring, comme `tls::provider`
fn tls_server(chain: Vec<CertificateDer<'static>>, key: &Key) -> u16 {
    let key = PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(key.pkcs8.clone()));
    let config = Arc::new(
        rustls::ServerConfig::builder_with_provider(Arc::new(
            rustls::crypto::ring::default_provider(),
        ))
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(chain, key)
        .unwrap(),
    );
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let config = config.clone();
            std::thread::spawn(move || {
                let Ok(conn) = rustls::ServerConnection::new(config) else {
                    return;
                };
                let mut tls = rustls::StreamOwned::new(conn, stream);
                let mut buf = [0u8; 4096];
                if matches!(tls.read(&mut buf), Ok(n) if n > 0) {
                    let _ = tls.write_all(
                        b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\nok",
                    );
                    let _ = tls.flush();
                }
            });
        }
    });
    port
}

#[tokio::test]
async fn r7_autorite_inconnue_puis_ajoutee() {
    let authority = ca("Boutique Interne CA");
    let (cert, key) = leaf(&authority, "localhost", false);
    let port = tls_server(
        vec![cert, CertificateDer::from(authority.der.clone())],
        &key,
    );
    let url = format!("https://localhost:{port}/orders");
    let net = network();

    let error = fail(&net, &url).await;
    assert_eq!(error.kind, CommandErrorKind::Network);
    let failure = error.failure.clone().expect("échec classé");
    assert_eq!(failure.cause, FailureCause::Certificate);
    assert!(failure.not_sent);
    assert_eq!(failure.host, "localhost");
    let certificate = failure.certificate.clone().unwrap();
    assert_eq!(certificate.problem, CertificateProblem::UnknownIssuer);
    assert_eq!(certificate.server.issuer, "Boutique Interne CA");
    let candidate = certificate.authority.expect("autorité présentée");
    assert_eq!(candidate.subject, "Boutique Interne CA");
    assert!(
        error.message.contains("n'est pas reconnu"),
        "{}",
        error.message
    );
    // Forme JSON de l'erreur : `failure` en camelCase.
    let json = serde_json::to_value(&error).unwrap();
    assert_eq!(json["failure"]["cause"], "certificate");
    assert_eq!(json["failure"]["certificate"]["problem"], "unknownIssuer");
    assert_eq!(json["failure"]["notSent"], true);

    // Faire confiance : le client est reconstruit et l'envoi aboutit (R1, R4).
    let view = net.add_authority(&candidate.pem).unwrap();
    assert_eq!(view.authorities.len(), 1);
    // Une deuxième fois : pas de doublon.
    assert_eq!(
        net.add_authority(&candidate.pem).unwrap().authorities.len(),
        1
    );
    let response = net
        .send(&mut prepared(&url), None, &Cancel::new())
        .await
        .unwrap();
    assert_eq!(response.status, 200);

    // Retirée : refusée de nouveau.
    net.remove_authority(&candidate.fingerprint).unwrap();
    assert_eq!(
        fail(&net, &url).await.failure.unwrap().cause,
        FailureCause::Certificate
    );
    assert_eq!(
        net.remove_authority(&candidate.fingerprint)
            .unwrap_err()
            .kind,
        CommandErrorKind::NotFound
    );
}

#[tokio::test]
async fn r7_certificat_expire_ou_pour_un_autre_nom_sans_confiance_proposee() {
    let authority = ca("Interne");
    let net = network();
    net.add_authority(&cert::to_pem(&authority.der)).unwrap();

    let (expired, key) = leaf(&authority, "localhost", true);
    let port = tls_server(vec![expired], &key);
    let failure = fail(&net, &format!("https://localhost:{port}/"))
        .await
        .failure
        .unwrap();
    let certificate = failure.certificate.unwrap();
    assert_eq!(certificate.problem, CertificateProblem::Expired);
    assert!(certificate.authority.is_none());
    assert!(
        failure.explanation.contains("01/01/2021"),
        "{}",
        failure.explanation
    );

    let (other, key) = leaf(&authority, "autre.boutique.local", false);
    let port = tls_server(vec![other], &key);
    let failure = fail(&net, &format!("https://localhost:{port}/"))
        .await
        .failure
        .unwrap();
    assert_eq!(
        failure.certificate.unwrap().problem,
        CertificateProblem::WrongName
    );
    assert!(failure.explanation.contains("autre.boutique.local"));
}

#[tokio::test]
async fn r7_certificat_auto_signe_est_sa_propre_autorite() {
    let key = Key::generate();
    let der = certificate(&Spec::server("localhost"), &key, None);
    let port = tls_server(vec![CertificateDer::from(der)], &key);
    let failure = fail(&network(), &format!("https://localhost:{port}/"))
        .await
        .failure
        .unwrap();
    let certificate = failure.certificate.unwrap();
    assert_eq!(
        certificate.authority.map(|a| a.fingerprint),
        Some(certificate.server.fingerprint)
    );
}

// ------------------------------------------------------------------ proxy, nom, serveur

/// Faux proxy qui répond 407 à tout.
fn proxy_407() -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for mut socket in listener.incoming().flatten() {
            let mut buf = [0u8; 2048];
            let _ = socket.read(&mut buf);
            let _ = socket.write_all(
                b"HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm=\"corp\"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            );
        }
    });
    port
}

fn with_manual_proxy(net: &Network, url: &str) {
    let mut proxy = net.prefs().proxy;
    proxy.mode = ProxyMode::Manual;
    proxy.manual.url = url.to_owned();
    net.save(NetworkPrefsInput {
        proxy,
        proxy_password: None,
        connect_timeout_ms: 2_000,
    })
    .unwrap();
}

#[tokio::test]
async fn r5_proxy_qui_demande_une_identification() {
    let net = network();
    with_manual_proxy(&net, &format!("127.0.0.1:{}", proxy_407()));
    for url in ["https://api.boutique.test/", "http://api.boutique.test/"] {
        let failure = fail(&net, url).await.failure.unwrap();
        assert_eq!(failure.cause, FailureCause::ProxyAuth, "{url}");
        assert!(failure.proxy.is_some());
        assert!(failure.not_sent);
    }
}

#[tokio::test]
async fn r5_proxy_injoignable_et_exception() {
    let net = network();
    with_manual_proxy(&net, "127.0.0.1:1");
    let failure = fail(&net, "http://api.boutique.test/")
        .await
        .failure
        .unwrap();
    assert_eq!(failure.cause, FailureCause::Proxy);
    assert_eq!(failure.proxy.as_deref(), Some("http://127.0.0.1:1"));
    assert!(failure.title.contains("127.0.0.1:1"));
}

#[tokio::test]
async fn r5_nom_introuvable() {
    let failure = fail(&network(), "http://nexiste-pas.invalid/")
        .await
        .failure
        .unwrap();
    assert_eq!(failure.cause, FailureCause::Dns);
    assert!(failure.title.contains("nexiste-pas.invalid"));
}

#[tokio::test]
async fn r5_serveur_injoignable() {
    let error = fail(&network(), "http://127.0.0.1:1/").await;
    let failure = error.failure.unwrap();
    assert_eq!(failure.cause, FailureCause::Unreachable);
    assert_eq!(failure.port, 1);
    assert!(failure.not_sent);
}

#[tokio::test]
async fn r6_delai_depasse_la_requete_a_pu_arriver() {
    let server = MockServer::start().await;
    Mock::given(path("/lent"))
        .respond_with(ResponseTemplate::new(200).set_delay(Duration::from_secs(5)))
        .mount(&server)
        .await;
    let mut p = prepared(format!("{}/lent", server.uri()));
    // Assez long pour que la connexion locale aboutisse même sur une machine de CI chargée :
    // à 100 ms, le délai tombait parfois pendant la connexion (classée « injoignable »).
    p.timeout_ms = Some(1_000);
    let error = network()
        .send(&mut p, None, &Cancel::new())
        .await
        .unwrap_err();
    // Le message et la cause complète disent ce qui a échoué si le délai n'est pas reconnu.
    assert_eq!(error.kind, CommandErrorKind::Timeout, "{error:?}");
    let failure = error.failure.unwrap();
    assert_eq!(failure.cause, FailureCause::Timeout);
    assert!(!failure.not_sent);
    // E7 (5.1-i) : la connexion a abouti avant le délai ; la chronologie le montre.
    assert!(failure.connect_ms.is_some(), "{failure:?}");
    assert!(!failure.secure);
}

/// E7 (5.1-i) : un certificat refusé arrête l'envoi pendant la connexion. La chronologie de
/// l'échec garde le DNS du nom visé, sans connexion aboutie, en HTTPS.
#[tokio::test]
async fn e7_chronologie_d_un_echec_de_certificat() {
    let authority = ca("Boutique Interne CA");
    let (cert, key) = leaf(&authority, "localhost", false);
    let port = tls_server(
        vec![cert, CertificateDer::from(authority.der.clone())],
        &key,
    );
    let failure = fail(&network(), &format!("https://localhost:{port}/orders"))
        .await
        .failure
        .expect("échec classé");
    assert_eq!(failure.cause, FailureCause::Certificate);
    assert!(failure.secure);
    assert!(failure.dns_ms.is_some(), "{failure:?}");
    assert_eq!(failure.connect_ms, None);
    assert!(failure.elapsed_ms >= failure.dns_ms.unwrap_or(0));
    // Le JSON nomme les phases comme l'interface les lit.
    let json = serde_json::to_value(&failure).unwrap();
    assert!(json.get("dnsMs").is_some_and(serde_json::Value::is_u64));
    assert_eq!(json.get("connectMs"), Some(&serde_json::Value::Null));
    assert_eq!(json.get("secure"), Some(&serde_json::Value::Bool(true)));
}

/// ES7 : un délai dépassé sur une adresse qui contient « 407 » reste un délai dépassé ; la
/// requête est partie et a pu être traitée.
#[tokio::test]
async fn es7_delai_depasse_sur_une_adresse_contenant_407() {
    let server = MockServer::start().await;
    Mock::given(path("/commandes/407/paiement"))
        .respond_with(ResponseTemplate::new(201).set_delay(Duration::from_secs(5)))
        .mount(&server)
        .await;
    let mut p = prepared(format!("{}/commandes/407/paiement", server.uri()));
    p.timeout_ms = Some(1_000);
    let error = network()
        .send(&mut p, None, &Cancel::new())
        .await
        .unwrap_err();
    assert_eq!(error.kind, CommandErrorKind::Timeout, "{error:?}");
    let failure = error.failure.unwrap();
    assert_eq!(failure.cause, FailureCause::Timeout);
    assert!(!failure.not_sent);
}

#[test]
fn r1_preferences_ecrites_et_relues() {
    let dir = tempfile::tempdir().unwrap();
    let net = network();
    net.attach(dir.path());
    with_manual_proxy(&net, "proxy.corp:8080");
    let again = network();
    again.attach(dir.path());
    assert_eq!(again.prefs().proxy.manual.url, "proxy.corp:8080");
    assert_eq!(again.prefs().connect_timeout_ms, 2_000);
    let proxy = again.effective_proxy();
    assert_eq!(
        proxy.for_url("https", "api.test").as_deref(),
        Some("http://proxy.corp:8080")
    );
    // Adresse illisible refusée.
    let mut bad = again.prefs().proxy;
    bad.manual.url = "http://a b".into();
    let error = again
        .save(NetworkPrefsInput {
            proxy: bad,
            proxy_password: None,
            connect_timeout_ms: 10,
        })
        .unwrap_err();
    assert_eq!(error.kind, CommandErrorKind::InvalidRequest);
}

#[test]
fn mot_de_passe_du_proxy_au_coffre() {
    let net = network();
    let mut proxy = net.prefs().proxy;
    proxy.mode = ProxyMode::Manual;
    proxy.manual.url = "p:8080".into();
    proxy.manual.username = "julien".into();
    let view = net
        .save(NetworkPrefsInput {
            proxy: proxy.clone(),
            proxy_password: Some("motdepasse".into()),
            connect_timeout_ms: 10_000,
        })
        .unwrap();
    assert!(view.has_proxy_password);
    assert_eq!(
        net.effective_proxy().password.as_deref(),
        Some("motdepasse")
    );
    // Rien du mot de passe dans la vue sérialisée.
    assert!(!serde_json::to_string(&view).unwrap().contains("motdepasse"));
    let view = net
        .save(NetworkPrefsInput {
            proxy,
            proxy_password: Some(String::new()),
            connect_timeout_ms: 10_000,
        })
        .unwrap();
    assert!(!view.has_proxy_password);
}

// ------------------------------------------------------------------ OAuth 2

fn grant(server: &MockServer) -> OAuth2Grant {
    OAuth2Grant {
        token_url: format!("{}/oauth/token", server.uri()),
        client_id: "boutique".into(),
        client_secret: "s3cr3t".into(),
        scope: "orders:read".into(),
        credentials: CredentialsPlacement::BasicAuthHeader,
        placement: TokenPlacement::Header,
        token_name: "Authorization".into(),
        login: None,
    }
}

#[tokio::test]
async fn r9_jeton_obtenu_une_fois_puis_renouvele() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/oauth/token"))
        .and(body_string_contains("grant_type=client_credentials"))
        .and(body_string_contains("scope=orders%3Aread"))
        // `boutique:s3cr3t` en Base64.
        .and(header("authorization", "Basic Ym91dGlxdWU6czNjcjN0"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_string(r#"{"access_token":"abc","expires_in":3600}"#),
        )
        .expect(2)
        .mount(&server)
        .await;
    Mock::given(path("/orders"))
        .and(header("authorization", "Bearer abc"))
        .respond_with(ResponseTemplate::new(200))
        .expect(2)
        .mount(&server)
        .await;
    let net = network();
    let s = session();
    for _ in 0..2 {
        let mut p = prepared(format!("{}/orders", server.uri()));
        p.oauth2 = Some(grant(&server));
        let response = net.send(&mut p, Some(&s), &Cancel::new()).await;
        let response = response.unwrap_or_else(|e| panic!("{e:?}"));
        assert_eq!(response.status, 200);
        assert_eq!(p.hidden, ["abc"], "le jeton est à masquer");
    }
    let status = net.token_status(s.project, "Recette").unwrap();
    assert!(status.expires_at.unwrap() > status.obtained_at);
    // « Renouveler maintenant » : redemandé.
    net.token(Some(&s), &grant(&server), true, &Cancel::new())
        .await
        .unwrap();
    net.forget_tokens(s.project, "Recette");
    assert!(net.token_status(s.project, "Recette").is_none());
    server.verify().await;
}

/// Navigateur simulé : relève la page de connexion ouverte, puis revient à l'adresse de retour
/// avec le code (ou le refus) comme le ferait le serveur d'autorisation.
fn browser(
    opened: Arc<std::sync::Mutex<Option<Url>>>,
    answer: &'static str,
) -> impl Fn(&str) -> Result<(), String> + Send + Sync {
    move |page: &str| {
        let url = Url::parse(page).map_err(|e| e.to_string())?;
        *opened.lock().unwrap() = Some(url.clone());
        let param = |name: &str| {
            url.query_pairs()
                .find(|(k, _)| k == name)
                .map(|(_, v)| v.into_owned())
                .unwrap_or_default()
        };
        let back = format!(
            "{}?{}&state={}",
            param("redirect_uri"),
            answer,
            if answer.contains("mauvais") {
                "autre".to_owned()
            } else {
                param("state")
            }
        );
        tokio::spawn(async move {
            let _ = reqwest::Client::new()
                .get("http://127.0.0.1:1/favicon.ico")
                .send()
                .await;
            let _ = reqwest::Client::new().get(back).send().await;
        });
        Ok(())
    }
}

fn login_grant(server: &MockServer) -> OAuth2Grant {
    OAuth2Grant {
        client_secret: String::new(),
        scope: "openid".into(),
        login: Some(crate::request::resolve::LoginGrant {
            authorization_url: format!("{}/authorize", server.uri()),
            callback_url: String::new(),
            pkce: true,
        }),
        ..grant(server)
    }
}

#[tokio::test]
async fn au2_connexion_par_le_navigateur_puis_rafraichissement() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/oauth/token"))
        .and(body_string_contains("grant_type=authorization_code"))
        .and(body_string_contains("code=c0de"))
        .and(body_string_contains("code_verifier="))
        .and(body_string_contains("client_id=boutique"))
        .respond_with(
            ResponseTemplate::new(200).set_body_string(
                r#"{"access_token":"premier","expires_in":1,"refresh_token":"r1"}"#,
            ),
        )
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/oauth/token"))
        .and(body_string_contains("grant_type=refresh_token"))
        .and(body_string_contains("refresh_token=r1"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_string(r#"{"access_token":"second","expires_in":3600}"#),
        )
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(path("/moi"))
        .and(header("authorization", "Bearer second"))
        .respond_with(ResponseTemplate::new(200))
        .expect(1)
        .mount(&server)
        .await;
    let net = network();
    let s = session();
    let g = login_grant(&server);

    // Sans connexion : l'envoi le dit, rien ne part.
    let mut p = prepared(format!("{}/moi", server.uri()));
    p.oauth2 = Some(g.clone());
    let error = net
        .send(&mut p, Some(&s), &Cancel::new())
        .await
        .unwrap_err();
    assert!(error.message.contains("Se connecter"), "{}", error.message);

    let opened = Arc::new(std::sync::Mutex::new(None));
    let token = net
        .login(
            Some(&s),
            &g,
            &browser(opened.clone(), "code=c0de"),
            &Cancel::new(),
        )
        .await
        .unwrap_or_else(|e| panic!("{e:?}"));
    assert_eq!(token.access_token, "premier");
    let page = opened.lock().unwrap().clone().unwrap();
    let param = |name: &str| {
        page.query_pairs()
            .find(|(k, _)| k == name)
            .map(|(_, v)| v.into_owned())
    };
    assert_eq!(page.path(), "/authorize");
    assert_eq!(param("response_type").as_deref(), Some("code"));
    assert_eq!(param("code_challenge_method").as_deref(), Some("S256"));
    assert!(
        param("redirect_uri")
            .unwrap()
            .starts_with("http://127.0.0.1:")
    );

    // Le jeton expire (moins d'une minute) : le jeton de rafraîchissement en donne un autre.
    let mut p = prepared(format!("{}/moi", server.uri()));
    p.oauth2 = Some(g.clone());
    let response = net.send(&mut p, Some(&s), &Cancel::new()).await.unwrap();
    assert_eq!(response.status, 200);
    assert_eq!(p.hidden, ["second"]);
    server.verify().await;
}

#[tokio::test]
async fn au2_connexion_refusee_ou_detournee() {
    let server = MockServer::start().await;
    let net = network();
    let g = login_grant(&server);
    let opened = Arc::new(std::sync::Mutex::new(None));
    let refused = net
        .login(
            None,
            &g,
            &browser(opened.clone(), "error=access_denied"),
            &Cancel::new(),
        )
        .await
        .unwrap_err();
    assert!(
        refused.message.contains("access_denied"),
        "{}",
        refused.message
    );
    let wrong = net
        .login(None, &g, &browser(opened, "code=mauvais"), &Cancel::new())
        .await
        .unwrap_err();
    assert!(
        wrong.message.contains("ne correspond pas"),
        "{}",
        wrong.message
    );
    let mut outside = g.clone();
    outside.login.as_mut().unwrap().callback_url = "https://app.test/callback".into();
    let error = net
        .login(None, &outside, &|_: &str| Ok(()), &Cancel::new())
        .await
        .unwrap_err();
    assert!(error.message.contains("doit viser ce poste"));
}

#[tokio::test]
async fn r9_refus_du_serveur_de_jetons() {
    let server = MockServer::start().await;
    Mock::given(path("/oauth/token"))
        .respond_with(ResponseTemplate::new(401).set_body_string(r#"{"error":"invalid_client"}"#))
        .mount(&server)
        .await;
    Mock::given(path("/orders"))
        .respond_with(ResponseTemplate::new(200))
        .expect(0)
        .mount(&server)
        .await;
    let mut p = prepared(format!("{}/orders", server.uri()));
    p.oauth2 = Some(grant(&server));
    let error = network()
        .send(&mut p, Some(&session()), &Cancel::new())
        .await
        .unwrap_err();
    assert!(
        error.message.contains("invalid_client"),
        "{}",
        error.message
    );
    assert!(!error.message.contains("s3cr3t"));
    server.verify().await;
}

// ------------------------------------------------------------------ cookies

#[tokio::test]
async fn r12_cookie_garde_et_renvoye_par_environnement() {
    let server = MockServer::start().await;
    Mock::given(path("/login"))
        .respond_with(
            ResponseTemplate::new(200)
                .insert_header("set-cookie", "session=xyz; Path=/; HttpOnly; Max-Age=600"),
        )
        .mount(&server)
        .await;
    Mock::given(path("/orders"))
        .and(header("cookie", "session=xyz"))
        .respond_with(ResponseTemplate::new(200))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(path("/orders"))
        .respond_with(ResponseTemplate::new(401))
        .mount(&server)
        .await;
    let dir = tempfile::tempdir().unwrap();
    let net = network();
    net.attach(dir.path());
    let recette = session();
    let mut login = prepared(format!("{}/login", server.uri()));
    login.method = Method::Post;
    net.send(&mut login, Some(&recette), &Cancel::new())
        .await
        .unwrap();
    let mut orders = prepared(format!("{}/orders", server.uri()));
    let response = net
        .send(&mut orders, Some(&recette), &Cancel::new())
        .await
        .unwrap();
    assert_eq!(response.status, 200);
    assert_eq!(orders.hidden, ["xyz"], "HttpOnly : masqué dans « Envoyé »");
    // Autre environnement : rien.
    let local = Session {
        environment: "Local".into(),
        ..recette.clone()
    };
    let other = net
        .send(
            &mut prepared(format!("{}/orders", server.uri())),
            Some(&local),
            &Cancel::new(),
        )
        .await
        .unwrap();
    assert_eq!(other.status, 401);
    // Liste : d'où il vient, valeur masquée ; persistant, relu par un autre réseau.
    let view = net.cookies(&recette, Some("127.0.0.1"));
    assert_eq!(view.domains[0].cookies[0].received_from, "POST /login");
    assert_eq!(view.domains[0].cookies[0].value, "••••••••");
    let again = network();
    again.attach(dir.path());
    assert_eq!(again.cookies(&recette, None).domains.len(), 1);
    // Vider.
    net.clear_cookies(&recette, None);
    assert!(net.cookies(&recette, None).domains.is_empty());
    server.verify().await;
}

#[test]
fn unions_typescript_concordantes() {
    use super::proxy::ProxySource;
    use crate::request::model::{CredentialsPlacement as C, TokenPlacement as T};
    use crate::ts_contract::{serialized_name, union_members};
    use std::collections::BTreeSet;

    fn names<V: serde::Serialize>(values: impl IntoIterator<Item = V>) -> BTreeSet<String> {
        values.into_iter().map(serialized_name).collect()
    }
    use FailureCause as F;
    assert_eq!(
        union_members("FailureCause"),
        names([
            F::Certificate,
            F::Proxy,
            F::ProxyAuth,
            F::Dns,
            F::Unreachable,
            F::Timeout,
            F::Tls,
            F::Other
        ])
    );
    use CertificateProblem as P;
    assert_eq!(
        union_members("CertificateProblem"),
        names([
            P::UnknownIssuer,
            P::Expired,
            P::NotYetValid,
            P::WrongName,
            P::Revoked,
            P::Other
        ])
    );
    assert_eq!(
        union_members("ProxyMode"),
        names([ProxyMode::System, ProxyMode::None, ProxyMode::Manual])
    );
    assert_eq!(
        union_members("ProxySource"),
        names([ProxySource::Environment, ProxySource::Windows])
    );
    assert_eq!(
        union_members("CredentialsPlacement"),
        names([C::BasicAuthHeader, C::Body])
    );
    assert_eq!(
        union_members("TokenPlacement"),
        names([T::Header, T::Query])
    );
}

/// E1 (5.1-a) : l'observateur posé autour de l'envoi reçoit chaque phase franchie, dans
/// l'ordre ; une connexion reprise du pool ne montre que le premier octet.
#[tokio::test]
async fn e1_chronologie_en_direct_pendant_l_envoi() {
    let server = MockServer::start().await;
    Mock::given(path("/ok"))
        .respond_with(ResponseTemplate::new(200).set_body_string("ok"))
        .mount(&server)
        .await;
    let net = network();
    let seen: Arc<std::sync::Mutex<Vec<phases::Progress>>> = Arc::default();
    let send = |seen: Arc<std::sync::Mutex<Vec<phases::Progress>>>| {
        let observer: phases::Observer = Arc::new(move |progress| {
            seen.lock().unwrap().push(progress);
        });
        let url = format!("{}/ok", server.uri());
        let net = &net;
        phases::observed(observer, async move {
            net.send(&mut prepared(url), None, &Cancel::new()).await
        })
    };

    send(Arc::clone(&seen)).await.unwrap();

    let first: Vec<phases::Progress> = std::mem::take(&mut *seen.lock().unwrap());
    assert!(first.len() >= 3, "{first:?}");
    assert!(
        first[0].connecting && first[0].connect_ms.is_none(),
        "{first:?}"
    );
    let connected = first.iter().position(|p| p.connect_ms.is_some()).unwrap();
    let received = first
        .iter()
        .position(|p| p.first_byte_ms.is_some())
        .unwrap();
    assert!(connected < received, "{first:?}");
    assert!(first.iter().all(|p| !p.secure));
    // La connexion suivante est reprise du pool : rien n'est connecté, le premier octet arrive.
    send(Arc::clone(&seen)).await.unwrap();
    let again = seen.lock().unwrap().clone();
    assert_eq!(again.len(), 1, "{again:?}");
    assert!(!again[0].connecting && again[0].first_byte_ms.is_some());
    // Sans observateur, l'envoi se mesure comme avant.
    let plain = net
        .send(
            &mut prepared(format!("{}/ok", server.uri())),
            None,
            &Cancel::new(),
        )
        .await
        .unwrap();
    assert_eq!(plain.status, 200);
    let json = serde_json::to_value(first[0]).unwrap();
    assert_eq!(
        json,
        serde_json::json!({
            "connecting": true,
            "dnsMs": null,
            "connectMs": null,
            "firstByteMs": null,
            "secure": false
        })
    );
}

#[tokio::test]
async fn k4_chronologie_connexion_mesuree_puis_reutilisee() {
    let server = MockServer::start().await;
    Mock::given(path("/ok"))
        .respond_with(ResponseTemplate::new(200).set_body_string("ok"))
        .mount(&server)
        .await;
    let net = network();
    let first = net
        .send(
            &mut prepared(format!("{}/ok", server.uri())),
            None,
            &Cancel::new(),
        )
        .await
        .unwrap();
    let again = net
        .send(
            &mut prepared(format!("{}/ok", server.uri())),
            None,
            &Cancel::new(),
        )
        .await
        .unwrap();
    // Adresse IP : pas de DNS ; la première connexion est mesurée, la suivante reprise du pool.
    assert_eq!(first.timeline.dns_ms, None);
    assert!(first.timeline.connect_ms.is_some(), "{:?}", first.timeline);
    assert!(!first.timeline.secure);
    assert_eq!(again.timeline.connect_ms, None, "{:?}", again.timeline);
    assert_eq!(again.timeline.total_ms, again.total_ms);
    assert!(again.timeline.server_ms <= again.wait_ms);
}

#[tokio::test]
async fn k5_chronologie_dns_d_un_nom() {
    let server = MockServer::start().await;
    Mock::given(path("/ok"))
        .respond_with(ResponseTemplate::new(200))
        .mount(&server)
        .await;
    let port = server.address().port();
    let response = network()
        .send(
            &mut prepared(format!("http://localhost:{port}/ok")),
            None,
            &Cancel::new(),
        )
        .await
        .unwrap();
    assert!(
        response.timeline.dns_ms.is_some(),
        "{:?}",
        response.timeline
    );
    assert!(response.timeline.connect_ms.is_some());
}

// ------------------------------------------------------------ téléchargements (lot L)

async fn download(
    net: &Network,
    url: &str,
    max_bytes: u64,
    cancel: &Cancel,
) -> (Result<Vec<u8>, CommandError>, Vec<(u64, Option<u64>)>) {
    let mut seen = Vec::new();
    let result = net
        .download(url, max_bytes, Duration::from_secs(5), cancel, |r, t| {
            seen.push((r, t));
        })
        .await;
    (result, seen)
}

#[tokio::test]
async fn l_telechargement_binaire_avec_progression_et_redirection() {
    let server = MockServer::start().await;
    let bytes: Vec<u8> = (0..=255u8).cycle().take(300_000).collect();
    Mock::given(path("/latest/paquet"))
        .respond_with(
            ResponseTemplate::new(302)
                .insert_header("Location", format!("{}/stockage/paquet", server.uri())),
        )
        .mount(&server)
        .await;
    Mock::given(path("/stockage/paquet"))
        .and(header("accept", "application/octet-stream"))
        .respond_with(ResponseTemplate::new(200).set_body_bytes(bytes.clone()))
        .mount(&server)
        .await;
    let (result, seen) = download(
        &network(),
        &format!("{}/latest/paquet", server.uri()),
        1_000_000,
        &Cancel::new(),
    )
    .await;
    assert_eq!(result.unwrap(), bytes);
    assert_eq!(seen.last(), Some(&(300_000, Some(300_000))));
}

#[tokio::test]
async fn l_telechargement_refuse_trop_gros_statut_ou_annule() {
    let server = MockServer::start().await;
    Mock::given(path("/gros"))
        .respond_with(ResponseTemplate::new(200).set_body_bytes(vec![0u8; 2_000]))
        .mount(&server)
        .await;
    Mock::given(path("/absent"))
        .respond_with(ResponseTemplate::new(404))
        .mount(&server)
        .await;
    let net = network();

    let (big, _) = download(
        &net,
        &format!("{}/gros", server.uri()),
        1_000,
        &Cancel::new(),
    )
    .await;
    let big = big.unwrap_err();
    assert_eq!(big.kind, CommandErrorKind::InvalidRequest);
    assert!(big.message.contains("refusé"), "{}", big.message);

    let (missing, _) = download(
        &net,
        &format!("{}/absent", server.uri()),
        1_000,
        &Cancel::new(),
    )
    .await;
    let missing = missing.unwrap_err();
    assert_eq!(missing.kind, CommandErrorKind::Network);
    assert!(
        missing.message.contains("réponse 404"),
        "{}",
        missing.message
    );

    let cancel = Cancel::new();
    cancel.cancel();
    let (cancelled, _) = download(&net, &format!("{}/gros", server.uri()), 10_000, &cancel).await;
    assert_eq!(cancelled.unwrap_err().kind, CommandErrorKind::Cancelled);
}

#[tokio::test]
async fn l_telechargement_par_le_proxy_du_poste() {
    // R4 : un proxy injoignable fait échouer le téléchargement comme un envoi, expliqué.
    let net = network();
    with_manual_proxy(&net, "127.0.0.1:1");
    let (result, _) = download(&net, "http://github.test/paquet", 1_000, &Cancel::new()).await;
    let failure = result.unwrap_err().failure.unwrap();
    assert_eq!(failure.cause, FailureCause::Proxy);
    assert_eq!(failure.proxy.as_deref(), Some("http://127.0.0.1:1"));
}

// ------------------------------------------------------------------ Certificat client (V3 lot D)

#[tokio::test]
async fn au1_certificat_client_presente_aux_serveurs_listes() {
    let server_ca = ca("Boutique Interne CA");
    let (cert, key) = leaf(&server_ca, "localhost", false);
    let partner = ca("Partenaire CA");
    let mut spec = Spec::server("Poste de Julien");
    spec.dns = Vec::new();
    let client_key = Key::generate();
    let client_der = certificate(&spec, &client_key, Some((&partner.spec, &partner.key)));
    let port = mtls_server(
        vec![cert, CertificateDer::from(server_ca.der.clone())],
        &key,
        &partner.der,
    );
    let url = format!("https://localhost:{port}/score");
    let net = network();
    net.add_authority(&cert::to_pem(&server_ca.der)).unwrap();
    let identity = |domain: &str| {
        Arc::new(client_cert::ClientIdentity {
            fingerprint: cert::fingerprint(&client_der),
            chain: vec![client_der.clone()],
            key: client_key.pkcs8.clone(),
            domains: vec![domain.to_owned()],
        })
    };

    // Sans certificat : le serveur refuse la poignée de main.
    assert!(
        net.send(&mut prepared(&url), None, &Cancel::new())
            .await
            .is_err()
    );

    // Certificat listé pour un autre serveur : jamais présenté (R10).
    let mut other = prepared(&url);
    other.client_cert = Some(identity("scoring.partenaire.fr"));
    assert!(net.send(&mut other, None, &Cancel::new()).await.is_err());

    // Listé pour ce serveur : présenté, reconnu.
    let mut listed = prepared(&url);
    listed.client_cert = Some(identity("localhost"));
    let response = net.send(&mut listed, None, &Cancel::new()).await.unwrap();
    assert_eq!(response.status, 200);
    assert_eq!(response.body, "reconnu !");
}

// ------------------------------------------------------------------ NTLM (V3 lot D, AU3)

/// Serveur NTLM local : l'état de la négociation vit dans la connexion, comme IIS.
/// Rend le port et le nombre de connexions ouvertes.
fn ntlm_server(password: &'static str) -> (u16, Arc<std::sync::atomic::AtomicUsize>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let connections = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let counted = connections.clone();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { return };
            counted.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            std::thread::spawn(move || {
                let challenge = [7u8, 6, 5, 4, 3, 2, 1, 0];
                let mut challenged = false;
                loop {
                    let mut head = Vec::new();
                    let mut byte = [0u8; 1];
                    while !head.ends_with(b"\r\n\r\n") {
                        match stream.read(&mut byte) {
                            Ok(1) => head.push(byte[0]),
                            _ => return,
                        }
                    }
                    let head = String::from_utf8_lossy(&head).to_string();
                    let length = head
                        .lines()
                        .find_map(|l| {
                            l.to_ascii_lowercase()
                                .strip_prefix("content-length:")
                                .map(|v| v.trim().parse::<usize>().unwrap_or(0))
                        })
                        .unwrap_or(0);
                    let mut body = vec![0u8; length];
                    stream.read_exact(&mut body).unwrap();
                    let auth = head
                        .lines()
                        .find_map(|l| {
                            l.split_once(':')
                                .filter(|(n, _)| n.eq_ignore_ascii_case("authorization"))
                                .map(|(_, v)| v.trim().to_owned())
                        })
                        .unwrap_or_default();
                    let token = auth.strip_prefix("NTLM ").unwrap_or("");
                    let decoded =
                        base64::Engine::decode(&base64::engine::general_purpose::STANDARD, token)
                            .unwrap_or_default();
                    let (status, extra, text) = match decoded.get(8) {
                        Some(1) => {
                            challenged = true;
                            (
                                "401 Unauthorized",
                                format!(
                                    "WWW-Authenticate: NTLM {}\r\n",
                                    ntlm::test_challenge(challenge)
                                ),
                                String::new(),
                            )
                        }
                        Some(3) if challenged => match ntlm::verify(token, challenge, password) {
                            Some(user) => (
                                "200 OK",
                                String::new(),
                                format!("bonjour {user} : {}", String::from_utf8_lossy(&body)),
                            ),
                            None => ("401 Unauthorized", String::new(), "refusé".to_owned()),
                        },
                        _ => (
                            "401 Unauthorized",
                            "WWW-Authenticate: NTLM\r\nWWW-Authenticate: Negotiate\r\n".to_owned(),
                            String::new(),
                        ),
                    };
                    let response = format!(
                        "HTTP/1.1 {status}\r\n{extra}Content-Length: {}\r\n\r\n{text}",
                        text.len()
                    );
                    if stream.write_all(response.as_bytes()).is_err() {
                        return;
                    }
                }
            });
        }
    });
    (port, connections)
}

#[tokio::test]
async fn au3_ntlm_repond_au_defi_sur_la_meme_connexion() {
    let (port, connections) = ntlm_server("Pa55word");
    let net = network();
    let url = format!("http://127.0.0.1:{port}/commandes");

    // Sans authentification : le défi reste 401.
    let plain = net
        .send(&mut prepared(&url), None, &Cancel::new())
        .await
        .unwrap();
    assert_eq!(plain.status, 401);

    let mut request = prepared(&url);
    request.method = Method::Post;
    request.body = Some("{\"sku\":\"A1\"}".into());
    request.ntlm = Some(ntlm::NtlmGrant {
        username: "jdupont".into(),
        password: "Pa55word".into(),
        domain: "BOUTIQUE".into(),
    });
    let before = connections.load(std::sync::atomic::Ordering::SeqCst);
    let response = net.send(&mut request, None, &Cancel::new()).await.unwrap();
    assert_eq!(response.status, 200);
    assert_eq!(
        response.body,
        "bonjour BOUTIQUE\\jdupont : {\"sku\":\"A1\"}"
    );
    // Négociation et réponse au défi sur une seule connexion.
    assert!(connections.load(std::sync::atomic::Ordering::SeqCst) - before <= 1);
    // Le message d'authentification est masqué dans « Envoyé ».
    let (_, sent) = request
        .headers
        .iter()
        .find(|(n, _)| n == "Authorization")
        .unwrap();
    assert!(request.hidden.iter().any(|h| sent.ends_with(h.as_str())));

    // Mauvais mot de passe : la 401 du serveur est rendue telle quelle.
    let mut wrong = prepared(&url);
    wrong.ntlm = Some(ntlm::NtlmGrant {
        username: "BOUTIQUE\\jdupont".into(),
        password: "faux".into(),
        domain: String::new(),
    });
    let refused = net.send(&mut wrong, None, &Cancel::new()).await.unwrap();
    assert_eq!(refused.status, 401);
    assert_eq!(refused.body, "refusé");
}
