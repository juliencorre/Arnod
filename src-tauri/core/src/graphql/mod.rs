//! V3 lot A : GraphQL (`docs/plan-v3.md`, R5, R6, écran 4.5-a).
//!
//! Le schéma d'un serveur est lu par introspection ([`INTROSPECTION`], envoyée comme une requête
//! GraphQL ordinaire), résumé ([`summarize`] : types, champs, arguments) et gardé sur le poste
//! ([`save`], [`load`] : `projects/<id>/graphql/`, jamais dans le projet). [`suggest`] propose
//! les champs du type au curseur, ou les arguments d'un champ entre parenthèses. Tout est pur
//! hors de la lecture et de l'écriture du fichier du poste.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::{CommandError, CommandErrorKind};

/// Requête d'introspection : types, champs et arguments, sans directives.
pub const INTROSPECTION: &str = "query IntrospectionArnod { __schema { queryType { name } mutationType { name } subscriptionType { name } types { kind name description fields(includeDeprecated: false) { name description args { name type { ...Ref } } type { ...Ref } } inputFields { name type { ...Ref } } } } } fragment Ref on __Type { kind name ofType { kind name ofType { kind name ofType { kind name ofType { kind name } } } } }";

/// Schéma résumé d'un serveur GraphQL.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct GraphqlSchema {
    /// Adresse interrogée (variables remplacées).
    pub url: String,
    pub query_type: Option<String>,
    pub mutation_type: Option<String>,
    pub subscription_type: Option<String>,
    /// Types nommés, hors types internes (`__…`).
    pub types: Vec<GraphqlType>,
    /// Lu le (millisecondes depuis 1970).
    pub read_at: u64,
}

/// Type d'un schéma GraphQL.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct GraphqlType {
    pub name: String,
    /// `OBJECT`, `INPUT_OBJECT`, `ENUM`, `SCALAR`, `INTERFACE`, `UNION`.
    pub kind: String,
    pub fields: Vec<GraphqlField>,
}

/// Champ d'un type, ou argument d'un champ.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct GraphqlField {
    pub name: String,
    /// Type écrit comme en GraphQL : `[Item!]!`.
    pub type_label: String,
    /// Type nommé sous les listes et les non-nuls (`Item`).
    pub type_name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub args: Vec<GraphqlField>,
}

/// Nature d'une proposition : champ du type courant, ou argument d'un champ.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum SuggestionKind {
    Field,
    Argument,
}

/// Proposition à la saisie (4.5-a : « La saisie propose champs et arguments »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct GraphqlSuggestion {
    /// Texte inséré.
    pub insert: String,
    /// Type montré à droite (`Order`, `ID!`).
    pub detail: String,
    pub kind: SuggestionKind,
    pub description: String,
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

/// Type écrit et type nommé d'une référence d'introspection.
fn type_ref(value: Option<&Value>) -> (String, String) {
    let Some(value) = value else {
        return (String::new(), String::new());
    };
    let kind = value.get("kind").and_then(Value::as_str).unwrap_or("");
    match kind {
        "NON_NULL" => {
            let (label, name) = type_ref(value.get("ofType"));
            (format!("{label}!"), name)
        }
        "LIST" => {
            let (label, name) = type_ref(value.get("ofType"));
            (format!("[{label}]"), name)
        }
        _ => {
            let name = value
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_owned();
            (name.clone(), name)
        }
    }
}

fn fields_of(list: Option<&Value>) -> Vec<GraphqlField> {
    list.and_then(Value::as_array)
        .into_iter()
        .flatten()
        .map(|field| {
            let (type_label, type_name) = type_ref(field.get("type"));
            GraphqlField {
                name: field
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_owned(),
                type_label,
                type_name,
                description: field
                    .get("description")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_owned(),
                args: fields_of(field.get("args")),
            }
        })
        .collect()
}

