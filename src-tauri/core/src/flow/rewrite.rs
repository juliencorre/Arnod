//! Étapes à réécrire (V5 lot C, 2.3-e, R9) : un script Groovy importé de SoapUI reste joint à
//! son étape, jamais exécuté. Quand chacune de ses instructions a un équivalent sans code
//! (assertion sur une variable, variable posée, renvoi vers une étape, journal), Arnod propose
//! des étapes qui le remplacent ; sinon il se réécrit à la main, en JavaScript.
//!
//! Module pur : il lit le texte du script, rien d'autre. Rien n'est inventé : une instruction
//! inconnue rend la proposition impossible.

use serde::{Deserialize, Serialize};

use super::{Action, Check, FAIL, Step};
use crate::request::model::{Operator, Scalar};

/// Ligne de la proposition, telle que l'interface la montre (« ASSERTION · total · supérieur à
/// · 0 · variable du dossier »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ProposalRow {
    /// « Assertion », « Variable », « Enchaînement ».
    pub kind: String,
    pub cells: Vec<String>,
    /// Précision estompée (« variable du dossier »).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub note: Option<String>,
}

/// Ce qu'Arnod comprend d'un script : instructions couvertes sur le total, et la proposition
/// quand tout est couvert.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RewriteProposal {
    pub covered: usize,
    pub total: usize,
    /// Lignes de la proposition ; vide quand le script se réécrit à la main.
    pub rows: Vec<ProposalRow>,
}

impl RewriteProposal {
    /// Tout le script a un équivalent sans code.
    pub fn complete(&self) -> bool {
        self.total > 0 && self.covered == self.total && !self.rows.is_empty()
    }
}

/// Une étape proposée, avant de recevoir son identifiant.
#[derive(Debug, Clone, PartialEq)]
pub struct Proposed {
    pub name: String,
    pub action: Action,
}

/// Analyse complète : la vue et les étapes.
#[derive(Debug, Clone, PartialEq)]
pub struct Analysis {
    pub view: RewriteProposal,
    pub steps: Vec<Proposed>,
    /// Renvoi de la dernière étape : une étape (par nom d'origine) ou [`FAIL`].
    pub jump: Option<String>,
}

/// Valeur lue par le script.
#[derive(Debug, Clone, PartialEq)]
enum Operand {
    /// Propriété SoapUI (`${#TestCase#total}`) : une variable dans Arnod, et sa portée.
    Var {
        name: String,
        scope: Scope,
    },
    Literal(Scalar),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Scope {
    Context,
    TestCase,
    TestSuite,
    Project,
}

impl Scope {
    fn from_name(name: &str) -> Self {
        match name {
            "TestCase" => Self::TestCase,
            "TestSuite" => Self::TestSuite,
            "Project" => Self::Project,
            _ => Self::Context,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Context => "variable du test",
            Self::TestCase => "variable du dossier",
            Self::TestSuite => "variable du dossier parent",
            Self::Project => "variable du projet",
        }
    }
}

/// Instructions du script : commentaires retirés, une instruction étalée sur plusieurs lignes
/// (parenthèses ouvertes) recollée, `;` séparant.
fn statements(code: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let mut depth: i32 = 0;
    let mut in_block = false;
    for raw in code.lines() {
        let mut line = raw.trim().to_owned();
        if in_block {
            match line.find("*/") {
                Some(end) => {
                    line = line[end + 2..].trim().to_owned();
                    in_block = false;
                }
                None => continue,
            }
        }
        if let Some(start) = line.find("/*") {
            match line[start..].find("*/") {
                Some(end) => line.replace_range(start..start + end + 2, ""),
                None => {
                    line.truncate(start);
                    in_block = true;
                }
            }
        }
        if line.trim_start().starts_with("//") {
            continue;
        }
        for part in split_semicolons(&line) {
            let part = part.trim();
            if part.is_empty() {
                continue;
            }
            if !current.is_empty() {
                current.push(' ');
            }
            current.push_str(part);
            depth += part.matches('(').count() as i32 - part.matches(')').count() as i32;
            if depth <= 0 {
                out.push(std::mem::take(&mut current));
                depth = 0;
            }
        }
    }
    if !current.trim().is_empty() {
        out.push(current);
    }
    out
}

/// Coupe aux `;` hors des chaînes.
fn split_semicolons(line: &str) -> Vec<String> {
    let mut parts = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    for c in line.chars() {
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => {}
            None if c == '\'' || c == '"' => quote = Some(c),
            None if c == ';' => {
                parts.push(std::mem::take(&mut current));
                continue;
            }
            None => {}
        }
        current.push(c);
    }
    parts.push(current);
    parts
}

