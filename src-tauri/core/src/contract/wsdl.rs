//! Contrat WSDL 1.1 (V5 lot A, `docs/plan-v5.md`, R1, R2) : service SOAP 1.1 ou 1.2 lu en
//! [`Contract`] comme un contrat OpenAPI. Chaque opération d'un `binding` SOAP devient une
//! opération `POST <chemin de soap:address>`, de clé son nom ; son action, sa version et son
//! enveloppe d'exemple (tirée du schéma XSD des `types`) sont gardées dans `doc`
//! (`/wsdl/operations/<nom>`). Pur.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::parse::{Contract, Operation, SpecKind};
use crate::request::model::{Request, SoapSpec, SoapVersion};
use crate::soap::envelope;
use crate::xml::{self, Element, local};

const WSDL_NS: &str = "http://schemas.xmlsoap.org/wsdl/";
const SOAP11_BINDING: &str = "http://schemas.xmlsoap.org/wsdl/soap/";
const SOAP12_BINDING: &str = "http://schemas.xmlsoap.org/wsdl/soap12/";
/// Profondeur maximale de l'enveloppe d'exemple (types récursifs).
const MAX_DEPTH: usize = 8;

/// Le texte ressemble-t-il à du XML (et donc peut-être à un WSDL) ?
pub fn looks_xml(text: &str) -> bool {
    text.trim_start_matches('\u{feff}')
        .trim_start()
        .starts_with('<')
}

/// Espaces de noms déclarés sur un élément, ajoutés à ceux de ses ancêtres.
fn scope(parent: &BTreeMap<String, String>, element: &Element) -> BTreeMap<String, String> {
    let mut scope = parent.clone();
    for (key, value) in &element.attributes {
        if key == "xmlns" {
            scope.insert(String::new(), value.clone());
        } else if let Some(prefix) = key.strip_prefix("xmlns:") {
            scope.insert(prefix.to_owned(), value.clone());
        }
    }
    scope
}

fn namespace_of<'a>(scope: &'a BTreeMap<String, String>, element: &Element) -> Option<&'a str> {
    scope
        .get(element.prefix().unwrap_or_default())
        .map(String::as_str)
}

/// Élément XSD lu : nom, type nommé ou contenu en ligne.
struct Schemas<'a> {
    elements: BTreeMap<String, &'a Element>,
    types: BTreeMap<String, &'a Element>,
    /// Espace de noms cible et `elementFormDefault="qualified"` du schéma de chaque élément.
    namespaces: BTreeMap<String, (String, bool)>,
}

impl<'a> Schemas<'a> {
    fn read(definitions: &'a Element) -> Self {
        let mut schemas = Schemas {
            elements: BTreeMap::new(),
            types: BTreeMap::new(),
            namespaces: BTreeMap::new(),
        };
        for types in definitions.elements().filter(|e| e.local_name() == "types") {
            for schema in types.elements().filter(|e| e.local_name() == "schema") {
                let target = schema.attribute("targetNamespace").unwrap_or_default();
                let qualified = schema.attribute("elementFormDefault") == Some("qualified");
                for item in schema.elements() {
                    let Some(name) = item.attribute("name") else {
                        continue;
                    };
                    match item.local_name() {
                        "element" => {
                            schemas.elements.insert(name.to_owned(), item);
                            schemas
                                .namespaces
                                .insert(name.to_owned(), (target.to_owned(), qualified));
                        }
                        "complexType" | "simpleType" => {
                            schemas.types.insert(name.to_owned(), item);
                        }
                        _ => {}
                    }
                }
            }
        }
        schemas
    }

