//! WS-Security (V5 lot B, 3.4-c) : en-tête `wsse:Security` ajouté à l'enveloppe au dernier
//! moment, valeurs déjà résolues (R7) ; jeton d'identité (UsernameToken, mot de passe en clair ou
//! condensé), horodatage, signature XML (R8 : c14n exclusif, RSA-SHA256 ou ECDSA-SHA256,
//! références au `Body` et au `Timestamp`, clé du certificat client de l'environnement).
//!
//! Pur : l'heure, le nonce et l'aléa de la signature sont fournis par l'appelant (`Context`).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use ring::digest;
use ring::rand::SystemRandom;
use ring::signature::{
    ECDSA_P256_SHA256_FIXED_SIGNING, ECDSA_P384_SHA384_FIXED_SIGNING, EcdsaKeyPair,
    RSA_PKCS1_SHA256, RsaKeyPair,
};

use crate::network::client_cert::ClientIdentity;
use crate::request::model::WsSecurity;
use crate::xml::{self, Element, Node, c14n};

/// WS-Security 1.0 (OASIS) : extension de sécurité.
pub const WSSE_NS: &str =
    "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd";
/// WS-Security 1.0 : utilitaires (`wsu:Id`, `wsu:Timestamp`).
pub const WSU_NS: &str =
    "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd";
const PASSWORD_TEXT: &str = "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordText";
const PASSWORD_DIGEST: &str = "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest";
const BASE64_BINARY: &str = "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary";
const X509V3: &str =
    "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-x509-token-profile-1.0#X509v3";
/// Signature XML.
pub const DS_NS: &str = "http://www.w3.org/2000/09/xmldsig#";
const EXC_C14N: &str = "http://www.w3.org/2001/10/xml-exc-c14n#";
const SHA256: &str = "http://www.w3.org/2001/04/xmlenc#sha256";
const RSA_SHA256: &str = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
const ECDSA_SHA256: &str = "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256";
const ECDSA_SHA384: &str = "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha384";

/// Identifiants des éléments signés.
const BODY_ID: &str = "Body-1";
const TIMESTAMP_ID: &str = "TS-1";
const TOKEN_ID: &str = "X509-1";

/// WS-Security d'un envoi : options de la requête, identifiants résolus.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WsseGrant {
    pub options: WsSecurity,
    pub username: String,
    pub password: String,
}

/// Ce qui varie d'un envoi à l'autre.
pub struct Context<'a> {
    /// Heure de l'envoi, en millisecondes depuis l'époque.
    pub now_ms: i64,
    /// Nonce du jeton d'identité (16 octets tirés).
    pub nonce: [u8; 16],
    /// Certificat client de l'environnement pour l'hôte (R8) ; requis pour signer.
    pub identity: Option<&'a ClientIdentity>,
}

fn element(name: &str, attributes: &[(&str, &str)], children: Vec<Node>) -> Element {
    Element {
        name: name.to_owned(),
        attributes: attributes
            .iter()
            .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
            .collect(),
        children,
    }
}

fn text_element(name: &str, attributes: &[(&str, &str)], text: &str) -> Node {
    Node::Element(element(name, attributes, vec![Node::Text(text.to_owned())]))
}

/// Mot de passe condensé : Base64(SHA-1(nonce + créé + mot de passe)).
pub fn password_digest(nonce: &[u8], created: &str, password: &str) -> String {
    let mut data = nonce.to_vec();
    data.extend_from_slice(created.as_bytes());
    data.extend_from_slice(password.as_bytes());
    STANDARD.encode(digest::digest(&digest::SHA1_FOR_LEGACY_USE_ONLY, &data))
}

