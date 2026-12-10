//! Lignes de test Postman reconnues et converties sans code (docs/plan-v4-postman.md, R5).
//!
//! Prudent : seule une instruction qui a exactement une des formes connues est convertie ; un
//! `pm.test(…)` disparaît du script seulement si toutes ses instructions le sont. Le reste du
//! script est rendu tel quel, au caractère près.

use serde_json::{Value, json};

use crate::opencollection::request::operator_name;
use crate::request::model::Operator;

/// Ce que la reconnaissance a tiré d'un script.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Recognized {
    /// `runtime.assertions` d'OpenCollection.
    pub assertions: Vec<Value>,
    /// `runtime.actions` (`set-variable`) d'OpenCollection.
    pub extractions: Vec<Value>,
    /// Exemples : ligne Postman, ce qu'elle devient.
    pub examples: Vec<(String, String)>,
    /// Ce qui reste du script ; vide s'il n'en reste que des blancs ou des commentaires.
    pub rest: String,
}

/// Instruction de premier niveau : début et fin dans le texte.
type Span = (usize, usize);

/// Découpe `code` en instructions de premier niveau (hors chaînes, commentaires, parenthèses,
/// accolades et crochets) : un `;` ou une fin de ligne qui termine l'instruction.
fn statements(code: &str) -> Vec<Span> {
    let bytes = code.as_bytes();
    let mut spans = Vec::new();
    let mut depth = 0i32;
    let mut start: Option<usize> = None;
    let mut i = 0;
    let close = |spans: &mut Vec<Span>, start: &mut Option<usize>, end: usize| {
        if let Some(s) = start.take()
            && !code[s..end].trim().is_empty()
        {
            spans.push((s, end));
        }
    };
    while i < bytes.len() {
        let c = bytes[i];
        match c {
            b'/' if bytes.get(i + 1) == Some(&b'/') => {
                // Commentaire de ligne : il ne commence pas une instruction.
                while i < bytes.len() && bytes[i] != b'\n' {
                    i += 1;
                }
                continue;
            }
            b'/' if bytes.get(i + 1) == Some(&b'*') => {
                i += 2;
                while i + 1 < bytes.len() && !(bytes[i] == b'*' && bytes[i + 1] == b'/') {
                    i += 1;
                }
                i += 2;
                continue;
            }
            b'"' | b'\'' | b'`' => {
                start.get_or_insert(i);
                i += 1;
                while i < bytes.len() && bytes[i] != c {
                    if bytes[i] == b'\\' {
                        i += 1;
                    }
                    i += 1;
                }
            }
            b'(' | b'{' | b'[' => {
                start.get_or_insert(i);
                depth += 1;
            }
            b')' | b'}' | b']' => {
                depth -= 1;
                if depth == 0 && c == b'}' {
                    // Bloc fermé au premier niveau (`if … { … }`) : l'instruction peut finir.
                    let next = code[i + 1..].trim_start();
                    if !next.starts_with([')', '.', ',', ';', 'e']) {
                        close(&mut spans, &mut start, i + 1);
                    }
                }
            }
            b';' if depth == 0 => {
                close(&mut spans, &mut start, i + 1);
            }
            b'\n' if depth == 0 => {
                let current = start.map_or("", |s| code[s..i].trim_end());
                let next = code[i + 1..].trim_start();
                let continues = current
                    .ends_with(['=', '+', '-', '*', '/', ',', '(', '&', '|', '?', ':', '.'])
                    || next.starts_with(['.', '?', ':', '+', '&', '|']);
                if !continues {
                    close(&mut spans, &mut start, i);
                }
            }
            c if !c.is_ascii_whitespace() => {
                start.get_or_insert(i);
            }
            _ => {}
        }
        i += 1;
    }
    close(&mut spans, &mut start, code.len());
    spans
}

/// Texte sans blancs, `;` final retiré.
fn compact(text: &str) -> String {
    let mut out = String::new();
    let mut quote: Option<char> = None;
    for c in text.trim().trim_end_matches(';').chars() {
        match quote {
            Some(q) => {
                out.push(c);
                if c == q {
                    quote = None;
                }
            }
            None if c == '"' || c == '\'' => {
                quote = Some(c);
                out.push(c);
            }
            None if c.is_whitespace() => {}
            None => out.push(c),
        }
    }
    out
}

