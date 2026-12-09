//! « Message attendu si » : `value.status = PAID`, `status != CANCELLED`, `items[0].sku =
//! "A-1"`, `key = ord_8812`, `contenu contient PAID` ; plusieurs conditions jointes par « et »
//! (ou `&&`). Un texte sans opérateur doit paraître dans le contenu du message.

use alloc::borrow::ToOwned;
use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec::Vec;

use serde_json::Value;

use crate::wire::Record;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Op {
    Equals,
    Differs,
    Contains,
}

struct Clause {
    /// `None` : le contenu entier ; `Some(["key"])` : la clé ; sinon un chemin dans le JSON.
    path: Option<Vec<Segment>>,
    on_key: bool,
    op: Op,
    expected: String,
}

enum Segment {
    Field(String),
    Index(usize),
}

pub struct Condition {
    clauses: Vec<Clause>,
    text: String,
}

impl Condition {
    pub fn parse(text: &str) -> Result<Self, String> {
        let text = text.trim();
        let mut clauses = Vec::new();
        if !text.is_empty() {
            for part in split_and(text) {
                clauses.push(clause(part.trim())?);
            }
        }
        Ok(Self {
            clauses,
            text: text.to_owned(),
        })
    }

    pub fn is_empty(&self) -> bool {
        self.clauses.is_empty()
    }

    pub fn text(&self) -> &str {
        &self.text
    }

    pub fn matches(&self, record: &Record) -> bool {
        if self.clauses.is_empty() {
            return true;
        }
        let value = record.value_text().unwrap_or_default();
        let parsed: Option<Value> = serde_json::from_str(&value).ok();
        let key = record.key_text();
        self.clauses.iter().all(|c| {
            let actual: Option<String> = if c.on_key {
                key.clone()
            } else {
                match &c.path {
                    None => Some(value.clone()),
                    Some(path) => parsed.as_ref().and_then(|v| lookup(v, path)),
                }
            };
            match (c.op, actual) {
                (Op::Equals, Some(a)) => a == c.expected,
                (Op::Differs, Some(a)) => a != c.expected,
                (Op::Differs, None) => true,
                (Op::Contains, Some(a)) => a.contains(c.expected.as_str()),
                _ => false,
            }
        })
    }
}

fn split_and(text: &str) -> Vec<&str> {
    let mut parts = Vec::new();
    let mut rest = text;
    loop {
        let at = [" et ", " && ", " ET "]
            .iter()
            .filter_map(|sep| rest.find(sep).map(|i| (i, sep.len())))
            .min();
        match at {
            Some((i, len)) => {
                parts.push(&rest[..i]);
                rest = &rest[i + len..];
            }
            None => {
                parts.push(rest);
                return parts;
            }
        }
    }
}

fn clause(text: &str) -> Result<Clause, String> {
    let found = [
        (" contient ", Op::Contains),
        ("!=", Op::Differs),
        ("==", Op::Equals),
        ("=", Op::Equals),
    ]
    .iter()
    .find_map(|(sep, op)| text.find(sep).map(|i| (i, sep.len(), *op)));
    let Some((at, len, op)) = found else {
        return Ok(Clause {
            path: None,
            on_key: false,
            op: Op::Contains,
            expected: unquote(text),
        });
    };
    let left = text[..at].trim();
    let expected = unquote(text[at + len..].trim());
    let lower = left.to_lowercase();
    if lower == "key" || lower == "clé" || lower == "cle" {
        return Ok(Clause {
            path: None,
            on_key: true,
            op,
            expected,
        });
    }
    if lower == "value" || lower == "contenu" || lower == "$" {
        return Ok(Clause {
            path: None,
            on_key: false,
            op,
            expected,
        });
    }
    let path = left
        .strip_prefix("value.")
        .or_else(|| left.strip_prefix("$."))
        .or_else(|| left.strip_prefix("contenu."))
        .unwrap_or(left);
    Ok(Clause {
        path: Some(segments(path)?),
        on_key: false,
        op,
        expected,
    })
}

fn segments(path: &str) -> Result<Vec<Segment>, String> {
    let mut out = Vec::new();
    for part in path.split('.') {
        let (name, mut index) = match part.find('[') {
            Some(i) => (&part[..i], &part[i..]),
            None => (part, ""),
        };
        if !name.is_empty() {
            out.push(Segment::Field(name.to_owned()));
        }
        while let Some(rest) = index.strip_prefix('[') {
            let Some(end) = rest.find(']') else {
                return Err(format!(
                    "condition « {path} » illisible : crochet non fermé"
                ));
            };
            let n = rest[..end].trim().parse::<usize>().map_err(|_| {
                format!("condition « {path} » illisible : rang « {} »", &rest[..end])
            })?;
            out.push(Segment::Index(n));
            index = &rest[end + 1..];
        }
    }
    if out.is_empty() {
        return Err(format!("condition « {path} » illisible"));
    }
    Ok(out)
}

fn lookup(value: &Value, path: &[Segment]) -> Option<String> {
    let mut at = value;
    for segment in path {
        at = match segment {
            Segment::Field(name) => at.get(name.as_str())?,
            Segment::Index(i) => at.get(*i)?,
        };
    }
    Some(match at {
        Value::String(s) => s.clone(),
        other => other.to_string(),
    })
}

fn unquote(text: &str) -> String {
    let t = text.trim();
    for q in ['"', '\'', '«'] {
        let close = if q == '«' { '»' } else { q };
        if let Some(inner) = t.strip_prefix(q).and_then(|r| r.strip_suffix(close)) {
            return inner.trim().to_owned();
        }
    }
    t.to_owned()
}
