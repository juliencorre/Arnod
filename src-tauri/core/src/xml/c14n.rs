//! Canonicalisation XML exclusive (Exclusive XML Canonicalization 1.0, sans liste de préfixes
//! inclusifs), pour la signature WS-Security (V5 lot B, R8). Pur.
//!
//! Commentaires exclus (le lecteur ne les garde pas). Un espace de noms n'est écrit que là où il
//! est utilisé par le nom de l'élément ou d'un de ses attributs, et pas déjà écrit par un ancêtre
//! de la sortie ; les déclarations sont triées par préfixe, les attributs par espace de noms puis
//! nom local ; un élément vide s'écrit `<a></a>`.

use std::collections::BTreeMap;

use super::{Element, Node, local};

/// Forme canonique exclusive de `element`, dont `ancestors` sont les ancêtres dans le document,
/// de la racine au parent (pour les espaces de noms déclarés au-dessus de lui).
pub fn exclusive(element: &Element, ancestors: &[&Element]) -> String {
    let mut scope = BTreeMap::new();
    for ancestor in ancestors {
        declare(ancestor, &mut scope);
    }
    let mut out = String::new();
    write(element, &scope, &BTreeMap::new(), &mut out);
    out
}

/// Ajoute à `scope` les déclarations `xmlns` de `element` (préfixe → espace ; `""` : défaut).
fn declare(element: &Element, scope: &mut BTreeMap<String, String>) {
    for (key, value) in &element.attributes {
        if key == "xmlns" {
            scope.insert(String::new(), value.clone());
        } else if let Some(prefix) = key.strip_prefix("xmlns:") {
            scope.insert(prefix.to_owned(), value.clone());
        }
    }
}

fn prefix_of(name: &str) -> &str {
    name.split_once(':').map_or("", |(prefix, _)| prefix)
}

fn write(
    element: &Element,
    inherited: &BTreeMap<String, String>,
    rendered: &BTreeMap<String, String>,
    out: &mut String,
) {
    let mut scope = inherited.clone();
    declare(element, &mut scope);
    let attributes: Vec<&(String, String)> = element
        .attributes
        .iter()
        .filter(|(key, _)| key != "xmlns" && !key.starts_with("xmlns:"))
        .collect();

    // Préfixes utilisés visiblement : celui de l'élément, puis ceux de ses attributs.
    let mut used: Vec<&str> = vec![prefix_of(&element.name)];
    for (key, _) in &attributes {
        let prefix = prefix_of(key);
        if !prefix.is_empty() && prefix != "xml" && !used.contains(&prefix) {
            used.push(prefix);
        }
    }
    let mut now = rendered.clone();
    let mut declarations: BTreeMap<String, String> = BTreeMap::new();
    for prefix in used {
        let uri = scope.get(prefix).cloned().unwrap_or_default();
        let shown = rendered.get(prefix).cloned().unwrap_or_default();
        if uri != shown {
            declarations.insert(prefix.to_owned(), uri.clone());
            now.insert(prefix.to_owned(), uri);
        }
    }

    out.push('<');
    out.push_str(&element.name);
    for (prefix, uri) in &declarations {
        if prefix.is_empty() {
            out.push_str(" xmlns=\"");
        } else {
            out.push_str(" xmlns:");
            out.push_str(prefix);
            out.push_str("=\"");
        }
        out.push_str(&escape_attribute(uri));
        out.push('"');
    }
    let mut sorted: Vec<(String, &str, &str)> = attributes
        .iter()
        .map(|(key, value)| {
            let prefix = prefix_of(key);
            let uri = if prefix.is_empty() {
                String::new()
            } else if prefix == "xml" {
                "http://www.w3.org/XML/1998/namespace".to_owned()
            } else {
                scope.get(prefix).cloned().unwrap_or_default()
            };
            (uri, key.as_str(), value.as_str())
        })
        .collect();
    sorted.sort_by(|a, b| (a.0.as_str(), local(a.1)).cmp(&(b.0.as_str(), local(b.1))));
    for (_, key, value) in sorted {
        out.push(' ');
        out.push_str(key);
        out.push_str("=\"");
        out.push_str(&escape_attribute(value));
        out.push('"');
    }
    out.push('>');
    for node in &element.children {
        match node {
            Node::Text(text) => out.push_str(&escape_text(text)),
            Node::Element(child) => write(child, &scope, &now, out),
        }
    }
    out.push_str("</");
    out.push_str(&element.name);
    out.push('>');
}

fn escape_text(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('\r', "&#xD;")
}

fn escape_attribute(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('"', "&quot;")
        .replace('\t', "&#x9;")
        .replace('\n', "&#xA;")
        .replace('\r', "&#xD;")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::xml::parse;

    #[test]
    fn espaces_de_noms_utilises_seulement_et_attributs_tries() {
        let document = parse(
            "<soap:Envelope xmlns:soap=\"urn:s\" xmlns:inutile=\"urn:i\"><soap:Body xmlns:wsu=\"urn:u\" wsu:Id=\"b\" a=\"1\"><m:Op xmlns:m=\"urn:m\"><x/></m:Op></soap:Body></soap:Envelope>",
        )
        .unwrap();
        let body = document.root.child("Body").unwrap();
        assert_eq!(
            exclusive(body, &[&document.root]),
            "<soap:Body xmlns:soap=\"urn:s\" xmlns:wsu=\"urn:u\" a=\"1\" wsu:Id=\"b\"><m:Op xmlns:m=\"urn:m\"><x></x></m:Op></soap:Body>"
        );
    }

    #[test]
    fn espace_par_defaut_et_echappements() {
        let document =
            parse("<a xmlns=\"urn:a\"><b t=\"x&quot;&#10;y\">1 &lt; 2 &amp; 3 &gt; 0</b></a>")
                .unwrap();
        let b = document.root.child("b").unwrap();
        assert_eq!(
            exclusive(b, &[&document.root]),
            "<b xmlns=\"urn:a\" t=\"x&quot;&#xA;y\">1 &lt; 2 &amp; 3 &gt; 0</b>"
        );
        // Déjà écrit par l'ancêtre de la sortie : pas redéclaré.
        assert_eq!(
            exclusive(&document.root, &[]),
            "<a xmlns=\"urn:a\"><b t=\"x&quot;&#xA;y\">1 &lt; 2 &amp; 3 &gt; 0</b></a>"
        );
    }
}
