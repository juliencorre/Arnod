//! Jeux de données (`docs/plan-v4.md`, lot D, R11, R12) : un tableau CSV du projet, une colonne
//! par variable, une ligne par cas, lié à une requête par une étiquette (`data:` ou
//! `data-file:`).
//!
//! Le CSV est lu et écrit à la main (RFC 4180, séparateur `,`, `;` ou tabulation reconnu à la
//! lecture). Un classeur (`.xlsx`, `.xlsm`, `.xls`, `.ods`) est lu par `calamine`, sa première
//! feuille seulement, et jamais écrit : il reste un fichier lié en lecture seule (4.7-a bis). Le
//! tableau d'Arnod est rangé dans `données/`.

use std::collections::BTreeMap;
use std::fs;
use std::io::Cursor;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::contract::file::write_text;
use crate::error::{CommandError, CommandErrorKind};
use crate::request::file;
use crate::request::model::DataLink;
use crate::tree::undo::Undo;
use crate::tree::{self, DATA_DIR};

#[cfg(test)]
mod tests;

/// Lignes d'un jeu de données au plus.
pub const MAX_CASES: usize = 1_000;

/// Tableau : noms des colonnes (variables), puis une ligne par cas.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DataTable {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

/// Jeu de données d'une requête, pour l'onglet « Données » (4.7-a, 4.7-a bis).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DataSet {
    pub link: DataLink,
    #[serde(flatten)]
    pub table: DataTable,
    /// Fichier illisible : la raison, en français ; le tableau est alors vide.
    pub error: Option<String>,
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

/// Séparateur d'un texte : tabulation (copie d'un tableur), point-virgule ou virgule, d'après la
/// première ligne.
fn separator(text: &str) -> char {
    let first = text.lines().next().unwrap_or_default();
    let count = |c: char| first.matches(c).count();
    if count('\t') > 0 {
        '\t'
    } else if count(';') > count(',') {
        ';'
    } else {
        ','
    }
}

/// Lignes d'un texte CSV (RFC 4180) ; une ligne vide est ignorée.
pub fn parse_rows(text: &str) -> Vec<Vec<String>> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let sep = separator(text);
    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut cell = String::new();
    let mut quoted = false;
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if quoted {
            match c {
                '"' if chars.peek() == Some(&'"') => {
                    cell.push('"');
                    chars.next();
                }
                '"' => quoted = false,
                other => cell.push(other),
            }
            continue;
        }
        match c {
            '"' if cell.is_empty() => quoted = true,
            '\r' => {}
            '\n' => {
                row.push(std::mem::take(&mut cell));
                if row.iter().any(|c| !c.trim().is_empty()) {
                    rows.push(std::mem::take(&mut row));
                } else {
                    row.clear();
                }
            }
            c if c == sep => row.push(std::mem::take(&mut cell)),
            other => cell.push(other),
        }
    }
    if !cell.is_empty() || !row.is_empty() {
        row.push(cell);
        if row.iter().any(|c| !c.trim().is_empty()) {
            rows.push(row);
        }
    }
    rows
}

/// Tableau d'un texte CSV : la première ligne donne les colonnes (R11).
pub fn parse(text: &str) -> DataTable {
    from_rows(parse_rows(text))
}

/// Tableau de lignes lues : la première donne les colonnes.
fn from_rows(mut rows: Vec<Vec<String>>) -> DataTable {
    if rows.is_empty() {
        return DataTable::default();
    }
    let columns: Vec<String> = rows
        .remove(0)
        .into_iter()
        .map(|c| c.trim().to_owned())
        .collect();
    let width = columns.len();
    for row in &mut rows {
        row.resize(width, String::new());
    }
    rows.truncate(MAX_CASES);
    DataTable { columns, rows }
}

fn quote(cell: &str) -> String {
    if cell.contains([',', '"', '\n', '\r', ';']) || cell.starts_with(' ') || cell.ends_with(' ') {
        format!("\"{}\"", cell.replace('"', "\"\""))
    } else {
        cell.to_owned()
    }
}

/// Texte CSV d'un tableau, séparé par des virgules, terminé par une fin de ligne.
pub fn render(table: &DataTable) -> String {
    let mut out = String::new();
    let line = |cells: &[String]| cells.iter().map(|c| quote(c)).collect::<Vec<_>>().join(",");
    out.push_str(&line(&table.columns));
    out.push('\n');
    for row in &table.rows {
        out.push_str(&line(row));
        out.push('\n');
    }
    out
}

/// Valeurs de chaque cas (R12) : une ligne vide n'est pas un cas ; une colonne sans nom est
/// ignorée.
pub fn cases(table: &DataTable) -> Vec<BTreeMap<String, String>> {
    table
        .rows
        .iter()
        .filter(|row| row.iter().any(|c| !c.trim().is_empty()))
        .map(|row| {
            table
                .columns
                .iter()
                .zip(row)
                .filter(|(name, _)| !name.trim().is_empty())
                .map(|(name, value)| (name.trim().to_owned(), value.clone()))
                .collect()
        })
        .collect()
}