/// Littéral JavaScript simple → valeur d'une assertion (`"texte"`, nombre, booléen).
fn literal(text: &str) -> Option<String> {
    if text == "true" || text == "false" {
        return Some(text.to_owned());
    }
    if text.parse::<f64>().is_ok() {
        return Some(text.to_owned());
    }
    for quote in ['"', '\''] {
        if let Some(inner) = text.strip_prefix(quote).and_then(|t| t.strip_suffix(quote))
            && !inner.contains([quote, '\\'])
        {
            return Some(format!("\"{inner}\""));
        }
    }
    None
}

fn identifier(text: &str) -> bool {
    let mut chars = text.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_alphabetic() || c == '_' || c == '$')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
}

/// Chemin dans le corps JSON (`j.items[0].sku`, `pm.response.json().id`) → `res.body.…`.
fn body_path(text: &str, aliases: &[String]) -> Option<String> {
    let rest = text.strip_prefix("pm.response.json()").or_else(|| {
        aliases.iter().find_map(|a| {
            text.strip_prefix(a.as_str())
                .filter(|r| r.is_empty() || r.starts_with(['.', '[']))
        })
    })?;
    let mut out = String::from("res.body");
    let mut rest = rest;
    while !rest.is_empty() {
        if let Some(after) = rest.strip_prefix('.') {
            let end = after.find(['.', '[']).unwrap_or(after.len());
            let name = &after[..end];
            if !identifier(name) {
                return None;
            }
            out.push('.');
            out.push_str(name);
            rest = &after[end..];
        } else {
            let after = rest.strip_prefix('[')?;
            let end = after.find(']')?;
            let inner = &after[..end];
            if inner.parse::<usize>().is_ok() {
                out.push_str(&format!("[{inner}]"));
            } else {
                let key = inner
                    .strip_prefix(['"', '\''])
                    .and_then(|k| k.strip_suffix(['"', '\'']))?;
                if !identifier(key) {
                    return None;
                }
                out.push('.');
                out.push_str(key);
            }
            rest = &after[end + 1..];
        }
    }
    Some(out)
}

/// Lecture testée : statut, durée ou chemin du corps.
fn subject(text: &str, aliases: &[String]) -> Option<String> {
    match text {
        "pm.response.code" => Some("res.status".to_owned()),
        "pm.response.responseTime" => Some("res.responseTime".to_owned()),
        _ => body_path(text, aliases),
    }
}

fn label(expression: &str) -> String {
    crate::opencollection::request::target_from(expression)
}

fn assertion(expression: &str, operator: Operator, value: &str) -> Value {
    json!({ "expression": expression, "operator": operator_name(operator), "value": value })
}

/// Une instruction reconnue : ce qu'elle devient.
enum Found {
    Assertion(Value, String),
    Extraction(Value, String),
}

/// Position de la parenthèse qui ferme celle ouverte juste avant `text` (hors chaînes).
fn closing(text: &str) -> Option<usize> {
    let mut depth = 1usize;
    let mut quote: Option<char> = None;
    let mut escaped = false;
    for (i, ch) in text.char_indices() {
        if let Some(q) = quote {
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == q {
                quote = None;
            }
            continue;
        }
        match ch {
            '"' | '\'' | '`' => quote = Some(ch),
            '(' => depth += 1,
            ')' => {
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
            }
            _ => {}
        }
    }
    None
}

fn recognize_statement(text: &str, aliases: &[String]) -> Option<Found> {
    let c = compact(text);
    if let Some(code) = c
        .strip_prefix("pm.response.to.have.status(")
        .and_then(|r| r.strip_suffix(')'))
        .filter(|n| n.parse::<u16>().is_ok())
    {
        return Some(Found::Assertion(
            assertion("res.status", Operator::Equals, code),
            format!("status égal à {code}"),
        ));
    }
    if let Some(inner) = c.strip_prefix("pm.expect(") {
        let close = closing(inner)?;
        if !inner[close..].starts_with(").") {
            return None;
        }
        let target = subject(&inner[..close], aliases)?;
        let chain = &inner[close + 2..];
        for (prefix, operator, word) in [
            ("to.eql(", Operator::Equals, "égal à"),
            ("to.equal(", Operator::Equals, "égal à"),
            ("to.eq(", Operator::Equals, "égal à"),
            ("to.be.eql(", Operator::Equals, "égal à"),
            ("to.be.equal(", Operator::Equals, "égal à"),
            ("to.be.below(", Operator::LessThan, "inférieur à"),
            ("to.be.lessThan(", Operator::LessThan, "inférieur à"),
            ("to.be.above(", Operator::GreaterThan, "supérieur à"),
            ("to.be.greaterThan(", Operator::GreaterThan, "supérieur à"),
        ] {
            if let Some(value) = chain
                .strip_prefix(prefix)
                .and_then(|r| r.strip_suffix(')'))
                .and_then(literal)
            {
                let shown = value.trim_matches('"').to_owned();
                return Some(Found::Assertion(
                    assertion(&target, operator, &value),
                    format!("{} {word} {shown}", label(&target)),
                ));
            }
        }
        return None;
    }
    for scope in [
        "pm.environment.set(",
        "pm.collectionVariables.set(",
        "pm.variables.set(",
        "pm.globals.set(",
        "postman.setEnvironmentVariable(",
    ] {
        if let Some(args) = c.strip_prefix(scope).and_then(|r| r.strip_suffix(')')) {
            let (name, source) = args.split_once(',')?;
            let name = literal(name).filter(|n| n.starts_with('"'))?;
            let name = name.trim_matches('"');
            if !identifier(name) {
                return None;
            }
            let source = body_path(source, aliases)?;
            let value = json!({
                "type": "set-variable",
                "phase": "after-response",
                "selector": { "expression": source, "method": "jsonq" },
                "variable": { "name": name, "scope": "runtime" },
            });
            return Some(Found::Extraction(
                value,
                format!("extrait {name} ← {}", label(&source)),
            ));
        }
    }
    None
}

