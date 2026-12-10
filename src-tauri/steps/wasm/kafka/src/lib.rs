//! Nature Kafka d'Arnod (V6 lot E, `docs/plan-v6.md`, NA3) : publier un message sur un topic, ou
//! attendre un message qui correspond (clé, condition sur le contenu), à partir de maintenant ou
//! du début du topic. Protocole Kafka écrit à la main : ApiVersions, Metadata, Produce (v3),
//! ListOffsets (v1) et Fetch (v4), lots de messages en version 2 (CRC-32C, entiers variables),
//! sans compression ni transactions (R5 : seuls les serveurs de l'étape sont joints).
//!
//! Entrée : `{ subject, values, now }` (topic ; `mode`, `from`, `brokers`, `key`, `value`,
//! `match`, `timeout` ; `now` : heure du poste en millisecondes Unix). Sortie : `{ ok, summary,
//! columns, rows, rowCount, message }` ou `{ ok: false, message, code }`.

#![no_std]

extern crate alloc;

mod check;
mod wire;

use alloc::borrow::ToOwned;
use alloc::collections::BTreeMap;
use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec::Vec;

use arnod_step_abi::{Conn, now_ms, random};
use serde::Deserialize;
use serde_json::{Value, json};

use wire::{Reader, Writer};

arnod_step_abi::entry!(run);

const PRODUCE: i16 = 0;
const FETCH: i16 = 1;
const LIST_OFFSETS: i16 = 2;
const METADATA: i16 = 3;
const API_VERSIONS: i16 = 18;

/// Lu au plus par une demande de messages (par partition et en tout).
const FETCH_BYTES: i32 = 1_048_576;
/// Marge gardée avant le délai du cœur, pour dire soi-même ce qui n'est pas venu.
const MARGIN_MS: i64 = 400;

#[derive(Deserialize)]
struct Input {
    subject: String,
    #[serde(default)]
    values: BTreeMap<String, String>,
    #[serde(default)]
    now: Option<i64>,
}

/// Erreur : message en français et code Kafka éventuel.
struct Failure {
    message: String,
    code: Option<String>,
}

impl From<String> for Failure {
    fn from(message: String) -> Self {
        Self {
            message,
            code: None,
        }
    }
}

fn kafka_error(what: &str, code: i16) -> Failure {
    Failure {
        message: format!("{what} : {}.", error_text(code)),
        code: Some(format!("{} ({code})", error_name(code))),
    }
}

fn error_name(code: i16) -> &'static str {
    match code {
        1 => "OFFSET_OUT_OF_RANGE",
        2 => "CORRUPT_MESSAGE",
        3 => "UNKNOWN_TOPIC_OR_PARTITION",
        5 => "LEADER_NOT_AVAILABLE",
        6 => "NOT_LEADER_OR_FOLLOWER",
        7 => "REQUEST_TIMED_OUT",
        10 => "MESSAGE_TOO_LARGE",
        17 => "INVALID_TOPIC_EXCEPTION",
        19 => "NOT_ENOUGH_REPLICAS",
        29 => "TOPIC_AUTHORIZATION_FAILED",
        31 => "CLUSTER_AUTHORIZATION_FAILED",
        35 => "UNSUPPORTED_VERSION",
        87 => "INVALID_RECORD",
        _ => "ERREUR_KAFKA",
    }
}

fn error_text(code: i16) -> String {
    match code {
        1 => "position hors du topic".to_owned(),
        2 => "message corrompu".to_owned(),
        3 => "topic ou partition inconnus du serveur".to_owned(),
        5 => "la partition n'a pas encore de leader, réessayez".to_owned(),
        6 => "ce serveur n'est plus le leader de la partition, réessayez".to_owned(),
        7 => "le serveur n'a pas répondu à temps".to_owned(),
        10 => "message trop gros pour le serveur".to_owned(),
        17 => "nom de topic invalide".to_owned(),
        19 => "pas assez de réplicas pour accepter le message".to_owned(),
        29 => "accès au topic refusé".to_owned(),
        31 => "accès au cluster refusé".to_owned(),
        35 => "version du protocole refusée par le serveur".to_owned(),
        87 => "message refusé par le serveur".to_owned(),
        other => format!("erreur Kafka {other}"),
    }
}

