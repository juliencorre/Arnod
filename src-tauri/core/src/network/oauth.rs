//! Jetons OAuth 2 par identifiants client (`docs/plan-mvp-h-reseau-auth.md`, R8 à R11).
//!
//! Module pur : la réponse du serveur de jetons, le cache et le placement du jeton. La demande
//! elle-même part par le client de `network`, avec le proxy et les autorités du poste.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::request::model::TokenPlacement;
use crate::request::resolve::{OAuth2Grant, Prepared};

/// Marge de renouvellement : un jeton qui expire dans moins d'une minute est redemandé (R9).
pub const REFRESH_MARGIN_MS: u64 = 60_000;

/// Jeton obtenu, gardé en mémoire.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Token {
    pub access_token: String,
    pub obtained_at: u64,
    /// Expiration, en ms depuis l'époque Unix ; `None` si le serveur ne la donne pas.
    pub expires_at: Option<u64>,
    /// V3 lot D (AU2) : jeton de rafraîchissement, gardé en mémoire avec le jeton.
    pub refresh_token: Option<String>,
}

impl Token {
    /// Encore utilisable à `now` (R9).
    pub fn is_fresh(&self, now: u64) -> bool {
        self.expires_at
            .is_none_or(|expires| now.saturating_add(REFRESH_MARGIN_MS) < expires)
    }
}

/// État du jeton d'un environnement, pour l'interface (3.4-a) : jamais sa valeur.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TokenStatus {
    pub obtained_at: u64,
    pub expires_at: Option<u64>,
}

/// Clé d'un jeton : projet, environnement, serveur, client et portée.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct TokenKey {
    pub project: Uuid,
    pub environment: String,
    pub token_url: String,
    pub client_id: String,
    pub scope: String,
}

impl TokenKey {
    pub fn of(project: Uuid, environment: &str, grant: &OAuth2Grant) -> Self {
        Self {
            project,
            environment: environment.to_owned(),
            token_url: grant.token_url.clone(),
            client_id: grant.client_id.clone(),
            scope: grant.scope.clone(),
        }
    }
}

/// Jetons de la session.
#[derive(Debug, Default)]
pub struct TokenCache {
    tokens: HashMap<TokenKey, Token>,
}

impl TokenCache {
    /// Jeton encore frais pour `key` (R9).
    pub fn fresh(&self, key: &TokenKey, now: u64) -> Option<&Token> {
        self.tokens.get(key).filter(|t| t.is_fresh(now))
    }

    /// Jeton gardé pour `key`, frais ou non (son jeton de rafraîchissement sert encore).
    pub fn get(&self, key: &TokenKey) -> Option<&Token> {
        self.tokens.get(key)
    }

    pub fn put(&mut self, key: TokenKey, token: Token) {
        self.tokens.insert(key, token);
    }

    /// Oublie les jetons d'un environnement du projet (« Oublier le jeton »).
    pub fn forget(&mut self, project: Uuid, environment: &str) {
        self.tokens
            .retain(|k, _| !(k.project == project && k.environment == environment));
    }

    /// Dernier jeton obtenu pour un environnement du projet.
    pub fn status(&self, project: Uuid, environment: &str) -> Option<TokenStatus> {
        self.tokens
            .iter()
            .filter(|(k, _)| k.project == project && k.environment == environment)
            .map(|(_, t)| TokenStatus {
                obtained_at: t.obtained_at,
                expires_at: t.expires_at,
            })
            .max_by_key(|s| s.obtained_at)
    }
}

/// Lit la réponse du serveur de jetons (RFC 6749, § 5.1 et 5.2).
pub fn parse_response(status: u16, body: &str, now: u64) -> Result<Token, String> {
    let json: Option<Value> = serde_json::from_str(body).ok();
    if !(200..300).contains(&status) {
        let reason = json
            .as_ref()
            .and_then(|j| {
                let error = j.get("error").and_then(Value::as_str)?;
                Some(
                    j.get("error_description")
                        .and_then(Value::as_str)
                        .map_or_else(|| error.to_owned(), |d| format!("{error} : {d}")),
                )
            })
            .unwrap_or_else(|| format!("statut {status}"));
        return Err(reason);
    }
    let json = json.ok_or_else(|| "la réponse n'est pas du JSON".to_owned())?;
    let access_token = json
        .get("access_token")
        .and_then(Value::as_str)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| "la réponse ne contient pas de champ access_token".to_owned())?;
    let expires_in = json.get("expires_in").and_then(|v| {
        v.as_u64()
            .or_else(|| v.as_str().and_then(|s| s.parse().ok()))
    });
    Ok(Token {
        access_token: access_token.to_owned(),
        obtained_at: now,
        expires_at: expires_in.map(|s| now.saturating_add(s.saturating_mul(1000))),
        refresh_token: json
            .get("refresh_token")
            .and_then(Value::as_str)
            .filter(|t| !t.is_empty())
            .map(str::to_owned),
    })
}

