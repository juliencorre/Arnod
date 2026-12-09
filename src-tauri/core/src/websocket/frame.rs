//! Trames WebSocket (RFC 6455, § 5), écrites et lues à la main (pur) : un client masque ce
//! qu'il envoie ; un message reçu peut être fragmenté ; ping, pong et fermeture sont des trames
//! de contrôle.

/// Nature d'une trame.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Opcode {
    Continuation,
    Text,
    Binary,
    Close,
    Ping,
    Pong,
}

impl Opcode {
    fn code(self) -> u8 {
        match self {
            Self::Continuation => 0x0,
            Self::Text => 0x1,
            Self::Binary => 0x2,
            Self::Close => 0x8,
            Self::Ping => 0x9,
            Self::Pong => 0xA,
        }
    }

    fn from_code(code: u8) -> Option<Self> {
        Some(match code {
            0x0 => Self::Continuation,
            0x1 => Self::Text,
            0x2 => Self::Binary,
            0x8 => Self::Close,
            0x9 => Self::Ping,
            0xA => Self::Pong,
            _ => return None,
        })
    }
}

/// Trame lue.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Frame {
    pub fin: bool,
    pub opcode: Opcode,
    pub payload: Vec<u8>,
}

/// Plus grande trame acceptée (un message de plus est refusé).
pub const MAX_FRAME: usize = 16 * 1024 * 1024;

/// Trame d'un client, masquée par `mask` (§ 5.3).
pub fn encode(opcode: Opcode, payload: &[u8], mask: [u8; 4]) -> Vec<u8> {
    let mut out = Vec::with_capacity(payload.len() + 14);
    out.push(0x80 | opcode.code());
    let len = payload.len();
    if len < 126 {
        out.push(0x80 | len as u8);
    } else if let Ok(short) = u16::try_from(len) {
        out.push(0x80 | 126);
        out.extend_from_slice(&short.to_be_bytes());
    } else {
        out.push(0x80 | 127);
        out.extend_from_slice(&(len as u64).to_be_bytes());
    }
    out.extend_from_slice(&mask);
    out.extend(payload.iter().enumerate().map(|(i, b)| b ^ mask[i % 4]));
    out
}

/// Lit une trame en tête de `buffer` : `Ok(None)` s'il en manque encore, sinon la trame et le
/// nombre d'octets lus. Une trame invalide ou trop grande est une erreur.
pub fn decode(buffer: &[u8]) -> Result<Option<(Frame, usize)>, String> {
    if buffer.len() < 2 {
        return Ok(None);
    }
    let fin = buffer[0] & 0x80 != 0;
    let opcode = Opcode::from_code(buffer[0] & 0x0F)
        .ok_or_else(|| format!("trame de nature inconnue ({:#x})", buffer[0] & 0x0F))?;
    let masked = buffer[1] & 0x80 != 0;
    let mut at = 2;
    let len = match buffer[1] & 0x7F {
        126 => {
            let Some(bytes) = buffer.get(2..4) else {
                return Ok(None);
            };
            at = 4;
            usize::from(u16::from_be_bytes([bytes[0], bytes[1]]))
        }
        127 => {
            let Some(bytes) = buffer.get(2..10) else {
                return Ok(None);
            };
            at = 10;
            let mut raw = [0u8; 8];
            raw.copy_from_slice(bytes);
            usize::try_from(u64::from_be_bytes(raw)).unwrap_or(usize::MAX)
        }
        short => usize::from(short),
    };
    if len > MAX_FRAME {
        return Err("message reçu de plus de 16 Mo : refusé".to_owned());
    }
    let mask = if masked {
        let Some(bytes) = buffer.get(at..at + 4) else {
            return Ok(None);
        };
        at += 4;
        Some([bytes[0], bytes[1], bytes[2], bytes[3]])
    } else {
        None
    };
    let Some(data) = buffer.get(at..at + len) else {
        return Ok(None);
    };
    let payload = match mask {
        Some(mask) => data
            .iter()
            .enumerate()
            .map(|(i, b)| b ^ mask[i % 4])
            .collect(),
        None => data.to_vec(),
    };
    Ok(Some((
        Frame {
            fin,
            opcode,
            payload,
        },
        at + len,
    )))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn une_trame_masquee_se_relit() {
        let mask = [1, 2, 3, 4];
        let bytes = encode(Opcode::Text, b"bonjour", mask);
        assert_eq!(bytes[0], 0x81);
        assert_eq!(bytes[1], 0x80 | 7);
        let (frame, used) = decode(&bytes).unwrap().unwrap();
        assert_eq!(used, bytes.len());
        assert_eq!(frame.payload, b"bonjour");
        assert!(frame.fin);
    }

    #[test]
    fn longueurs_sur_deux_et_huit_octets() {
        for len in [200usize, 70_000] {
            let payload = vec![b'x'; len];
            let bytes = encode(Opcode::Binary, &payload, [9, 8, 7, 6]);
            let (frame, used) = decode(&bytes).unwrap().unwrap();
            assert_eq!(used, bytes.len());
            assert_eq!(frame.payload.len(), len);
        }
    }

    #[test]
    fn une_trame_incomplete_attend_la_suite() {
        let bytes = encode(Opcode::Text, b"bonjour", [0; 4]);
        assert_eq!(decode(&bytes[..5]).unwrap(), None);
        assert_eq!(decode(&bytes[..1]).unwrap(), None);
    }

    #[test]
    fn une_trame_du_serveur_n_est_pas_masquee() {
        let bytes = [0x81, 0x02, b'o', b'k'];
        let (frame, _) = decode(&bytes).unwrap().unwrap();
        assert_eq!(frame.payload, b"ok");
        assert!(decode(&[0x83, 0x00]).is_err(), "nature inconnue");
    }
}
