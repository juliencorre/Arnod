//! Deux versions d'un contrat comparées opération par opération (`docs/plan-v8.md`, lot C : IM2,
//! R8 ; 6.6-c). Pur : ni disque, ni Tauri. Une opération est ajoutée, retirée ou modifiée ; un
//! changement est cassant s'il retire un endpoint, un champ, une valeur permise, ou rend un champ
//! obligatoire (un type changé l'est aussi). Descriptions et exemples ne comptent pas.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::conformance::response_schema;
use super::parse::{Contract, Operation, SpecKind, resolve, scalar_text};

/// Profondeur maximale d'un schéma parcouru : schémas récursifs sans fin.
const MAX_DEPTH: usize = 8;

/// Ce qui arrive à un endpoint d'une version à l'autre.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "EndpointChangeKind"))]
#[serde(rename_all = "camelCase")]
pub enum ChangeKind {
    Added,
    Removed,
    Modified,
}

/// Un endpoint changé (6.6-c, une ligne du tableau).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EndpointChange {
    /// `POST /orders`.
    pub key: String,
    pub method: String,
    pub path: String,
    #[serde(default)]
    pub summary: Option<String>,
    pub kind: ChangeKind,
    pub breaking: bool,
    /// Ce qui change, en clair (« items[].qty devient obligatoire, minimum 1 »).
    #[serde(default)]
    pub details: Vec<String>,
}

/// Deux versions comparées (6.6-c).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ContractComparison"))]
#[serde(rename_all = "camelCase")]
pub struct Comparison {
    /// `info.version` d'avant et d'après.
    pub previous: String,
    pub current: String,
    pub endpoints: Vec<EndpointChange>,
}

impl Comparison {
    /// Nombre d'endpoints de cette sorte.
    pub fn count(&self, kind: ChangeKind) -> usize {
        self.endpoints.iter().filter(|e| e.kind == kind).count()
    }

    /// Endpoints au changement cassant.
    pub fn breaking(&self) -> usize {
        self.endpoints.iter().filter(|e| e.breaking).count()
    }

    /// « 2 endpoints modifiés · 1 ajouté · aucun retiré » (6.6-c, 6.6-e).
    pub fn summary(&self) -> String {
        let part = |n: usize, one: &str, many: &str| match n {
            0 => format!("aucun {one}"),
            1 => format!("1 {one}"),
            n => format!("{n} {many}"),
        };
        let modified = self.count(ChangeKind::Modified);
        let first = match modified {
            0 => "aucun endpoint modifié".to_owned(),
            1 => "1 endpoint modifié".to_owned(),
            n => format!("{n} endpoints modifiés"),
        };
        format!(
            "{first} · {} · {}",
            part(self.count(ChangeKind::Added), "ajouté", "ajoutés"),
            part(self.count(ChangeKind::Removed), "retiré", "retirés"),
        )
    }
}

/// Compare l'ancienne version `before` à la nouvelle `after` (R8) : les endpoints dans l'ordre de
/// la nouvelle, puis les retirés dans l'ordre de l'ancienne. Les endpoints inchangés n'y sont pas.
pub fn compare(before: &Contract, after: &Contract) -> Comparison {
    let mut endpoints = Vec::new();
    for op in &after.operations {
        match before.operation(&op.key) {
            None => endpoints.push(change(op, ChangeKind::Added, false, Vec::new())),
            Some(old) => {
                let (breaking, details) = operation_details(before, old, after, op);
                if !details.is_empty() {
                    endpoints.push(change(op, ChangeKind::Modified, breaking, details));
                }
            }
        }
    }
    for op in &before.operations {
        if after.operation(&op.key).is_none() {
            endpoints.push(change(op, ChangeKind::Removed, true, Vec::new()));
        }
    }
    Comparison {
        previous: before.version.clone(),
        current: after.version.clone(),
        endpoints,
    }
}

fn change(
    op: &Operation,
    kind: ChangeKind,
    breaking: bool,
    details: Vec<String>,
) -> EndpointChange {
    EndpointChange {
        key: op.key.clone(),
        method: op.method.clone(),
        path: op.path.clone(),
        summary: op.summary.clone(),
        kind,
        breaking,
        details,
    }
}

/// Un champ d'un schéma, ce qui compte pour R8.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
struct Field {
    kind: Option<String>,
    required: bool,
    values: Vec<String>,
    minimum: Option<String>,
    maximum: Option<String>,
}