/// Chaîne entre guillemets simples ou doubles, seule.
fn quoted(text: &str) -> Option<String> {
    let text = text.trim();
    let first = text.chars().next()?;
    if (first == '\'' || first == '"') && text.len() >= 2 && text.ends_with(first) {
        let inner = &text[1..text.len() - 1];
        (!inner.contains(first)).then(|| inner.to_owned())
    } else {
        None
    }
}

/// Argument unique d'un appel `prefix(…)` ; le reste après la parenthèse fermante.
fn call<'a>(text: &'a str, prefix: &str) -> Option<(&'a str, &'a str)> {
    let rest = text
        .trim()
        .strip_prefix(prefix)?
        .trim_start()
        .strip_prefix('(')?;
    let mut depth = 1;
    let mut quote: Option<char> = None;
    for (i, c) in rest.char_indices() {
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => {}
            None if c == '\'' || c == '"' => quote = Some(c),
            None if c == '(' => depth += 1,
            None if c == ')' => {
                depth -= 1;
                if depth == 0 {
                    return Some((&rest[..i], &rest[i + 1..]));
                }
            }
            None => {}
        }
    }
    None
}

/// Deux arguments `"a", b`.
fn two_args(args: &str) -> Option<(String, String)> {
    let mut quote: Option<char> = None;
    for (i, c) in args.char_indices() {
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => {}
            None if c == '\'' || c == '"' => quote = Some(c),
            None if c == ',' => {
                return Some((args[..i].trim().to_owned(), args[i + 1..].trim().to_owned()));
            }
            None => {}
        }
    }
    None
}

/// Conversion de type sans effet sur la valeur (`as BigDecimal`, `.toInteger()`…).
fn strip_conversion(text: &str) -> &str {
    let mut text = text.trim();
    loop {
        let before = text;
        for suffix in [
            ".toInteger()",
            ".toBigDecimal()",
            ".toDouble()",
            ".toLong()",
            ".toString()",
            ".trim()",
        ] {
            if let Some(rest) = text.strip_suffix(suffix) {
                text = rest.trim();
            }
        }
        if let Some(at) = text.rfind(" as ") {
            let ty = text[at + 4..].trim();
            if !ty.is_empty() && ty.chars().all(|c| c.is_ascii_alphanumeric()) {
                text = text[..at].trim();
            }
        }
        if text == before {
            return text;
        }
    }
}

/// `${#Scope#prop}` ou `${prop}` d'un `context.expand`.
fn expansion(text: &str) -> Option<(String, Scope)> {
    let inner = text.trim().strip_prefix("${")?.strip_suffix('}')?;
    if inner.starts_with('=') {
        return None;
    }
    match inner.strip_prefix('#') {
        Some(rest) => {
            let (scope, name) = rest.split_once('#')?;
            (!name.is_empty() && !name.contains('#'))
                .then(|| (name.to_owned(), Scope::from_name(scope)))
        }
        None => {
            (!inner.contains('#') && !inner.is_empty()).then(|| (inner.to_owned(), Scope::Context))
        }
    }
}

/// Lecteurs de propriété reconnus et leur portée.
const GETTERS: [(&str, Scope); 5] = [
    (
        "testRunner.testCase.testSuite.project.getPropertyValue",
        Scope::Project,
    ),
    (
        "testRunner.testCase.testSuite.getPropertyValue",
        Scope::TestSuite,
    ),
    ("testRunner.testCase.getPropertyValue", Scope::TestCase),
    ("context.testCase.getPropertyValue", Scope::TestCase),
    ("context.getProperty", Scope::Context),
];

/// Écrivains de propriété reconnus.
const SETTERS: [&str; 5] = [
    "testRunner.testCase.testSuite.project.setPropertyValue",
    "testRunner.testCase.testSuite.setPropertyValue",
    "testRunner.testCase.setPropertyValue",
    "context.testCase.setPropertyValue",
    "context.setProperty",
];

