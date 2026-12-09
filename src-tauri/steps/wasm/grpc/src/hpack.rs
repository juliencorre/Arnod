//! HPACK (RFC 7541) : en-têtes écrits en littéraux sans indexation (ni Huffman ni table), et
//! lus en entier : table statique, table dynamique, entiers préfixés, chaînes de Huffman.

use alloc::borrow::ToOwned;
use alloc::collections::VecDeque;
use alloc::string::String;
use alloc::vec::Vec;

use crate::huffman;

const STATIC: [(&str, &str); 61] = [
    (":authority", ""),
    (":method", "GET"),
    (":method", "POST"),
    (":path", "/"),
    (":path", "/index.html"),
    (":scheme", "http"),
    (":scheme", "https"),
    (":status", "200"),
    (":status", "204"),
    (":status", "206"),
    (":status", "304"),
    (":status", "400"),
    (":status", "404"),
    (":status", "500"),
    ("accept-charset", ""),
    ("accept-encoding", "gzip, deflate"),
    ("accept-language", ""),
    ("accept-ranges", ""),
    ("accept", ""),
    ("access-control-allow-origin", ""),
    ("age", ""),
    ("allow", ""),
    ("authorization", ""),
    ("cache-control", ""),
    ("content-disposition", ""),
    ("content-encoding", ""),
    ("content-language", ""),
    ("content-length", ""),
    ("content-location", ""),
    ("content-range", ""),
    ("content-type", ""),
    ("cookie", ""),
    ("date", ""),
    ("etag", ""),
    ("expect", ""),
    ("expires", ""),
    ("from", ""),
    ("host", ""),
    ("if-match", ""),
    ("if-modified-since", ""),
    ("if-none-match", ""),
    ("if-range", ""),
    ("if-unmodified-since", ""),
    ("last-modified", ""),
    ("link", ""),
    ("location", ""),
    ("max-forwards", ""),
    ("proxy-authenticate", ""),
    ("proxy-authorization", ""),
    ("range", ""),
    ("referer", ""),
    ("refresh", ""),
    ("retry-after", ""),
    ("server", ""),
    ("set-cookie", ""),
    ("strict-transport-security", ""),
    ("transfer-encoding", ""),
    ("user-agent", ""),
    ("vary", ""),
    ("via", ""),
    ("www-authenticate", ""),
];

/// Bloc d'en-têtes : chaque en-tête en « littéral sans indexation, nom littéral ».
pub fn encode(headers: &[(&str, &str)]) -> Vec<u8> {
    let mut out = Vec::new();
    for (name, value) in headers {
        out.push(0x00);
        integer(&mut out, 0, 7, name.len());
        out.extend_from_slice(name.as_bytes());
        integer(&mut out, 0, 7, value.len());
        out.extend_from_slice(value.as_bytes());
    }
    out
}

fn integer(out: &mut Vec<u8>, flags: u8, prefix: u32, mut value: usize) {
    let max = (1usize << prefix) - 1;
    if value < max {
        out.push(flags | value as u8);
        return;
    }
    out.push(flags | max as u8);
    value -= max;
    while value >= 128 {
        out.push((value % 128) as u8 | 0x80);
        value /= 128;
    }
    out.push(value as u8);
}

/// Décodeur : sa table dynamique dure le temps de la connexion.
pub struct Decoder {
    dynamic: VecDeque<(String, String)>,
    size: usize,
    max: usize,
    tree: Vec<[i32; 2]>,
}

const BAD: &str = "en-têtes HTTP/2 illisibles (HPACK)";

impl Decoder {
    pub fn new() -> Self {
        // Arbre de Huffman : chaque nœud a deux fils (-1 : aucun) ; une feuille vaut -2 - octet.
        let mut tree: Vec<[i32; 2]> = Vec::from([[-1, -1]]);
        for symbol in 0..256usize {
            let code = huffman::CODES[symbol];
            let len = u32::from(huffman::LENGTHS[symbol]);
            let mut node = 0usize;
            for i in (0..len).rev() {
                let bit = ((code >> i) & 1) as usize;
                if i == 0 {
                    tree[node][bit] = -2 - symbol as i32;
                } else {
                    if tree[node][bit] < 0 {
                        tree.push([-1, -1]);
                        tree[node][bit] = (tree.len() - 1) as i32;
                    }
                    node = tree[node][bit] as usize;
                }
            }
        }
        Self {
            dynamic: VecDeque::new(),
            size: 0,
            max: 4096,
            tree,
        }
    }