/// Extensions d'un classeur lu par `calamine`.
const WORKBOOKS: [&str; 4] = ["xlsx", "xlsm", "xls", "ods"];

/// L'extension de `file`, sans tenir compte de la casse, est-elle dans `known` ?
fn has_extension(file: &Path, known: &[&str]) -> bool {
    file.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| known.contains(&e.to_ascii_lowercase().as_str()))
}

/// Le fichier est-il un classeur (d'après son extension) ?
pub fn is_workbook(file: &Path) -> bool {
    has_extension(file, &WORKBOOKS)
}

/// Le fichier est-il un tableau, CSV ou classeur (d'après son extension) ?
pub fn is_data_file(file: &Path) -> bool {
    is_workbook(file) || has_extension(file, &["csv", "tsv"])
}

/// Texte d'une cellule : un nombre entier s'écrit sans « ,0 », une cellule vide est vide.
fn cell_text(cell: &calamine::Data) -> String {
    match cell {
        calamine::Data::Empty => String::new(),
        calamine::Data::Float(f) if f.fract() == 0.0 && f.abs() < 1e15 => format!("{}", *f as i64),
        other => other.to_string(),
    }
}

/// Lignes de la première feuille du classeur `bytes`, nommé `name` ; une ligne vide est ignorée.
pub fn workbook_rows(name: &str, bytes: &[u8]) -> Result<Vec<Vec<String>>, CommandError> {
    use calamine::Reader;
    let unreadable = || {
        invalid(format!(
            "« {name} » n'est pas un classeur lisible (xlsx, xls ou ods)."
        ))
    };
    let mut book =
        calamine::open_workbook_auto_from_rs(Cursor::new(bytes)).map_err(|_| unreadable())?;
    let range = book
        .worksheet_range_at(0)
        .ok_or_else(|| invalid("Ce classeur n'a aucune feuille."))?
        .map_err(|_| unreadable())?;
    Ok(range
        .rows()
        .map(|row| row.iter().map(cell_text).collect::<Vec<_>>())
        .filter(|row| row.iter().any(|c| !c.trim().is_empty()))
        .collect())
}

/// Tableau du fichier `name` d'après son contenu : un classeur par sa première feuille, sinon un
/// texte CSV.
fn table_of(name: &str, bytes: &[u8]) -> Result<DataTable, CommandError> {
    if is_workbook(Path::new(name)) {
        return workbook_rows(name, bytes).map(from_rows);
    }
    let text = std::str::from_utf8(bytes).map_err(|_| {
        invalid(format!(
            "« {name} » n'est pas un texte UTF-8 : enregistrez-le en « CSV UTF-8 » depuis votre tableur."
        ))
    })?;
    Ok(parse(text))
}

/// Contenu et nom du fichier `path`.
fn read_file(path: &Path) -> Result<(String, Vec<u8>), CommandError> {
    let bytes = fs::read(path)
        .map_err(|error| CommandError::io("Lecture du jeu de données impossible", path, &error))?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    Ok((name, bytes))
}

/// Lit le jeu de données lié : `None` sans lien ; un fichier illisible donne sa raison.
pub fn read(root: &Path, link: &DataLink) -> DataSet {
    let result = tree::resolve(root, &link.file)
        .and_then(|path| read_file(&path))
        .and_then(|(name, bytes)| table_of(&name, &bytes));
    match result {
        Ok(table) => DataSet {
            link: link.clone(),
            table,
            error: None,
        },
        Err(error) => DataSet {
            link: link.clone(),
            table: DataTable::default(),
            error: Some(error.message),
        },
    }
}

/// Jeu de données de la requête `path`, s'il y en a un.
pub fn of_request(root: &Path, path: &str) -> Result<Option<DataSet>, CommandError> {
    let request = file::read(&tree::resolve(root, path)?)?;
    Ok(request.data.as_ref().map(|link| read(root, link)))
}

/// Nom de fichier libre dans `données/` d'après `stem`, d'extension `ext`.
fn free_file(root: &Path, stem: &str, ext: &str) -> Result<String, CommandError> {
    let dir = root.join(DATA_DIR);
    fs::create_dir_all(&dir)
        .map_err(|error| CommandError::io("Création du dossier impossible", &dir, &error))?;
    let base = tree::slug(stem);
    let base = if base.is_empty() {
        "donnees".to_owned()
    } else {
        base
    };
    let mut candidate = format!("{base}.{ext}");
    let mut n = 2;
    while dir.join(&candidate).exists() {
        candidate = format!("{base}-{n}.{ext}");
        n += 1;
    }
    Ok(format!("{DATA_DIR}/{candidate}"))
}