fn literal(text: &str) -> Option<Scalar> {
    let text = text.trim();
    if let Some(s) = quoted(text) {
        return Some(Scalar::Text(s));
    }
    if let Ok(n) = text.parse::<i64>() {
        return Some(Scalar::Int(n));
    }
    if text.chars().any(|c| c.is_ascii_digit())
        && let Ok(f) = text.parse::<f64>()
    {
        return Some(Scalar::Float(f));
    }
    match text {
        "true" => Some(Scalar::Bool(true)),
        "false" => Some(Scalar::Bool(false)),
        _ => None,
    }
}

/// Valeur d'une expression : alias connu, lecture de propriété ou littéral.
fn operand(text: &str, aliases: &[(String, Operand)]) -> Option<Operand> {
    let text = strip_conversion(text);
    if let Some((_, value)) = aliases.iter().find(|(name, _)| name == text) {
        return Some(value.clone());
    }
    if let Some((arg, rest)) = call(text, "context.expand")
        && rest.trim().is_empty()
    {
        let (name, scope) = expansion(&quoted(arg)?)?;
        return Some(Operand::Var { name, scope });
    }
    for (getter, scope) in GETTERS {
        if let Some((arg, rest)) = call(text, getter)
            && rest.trim().is_empty()
        {
            return Some(Operand::Var {
                name: quoted(arg)?,
                scope,
            });
        }
    }
    literal(text).map(Operand::Literal)
}

const COMPARISONS: [(&str, Operator, Operator); 6] = [
    ("==", Operator::Equals, Operator::Equals),
    ("!=", Operator::NotEquals, Operator::NotEquals),
    (">=", Operator::GreaterOrEqual, Operator::LessOrEqual),
    ("<=", Operator::LessOrEqual, Operator::GreaterOrEqual),
    (">", Operator::GreaterThan, Operator::LessThan),
    ("<", Operator::LessThan, Operator::GreaterThan),
];

fn operator_label(operator: Operator) -> &'static str {
    match operator {
        Operator::Equals => "égal à",
        Operator::NotEquals => "différent de",
        Operator::GreaterThan => "supérieur à",
        Operator::LessThan => "inférieur à",
        Operator::GreaterOrEqual => "supérieur ou égal à",
        Operator::LessOrEqual => "inférieur ou égal à",
        Operator::IsTruthy => "vrai",
        _ => "",
    }
}

fn scalar_text(value: &Scalar) -> String {
    match value {
        Scalar::Text(s) => s.clone(),
        Scalar::Int(n) => n.to_string(),
        Scalar::Float(f) => f.to_string(),
        Scalar::Bool(b) => b.to_string(),
    }
}

/// Position d'un opérateur de comparaison hors des chaînes et des parenthèses.
fn comparison(text: &str) -> Option<(usize, &'static str, Operator, Operator)> {
    let mut quote: Option<char> = None;
    let mut depth = 0;
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let c = bytes[i] as char;
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => {}
            None if c == '\'' || c == '"' => quote = Some(c),
            None if c == '(' => depth += 1,
            None if c == ')' => depth -= 1,
            None if depth == 0 => {
                for (symbol, op, flipped) in COMPARISONS {
                    if text[i..].starts_with(symbol) {
                        return Some((i, symbol, op, flipped));
                    }
                }
            }
            None => {}
        }
        i += 1;
    }
    None
}

/// `assert …` : une variable comparée à un littéral.
fn assertion(expr: &str, aliases: &[(String, Operand)]) -> Option<(Check, ProposalRow)> {
    let expr = expr.trim();
    let (name, scope, operator, value) = match comparison(expr) {
        Some((at, symbol, op, flipped)) => {
            let left = operand(&expr[..at], aliases)?;
            let right = operand(&expr[at + symbol.len()..], aliases)?;
            match (left, right) {
                (Operand::Var { name, scope }, Operand::Literal(v)) => (name, scope, op, Some(v)),
                (Operand::Literal(v), Operand::Var { name, scope }) => {
                    (name, scope, flipped, Some(v))
                }
                _ => return None,
            }
        }
        None => match operand(expr, aliases)? {
            Operand::Var { name, scope } => (name, scope, Operator::IsTruthy, None),
            Operand::Literal(_) => return None,
        },
    };
    let mut cells = vec![name.clone(), operator_label(operator).to_owned()];
    if let Some(v) = &value {
        cells.push(scalar_text(v));
    }
    Some((
        Check {
            target: format!("vars.{name}"),
            operator,
            value,
        },
        ProposalRow {
            kind: "Assertion".to_owned(),
            cells,
            note: Some(scope.label().to_owned()),
        },
    ))
}