fn run(input: &[u8]) -> Vec<u8> {
    let out = match serde_json::from_slice::<Input>(input) {
        Ok(input) => match execute(&input) {
            Ok(value) => value,
            Err(failure) => {
                json!({ "ok": false, "message": failure.message, "code": failure.code })
            }
        },
        Err(error) => json!({ "ok": false, "message": format!("Entrée illisible : {error}.") }),
    };
    serde_json::to_vec(&out).unwrap_or_default()
}

/// Topic et serveurs : `orders.paid`, ou `kafka://hôte:port/orders.paid` (serveurs de
/// l'adresse quand le champ « Serveurs » est vide).
fn target(subject: &str, brokers: &str) -> Result<(String, Vec<String>), String> {
    let subject = subject.trim();
    let (topic, from_subject) = match subject.strip_prefix("kafka://") {
        Some(rest) => match rest.rsplit_once('/') {
            Some((hosts, topic)) => (topic.trim(), hosts),
            None => (rest.trim(), ""),
        },
        None => (subject, ""),
    };
    if topic.is_empty() {
        return Err("Topic vide.".to_owned());
    }
    let written = if brokers.trim().is_empty() {
        from_subject
    } else {
        brokers
    };
    let list: Vec<String> = written
        .split([',', ';', ' ', '\n'])
        .map(str::trim)
        .filter(|b| !b.is_empty())
        .map(|b| {
            let b = b.split_once("://").map_or(b, |(_, rest)| rest);
            if b.rsplit_once(':')
                .is_some_and(|(_, p)| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()))
            {
                b.to_owned()
            } else {
                format!("{b}:9092")
            }
        })
        .collect();
    if list.is_empty() {
        return Err("Serveurs vides : écrivez hôte:port (par exemple kafka:9092).".to_owned());
    }
    Ok((topic.to_owned(), list))
}

/// « 30 s », « 500 ms », « 2 min », « 45 » : le délai du cœur, relu pour s'arrêter avant lui.
fn timeout_ms(text: &str) -> i64 {
    let text = text.trim();
    let split = text
        .find(|c: char| !c.is_ascii_digit())
        .unwrap_or(text.len());
    let (number, unit) = text.split_at(split);
    let Ok(number) = number.parse::<i64>() else {
        return 30_000;
    };
    match unit.trim() {
        "ms" => number,
        "min" | "minute" | "minutes" => number * 60_000,
        _ => number * 1000,
    }
}

/// Une connexion à un serveur Kafka, avec son numéro de corrélation.
struct Broker {
    conn: Conn,
    address: String,
    correlation: i32,
}

impl Broker {
    fn open(address: &str) -> Result<Self, String> {
        Ok(Self {
            conn: Conn::connect(address)?,
            address: address.to_owned(),
            correlation: 0,
        })
    }

    /// Envoie une demande et rend le corps de la réponse (en-tête de réponse version 0).
    fn call(&mut self, api: i16, version: i16, body: &[u8]) -> Result<Vec<u8>, String> {
        self.correlation += 1;
        let mut head = Writer::default();
        head.i16(api);
        head.i16(version);
        head.i32(self.correlation);
        head.string(Some("arnod"));
        let mut frame = Writer::default();
        frame.i32((head.bytes.len() + body.len()) as i32);
        frame.raw(&head.bytes);
        frame.raw(body);
        self.conn
            .write_all(&frame.bytes)
            .map_err(|e| self.lost(&e))?;
        let size = self.conn.read_exact(4).map_err(|e| self.lost(&e))?;
        let size = i32::from_be_bytes([size[0], size[1], size[2], size[3]]);
        if !(4..=64 * 1_048_576).contains(&size) {
            return Err(format!(
                "réponse de {} illisible (taille {size})",
                self.address
            ));
        }
        let mut response = self
            .conn
            .read_exact(size as usize)
            .map_err(|e| self.lost(&e))?;
        let correlation = i32::from_be_bytes([response[0], response[1], response[2], response[3]]);
        if correlation != self.correlation {
            return Err(format!("réponse de {} hors de propos", self.address));
        }
        response.drain(..4);
        Ok(response)
    }

