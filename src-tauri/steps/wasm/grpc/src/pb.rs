//! Protobuf en binaire, depuis et vers le JSON (correspondance JSON de protobuf : noms en
//! `lowerCamelCase` ou d'origine à l'entrée, `lowerCamelCase` à la sortie ; entiers 64 bits en
//! chaîne ; octets en base64 ; énumérations par leur nom).

use alloc::borrow::ToOwned;
use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec::Vec;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Map, Number, Value};

use crate::proto::{Field, Kind, Schema};

const MAX_DEPTH: usize = 64;

// --- Écriture ---

fn varint(out: &mut Vec<u8>, mut v: u64) {
    while v >= 0x80 {
        out.push((v as u8) | 0x80);
        v >>= 7;
    }
    out.push(v as u8);
}

fn tag(out: &mut Vec<u8>, number: u32, wire: u8) {
    varint(out, (u64::from(number) << 3) | u64::from(wire));
}

fn wire_of(kind: &Kind) -> u8 {
    match kind {
        Kind::Double | Kind::Fixed64 | Kind::Sfixed64 => 1,
        Kind::Float | Kind::Fixed32 | Kind::Sfixed32 => 5,
        Kind::String | Kind::Bytes | Kind::Message(_) => 2,
        _ => 0,
    }
}

/// Message `full` écrit depuis l'objet JSON `value`.
pub fn encode(schema: &Schema, full: &str, value: &Value) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    encode_into(schema, full, value, &mut out, 0, "")?;
    Ok(out)
}

fn encode_into(
    schema: &Schema,
    full: &str,
    value: &Value,
    out: &mut Vec<u8>,
    depth: usize,
    path: &str,
) -> Result<(), String> {
    if depth > MAX_DEPTH {
        return Err("message trop profond".to_owned());
    }
    let message = schema
        .messages
        .get(full)
        .ok_or_else(|| format!("message {full} inconnu"))?;
    let object = match value {
        Value::Object(o) => o,
        Value::Null => return Ok(()),
        _ => return Err(format!("{} : un objet JSON est attendu ({full})", at(path))),
    };
    // Champs écrits dans l'ordre de leur numéro, comme les sérialiseurs de référence.
    let mut chosen: Vec<(&Field, &String, &Value)> = Vec::new();
    for (key, item) in object {
        let field = message
            .fields
            .iter()
            .find(|f| f.json_name == *key || f.name == *key)
            .ok_or_else(|| {
                let known: Vec<&str> = message.fields.iter().map(|f| f.json_name.as_str()).collect();
                format!(
                    "{} : champ « {key} » inconnu de {full} (champs : {})",
                    at(path),
                    known.join(", ")
                )
            })?;
        if !item.is_null() {
            chosen.push((field, key, item));
        }
    }
    chosen.sort_by_key(|(field, _, _)| field.number);
    for (field, key, item) in chosen {
        let here = if path.is_empty() {
            key.clone()
        } else {
            format!("{path}.{key}")
        };
        encode_field(schema, field, item, out, depth, &here)?;
    }
    Ok(())
}

fn at(path: &str) -> String {
    if path.is_empty() {
        "message".to_owned()
    } else {
        format!("« {path} »")
    }
}