/// Alias du corps : `var j = pm.response.json()`.
fn alias(text: &str) -> Option<String> {
    let c = compact(text);
    let rest = ["var", "let", "const"].iter().find_map(|k| {
        let t = text.trim_start().strip_prefix(k)?;
        t.starts_with(char::is_whitespace).then_some(())?;
        c.strip_prefix(k)
    })?;
    let (name, value) = rest.split_once('=')?;
    (identifier(name) && value == "pm.response.json()").then(|| name.to_owned())
}

/// Corps d'un `pm.test("nom", function () { … })` ou `() => { … }` : décalages dans `text`.
fn test_body(text: &str) -> Option<(usize, usize)> {
    let trimmed = text.trim_start();
    let offset = text.len() - trimmed.len();
    let after = trimmed
        .strip_prefix("pm.test")?
        .trim_start()
        .strip_prefix('(')?;
    let open = after.find('{')?;
    let head = compact(&after[..open]);
    let quoted = head
        .strip_suffix("function()")
        .or_else(|| head.strip_suffix("()=>"))?
        .strip_suffix(',')?;
    literal(quoted).filter(|q| q.starts_with('"'))?;
    let body_start = offset + (trimmed.len() - after.len()) + open + 1;
    let tail = compact(&text[body_start..]);
    if !(tail.ends_with("})") || tail.ends_with("});")) {
        return None;
    }
    let body_end = text.rfind('}')?;
    Some((body_start, body_end))
}

/// Reconnaît les tests et extractions simples de `code` (R5).
pub fn recognize(code: &str) -> Recognized {
    let spans = statements(code);
    let aliases: Vec<String> = spans
        .iter()
        .filter_map(|&(s, e)| alias(&code[s..e]))
        .collect();
    let mut out = Recognized::default();
    let mut removed: Vec<Span> = Vec::new();
    let take = |found: Found, before: &str, out: &mut Recognized| match found {
        Found::Assertion(value, after) => {
            out.assertions.push(value);
            out.examples.push((compact_line(before), after));
        }
        Found::Extraction(value, after) => {
            out.extractions.push(value);
            out.examples.push((compact_line(before), after));
        }
    };
    for &(start, end) in &spans {
        let text = &code[start..end];
        if let Some(found) = recognize_statement(text, &aliases) {
            take(found, text, &mut out);
            removed.push((start, end));
        } else if let Some((body_start, body_end)) = test_body(text) {
            let body = &text[body_start..body_end];
            let inner = statements(body);
            let found: Vec<Option<Found>> = inner
                .iter()
                .map(|&(s, e)| recognize_statement(&body[s..e], &aliases))
                .collect();
            if !inner.is_empty() && found.iter().all(Option::is_some) {
                for (f, &(s, e)) in found.into_iter().zip(&inner) {
                    if let Some(f) = f {
                        take(f, &body[s..e], &mut out);
                    }
                }
                removed.push((start, end));
            }
        }
    }
    let mut rest = remove(code, &removed);
    // Un alias qui ne sert plus disparaît aussi.
    let rest_spans = statements(&rest);
    let unused: Vec<Span> = rest_spans
        .iter()
        .copied()
        .filter(|&(s, e)| {
            alias(&rest[s..e]).is_some_and(|name| {
                let others = remove(&rest, &[(s, e)]);
                !uses(&others, &name)
            })
        })
        .collect();
    if !unused.is_empty() {
        rest = remove(&rest, &unused);
    }
    if statements(&rest).is_empty() {
        rest.clear();
    }
    out.rest = rest;
    out
}