/// Résume la réponse d'introspection (`{"data": {"__schema": …}}`). Une réponse sans schéma
/// (introspection désactivée, erreurs) est expliquée.
pub fn summarize(url: &str, body: &str, read_at: u64) -> Result<GraphqlSchema, CommandError> {
    let value: Value = serde_json::from_str(body)
        .map_err(|_| invalid("La réponse du serveur n'est pas du JSON : pas de schéma GraphQL."))?;
    let Some(schema) = value.pointer("/data/__schema") else {
        let first = value
            .pointer("/errors/0/message")
            .and_then(Value::as_str)
            .map(|m| format!(" Le serveur répond : « {m} »."))
            .unwrap_or_default();
        return Err(invalid(format!(
            "Le serveur ne donne pas son schéma (introspection désactivée ?).{first} La requête reste utilisable sans propositions."
        )));
    };
    let name = |key: &str| {
        schema
            .pointer(&format!("/{key}/name"))
            .and_then(Value::as_str)
            .map(str::to_owned)
    };
    let mut types: Vec<GraphqlType> = schema
        .get("types")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|t| {
            let name = t.get("name").and_then(Value::as_str)?;
            if name.starts_with("__") {
                return None;
            }
            let mut fields = fields_of(t.get("fields"));
            fields.extend(fields_of(t.get("inputFields")));
            Some(GraphqlType {
                name: name.to_owned(),
                kind: t
                    .get("kind")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_owned(),
                fields,
            })
        })
        .collect();
    types.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(GraphqlSchema {
        url: url.to_owned(),
        query_type: name("queryType"),
        mutation_type: name("mutationType"),
        subscription_type: name("subscriptionType"),
        types,
        read_at,
    })
}

impl GraphqlSchema {
    fn find(&self, name: &str) -> Option<&GraphqlType> {
        self.types.iter().find(|t| t.name == name)
    }
}

/// Fichier du poste qui garde le schéma d'une adresse (R6).
pub fn file(data_dir: &Path, url: &str) -> PathBuf {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in url.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    data_dir.join("graphql").join(format!("{hash:016x}.json"))
}

/// Garde le schéma sur le poste (dossier de données du projet, jamais le projet).
pub fn save(data_dir: &Path, schema: &GraphqlSchema) -> Result<(), CommandError> {
    let path = file(data_dir, &schema.url);
    let io = |e: std::io::Error| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Le schéma GraphQL n'a pas pu être gardé : {e}."),
        )
    };
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(io)?;
    }
    let text = serde_json::to_string(schema).map_err(|e| invalid(e.to_string()))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, text).map_err(io)?;
    fs::rename(&tmp, &path).map_err(io)
}

/// Schéma gardé pour une adresse, s'il y en a un lisible.
pub fn load(data_dir: &Path, url: &str) -> Option<GraphqlSchema> {
    let text = fs::read_to_string(file(data_dir, url)).ok()?;
    serde_json::from_str(&text).ok()
}

/// Où en est la saisie au curseur : type de la sélection ouverte, champ dont on écrit les
/// arguments, mot commencé.
struct Context {
    /// Type de la sélection courante (`None` : hors de toute accolade).
    selection: Option<String>,
    /// Champ dont la parenthèse est ouverte, et son type parent.
    arguments: Option<(String, String)>,
    prefix: String,
}

fn is_name(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_'
}