fn encode_field(
    schema: &Schema,
    field: &Field,
    value: &Value,
    out: &mut Vec<u8>,
    depth: usize,
    path: &str,
) -> Result<(), String> {
    if let Some(map) = &field.map {
        let (key_kind, value_kind) = (&map.0, &map.1);
        let Value::Object(entries) = value else {
            return Err(format!("« {path} » : un objet JSON est attendu (map)"));
        };
        for (k, v) in entries {
            let mut entry = Vec::new();
            let key_value = match key_kind {
                Kind::String => Value::String(k.clone()),
                Kind::Bool => Value::Bool(k == "true"),
                _ => Value::String(k.clone()),
            };
            single(schema, key_kind, 1, &key_value, &mut entry, depth, path)?;
            single(schema, value_kind, 2, v, &mut entry, depth, path)?;
            tag(out, field.number, 2);
            varint(out, entry.len() as u64);
            out.extend_from_slice(&entry);
        }
        return Ok(());
    }
    if field.repeated {
        let Value::Array(items) = value else {
            return Err(format!("« {path} » : une liste JSON est attendue"));
        };
        if field.packed {
            let mut packed = Vec::new();
            for item in items {
                scalar(schema, &field.kind, item, &mut packed, path)?;
            }
            tag(out, field.number, 2);
            varint(out, packed.len() as u64);
            out.extend_from_slice(&packed);
        } else {
            for item in items {
                single(schema, &field.kind, field.number, item, out, depth, path)?;
            }
        }
        return Ok(());
    }
    single(schema, &field.kind, field.number, value, out, depth, path)
}

fn single(
    schema: &Schema,
    kind: &Kind,
    number: u32,
    value: &Value,
    out: &mut Vec<u8>,
    depth: usize,
    path: &str,
) -> Result<(), String> {
    tag(out, number, wire_of(kind));
    match kind {
        Kind::Message(full) => {
            let mut inner = Vec::new();
            encode_into(schema, full, value, &mut inner, depth + 1, path)?;
            varint(out, inner.len() as u64);
            out.extend_from_slice(&inner);
            Ok(())
        }
        Kind::String => {
            let Value::String(s) = value else {
                return Err(format!("« {path} » : une chaîne est attendue"));
            };
            varint(out, s.len() as u64);
            out.extend_from_slice(s.as_bytes());
            Ok(())
        }
        Kind::Bytes => {
            let Value::String(s) = value else {
                return Err(format!("« {path} » : des octets en base64 sont attendus"));
            };
            let bytes = STANDARD
                .decode(s.as_bytes())
                .map_err(|_| format!("« {path} » : base64 illisible"))?;
            varint(out, bytes.len() as u64);
            out.extend_from_slice(&bytes);
            Ok(())
        }
        _ => scalar(schema, kind, value, out, path),
    }
}

fn integer(value: &Value, path: &str) -> Result<i128, String> {
    let bad = || format!("« {path} » : un entier est attendu");
    match value {
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                Ok(i128::from(i))
            } else if let Some(u) = n.as_u64() {
                Ok(i128::from(u))
            } else {
                let f = n.as_f64().ok_or_else(bad)?;
                if f == (f as i128) as f64 {
                    Ok(f as i128)
                } else {
                    Err(bad())
                }
            }
        }
        Value::String(s) => s.trim().parse::<i128>().map_err(|_| bad()),
        _ => Err(bad()),
    }
}

fn float(value: &Value, path: &str) -> Result<f64, String> {
    match value {
        Value::Number(n) => n
            .as_f64()
            .ok_or_else(|| format!("« {path} » : un nombre est attendu")),
        Value::String(s) => match s.as_str() {
            "NaN" => Ok(f64::NAN),
            "Infinity" => Ok(f64::INFINITY),
            "-Infinity" => Ok(f64::NEG_INFINITY),
            other => other
                .parse::<f64>()
                .map_err(|_| format!("« {path} » : un nombre est attendu")),
        },
        _ => Err(format!("« {path} » : un nombre est attendu")),
    }
}

fn range(v: i128, min: i128, max: i128, path: &str) -> Result<i128, String> {
    if v < min || v > max {
        Err(format!("« {path} » : {v} hors des limites du type"))
    } else {
        Ok(v)
    }
}

