use super::xpath::{XValue, evaluate, is_xpath};
use super::*;

const RESPONSE: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:sc="urn:scoring">
  <soap:Header/>
  <soap:Body>
    <sc:CheckCreditResponse id="r1">
      <sc:creditOk>true</sc:creditOk>
      <sc:score>712</sc:score>
      <sc:reason lang="fr">Client &amp; garant &#x41;</sc:reason>
      <sc:lines>
        <sc:line code="A">10</sc:line>
        <sc:line code="B">20</sc:line>
        <sc:line code="C"><![CDATA[<30>]]></sc:line>
      </sc:lines>
    </sc:CheckCreditResponse>
  </soap:Body>
</soap:Envelope>"#;

fn doc() -> Document {
    parse(RESPONSE).expect("XML lisible")
}

fn first(expression: &str) -> Option<String> {
    evaluate(expression, &doc()).expect("XPath valide").first()
}

#[test]
fn lecture_en_arbre() {
    let document = doc();
    assert_eq!(document.root.name, "soap:Envelope");
    assert_eq!(document.root.local_name(), "Envelope");
    assert_eq!(document.root.prefix(), Some("soap"));
    assert!(document.prolog.starts_with("<?xml"));
    let body = document.root.child("Body").expect("Body");
    let response = body.child("CheckCreditResponse").expect("réponse");
    assert_eq!(response.attribute("id"), Some("r1"));
    assert_eq!(
        response.child("reason").map(Element::text).as_deref(),
        Some("Client & garant A")
    );
    assert_eq!(
        document
            .root
            .prefix_for("http://schemas.xmlsoap.org/soap/envelope/"),
        Some("soap")
    );
}

#[test]
fn ecriture_relue_a_l_identique() {
    let document = doc();
    let again = parse(&document.to_xml()).expect("relu");
    assert_eq!(again, document);
    assert!(document.to_xml().contains("Client &amp; garant A"));
    assert!(document.to_xml().contains("&lt;30&gt;"));
}

#[test]
fn xml_illisible_explique() {
    assert!(
        parse("<a><b></a>")
            .unwrap_err()
            .starts_with("XML illisible")
    );
    assert!(parse("<a>").unwrap_err().contains("jamais fermé"));
    assert!(parse("pas du xml").unwrap_err().contains("aucun élément"));
    assert!(parse("<a/><b/>").unwrap_err().contains("plusieurs"));
}

#[test]
fn r4_chemins_et_noms_locaux() {
    assert_eq!(first("//creditOk").as_deref(), Some("true"));
    assert_eq!(first("//sc:creditOk").as_deref(), Some("true"));
    assert_eq!(first("//*:score").as_deref(), Some("712"));
    assert_eq!(
        first("/Envelope/Body/CheckCreditResponse/score").as_deref(),
        Some("712")
    );
    assert_eq!(
        first("/soap:Envelope/soap:Body/*/sc:score").as_deref(),
        Some("712")
    );
    assert_eq!(first("Envelope/Body//score").as_deref(), Some("712"));
    assert_eq!(first("//Fault"), None);
    assert_eq!(first("/Body"), None);
}

#[test]
fn r4_attributs_texte_et_predicats() {
    assert_eq!(first("//CheckCreditResponse/@id").as_deref(), Some("r1"));
    assert_eq!(first("//reason/@lang").as_deref(), Some("fr"));
    assert_eq!(first("//score/text()").as_deref(), Some("712"));
    assert_eq!(first("//line[2]").as_deref(), Some("20"));
    assert_eq!(first("//line[last()]").as_deref(), Some("<30>"));
    assert_eq!(first("//line[@code='B']").as_deref(), Some("20"));
    assert_eq!(first("//line[text()=\"10\"]/@code").as_deref(), Some("A"));
    assert_eq!(
        first("//CheckCreditResponse[score='712']/creditOk").as_deref(),
        Some("true")
    );
    assert_eq!(first("//*[local-name()='score']").as_deref(), Some("712"));
    assert_eq!(first("//line[@missing]"), None);
    assert_eq!(first("//lines[line][1]/line").as_deref(), Some("10"));
}

#[test]
fn r4_fonctions() {
    let document = doc();
    assert_eq!(
        evaluate("count(//line)", &document),
        Ok(XValue::Number(3.0))
    );
    assert_eq!(first("count(//line)").as_deref(), Some("3"));
    assert_eq!(first("local-name(/*)").as_deref(), Some("Envelope"));
    assert_eq!(first("string(//score)").as_deref(), Some("712"));
    assert_eq!(first("boolean(//Fault)").as_deref(), Some("false"));
}

#[test]
fn r4_expression_hors_sous_ensemble_refusee() {
    let document = doc();
    for expression in [
        "//a | //b",
        "//a[position()>1]",
        "//a/..",
        "sum(//a)/x",
        "//",
    ] {
        assert!(
            evaluate(expression, &document).is_err(),
            "« {expression} » devait être refusée"
        );
    }
    assert!(is_xpath("//creditOk"));
    assert!(is_xpath("count(//line)"));
    assert!(!is_xpath("body.id"));
    assert!(!is_xpath("headers.Content-Type"));
}
