//! Sous-ensemble de XPath 1.0 (`docs/plan-v5.md`, R4), écrit à la main.
//!
//! Chemins absolus et relatifs (`/`, `//`), noms comparés par leur nom local (`soap:Body` vaut
//! `Body`, `*:Body` aussi), `*`, `.`, `@attribut`, `text()`, prédicats `[n]`, `[last()]`,
//! `[nom]`, `[@a]`, `[nom='v']`, `[@a='v']`, `[text()='v']`, `[local-name()='v']`, et les
//! fonctions `count(…)`, `local-name(…)`, `string(…)`, `boolean(…)`.

use super::{Document, Element, Node};

/// Résultat d'une expression.
#[derive(Debug, Clone, PartialEq)]
pub enum XValue {
    /// Valeurs de chaîne des nœuds trouvés, dans l'ordre du document.
    Nodes(Vec<String>),
    Number(f64),
    Text(String),
    Bool(bool),
}

impl XValue {
    /// Première valeur trouvée ; `None` pour un ensemble vide.
    pub fn first(&self) -> Option<String> {
        match self {
            XValue::Nodes(nodes) => nodes.first().cloned(),
            XValue::Number(number) => Some(format_number(*number)),
            XValue::Text(text) => Some(text.clone()),
            XValue::Bool(flag) => Some(flag.to_string()),
        }
    }
}

fn format_number(number: f64) -> String {
    if number.fract() == 0.0 && number.abs() < 1e15 {
        format!("{}", number as i64)
    } else {
        number.to_string()
    }
}

/// Vrai si le texte ressemble à une expression XPath plutôt qu'à une cible d'Arnod.
pub fn is_xpath(target: &str) -> bool {
    let target = target.trim_start();
    target.starts_with('/')
        || ["count(", "local-name(", "string(", "boolean("]
            .iter()
            .any(|function| target.starts_with(function))
}

/// Nœud atteint par un chemin.
#[derive(Clone, Copy)]
enum Item<'a> {
    Element(&'a Element),
    Attribute(&'a str, &'a str),
    Text(&'a str),
}

impl Item<'_> {
    fn value(&self) -> String {
        match self {
            Item::Element(element) => element.text().trim().to_owned(),
            Item::Attribute(_, value) => (*value).to_owned(),
            Item::Text(text) => text.trim().to_owned(),
        }
    }

    fn local_name(&self) -> String {
        match self {
            Item::Element(element) => element.local_name().to_owned(),
            Item::Attribute(name, _) => super::local(name).to_owned(),
            Item::Text(_) => String::new(),
        }
    }

    fn same(&self, other: &Item<'_>) -> bool {
        match (self, other) {
            (Item::Element(a), Item::Element(b)) => std::ptr::eq(*a, *b),
            (Item::Attribute(_, a), Item::Attribute(_, b)) | (Item::Text(a), Item::Text(b)) => {
                std::ptr::eq(*a, *b)
            }
            _ => false,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
enum Test {
    /// Nom local, ou `*`.
    Name(String),
    Attribute(String),
    Text,
    SelfNode,
}

#[derive(Debug, Clone, PartialEq)]
enum Operand {
    Child(String),
    Attribute(String),
    Text,
    LocalName,
}

#[derive(Debug, Clone, PartialEq)]
enum Predicate {
    Position(usize),
    Last,
    Exists(Operand),
    Equals(Operand, String),
}

#[derive(Debug, Clone, PartialEq)]
struct Step {
    /// Précédé de `//` : descendants ou soi.
    deep: bool,
    test: Test,
    predicates: Vec<Predicate>,
}

#[derive(Debug, Clone, PartialEq)]
struct Path {
    absolute: bool,
    steps: Vec<Step>,
}

/// Évalue une expression sur un document. Une expression hors du sous-ensemble est refusée
/// avec une explication en français.
pub fn evaluate(expression: &str, document: &Document) -> Result<XValue, String> {
    let expression = expression.trim();
    for (function, kind) in [
        ("count(", 0),
        ("local-name(", 1),
        ("string(", 2),
        ("boolean(", 3),
    ] {
        if let Some(rest) = expression.strip_prefix(function) {
            let inner = rest
                .strip_suffix(')')
                .ok_or_else(|| format!("XPath « {expression} » : parenthèse fermante attendue"))?;
            let items = select(&parse_path(inner)?, document);
            return Ok(match kind {
                0 => XValue::Number(items.len() as f64),
                1 => XValue::Text(items.first().map(Item::local_name).unwrap_or_default()),
                2 => XValue::Text(items.first().map(Item::value).unwrap_or_default()),
                _ => XValue::Bool(!items.is_empty()),
            });
        }
    }
    let path = parse_path(expression)?;
    Ok(XValue::Nodes(
        select(&path, document).iter().map(Item::value).collect(),
    ))
}

/// Évalue une expression sur un texte XML ; `None` si le texte n'est pas du XML.
pub fn evaluate_text(expression: &str, xml: &str) -> Option<Result<XValue, String>> {
    let document = super::parse(xml).ok()?;
    Some(evaluate(expression, &document))
}

fn select<'a>(path: &Path, document: &'a Document) -> Vec<Item<'a>> {
    // Le nœud du document a la racine pour seul enfant.
    let mut current: Vec<Context<'a>> = vec![Context::Document(&document.root)];
    // Un chemin relatif se lit aussi depuis le nœud du document.
    let last = path.steps.len().saturating_sub(1);
    for (index, step) in path.steps.iter().enumerate() {
        let mut next: Vec<Item<'a>> = Vec::new();
        for context in &current {
            let bases: Vec<Context<'a>> = if step.deep {
                context.descendants_or_self()
            } else {
                vec![*context]
            };
            for base in bases {
                let mut found = base.apply(&step.test);
                for predicate in &step.predicates {
                    found = filter(found, predicate);
                }
                for item in found {
                    if !next.iter().any(|known| known.same(&item)) {
                        next.push(item);
                    }
                }
            }
        }
        current = next
            .iter()
            .filter_map(|item| match item {
                Item::Element(element) => Some(Context::Element(element)),
                _ => None,
            })
            .collect();
        if index == last {
            return next;
        }
    }
    current
        .into_iter()
        .map(|context| match context {
            Context::Document(root) | Context::Element(root) => Item::Element(root),
        })
        .collect()
}