    /// Valeur d'exemple d'un type simple XSD.
    fn simple(kind: &str) -> &'static str {
        match local(kind) {
            "int" | "integer" | "long" | "short" | "byte" | "decimal" | "double" | "float"
            | "nonNegativeInteger" | "positiveInteger" | "unsignedInt" | "unsignedLong" => "0",
            "boolean" => "false",
            "date" => "2026-01-01",
            "dateTime" => "2026-01-01T00:00:00Z",
            "time" => "00:00:00",
            _ => "?",
        }
    }

    /// Contenu d'exemple d'un élément XSD, indenté de `indent` espaces.
    fn sample(&self, element: &Element, prefix: &str, indent: usize, depth: usize) -> String {
        if let Some(reference) = element.attribute("ref") {
            return match self.elements.get(local(reference)) {
                Some(target) if depth < MAX_DEPTH => self.sample(target, prefix, indent, depth + 1),
                _ => String::new(),
            };
        }
        let Some(name) = element.attribute("name") else {
            return String::new();
        };
        let pad = " ".repeat(indent);
        let tag = format!("{prefix}{name}");
        let inline = element
            .elements()
            .find(|e| matches!(e.local_name(), "complexType" | "simpleType"));
        let named = element
            .attribute("type")
            .and_then(|kind| self.types.get(local(kind)).copied());
        let complex = inline.or(named).filter(|t| t.local_name() == "complexType");
        match complex {
            Some(complex) if depth < MAX_DEPTH => {
                let children = self.children(complex, prefix, indent + 2, depth + 1);
                if children.is_empty() {
                    format!("{pad}<{tag}/>\n")
                } else {
                    format!("{pad}<{tag}>\n{children}{pad}</{tag}>\n")
                }
            }
            Some(_) => format!("{pad}<{tag}/>\n"),
            None => {
                let kind = element.attribute("type").unwrap_or("string");
                format!("{pad}<{tag}>{}</{tag}>\n", Self::simple(kind))
            }
        }
    }

    /// Éléments d'une séquence, d'un `all` ou du premier choix d'un type complexe.
    fn children(&self, complex: &Element, prefix: &str, indent: usize, depth: usize) -> String {
        let mut out = String::new();
        for group in complex.elements() {
            match group.local_name() {
                "sequence" | "all" => {
                    for item in group.elements() {
                        match item.local_name() {
                            "element" => out.push_str(&self.sample(item, prefix, indent, depth)),
                            "sequence" | "choice" => {
                                out.push_str(&self.children(
                                    &wrap_group(item),
                                    prefix,
                                    indent,
                                    depth,
                                ));
                            }
                            _ => {}
                        }
                    }
                }
                "choice" => {
                    if let Some(first) = group.elements().find(|e| e.local_name() == "element") {
                        out.push_str(&self.sample(first, prefix, indent, depth));
                    }
                }
                "complexContent" | "simpleContent" => {
                    for derivation in group.elements() {
                        if let Some(base) = derivation
                            .attribute("base")
                            .and_then(|b| self.types.get(local(b)))
                            && depth < MAX_DEPTH
                        {
                            out.push_str(&self.children(base, prefix, indent, depth + 1));
                        }
                        out.push_str(&self.children(derivation, prefix, indent, depth));
                    }
                }
                _ => {}
            }
        }
        out
    }
}

/// Groupe imbriqué présenté comme un type complexe d'un seul groupe.
fn wrap_group(group: &Element) -> Element {
    let mut complex = Element::new("complexType");
    complex.children.push(xml::Node::Element(group.clone()));
    complex
}

/// Opération SOAP lue d'un binding.
struct SoapOperation {
    name: String,
    action: String,
    version: SoapVersion,
    rpc: bool,
    documentation: Option<String>,
    input: Option<String>,
    /// Message de sortie (V5 lot D : réponse d'exemple d'un mock).
    output: Option<String>,
}

fn by_name<'a>(definitions: &'a Element, kind: &str, name: &str) -> Option<&'a Element> {
    definitions
        .elements()
        .find(|e| e.local_name() == kind && e.attribute("name") == Some(local(name)))
}

fn documentation(element: &Element) -> Option<String> {
    element
        .child("documentation")
        .map(|d| d.text().trim().to_owned())
        .filter(|d| !d.is_empty())
}

