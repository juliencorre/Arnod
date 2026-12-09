//! Enveloppe SOAP à l'envoi : type de contenu et `SOAPAction` (R3), WS-Addressing (R5),
//! MTOM (R6). Pur.

use super::{SOAP11_NS, SOAP12_NS, WSA_NS, XOP_NS};
use crate::request::model::{SoapSpec, SoapVersion};
use crate::request::upload::{self, Upload};
use crate::xml::{self, Element, Node};

/// Espace de noms de l'enveloppe d'une version.
pub fn namespace(version: SoapVersion) -> &'static str {
    match version {
        SoapVersion::V11 => SOAP11_NS,
        SoapVersion::V12 => SOAP12_NS,
    }
}

/// Enveloppe vide d'une version, avec un corps à remplir.
pub fn empty(version: SoapVersion) -> String {
    wrap(version, "    \n")
}

/// Enveloppe d'une version autour d'un contenu de `soap:Body` déjà écrit (indenté de 4).
pub fn wrap(version: SoapVersion, body: &str) -> String {
    format!(
        "<soap:Envelope xmlns:soap=\"{}\">\n  <soap:Header/>\n  <soap:Body>\n{body}  </soap:Body>\n</soap:Envelope>\n",
        namespace(version)
    )
}

/// Type de contenu d'une enveloppe (R3).
pub fn content_type(version: SoapVersion, action: &str) -> String {
    match version {
        SoapVersion::V11 => "text/xml; charset=utf-8".to_owned(),
        SoapVersion::V12 if action.is_empty() => "application/soap+xml; charset=utf-8".to_owned(),
        SoapVersion::V12 => format!(
            "application/soap+xml; charset=utf-8; action=\"{}\"",
            action.replace('"', "")
        ),
    }
}

/// En-têtes ajoutés à l'envoi, sauf ceux déjà écrits (R3).
pub fn add_headers(version: SoapVersion, action: &str, headers: &mut Vec<(String, String)>) {
    let has = |headers: &[(String, String)], name: &str| {
        headers.iter().any(|(n, _)| n.eq_ignore_ascii_case(name))
    };
    if !has(headers, "Content-Type") {
        headers.push(("Content-Type".to_owned(), content_type(version, action)));
    }
    if version == SoapVersion::V11 && !has(headers, "SOAPAction") {
        headers.push((
            "SOAPAction".to_owned(),
            format!("\"{}\"", action.replace('"', "")),
        ));
    }
}

fn unreadable(error: &str) -> String {
    format!("L'enveloppe SOAP n'est pas du XML lisible : {error}. Rien n'a été envoyé.")
}

/// Élément `soap:Header` de l'enveloppe, créé avant `soap:Body` s'il manque.
pub fn header_of(envelope: &mut Element) -> &mut Element {
    let prefix = envelope.prefix().map(str::to_owned);
    let index = envelope.children.iter().position(
        |node| matches!(node, Node::Element(element) if element.local_name() == "Header"),
    );
    let index = index.unwrap_or_else(|| {
        let name = match &prefix {
            Some(prefix) => format!("{prefix}:Header"),
            None => "Header".to_owned(),
        };
        let at = envelope
            .children
            .iter()
            .position(|node| matches!(node, Node::Element(_)))
            .unwrap_or(envelope.children.len());
        envelope
            .children
            .insert(at, Node::Element(Element::new(name)));
        at
    });
    match &mut envelope.children[index] {
        Node::Element(element) => element,
        Node::Text(_) => unreachable!("index d'un élément"),
    }
}

fn wsa(name: &str, text: &str) -> Node {
    let mut element = Element::new(format!("wsa:{name}"));
    element
        .attributes
        .push(("xmlns:wsa".to_owned(), WSA_NS.to_owned()));
    element.children.push(Node::Text(text.to_owned()));
    Node::Element(element)
}

/// WS-Addressing (R5) : `wsa:Action`, `wsa:MessageID` et `wsa:To` ajoutés à l'en-tête, sauf
/// ceux déjà écrits. `message_id` est tiré par l'appelant (`urn:uuid:…`).
pub fn add_addressing(envelope: &mut Element, action: &str, message_id: &str, to: &str) {
    let header = header_of(envelope);
    for (name, value) in [("Action", action), ("MessageID", message_id), ("To", to)] {
        if header.child(name).is_none() {
            header.children.push(wsa(name, value));
        }
    }
}

/// MTOM (R6) : un élément dont le texte est `cid:<nom>` d'une pièce jointe devient
/// `<xop:Include href="cid:<nom>"/>`. Rend les noms remplacés.
pub fn include_attachments(element: &mut Element, names: &[String]) -> Vec<String> {
    let mut done = Vec::new();
    replace_cids(element, names, &mut done);
    done
}

fn replace_cids(element: &mut Element, names: &[String], done: &mut Vec<String>) {
    let text = element.text();
    let only_text = element
        .children
        .iter()
        .all(|node| matches!(node, Node::Text(_)));
    if only_text
        && let Some(name) = text.trim().strip_prefix("cid:")
        && names.iter().any(|n| n == name)
    {
        let mut include = Element::new("xop:Include");
        include.attributes = vec![
            ("xmlns:xop".to_owned(), XOP_NS.to_owned()),
            ("href".to_owned(), format!("cid:{name}")),
        ];
        element.children = vec![Node::Element(include)];
        done.push(name.to_owned());
        return;
    }
    for child in element.elements_mut() {
        replace_cids(child, names, done);
    }
}

/// Ce qui part pour une requête SOAP, variables déjà remplacées.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Outgoing {
    pub body: String,
    pub upload: Option<Upload>,
    /// Type de contenu à imposer (MTOM : `multipart/related`) ; `None` : celui de R3.
    pub content_type: Option<String>,
}

