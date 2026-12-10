//! V3 lot D (AU3) : authentification Windows NTLM (NTLMv2, MS-NLMP), réponse au défi 401.
//!
//! Trois messages sur la même connexion : négociation (type 1) envoyée avec la requête, défi
//! (type 2) lu dans `WWW-Authenticate: NTLM …` d'une réponse 401, authentification (type 3)
//! renvoyée avec la requête. MD4, MD5 et HMAC-MD5 sont écrits ici (aucune crate ajoutée) ;
//! ils ne servent qu'au calcul NTLMv2.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;

const SIGNATURE: &[u8; 8] = b"NTLMSSP\0";
const NEGOTIATE_UNICODE: u32 = 0x0000_0001;
const REQUEST_TARGET: u32 = 0x0000_0004;
const NEGOTIATE_NTLM: u32 = 0x0000_0200;
const ALWAYS_SIGN: u32 = 0x0000_8000;
const EXTENDED_SESSION_SECURITY: u32 = 0x0008_0000;
const NEGOTIATE_128: u32 = 0x2000_0000;
const NEGOTIATE_56: u32 = 0x8000_0000;
const FLAGS: u32 = NEGOTIATE_UNICODE
    | REQUEST_TARGET
    | NEGOTIATE_NTLM
    | ALWAYS_SIGN
    | EXTENDED_SESSION_SECURITY
    | NEGOTIATE_128
    | NEGOTIATE_56;
/// Identifiant `MsvAvTimestamp` des informations de la cible.
const AV_TIMESTAMP: u16 = 7;
/// Secondes entre 1601 (FILETIME) et 1970.
const EPOCH_1601: u64 = 11_644_473_600;

/// Identifiants résolus d'une authentification NTLM.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NtlmGrant {
    pub username: String,
    pub password: String,
    pub domain: String,
}

impl NtlmGrant {
    /// Utilisateur et domaine : `DOMAINE\utilisateur` dans le nom l'emporte sur le domaine.
    fn identity(&self) -> (String, String) {
        match self.username.split_once('\\') {
            Some((domain, user)) => (user.to_owned(), domain.to_owned()),
            None => (self.username.clone(), self.domain.clone()),
        }
    }
}

/// En-tête `Authorization` du message de négociation (type 1).
pub fn negotiate() -> String {
    let mut message = Vec::with_capacity(32);
    message.extend_from_slice(SIGNATURE);
    message.extend_from_slice(&1u32.to_le_bytes());
    message.extend_from_slice(&FLAGS.to_le_bytes());
    // Domaine et poste vides, à la fin du message.
    for _ in 0..2 {
        message.extend_from_slice(&0u16.to_le_bytes());
        message.extend_from_slice(&0u16.to_le_bytes());
        message.extend_from_slice(&32u32.to_le_bytes());
    }
    format!("NTLM {}", STANDARD.encode(message))
}

/// Défi du serveur (type 2).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Challenge {
    pub flags: u32,
    pub server_challenge: [u8; 8],
    pub target_info: Vec<u8>,
}

/// Défi lu dans les en-têtes `WWW-Authenticate` d'une réponse 401.
pub fn challenge_of(headers: &[(String, String)]) -> Option<Challenge> {
    headers
        .iter()
        .filter(|(name, _)| name.eq_ignore_ascii_case("www-authenticate"))
        .flat_map(|(_, value)| value.split(','))
        .find_map(|value| {
            let value = value.trim();
            let encoded = value
                .get(..5)
                .filter(|p| p.eq_ignore_ascii_case("ntlm "))
                .map(|_| value[5..].trim())?;
            parse_challenge(&STANDARD.decode(encoded).ok()?)
        })
}

/// Le serveur propose-t-il NTLM (`WWW-Authenticate: NTLM`) ?
pub fn offered(headers: &[(String, String)]) -> bool {
    headers
        .iter()
        .filter(|(name, _)| name.eq_ignore_ascii_case("www-authenticate"))
        .flat_map(|(_, value)| value.split(','))
        .any(|value| {
            let value = value.trim();
            value.eq_ignore_ascii_case("ntlm")
                || value
                    .get(..5)
                    .is_some_and(|p| p.eq_ignore_ascii_case("ntlm "))
        })
}