/// Parcourt la requête jusqu'au curseur (chaînes et commentaires sautés).
fn context(schema: &GraphqlSchema, query: &str, cursor: usize) -> Context {
    let text: Vec<char> = query.chars().take(cursor).collect();
    let mut stack: Vec<Option<String>> = Vec::new();
    let mut root = schema.query_type.clone();
    let mut last_word = String::new();
    let mut last_field: Option<String> = None;
    let mut arguments: Option<(String, String)> = None;
    let mut in_args = 0usize;
    let mut i = 0;
    while i < text.len() {
        let c = text[i];
        if c == '#' {
            while i < text.len() && text[i] != '\n' {
                i += 1;
            }
            continue;
        }
        if c == '"' {
            i += 1;
            while i < text.len() && text[i] != '"' {
                if text[i] == '\\' {
                    i += 1;
                }
                i += 1;
            }
            if i >= text.len() {
                // Curseur dans une chaîne : rien à proposer.
                return Context {
                    selection: None,
                    arguments: None,
                    prefix: String::new(),
                };
            }
            i += 1;
            last_word.clear();
            continue;
        }
        if is_name(c) {
            let start = i;
            while i < text.len() && is_name(text[i]) {
                i += 1;
            }
            let word: String = text[start..i].iter().collect();
            if stack.is_empty() && in_args == 0 {
                match word.as_str() {
                    "query" => root = schema.query_type.clone(),
                    "mutation" => root = schema.mutation_type.clone(),
                    "subscription" => root = schema.subscription_type.clone(),
                    _ => {}
                }
            }
            if in_args == 0 {
                last_field = Some(word.clone());
            }
            last_word = word;
            continue;
        }
        match c {
            '(' => {
                in_args += 1;
                if in_args == 1
                    && let (Some(field), Some(Some(parent))) = (&last_field, stack.last())
                {
                    arguments = Some((field.clone(), parent.clone()));
                }
            }
            ')' => {
                in_args = in_args.saturating_sub(1);
                if in_args == 0 {
                    arguments = None;
                }
            }
            '{' if in_args == 0 => {
                let next = match stack.last() {
                    None => root.clone(),
                    Some(parent) => parent.as_ref().and_then(|p| {
                        let field = last_field.as_deref()?;
                        schema
                            .find(p)?
                            .fields
                            .iter()
                            .find(|f| f.name == field)
                            .map(|f| f.type_name.clone())
                    }),
                };
                stack.push(next);
                last_field = None;
            }
            '}' if in_args == 0 => {
                stack.pop();
                last_field = None;
            }
            _ => {}
        }
        last_word.clear();
        i += 1;
    }
    Context {
        selection: stack.last().cloned().flatten(),
        arguments,
        prefix: last_word,
    }
}