/// Prépare l'enveloppe (R5, R6). `action` et `attachments` ont leurs variables remplacées ;
/// `message_id` est tiré par l'appelant. Une enveloppe illisible n'est refusée que si elle doit
/// être réécrite.
pub fn prepare(
    spec: &SoapSpec,
    envelope: &str,
    action: &str,
    attachments: &[String],
    url: &str,
    message_id: &str,
) -> Result<Outgoing, String> {
    let attachments: Vec<String> = attachments
        .iter()
        .map(|a| a.trim().to_owned())
        .filter(|a| !a.is_empty())
        .collect();
    if !spec.addressing && attachments.is_empty() {
        return Ok(Outgoing {
            body: envelope.to_owned(),
            upload: None,
            content_type: None,
        });
    }
    let mut document = xml::parse(envelope).map_err(|error| unreadable(&error))?;
    if spec.addressing {
        add_addressing(&mut document.root, action, message_id, url);
    }
    let body = document.to_xml();
    if attachments.is_empty() {
        return Ok(Outgoing {
            body,
            upload: None,
            content_type: None,
        });
    }
    let names: Vec<String> = attachments.iter().map(|a| upload::file_name(a)).collect();
    include_attachments(&mut document.root, &names);
    let body = document.to_xml();
    let boundary = upload::boundary();
    let root_type = match spec.version {
        SoapVersion::V11 => "text/xml",
        SoapVersion::V12 => "application/soap+xml",
    };
    let mut content_type = format!(
        "multipart/related; type=\"application/xop+xml\"; start=\"<racine>\"; start-info=\"{root_type}\"; boundary=\"{boundary}\""
    );
    if spec.version == SoapVersion::V12 && !action.is_empty() {
        content_type.push_str(&format!("; action=\"{}\"", action.replace('"', "")));
    }
    Ok(Outgoing {
        body: body.clone(),
        upload: Some(Upload::Related {
            boundary,
            root_type: root_type.to_owned(),
            envelope: body,
            files: attachments,
        }),
        content_type: Some(content_type),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const ENVELOPE: &str = "<soap:Envelope xmlns:soap=\"http://schemas.xmlsoap.org/soap/envelope/\"><soap:Body><Up><doc>cid:releve.pdf</doc><note>cid:autre</note></Up></soap:Body></soap:Envelope>";

    #[test]
    fn r3_en_tetes_soap_11_et_12() {
        let mut headers = Vec::new();
        add_headers(SoapVersion::V11, "urn:CheckCredit", &mut headers);
        assert_eq!(
            headers,
            [
                (
                    "Content-Type".to_owned(),
                    "text/xml; charset=utf-8".to_owned()
                ),
                ("SOAPAction".to_owned(), "\"urn:CheckCredit\"".to_owned()),
            ]
        );
        let mut headers = vec![("content-type".to_owned(), "text/xml".to_owned())];
        add_headers(SoapVersion::V12, "urn:X", &mut headers);
        assert_eq!(headers.len(), 1, "un en-tête écrit prime");
        assert_eq!(
            content_type(SoapVersion::V12, "urn:X"),
            "application/soap+xml; charset=utf-8; action=\"urn:X\""
        );
    }

    #[test]
    fn r5_ws_addressing_ajoute_une_fois() {
        let spec = SoapSpec {
            addressing: true,
            ..SoapSpec::default()
        };
        let out = prepare(&spec, ENVELOPE, "urn:Up", &[], "https://h/ws", "urn:uuid:1").unwrap();
        let doc = xml::parse(&out.body).unwrap();
        let header = doc.root.child("Header").expect("en-tête créé");
        assert_eq!(header.name, "soap:Header");
        assert_eq!(header.child("Action").unwrap().text(), "urn:Up");
        assert_eq!(header.child("MessageID").unwrap().text(), "urn:uuid:1");
        assert_eq!(header.child("To").unwrap().text(), "https://h/ws");
        assert!(out.upload.is_none());
        // Relu : rien n'est doublé.
        let again = prepare(
            &spec,
            &out.body,
            "urn:Up",
            &[],
            "https://h/ws",
            "urn:uuid:2",
        )
        .unwrap();
        let doc = xml::parse(&again.body).unwrap();
        assert_eq!(doc.root.child("Header").unwrap().elements().count(), 3);
    }

    #[test]
    fn r6_mtom_en_multipart_related() {
        let spec = SoapSpec::default();
        let out = prepare(
            &spec,
            ENVELOPE,
            "urn:Up",
            &["fichiers/releve.pdf".to_owned()],
            "https://h/ws",
            "",
        )
        .unwrap();
        assert!(out.body.contains("<doc><xop:Include xmlns:xop=\"http://www.w3.org/2004/08/xop/include\" href=\"cid:releve.pdf\"/></doc>"));
        assert!(out.body.contains("<note>cid:autre</note>"));
        let content_type = out.content_type.unwrap();
        assert!(content_type.starts_with("multipart/related; type=\"application/xop+xml\""));
        assert!(
            matches!(out.upload, Some(Upload::Related { ref files, .. }) if files == &["fichiers/releve.pdf".to_owned()])
        );
    }

    #[test]
    fn sans_option_l_enveloppe_part_telle_quelle() {
        let out = prepare(&SoapSpec::default(), "pas <du xml", "", &[], "", "").unwrap();
        assert_eq!(out.body, "pas <du xml");
        let spec = SoapSpec {
            addressing: true,
            ..SoapSpec::default()
        };
        assert!(
            prepare(&spec, "pas <du xml", "", &[], "", "")
                .unwrap_err()
                .contains("pas du XML lisible")
        );
    }
}