fn parse_challenge(bytes: &[u8]) -> Option<Challenge> {
    if bytes.get(..8)? != SIGNATURE || u32_at(bytes, 8)? != 2 {
        return None;
    }
    let flags = u32_at(bytes, 20)?;
    let server_challenge: [u8; 8] = bytes.get(24..32)?.try_into().ok()?;
    let target_info = match (u16_at(bytes, 40), u32_at(bytes, 44)) {
        (Some(len), Some(offset)) if len > 0 => bytes
            .get(offset as usize..offset as usize + len as usize)?
            .to_vec(),
        _ => Vec::new(),
    };
    Some(Challenge {
        flags,
        server_challenge,
        target_info,
    })
}

fn u16_at(bytes: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_le_bytes(bytes.get(at..at + 2)?.try_into().ok()?))
}

fn u32_at(bytes: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?))
}

/// Horodatage donné par le serveur (`MsvAvTimestamp`), s'il y en a un.
fn server_timestamp(target_info: &[u8]) -> Option<[u8; 8]> {
    let mut at = 0;
    while let (Some(id), Some(len)) = (u16_at(target_info, at), u16_at(target_info, at + 2)) {
        let value = target_info.get(at + 4..at + 4 + len as usize)?;
        match id {
            0 => return None,
            AV_TIMESTAMP => return value.try_into().ok(),
            _ => at += 4 + len as usize,
        }
    }
    None
}

/// FILETIME de maintenant (centaines de nanosecondes depuis 1601).
fn now_filetime() -> [u8; 8] {
    let since = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let ticks = (since.as_secs() + EPOCH_1601) * 10_000_000 + u64::from(since.subsec_nanos()) / 100;
    ticks.to_le_bytes()
}

fn client_challenge() -> [u8; 8] {
    let mut bytes = [0u8; 8];
    let random = uuid::Uuid::new_v4();
    bytes.copy_from_slice(&random.as_bytes()[..8]);
    bytes
}

/// En-tête `Authorization` du message d'authentification (type 3) qui répond à `challenge`.
pub fn authenticate(grant: &NtlmGrant, challenge: &Challenge) -> String {
    let server_time = server_timestamp(&challenge.target_info);
    let time = server_time.unwrap_or_else(now_filetime);
    let message = authenticate_with(
        grant,
        challenge,
        time,
        client_challenge(),
        server_time.is_some(),
    );
    format!("NTLM {}", STANDARD.encode(message))
}

/// Message de type 3, horodatage et défi du client fournis (testable).
fn authenticate_with(
    grant: &NtlmGrant,
    challenge: &Challenge,
    time: [u8; 8],
    client: [u8; 8],
    server_time: bool,
) -> Vec<u8> {
    let (user, domain) = grant.identity();
    let (nt, lm) = responses(&user, &domain, &grant.password, challenge, time, client);
    // Avec l'horodatage du serveur, la réponse LMv2 est remplie de zéros (MS-NLMP 3.1.5.1.2).
    let lm = if server_time { vec![0u8; 24] } else { lm };
    let unicode = challenge.flags & NEGOTIATE_UNICODE != 0 || challenge.flags == 0;
    let text = |s: &str| {
        if unicode {
            utf16le(s)
        } else {
            s.as_bytes().to_vec()
        }
    };
    let fields: [Vec<u8>; 5] = [lm, nt, text(&domain), text(&user), Vec::new()];
    // Ordre des champs dans l'en-tête : LM, NT, domaine, utilisateur, poste, clé de session.
    let mut header = Vec::with_capacity(64);
    header.extend_from_slice(SIGNATURE);
    header.extend_from_slice(&3u32.to_le_bytes());
    let mut payload = Vec::new();
    let mut offset = 64u32;
    let mut buffer = |header: &mut Vec<u8>, bytes: &[u8]| {
        let len = bytes.len() as u16;
        header.extend_from_slice(&len.to_le_bytes());
        header.extend_from_slice(&len.to_le_bytes());
        header.extend_from_slice(&offset.to_le_bytes());
        payload.extend_from_slice(bytes);
        offset += u32::from(len);
    };
    for field in &fields {
        buffer(&mut header, field);
    }
    buffer(&mut header, &[]);
    let flags = if unicode {
        FLAGS
    } else {
        FLAGS & !NEGOTIATE_UNICODE
    };
    header.extend_from_slice(&flags.to_le_bytes());
    header.extend_from_slice(&payload);
    header
}

