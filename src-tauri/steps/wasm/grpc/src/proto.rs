//! Lecture des fichiers `.proto` (proto2 et proto3) : paquetage, imports, messages imbriqués,
//! champs (`repeated`, `optional`, `map<…>`, `oneof`), énumérations et services. Les options
//! sont lues et ignorées, sauf `packed`. Les noms de types sont résolus comme le fait `protoc`
//! (de la portée la plus proche à la plus lointaine).

use alloc::borrow::ToOwned;
use alloc::boxed::Box;
use alloc::collections::BTreeMap;
use alloc::format;
use alloc::string::String;
use alloc::vec::Vec;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Kind {
    Double,
    Float,
    Int32,
    Int64,
    Uint32,
    Uint64,
    Sint32,
    Sint64,
    Fixed32,
    Fixed64,
    Sfixed32,
    Sfixed64,
    Bool,
    String,
    Bytes,
    Message(String),
    Enum(String),
}

impl Kind {
    fn scalar(name: &str) -> Option<Self> {
        Some(match name {
            "double" => Self::Double,
            "float" => Self::Float,
            "int32" => Self::Int32,
            "int64" => Self::Int64,
            "uint32" => Self::Uint32,
            "uint64" => Self::Uint64,
            "sint32" => Self::Sint32,
            "sint64" => Self::Sint64,
            "fixed32" => Self::Fixed32,
            "fixed64" => Self::Fixed64,
            "sfixed32" => Self::Sfixed32,
            "sfixed64" => Self::Sfixed64,
            "bool" => Self::Bool,
            "string" => Self::String,
            "bytes" => Self::Bytes,
            _ => return None,
        })
    }

    /// Se range en liste compacte (`packed`) : tout scalaire sauf chaîne et octets.
    pub fn packable(&self) -> bool {
        !matches!(self, Self::String | Self::Bytes | Self::Message(_))
    }
}

#[derive(Clone, Debug)]
pub struct Field {
    pub name: String,
    pub json_name: String,
    pub number: u32,
    pub kind: Kind,
    pub repeated: bool,
    /// `map<clé, valeur>` : la clé et la valeur (le champ est alors répété).
    pub map: Option<Box<(Kind, Kind)>>,
    pub packed: bool,
}

#[derive(Clone, Debug, Default)]
pub struct Message {
    pub fields: Vec<Field>,
}

#[derive(Clone, Debug)]
pub struct Method {
    pub service: String,
    pub name: String,
    pub input: String,
    pub output: String,
    pub streaming: bool,
}

#[derive(Default)]
pub struct Schema {
    pub messages: BTreeMap<String, Message>,
    pub enums: BTreeMap<String, Vec<(String, i32)>>,
    pub methods: Vec<Method>,
}

/// Champ lu avant résolution de son type.
struct Raw {
    scope: String,
    message: String,
    name: String,
    number: u32,
    type_name: String,
    repeated: bool,
    map: Option<(String, String)>,
    packed: Option<bool>,
    proto3: bool,
}

struct RawMethod {
    scope: String,
    service: String,
    name: String,
    input: String,
    output: String,
    streaming: bool,
}

#[derive(Default)]
struct Builder {
    raws: Vec<Raw>,
    methods: Vec<RawMethod>,
    messages: Vec<String>,
    enums: BTreeMap<String, Vec<(String, i32)>>,
}

/// Fichiers fournis par Arnod pour `import "google/protobuf/…"`.
pub const WELL_KNOWN: [(&str, &str); 4] = [
    (
        "google/protobuf/empty.proto",
        "syntax = \"proto3\"; package google.protobuf; message Empty {}",
    ),
    (
        "google/protobuf/timestamp.proto",
        "syntax = \"proto3\"; package google.protobuf; message Timestamp { int64 seconds = 1; int32 nanos = 2; }",
    ),
    (
        "google/protobuf/duration.proto",
        "syntax = \"proto3\"; package google.protobuf; message Duration { int64 seconds = 1; int32 nanos = 2; }",
    ),
    (
        "google/protobuf/wrappers.proto",
        "syntax = \"proto3\"; package google.protobuf; \
         message DoubleValue { double value = 1; } message FloatValue { float value = 1; } \
         message Int64Value { int64 value = 1; } message UInt64Value { uint64 value = 1; } \
         message Int32Value { int32 value = 1; } message UInt32Value { uint32 value = 1; } \
         message BoolValue { bool value = 1; } message StringValue { string value = 1; } \
         message BytesValue { bytes value = 1; }",
    ),
];