#[derive(Clone, Copy)]
enum Context<'a> {
    /// Nœud du document : son seul enfant est la racine.
    Document(&'a Element),
    Element(&'a Element),
}

impl<'a> Context<'a> {
    fn descendants_or_self(self) -> Vec<Context<'a>> {
        fn walk<'a>(element: &'a Element, into: &mut Vec<Context<'a>>) {
            into.push(Context::Element(element));
            for child in element.elements() {
                walk(child, into);
            }
        }
        let mut all = Vec::new();
        match self {
            Context::Document(root) => {
                all.push(self);
                walk(root, &mut all);
            }
            Context::Element(element) => walk(element, &mut all),
        }
        all
    }

    fn apply(self, test: &Test) -> Vec<Item<'a>> {
        match (self, test) {
            (Context::Document(root), Test::Name(name)) => {
                if matches_name(root.local_name(), name) {
                    vec![Item::Element(root)]
                } else {
                    Vec::new()
                }
            }
            (Context::Document(_), _) => Vec::new(),
            (Context::Element(element), Test::Name(name)) => element
                .elements()
                .filter(|child| matches_name(child.local_name(), name))
                .map(Item::Element)
                .collect(),
            (Context::Element(element), Test::Attribute(name)) => element
                .attributes
                .iter()
                .filter(|(key, _)| !key.starts_with("xmlns"))
                .filter(|(key, _)| matches_name(super::local(key), name))
                .map(|(key, value)| Item::Attribute(key, value))
                .collect(),
            (Context::Element(element), Test::Text) => element
                .children
                .iter()
                .filter_map(|node| match node {
                    Node::Text(text) if !text.trim().is_empty() => Some(Item::Text(text)),
                    _ => None,
                })
                .collect(),
            (Context::Element(element), Test::SelfNode) => vec![Item::Element(element)],
        }
    }
}

fn matches_name(local: &str, test: &str) -> bool {
    test == "*" || super::local(test) == local
}

fn operand_values(item: &Item<'_>, operand: &Operand) -> Vec<String> {
    let Item::Element(element) = item else {
        return match operand {
            Operand::Text => vec![item.value()],
            Operand::LocalName => vec![item.local_name()],
            _ => Vec::new(),
        };
    };
    match operand {
        Operand::Child(name) => element
            .elements()
            .filter(|child| matches_name(child.local_name(), name))
            .map(|child| child.text().trim().to_owned())
            .collect(),
        Operand::Attribute(name) => Context::Element(element)
            .apply(&Test::Attribute(name.clone()))
            .iter()
            .map(Item::value)
            .collect(),
        Operand::Text => vec![element.text().trim().to_owned()],
        Operand::LocalName => vec![element.local_name().to_owned()],
    }
}

fn filter<'a>(items: Vec<Item<'a>>, predicate: &Predicate) -> Vec<Item<'a>> {
    match predicate {
        Predicate::Position(n) => items.into_iter().skip(n - 1).take(1).collect(),
        Predicate::Last => items.last().copied().into_iter().collect(),
        Predicate::Exists(operand) => items
            .into_iter()
            .filter(|item| !operand_values(item, operand).is_empty())
            .collect(),
        Predicate::Equals(operand, value) => items
            .into_iter()
            .filter(|item| operand_values(item, operand).iter().any(|v| v == value))
            .collect(),
    }
}

fn unsupported(expression: &str, part: &str) -> String {
    format!("XPath « {expression} » : « {part} » n'est pas pris en charge")
}