    fn lost(&self, error: &str) -> String {
        if error.contains("fermée") {
            format!(
                "{} a fermé la connexion : il demande peut-être une authentification SASL ou TLS, pas encore gérées par cette version",
                self.address
            )
        } else {
            format!("{} : {error}", self.address)
        }
    }
}

/// Versions des demandes que le serveur accepte (ApiVersions v0, comprise de tous).
fn api_versions(broker: &mut Broker) -> Result<BTreeMap<i16, (i16, i16)>, Failure> {
    let body = broker.call(API_VERSIONS, 0, &[])?;
    let mut r = Reader::new(&body);
    let error = r.i16()?;
    if error != 0 {
        return Err(kafka_error("Versions du protocole", error));
    }
    let mut versions = BTreeMap::new();
    for _ in 0..r.array()? {
        let key = r.i16()?;
        let min = r.i16()?;
        let max = r.i16()?;
        versions.insert(key, (min, max));
    }
    Ok(versions)
}

/// Version choisie dans `wanted` (de la plus haute à la plus basse), sinon une erreur claire.
fn pick(
    versions: &BTreeMap<i16, (i16, i16)>,
    api: i16,
    wanted: core::ops::RangeInclusive<i16>,
    name: &str,
) -> Result<i16, String> {
    let (min, max) = versions.get(&api).copied().unwrap_or((-1, -1));
    wanted
        .rev()
        .find(|v| (min..=max).contains(v))
        .ok_or_else(|| {
            format!("le serveur ne parle pas une version de {name} que lit Arnod (il accepte {min} à {max})")
        })
}

struct Partition {
    index: i32,
    leader: i32,
}

struct Metadata {
    brokers: BTreeMap<i32, String>,
    partitions: Vec<Partition>,
}

fn metadata(broker: &mut Broker, version: i16, topic: &str) -> Result<Metadata, Failure> {
    let mut last = 0;
    // Un topic tout juste créé n'a pas toujours son leader : quelques nouvelles demandes.
    for _ in 0..5 {
        let mut w = Writer::default();
        w.i32(1);
        w.string(Some(topic));
        if version >= 4 {
            w.bool(false);
        }
        if version >= 8 {
            w.bool(false);
            w.bool(false);
        }
        let body = broker.call(METADATA, version, &w.bytes)?;
        let mut r = Reader::new(&body);
        if version >= 3 {
            r.i32()?;
        }
        let mut brokers = BTreeMap::new();
        for _ in 0..r.array()? {
            let id = r.i32()?;
            let host = r.string()?.unwrap_or_default();
            let port = r.i32()?;
            r.string()?;
            brokers.insert(id, format!("{host}:{port}"));
        }
        if version >= 2 {
            r.string()?;
        }
        r.i32()?;
        let mut partitions = Vec::new();
        let mut error = 0;
        for _ in 0..r.array()? {
            let topic_error = r.i16()?;
            r.string()?;
            r.bool()?;
            for _ in 0..r.array()? {
                let partition_error = r.i16()?;
                let index = r.i32()?;
                let leader = r.i32()?;
                if version >= 7 {
                    r.i32()?;
                }
                r.skip_i32_array()?;
                r.skip_i32_array()?;
                if version >= 5 {
                    r.skip_i32_array()?;
                }
                if partition_error != 0 && partition_error != 9 && error == 0 {
                    error = partition_error;
                }
                partitions.push(Partition { index, leader });
            }
            if version >= 8 {
                r.i32()?;
            }
            if topic_error != 0 {
                error = topic_error;
            }
        }
        if error == 0 && !partitions.is_empty() && partitions.iter().all(|p| p.leader >= 0) {
            partitions.sort_by_key(|p| p.index);
            return Ok(Metadata {
                brokers,
                partitions,
            });
        }
        last = error;
        if error != 5 && error != 0 {
            break;
        }
    }
    if last == 3 {
        return Err(Failure {
            message: format!("Topic « {topic} » inconnu du serveur."),
            code: Some(format!("{} (3)", error_name(3))),
        });
    }
    Err(kafka_error(
        &format!("Topic « {topic} »"),
        if last == 0 { 5 } else { last },
    ))
}