/// Déclaration `def x = …` : nom et expression.
fn declaration(statement: &str) -> Option<(String, String)> {
    let (head, value) = statement.split_once('=')?;
    if value.starts_with('=') {
        return None;
    }
    let words: Vec<&str> = head.split_whitespace().collect();
    let [ty, name] = words.as_slice() else {
        return None;
    };
    let types = [
        "def",
        "String",
        "int",
        "Integer",
        "long",
        "Long",
        "BigDecimal",
        "double",
        "Double",
        "float",
        "boolean",
        "Boolean",
        "var",
    ];
    (types.contains(ty) && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'))
        .then(|| ((*name).to_owned(), value.trim().to_owned()))
}

/// Analyse un script Groovy (R9).
pub fn analyze(code: &str) -> Analysis {
    let mut aliases: Vec<(String, Operand)> = Vec::new();
    let mut view = RewriteProposal {
        covered: 0,
        total: 0,
        rows: Vec::new(),
    };
    let mut steps: Vec<Proposed> = Vec::new();
    let mut jump: Option<String> = None;
    let mut understood = true;
    for statement in statements(code) {
        let statement = statement.trim();
        if statement == "return" || statement.starts_with("import ") {
            continue;
        }
        // Une lecture rangée dans une variable locale du script : pas une instruction.
        if let Some((name, value)) = declaration(statement)
            && let Some(read) = operand(&value, &aliases)
        {
            aliases.push((name, read));
            continue;
        }
        view.total += 1;
        if jump.is_some() {
            // Rien ne suit un renvoi dans une étape sans code.
            understood = false;
            continue;
        }
        if let Some(rest) = statement.strip_prefix("assert ") {
            let rest = rest.split_once(" : ").map_or(rest, |(e, _)| e);
            if let Some((check, row)) = assertion(rest, &aliases) {
                steps.push(Proposed {
                    name: String::new(),
                    action: Action::Condition {
                        check,
                        otherwise: Some(FAIL.to_owned()),
                    },
                });
                view.rows.push(row);
                view.covered += 1;
                continue;
            }
        }
        if let Some((args, rest)) = SETTERS.iter().find_map(|s| call(statement, s))
            && rest.trim().is_empty()
            && let Some((name, value)) = two_args(args)
            && let Some(name) = quoted(&name)
            && let Some(read) = operand(&value, &aliases)
        {
            let value = match read {
                Operand::Var { name, .. } => format!("{{{{{name}}}}}"),
                Operand::Literal(v) => scalar_text(&v),
            };
            view.rows.push(ProposalRow {
                kind: "Variable".to_owned(),
                cells: vec![name.clone(), "prend la valeur".to_owned(), value.clone()],
                note: None,
            });
            steps.push(Proposed {
                name: format!("Définir {name}"),
                action: Action::Variable {
                    variable: name,
                    value,
                },
            });
            view.covered += 1;
            continue;
        }
        if let Some((arg, rest)) = call(statement, "testRunner.gotoStepByName")
            && rest.trim().is_empty()
            && let Some(target) = quoted(arg)
        {
            view.rows.push(ProposalRow {
                kind: "Enchaînement".to_owned(),
                cells: vec!["ensuite, aller à l'étape".to_owned(), target.clone()],
                note: None,
            });
            jump = Some(target);
            view.covered += 1;
            continue;
        }
        if let Some((_, rest)) = call(statement, "testRunner.fail")
            && rest.trim().is_empty()
        {
            view.rows.push(ProposalRow {
                kind: "Enchaînement".to_owned(),
                cells: vec!["ensuite, fin en échec".to_owned()],
                note: None,
            });
            jump = Some(FAIL.to_owned());
            view.covered += 1;
            continue;
        }
        let logging = ["log.info", "log.debug", "log.warn", "log.error", "println"]
            .iter()
            .any(|l| call(statement, l).is_some_and(|(_, rest)| rest.trim().is_empty()));
        if logging {
            view.covered += 1;
            continue;
        }
        understood = false;
    }
    // Un renvoi seul n'a pas d'étape où se poser.
    if !understood || steps.is_empty() {
        view.rows.clear();
        steps.clear();
        jump = None;
    }
    Analysis { view, steps, jump }
}

/// Remplace l'étape `id` (à réécrire) par la proposition ; `resolve` donne l'identifiant d'une
/// étape d'après son nom d'origine. La première étape garde l'identifiant (les renvois vers
/// elle suivent), la dernière prend le renvoi du script, sinon la suite de l'étape remplacée.
pub fn accept(
    steps: &mut Vec<Step>,
    id: &str,
    free_id: &mut dyn FnMut() -> String,
) -> Result<(), String> {
    let at = steps
        .iter()
        .position(|s| s.id == id)
        .ok_or_else(|| "Cette étape n'est plus dans le test.".to_owned())?;
    let Some(step) = steps.get(at) else {
        return Err("Cette étape n'est plus dans le test.".to_owned());
    };
    let rewrite = step
        .rewrite
        .clone()
        .ok_or_else(|| "Cette étape n'est pas à réécrire.".to_owned())?;
    let analysis = analyze(&rewrite.code);
    if !analysis.view.complete() {
        return Err(
            "Ce script n'a pas d'équivalent sans code : réécrivez-le en JavaScript.".to_owned(),
        );
    }
    let jump = match &analysis.jump {
        None => step.next.clone(),
        Some(target) if target == FAIL => Some(FAIL.to_owned()),
        Some(target) => {
            let found = rewrite
                .targets
                .get(target)
                .filter(|id| steps.iter().any(|s| &s.id == *id))
                .cloned()
                .or_else(|| {
                    steps
                        .iter()
                        .find(|s| s.name == *target)
                        .map(|s| s.id.clone())
                });
            Some(found.ok_or_else(|| {
                format!(
                    "L'étape « {target} » vers laquelle le script renvoie n'est plus dans le test."
                )
            })?)
        }
    };
    let original = step.clone();
    let count = analysis.steps.len();
    let mut replacement = Vec::with_capacity(count);
    for (i, proposed) in analysis.steps.into_iter().enumerate() {
        let name = if i == 0 || proposed.name.is_empty() {
            if i == 0 {
                original.name.clone()
            } else {
                format!("{} ({})", original.name, i + 1)
            }
        } else {
            proposed.name
        };
        replacement.push(Step {
            id: if i == 0 {
                original.id.clone()
            } else {
                free_id()
            },
            name,
            action: proposed.action,
            next: if i + 1 == count { jump.clone() } else { None },
            on_failure: original.on_failure,
            rewrite: None,
        });
    }
    steps.splice(at..=at, replacement);
    Ok(())
}

/// « Réécrire en JavaScript » : l'étape devient une étape script, le code d'origine en
/// commentaire à remplacer ; elle échoue tant qu'il n'est pas réécrit.
pub fn as_script(steps: &mut [Step], id: &str) -> Result<(), String> {
    let step = steps
        .iter_mut()
        .find(|s| s.id == id)
        .ok_or_else(|| "Cette étape n'est plus dans le test.".to_owned())?;
    let rewrite = step
        .rewrite
        .take()
        .ok_or_else(|| "Cette étape n'est pas à réécrire.".to_owned())?;
    let mut code = format!(
        "// Script {} d'origine, à réécrire en JavaScript :\n",
        rewrite.language
    );
    for line in rewrite.code.lines() {
        code.push_str("// ");
        code.push_str(line);
        code.push('\n');
    }
    code.push_str("throw new Error(\"Étape à réécrire en JavaScript.\");\n");
    step.action = Action::Script { code };
    Ok(())
}

/// Étape à réécrire d'une liste, s'il y en a une : le test ne s'exécute pas (R9).
pub fn pending(steps: &[Step]) -> Option<&Step> {
    steps.iter().find(|s| s.rewrite.is_some())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::flow::Rewrite;

    const TOTAL: &str = "def total = context.expand(\n    '${#TestCase#total}') as BigDecimal\nassert total > 0\ntestRunner.gotoStepByName(\"Payer\")\n";

    fn groovy(id: &str, name: &str, code: &str) -> Step {
        Step {
            id: id.to_owned(),
            name: name.to_owned(),
            action: Action::Script {
                code: String::new(),
            },
            next: None,
            on_failure: None,
            rewrite: Some(Rewrite {
                language: "groovy".to_owned(),
                code: code.to_owned(),
                targets: [("Payer".to_owned(), "r:payer.yml".to_owned())].into(),
            }),
        }
    }

    #[test]
    fn su1_assertion_et_renvoi_proposes_sans_code() {
        let analysis = analyze(TOTAL);
        assert_eq!(analysis.view.covered, 2);
        assert_eq!(
            analysis.view.total, 2,
            "la lecture n'est pas une instruction"
        );
        assert!(analysis.view.complete());
        assert_eq!(analysis.view.rows[0].kind, "Assertion");
        assert_eq!(analysis.view.rows[0].cells, ["total", "supérieur à", "0"]);
        assert_eq!(
            analysis.view.rows[0].note.as_deref(),
            Some("variable du dossier")
        );
        assert_eq!(
            analysis.view.rows[1].cells,
            ["ensuite, aller à l'étape", "Payer"]
        );
        assert_eq!(analysis.jump.as_deref(), Some("Payer"));
        let Action::Condition { check, otherwise } = &analysis.steps[0].action else {
            panic!("condition attendue");
        };
        assert_eq!(check.target, "vars.total");
        assert_eq!(check.operator, Operator::GreaterThan);
        assert_eq!(check.value, Some(Scalar::Int(0)));
        assert_eq!(otherwise.as_deref(), Some(FAIL));
    }

    #[test]
    fn su1_variables_posees_et_journal() {
        let code = "log.info('début')\ntestRunner.testCase.setPropertyValue(\"statut\", \"PAYE\"); context.setProperty('copie', context.expand('${#Project#ref}'))";
        let analysis = analyze(code);
        assert!(analysis.view.complete());
        assert_eq!(analysis.view.total, 3);
        assert_eq!(analysis.steps.len(), 2);
        assert_eq!(
            analysis.steps[1].action,
            Action::Variable {
                variable: "copie".to_owned(),
                value: "{{ref}}".to_owned()
            }
        );
    }

    #[test]
    fn r9_un_script_inconnu_se_reecrit_a_la_main() {
        let code = "def total = context.expand('${#TestCase#total}') as BigDecimal\nfor (i in 1..3) { log.info(i) }\nassert total > 0";
        let analysis = analyze(code);
        assert_eq!(analysis.view.covered, 1);
        assert_eq!(analysis.view.total, 2);
        assert!(!analysis.view.complete());
        assert!(analysis.view.rows.is_empty(), "rien n'est inventé");
        assert!(analysis.steps.is_empty());
    }

    #[test]
    fn su1_accepter_remplace_l_etape_et_garde_son_identifiant() {
        let mut steps = vec![
            Step::request("panier.yml"),
            groovy("g1", "Contrôler le total", TOTAL),
            Step::request("annuler.yml"),
            Step::request("payer.yml"),
        ];
        let mut n = 0;
        accept(&mut steps, "g1", &mut || {
            n += 1;
            format!("s{n}")
        })
        .unwrap();
        assert_eq!(steps.len(), 4);
        assert_eq!(steps[1].id, "g1");
        assert_eq!(steps[1].name, "Contrôler le total");
        assert!(steps[1].rewrite.is_none());
        assert_eq!(steps[1].next.as_deref(), Some("r:payer.yml"));
        assert!(pending(&steps).is_none());
    }

    #[test]
    fn r9_reecrire_en_javascript_garde_le_code_en_commentaire() {
        let mut steps = vec![groovy("g1", "Calculer", "def x = 1\nx.times { }")];
        assert!(pending(&steps).is_some());
        as_script(&mut steps, "g1").unwrap();
        let Action::Script { code } = &steps[0].action else {
            panic!("script attendu");
        };
        assert!(code.contains("// x.times { }"));
        assert!(code.contains("throw new Error"));
        assert!(pending(&steps).is_none());
        assert!(accept(&mut steps, "g1", &mut String::new).is_err());
    }
}