/// Valeur scalaire seule (sans étiquette), pour un champ simple ou une liste compacte.
fn scalar(
    schema: &Schema,
    kind: &Kind,
    value: &Value,
    out: &mut Vec<u8>,
    path: &str,
) -> Result<(), String> {
    const I32: (i128, i128) = (i32::MIN as i128, i32::MAX as i128);
    const I64: (i128, i128) = (i64::MIN as i128, i64::MAX as i128);
    const U32: (i128, i128) = (0, u32::MAX as i128);
    const U64: (i128, i128) = (0, u64::MAX as i128);
    match kind {
        Kind::Int32 => {
            let v = range(integer(value, path)?, I32.0, I32.1, path)? as i64;
            varint(out, v as u64);
        }
        Kind::Int64 => {
            let v = range(integer(value, path)?, I64.0, I64.1, path)? as i64;
            varint(out, v as u64);
        }
        Kind::Uint32 => varint(out, range(integer(value, path)?, U32.0, U32.1, path)? as u64),
        Kind::Uint64 => varint(out, range(integer(value, path)?, U64.0, U64.1, path)? as u64),
        Kind::Sint32 | Kind::Sint64 => {
            let (min, max) = if *kind == Kind::Sint32 { I32 } else { I64 };
            let v = range(integer(value, path)?, min, max, path)? as i64;
            varint(out, ((v << 1) ^ (v >> 63)) as u64);
        }
        Kind::Bool => match value {
            Value::Bool(b) => varint(out, u64::from(*b)),
            _ => return Err(format!("« {path} » : true ou false est attendu")),
        },
        Kind::Enum(full) => {
            let number = match value {
                Value::String(name) => schema.enum_number(full, name).ok_or_else(|| {
                    format!("« {path} » : « {name} » n'est pas une valeur de {full}")
                })?,
                other => range(integer(other, path)?, I32.0, I32.1, path)? as i32,
            };
            varint(out, i64::from(number) as u64);
        }
        Kind::Fixed32 => {
            out.extend_from_slice(&(range(integer(value, path)?, U32.0, U32.1, path)? as u32).to_le_bytes())
        }
        Kind::Sfixed32 => {
            out.extend_from_slice(&(range(integer(value, path)?, I32.0, I32.1, path)? as i32).to_le_bytes())
        }
        Kind::Fixed64 => {
            out.extend_from_slice(&(range(integer(value, path)?, U64.0, U64.1, path)? as u64).to_le_bytes())
        }
        Kind::Sfixed64 => {
            out.extend_from_slice(&(range(integer(value, path)?, I64.0, I64.1, path)? as i64).to_le_bytes())
        }
        Kind::Float => out.extend_from_slice(&(float(value, path)? as f32).to_le_bytes()),
        Kind::Double => out.extend_from_slice(&float(value, path)?.to_le_bytes()),
        Kind::String | Kind::Bytes | Kind::Message(_) => {
            return Err(format!("« {path} » : ne se range pas en liste compacte"));
        }
    }
    Ok(())
}

// --- Lecture ---

struct Reader<'a> {
    data: &'a [u8],
    at: usize,
}

const SHORT: &str = "réponse protobuf coupée";

impl<'a> Reader<'a> {
    fn varint(&mut self) -> Result<u64, String> {
        let mut v: u64 = 0;
        for shift in (0..64).step_by(7) {
            let b = *self.data.get(self.at).ok_or_else(|| SHORT.to_owned())?;
            self.at += 1;
            v |= u64::from(b & 0x7f) << shift;
            if b & 0x80 == 0 {
                return Ok(v);
            }
        }
        Err("entier protobuf illisible".to_owned())
    }

    fn take(&mut self, n: usize) -> Result<&'a [u8], String> {
        let out = self
            .data
            .get(self.at..self.at + n)
            .ok_or_else(|| SHORT.to_owned())?;
        self.at += n;
        Ok(out)
    }
}

/// Message `full` lu depuis `data`, en objet JSON.
pub fn decode(schema: &Schema, full: &str, data: &[u8]) -> Result<Value, String> {
    decode_at(schema, full, data, 0)
}