/// Réponses NTLMv2 et LMv2 (MS-NLMP 3.3.2).
fn responses(
    user: &str,
    domain: &str,
    password: &str,
    challenge: &Challenge,
    time: [u8; 8],
    client: [u8; 8],
) -> (Vec<u8>, Vec<u8>) {
    let key = ntowf_v2(user, domain, password);
    let mut temp = vec![1, 1, 0, 0, 0, 0, 0, 0];
    temp.extend_from_slice(&time);
    temp.extend_from_slice(&client);
    temp.extend_from_slice(&[0; 4]);
    temp.extend_from_slice(&challenge.target_info);
    temp.extend_from_slice(&[0; 4]);
    let mut signed = challenge.server_challenge.to_vec();
    signed.extend_from_slice(&temp);
    let mut nt = hmac_md5(&key, &signed).to_vec();
    nt.extend_from_slice(&temp);
    let mut lm_signed = challenge.server_challenge.to_vec();
    lm_signed.extend_from_slice(&client);
    let mut lm = hmac_md5(&key, &lm_signed).to_vec();
    lm.extend_from_slice(&client);
    (nt, lm)
}

fn ntowf_v2(user: &str, domain: &str, password: &str) -> [u8; 16] {
    let hash = md4(&utf16le(password));
    hmac_md5(&hash, &utf16le(&format!("{}{domain}", user.to_uppercase())))
}

fn utf16le(text: &str) -> Vec<u8> {
    text.encode_utf16().flat_map(u16::to_le_bytes).collect()
}

/// HMAC-MD5 (RFC 2104).
fn hmac_md5(key: &[u8], data: &[u8]) -> [u8; 16] {
    let mut block = [0u8; 64];
    if key.len() > 64 {
        block[..16].copy_from_slice(&md5(key));
    } else {
        block[..key.len()].copy_from_slice(key);
    }
    let mut inner: Vec<u8> = block.iter().map(|b| b ^ 0x36).collect();
    inner.extend_from_slice(data);
    let mut outer: Vec<u8> = block.iter().map(|b| b ^ 0x5c).collect();
    outer.extend_from_slice(&md5(&inner));
    md5(&outer)
}

/// Message complété en blocs de 64 octets, longueur en bits à la fin (MD4 et MD5).
fn padded(message: &[u8]) -> Vec<u8> {
    let mut data = message.to_vec();
    data.push(0x80);
    while data.len() % 64 != 56 {
        data.push(0);
    }
    data.extend_from_slice(&((message.len() as u64).wrapping_mul(8)).to_le_bytes());
    data
}

fn words(chunk: &[u8]) -> [u32; 16] {
    let mut x = [0u32; 16];
    for (i, word) in x.iter_mut().enumerate() {
        *word = u32::from_le_bytes([
            chunk[i * 4],
            chunk[i * 4 + 1],
            chunk[i * 4 + 2],
            chunk[i * 4 + 3],
        ]);
    }
    x
}

fn digest(state: [u32; 4]) -> [u8; 16] {
    let mut out = [0u8; 16];
    for (i, word) in state.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&word.to_le_bytes());
    }
    out
}

const INIT: [u32; 4] = [0x6745_2301, 0xefcd_ab89, 0x98ba_dcfe, 0x1032_5476];