/// Lit un WSDL 1.1 (R1). L'erreur est un message en français.
pub fn load(text: &str) -> Result<Contract, String> {
    let document = xml::parse(text).map_err(|error| format!("{error}."))?;
    let definitions = &document.root;
    let root_scope = scope(&BTreeMap::new(), definitions);
    if definitions.local_name() != "definitions"
        || namespace_of(&root_scope, definitions) != Some(WSDL_NS)
    {
        if definitions.local_name() == "description" {
            return Err("WSDL 2.0 n'est pas pris en charge (WSDL 1.1 attendu).".to_owned());
        }
        return Err(
            "ce n'est pas un contrat WSDL 1.1 : élément « definitions » attendu.".to_owned(),
        );
    }
    let schemas = Schemas::read(definitions);
    let external_refs = definitions.elements().any(|e| e.local_name() == "import")
        || text.contains(":import ") && text.contains("schemaLocation");

    // Adresse de chaque binding, par les ports des services.
    let mut addresses: BTreeMap<String, String> = BTreeMap::new();
    let mut service_name = None;
    for service in definitions
        .elements()
        .filter(|e| e.local_name() == "service")
    {
        service_name = service_name.or(service.attribute("name"));
        for port in service.elements().filter(|e| e.local_name() == "port") {
            if let (Some(binding), Some(address)) = (
                port.attribute("binding"),
                port.child("address").and_then(|a| a.attribute("location")),
            ) {
                addresses
                    .entry(local(binding).to_owned())
                    .or_insert_with(|| address.to_owned());
            }
        }
    }

    let mut operations: Vec<SoapOperation> = Vec::new();
    let mut address = None;
    for binding in definitions
        .elements()
        .filter(|e| e.local_name() == "binding")
    {
        let binding_scope = scope(&root_scope, binding);
        let Some(soap) = binding.elements().find(|e| e.local_name() == "binding") else {
            continue;
        };
        let version = match namespace_of(&scope(&binding_scope, soap), soap) {
            Some(SOAP11_BINDING) => SoapVersion::V11,
            Some(SOAP12_BINDING) => SoapVersion::V12,
            _ => continue,
        };
        let rpc = soap.attribute("style") == Some("rpc");
        let name = binding.attribute("name").unwrap_or_default();
        if address.is_none() {
            address = addresses.get(name).cloned();
        }
        let port_type = binding
            .attribute("type")
            .and_then(|t| by_name(definitions, "portType", t));
        for operation in binding.elements().filter(|e| e.local_name() == "operation") {
            let Some(op_name) = operation.attribute("name") else {
                continue;
            };
            if operations.iter().any(|o| o.name == op_name) {
                // Même opération en SOAP 1.1 et 1.2 : la première lue reste.
                continue;
            }
            let rpc = operation
                .child("operation")
                .and_then(|o| o.attribute("style"))
                .map_or(rpc, |style| style == "rpc");
            let action = operation
                .child("operation")
                .and_then(|o| o.attribute("soapAction"))
                .unwrap_or_default()
                .to_owned();
            let abstract_op = port_type.and_then(|p| {
                p.elements()
                    .find(|e| e.local_name() == "operation" && e.attribute("name") == Some(op_name))
            });
            operations.push(SoapOperation {
                name: op_name.to_owned(),
                action,
                version,
                rpc,
                documentation: abstract_op
                    .and_then(documentation)
                    .or_else(|| documentation(operation)),
                input: abstract_op
                    .and_then(|o| o.child("input"))
                    .and_then(|i| i.attribute("message"))
                    .map(str::to_owned),
                output: abstract_op
                    .and_then(|o| o.child("output"))
                    .and_then(|i| i.attribute("message"))
                    .map(str::to_owned),
            });
        }
    }
    if operations.is_empty() {
        return Err("le WSDL n'a pas de binding SOAP (1.1 ou 1.2).".to_owned());
    }

    let (server, path) = split_address(address.as_deref().unwrap_or_default());
    let target = definitions.attribute("targetNamespace").unwrap_or_default();
    let mut details = serde_json::Map::new();
    let contract_operations = operations
        .iter()
        .map(|operation| {
            let body = body_sample(
                definitions,
                &schemas,
                operation,
                operation.input.as_deref(),
                &operation.name,
                target,
            );
            let reply = body_sample(
                definitions,
                &schemas,
                operation,
                operation.output.as_deref(),
                &format!("{}Response", operation.name),
                target,
            );
            details.insert(
                operation.name.clone(),
                json!({
                    "action": operation.action,
                    "version": match operation.version {
                        SoapVersion::V11 => "1.1",
                        SoapVersion::V12 => "1.2",
                    },
                    "envelope": envelope::wrap(operation.version, &body),
                    "response": envelope::wrap(operation.version, &reply),
                    "description": operation.documentation,
                }),
            );
            Operation {
                key: operation.name.clone(),
                method: "POST".to_owned(),
                path: path.clone(),
                operation_id: Some(operation.name.clone()),
                summary: None,
                tag: None,
                deprecated: false,
                external_refs,
            }
        })
        .collect();
    let title = definitions
        .attribute("name")
        .or(service_name)
        .map(str::to_owned)
        .unwrap_or_else(|| "Service SOAP".to_owned());
    Ok(Contract {
        title,
        version: String::new(),
        kind: SpecKind::Wsdl,
        spec_version: "1.1".to_owned(),
        description: documentation(definitions),
        servers: server.into_iter().collect(),
        operations: contract_operations,
        doc: json!({ "wsdl": { "operations": Value::Object(details) } }),
    })
}