/// Connexions ouvertes, par numéro de serveur.
struct Pool {
    bootstrap: Broker,
    servers: Vec<String>,
    by_id: BTreeMap<i32, Broker>,
}

impl Pool {
    fn leader(&mut self, meta: &Metadata, id: i32) -> Result<&mut Broker, Failure> {
        let Some(address) = meta.brokers.get(&id) else {
            return Err(format!("le serveur {id} n'est pas décrit par le cluster").into());
        };
        if same_address(address, &self.bootstrap.address) {
            return Ok(&mut self.bootstrap);
        }
        if !self.by_id.contains_key(&id) {
            let broker = Broker::open(address).map_err(|error| {
                if self.servers.iter().any(|s| same_address(s, address)) {
                    error
                } else {
                    format!(
                        "Le serveur {id} du cluster s'annonce comme {address}, que les serveurs de l'étape ne nomment pas : ajoutez-le à « Serveurs »"
                    )
                }
            })?;
            self.by_id.insert(id, broker);
        }
        self.by_id
            .get_mut(&id)
            .ok_or_else(|| Failure::from("connexion perdue".to_owned()))
    }
}

fn same_address(a: &str, b: &str) -> bool {
    a.eq_ignore_ascii_case(b)
}

fn connect(servers: &[String]) -> Result<Broker, Failure> {
    let mut errors = Vec::new();
    for server in servers {
        match Broker::open(server) {
            Ok(broker) => return Ok(broker),
            Err(error) => errors.push(format!("{server} : {error}")),
        }
    }
    Err(format!("Aucun serveur Kafka joint ({}).", errors.join(" ; ")).into())
}

fn execute(input: &Input) -> Result<Value, Failure> {
    let started = now_ms();
    let get = |key: &str| input.values.get(key).map_or("", String::as_str);
    let (topic, servers) = target(&input.subject, get("brokers"))?;
    let deadline = started + timeout_ms(get("timeout")).max(1000) - MARGIN_MS;
    let mut bootstrap = connect(&servers)?;
    let versions = api_versions(&mut bootstrap)?;
    let meta_version = pick(&versions, METADATA, 1..=8, "Metadata")?;
    let meta = metadata(&mut bootstrap, meta_version, &topic)?;
    let mut pool = Pool {
        bootstrap,
        servers,
        by_id: BTreeMap::new(),
    };
    let key = get("key");
    if get("mode").trim() == "Publier" {
        pick(&versions, PRODUCE, 3..=3, "Produce")?;
        publish(
            &mut pool,
            &meta,
            &topic,
            key,
            get("value"),
            input.now,
            started,
        )
    } else {
        pick(&versions, FETCH, 4..=4, "Fetch")?;
        pick(&versions, LIST_OFFSETS, 1..=1, "ListOffsets")?;
        let condition = check::Condition::parse(get("match")).map_err(Failure::from)?;
        let from_start = get("from").trim() == "Début du topic";
        wait(
            &mut pool, &meta, &topic, key, &condition, from_start, started, deadline,
        )
    }
}