    pub fn decode(&mut self, block: &[u8]) -> Result<Vec<(String, String)>, String> {
        let mut out = Vec::new();
        let mut at = 0;
        while at < block.len() {
            let b = block[at];
            if b & 0x80 != 0 {
                let index = read_int(block, &mut at, 7)?;
                out.push(self.entry(index)?);
            } else if b & 0xc0 == 0x40 {
                let index = read_int(block, &mut at, 6)?;
                let header = self.literal(block, &mut at, index)?;
                self.insert(header.clone());
                out.push(header);
            } else if b & 0xe0 == 0x20 {
                let size = read_int(block, &mut at, 5)?;
                self.max = size;
                self.evict();
            } else {
                // Sans indexation (0000) ou jamais indexé (0001).
                let index = read_int(block, &mut at, 4)?;
                out.push(self.literal(block, &mut at, index)?);
            }
        }
        Ok(out)
    }

    fn literal(
        &self,
        block: &[u8],
        at: &mut usize,
        index: usize,
    ) -> Result<(String, String), String> {
        let name = if index == 0 {
            self.string(block, at)?
        } else {
            self.entry(index)?.0
        };
        let value = self.string(block, at)?;
        Ok((name, value))
    }

    fn entry(&self, index: usize) -> Result<(String, String), String> {
        if index == 0 {
            return Err(BAD.to_owned());
        }
        if index <= STATIC.len() {
            let (n, v) = STATIC[index - 1];
            return Ok((n.to_owned(), v.to_owned()));
        }
        self.dynamic
            .get(index - STATIC.len() - 1)
            .cloned()
            .ok_or_else(|| BAD.to_owned())
    }

    fn insert(&mut self, header: (String, String)) {
        self.size += header.0.len() + header.1.len() + 32;
        self.dynamic.push_front(header);
        self.evict();
    }

    fn evict(&mut self) {
        while self.size > self.max {
            match self.dynamic.pop_back() {
                Some((n, v)) => self.size -= n.len() + v.len() + 32,
                None => {
                    self.size = 0;
                    break;
                }
            }
        }
    }

    fn string(&self, block: &[u8], at: &mut usize) -> Result<String, String> {
        let huffman = block.get(*at).ok_or_else(|| BAD.to_owned())? & 0x80 != 0;
        let len = read_int(block, at, 7)?;
        let raw = block.get(*at..*at + len).ok_or_else(|| BAD.to_owned())?;
        *at += len;
        let bytes = if huffman {
            self.huffman(raw)?
        } else {
            raw.to_vec()
        };
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }

    fn huffman(&self, data: &[u8]) -> Result<Vec<u8>, String> {
        let mut out = Vec::new();
        let mut node = 0usize;
        for byte in data {
            for i in (0..8).rev() {
                let bit = ((byte >> i) & 1) as usize;
                let next = self.tree[node][bit];
                if next == -1 {
                    return Err(BAD.to_owned());
                }
                if next <= -2 {
                    out.push((-2 - next) as u8);
                    node = 0;
                } else {
                    node = next as usize;
                }
            }
        }
        Ok(out)
    }
}

fn read_int(block: &[u8], at: &mut usize, prefix: u32) -> Result<usize, String> {
    let max = (1usize << prefix) - 1;
    let first = *block.get(*at).ok_or_else(|| BAD.to_owned())? as usize & max;
    *at += 1;
    if first < max {
        return Ok(first);
    }
    let mut value = max;
    let mut shift = 0;
    loop {
        let b = *block.get(*at).ok_or_else(|| BAD.to_owned())? as usize;
        *at += 1;
        value += (b & 0x7f) << shift;
        if b & 0x80 == 0 {
            return Ok(value);
        }
        shift += 7;
        if shift > 28 {
            return Err(BAD.to_owned());
        }
    }
}
