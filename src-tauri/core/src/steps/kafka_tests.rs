//! Nature Kafka (V6 lot E, NA3, R5) : le module `kafka.wasm` contre un faux serveur Kafka local
//! (ApiVersions, Metadata v8, Produce v3, ListOffsets v1, Fetch v4), puis contre un vrai
//! serveur si `ARNOD_KAFKA_TEST` (`hôte:port`) est fourni.
//!
//! Le faux serveur relit chaque lot reçu avec son propre CRC-32C et répartit les clés avec son
//! propre murmur2, vérifiés sur les valeurs de référence du client Java.

use std::collections::BTreeMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use super::run::{self, StepRunResult};
use super::{definition::Definition, find};

const TOPIC: &str = "orders.paid";
const PARTITIONS: i32 = 3;

fn kafka() -> Definition {
    find("kafka").expect("la nature Kafka s'essaie")
}

fn values(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
    let given: BTreeMap<String, String> = pairs
        .iter()
        .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
        .collect();
    super::values::normalize(&kafka(), &given).expect("valeurs valides")
}

// --- Codage indépendant du module ---

fn crc32c(data: &[u8]) -> u32 {
    let mut crc = !0u32;
    for &b in data {
        crc ^= u32::from(b);
        for _ in 0..8 {
            crc = if crc & 1 == 1 {
                (crc >> 1) ^ 0x82F6_3B78
            } else {
                crc >> 1
            };
        }
    }
    !crc
}

#[allow(clippy::cast_possible_truncation)]
fn murmur2(data: &[u8]) -> i32 {
    let m: u32 = 0x5bd1_e995;
    let mut h: u32 = 0x9747_b28c ^ data.len() as u32;
    let mut chunks = data.chunks_exact(4);
    for c in &mut chunks {
        let mut k = u32::from_le_bytes([c[0], c[1], c[2], c[3]]);
        k = k.wrapping_mul(m);
        k ^= k >> 24;
        k = k.wrapping_mul(m);
        h = h.wrapping_mul(m) ^ k;
    }
    let tail = chunks.remainder();
    match tail.len() {
        3 => {
            h ^= u32::from(tail[2]) << 16;
            h ^= u32::from(tail[1]) << 8;
            h ^= u32::from(tail[0]);
            h = h.wrapping_mul(m);
        }
        2 => {
            h ^= u32::from(tail[1]) << 8;
            h ^= u32::from(tail[0]);
            h = h.wrapping_mul(m);
        }
        1 => {
            h ^= u32::from(tail[0]);
            h = h.wrapping_mul(m);
        }
        _ => {}
    }
    h ^= h >> 13;
    h = h.wrapping_mul(m);
    h ^= h >> 15;
    h as i32
}

#[test]
fn codage_de_reference() {
    assert_eq!(crc32c(b"123456789"), 0xE306_9283);
    // Valeurs de `UtilsTest.testMurmur2` du client Java.
    assert_eq!(murmur2(b"21"), -973_932_308);
    assert_eq!(murmur2(b"foobar"), -790_332_482);
    assert_eq!(murmur2(b"a-little-bit-long-string"), -985_981_536);
    assert_eq!(murmur2(b"a-little-bit-longer-string"), -1_486_304_829);
    assert_eq!(
        murmur2(b"lkjh234lh9fiuh90y23oiuhsafujhadof229phr9h19h89h8"),
        -58_897_971
    );
    assert_eq!(murmur2(b"abc"), 479_470_107);
}

fn partition_of(key: &str) -> i32 {
    (murmur2(key.as_bytes()) & 0x7fff_ffff) % PARTITIONS
}

struct Cursor<'a> {
    data: &'a [u8],
    at: usize,
}