/// Lit tous les fichiers donnés (chemin, texte) et résout les types.
pub fn parse(files: &[(String, String)]) -> Result<Schema, String> {
    let mut builder = Builder::default();
    for (path, text) in files {
        let tokens = tokenize(text).map_err(|e| format!("{path} : {e}"))?;
        let mut p = Parser {
            tokens,
            at: 0,
            package: String::new(),
            proto3: false,
        };
        p.file(&mut builder).map_err(|e| format!("{path} : {e}"))?;
    }
    builder.resolve()
}

/// Imports d'un fichier (chemins tels qu'écrits).
pub fn imports(text: &str) -> Vec<String> {
    let Ok(tokens) = tokenize(text) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for (i, t) in tokens.iter().enumerate() {
        if *t == Token::Word("import".to_owned()) {
            for next in tokens.iter().skip(i + 1).take(2) {
                if let Token::Str(s) = next {
                    out.push(s.clone());
                    break;
                }
            }
        }
    }
    out
}

#[derive(Clone, Debug, PartialEq)]
enum Token {
    Word(String),
    Str(String),
    Sym(char),
}

fn tokenize(text: &str) -> Result<Vec<Token>, String> {
    let chars: Vec<char> = text.chars().collect();
    let mut out = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() {
            i += 1;
        } else if c == '/' && chars.get(i + 1) == Some(&'/') {
            while i < chars.len() && chars[i] != '\n' {
                i += 1;
            }
        } else if c == '/' && chars.get(i + 1) == Some(&'*') {
            i += 2;
            while i + 1 < chars.len() && !(chars[i] == '*' && chars[i + 1] == '/') {
                i += 1;
            }
            i += 2;
        } else if c == '"' || c == '\'' {
            let mut s = String::new();
            i += 1;
            while i < chars.len() && chars[i] != c {
                if chars[i] == '\\' && i + 1 < chars.len() {
                    i += 1;
                }
                s.push(chars[i]);
                i += 1;
            }
            if i >= chars.len() {
                return Err("chaîne non fermée".to_owned());
            }
            i += 1;
            out.push(Token::Str(s));
        } else if c.is_alphanumeric() || c == '_' || c == '.' || c == '-' || c == '+' {
            let mut s = String::new();
            while i < chars.len()
                && (chars[i].is_alphanumeric() || matches!(chars[i], '_' | '.' | '-' | '+'))
            {
                s.push(chars[i]);
                i += 1;
            }
            out.push(Token::Word(s));
        } else {
            out.push(Token::Sym(c));
            i += 1;
        }
    }
    Ok(out)
}

struct Parser {
    tokens: Vec<Token>,
    at: usize,
    package: String,
    proto3: bool,
}

