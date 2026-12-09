//! Codage du protocole Kafka : entiers gros-boutistes, chaînes, tableaux, entiers variables
//! (zigzag), lots de messages en version 2 (CRC-32C) et répartiteur murmur2 du client Java.

use alloc::format;
use alloc::string::String;
use alloc::vec::Vec;

#[derive(Default)]
pub struct Writer {
    pub bytes: Vec<u8>,
}

impl Writer {
    pub fn raw(&mut self, data: &[u8]) {
        self.bytes.extend_from_slice(data);
    }
    pub fn i8(&mut self, v: i8) {
        self.bytes.push(v as u8);
    }
    pub fn bool(&mut self, v: bool) {
        self.bytes.push(u8::from(v));
    }
    pub fn i16(&mut self, v: i16) {
        self.raw(&v.to_be_bytes());
    }
    pub fn i32(&mut self, v: i32) {
        self.raw(&v.to_be_bytes());
    }
    pub fn i64(&mut self, v: i64) {
        self.raw(&v.to_be_bytes());
    }
    /// Chaîne de longueur sur 16 bits ; `None` : -1.
    pub fn string(&mut self, v: Option<&str>) {
        match v {
            Some(s) => {
                self.i16(s.len() as i16);
                self.raw(s.as_bytes());
            }
            None => self.i16(-1),
        }
    }
    /// Octets de longueur sur 32 bits ; `None` : -1.
    pub fn bytes(&mut self, v: Option<&[u8]>) {
        match v {
            Some(b) => {
                self.i32(b.len() as i32);
                self.raw(b);
            }
            None => self.i32(-1),
        }
    }
    pub fn varint(&mut self, v: i64) {
        let mut z = ((v << 1) ^ (v >> 63)) as u64;
        loop {
            if z < 0x80 {
                self.bytes.push(z as u8);
                return;
            }
            self.bytes.push((z as u8 & 0x7f) | 0x80);
            z >>= 7;
        }
    }
}

pub struct Reader<'a> {
    data: &'a [u8],
    pos: usize,
}

const SHORT: &str = "réponse du serveur Kafka coupée";

impl<'a> Reader<'a> {
    pub fn new(data: &'a [u8]) -> Self {
        Self { data, pos: 0 }
    }
    pub fn remaining(&self) -> usize {
        self.data.len() - self.pos
    }
    pub fn take(&mut self, n: usize) -> Result<&'a [u8], String> {
        if self.remaining() < n {
            return Err(String::from(SHORT));
        }
        let out = &self.data[self.pos..self.pos + n];
        self.pos += n;
        Ok(out)
    }
    pub fn i8(&mut self) -> Result<i8, String> {
        Ok(self.take(1)?[0] as i8)
    }
    pub fn bool(&mut self) -> Result<bool, String> {
        Ok(self.i8()? != 0)
    }
    pub fn i16(&mut self) -> Result<i16, String> {
        let b = self.take(2)?;
        Ok(i16::from_be_bytes([b[0], b[1]]))
    }
    pub fn i32(&mut self) -> Result<i32, String> {
        let b = self.take(4)?;
        Ok(i32::from_be_bytes([b[0], b[1], b[2], b[3]]))
    }
    pub fn u32(&mut self) -> Result<u32, String> {
        Ok(self.i32()? as u32)
    }
    pub fn i64(&mut self) -> Result<i64, String> {
        let b = self.take(8)?;
        let mut a = [0u8; 8];
        a.copy_from_slice(b);
        Ok(i64::from_be_bytes(a))
    }
    /// Nombre d'éléments d'un tableau (-1, tableau nul : 0).
    pub fn array(&mut self) -> Result<usize, String> {
        let n = self.i32()?;
        if n < 0 {
            return Ok(0);
        }
        if n as usize > self.remaining() {
            return Err(String::from(SHORT));
        }
        Ok(n as usize)
    }
    pub fn skip_i32_array(&mut self) -> Result<(), String> {
        let n = self.array()?;
        self.take(n * 4)?;
        Ok(())
    }
    pub fn string(&mut self) -> Result<Option<String>, String> {
        let n = self.i16()?;
        if n < 0 {
            return Ok(None);
        }
        Ok(Some(
            String::from_utf8_lossy(self.take(n as usize)?).into_owned(),
        ))
    }
    pub fn bytes(&mut self) -> Result<Option<Vec<u8>>, String> {
        let n = self.i32()?;
        if n < 0 {
            return Ok(None);
        }
        Ok(Some(self.take(n as usize)?.to_vec()))
    }
    pub fn varint(&mut self) -> Result<i64, String> {
        let mut z: u64 = 0;
        let mut shift = 0;
        loop {
            let b = self.take(1)?[0];
            z |= u64::from(b & 0x7f) << shift;
            if b & 0x80 == 0 {
                break;
            }
            shift += 7;
            if shift > 63 {
                return Err(String::from("entier variable illisible"));
            }
        }
        Ok(((z >> 1) as i64) ^ -((z & 1) as i64))
    }
    fn var_bytes(&mut self) -> Result<Option<Vec<u8>>, String> {
        let n = self.varint()?;
        if n < 0 {
            return Ok(None);
        }
        Ok(Some(self.take(n as usize)?.to_vec()))
    }
}

/// CRC-32C (Castagnoli), celui des lots de messages.
pub fn crc32c(data: &[u8]) -> u32 {
    let mut crc = !0u32;
    for &b in data {
        crc ^= u32::from(b);
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0x82F6_3B78 & mask);
        }
    }
    !crc
}