fn parse_path(expression: &str) -> Result<Path, String> {
    let expression = expression.trim();
    if expression.is_empty() {
        return Err("XPath vide".to_owned());
    }
    let absolute = expression.starts_with('/');
    let mut steps = Vec::new();
    let mut rest = expression;
    let mut deep = false;
    loop {
        if let Some(after) = rest.strip_prefix("//") {
            deep = true;
            rest = after;
        } else if let Some(after) = rest.strip_prefix('/') {
            rest = after;
        }
        if rest.is_empty() {
            if deep {
                return Err(format!(
                    "XPath « {expression} » : étape attendue après « // »"
                ));
            }
            if steps.is_empty() {
                // `/` seul : la racine.
                steps.push(Step {
                    deep: false,
                    test: Test::Name("*".to_owned()),
                    predicates: Vec::new(),
                });
            }
            break;
        }
        let end = step_end(rest);
        let (text, after) = rest.split_at(end);
        steps.push(parse_step(expression, text, deep)?);
        deep = false;
        rest = after;
        if rest.is_empty() {
            break;
        }
        if !rest.starts_with('/') {
            return Err(unsupported(expression, rest));
        }
        if rest == "/" || rest == "//" {
            return Err(format!(
                "XPath « {expression} » : étape attendue après « / »"
            ));
        }
    }
    Ok(Path { absolute, steps })
}

/// Fin de l'étape : le prochain `/` hors crochets et guillemets.
fn step_end(text: &str) -> usize {
    let mut depth = 0;
    let mut quote: Option<char> = None;
    for (index, c) in text.char_indices() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), _) => {}
            (None, '\'' | '"') => quote = Some(c),
            (None, '[') => depth += 1,
            (None, ']') => depth -= 1,
            (None, '/') if depth == 0 => return index,
            _ => {}
        }
    }
    text.len()
}

fn parse_step(expression: &str, text: &str, deep: bool) -> Result<Step, String> {
    let (head, mut rest) = text.split_at(text.find('[').unwrap_or(text.len()));
    let head = head.trim();
    let test = match head {
        "text()" => Test::Text,
        "." => Test::SelfNode,
        "node()" => Test::Name("*".to_owned()),
        _ if head.starts_with('@') => Test::Attribute(head[1..].to_owned()),
        _ if valid_name(head) => Test::Name(head.to_owned()),
        _ => return Err(unsupported(expression, head)),
    };
    let mut predicates = Vec::new();
    while !rest.is_empty() {
        let inner_end = closing_bracket(rest)
            .ok_or_else(|| format!("XPath « {expression} » : crochet fermant attendu"))?;
        predicates.push(parse_predicate(expression, rest[1..inner_end].trim())?);
        rest = rest[inner_end + 1..].trim_start();
        if !rest.is_empty() && !rest.starts_with('[') {
            return Err(unsupported(expression, rest));
        }
    }
    Ok(Step {
        deep,
        test,
        predicates,
    })
}

fn closing_bracket(text: &str) -> Option<usize> {
    let mut quote: Option<char> = None;
    for (index, c) in text.char_indices().skip(1) {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), _) => {}
            (None, '\'' | '"') => quote = Some(c),
            (None, ']') => return Some(index),
            _ => {}
        }
    }
    None
}

fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.split(':').count() <= 2
        && name.split(':').all(|part| {
            part == "*"
                || (part.starts_with(|c: char| c.is_alphabetic() || c == '_')
                    && part.chars().all(name_char))
        })
}

fn name_char(c: char) -> bool {
    c.is_alphanumeric() || matches!(c, '_' | '-' | '.')
}

fn operand(expression: &str, text: &str) -> Result<Operand, String> {
    let text = text.trim();
    Ok(match text {
        "text()" | "." => Operand::Text,
        "local-name()" => Operand::LocalName,
        _ if text.starts_with('@') => Operand::Attribute(text[1..].to_owned()),
        _ if valid_name(text) => Operand::Child(text.to_owned()),
        _ => return Err(unsupported(expression, text)),
    })
}

fn parse_predicate(expression: &str, text: &str) -> Result<Predicate, String> {
    if text == "last()" {
        return Ok(Predicate::Last);
    }
    if let Ok(position) = text.parse::<usize>() {
        if position == 0 {
            return Err(format!(
                "XPath « {expression} » : les positions commencent à 1"
            ));
        }
        return Ok(Predicate::Position(position));
    }
    if let Some((left, right)) = text.split_once('=') {
        let right = right.trim();
        let value = ['\'', '"']
            .iter()
            .find_map(|q| right.strip_prefix(*q).and_then(|r| r.strip_suffix(*q)))
            .map(str::to_owned)
            .or_else(|| right.parse::<f64>().ok().map(|_| right.to_owned()))
            .ok_or_else(|| unsupported(expression, right))?;
        return Ok(Predicate::Equals(operand(expression, left)?, value));
    }
    Ok(Predicate::Exists(operand(expression, text)?))
}