impl<'a> Cursor<'a> {
    fn new(data: &'a [u8]) -> Self {
        Self { data, at: 0 }
    }
    fn take(&mut self, n: usize) -> &'a [u8] {
        let out = &self.data[self.at..self.at + n];
        self.at += n;
        out
    }
    fn i8(&mut self) -> i8 {
        i8::from_be_bytes([self.take(1)[0]])
    }
    fn i16(&mut self) -> i16 {
        i16::from_be_bytes(self.take(2).try_into().expect("i16"))
    }
    fn i32(&mut self) -> i32 {
        i32::from_be_bytes(self.take(4).try_into().expect("i32"))
    }
    fn i64(&mut self) -> i64 {
        i64::from_be_bytes(self.take(8).try_into().expect("i64"))
    }
    fn string(&mut self) -> Option<String> {
        let n = self.i16();
        let n = usize::try_from(n).ok()?;
        Some(String::from_utf8_lossy(self.take(n)).into_owned())
    }
    fn bytes(&mut self) -> Option<Vec<u8>> {
        let n = usize::try_from(self.i32()).ok()?;
        Some(self.take(n).to_vec())
    }
    fn varint(&mut self) -> i64 {
        let mut z: u64 = 0;
        let mut shift = 0;
        loop {
            let b = self.take(1)[0];
            z |= u64::from(b & 0x7f) << shift;
            if b & 0x80 == 0 {
                break;
            }
            shift += 7;
        }
        #[allow(clippy::cast_possible_wrap)]
        let value = ((z >> 1) as i64) ^ -((z & 1) as i64);
        value
    }
    fn var_bytes(&mut self) -> Option<Vec<u8>> {
        let n = usize::try_from(self.varint()).ok()?;
        Some(self.take(n).to_vec())
    }
}

#[derive(Default)]
struct Out(Vec<u8>);