fn username_token(grant: &WsseGrant, context: &Context<'_>, created: &str) -> Node {
    let mut children = vec![text_element("wsse:Username", &[], &grant.username)];
    if grant.options.digest {
        let nonce = STANDARD.encode(context.nonce);
        children.push(text_element(
            "wsse:Password",
            &[("Type", PASSWORD_DIGEST)],
            &password_digest(&context.nonce, created, &grant.password),
        ));
        children.push(text_element(
            "wsse:Nonce",
            &[("EncodingType", BASE64_BINARY)],
            &nonce,
        ));
        children.push(text_element("wsu:Created", &[], created));
    } else {
        children.push(text_element(
            "wsse:Password",
            &[("Type", PASSWORD_TEXT)],
            &grant.password,
        ));
    }
    Node::Element(element("wsse:UsernameToken", &[], children))
}

fn timestamp(created: &str, expires: &str) -> Element {
    element(
        "wsu:Timestamp",
        &[("wsu:Id", TIMESTAMP_ID)],
        vec![
            text_element("wsu:Created", &[], created),
            text_element("wsu:Expires", &[], expires),
        ],
    )
}

/// Clé de signature : algorithme XML et signature d'un message.
enum Signer {
    Rsa(RsaKeyPair),
    Ecdsa(EcdsaKeyPair, &'static str),
}

impl Signer {
    fn from_pkcs8(key: &[u8]) -> Result<Self, String> {
        if let Ok(pair) = RsaKeyPair::from_pkcs8(key) {
            return Ok(Self::Rsa(pair));
        }
        let rng = SystemRandom::new();
        if let Ok(pair) = EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, key, &rng) {
            return Ok(Self::Ecdsa(pair, ECDSA_SHA256));
        }
        if let Ok(pair) = EcdsaKeyPair::from_pkcs8(&ECDSA_P384_SHA384_FIXED_SIGNING, key, &rng) {
            return Ok(Self::Ecdsa(pair, ECDSA_SHA384));
        }
        Err("la clé du certificat client n'est ni RSA ni ECDSA P-256 / P-384".to_owned())
    }

    fn algorithm(&self) -> &'static str {
        match self {
            Self::Rsa(_) => RSA_SHA256,
            Self::Ecdsa(_, algorithm) => algorithm,
        }
    }

    fn sign(&self, message: &[u8]) -> Result<Vec<u8>, String> {
        let rng = SystemRandom::new();
        match self {
            Self::Rsa(pair) => {
                let mut signature = vec![0; pair.public().modulus_len()];
                pair.sign(&RSA_PKCS1_SHA256, &rng, message, &mut signature)
                    .map_err(|_| "la signature RSA a échoué".to_owned())?;
                Ok(signature)
            }
            Self::Ecdsa(pair, _) => pair
                .sign(&rng, message)
                .map(|s| s.as_ref().to_vec())
                .map_err(|_| "la signature ECDSA a échoué".to_owned()),
        }
    }
}

fn reference(id: &str, digest_value: &str) -> Node {
    Node::Element(element(
        "ds:Reference",
        &[("URI", &format!("#{id}"))],
        vec![
            Node::Element(element(
                "ds:Transforms",
                &[],
                vec![Node::Element(element(
                    "ds:Transform",
                    &[("Algorithm", EXC_C14N)],
                    Vec::new(),
                ))],
            )),
            Node::Element(element(
                "ds:DigestMethod",
                &[("Algorithm", SHA256)],
                Vec::new(),
            )),
            text_element("ds:DigestValue", &[], digest_value),
        ],
    ))
}

fn sha256_base64(text: &str) -> String {
    STANDARD.encode(digest::digest(&digest::SHA256, text.as_bytes()))
}

fn fail(reason: &str) -> String {
    format!("WS-Security : {reason}. Rien n'a été envoyé.")
}