/// MD4 (RFC 1320).
fn md4(message: &[u8]) -> [u8; 16] {
    let mut state = INIT;
    for chunk in padded(message).chunks(64) {
        let x = words(chunk);
        let [mut a, mut b, mut c, mut d] = state;
        let f = |x: u32, y: u32, z: u32| (x & y) | (!x & z);
        let g = |x: u32, y: u32, z: u32| (x & y) | (x & z) | (y & z);
        let h = |x: u32, y: u32, z: u32| x ^ y ^ z;
        for &i in &[0usize, 4, 8, 12] {
            a = a.wrapping_add(f(b, c, d)).wrapping_add(x[i]).rotate_left(3);
            d = d
                .wrapping_add(f(a, b, c))
                .wrapping_add(x[i + 1])
                .rotate_left(7);
            c = c
                .wrapping_add(f(d, a, b))
                .wrapping_add(x[i + 2])
                .rotate_left(11);
            b = b
                .wrapping_add(f(c, d, a))
                .wrapping_add(x[i + 3])
                .rotate_left(19);
        }
        for i in 0..4 {
            let k = 0x5a82_7999u32;
            a = a
                .wrapping_add(g(b, c, d))
                .wrapping_add(x[i])
                .wrapping_add(k)
                .rotate_left(3);
            d = d
                .wrapping_add(g(a, b, c))
                .wrapping_add(x[i + 4])
                .wrapping_add(k)
                .rotate_left(5);
            c = c
                .wrapping_add(g(d, a, b))
                .wrapping_add(x[i + 8])
                .wrapping_add(k)
                .rotate_left(9);
            b = b
                .wrapping_add(g(c, d, a))
                .wrapping_add(x[i + 12])
                .wrapping_add(k)
                .rotate_left(13);
        }
        for &i in &[0usize, 2, 1, 3] {
            let k = 0x6ed9_eba1u32;
            a = a
                .wrapping_add(h(b, c, d))
                .wrapping_add(x[i])
                .wrapping_add(k)
                .rotate_left(3);
            d = d
                .wrapping_add(h(a, b, c))
                .wrapping_add(x[i + 8])
                .wrapping_add(k)
                .rotate_left(9);
            c = c
                .wrapping_add(h(d, a, b))
                .wrapping_add(x[i + 4])
                .wrapping_add(k)
                .rotate_left(11);
            b = b
                .wrapping_add(h(c, d, a))
                .wrapping_add(x[i + 12])
                .wrapping_add(k)
                .rotate_left(15);
        }
        state = [
            state[0].wrapping_add(a),
            state[1].wrapping_add(b),
            state[2].wrapping_add(c),
            state[3].wrapping_add(d),
        ];
    }
    digest(state)
}