impl Parser {
    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.at)
    }

    fn next(&mut self) -> Result<Token, String> {
        let t = self
            .tokens
            .get(self.at)
            .cloned()
            .ok_or_else(|| "fin du fichier inattendue".to_owned())?;
        self.at += 1;
        Ok(t)
    }

    fn word(&mut self) -> Result<String, String> {
        match self.next()? {
            Token::Word(w) => Ok(w),
            other => Err(format!("nom attendu, trouvé {}", show(&other))),
        }
    }

    fn expect(&mut self, c: char) -> Result<(), String> {
        match self.next()? {
            Token::Sym(s) if s == c => Ok(()),
            other => Err(format!("« {c} » attendu, trouvé {}", show(&other))),
        }
    }

    fn is_sym(&self, c: char) -> bool {
        self.peek() == Some(&Token::Sym(c))
    }

    fn is_word(&self, w: &str) -> bool {
        matches!(self.peek(), Some(Token::Word(x)) if x == w)
    }

    /// Passe jusqu'au `;` (ou un bloc `{ … }` entier).
    fn skip_statement(&mut self) -> Result<(), String> {
        let mut depth = 0;
        loop {
            match self.next()? {
                Token::Sym('{') => depth += 1,
                Token::Sym('}') => {
                    depth -= 1;
                    if depth <= 0 {
                        return Ok(());
                    }
                }
                Token::Sym(';') if depth == 0 => return Ok(()),
                _ => {}
            }
        }
    }

    fn file(&mut self, b: &mut Builder) -> Result<(), String> {
        while let Some(t) = self.peek().cloned() {
            match t {
                Token::Word(w) if w == "syntax" || w == "edition" => {
                    self.next()?;
                    self.expect('=')?;
                    if let Token::Str(s) = self.next()? {
                        self.proto3 = s == "proto3" || w == "edition";
                    }
                    self.expect(';')?;
                }
                Token::Word(w) if w == "package" => {
                    self.next()?;
                    self.package = self.word()?;
                    self.expect(';')?;
                }
                Token::Word(w) if w == "message" => {
                    self.next()?;
                    let scope = self.package.clone();
                    self.message(b, &scope)?;
                }
                Token::Word(w) if w == "enum" => {
                    self.next()?;
                    let scope = self.package.clone();
                    self.enumeration(b, &scope)?;
                }
                Token::Word(w) if w == "service" => {
                    self.next()?;
                    self.service(b)?;
                }
                Token::Sym(';') => {
                    self.next()?;
                }
                _ => self.skip_statement()?,
            }
        }
        Ok(())
    }

    fn message(&mut self, b: &mut Builder, scope: &str) -> Result<(), String> {
        let name = self.word()?;
        let full = join(scope, &name);
        b.messages.push(full.clone());
        self.expect('{')?;
        self.body(b, &full)?;
        Ok(())
    }

    /// Corps d'un message ou d'un `oneof`, jusqu'à son `}`.
    fn body(&mut self, b: &mut Builder, full: &str) -> Result<(), String> {
        loop {
            if self.is_sym('}') {
                self.next()?;
                return Ok(());
            }
            if self.is_sym(';') {
                self.next()?;
                continue;
            }
            let word = self.word()?;
            match word.as_str() {
                "message" => self.message(b, full)?,
                "enum" => self.enumeration(b, full)?,
                "oneof" => {
                    self.word()?;
                    self.expect('{')?;
                    self.body(b, full)?;
                }
                "option" | "reserved" | "extensions" | "extend" => {
                    self.skip_statement()?;
                }
                "map" => {
                    self.expect('<')?;
                    let key = self.word()?;
                    self.expect(',')?;
                    let value = self.word()?;
                    self.expect('>')?;
                    self.field_rest(b, full, &value, true, Some((key, value.clone())))?;
                }
                "repeated" => {
                    let t = self.word()?;
                    self.field_rest(b, full, &t, true, None)?;
                }
                "optional" | "required" => {
                    let t = self.word()?;
                    self.field_rest(b, full, &t, false, None)?;
                }
                "group" => return Err("les groupes proto2 ne sont pas lus".to_owned()),
                type_name => {
                    let t = type_name.to_owned();
                    self.field_rest(b, full, &t, false, None)?;
                }
            }
        }
    }

    fn field_rest(
        &mut self,
        b: &mut Builder,
        message: &str,
        type_name: &str,
        repeated: bool,
        map: Option<(String, String)>,
    ) -> Result<(), String> {
        let name = self.word()?;
        self.expect('=')?;
        let number = self
            .word()?
            .parse::<u32>()
            .map_err(|_| format!("numéro du champ « {name} » illisible"))?;
        let mut packed = None;
        if self.is_sym('[') {
            self.next()?;
            loop {
                let option = self.word()?;
                self.expect('=')?;
                let value = self.next()?;
                if option == "packed" {
                    packed = Some(value == Token::Word("true".to_owned()));
                }
                match self.next()? {
                    Token::Sym(',') => {}
                    Token::Sym(']') => break,
                    other => return Err(format!("option illisible : {}", show(&other))),
                }
            }
        }
        self.expect(';')?;
        b.raws.push(Raw {
            scope: message.to_owned(),
            message: message.to_owned(),
            name,
            number,
            type_name: type_name.to_owned(),
            repeated,
            map,
            packed,
            proto3: self.proto3,
        });
        Ok(())
    }

    fn enumeration(&mut self, b: &mut Builder, scope: &str) -> Result<(), String> {
        let name = self.word()?;
        let full = join(scope, &name);
        self.expect('{')?;
        let mut values = Vec::new();
        loop {
            if self.is_sym('}') {
                self.next()?;
                break;
            }
            if self.is_sym(';') {
                self.next()?;
                continue;
            }
            if self.is_word("option") || self.is_word("reserved") {
                self.skip_statement()?;
                continue;
            }
            let value = self.word()?;
            self.expect('=')?;
            let number = self
                .word()?
                .parse::<i32>()
                .map_err(|_| format!("valeur de « {value} » illisible"))?;
            if self.is_sym('[') {
                while !self.is_sym(']') {
                    self.next()?;
                }
                self.next()?;
            }
            self.expect(';')?;
            values.push((value, number));
        }
        b.enums.insert(full, values);
        Ok(())
    }

    fn service(&mut self, b: &mut Builder) -> Result<(), String> {
        let name = self.word()?;
        let service = join(&self.package, &name);
        self.expect('{')?;
        loop {
            if self.is_sym('}') {
                self.next()?;
                return Ok(());
            }
            if self.is_sym(';') {
                self.next()?;
                continue;
            }
            if !self.is_word("rpc") {
                self.skip_statement()?;
                continue;
            }
            self.next()?;
            let method = self.word()?;
            self.expect('(')?;
            let mut streaming = false;
            if self.is_word("stream") {
                self.next()?;
                streaming = true;
            }
            let input = self.word()?;
            self.expect(')')?;
            if self.word()? != "returns" {
                return Err(format!("« returns » attendu après {method}"));
            }
            self.expect('(')?;
            if self.is_word("stream") {
                self.next()?;
                streaming = true;
            }
            let output = self.word()?;
            self.expect(')')?;
            if self.is_sym('{') {
                self.skip_statement()?;
            } else {
                self.expect(';')?;
            }
            b.methods.push(RawMethod {
                scope: self.package.clone(),
                service: service.clone(),
                name: method,
                input,
                output,
                streaming,
            });
        }
    }
}