/// `https://h:8443/ws/scoring?x` → (`https://h:8443`, `/ws/scoring`).
fn split_address(address: &str) -> (Option<String>, String) {
    let address = address.trim();
    let Some(scheme_end) = address.find("://") else {
        return (None, "/".to_owned());
    };
    let after = &address[scheme_end + 3..];
    let (host, path) = match after.find('/') {
        Some(slash) => (&after[..slash], &after[slash..]),
        None => (after, "/"),
    };
    let path = path.split(['?', '#']).next().unwrap_or("/");
    (
        Some(format!("{}{host}", &address[..scheme_end + 3])),
        path.to_owned(),
    )
}

/// Contenu de `soap:Body` du message `message` d'une opération (entrée ou sortie), indenté de 4 ;
/// `name` : élément d'un appel RPC ou d'un message vide.
fn body_sample(
    definitions: &Element,
    schemas: &Schemas<'_>,
    operation: &SoapOperation,
    message: Option<&str>,
    name: &str,
    target: &str,
) -> String {
    let message = message.and_then(|m| by_name(definitions, "message", m));
    let parts: Vec<&Element> = message
        .map(|m| m.elements().filter(|e| e.local_name() == "part").collect())
        .unwrap_or_default();
    if operation.rpc {
        // RPC : un élément du nom de l'opération, une partie par enfant.
        let mut inner = String::new();
        for part in &parts {
            let name = part.attribute("name").unwrap_or("part");
            let value = part.attribute("type").map_or("?", Schemas::simple);
            inner.push_str(&format!("      <{name}>{value}</{name}>\n"));
        }
        return format!(
            "    <ns:{0} xmlns:ns=\"{1}\">\n{inner}    </ns:{0}>\n",
            name,
            xml::escape_attribute(target)
        );
    }
    let mut out = String::new();
    for part in parts {
        let Some(element) = part
            .attribute("element")
            .and_then(|e| schemas.elements.get(local(e)))
        else {
            continue;
        };
        let name = element.attribute("name").unwrap_or_default();
        let (namespace, qualified) = schemas.namespaces.get(name).cloned().unwrap_or_default();
        let prefix = if qualified { "" } else { "ns:" };
        let mut sample = schemas.sample(element, prefix, 4, 0);
        // Déclaration de l'espace de noms sur l'élément racine du corps.
        let declaration = if qualified {
            format!(" xmlns=\"{}\"", xml::escape_attribute(&namespace))
        } else {
            format!(" xmlns:ns=\"{}\"", xml::escape_attribute(&namespace))
        };
        let open = format!("<{prefix}{name}");
        if let Some(at) = sample.find(&open) {
            sample.insert_str(at + open.len(), &declaration);
        }
        out.push_str(&sample);
    }
    if out.is_empty() {
        out = format!(
            "    <ns:{0} xmlns:ns=\"{1}\"/>\n",
            name,
            xml::escape_attribute(target)
        );
    }
    out
}