/// murmur2 du client Java (`Utils.murmur2`) : la partition d'une clé est la même que celle
/// que choisirait le producteur de l'application.
pub fn murmur2(data: &[u8]) -> u32 {
    const M: u32 = 0x5bd1_e995;
    const R: u32 = 24;
    let seed: u32 = 0x9747_b28c;
    let len = data.len();
    let mut h = seed ^ len as u32;
    let chunks = len / 4;
    for i in 0..chunks {
        let o = i * 4;
        let mut k = u32::from_le_bytes([data[o], data[o + 1], data[o + 2], data[o + 3]]);
        k = k.wrapping_mul(M);
        k ^= k >> R;
        k = k.wrapping_mul(M);
        h = h.wrapping_mul(M);
        h ^= k;
    }
    let tail = &data[chunks * 4..];
    if tail.len() >= 3 {
        h ^= u32::from(tail[2]) << 16;
    }
    if tail.len() >= 2 {
        h ^= u32::from(tail[1]) << 8;
    }
    if !tail.is_empty() {
        h ^= u32::from(tail[0]);
        h = h.wrapping_mul(M);
    }
    h ^= h >> 13;
    h = h.wrapping_mul(M);
    h ^= h >> 15;
    h
}

/// Un lot de messages version 2 portant un seul message, sans compression.
pub fn record_batch(key: Option<&[u8]>, value: &[u8], timestamp: i64) -> Vec<u8> {
    let mut record = Writer::default();
    record.i8(0);
    record.varint(0);
    record.varint(0);
    match key {
        Some(k) => {
            record.varint(k.len() as i64);
            record.raw(k);
        }
        None => record.varint(-1),
    }
    record.varint(value.len() as i64);
    record.raw(value);
    record.varint(0);

    let mut tail = Writer::default();
    tail.i16(0);
    tail.i32(0);
    tail.i64(timestamp);
    tail.i64(timestamp);
    tail.i64(-1);
    tail.i16(-1);
    tail.i32(-1);
    tail.i32(1);
    tail.varint(record.bytes.len() as i64);
    tail.raw(&record.bytes);

    let mut batch = Writer::default();
    batch.i64(0);
    // Longueur : époque du leader (4), magie (1), CRC (4), puis la suite.
    batch.i32((4 + 1 + 4 + tail.bytes.len()) as i32);
    batch.i32(-1);
    batch.i8(2);
    batch.i32(crc32c(&tail.bytes) as i32);
    batch.raw(&tail.bytes);
    batch.bytes
}

pub struct Record {
    pub offset: i64,
    pub timestamp: i64,
    pub key: Option<Vec<u8>>,
    pub value: Option<Vec<u8>>,
    pub headers: Vec<(String, Option<Vec<u8>>)>,
}

impl Record {
    pub fn key_text(&self) -> Option<String> {
        self.key
            .as_ref()
            .map(|k| String::from_utf8_lossy(k).into_owned())
    }
    pub fn value_text(&self) -> Option<String> {
        self.value
            .as_ref()
            .map(|v| String::from_utf8_lossy(v).into_owned())
    }
}

/// Messages des lots reçus à partir de `from`, et la position suivante. Un lot coupé en fin de
/// réponse est laissé pour la demande suivante.
pub fn read_batches(data: &[u8], from: i64) -> Result<(Vec<Record>, Option<i64>), String> {
    let mut out = Vec::new();
    let mut next = None;
    let mut r = Reader::new(data);
    while r.remaining() >= 12 {
        let base = r.i64()?;
        let length = r.i32()?;
        if length < 0 || length as usize > r.remaining() {
            break;
        }
        let mut b = Reader::new(r.take(length as usize)?);
        b.i32()?;
        let magic = b.i8()?;
        if magic != 2 {
            return Err(format!(
                "message en ancien format (version {magic}) : lu seulement en version 2"
            ));
        }
        let crc = b.u32()?;
        let rest = &b.data[b.pos..];
        if crc32c(rest) != crc {
            return Err(String::from("lot de messages corrompu (CRC)"));
        }
        let attributes = b.i16()?;
        let last_delta = b.i32()?;
        let base_time = b.i64()?;
        b.i64()?;
        b.i64()?;
        b.i16()?;
        b.i32()?;
        let count = b.i32()?;
        next = Some(base + i64::from(last_delta) + 1);
        if attributes & 0x07 != 0 {
            let codec = match attributes & 0x07 {
                1 => "gzip",
                2 => "snappy",
                3 => "lz4",
                _ => "zstd",
            };
            return Err(format!(
                "messages compressés ({codec}) : pas encore lus par cette version d'Arnod"
            ));
        }
        if attributes & 0x20 != 0 {
            continue;
        }
        for _ in 0..count.max(0) {
            let len = b.varint()?;
            let mut m = Reader::new(b.take(len.max(0) as usize)?);
            m.i8()?;
            let time_delta = m.varint()?;
            let offset_delta = m.varint()?;
            let key = m.var_bytes()?;
            let value = m.var_bytes()?;
            let mut headers = Vec::new();
            for _ in 0..m.varint()?.max(0) {
                let name = m.var_bytes()?.unwrap_or_default();
                let value = m.var_bytes()?;
                headers.push((String::from_utf8_lossy(&name).into_owned(), value));
            }
            let offset = base + offset_delta;
            if offset >= from {
                out.push(Record {
                    offset,
                    timestamp: base_time + time_delta,
                    key,
                    value,
                    headers,
                });
            }
        }
    }
    Ok((out, next))
}