fn publish(
    pool: &mut Pool,
    meta: &Metadata,
    topic: &str,
    key: &str,
    value: &str,
    now: Option<i64>,
    started: i64,
) -> Result<Value, Failure> {
    let count = meta.partitions.len() as u32;
    let slot = if key.is_empty() {
        let r = random(4);
        u32::from_le_bytes([r[0], r[1], r[2], r[3]]) % count
    } else {
        (wire::murmur2(key.as_bytes()) & 0x7fff_ffff) % count
    } as usize;
    let partition = &meta.partitions[slot];
    let key_bytes = (!key.is_empty()).then_some(key.as_bytes());
    let batch = wire::record_batch(key_bytes, value.as_bytes(), now.unwrap_or(-1));
    let mut w = Writer::default();
    w.string(None);
    w.i16(-1);
    w.i32(10_000);
    w.i32(1);
    w.string(Some(topic));
    w.i32(1);
    w.i32(partition.index);
    w.bytes(Some(&batch));
    let broker = pool.leader(meta, partition.leader)?;
    let body = broker.call(PRODUCE, 3, &w.bytes)?;
    let mut r = Reader::new(&body);
    let mut offset = -1;
    for _ in 0..r.array()? {
        r.string()?;
        for _ in 0..r.array()? {
            r.i32()?;
            let error = r.i16()?;
            let base = r.i64()?;
            r.i64()?;
            if error != 0 {
                return Err(kafka_error("Message refusé", error));
            }
            offset = base;
        }
    }
    let elapsed = now_ms() - started;
    Ok(json!({
        "ok": true,
        "summary": format!("Publié · partition {} · offset {offset} · {elapsed} ms", partition.index),
        "columns": ["Topic", "Partition", "Offset", "Clé"],
        "rows": [[topic, partition.index.to_string(), offset.to_string(), key]],
        "rowCount": 1,
        "message": { "topic": topic, "partition": partition.index, "offset": offset, "key": key },
    }))
}

/// Positions de départ de chaque partition : la fin (maintenant) ou le début du topic.
fn start_offsets(
    pool: &mut Pool,
    meta: &Metadata,
    topic: &str,
    from_start: bool,
) -> Result<BTreeMap<i32, i64>, Failure> {
    let mut offsets = BTreeMap::new();
    let leaders: Vec<i32> = leaders_of(meta);
    for leader in leaders {
        let mut w = Writer::default();
        w.i32(-1);
        w.i32(1);
        w.string(Some(topic));
        let mine: Vec<&Partition> = meta
            .partitions
            .iter()
            .filter(|p| p.leader == leader)
            .collect();
        w.i32(mine.len() as i32);
        for p in &mine {
            w.i32(p.index);
            w.i64(if from_start { -2 } else { -1 });
        }
        let broker = pool.leader(meta, leader)?;
        let body = broker.call(LIST_OFFSETS, 1, &w.bytes)?;
        let mut r = Reader::new(&body);
        for _ in 0..r.array()? {
            r.string()?;
            for _ in 0..r.array()? {
                let index = r.i32()?;
                let error = r.i16()?;
                r.i64()?;
                let offset = r.i64()?;
                if error != 0 {
                    return Err(kafka_error(&format!("Partition {index}"), error));
                }
                offsets.insert(index, offset);
            }
        }
    }
    Ok(offsets)
}

fn leaders_of(meta: &Metadata) -> Vec<i32> {
    let mut leaders: Vec<i32> = meta.partitions.iter().map(|p| p.leader).collect();
    leaders.sort_unstable();
    leaders.dedup();
    leaders
}