impl Out {
    fn i8(&mut self, v: i8) -> &mut Self {
        self.0.extend_from_slice(&v.to_be_bytes());
        self
    }
    fn i16(&mut self, v: i16) -> &mut Self {
        self.0.extend_from_slice(&v.to_be_bytes());
        self
    }
    fn i32(&mut self, v: i32) -> &mut Self {
        self.0.extend_from_slice(&v.to_be_bytes());
        self
    }
    fn i64(&mut self, v: i64) -> &mut Self {
        self.0.extend_from_slice(&v.to_be_bytes());
        self
    }
    fn string(&mut self, v: Option<&str>) -> &mut Self {
        match v {
            Some(s) => {
                self.i16(i16::try_from(s.len()).expect("court"));
                self.0.extend_from_slice(s.as_bytes());
            }
            None => {
                self.i16(-1);
            }
        }
        self
    }
    fn raw(&mut self, b: &[u8]) -> &mut Self {
        self.0.extend_from_slice(b);
        self
    }
    fn varint(&mut self, v: i64) -> &mut Self {
        #[allow(clippy::cast_sign_loss)]
        let mut z = ((v << 1) ^ (v >> 63)) as u64;
        while z >= 0x80 {
            #[allow(clippy::cast_possible_truncation)]
            self.0.push((z as u8 & 0x7f) | 0x80);
            z >>= 7;
        }
        #[allow(clippy::cast_possible_truncation)]
        self.0.push(z as u8);
        self
    }
    fn var_bytes(&mut self, v: Option<&[u8]>) -> &mut Self {
        match v {
            Some(b) => {
                self.varint(i64::try_from(b.len()).expect("court"));
                self.raw(b);
            }
            None => {
                self.varint(-1);
            }
        }
        self
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct Rec {
    key: Option<String>,
    value: String,
    timestamp: i64,
    headers: Vec<(String, String)>,
}

fn rec(key: &str, value: &str) -> Rec {
    Rec {
        key: Some(key.to_owned()),
        value: value.to_owned(),
        timestamp: 1_700_000_000_000,
        headers: Vec::new(),
    }
}

/// Un lot version 2 des messages `records`, le premier à la position `base`.
fn batch(base: i64, records: &[Rec], attributes: i16) -> Vec<u8> {
    let mut body = Out::default();
    let last = i32::try_from(records.len()).expect("court") - 1;
    let first_time = records.first().map_or(0, |r| r.timestamp);
    body.i16(attributes)
        .i32(last)
        .i64(first_time)
        .i64(first_time)
        .i64(-1)
        .i16(-1)
        .i32(-1)
        .i32(last + 1);
    for (delta, r) in records.iter().enumerate() {
        let mut one = Out::default();
        one.i8(0)
            .varint(r.timestamp - first_time)
            .varint(i64::try_from(delta).expect("court"))
            .var_bytes(r.key.as_deref().map(str::as_bytes))
            .var_bytes(Some(r.value.as_bytes()))
            .varint(i64::try_from(r.headers.len()).expect("court"));
        for (k, v) in &r.headers {
            one.var_bytes(Some(k.as_bytes()))
                .var_bytes(Some(v.as_bytes()));
        }
        body.varint(i64::try_from(one.0.len()).expect("court"))
            .raw(&one.0);
    }
    let mut out = Out::default();
    out.i64(base)
        .i32(i32::try_from(4 + 1 + 4 + body.0.len()).expect("court"))
        .i32(-1)
        .i8(2)
        .raw(&crc32c(&body.0).to_be_bytes())
        .raw(&body.0);
    out.0
}

/// Relit le lot d'un Produce : CRC vérifié, messages.
fn unbatch(data: &[u8]) -> Vec<Rec> {
    let mut c = Cursor::new(data);
    c.i64();
    let length = usize::try_from(c.i32()).expect("longueur");
    assert_eq!(length, data.len() - 12, "longueur du lot");
    c.i32();
    assert_eq!(c.i8(), 2, "lot version 2");
    let crc = u32::from_be_bytes(c.take(4).try_into().expect("crc"));
    assert_eq!(crc32c(&data[c.at..]), crc, "CRC-32C du lot");
    assert_eq!(c.i16(), 0, "ni compression ni transaction");
    c.i32();
    let base_time = c.i64();
    c.i64();
    assert_eq!(c.i64(), -1, "producteur sans identifiant");
    c.i16();
    c.i32();
    let count = c.i32();
    (0..count)
        .map(|_| {
            let len = usize::try_from(c.varint()).expect("longueur");
            let mut m = Cursor::new(c.take(len));
            m.i8();
            let delta = m.varint();
            m.varint();
            let key = m
                .var_bytes()
                .map(|k| String::from_utf8_lossy(&k).into_owned());
            let value = String::from_utf8_lossy(&m.var_bytes().unwrap_or_default()).into_owned();
            Rec {
                key,
                value,
                timestamp: base_time + delta,
                headers: Vec::new(),
            }
        })
        .collect()
}

// --- Faux serveur ---

#[derive(Default)]
struct State {
    logs: BTreeMap<i32, Vec<Rec>>,
    /// Adresse annoncée du serveur (sinon la sienne).
    advertised: Option<(String, i32)>,
    /// Message ajouté après la première demande de messages (« Maintenant »).
    later: Option<(i32, Rec)>,
    fetches: usize,
    compressed: bool,
    produced: Vec<(i32, Rec)>,
    apis: Vec<i16>,
}

type Shared = Arc<Mutex<State>>;

fn fake_kafka(state: State) -> (u16, Shared) {
    let listener = TcpListener::bind("127.0.0.1:0").expect("port libre");
    let port = listener.local_addr().expect("adresse").port();
    let shared: Shared = Arc::new(Mutex::new(state));
    let server = Arc::clone(&shared);
    thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(stream) = stream else { return };
            let state = Arc::clone(&server);
            thread::spawn(move || serve(stream, &state, port));
        }
    });
    (port, shared)
}