/// Détails SOAP d'une opération du contrat.
fn details<'a>(contract: &'a Contract, operation: &Operation) -> Option<&'a Value> {
    contract.doc.pointer(&format!(
        "/wsdl/operations/{}",
        operation.key.replace('~', "~0").replace('/', "~1")
    ))
}

/// Description d'une opération (documentation du WSDL).
pub fn description(contract: &Contract, operation: &Operation) -> Option<String> {
    details(contract, operation)?
        .get("description")?
        .as_str()
        .map(str::to_owned)
}

/// Enveloppe d'exemple d'une opération.
pub fn sample_envelope(contract: &Contract, operation: &Operation) -> Option<String> {
    details(contract, operation)?
        .get("envelope")?
        .as_str()
        .map(str::to_owned)
}

/// Réponse d'exemple d'une opération (enveloppe du message de sortie), pour un mock (lot D).
pub fn sample_response(contract: &Contract, operation: &Operation) -> Option<String> {
    details(contract, operation)?
        .get("response")?
        .as_str()
        .map(str::to_owned)
}

/// `SOAPAction` d'une opération.
pub fn action(contract: &Contract, operation: &Operation) -> Option<String> {
    details(contract, operation)?
        .get("action")?
        .as_str()
        .map(str::to_owned)
}