/// Formulaire de la demande de jeton, identifiants dans le corps ou non.
pub fn form(grant: &OAuth2Grant, credentials_in_body: bool) -> Vec<(String, String)> {
    let mut form = vec![("grant_type".to_owned(), "client_credentials".to_owned())];
    if !grant.scope.is_empty() {
        form.push(("scope".to_owned(), grant.scope.clone()));
    }
    if credentials_in_body {
        form.push(("client_id".to_owned(), grant.client_id.clone()));
        form.push(("client_secret".to_owned(), grant.client_secret.clone()));
    }
    form
}

/// Place le jeton dans la requête (R11) et le note comme valeur à masquer.
pub fn apply(prepared: &mut Prepared, grant: &OAuth2Grant, token: &str) {
    match grant.placement {
        TokenPlacement::Header => {
            let name = if grant.token_name.is_empty() {
                "Authorization"
            } else {
                grant.token_name.as_str()
            };
            let value = if name.eq_ignore_ascii_case("authorization") {
                format!("Bearer {token}")
            } else {
                token.to_owned()
            };
            prepared
                .headers
                .retain(|(n, _)| !n.eq_ignore_ascii_case(name));
            prepared.headers.push((name.to_owned(), value));
        }
        TokenPlacement::Query => {
            let name = if grant.token_name.is_empty() {
                "access_token"
            } else {
                grant.token_name.as_str()
            };
            let encoded: String = url_encode(token);
            let separator = if prepared.url.contains('?') { '&' } else { '?' };
            prepared
                .url
                .push_str(&format!("{separator}{}={encoded}", url_encode(name)));
        }
    }
    prepared.hidden.push(token.to_owned());
}

/// Caractères gardés tels quels dans un paramètre d'adresse (RFC 3986, non réservés).
const UNRESERVED: &percent_encoding::AsciiSet = &percent_encoding::NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'.')
    .remove(b'_')
    .remove(b'~');

pub fn url_encode(text: &str) -> String {
    percent_encoding::utf8_percent_encode(text, UNRESERVED).to_string()
}

// ------------------------------------------------------------ code d'autorisation (V3 lot D, AU2)

/// Adresse de retour par défaut : sur ce poste, port choisi par Arnod (RFC 8252, § 7.3).
pub const DEFAULT_CALLBACK: &str = "http://127.0.0.1/callback";

/// Où attendre le retour du navigateur : port (0 : au choix du système) et chemin.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Callback {
    pub port: u16,
    pub path: String,
}

/// Lit l'adresse de retour `written` (vide : [`DEFAULT_CALLBACK`]) : elle doit viser ce poste en
/// `http` (RFC 8252, § 7.3).
pub fn callback_of(written: &str) -> Result<Callback, String> {
    let written = if written.trim().is_empty() {
        DEFAULT_CALLBACK
    } else {
        written.trim()
    };
    let url = reqwest::Url::parse(written)
        .map_err(|_| format!("L'adresse de retour « {written} » est invalide."))?;
    let local = matches!(url.host_str(), Some("127.0.0.1" | "localhost" | "[::1]"));
    if url.scheme() != "http" || !local {
        return Err(format!(
            "L'adresse de retour « {written} » doit viser ce poste : http://127.0.0.1/…"
        ));
    }
    Ok(Callback {
        port: url.port().unwrap_or(0),
        path: if url.path().is_empty() {
            "/".to_owned()
        } else {
            url.path().to_owned()
        },
    })
}

/// Vérificateur PKCE (43 caractères non réservés) et son défi S256 (RFC 7636).
pub fn pkce_pair() -> (String, String) {
    use base64::Engine;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    let mut bytes = [0u8; 32];
    let _ = ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut bytes);
    let verifier = URL_SAFE_NO_PAD.encode(bytes);
    (verifier.clone(), pkce_challenge(&verifier))
}

/// Défi S256 d'un vérificateur PKCE.
pub fn pkce_challenge(verifier: &str) -> String {
    use base64::Engine;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    URL_SAFE_NO_PAD.encode(ring::digest::digest(
        &ring::digest::SHA256,
        verifier.as_bytes(),
    ))
}