fn serve(mut stream: TcpStream, state: &Shared, port: u16) {
    loop {
        let mut size = [0u8; 4];
        if stream.read_exact(&mut size).is_err() {
            return;
        }
        let mut frame = vec![0u8; usize::try_from(i32::from_be_bytes(size)).expect("taille")];
        stream.read_exact(&mut frame).expect("demande");
        let mut c = Cursor::new(&frame);
        let api = c.i16();
        let version = c.i16();
        let correlation = c.i32();
        assert_eq!(
            c.string().as_deref(),
            Some("arnod"),
            "identifiant du client"
        );
        state.lock().expect("état").apis.push(api);
        let body = match (api, version) {
            (18, 0) => api_versions(),
            (3, 8) => metadata(&mut c, state, port),
            (0, 3) => produce(&mut c, state),
            (2, 1) => list_offsets(&mut c, state),
            (1, 4) => fetch(&mut c, state),
            other => panic!("demande inattendue {other:?}"),
        };
        let mut out = Out::default();
        out.i32(i32::try_from(body.len() + 4).expect("taille"))
            .i32(correlation)
            .raw(&body);
        stream.write_all(&out.0).expect("réponse");
    }
}

fn api_versions() -> Vec<u8> {
    let mut o = Out::default();
    o.i16(0).i32(5);
    for (key, min, max) in [(0, 3, 12), (1, 4, 17), (2, 1, 10), (3, 0, 12), (18, 0, 4)] {
        o.i16(key).i16(min).i16(max);
    }
    o.0
}

fn metadata(c: &mut Cursor, state: &Shared, port: u16) -> Vec<u8> {
    assert_eq!(c.i32(), 1);
    let topic = c.string().unwrap_or_default();
    assert_eq!(c.i8(), 0, "pas de création automatique du topic");
    let s = state.lock().expect("état");
    let (host, advertised) = s
        .advertised
        .clone()
        .unwrap_or(("127.0.0.1".to_owned(), i32::from(port)));
    let mut o = Out::default();
    o.i32(0).i32(1).i32(1).string(Some(&host)).i32(advertised);
    o.string(None).string(Some("grappe")).i32(1).i32(1);
    if topic == TOPIC {
        o.i16(0).string(Some(&topic)).i8(0).i32(PARTITIONS);
        for p in 0..PARTITIONS {
            o.i16(0).i32(p).i32(1).i32(0);
            o.i32(1).i32(1).i32(1).i32(1).i32(0);
        }
    } else {
        o.i16(3).string(Some(&topic)).i8(0).i32(0);
    }
    o.i32(0).i32(0);
    o.0
}

fn produce(c: &mut Cursor, state: &Shared) -> Vec<u8> {
    assert_eq!(c.string(), None, "sans transaction");
    assert_eq!(c.i16(), -1, "acks=all");
    c.i32();
    assert_eq!(c.i32(), 1);
    let topic = c.string().unwrap_or_default();
    assert_eq!(c.i32(), 1);
    let partition = c.i32();
    let records = unbatch(&c.bytes().expect("lot"));
    let mut s = state.lock().expect("état");
    let log = s.logs.entry(partition).or_default();
    let base = i64::try_from(log.len()).expect("court");
    log.extend(records.iter().cloned());
    s.produced
        .extend(records.into_iter().map(|r| (partition, r)));
    let mut o = Out::default();
    o.i32(1).string(Some(&topic)).i32(1);
    o.i32(partition).i16(0).i64(base).i64(-1);
    o.i32(0);
    o.0
}

fn list_offsets(c: &mut Cursor, state: &Shared) -> Vec<u8> {
    assert_eq!(c.i32(), -1);
    assert_eq!(c.i32(), 1);
    let topic = c.string().unwrap_or_default();
    let n = c.i32();
    let s = state.lock().expect("état");
    let mut o = Out::default();
    o.i32(1).string(Some(&topic)).i32(n);
    for _ in 0..n {
        let p = c.i32();
        let time = c.i64();
        let end = s.logs.get(&p).map_or(0, Vec::len);
        let offset = if time == -2 {
            0
        } else {
            i64::try_from(end).expect("court")
        };
        o.i32(p).i16(0).i64(-1).i64(offset);
    }
    o.0
}