fn decode_at(schema: &Schema, full: &str, data: &[u8], depth: usize) -> Result<Value, String> {
    if depth > MAX_DEPTH {
        return Err("message trop profond".to_owned());
    }
    let message = schema
        .messages
        .get(full)
        .ok_or_else(|| format!("message {full} inconnu"))?;
    let mut object = Map::new();
    let mut r = Reader { data, at: 0 };
    while r.at < data.len() {
        let key = r.varint()?;
        let number = (key >> 3) as u32;
        let wire = (key & 7) as u8;
        let raw: Raw = match wire {
            0 => Raw::Varint(r.varint()?),
            1 => {
                let mut b = [0u8; 8];
                b.copy_from_slice(r.take(8)?);
                Raw::Fixed64(u64::from_le_bytes(b))
            }
            2 => {
                let n = r.varint()? as usize;
                Raw::Bytes(r.take(n)?)
            }
            5 => {
                let mut b = [0u8; 4];
                b.copy_from_slice(r.take(4)?);
                Raw::Fixed32(u32::from_le_bytes(b))
            }
            other => return Err(format!("type de champ protobuf {other} non lu")),
        };
        let Some(field) = message.fields.iter().find(|f| f.number == number) else {
            continue;
        };
        if let Some(map) = &field.map {
            let Raw::Bytes(entry) = raw else {
                return Err(format!("entrée de « {} » illisible", field.json_name));
            };
            let (k, v) = map_entry(schema, &map.0, &map.1, entry, depth)?;
            let slot = object
                .entry(field.json_name.clone())
                .or_insert_with(|| Value::Object(Map::new()));
            if let Value::Object(m) = slot {
                m.insert(k, v);
            }
            continue;
        }
        let values = match (&raw, field.kind.packable()) {
            (Raw::Bytes(bytes), true) => packed(schema, &field.kind, bytes)?,
            _ => Vec::from([value_of(schema, &field.kind, &raw, depth)?]),
        };
        if field.repeated {
            let slot = object
                .entry(field.json_name.clone())
                .or_insert_with(|| Value::Array(Vec::new()));
            if let Value::Array(list) = slot {
                list.extend(values);
            }
        } else if let Some(last) = values.into_iter().last() {
            // Un message répété est fusionné ; on garde la dernière valeur, comme protoc pour
            // un scalaire.
            object.insert(field.json_name.clone(), last);
        }
    }
    Ok(Value::Object(object))
}

enum Raw<'a> {
    Varint(u64),
    Fixed64(u64),
    Fixed32(u32),
    Bytes(&'a [u8]),
}

fn map_entry(
    schema: &Schema,
    key_kind: &Kind,
    value_kind: &Kind,
    data: &[u8],
    depth: usize,
) -> Result<(String, Value), String> {
    let mut r = Reader { data, at: 0 };
    let mut key = Value::String(String::new());
    let mut value = default_of(schema, value_kind);
    while r.at < data.len() {
        let tag = r.varint()?;
        let raw = match tag & 7 {
            0 => Raw::Varint(r.varint()?),
            1 => {
                let mut b = [0u8; 8];
                b.copy_from_slice(r.take(8)?);
                Raw::Fixed64(u64::from_le_bytes(b))
            }
            2 => {
                let n = r.varint()? as usize;
                Raw::Bytes(r.take(n)?)
            }
            5 => {
                let mut b = [0u8; 4];
                b.copy_from_slice(r.take(4)?);
                Raw::Fixed32(u32::from_le_bytes(b))
            }
            other => return Err(format!("type de champ protobuf {other} non lu")),
        };
        match tag >> 3 {
            1 => key = value_of(schema, key_kind, &raw, depth)?,
            2 => value = value_of(schema, value_kind, &raw, depth)?,
            _ => {}
        }
    }
    let key = match key {
        Value::String(s) => s,
        other => other.to_string(),
    };
    Ok((key, value))
}

