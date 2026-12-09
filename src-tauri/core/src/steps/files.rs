//! Fichiers du projet lus pour une nature (V6 lot F) : le champ nommé dans `Definition.files`
//! donne un chemin relatif à la racine du projet (au dossier personnel pour un essai) ; le cœur
//! lit ce fichier et ceux qu'il importe (`import "…";` d'un `.proto`), sans sortir de la base.
//! Le module, qui n'a pas de disque, les reçoit par chemin.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use super::definition::Definition;

/// Fichiers lus au plus pour une étape.
pub const MAX_FILES: usize = 32;
/// Taille d'un fichier lu au plus.
pub const MAX_SIZE: u64 = 1_048_576;

/// `import "chemin";` d'un fichier (`import public` et `import weak` compris).
pub fn imports(text: &str) -> Vec<String> {
    text.lines()
        .filter_map(|line| {
            let line = line.trim();
            let rest = line.strip_prefix("import")?;
            if !rest.starts_with([' ', '\t', '"', '\'']) {
                return None;
            }
            let start = rest.find(['"', '\''])?;
            let quote = rest[start..].chars().next()?;
            let end = rest[start + 1..].find(quote)? + start + 1;
            Some(rest[start + 1..end].to_owned())
        })
        .collect()
}

fn inside(base: &Path, candidate: &Path) -> Option<PathBuf> {
    let base = base.canonicalize().ok()?;
    let path = candidate.canonicalize().ok()?;
    path.starts_with(&base).then_some(path)
}

fn read(path: &Path, written: &str) -> Result<String, String> {
    let size = std::fs::metadata(path)
        .map_err(|_| format!("fichier « {written} » introuvable"))?
        .len();
    if size > MAX_SIZE {
        return Err(format!("fichier « {written} » trop gros (1 Mo au plus)"));
    }
    std::fs::read_to_string(path).map_err(|_| format!("fichier « {written} » illisible"))
}

/// Fichiers des champs `files` de la définition, par chemin écrit (les imports par leur nom
/// tel qu'importé). Un import introuvable est laissé au module (types fournis par Arnod).
pub fn collect(
    definition: &Definition,
    values: &BTreeMap<String, String>,
    base: &Path,
) -> Result<BTreeMap<String, String>, String> {
    let mut out = BTreeMap::new();
    for key in &definition.files {
        let written = values.get(key).map_or("", |v| v.trim());
        if written.is_empty() {
            continue;
        }
        let label = definition
            .field(key)
            .map_or(key.as_str(), |f| f.label.as_str());
        let path = inside(base, &base.join(written)).ok_or_else(|| {
            if base.join(written).exists() {
                format!("{label} : « {written} » est hors du projet")
            } else {
                format!("{label} : fichier « {written} » introuvable")
            }
        })?;
        let text = read(&path, written)?;
        let mut queue: Vec<(PathBuf, String)> = vec![(path, text.clone())];
        out.insert(written.to_owned(), text);
        while let Some((file, text)) = queue.pop() {
            for import in imports(&text) {
                if out.contains_key(&import) {
                    continue;
                }
                let dir = file.parent().unwrap_or(base);
                let found = [dir.join(&import), base.join(&import)]
                    .into_iter()
                    .find_map(|c| inside(base, &c));
                let Some(found) = found else { continue };
                if out.len() >= MAX_FILES {
                    return Err(format!("{label} : plus de {MAX_FILES} fichiers importés"));
                }
                let content = read(&found, &import)?;
                out.insert(import.clone(), content.clone());
                queue.push((found, content));
            }
        }
    }
    Ok(out)
}