/// Ajoute l'en-tête `wsse:Security` à l'enveloppe (R7, R8) ; un `wsse:Security` déjà écrit est
/// remplacé. Rend l'enveloppe à envoyer.
pub fn apply(envelope: &str, grant: &WsseGrant, context: &Context<'_>) -> Result<String, String> {
    let options = &grant.options;
    let mut document = xml::parse(envelope)
        .map_err(|error| fail(&format!("l'enveloppe n'est pas du XML lisible ({error})")))?;
    let soap_prefix = document.root.prefix().map(str::to_owned);
    let created = crate::request::dynamic::iso(context.now_ms);
    let expires =
        crate::request::dynamic::iso(context.now_ms + i64::from(options.ttl.max(1)) * 1000);

    let signer = if options.sign {
        let identity = context.identity.ok_or_else(|| {
            fail("la signature demande le certificat client de l'environnement, et aucun n'est présenté à ce serveur (page des environnements, « Certificat client »)")
        })?;
        let certificate = identity
            .chain
            .first()
            .ok_or_else(|| fail("le certificat client est vide"))?;
        Some((
            Signer::from_pkcs8(&identity.key).map_err(|e| fail(&e))?,
            certificate.clone(),
        ))
    } else {
        None
    };

    // Corps signé : il porte son identifiant.
    if signer.is_some() {
        let body = document
            .root
            .child_mut("Body")
            .ok_or_else(|| fail("l'enveloppe n'a pas de Body"))?;
        body.attributes
            .retain(|(key, _)| key != "xmlns:wsu" && key != "wsu:Id");
        body.attributes
            .push(("xmlns:wsu".to_owned(), WSU_NS.to_owned()));
        body.attributes
            .push(("wsu:Id".to_owned(), BODY_ID.to_owned()));
    }

    let mut security = element(
        "wsse:Security",
        &[("xmlns:wsse", WSSE_NS), ("xmlns:wsu", WSU_NS)],
        Vec::new(),
    );
    let must = match &soap_prefix {
        Some(prefix) => format!("{prefix}:mustUnderstand"),
        None => "mustUnderstand".to_owned(),
    };
    security.attributes.push((must, "1".to_owned()));
    if options.timestamp || signer.is_some() {
        security
            .children
            .push(Node::Element(timestamp(&created, &expires)));
    }
    if let Some((_, certificate)) = &signer {
        security.children.push(text_element(
            "wsse:BinarySecurityToken",
            &[
                ("EncodingType", BASE64_BINARY),
                ("ValueType", X509V3),
                ("wsu:Id", TOKEN_ID),
            ],
            &STANDARD.encode(certificate),
        ));
    }
    if options.username_token {
        security
            .children
            .push(username_token(grant, context, &created));
    }

    // Place dans l'en-tête, avant de calculer les formes canoniques (espaces de noms hérités).
    {
        let header = super::envelope::header_of(&mut document.root);
        header
            .children
            .retain(|node| !matches!(node, Node::Element(e) if e.local_name() == "Security"));
        header.children.push(Node::Element(security));
    }

    if let Some((signer, _)) = &signer {
        let root = document.root.clone();
        let body = root
            .child("Body")
            .ok_or_else(|| fail("l'enveloppe n'a pas de Body"))?;
        let header = root
            .child("Header")
            .ok_or_else(|| fail("l'en-tête SOAP manque"))?;
        let security = header
            .child("Security")
            .ok_or_else(|| fail("l'en-tête de sécurité manque"))?;
        let stamp = security
            .child("Timestamp")
            .ok_or_else(|| fail("l'horodatage manque"))?;
        let body_digest = sha256_base64(&c14n::exclusive(body, &[&root]));
        let stamp_digest = sha256_base64(&c14n::exclusive(stamp, &[&root, header, security]));

        let signed_info = element(
            "ds:SignedInfo",
            &[],
            vec![
                Node::Element(element(
                    "ds:CanonicalizationMethod",
                    &[("Algorithm", EXC_C14N)],
                    Vec::new(),
                )),
                Node::Element(element(
                    "ds:SignatureMethod",
                    &[("Algorithm", signer.algorithm())],
                    Vec::new(),
                )),
                reference(BODY_ID, &body_digest),
                reference(TIMESTAMP_ID, &stamp_digest),
            ],
        );
        let signature_shell = element("ds:Signature", &[("xmlns:ds", DS_NS)], Vec::new());
        let canonical = c14n::exclusive(&signed_info, &[&root, header, security, &signature_shell]);
        let value = STANDARD.encode(signer.sign(canonical.as_bytes()).map_err(|e| fail(&e))?);
        let key_info = element(
            "ds:KeyInfo",
            &[],
            vec![Node::Element(element(
                "wsse:SecurityTokenReference",
                &[],
                vec![Node::Element(element(
                    "wsse:Reference",
                    &[("URI", &format!("#{TOKEN_ID}")), ("ValueType", X509V3)],
                    Vec::new(),
                ))],
            ))],
        );
        let mut signature = signature_shell;
        signature.children = vec![
            Node::Element(signed_info),
            text_element("ds:SignatureValue", &[], &value),
            Node::Element(key_info),
        ];
        let header = super::envelope::header_of(&mut document.root);
        if let Some(security) = header.child_mut("Security") {
            security.children.push(Node::Element(signature));
        }
    }
    Ok(document.to_xml())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::network::testcert::Key;
    use ring::signature::{ECDSA_P256_SHA256_FIXED, UnparsedPublicKey};

    const ENVELOPE: &str = "<soap:Envelope xmlns:soap=\"http://schemas.xmlsoap.org/soap/envelope/\">\n  <soap:Header/>\n  <soap:Body>\n    <CheckCredit xmlns=\"urn:exemple:scoring\"><customerId>c-42</customerId></CheckCredit>\n  </soap:Body>\n</soap:Envelope>\n";
    /// 2026-11-07T11:42:05Z.
    const NOW: i64 = 1_794_051_725_000;

    fn grant(options: WsSecurity) -> WsseGrant {
        WsseGrant {
            options,
            username: "agence".to_owned(),
            password: "s3cret".to_owned(),
        }
    }

    fn context(identity: Option<&ClientIdentity>) -> Context<'_> {
        Context {
            now_ms: NOW,
            nonce: [7; 16],
            identity,
        }
    }

    #[test]
    fn ws1_jeton_condense_et_horodatage() {
        let out = apply(ENVELOPE, &grant(WsSecurity::default()), &context(None)).unwrap();
        let created = crate::request::dynamic::iso(NOW);
        assert!(out.contains("<wsse:Username>agence</wsse:Username>"));
        assert!(out.contains(&password_digest(&[7; 16], &created, "s3cret")));
        assert!(
            !out.contains("s3cret"),
            "mot de passe condensé, jamais en clair"
        );
        assert!(out.contains(&format!("<wsu:Created>{created}</wsu:Created>")));
        assert!(out.contains(&format!(
            "<wsu:Expires>{}</wsu:Expires>",
            crate::request::dynamic::iso(NOW + 300_000)
        )));
        assert!(out.contains("soap:mustUnderstand=\"1\""));
        // Vecteur du profil UsernameToken : SHA-1 sur nonce + créé + mot de passe.
        assert_eq!(
            password_digest(b"nonce", "2026-01-01T00:00:00Z", "p"),
            STANDARD.encode(digest::digest(
                &digest::SHA1_FOR_LEGACY_USE_ONLY,
                b"nonce2026-01-01T00:00:00Zp"
            ))
        );
    }

    #[test]
    fn ws1_mot_de_passe_en_clair_sans_horodatage_et_securite_remplacee() {
        let options = WsSecurity {
            digest: false,
            timestamp: false,
            ..WsSecurity::default()
        };
        let first = apply(ENVELOPE, &grant(options.clone()), &context(None)).unwrap();
        assert!(first.contains("#PasswordText\">s3cret</wsse:Password>"));
        assert!(!first.contains("Timestamp"));
        // Rejouée sur sa propre sortie : un seul en-tête de sécurité.
        let again = apply(&first, &grant(options), &context(None)).unwrap();
        assert_eq!(again.matches("<wsse:Security").count(), 1);
    }

    #[test]
    fn r8_signature_sans_certificat_refusee() {
        let options = WsSecurity {
            sign: true,
            ..WsSecurity::default()
        };
        let error = apply(ENVELOPE, &grant(options), &context(None)).unwrap_err();
        assert!(error.contains("certificat client"), "{error}");
    }

    #[test]
    fn r8_signature_verifiable_du_corps_et_de_l_horodatage() {
        let key = Key::generate();
        let identity = ClientIdentity {
            fingerprint: "f".to_owned(),
            chain: vec![vec![0x30, 0x03, 0x02, 0x01, 0x01]],
            key: key.pkcs8.clone(),
            domains: Vec::new(),
        };
        let options = WsSecurity {
            sign: true,
            ..WsSecurity::default()
        };
        let out = apply(ENVELOPE, &grant(options), &context(Some(&identity))).unwrap();

        // Vérification comme un serveur : relire, recalculer les condensés et la signature.
        let document = xml::parse(&out).unwrap();
        let root = &document.root;
        let header = root.child("Header").unwrap();
        let security = header.child("Security").unwrap();
        let signature = security.child("Signature").unwrap();
        let info = signature.child("SignedInfo").unwrap();
        let body = root.child("Body").unwrap();
        assert_eq!(body.attribute("wsu:Id"), Some(BODY_ID));
        let stamp = security.child("Timestamp").unwrap();
        let digests: Vec<String> = info
            .elements()
            .filter(|e| e.local_name() == "Reference")
            .map(|r| r.child("DigestValue").unwrap().text())
            .collect();
        assert_eq!(
            digests,
            [
                sha256_base64(&c14n::exclusive(body, &[root])),
                sha256_base64(&c14n::exclusive(stamp, &[root, header, security])),
            ]
        );
        let canonical = c14n::exclusive(info, &[root, header, security, signature]);
        assert!(canonical.starts_with(&format!("<ds:SignedInfo xmlns:ds=\"{DS_NS}\">")));
        let value = STANDARD
            .decode(signature.child("SignatureValue").unwrap().text())
            .unwrap();
        let public = UnparsedPublicKey::new(
            &ECDSA_P256_SHA256_FIXED,
            ring::signature::KeyPair::public_key(&key.pair).as_ref(),
        );
        public.verify(canonical.as_bytes(), &value).unwrap();
        assert!(
            info.child("SignatureMethod")
                .unwrap()
                .attribute("Algorithm")
                .unwrap()
                .ends_with("ecdsa-sha256")
        );
        // Un corps modifié ne correspond plus au condensé.
        let tampered = out.replace("c-42", "c-43");
        let document = xml::parse(&tampered).unwrap();
        let body = document.root.child("Body").unwrap();
        assert_ne!(
            sha256_base64(&c14n::exclusive(body, &[&document.root])),
            digests[0]
        );
    }

    /// Vérification par un outil tiers : `ARNOD_WSSE_SORTIE=<dossier> cargo test … xmlsec`
    /// écrit `signe.xml` et `cert.pem`, puis
    /// `xmlsec1 --verify --id-attr:Id Body --id-attr:Id Timestamp --pubkey-cert-pem cert.pem signe.xml`.
    #[test]
    fn xmlsec_enveloppe_signee_pour_un_outil_tiers() {
        use crate::network::testcert::{Spec, certificate};
        let Some(dir) = std::env::var_os("ARNOD_WSSE_SORTIE") else {
            return;
        };
        let key = Key::generate();
        let der = certificate(&Spec::server("scoring.exemple.test"), &key, None);
        let identity = ClientIdentity {
            fingerprint: "f".to_owned(),
            chain: vec![der.clone()],
            key: key.pkcs8.clone(),
            domains: Vec::new(),
        };
        let options = WsSecurity {
            sign: true,
            ..WsSecurity::default()
        };
        let out = apply(ENVELOPE, &grant(options), &context(Some(&identity))).unwrap();
        let dir = std::path::PathBuf::from(dir);
        std::fs::write(dir.join("signe.xml"), out).unwrap();
        let pem = STANDARD
            .encode(&der)
            .as_bytes()
            .chunks(64)
            .map(|c| String::from_utf8_lossy(c).into_owned())
            .collect::<Vec<_>>()
            .join("\n");
        std::fs::write(
            dir.join("cert.pem"),
            format!("-----BEGIN CERTIFICATE-----\n{pem}\n-----END CERTIFICATE-----\n"),
        )
        .unwrap();
    }
}