fn default_of(schema: &Schema, kind: &Kind) -> Value {
    match kind {
        Kind::String | Kind::Bytes => Value::String(String::new()),
        Kind::Bool => Value::Bool(false),
        Kind::Int64 | Kind::Uint64 | Kind::Sint64 | Kind::Fixed64 | Kind::Sfixed64 => {
            Value::String("0".to_owned())
        }
        Kind::Message(_) => Value::Object(Map::new()),
        Kind::Enum(full) => schema
            .enum_name(full, 0)
            .map_or(Value::from(0), |n| Value::String(n.to_owned())),
        _ => Value::from(0),
    }
}

fn packed(schema: &Schema, kind: &Kind, data: &[u8]) -> Result<Vec<Value>, String> {
    let mut r = Reader { data, at: 0 };
    let mut out = Vec::new();
    while r.at < data.len() {
        let raw = match wire_of(kind) {
            1 => {
                let mut b = [0u8; 8];
                b.copy_from_slice(r.take(8)?);
                Raw::Fixed64(u64::from_le_bytes(b))
            }
            5 => {
                let mut b = [0u8; 4];
                b.copy_from_slice(r.take(4)?);
                Raw::Fixed32(u32::from_le_bytes(b))
            }
            _ => Raw::Varint(r.varint()?),
        };
        out.push(value_of(schema, kind, &raw, 0)?);
    }
    Ok(out)
}

fn float_value(f: f64) -> Value {
    if f.is_nan() {
        Value::String("NaN".to_owned())
    } else if f.is_infinite() {
        Value::String(if f > 0.0 { "Infinity" } else { "-Infinity" }.to_owned())
    } else {
        Number::from_f64(f).map_or(Value::Null, Value::Number)
    }
}

fn value_of(schema: &Schema, kind: &Kind, raw: &Raw, depth: usize) -> Result<Value, String> {
    let mismatch = || "type de champ protobuf inattendu".to_owned();
    Ok(match (kind, raw) {
        (Kind::Int32, Raw::Varint(v)) => Value::from(*v as i64 as i32),
        (Kind::Int64, Raw::Varint(v)) => Value::String((*v as i64).to_string()),
        (Kind::Uint32, Raw::Varint(v)) => Value::from(*v as u32),
        (Kind::Uint64, Raw::Varint(v)) => Value::String(v.to_string()),
        (Kind::Sint32, Raw::Varint(v)) => Value::from(((v >> 1) as i64 ^ -((v & 1) as i64)) as i32),
        (Kind::Sint64, Raw::Varint(v)) => {
            Value::String(((v >> 1) as i64 ^ -((v & 1) as i64)).to_string())
        }
        (Kind::Bool, Raw::Varint(v)) => Value::Bool(*v != 0),
        (Kind::Enum(full), Raw::Varint(v)) => {
            let n = *v as i64 as i32;
            schema
                .enum_name(full, n)
                .map_or(Value::from(n), |name| Value::String(name.to_owned()))
        }
        (Kind::Fixed32, Raw::Fixed32(v)) => Value::from(*v),
        (Kind::Sfixed32, Raw::Fixed32(v)) => Value::from(*v as i32),
        (Kind::Float, Raw::Fixed32(v)) => float_value(f64::from(f32::from_bits(*v))),
        (Kind::Fixed64, Raw::Fixed64(v)) => Value::String(v.to_string()),
        (Kind::Sfixed64, Raw::Fixed64(v)) => Value::String((*v as i64).to_string()),
        (Kind::Double, Raw::Fixed64(v)) => float_value(f64::from_bits(*v)),
        (Kind::String, Raw::Bytes(b)) => Value::String(String::from_utf8_lossy(b).into_owned()),
        (Kind::Bytes, Raw::Bytes(b)) => Value::String(STANDARD.encode(b)),
        (Kind::Message(full), Raw::Bytes(b)) => decode_at(schema, full, b, depth + 1)?,
        _ => return Err(mismatch()),
    })
}
