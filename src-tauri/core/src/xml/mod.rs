//! XML (V5, `docs/plan-v5.md`) : lecture en arbre sur `quick-xml`, écriture, XPath (R4).
//!
//! Pur : ni disque ni réseau. Les espaces de noms ne sont pas résolus : un nom garde son préfixe
//! (`soap:Body`) et se compare par son nom local (`Body`), comme les expressions des projets
//! SoapUI courants.

pub mod c14n;
pub mod xpath;

#[cfg(test)]
mod tests;

use quick_xml::Reader;
use quick_xml::events::Event;

/// Nœud d'un élément : élément enfant ou texte (CDATA compris, entités remplacées).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Node {
    Element(Element),
    Text(String),
}

/// Élément XML : nom qualifié (`soap:Body`), attributs dans l'ordre du document (déclarations
/// `xmlns` comprises) et enfants.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Element {
    pub name: String,
    pub attributes: Vec<(String, String)>,
    pub children: Vec<Node>,
}

impl Element {
    pub fn new(name: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            ..Self::default()
        }
    }

    /// Nom sans préfixe : `soap:Body` → `Body`.
    pub fn local_name(&self) -> &str {
        local(&self.name)
    }

    /// Préfixe du nom, s'il en a un.
    pub fn prefix(&self) -> Option<&str> {
        self.name.split_once(':').map(|(prefix, _)| prefix)
    }

    /// Valeur d'un attribut, comparé par son nom local.
    pub fn attribute(&self, name: &str) -> Option<&str> {
        self.attributes
            .iter()
            .find(|(key, _)| {
                key == name || (local(key) == local(name) && !key.starts_with("xmlns"))
            })
            .map(|(_, value)| value.as_str())
    }

    /// Éléments enfants.
    pub fn elements(&self) -> impl Iterator<Item = &Element> {
        self.children.iter().filter_map(|node| match node {
            Node::Element(element) => Some(element),
            Node::Text(_) => None,
        })
    }

    /// Éléments enfants, modifiables.
    pub fn elements_mut(&mut self) -> impl Iterator<Item = &mut Element> {
        self.children.iter_mut().filter_map(|node| match node {
            Node::Element(element) => Some(element),
            Node::Text(_) => None,
        })
    }

    /// Premier enfant de ce nom local.
    pub fn child(&self, local_name: &str) -> Option<&Element> {
        self.elements()
            .find(|element| element.local_name() == local_name)
    }

    /// Premier enfant de ce nom local, modifiable.
    pub fn child_mut(&mut self, local_name: &str) -> Option<&mut Element> {
        self.elements_mut()
            .find(|element| element.local_name() == local_name)
    }

    /// Texte de l'élément et de ses descendants, dans l'ordre (valeur de chaîne XPath).
    pub fn text(&self) -> String {
        let mut text = String::new();
        self.collect_text(&mut text);
        text
    }

    fn collect_text(&self, into: &mut String) {
        for node in &self.children {
            match node {
                Node::Text(text) => into.push_str(text),
                Node::Element(element) => element.collect_text(into),
            }
        }
    }

    /// Préfixe déclaré pour un espace de noms sur cet élément ou ses ancêtres connus
    /// (`xmlns:soap="…"` → `soap`) ; `Some("")` pour l'espace par défaut.
    pub fn prefix_for(&self, namespace: &str) -> Option<&str> {
        self.attributes.iter().find_map(|(key, value)| {
            (value == namespace).then_some(())?;
            if key == "xmlns" {
                Some("")
            } else {
                key.strip_prefix("xmlns:")
            }
        })
    }

    /// Écrit l'élément en XML, sans déclaration (`<?xml …?>`).
    pub fn to_xml(&self) -> String {
        let mut out = String::new();
        self.write(&mut out);
        out
    }

    fn write(&self, out: &mut String) {
        out.push('<');
        out.push_str(&self.name);
        for (key, value) in &self.attributes {
            out.push(' ');
            out.push_str(key);
            out.push_str("=\"");
            out.push_str(&escape_attribute(value));
            out.push('"');
        }
        if self.children.is_empty() {
            out.push_str("/>");
            return;
        }
        out.push('>');
        for node in &self.children {
            match node {
                Node::Text(text) => out.push_str(&escape_text(text)),
                Node::Element(element) => element.write(out),
            }
        }
        out.push_str("</");
        out.push_str(&self.name);
        out.push('>');
    }
}

/// Nom local d'un nom qualifié.
pub fn local(name: &str) -> &str {
    name.rsplit_once(':').map_or(name, |(_, local)| local)
}

