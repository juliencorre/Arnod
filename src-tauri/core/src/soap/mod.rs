//! SOAP (V5, `docs/plan-v5.md`) : enveloppe, en-têtes ajoutés à l'envoi (R3), WS-Addressing
//! (R5), pièces jointes MTOM (R6), et ce qui est gardé dans `extensions.arnod.soap` (Q1).

pub mod envelope;
pub mod security;
pub mod store;

use crate::request::model::{Assertion, Operator, Origin};

/// Espace de noms de l'enveloppe SOAP 1.1.
pub const SOAP11_NS: &str = "http://schemas.xmlsoap.org/soap/envelope/";
/// Espace de noms de l'enveloppe SOAP 1.2.
pub const SOAP12_NS: &str = "http://www.w3.org/2003/05/soap-envelope";
/// WS-Addressing 1.0.
pub const WSA_NS: &str = "http://www.w3.org/2005/08/addressing";
/// XOP (MTOM).
pub const XOP_NS: &str = "http://www.w3.org/2004/08/xop/include";

/// Identifiant de l'assertion « SOAP Fault absent ».
pub const FAULT_ID: &str = "soap-fault";

/// « SOAP Fault absent » (R2) : `//Fault` n'existe pas.
pub fn fault_absent() -> Assertion {
    Assertion {
        id: FAULT_ID.to_owned(),
        target: "//Fault".to_owned(),
        operator: Operator::IsUndefined,
        value: None,
        origin: Origin::Manual,
        enabled: true,
    }
}