fn field_of(schema: &Value, required: bool) -> Field {
    let kind = match schema.get("type") {
        Some(Value::String(s)) => Some(s.clone()),
        Some(Value::Array(list)) => Some(
            list.iter()
                .filter_map(Value::as_str)
                .collect::<Vec<_>>()
                .join("|"),
        ),
        _ => None,
    };
    let values = schema
        .get("enum")
        .and_then(Value::as_array)
        .map(|l| l.iter().map(scalar_text).collect())
        .unwrap_or_default();
    Field {
        kind,
        required,
        values,
        minimum: schema.get("minimum").map(scalar_text),
        maximum: schema.get("maximum").map(scalar_text),
    }
}

/// Champs d'un schéma à plat (`items[].qty`), `allOf` fusionnés, références résolues.
fn flatten(doc: &Value, schema: &Value) -> BTreeMap<String, Field> {
    let mut out = BTreeMap::new();
    children(doc, schema, "", 0, &mut out);
    out
}

fn children(
    doc: &Value,
    schema: &Value,
    prefix: &str,
    depth: usize,
    out: &mut BTreeMap<String, Field>,
) {
    if depth > MAX_DEPTH {
        return;
    }
    let schema = resolve(doc, schema);
    let mut parts = vec![schema];
    if let Some(all) = schema.get("allOf").and_then(Value::as_array) {
        parts.extend(all.iter().map(|s| resolve(doc, s)));
    }
    let required: Vec<&str> = parts
        .iter()
        .filter_map(|p| p.get("required").and_then(Value::as_array))
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    for part in &parts {
        if let Some(props) = part.get("properties").and_then(Value::as_object) {
            for (name, prop) in props {
                let path = if prefix.is_empty() {
                    name.clone()
                } else {
                    format!("{prefix}.{name}")
                };
                let prop = resolve(doc, prop);
                out.insert(
                    path.clone(),
                    field_of(prop, required.contains(&name.as_str())),
                );
                children(doc, prop, &path, depth + 1, out);
            }
        }
        if let Some(items) = part.get("items") {
            children(doc, items, &format!("{prefix}[]"), depth + 1, out);
        }
    }
}

/// Schéma du corps envoyé.
fn request_schema<'a>(contract: &'a Contract, op: &Operation) -> Option<&'a Value> {
    match contract.kind {
        SpecKind::Wsdl => None,
        SpecKind::Swagger2 => contract
            .parameters(op)
            .into_iter()
            .find(|p| p.location == "body")
            .and_then(|p| p.value.get("schema")),
        SpecKind::OpenApi3 => {
            let body = resolve(
                &contract.doc,
                contract.operation_value(op)?.get("requestBody")?,
            );
            let content = body.get("content")?.as_object()?;
            content
                .iter()
                .find(|(media, _)| {
                    let media = media.to_lowercase();
                    media.starts_with("application/json") || media.contains("+json")
                })
                .or_else(|| content.iter().next())
                .and_then(|(_, entry)| entry.get("schema"))
        }
    }
}

/// Schéma de la réponse de succès.
fn success_schema<'a>(contract: &'a Contract, op: &Operation) -> Option<&'a Value> {
    let status = contract.success_status(op)?;
    let declared = contract.responses(op)?.get(&status.to_string())?;
    response_schema(contract, resolve(&contract.doc, declared))
}

fn param_field(contract: &Contract, value: &Value, required: bool) -> Field {
    let schema = match contract.kind {
        SpecKind::OpenApi3 => value
            .get("schema")
            .map_or(value, |s| resolve(&contract.doc, s)),
        _ => value,
    };
    field_of(schema, required)
}