fn show(t: &Token) -> String {
    match t {
        Token::Word(w) => format!("« {w} »"),
        Token::Str(s) => format!("« \"{s}\" »"),
        Token::Sym(c) => format!("« {c} »"),
    }
}

fn join(scope: &str, name: &str) -> String {
    if scope.is_empty() {
        name.to_owned()
    } else {
        format!("{scope}.{name}")
    }
}

/// `nom_du_champ` → `nomDuChamp`, comme `protoc`.
pub fn json_name(name: &str) -> String {
    let mut out = String::new();
    let mut upper = false;
    for c in name.chars() {
        if c == '_' {
            upper = true;
        } else if upper {
            out.extend(c.to_uppercase());
            upper = false;
        } else {
            out.push(c);
        }
    }
    out
}

impl Builder {
    /// Type nommé `name` vu depuis `scope` : de la portée la plus proche à la racine.
    fn lookup(&self, scope: &str, name: &str) -> Option<Kind> {
        if let Some(kind) = Kind::scalar(name) {
            return Some(kind);
        }
        let found = |full: &str| -> Option<Kind> {
            if self.messages.iter().any(|m| m == full) {
                Some(Kind::Message(full.to_owned()))
            } else if self.enums.contains_key(full) {
                Some(Kind::Enum(full.to_owned()))
            } else {
                None
            }
        };
        if let Some(absolute) = name.strip_prefix('.') {
            return found(absolute);
        }
        let mut scope = scope.to_owned();
        loop {
            if let Some(kind) = found(&join(&scope, name)) {
                return Some(kind);
            }
            if scope.is_empty() {
                return None;
            }
            scope = match scope.rfind('.') {
                Some(i) => scope[..i].to_owned(),
                None => String::new(),
            };
        }
    }