/// Requête SOAP d'une opération, liée au contrat `file` (R2).
pub fn request_for(contract: &Contract, operation: &Operation, file: &str) -> Request {
    let detail = details(contract, operation);
    let text = |key: &str| {
        detail
            .and_then(|d| d.get(key))
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_owned()
    };
    let version = if text("version") == "1.2" {
        SoapVersion::V12
    } else {
        SoapVersion::V11
    };
    let mut request = Request::soap(super::generate::request_name(operation));
    request.url = format!("{{{{baseUrl}}}}{}", operation.path);
    request.body.variants[0].content =
        sample_envelope(contract, operation).unwrap_or_else(|| envelope::empty(version));
    request.description = text("description");
    request.soap = SoapSpec {
        service: file.to_owned(),
        operation: operation.key.clone(),
        version,
        action: text("action"),
        ..SoapSpec::default()
    };
    request.contract = Some(crate::request::model::ContractLink {
        file: file.to_owned(),
        operation: operation.key.clone(),
    });
    request
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::request::model::{Operator, Protocol};

    const SCORING: &str = include_str!("fixtures/scoring.wsdl");

    #[test]
    fn so1_wsdl_lu_en_contrat() {
        let contract = super::super::parse::load(SCORING).unwrap();
        assert_eq!(contract.kind, SpecKind::Wsdl);
        assert_eq!(contract.title, "Scoring");
        assert_eq!(contract.spec_version, "1.1");
        assert_eq!(contract.servers, ["https://scoring.exemple.test"]);
        assert_eq!(
            contract.description.as_deref(),
            Some("Service de scoring des clients.")
        );
        let keys: Vec<&str> = contract.operations.iter().map(|o| o.key.as_str()).collect();
        assert_eq!(keys, ["CheckCredit", "GetScore"], "1.2 ne double pas 1.1");
        let check = &contract.operations[0];
        assert_eq!(check.method, "POST");
        assert_eq!(check.path, "/ws/scoring");
        assert_eq!(
            description(&contract, check).as_deref(),
            Some("Vérifie la solvabilité d'un client.")
        );
    }

    #[test]
    fn so2_enveloppe_d_exemple_tiree_du_schema() {
        let contract = super::super::parse::load(SCORING).unwrap();
        let envelope = sample_envelope(&contract, &contract.operations[0]).unwrap();
        let document = xml::parse(&envelope).expect("enveloppe lisible");
        let body = document.root.child("Body").unwrap();
        let check = body.child("CheckCredit").unwrap();
        assert_eq!(check.attribute("xmlns"), Some("urn:exemple:scoring"));
        assert_eq!(check.child("customerId").unwrap().text(), "?");
        let amount = check.child("amount").unwrap();
        assert_eq!(amount.child("valeur").unwrap().text(), "0");
        assert_eq!(check.child("urgent").unwrap().text(), "false");
        let score = sample_envelope(&contract, &contract.operations[1]).unwrap();
        assert!(score.contains("<customerRef>?</customerRef>"), "{score}");
    }

    #[test]
    fn so2_requete_soap_liee_avec_fault_absent() {
        let contract = super::super::parse::load(SCORING).unwrap();
        let request = request_for(&contract, &contract.operations[0], "contracts/scoring.wsdl");
        assert_eq!(request.protocol, Protocol::Soap);
        assert_eq!(request.url, "{{baseUrl}}/ws/scoring");
        assert_eq!(request.soap.action, "urn:exemple:scoring#CheckCredit");
        assert_eq!(request.soap.operation, "CheckCredit");
        assert_eq!(request.soap.version, SoapVersion::V11);
        assert!(
            request
                .body
                .content()
                .contains("<customerId>?</customerId>")
        );
        let fault = &request.assertions[0];
        assert_eq!(
            (fault.target.as_str(), fault.operator),
            ("//Fault", Operator::IsUndefined)
        );
        assert_eq!(
            request.contract.as_ref().map(|c| c.operation.as_str()),
            Some("CheckCredit")
        );
    }

    #[test]
    fn r1_wsdl_illisible_ou_sans_binding_refuse() {
        let load = super::super::parse::load;
        assert!(load("<a><b></a>").unwrap_err().contains("XML illisible"));
        assert!(load("<note/>").unwrap_err().contains("WSDL 1.1"));
        assert!(
            load("<description xmlns=\"http://www.w3.org/ns/wsdl\"/>")
                .unwrap_err()
                .contains("WSDL 2.0")
        );
        let no_binding = "<definitions xmlns=\"http://schemas.xmlsoap.org/wsdl/\"/>";
        assert!(load(no_binding).unwrap_err().contains("binding SOAP"));
    }

    #[test]
    fn so2_contrat_wsdl_range_et_requetes_creees() {
        let dir = tempfile::tempdir().unwrap();
        crate::environment::init(dir.path()).unwrap();
        let path = super::super::file::add(dir.path(), SCORING).unwrap();
        assert_eq!(path, "contracts/scoring.wsdl");
        let report =
            super::super::file::generate(dir.path(), &path, &["CheckCredit".to_owned()], None)
                .unwrap();
        assert_eq!(report.created.len(), 1, "{report:?}");
        let created = &report.created[0];
        let absolute = crate::tree::resolve(dir.path(), created).unwrap();
        let mut request = crate::request::file::read(&absolute).unwrap();
        assert_eq!(
            request.protocol,
            Protocol::Http,
            "le fichier reste une requête HTTP"
        );
        crate::soap::store::merge(dir.path(), created, &mut request);
        assert_eq!(request.protocol, Protocol::Soap);
        assert_eq!(request.soap.action, "urn:exemple:scoring#CheckCredit");
        assert_eq!(request.assertions[0].target, "//Fault");
        let listed = super::super::file::list(dir.path());
        assert_eq!(listed.len(), 1);
    }
}