/// MD5 (RFC 1321).
fn md5(message: &[u8]) -> [u8; 16] {
    const S: [u32; 64] = [
        7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5,
        9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10,
        15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    let k: Vec<u32> = (0..64)
        .map(|i| ((f64::from(i + 1)).sin().abs() * 4_294_967_296.0) as u32)
        .collect();
    let mut state = INIT;
    for chunk in padded(message).chunks(64) {
        let m = words(chunk);
        let [mut a, mut b, mut c, mut d] = state;
        for i in 0..64 {
            let (f, g) = match i / 16 {
                0 => ((b & c) | (!b & d), i),
                1 => ((d & b) | (!d & c), (5 * i + 1) % 16),
                2 => (b ^ c ^ d, (3 * i + 5) % 16),
                _ => (c ^ (b | !d), (7 * i) % 16),
            };
            let rotated = a
                .wrapping_add(f)
                .wrapping_add(k[i])
                .wrapping_add(m[g])
                .rotate_left(S[i]);
            a = d;
            d = c;
            c = b;
            b = b.wrapping_add(rotated);
        }
        state = [
            state[0].wrapping_add(a),
            state[1].wrapping_add(b),
            state[2].wrapping_add(c),
            state[3].wrapping_add(d),
        ];
    }
    digest(state)
}

/// Côté serveur, pour les tests : vérifie le message de type 3 `encoded` (base64) contre le
/// défi `server_challenge` et le mot de passe ; rend « DOMAINE\\utilisateur » s'il est juste.
#[cfg(test)]
pub(crate) fn verify(encoded: &str, server_challenge: [u8; 8], password: &str) -> Option<String> {
    let bytes = STANDARD.decode(encoded).ok()?;
    if bytes.get(..8)? != SIGNATURE || u32_at(&bytes, 8)? != 3 {
        return None;
    }
    let field = |at: usize| {
        let len = u16_at(&bytes, at)? as usize;
        let offset = u32_at(&bytes, at + 4)? as usize;
        bytes.get(offset..offset + len).map(<[u8]>::to_vec)
    };
    let text = |raw: Vec<u8>| {
        let units: Vec<u16> = raw
            .chunks(2)
            .map(|c| u16::from_le_bytes([c[0], *c.get(1).unwrap_or(&0)]))
            .collect();
        String::from_utf16_lossy(&units)
    };
    let nt = field(20)?;
    let domain = text(field(28)?);
    let user = text(field(36)?);
    let key = ntowf_v2(&user, &domain, password);
    let mut signed = server_challenge.to_vec();
    signed.extend_from_slice(nt.get(16..)?);
    (hmac_md5(&key, &signed) == nt.get(..16)?).then(|| format!("{domain}\\{user}"))
}

/// Côté serveur, pour les tests : message de type 2 en base64.
#[cfg(test)]
pub(crate) fn test_challenge(server_challenge: [u8; 8]) -> String {
    let mut info = Vec::new();
    for (id, value) in [(2u16, "BOUTIQUE"), (1, "SRV")] {
        let value = utf16le(value);
        info.extend_from_slice(&id.to_le_bytes());
        info.extend_from_slice(&(value.len() as u16).to_le_bytes());
        info.extend_from_slice(&value);
    }
    info.extend_from_slice(&[0; 4]);
    let mut type2 = SIGNATURE.to_vec();
    type2.extend_from_slice(&2u32.to_le_bytes());
    type2.extend_from_slice(&[0; 8]);
    type2.extend_from_slice(&(FLAGS | 0x0080_0000).to_le_bytes());
    type2.extend_from_slice(&server_challenge);
    type2.extend_from_slice(&[0; 8]);
    let len = info.len() as u16;
    type2.extend_from_slice(&len.to_le_bytes());
    type2.extend_from_slice(&len.to_le_bytes());
    type2.extend_from_slice(&48u32.to_le_bytes());
    type2.extend_from_slice(&info);
    STANDARD.encode(type2)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }

    #[test]
    fn au3_md4_md5_et_hmac_md5_suivent_les_rfc() {
        // RFC 1320, RFC 1321, RFC 2202.
        assert_eq!(hex(&md4(b"")), "31d6cfe0d16ae931b73c59d7e0c089c0");
        assert_eq!(hex(&md4(b"abc")), "a448017aaf21d8525fc10ae87aa6729d");
        assert_eq!(
            hex(&md4(
                b"12345678901234567890123456789012345678901234567890123456789012345678901234567890"
            )),
            "e33b4ddc9c38f2199c3e7b164fcc0536"
        );
        assert_eq!(hex(&md5(b"")), "d41d8cd98f00b204e9800998ecf8427e");
        assert_eq!(
            hex(&md5(b"message digest")),
            "f96b697d7cb7938d525a2f31aaf161d0"
        );
        assert_eq!(
            hex(&hmac_md5(b"Jefe", b"what do ya want for nothing?")),
            "750c783e6ab0b503eaa86e310a5db738"
        );
        assert_eq!(
            hex(&hmac_md5(
                &[0xaa; 80],
                b"Test Using Larger Than Block-Size Key - Hash Key First"
            )),
            "6b1ab7fe4bd7bf8f0b62e6ce61b9d0cd"
        );
    }

    /// Vecteurs de MS-NLMP 4.2.4 (NTLMv2).
    fn vector() -> Challenge {
        let mut target_info = Vec::new();
        for (id, value) in [(2u16, "Domain"), (1, "Server")] {
            let value = utf16le(value);
            target_info.extend_from_slice(&id.to_le_bytes());
            target_info.extend_from_slice(&(value.len() as u16).to_le_bytes());
            target_info.extend_from_slice(&value);
        }
        target_info.extend_from_slice(&[0; 4]);
        Challenge {
            flags: 0xe28a_8233,
            server_challenge: [0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef],
            target_info,
        }
    }

    #[test]
    fn au3_ntlmv2_suit_les_vecteurs_de_ms_nlmp() {
        assert_eq!(
            hex(&ntowf_v2("User", "Domain", "Password")),
            "0c868a403bfd7a93a3001ef22ef02e3f"
        );
        let (nt, lm) = responses("User", "Domain", "Password", &vector(), [0; 8], [0xaa; 8]);
        assert_eq!(hex(&nt[..16]), "68cd0ab851e51c96aabc927bebef6a1c");
        assert_eq!(hex(&lm), "86c35097ac9cec102554764a57cccc19aaaaaaaaaaaaaaaa");
    }

    #[test]
    fn au3_messages_negociation_defi_et_authentification() {
        let header = negotiate();
        let bytes = STANDARD.decode(header.trim_start_matches("NTLM ")).unwrap();
        assert_eq!(&bytes[..8], SIGNATURE);
        assert_eq!(u32_at(&bytes, 8), Some(1));
        assert_eq!(bytes.len(), 32);

        // Défi construit comme un serveur : en-tête de 48 octets puis informations de la cible.
        let challenge = vector();
        let mut type2 = SIGNATURE.to_vec();
        type2.extend_from_slice(&2u32.to_le_bytes());
        type2.extend_from_slice(&[0; 8]);
        type2.extend_from_slice(&challenge.flags.to_le_bytes());
        type2.extend_from_slice(&challenge.server_challenge);
        type2.extend_from_slice(&[0; 8]);
        let len = challenge.target_info.len() as u16;
        type2.extend_from_slice(&len.to_le_bytes());
        type2.extend_from_slice(&len.to_le_bytes());
        type2.extend_from_slice(&48u32.to_le_bytes());
        type2.extend_from_slice(&challenge.target_info);
        let headers = vec![
            ("WWW-Authenticate".to_owned(), "Negotiate".to_owned()),
            (
                "www-authenticate".to_owned(),
                format!("NTLM {}", STANDARD.encode(&type2)),
            ),
        ];
        assert_eq!(challenge_of(&headers), Some(challenge.clone()));
        assert!(offered(&[("WWW-Authenticate".into(), "NTLM".into())]));
        assert!(!offered(&[("WWW-Authenticate".into(), "Basic".into())]));
        assert_eq!(
            challenge_of(&[("WWW-Authenticate".into(), "NTLM !!".into())]),
            None
        );

        // « DOMAINE\utilisateur » l'emporte sur le domaine saisi.
        let grant = NtlmGrant {
            username: "Domain\\User".into(),
            password: "Password".into(),
            domain: "Autre".into(),
        };
        let type3 = authenticate_with(&grant, &challenge, [0; 8], [0xaa; 8], false);
        assert_eq!(u32_at(&type3, 8), Some(3));
        let field = |at: usize| {
            let len = u16_at(&type3, at).unwrap() as usize;
            let offset = u32_at(&type3, at + 4).unwrap() as usize;
            type3[offset..offset + len].to_vec()
        };
        assert_eq!(hex(&field(20)[..16]), "68cd0ab851e51c96aabc927bebef6a1c");
        assert_eq!(field(28), utf16le("Domain"));
        assert_eq!(field(36), utf16le("User"));
        assert!(field(44).is_empty());
    }

    #[test]
    fn au3_horodatage_du_serveur_repris_et_lmv2_a_zero() {
        let mut challenge = vector();
        let time = 0x01d9_0000_0000_0000u64.to_le_bytes();
        let mut info = AV_TIMESTAMP.to_le_bytes().to_vec();
        info.extend_from_slice(&8u16.to_le_bytes());
        info.extend_from_slice(&time);
        info.extend_from_slice(&[0; 4]);
        challenge.target_info = info;
        assert_eq!(server_timestamp(&challenge.target_info), Some(time));
        let header = authenticate(
            &NtlmGrant {
                username: "u".into(),
                password: "p".into(),
                domain: String::new(),
            },
            &challenge,
        );
        let bytes = STANDARD.decode(header.trim_start_matches("NTLM ")).unwrap();
        let lm_len = u16_at(&bytes, 12).unwrap() as usize;
        let lm_at = u32_at(&bytes, 16).unwrap() as usize;
        assert_eq!(bytes[lm_at..lm_at + lm_len], [0u8; 24]);
        let nt_at = u32_at(&bytes, 24).unwrap() as usize;
        // L'horodatage suit l'en-tête du blob (8 octets après le HMAC de 16).
        assert_eq!(bytes[nt_at + 24..nt_at + 32], time);
    }
}