    fn resolve(self) -> Result<Schema, String> {
        let mut schema = Schema {
            enums: self.enums.clone(),
            ..Schema::default()
        };
        for m in &self.messages {
            schema.messages.insert(m.clone(), Message::default());
        }
        for raw in &self.raws {
            let unknown = |t: &str| {
                format!(
                    "type « {t} » du champ « {} » de {} introuvable",
                    raw.name, raw.message
                )
            };
            let kind = self
                .lookup(&raw.scope, &raw.type_name)
                .ok_or_else(|| unknown(&raw.type_name))?;
            let map = match &raw.map {
                Some((k, v)) => {
                    let key = self.lookup(&raw.scope, k).ok_or_else(|| unknown(k))?;
                    let value = self.lookup(&raw.scope, v).ok_or_else(|| unknown(v))?;
                    Some(Box::new((key, value)))
                }
                None => None,
            };
            let packed = raw.packed.unwrap_or(raw.proto3) && kind.packable() && map.is_none();
            let field = Field {
                json_name: json_name(&raw.name),
                name: raw.name.clone(),
                number: raw.number,
                kind,
                repeated: raw.repeated,
                map,
                packed,
            };
            if let Some(message) = schema.messages.get_mut(&raw.message) {
                message.fields.push(field);
            }
        }
        for raw in &self.methods {
            let resolve = |t: &str| match self.lookup(&raw.scope, t) {
                Some(Kind::Message(full)) => Ok(full),
                _ => Err(format!(
                    "type « {t} » de la méthode {}/{} introuvable",
                    raw.service, raw.name
                )),
            };
            schema.methods.push(Method {
                service: raw.service.clone(),
                name: raw.name.clone(),
                input: resolve(&raw.input)?,
                output: resolve(&raw.output)?,
                streaming: raw.streaming,
            });
        }
        Ok(schema)
    }
}

impl Schema {
    /// `boutique.Stock/Reserve`, `Stock/Reserve`, `Stock.Reserve` ou `Reserve` (s'il est seul).
    pub fn method(&self, written: &str) -> Result<&Method, String> {
        let written = written.trim().trim_start_matches('/');
        if written.is_empty() {
            return Err(format!("Méthode vide : {}.", self.method_list()));
        }
        let (service, name) = match written.rsplit_once('/') {
            Some((s, n)) => (Some(s), n),
            None => match written.rsplit_once('.') {
                Some((s, n)) => (Some(s), n),
                None => (None, written),
            },
        };
        let found: Vec<&Method> = self
            .methods
            .iter()
            .filter(|m| {
                m.name == name
                    && service.is_none_or(|s| {
                        m.service == s || m.service.rsplit('.').next() == Some(s)
                    })
            })
            .collect();
        match found.as_slice() {
            [one] => Ok(one),
            [] => Err(format!(
                "Méthode « {written} » absente du .proto : {}.",
                self.method_list()
            )),
            _ => Err(format!(
                "« {written} » désigne plusieurs méthodes : écrivez service/méthode ({}).",
                self.method_list()
            )),
        }
    }

    fn method_list(&self) -> String {
        if self.methods.is_empty() {
            return "le fichier ne décrit aucun service".to_owned();
        }
        let names: Vec<String> = self
            .methods
            .iter()
            .map(|m| format!("{}/{}", m.service, m.name))
            .collect();
        format!("méthodes connues {}", names.join(", "))
    }

    pub fn enum_name(&self, full: &str, number: i32) -> Option<&str> {
        self.enums
            .get(full)?
            .iter()
            .find(|(_, n)| *n == number)
            .map(|(name, _)| name.as_str())
    }

    pub fn enum_number(&self, full: &str, name: &str) -> Option<i32> {
        self.enums
            .get(full)?
            .iter()
            .find(|(n, _)| n == name)
            .map(|(_, number)| *number)
    }
}