/// Page de connexion à ouvrir dans le navigateur (RFC 6749, § 4.1.1 ; RFC 7636, § 4.3).
pub fn authorization_request(
    authorization_url: &str,
    grant: &OAuth2Grant,
    redirect_uri: &str,
    state: &str,
    challenge: Option<&str>,
) -> String {
    let mut params = vec![
        ("response_type", "code".to_owned()),
        ("client_id", grant.client_id.clone()),
        ("redirect_uri", redirect_uri.to_owned()),
        ("state", state.to_owned()),
    ];
    if !grant.scope.is_empty() {
        params.push(("scope", grant.scope.clone()));
    }
    if let Some(challenge) = challenge {
        params.push(("code_challenge", challenge.to_owned()));
        params.push(("code_challenge_method", "S256".to_owned()));
    }
    let query = params
        .iter()
        .map(|(k, v)| format!("{k}={}", url_encode(v)))
        .collect::<Vec<_>>()
        .join("&");
    let separator = if authorization_url.contains('?') {
        '&'
    } else {
        '?'
    };
    format!("{authorization_url}{separator}{query}")
}

/// Ce que le navigateur rapporte à l'adresse de retour.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Returned {
    Code {
        code: String,
        state: String,
    },
    /// Refus du serveur (`error`, `error_description`).
    Refused(String),
}

/// Lit la cible `GET <chemin>?<paramètres>` reçue à l'adresse de retour ; `None` pour un autre
/// chemin (favicon…).
pub fn parse_return(target: &str, path: &str) -> Option<Returned> {
    let url = reqwest::Url::parse(&format!("http://127.0.0.1{target}")).ok()?;
    if url.path() != path {
        return None;
    }
    let param = |name: &str| {
        url.query_pairs()
            .find(|(k, _)| k == name)
            .map(|(_, v)| v.into_owned())
    };
    if let Some(error) = param("error") {
        let description =
            param("error_description").map_or_else(String::new, |d| format!(" : {d}"));
        return Some(Returned::Refused(format!("{error}{description}")));
    }
    Some(Returned::Code {
        code: param("code")?,
        state: param("state").unwrap_or_default(),
    })
}

/// Formulaire d'échange du code (RFC 6749, § 4.1.3).
pub fn code_form(code: &str, redirect_uri: &str, verifier: Option<&str>) -> Vec<(String, String)> {
    let mut form = vec![
        ("grant_type".to_owned(), "authorization_code".to_owned()),
        ("code".to_owned(), code.to_owned()),
        ("redirect_uri".to_owned(), redirect_uri.to_owned()),
    ];
    if let Some(verifier) = verifier {
        form.push(("code_verifier".to_owned(), verifier.to_owned()));
    }
    form
}

/// Formulaire de rafraîchissement (RFC 6749, § 6).
pub fn refresh_form(refresh_token: &str, scope: &str) -> Vec<(String, String)> {
    let mut form = vec![
        ("grant_type".to_owned(), "refresh_token".to_owned()),
        ("refresh_token".to_owned(), refresh_token.to_owned()),
    ];
    if !scope.is_empty() {
        form.push(("scope".to_owned(), scope.to_owned()));
    }
    form
}