/// Texte échappé pour un contenu d'élément.
pub fn escape_text(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// Texte échappé pour une valeur d'attribut entre guillemets doubles.
pub fn escape_attribute(text: &str) -> String {
    escape_text(text).replace('"', "&quot;")
}

/// Document XML lu : l'élément racine, et ce qui le précède (déclaration, commentaires) gardé
/// tel quel pour la réécriture.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Document {
    pub prolog: String,
    pub root: Element,
}

impl Document {
    /// Réécrit le document : prologue d'origine, puis la racine.
    pub fn to_xml(&self) -> String {
        format!("{}{}", self.prolog, self.root.to_xml())
    }
}

/// Remplace une référence d'entité (`lt`, `#x41`…) ; une entité inconnue reste écrite.
fn entity(name: &str) -> String {
    let known = match name {
        "lt" => Some('<'),
        "gt" => Some('>'),
        "amp" => Some('&'),
        "quot" => Some('"'),
        "apos" => Some('\''),
        _ => name.strip_prefix('#').and_then(|code| {
            let value = match code.strip_prefix('x').or_else(|| code.strip_prefix('X')) {
                Some(hex) => u32::from_str_radix(hex, 16).ok(),
                None => code.parse().ok(),
            };
            value.and_then(char::from_u32)
        }),
    };
    known.map_or_else(|| format!("&{name};"), String::from)
}

/// Ajoute du texte au dernier nœud texte de l'élément, ou en crée un.
fn push_text(element: &mut Element, text: &str) {
    if let Some(Node::Text(last)) = element.children.last_mut() {
        last.push_str(text);
    } else if !text.is_empty() {
        element.children.push(Node::Text(text.to_owned()));
    }
}

fn start(event: &quick_xml::events::BytesStart<'_>) -> Result<Element, String> {
    let mut element = Element::new(event.name().into_inner());
    for attribute in event.attributes() {
        let attribute = attribute.map_err(|error| format!("attribut illisible : {error}"))?;
        let value = attribute
            .normalized_value(quick_xml::XmlVersion::Implicit1_0)
            .map_err(|error| format!("attribut illisible : {error}"))?;
        element
            .attributes
            .push((attribute.key.into_inner().to_owned(), value.into_owned()));
    }
    Ok(element)
}

/// Lit un document XML. L'erreur, en français, cite la cause.
pub fn parse(text: &str) -> Result<Document, String> {
    let mut reader = Reader::from_str(text.trim_start_matches('\u{feff}'));
    let mut stack: Vec<Element> = Vec::new();
    let mut root: Option<Element> = None;
    let mut prolog = String::new();
    loop {
        let position = reader.buffer_position();
        let event = reader
            .read_event()
            .map_err(|error| format!("XML illisible (position {position}) : {error}"))?;
        match event {
            Event::Start(event) => stack.push(start(&event)?),
            Event::Empty(event) => {
                let element = start(&event)?;
                close(element, &mut stack, &mut root)?;
            }
            Event::End(event) => {
                let element = stack
                    .pop()
                    .ok_or_else(|| "XML illisible : balise fermante en trop".to_owned())?;
                if element.name != event.name().into_inner() {
                    return Err(format!(
                        "XML illisible : <{}> fermé par </{}>",
                        element.name,
                        event.name().into_inner()
                    ));
                }
                close(element, &mut stack, &mut root)?;
            }
            Event::Text(text) => match stack.last_mut() {
                Some(parent) => push_text(parent, &text.xml10_content()),
                None if root.is_none() => prolog.push_str(&text.xml10_content()),
                None => {}
            },
            Event::GeneralRef(reference) => {
                if let Some(parent) = stack.last_mut() {
                    push_text(parent, &entity(&reference.xml10_content()));
                }
            }
            Event::CData(data) => {
                if let Some(parent) = stack.last_mut() {
                    push_text(parent, &data.xml10_content());
                }
            }
            Event::Decl(decl) if root.is_none() && stack.is_empty() => {
                prolog.push_str(&format!("<?{}?>", &*decl));
            }
            Event::Comment(_) | Event::PI(_) | Event::DocType(_) | Event::Decl(_) => {}
            Event::Eof => break,
        }
    }
    if let Some(open) = stack.last() {
        return Err(format!("XML illisible : <{}> jamais fermé", open.name));
    }
    let root = root.ok_or_else(|| "XML illisible : aucun élément".to_owned())?;
    Ok(Document { prolog, root })
}

fn close(
    element: Element,
    stack: &mut [Element],
    root: &mut Option<Element>,
) -> Result<(), String> {
    match stack.last_mut() {
        Some(parent) => parent.children.push(Node::Element(element)),
        None if root.is_none() => *root = Some(element),
        None => return Err("XML illisible : plusieurs éléments racines".to_owned()),
    }
    Ok(())
}