fn fetch(c: &mut Cursor, state: &Shared) -> Vec<u8> {
    assert_eq!(c.i32(), -1);
    let wait = c.i32();
    c.i32();
    c.i32();
    c.i8();
    assert_eq!(c.i32(), 1);
    let topic = c.string().unwrap_or_default();
    let n = c.i32();
    let asked: Vec<(i32, i64)> = (0..n)
        .map(|_| {
            let p = c.i32();
            let offset = c.i64();
            c.i32();
            (p, offset)
        })
        .collect();
    let mut s = state.lock().expect("état");
    s.fetches += 1;
    if s.fetches == 2
        && let Some((p, r)) = s.later.take()
    {
        s.logs.entry(p).or_default().push(r);
    }
    let empty = asked.iter().all(|(p, offset)| {
        s.logs
            .get(p)
            .is_none_or(|log| i64::try_from(log.len()).expect("court") <= *offset)
    });
    if empty {
        // Attente du serveur, écourtée pour le test.
        drop(s);
        thread::sleep(Duration::from_millis(
            u64::try_from(wait.min(200)).unwrap_or(0),
        ));
        s = state.lock().expect("état");
    }
    let mut o = Out::default();
    o.i32(0).i32(1).string(Some(&topic)).i32(n);
    for (p, offset) in asked {
        let log = s.logs.get(&p).cloned().unwrap_or_default();
        let end = i64::try_from(log.len()).expect("court");
        o.i32(p).i16(0).i64(end).i64(end).i32(-1);
        // Le lot commence au début du journal : le module saute ce qui précède sa position.
        if log.is_empty() || offset >= end {
            o.i32(0);
        } else {
            let data = batch(0, &log, if s.compressed { 1 } else { 0 });
            o.i32(i32::try_from(data.len()).expect("court")).raw(&data);
        }
    }
    o.0
}

fn wait_in(port: u16, extra: &[(&str, &str)]) -> StepRunResult {
    let brokers = format!("127.0.0.1:{port}");
    let mut pairs = vec![("mode", "Attendre"), ("brokers", brokers.as_str())];
    pairs.extend_from_slice(extra);
    run::execute(&kafka(), TOPIC, &values(&pairs))
}

#[test]
fn na3_kafka_s_essaie_et_se_reconnait() {
    let detection = super::detect("kafka://orders.paid").expect("reconnue");
    assert_eq!(detection.nature, "kafka");
    assert!(run::available(&kafka()));
}