/// Page montrée dans le navigateur une fois le retour reçu.
pub fn return_page(success: bool) -> String {
    let (title, text) = if success {
        (
            "Connexion réussie",
            "Arnod a reçu l'autorisation : vous pouvez fermer cet onglet et revenir dans Arnod.",
        )
    } else {
        (
            "Connexion refusée",
            "Le serveur a refusé la connexion : revenez dans Arnod pour voir pourquoi.",
        )
    };
    format!(
        "<!DOCTYPE html><html lang=\"fr\"><head><meta charset=\"utf-8\"><title>{title} · Arnod</title></head><body style=\"font-family:system-ui,sans-serif;margin:3rem\"><h1>{title}</h1><p>{text}</p></body></html>"
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::request::model::{CredentialsPlacement, Method};

    fn grant(placement: TokenPlacement, name: &str) -> OAuth2Grant {
        OAuth2Grant {
            token_url: "https://auth.test/token".into(),
            client_id: "boutique".into(),
            client_secret: "s3cr3t".into(),
            scope: "orders:read".into(),
            credentials: CredentialsPlacement::BasicAuthHeader,
            placement,
            token_name: name.into(),
            login: None,
        }
    }

    fn prepared() -> Prepared {
        Prepared {
            method: Method::Get,
            url: "https://api.test/orders".into(),
            headers: vec![("Accept".into(), "application/json".into())],
            body: None,
            timeout_ms: None,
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

    #[test]
    fn r9_reponse_lue_et_expiration() {
        let token = parse_response(
            200,
            r#"{"access_token":"abc","token_type":"Bearer","expires_in":3600}"#,
            1_000,
        )
        .unwrap();
        assert_eq!(token.access_token, "abc");
        assert_eq!(token.expires_at, Some(3_601_000));
        assert!(token.is_fresh(1_000));
        // Une minute avant l'expiration, il est redemandé.
        assert!(!token.is_fresh(3_601_000 - REFRESH_MARGIN_MS));
        // Sans expiration : gardé.
        let forever = parse_response(200, r#"{"access_token":"x"}"#, 0).unwrap();
        assert!(forever.is_fresh(u64::MAX - 1));
    }

    #[test]
    fn r9_refus_du_serveur_explique() {
        let error = parse_response(
            401,
            r#"{"error":"invalid_client","error_description":"secret inconnu"}"#,
            0,
        )
        .unwrap_err();
        assert_eq!(error, "invalid_client : secret inconnu");
        assert_eq!(parse_response(500, "oups", 0).unwrap_err(), "statut 500");
        assert!(
            parse_response(200, "{}", 0)
                .unwrap_err()
                .contains("access_token")
        );
    }

    #[test]
    fn r9_cache_par_environnement() {
        let project = Uuid::new_v4();
        let g = grant(TokenPlacement::Header, "Authorization");
        let mut cache = TokenCache::default();
        let recette = TokenKey::of(project, "Recette", &g);
        cache.put(
            recette.clone(),
            Token {
                access_token: "a".into(),
                obtained_at: 10,
                expires_at: Some(10_000_000),
                refresh_token: None,
            },
        );
        assert!(cache.fresh(&recette, 20).is_some());
        assert!(
            cache
                .fresh(&TokenKey::of(project, "Local", &g), 20)
                .is_none()
        );
        assert_eq!(cache.status(project, "Recette").unwrap().obtained_at, 10);
        cache.forget(project, "Recette");
        assert!(cache.status(project, "Recette").is_none());
    }

    #[test]
    fn r11_placement_du_jeton() {
        let mut p = prepared();
        apply(
            &mut p,
            &grant(TokenPlacement::Header, "Authorization"),
            "t0k",
        );
        assert!(
            p.headers
                .contains(&("Authorization".into(), "Bearer t0k".into()))
        );
        assert_eq!(p.hidden, ["t0k"]);

        let mut p = prepared();
        apply(&mut p, &grant(TokenPlacement::Header, "X-Token"), "t0k");
        assert!(p.headers.contains(&("X-Token".into(), "t0k".into())));

        let mut p = prepared();
        apply(&mut p, &grant(TokenPlacement::Query, "access_token"), "a b");
        assert_eq!(p.url, "https://api.test/orders?access_token=a%20b");
    }

    #[test]
    fn formulaire_identifiants_dans_le_corps_ou_non() {
        let g = grant(TokenPlacement::Header, "");
        assert_eq!(
            form(&g, false),
            [
                ("grant_type".to_owned(), "client_credentials".to_owned()),
                ("scope".to_owned(), "orders:read".to_owned()),
            ]
        );
        assert_eq!(form(&g, true).len(), 4);
    }

    #[test]
    fn au2_adresse_de_retour_sur_le_poste() {
        assert_eq!(
            callback_of("").unwrap(),
            Callback {
                port: 0,
                path: "/callback".into()
            }
        );
        assert_eq!(
            callback_of("http://localhost:53682/retour").unwrap().port,
            53682
        );
        assert!(callback_of("https://app.boutique.dev/callback").is_err());
        assert!(callback_of("http://exemple.fr/callback").is_err());
    }

    #[test]
    fn au2_pkce_et_page_de_connexion() {
        // RFC 7636, annexe B.
        assert_eq!(
            pkce_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
        let (verifier, challenge) = pkce_pair();
        assert_eq!(verifier.len(), 43);
        assert_eq!(pkce_challenge(&verifier), challenge);

        let mut g = grant(TokenPlacement::Header, "Authorization");
        g.scope = "openid profile".into();
        let url = authorization_request(
            "https://auth.test/authorize?prompt=login",
            &g,
            "http://127.0.0.1:5000/callback",
            "xyz",
            Some("abc"),
        );
        assert_eq!(
            url,
            "https://auth.test/authorize?prompt=login&response_type=code&client_id=boutique&redirect_uri=http%3A%2F%2F127.0.0.1%3A5000%2Fcallback&state=xyz&scope=openid%20profile&code_challenge=abc&code_challenge_method=S256"
        );
    }

    #[test]
    fn au2_retour_du_navigateur() {
        assert_eq!(
            parse_return("/callback?code=c0de&state=xyz", "/callback"),
            Some(Returned::Code {
                code: "c0de".into(),
                state: "xyz".into()
            })
        );
        assert_eq!(parse_return("/favicon.ico", "/callback"), None);
        assert_eq!(
            parse_return(
                "/callback?error=access_denied&error_description=Refus%C3%A9",
                "/callback"
            ),
            Some(Returned::Refused("access_denied : Refusé".into()))
        );
        assert_eq!(
            code_form("c0de", "http://127.0.0.1:1/callback", Some("v")).last(),
            Some(&("code_verifier".to_owned(), "v".to_owned()))
        );
        let token = parse_response(200, r#"{"access_token":"a","refresh_token":"r"}"#, 0).unwrap();
        assert_eq!(token.refresh_token.as_deref(), Some("r"));
    }
}