/// Une ligne de l'exemple, blancs réduits.
fn compact_line(text: &str) -> String {
    text.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .trim_end_matches(';')
        .to_owned()
}

fn uses(code: &str, name: &str) -> bool {
    code.match_indices(name).any(|(i, _)| {
        let before = code[..i].chars().next_back();
        let after = code[i + name.len()..].chars().next();
        let part =
            |c: Option<char>| c.is_some_and(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$');
        !part(before) && !part(after)
    })
}

/// `code` sans les instructions `spans`, ni la fin de ligne qui les suit.
fn remove(code: &str, spans: &[Span]) -> String {
    let mut out = String::new();
    let mut last = 0;
    let mut sorted = spans.to_vec();
    sorted.sort_unstable();
    for (start, end) in sorted {
        if start < last {
            continue;
        }
        // Retire aussi l'indentation de la ligne et sa fin de ligne.
        let line_start = code[..start].rfind('\n').map_or(0, |i| i + 1);
        let cut_start = if code[line_start..start].trim().is_empty() {
            line_start
        } else {
            start
        };
        out.push_str(&code[last..cut_start.max(last)]);
        let mut cut_end = end;
        let after = &code[end..];
        let line_end = after.find('\n').map_or(after.len(), |i| i + 1);
        if after[..line_end].trim().is_empty() {
            cut_end = end + line_end;
        }
        last = cut_end;
    }
    out.push_str(&code[last..]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pm4_lignes_simples_converties_sans_code() {
        let code = r#"pm.test("Statut 201", function () {
    pm.response.to.have.status(201);
});
var j = pm.response.json();
pm.test("en attente", () => {
    pm.expect(j.status).to.eql("pending");
    pm.expect(j.items[0].qty).to.equal(2);
});
pm.environment.set("orderId", j.id);
pm.test("rapide", function () { pm.expect(pm.response.responseTime).to.be.below(500); });
"#;
        let found = recognize(code);
        assert_eq!(found.rest, "", "{}", found.rest);
        assert_eq!(
            found.assertions,
            vec![
                json!({ "expression": "res.status", "operator": "eq", "value": "201" }),
                json!({ "expression": "res.body.status", "operator": "eq", "value": "\"pending\"" }),
                json!({ "expression": "res.body.items[0].qty", "operator": "eq", "value": "2" }),
                json!({ "expression": "res.responseTime", "operator": "lt", "value": "500" }),
            ]
        );
        assert_eq!(found.extractions.len(), 1);
        assert_eq!(
            found.extractions[0]["selector"]["expression"],
            "res.body.id"
        );
        assert_eq!(
            found.examples[0],
            (
                "pm.response.to.have.status(201)".to_owned(),
                "status égal à 201".to_owned()
            )
        );
        assert!(found.examples.contains(&(
            r#"pm.environment.set("orderId", j.id)"#.to_owned(),
            "extrait orderId ← body.id".to_owned()
        )));
    }

    #[test]
    fn pm4_un_test_en_partie_reconnu_reste_entier() {
        let code = r#"const o = pm.response.json();
pm.test("total cohérent", () => {
  const sum = o.items.reduce(
    (s, i) => s + i.price * i.qty, 0);
  pm.expect(o.total).to.eql(sum);
});
pm.test("statut", () => { pm.expect(pm.response.code).to.eql(201); });
// fin
"#;
        let found = recognize(code);
        assert_eq!(found.assertions.len(), 1);
        // L'alias sert encore : il reste, avec le test non reconnu.
        assert!(
            found
                .rest
                .starts_with("const o = pm.response.json();\npm.test(\"total cohérent\""),
            "{}",
            found.rest
        );
        assert!(!found.rest.contains("pm.test(\"statut\""), "{}", found.rest);
        assert!(found.rest.contains("// fin"));
    }

    #[test]
    fn pm4_formes_inconnues_gardees() {
        for code in [
            r#"pm.expect(j.a).to.eql(sum);"#,
            r#"pm.environment.set("t", Date.now());"#,
            r#"pm.expect(pm.response.json().a["b c"]).to.eql(1);"#,
            r#"if (pm.response.code === 200) { pm.environment.set("x", pm.response.json().id); }"#,
        ] {
            let found = recognize(code);
            assert!(
                found.assertions.is_empty() && found.extractions.is_empty(),
                "{code}"
            );
            assert_eq!(found.rest, code);
        }
    }
}