/// Ce qui change d'une opération (cassant ?, détails).
fn operation_details(
    before: &Contract,
    old: &Operation,
    after: &Contract,
    new: &Operation,
) -> (bool, Vec<String>) {
    let mut breaking = false;
    let mut details = Vec::new();
    if before.kind == SpecKind::Wsdl || after.kind == SpecKind::Wsdl {
        return (false, details);
    }
    // Paramètres (hors corps), par nom et emplacement.
    let params = |c: &Contract, op: &Operation| -> BTreeMap<String, Field> {
        c.parameters(op)
            .into_iter()
            .filter(|p| p.location != "body")
            .map(|p| {
                (
                    format!("{} ({})", p.name, p.location),
                    param_field(c, p.value, p.required),
                )
            })
            .collect()
    };
    diff_fields(
        &params(before, old),
        &params(after, new),
        "paramètre ",
        "",
        &mut breaking,
        &mut details,
    );
    let flat = |c: &Contract, s: Option<&Value>| s.map(|s| flatten(&c.doc, s)).unwrap_or_default();
    diff_fields(
        &flat(before, request_schema(before, old)),
        &flat(after, request_schema(after, new)),
        "",
        "",
        &mut breaking,
        &mut details,
    );
    // Réponse : un champ ajouté ou devenu obligatoire ne casse rien pour l'appelant.
    let mut response_breaking = false;
    let mut response = Vec::new();
    diff_fields(
        &flat(before, success_schema(before, old)),
        &flat(after, success_schema(after, new)),
        "",
        " (réponse)",
        &mut response_breaking,
        &mut response,
    );
    breaking |= response_breaking;
    details.extend(response);
    (breaking, details)
}