/// Enregistre le tableau de la requête `path` (4.7-a) : dans son fichier lié s'il est modifiable,
/// sinon dans un fichier neuf de `données/`, lié à la requête (R11).
pub fn save(root: &Path, path: &str, table: &DataTable) -> Result<DataSet, CommandError> {
    let request_path = tree::resolve(root, path)?;
    let mut request = file::read(&request_path)?;
    if table.columns.iter().all(|c| c.trim().is_empty()) {
        return Err(invalid(
            "Nommez au moins une colonne : chaque colonne est une variable.",
        ));
    }
    if table.rows.len() > MAX_CASES {
        return Err(invalid(format!("{MAX_CASES} cas au plus.")));
    }
    let link = match &request.data {
        Some(link) if link.editable => link.clone(),
        Some(_) => {
            return Err(invalid(
                "Ce jeu de données vient d'un fichier : modifiez-le dans votre tableur, Arnod le relit à chaque envoi.",
            ));
        }
        None => DataLink {
            file: free_file(root, &request.name, "csv")?,
            editable: true,
        },
    };
    let target = tree::resolve(root, &link.file)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| CommandError::io("Création du dossier impossible", parent, &error))?;
    }
    let text = render(table);
    if fs::read_to_string(&target).ok().as_deref() != Some(text.as_str()) {
        write_text(&target, &text)?;
    }
    if request.data.as_ref() != Some(&link) {
        request.data = Some(link.clone());
        file::write(&request_path, &request)?;
    }
    Ok(read(root, &link))
}

/// Range le fichier CSV ou le classeur `source` du poste dans `données/` ([`receive`]).
pub fn import(root: &Path, path: &str, source: &Path) -> Result<(DataSet, Undo), CommandError> {
    let (name, bytes) = read_file(source)?;
    receive(root, path, &name, &bytes)
}

/// Range un fichier CSV ou un classeur, nommé `name`, choisi ou déposé, dans `données/`, tel quel, et
/// le lie en lecture seule à la requête `path` (4.7-a bis, 4.7-a ter) ; un fichier illisible n'est
/// jamais rangé. « Annuler » remet le jeu de données d'avant.
pub fn receive(
    root: &Path,
    path: &str,
    name: &str,
    bytes: &[u8],
) -> Result<(DataSet, Undo), CommandError> {
    let source = Path::new(name);
    // Un tableau exporté en texte garde parfois l'extension `txt`.
    if !is_data_file(source) && !has_extension(source, &["txt"]) {
        return Err(invalid(format!(
            "« {name} » n'est pas un jeu de données : il faut un fichier CSV ou un classeur."
        )));
    }
    let table = table_of(name, bytes)?;
    if table.columns.is_empty() {
        return Err(invalid(
            "Ce fichier ne contient pas de tableau : sa première ligne donne le nom des variables.",
        ));
    }
    let request_path = tree::resolve(root, path)?;
    let mut request = file::read(&request_path)?;
    let before = fs::read_to_string(&request_path)
        .map_err(|error| CommandError::io("Lecture impossible", &request_path, &error))?;
    let stem = source.file_stem().map_or_else(
        || request.name.clone(),
        |s| s.to_string_lossy().into_owned(),
    );
    let ext = if is_workbook(source) {
        source
            .extension()
            .map(|e| e.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_default()
    } else {
        "csv".to_owned()
    };
    let link = DataLink {
        file: free_file(root, &stem, &ext)?,
        editable: false,
    };
    let target = tree::resolve(root, &link.file)?;
    let mut undo = Undo::default();
    write_bytes(&target, bytes)?;
    undo.created(target);
    undo.restored(request_path.clone(), before);
    request.data = Some(link.clone());
    file::write(&request_path, &request)?;
    undo.seal();
    Ok((read(root, &link), undo))
}

/// Écrit `bytes` tels quels (fichier temporaire puis renommage), comme toute écriture d'Arnod.
pub(crate) fn write_bytes(path: &Path, bytes: &[u8]) -> Result<(), CommandError> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)
        .map_err(|error| CommandError::io("Écriture impossible", &tmp, &error))?;
    fs::rename(&tmp, path).map_err(|error| {
        let _ = fs::remove_file(&tmp);
        CommandError::io("Écriture impossible", path, &error)
    })?;
    // Écriture d'Arnod : son écho n'est pas un changement fait hors d'Arnod (lot I, R2).
    crate::watch::record_write(path, bytes);
    Ok(())
}

/// Délie le jeu de données de la requête `path` ; le tableau d'Arnod va à la corbeille.
pub fn remove(root: &Path, path: &str) -> Result<(), CommandError> {
    let request_path = tree::resolve(root, path)?;
    let mut request = file::read(&request_path)?;
    let Some(link) = request.data.take() else {
        return Ok(());
    };
    file::write(&request_path, &request)?;
    if link.editable
        && let Ok(target) = tree::resolve(root, &link.file)
        && target.is_file()
    {
        let _ = trash::delete(&target);
        crate::watch::settle(&target);
    }
    Ok(())
}