#[allow(clippy::too_many_arguments)]
fn wait(
    pool: &mut Pool,
    meta: &Metadata,
    topic: &str,
    key: &str,
    condition: &check::Condition,
    from_start: bool,
    started: i64,
    deadline: i64,
) -> Result<Value, Failure> {
    let mut offsets = start_offsets(pool, meta, topic, from_start)?;
    let leaders = leaders_of(meta);
    let mut seen: u64 = 0;
    let mut last_seen: Option<wire::Record> = None;
    loop {
        for &leader in &leaders {
            let remaining = deadline - now_ms();
            if remaining <= 0 {
                return Err(not_found(
                    topic,
                    key,
                    condition,
                    seen,
                    last_seen.as_ref(),
                    started,
                ));
            }
            let wait_ms = if leaders.len() > 1 {
                remaining.min(500)
            } else {
                remaining.min(5000)
            };
            let mine: Vec<i32> = meta
                .partitions
                .iter()
                .filter(|p| p.leader == leader)
                .map(|p| p.index)
                .collect();
            let mut w = Writer::default();
            w.i32(-1);
            w.i32(wait_ms as i32);
            w.i32(1);
            w.i32(FETCH_BYTES);
            w.i8(0);
            w.i32(1);
            w.string(Some(topic));
            w.i32(mine.len() as i32);
            for index in &mine {
                w.i32(*index);
                w.i64(offsets.get(index).copied().unwrap_or(0));
                w.i32(FETCH_BYTES);
            }
            let broker = pool.leader(meta, leader)?;
            let body = broker.call(FETCH, 4, &w.bytes)?;
            let mut r = Reader::new(&body);
            r.i32()?;
            for _ in 0..r.array()? {
                r.string()?;
                for _ in 0..r.array()? {
                    let index = r.i32()?;
                    let error = r.i16()?;
                    r.i64()?;
                    r.i64()?;
                    let aborted = r.i32()?;
                    for _ in 0..aborted.max(0) {
                        r.i64()?;
                        r.i64()?;
                    }
                    let records = r.bytes()?.unwrap_or_default();
                    if error != 0 {
                        return Err(kafka_error(&format!("Partition {index}"), error));
                    }
                    let from = offsets.get(&index).copied().unwrap_or(0);
                    let (list, next) = wire::read_batches(&records, from).map_err(Failure::from)?;
                    if let Some(next) = next {
                        offsets.insert(index, next.max(from));
                    }
                    for record in list {
                        seen += 1;
                        let key_text = record.key_text();
                        let key_ok = key.is_empty() || key_text.as_deref() == Some(key);
                        if key_ok && condition.matches(&record) {
                            return Ok(received(topic, index, &record, seen, started));
                        }
                        last_seen = Some(record);
                    }
                }
            }
        }
    }
}

fn received(topic: &str, partition: i32, record: &wire::Record, seen: u64, started: i64) -> Value {
    let elapsed = now_ms() - started;
    let value = record.value_text().unwrap_or_default();
    let key = record.key_text().unwrap_or_default();
    let parsed: Value = serde_json::from_str(&value).unwrap_or(Value::Null);
    let headers: Vec<Value> = record
        .headers
        .iter()
        .map(|(k, v)| json!([k, String::from_utf8_lossy(v.as_deref().unwrap_or_default())]))
        .collect();
    let read = if seen > 1 {
        format!(" · {seen} lus")
    } else {
        String::new()
    };
    json!({
        "ok": true,
        "summary": format!(
            "Message reçu · partition {partition} · offset {} · {}{read}",
            record.offset,
            duration(elapsed)
        ),
        "columns": ["Partition", "Offset", "Clé", "Contenu"],
        "rows": [[partition.to_string(), record.offset.to_string(), key, value]],
        "rowCount": 1,
        "message": {
            "topic": topic,
            "partition": partition,
            "offset": record.offset,
            "timestamp": record.timestamp,
            "key": record.key_text(),
            "value": value,
            "json": parsed,
            "headers": headers,
        },
    })
}

fn not_found(
    topic: &str,
    key: &str,
    condition: &check::Condition,
    seen: u64,
    last: Option<&wire::Record>,
    started: i64,
) -> Failure {
    let elapsed = duration(now_ms() - started);
    let what = match (key.is_empty(), condition.is_empty()) {
        (true, true) => "Aucun message".to_owned(),
        (false, true) => format!("Aucun message de clé « {key} »"),
        (true, false) => format!("Aucun message où {}", condition.text()),
        (false, false) => format!("Aucun message de clé « {key} » où {}", condition.text()),
    };
    let read = match seen {
        0 => "aucun message lu".to_owned(),
        1 => "1 message lu".to_owned(),
        n => format!("{n} messages lus"),
    };
    let last = last
        .map(|r| {
            let mut value = r.value_text().unwrap_or_default();
            if value.chars().count() > 120 {
                value = value.chars().take(120).collect::<String>() + "…";
            }
            format!(" Dernier lu : {value}")
        })
        .unwrap_or_default();
    Failure {
        message: format!("{what} sur « {topic} » en {elapsed} ({read}).{last}"),
        code: None,
    }
}

/// « 340 ms », « 1,2 s ».
fn duration(ms: i64) -> String {
    if ms < 1000 {
        format!("{ms} ms")
    } else {
        format!("{},{} s", ms / 1000, (ms % 1000) / 100)
    }
}