/// Propositions au curseur (`cursor` en caractères) : arguments du champ entre parenthèses,
/// sinon champs du type de la sélection ; filtrées par le mot commencé, 30 au plus.
pub fn suggest(schema: &GraphqlSchema, query: &str, cursor: usize) -> Vec<GraphqlSuggestion> {
    let ctx = context(schema, query, cursor);
    let prefix = ctx.prefix.to_lowercase();
    let keep = |name: &str| name.to_lowercase().starts_with(&prefix) && name != ctx.prefix;
    if let Some((field, parent)) = &ctx.arguments {
        let args = schema
            .find(parent)
            .and_then(|t| t.fields.iter().find(|f| &f.name == field))
            .map(|f| f.args.clone())
            .unwrap_or_default();
        return args
            .into_iter()
            .filter(|a| keep(&a.name))
            .take(30)
            .map(|a| GraphqlSuggestion {
                insert: format!("{}: ", a.name),
                detail: a.type_label,
                kind: SuggestionKind::Argument,
                description: a.description,
            })
            .collect();
    }
    let Some(selection) = ctx.selection.and_then(|name| schema.find(&name)) else {
        return Vec::new();
    };
    selection
        .fields
        .iter()
        .filter(|f| keep(&f.name))
        .take(30)
        .map(|f| GraphqlSuggestion {
            insert: f.name.clone(),
            detail: f.type_label.clone(),
            kind: SuggestionKind::Field,
            description: f.description.clone(),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const ANSWER: &str = r#"{"data":{"__schema":{
      "queryType":{"name":"Query"},"mutationType":{"name":"Mutation"},"subscriptionType":null,
      "types":[
        {"kind":"OBJECT","name":"Query","fields":[
          {"name":"order","description":"Une commande","args":[
            {"name":"id","type":{"kind":"NON_NULL","name":null,"ofType":{"kind":"SCALAR","name":"ID","ofType":null}}}],
           "type":{"kind":"OBJECT","name":"Order","ofType":null}},
          {"name":"orders","description":null,"args":[],
           "type":{"kind":"NON_NULL","name":null,"ofType":{"kind":"LIST","name":null,"ofType":{"kind":"NON_NULL","name":null,"ofType":{"kind":"OBJECT","name":"Order","ofType":null}}}}}],
         "inputFields":null},
        {"kind":"OBJECT","name":"Order","fields":[
          {"name":"id","description":null,"args":[],"type":{"kind":"SCALAR","name":"ID","ofType":null}},
          {"name":"status","description":null,"args":[],"type":{"kind":"SCALAR","name":"String","ofType":null}},
          {"name":"items","description":null,"args":[],"type":{"kind":"LIST","name":null,"ofType":{"kind":"OBJECT","name":"Item","ofType":null}}}],
         "inputFields":null},
        {"kind":"OBJECT","name":"Item","fields":[
          {"name":"sku","description":null,"args":[],"type":{"kind":"SCALAR","name":"String","ofType":null}},
          {"name":"qty","description":null,"args":[],"type":{"kind":"SCALAR","name":"Int","ofType":null}}],
         "inputFields":null},
        {"kind":"OBJECT","name":"Mutation","fields":[
          {"name":"cancelOrder","description":null,"args":[],"type":{"kind":"OBJECT","name":"Order","ofType":null}}],
         "inputFields":null},
        {"kind":"SCALAR","name":"ID","fields":null,"inputFields":null},
        {"kind":"OBJECT","name":"__Type","fields":[],"inputFields":null}
      ]}}}"#;

    fn schema() -> GraphqlSchema {
        summarize("https://api.test/graphql", ANSWER, 1).unwrap()
    }

    fn names(list: &[GraphqlSuggestion]) -> Vec<&str> {
        list.iter().map(|s| s.insert.as_str()).collect()
    }

    #[test]
    fn r6_resume_types_champs_et_arguments() {
        let s = schema();
        assert_eq!(s.query_type.as_deref(), Some("Query"));
        assert_eq!(s.types.len(), 5, "__Type écarté");
        let query = s.find("Query").unwrap();
        let orders = query.fields.iter().find(|f| f.name == "orders").unwrap();
        assert_eq!(orders.type_label, "[Order!]!");
        assert_eq!(orders.type_name, "Order");
        let order = query.fields.iter().find(|f| f.name == "order").unwrap();
        assert_eq!(order.args[0].type_label, "ID!");
    }

    #[test]
    fn r6_introspection_refusee_expliquee() {
        let error = summarize(
            "u",
            r#"{"errors":[{"message":"GraphQL introspection is not allowed"}]}"#,
            1,
        )
        .unwrap_err();
        assert!(error.message.contains("introspection désactivée"));
        assert!(error.message.contains("is not allowed"));
    }

    #[test]
    fn r6_propose_les_champs_du_type_courant() {
        let s = schema();
        let q = "query {\n  order(id: \"1\") {\n    st";
        assert_eq!(names(&suggest(&s, q, q.chars().count())), ["status"]);
        let q = "query {\n  order(id: \"1\") {\n    items { ";
        assert_eq!(names(&suggest(&s, q, q.chars().count())), ["sku", "qty"]);
        let q = "{ ord";
        assert_eq!(
            names(&suggest(&s, q, q.chars().count())),
            ["order", "orders"]
        );
        let q = "mutation { ";
        assert_eq!(names(&suggest(&s, q, q.chars().count())), ["cancelOrder"]);
    }

    #[test]
    fn r6_propose_les_arguments_entre_parentheses() {
        let s = schema();
        let q = "query { order(";
        let list = suggest(&s, q, q.chars().count());
        assert_eq!(names(&list), ["id: "]);
        assert_eq!(list[0].detail, "ID!");
        assert_eq!(list[0].kind, SuggestionKind::Argument);
    }

    #[test]
    fn r6_rien_hors_selection_ni_dans_une_chaine() {
        let s = schema();
        assert!(suggest(&s, "query", 5).is_empty());
        let q = "{ order(id: \"{ st";
        assert!(names(&suggest(&s, q, q.chars().count())).is_empty());
    }

    #[test]
    fn r6_garde_sur_le_poste() {
        let dir = tempfile::tempdir().unwrap();
        let s = schema();
        save(dir.path(), &s).unwrap();
        assert_eq!(load(dir.path(), &s.url), Some(s));
        assert_eq!(load(dir.path(), "https://autre/graphql"), None);
        assert!(file(dir.path(), "u").starts_with(dir.path().join("graphql")));
    }
}