#[test]
fn na3_publier_un_message_sur_la_partition_de_sa_cle() {
    let (port, state) = fake_kafka(State::default());
    let before = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("heure")
        .as_millis();
    let brokers = format!("127.0.0.1:{port}");
    let result = run::execute(
        &kafka(),
        TOPIC,
        &values(&[
            ("mode", "Publier"),
            ("brokers", &brokers),
            ("key", "ord_8812"),
            ("value", r#"{"id":"ord_8812","status":"PAID"}"#),
        ]),
    );
    assert!(result.ok, "{result:?}");
    let partition = partition_of("ord_8812");
    assert!(
        result
            .summary
            .starts_with(&format!("Publié · partition {partition} · offset 0")),
        "{}",
        result.summary
    );
    let table = result.table.expect("tableau");
    assert_eq!(table.columns, ["Topic", "Partition", "Offset", "Clé"]);
    let s = state.lock().expect("état");
    let (p, r) = s.produced.first().expect("message reçu").clone();
    assert_eq!(p, partition);
    assert_eq!(r.key.as_deref(), Some("ord_8812"));
    assert_eq!(r.value, r#"{"id":"ord_8812","status":"PAID"}"#);
    assert!(
        i128::from(r.timestamp) >= i128::try_from(before).expect("heure"),
        "horodaté à l'heure du poste"
    );
}

#[test]
fn na3_attendre_depuis_le_debut_le_message_qui_correspond() {
    let mut logs = BTreeMap::new();
    let mut paid = rec(
        "ord_8812",
        r#"{"id":"ord_8812","status":"PAID","total":129.9}"#,
    );
    paid.headers
        .push(("source".to_owned(), "caisse".to_owned()));
    logs.insert(
        0,
        vec![
            rec("ord_1", r#"{"id":"ord_1","status":"CREATED"}"#),
            rec("ord_2", r#"{"id":"ord_2","status":"PAID"}"#),
            paid,
        ],
    );
    let (port, _) = fake_kafka(State {
        logs,
        ..State::default()
    });
    let result = wait_in(
        port,
        &[
            ("from", "Début du topic"),
            ("match", "value.status = PAID"),
            ("key", "ord_8812"),
            ("timeout", "5 s"),
        ],
    );
    assert!(result.ok, "{result:?}");
    assert!(
        result
            .summary
            .starts_with("Message reçu · partition 0 · offset 2"),
        "{}",
        result.summary
    );
    let table = result.table.expect("tableau");
    assert_eq!(table.columns, ["Partition", "Offset", "Clé", "Contenu"]);
    assert_eq!(table.rows[0][2].as_deref(), Some("ord_8812"));
    assert!(table.rows[0][3].as_deref().unwrap_or("").contains("129.9"));
}

#[test]
fn na3_conditions_jointes_et_texte_contenu() {
    let mut logs = BTreeMap::new();
    logs.insert(
        1,
        vec![
            rec("a", r#"{"items":[{"sku":"B-2"}],"status":"PAID"}"#),
            rec("b", r#"{"items":[{"sku":"A-1"}],"status":"PAID"}"#),
        ],
    );
    let (port, _) = fake_kafka(State {
        logs,
        ..State::default()
    });
    let result = wait_in(
        port,
        &[
            ("from", "Début du topic"),
            ("match", r#"items[0].sku = "A-1" et status != CANCELLED"#),
            ("timeout", "5 s"),
        ],
    );
    assert!(result.ok, "{result:?}");
    assert_eq!(
        result.table.expect("tableau").rows[0][2].as_deref(),
        Some("b")
    );
    let text = wait_in(
        port,
        &[
            ("from", "Début du topic"),
            ("match", "B-2"),
            ("timeout", "5 s"),
        ],
    );
    assert_eq!(
        text.table.expect("tableau").rows[0][2].as_deref(),
        Some("a")
    );
}

#[test]
fn na3_maintenant_ne_lit_que_les_messages_suivants() {
    let mut logs = BTreeMap::new();
    logs.insert(2, vec![rec("ord_old", r#"{"status":"PAID"}"#)]);
    let (port, _) = fake_kafka(State {
        logs,
        later: Some((2, rec("ord_new", r#"{"status":"PAID"}"#))),
        ..State::default()
    });
    let result = wait_in(port, &[("match", "status = PAID"), ("timeout", "5 s")]);
    assert!(result.ok, "{result:?}");
    assert!(
        result
            .summary
            .starts_with("Message reçu · partition 2 · offset 1"),
        "{}",
        result.summary
    );
    assert_eq!(
        result.table.expect("tableau").rows[0][2].as_deref(),
        Some("ord_new")
    );
}

#[test]
fn na3_rien_ne_correspond_avant_le_delai() {
    let mut logs = BTreeMap::new();
    logs.insert(0, vec![rec("ord_1", r#"{"status":"CREATED"}"#)]);
    let (port, _) = fake_kafka(State {
        logs,
        ..State::default()
    });
    let result = wait_in(
        port,
        &[
            ("from", "Début du topic"),
            ("match", "value.status = PAID"),
            ("timeout", "2 s"),
        ],
    );
    assert!(!result.ok);
    let message = result.message.unwrap_or_default();
    assert!(
        message.starts_with("Aucun message où value.status = PAID sur « orders.paid » en"),
        "{message}"
    );
    assert!(message.contains("(1 message lu)"), "{message}");
    assert!(message.contains("CREATED"), "{message}");
}

#[test]
fn na3_topic_inconnu() {
    let (port, _) = fake_kafka(State::default());
    let brokers = format!("127.0.0.1:{port}");
    let result = run::execute(
        &kafka(),
        "inconnu",
        &values(&[("mode", "Publier"), ("brokers", &brokers)]),
    );
    assert!(!result.ok);
    assert_eq!(
        result.message.as_deref(),
        Some("Topic « inconnu » inconnu du serveur.")
    );
    assert_eq!(
        result.code.as_deref(),
        Some("UNKNOWN_TOPIC_OR_PARTITION (3)")
    );
}

#[test]
fn na3_r5_un_serveur_annonce_ailleurs_n_est_pas_joint() {
    let (port, _) = fake_kafka(State {
        advertised: Some(("kafka-interne".to_owned(), 9092)),
        ..State::default()
    });
    let brokers = format!("127.0.0.1:{port}");
    let result = run::execute(
        &kafka(),
        TOPIC,
        &values(&[("mode", "Publier"), ("brokers", &brokers), ("value", "x")]),
    );
    assert!(!result.ok);
    let message = result.message.unwrap_or_default();
    assert!(
        message.contains("s'annonce comme kafka-interne:9092"),
        "{message}"
    );
    assert!(message.contains("ajoutez-le à « Serveurs »"), "{message}");
}

#[test]
fn na3_messages_compresses_signales() {
    let mut logs = BTreeMap::new();
    logs.insert(0, vec![rec("a", "x")]);
    let (port, _) = fake_kafka(State {
        logs,
        compressed: true,
        ..State::default()
    });
    let result = wait_in(port, &[("from", "Début du topic"), ("timeout", "3 s")]);
    assert!(!result.ok);
    assert!(
        result
            .message
            .unwrap_or_default()
            .contains("compressés (gzip)"),
        "message"
    );
}

#[test]
fn r5_adresses_permises_tirees_des_serveurs() {
    let definition = kafka();
    let allowed = |subject: &str, brokers: &str| {
        run::allowed(
            &definition,
            subject,
            &values(&[("mode", "Publier"), ("brokers", brokers)]),
        )
    };
    assert_eq!(
        allowed(TOPIC, "kafka-1:9093, kafka-2"),
        vec!["kafka-1:9093", "kafka-2:9092"]
    );
    assert_eq!(
        allowed("kafka://recette:9094/orders.paid", ""),
        vec!["recette:9094"]
    );
    assert!(allowed(TOPIC, "").is_empty());
}

#[test]
fn vrai_serveur_kafka_si_fourni() {
    // `ARNOD_KAFKA_TEST=hôte:port` et un topic `arnod-test` existant : publie puis relit.
    let Ok(address) = std::env::var("ARNOD_KAFKA_TEST") else {
        return;
    };
    let unique = format!(
        "{}",
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("heure")
            .as_nanos()
    );
    let published = run::execute(
        &kafka(),
        "arnod-test",
        &values(&[
            ("mode", "Publier"),
            ("brokers", &address),
            ("key", &unique),
            ("value", &format!(r#"{{"run":"{unique}","status":"PAID"}}"#)),
        ]),
    );
    assert!(published.ok, "{published:?}");
    let received = run::execute(
        &kafka(),
        "arnod-test",
        &values(&[
            ("mode", "Attendre"),
            ("from", "Début du topic"),
            ("brokers", &address),
            ("match", &format!("run = {unique} et status = PAID")),
            ("timeout", "20 s"),
        ]),
    );
    assert!(received.ok, "{received:?}");
}