/// Compare deux listes de champs ; `lead` et `trail` encadrent le nom dans le détail.
fn diff_fields(
    old: &BTreeMap<String, Field>,
    new: &BTreeMap<String, Field>,
    lead: &str,
    trail: &str,
    breaking: &mut bool,
    details: &mut Vec<String>,
) {
    let response = !trail.is_empty();
    for (name, after) in new {
        let label = format!("{lead}{name}{trail}");
        let Some(before) = old.get(name) else {
            if after.required && !response {
                *breaking = true;
                details.push(format!("{label} ajouté, obligatoire"));
            } else {
                details.push(format!("{label} ajouté"));
            }
            continue;
        };
        let mut parts: Vec<String> = Vec::new();
        if before.kind != after.kind && before.kind.is_some() && after.kind.is_some() {
            *breaking = true;
            parts.push(format!(
                "type {} → {}",
                before.kind.as_deref().unwrap_or(""),
                after.kind.as_deref().unwrap_or("")
            ));
        }
        if after.required && !before.required {
            if !response {
                *breaking = true;
            }
            parts.push("devient obligatoire".to_owned());
        } else if before.required && !after.required {
            parts.push("devient facultatif".to_owned());
        }
        if before.minimum != after.minimum {
            parts.push(
                after
                    .minimum
                    .as_ref()
                    .map_or_else(|| "sans minimum".to_owned(), |m| format!("minimum {m}")),
            );
        }
        if before.maximum != after.maximum {
            parts.push(
                after
                    .maximum
                    .as_ref()
                    .map_or_else(|| "sans maximum".to_owned(), |m| format!("maximum {m}")),
            );
        }
        if before.values != after.values {
            let removed: Vec<&str> = before
                .values
                .iter()
                .filter(|v| !after.values.contains(v))
                .map(String::as_str)
                .collect();
            let added: Vec<&str> = after
                .values
                .iter()
                .filter(|v| !before.values.contains(v))
                .map(String::as_str)
                .collect();
            if !removed.is_empty() && !before.values.is_empty() {
                *breaking = true;
            }
            let text = match (removed.is_empty(), added.is_empty()) {
                (false, false) => Some(format!("{} → {}", removed.join(", "), added.join(", "))),
                (false, true) => Some(format!("{} retiré", removed.join(", "))),
                (true, false) => Some(format!("+ {}", added.join(", "))),
                (true, true) => None,
            };
            if let Some(text) = text {
                details.push(format!("{label} : {text}"));
            }
        }
        if !parts.is_empty() {
            let first = parts.remove(0);
            let rest = if parts.is_empty() {
                String::new()
            } else {
                format!(", {}", parts.join(", "))
            };
            let joint = if first.starts_with("devient") {
                " "
            } else {
                " : "
            };
            details.push(format!("{label}{joint}{first}{rest}"));
        }
    }
    for name in old.keys().filter(|n| !new.contains_key(*n)) {
        // Un champ retiré d'un parent retiré n'est dit qu'une fois.
        let parent_gone = old.keys().any(|p| {
            p != name && !new.contains_key(p) && name.starts_with(p.as_str()) && {
                let rest = &name[p.len()..];
                rest.starts_with('.') || rest.starts_with("[]")
            }
        });
        if parent_gone {
            continue;
        }
        *breaking = true;
        details.push(format!("{lead}{name}{trail} retiré"));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contract::parse::load;

    const V1: &str = r"
openapi: 3.0.3
info: { title: API Commandes, version: 2.4.0 }
paths:
  /orders:
    post:
      summary: Créer une commande
      requestBody:
        content:
          application/json:
            schema:
              type: object
              required: [items]
              properties:
                items:
                  type: array
                  items:
                    type: object
                    properties:
                      sku: { type: string }
                      qty: { type: integer }
                note: { type: string }
      responses:
        '201':
          description: créée
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Order' }
  /orders/{id}:
    get:
      summary: Lire une commande
      parameters:
        - { name: id, in: path, required: true, schema: { type: string } }
      responses:
        '200':
          description: ok
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Order' }
    delete:
      responses: { '204': { description: supprimée } }
components:
  schemas:
    Order:
      type: object
      properties:
        id: { type: string }
        status: { type: string, enum: [pending, cancelled] }
";

    fn v2() -> String {
        V1.replace("version: 2.4.0", "version: 2.5.0")
            .replace(
                "qty: { type: integer }",
                "qty: { type: integer, minimum: 1 }\n                    required: [sku, qty]",
            )
            .replace("[pending, cancelled]", "[pending, canceled]")
            .replace(
                "    delete:\n      responses: { '204': { description: supprimée } }\n",
                "",
            )
            .replace(
                "components:",
                "  /orders/{id}/tracking:\n    get:\n      responses: { '200': { description: ok } }\ncomponents:",
            )
    }

    #[test]
    fn compare_les_operations_et_dit_ce_qui_casse() {
        let before = load(V1).unwrap();
        let after = load(&v2()).unwrap();
        let c = compare(&before, &after);
        assert_eq!(
            (c.previous.as_str(), c.current.as_str()),
            ("2.4.0", "2.5.0")
        );
        let post = c
            .endpoints
            .iter()
            .find(|e| e.key == "POST /orders")
            .unwrap();
        assert_eq!(post.kind, ChangeKind::Modified);
        assert!(post.breaking);
        assert!(
            post.details
                .contains(&"items[].qty devient obligatoire, minimum 1".to_owned()),
            "{:?}",
            post.details
        );
        assert!(
            post.details
                .contains(&"status (réponse) : cancelled → canceled".to_owned()),
            "{:?}",
            post.details
        );
        let get = c
            .endpoints
            .iter()
            .find(|e| e.key == "GET /orders/{id}")
            .unwrap();
        assert!(get.breaking);
        let added = c
            .endpoints
            .iter()
            .find(|e| e.key == "GET /orders/{id}/tracking")
            .unwrap();
        assert_eq!((added.kind, added.breaking), (ChangeKind::Added, false));
        let removed = c.endpoints.last().unwrap();
        assert_eq!(removed.key, "DELETE /orders/{id}");
        assert_eq!(
            (removed.kind, removed.breaking),
            (ChangeKind::Removed, true)
        );
        assert_eq!(c.summary(), "2 endpoints modifiés · 1 ajouté · 1 retiré");
        assert_eq!(c.breaking(), 3);
    }

    #[test]
    fn un_ajout_facultatif_ne_casse_rien() {
        let before = load(V1).unwrap();
        let after = load(&V1.replace(
            "note: { type: string }",
            "note: { type: string }\n                gift: { type: boolean }",
        ))
        .unwrap();
        let c = compare(&before, &after);
        assert_eq!(c.endpoints.len(), 1);
        assert!(!c.endpoints[0].breaking);
        assert_eq!(c.endpoints[0].details, vec!["gift ajouté".to_owned()]);
        assert_eq!(
            c.summary(),
            "1 endpoint modifié · aucun ajouté · aucun retiré"
        );
    }

    #[test]
    fn une_description_changee_n_est_pas_une_modification() {
        let before = load(V1).unwrap();
        let after = load(&V1.replace("Créer une commande", "Passer une commande")).unwrap();
        assert!(compare(&before, &after).endpoints.is_empty());
    }

    #[test]
    fn un_champ_retire_avec_ses_enfants_est_dit_une_fois() {
        let before = load(V1).unwrap();
        let after = load(&V1.replace("version: 2.4.0", "version: 3.0.0").replace(
            "                items:\n                  type: array\n                  items:\n                    type: object\n                    properties:\n                      sku: { type: string }\n                      qty: { type: integer }\n",
            "",
        ))
        .unwrap();
        let c = compare(&before, &after);
        let post = &c.endpoints[0];
        assert!(post.breaking);
        assert_eq!(post.details, vec!["items retiré".to_owned()]);
    }
}
