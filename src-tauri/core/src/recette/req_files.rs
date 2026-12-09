//! Fichiers des exigences (`docs/plan-v7.md`, lot B, R1, R5) : `recette/exigences/<dossiers…>/
//! <ID>.yml`. Les dossiers sont des répertoires : les renommer ou les déplacer ne change pas les
//! identifiants. Un fichier illisible est signalé et jamais réécrit. Les identifiants retirés
//! sont gardés dans `recette/identifiants.yml`, pour n'être jamais réutilisés (R5).

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::RECETTE_DIR;
use super::requirements::{self, FORMAT, Requirement};
use crate::error::{CommandError, CommandErrorKind};
use crate::opencollection::yaml;
use crate::tree::{self, undo::Undo};

/// Dossier des exigences, dans `recette/`.
pub const REQUIREMENTS_DIR: &str = "exigences";
/// Identifiants retirés, dans `recette/`.
pub const IDS_FILE: &str = "identifiants.yml";

/// Un fichier de la recette illisible (R1) : chemin relatif au projet et raison.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct FileProblem {
    pub path: String,
    pub message: String,
}

/// Une exigence lue et sa place.
#[derive(Debug, Clone)]
pub struct Entry {
    /// Dossier relatif à `recette/exigences/` (`""` : la racine), séparé par `/`.
    pub folder: String,
    pub file: PathBuf,
    pub requirement: Requirement,
}

/// Tout le référentiel d'un projet.
#[derive(Debug, Clone, Default)]
pub struct Scan {
    /// Chemins de tous les dossiers, triés.
    pub folders: Vec<String>,
    /// Exigences, triées par dossier puis identifiant.
    pub entries: Vec<Entry>,
    pub problems: Vec<FileProblem>,
}

impl Scan {
    pub fn find(&self, id: &str) -> Option<&Entry> {
        self.entries.iter().find(|e| e.requirement.id == id)
    }
}

/// Identifiants retirés (`recette/identifiants.yml`).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
struct Retired {
    #[serde(default = "format")]
    format: u32,
    #[serde(default)]
    requirements: Vec<String>,
}

const fn format() -> u32 {
    FORMAT
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

fn not_found(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::NotFound, message)
}

/// `recette/exigences/` du projet.
pub fn dir(root: &Path) -> PathBuf {
    root.join(RECETTE_DIR).join(REQUIREMENTS_DIR)
}

fn relative(root: &Path, path: &Path) -> String {
    tree::relative_path(root, path)
}

/// Dossier `folder` (relatif à `recette/exigences/`), jamais hors de lui.
pub fn folder_dir(root: &Path, folder: &str) -> Result<PathBuf, CommandError> {
    let base = dir(root);
    let mut path = base.clone();
    for part in folder.split('/').filter(|p| !p.is_empty()) {
        if part == "." || part == ".." || part.contains('\\') {
            return Err(invalid("Dossier hors des exigences."));
        }
        path.push(part);
    }
    Ok(path)
}

/// Exigence écrite dans `path` ; une erreur si le fichier est illisible ou plus récent.
pub fn read_file(path: &Path) -> Result<Requirement, CommandError> {
    let value = yaml::read(path)?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let requirement: Requirement = serde_json::from_value(value).map_err(|error| {
        CommandError::new(
            CommandErrorKind::CorruptState,
            format!("L'exigence {name} est illisible : {error}."),
        )
    })?;
    if requirement.format > FORMAT {
        return Err(CommandError::new(
            CommandErrorKind::NewerVersion,
            format!(
                "L'exigence {name} a été écrite par une version plus récente d'Arnod (format {}).",
                requirement.format
            ),
        ));
    }
    if path.file_stem().is_some_and(|s| *s != *requirement.id) {
        return Err(CommandError::new(
            CommandErrorKind::CorruptState,
            format!(
                "Le fichier {name} porte l'identifiant {} : renommez l'un ou l'autre.",
                requirement.id
            ),
        ));
    }
    Ok(requirement)
}

/// Écrit une exigence (écriture atomique, notée pour le surveillant).
pub fn write_file(path: &Path, requirement: &Requirement) -> Result<(), CommandError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| CommandError::io("Écriture impossible", parent, &e))?;
    }
    let mut requirement = requirement.clone();
    requirement.format = FORMAT;
    let value = serde_json::to_value(&requirement).map_err(|error| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Exigence illisible : {error}."),
        )
    })?;
    yaml::write(path, &value)
}

/// Lit tout le référentiel ; les fichiers illisibles sont signalés à part.
pub fn scan(root: &Path) -> Scan {
    fn visit(root: &Path, base: &Path, path: &Path, out: &mut Scan) {
        let Ok(entries) = fs::read_dir(path) else {
            return;
        };
        let mut items: Vec<_> = entries.flatten().map(|e| e.path()).collect();
        items.sort();
        for item in items {
            let name = item
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            if name.starts_with('.') {
                continue;
            }
            if item.is_dir() {
                out.folders.push(folder_of(base, &item));
                visit(root, base, &item, out);
            } else if item
                .extension()
                .is_some_and(|e| e.eq_ignore_ascii_case("yml") || e.eq_ignore_ascii_case("yaml"))
            {
                match read_file(&item) {
                    Ok(requirement) => out.entries.push(Entry {
                        folder: folder_of(base, path),
                        file: item,
                        requirement,
                    }),
                    Err(error) => out.problems.push(FileProblem {
                        path: relative(root, &item),
                        message: error.message,
                    }),
                }
            }
        }
    }
    let base = dir(root);
    let mut out = Scan::default();
    visit(root, &base, &base, &mut out);
    out.folders.sort();
    out.entries
        .sort_by(|a, b| (&a.folder, &a.requirement.id).cmp(&(&b.folder, &b.requirement.id)));
    out
}

fn folder_of(base: &Path, path: &Path) -> String {
    path.strip_prefix(base)
        .map(|p| {
            p.components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/")
        })
        .unwrap_or_default()
}

/// L'exigence `id` ; introuvable ou illisible : une erreur claire.
pub fn find(root: &Path, id: &str) -> Result<Entry, CommandError> {
    let scan = scan(root);
    if let Some(entry) = scan.find(id) {
        return Ok(entry.clone());
    }
    let file = format!("{id}.yml");
    if let Some(problem) = scan.problems.iter().find(|p| p.path.ends_with(&file)) {
        return Err(CommandError::new(
            CommandErrorKind::CorruptState,
            problem.message.clone(),
        ));
    }
    Err(not_found(format!(
        "L'exigence {id} n'existe plus dans ce projet."
    )))
}

fn retired_path(root: &Path) -> PathBuf {
    root.join(RECETTE_DIR).join(IDS_FILE)
}

/// Identifiants retirés du projet (R5).
pub fn retired(root: &Path) -> Vec<String> {
    yaml::read(&retired_path(root))
        .ok()
        .and_then(|v| serde_json::from_value::<Retired>(v).ok())
        .map(|r| r.requirements)
        .unwrap_or_default()
}

/// Retient un identifiant retiré, pour qu'il ne soit jamais repris (R5).
pub fn retire(root: &Path, id: &str) -> Result<(), CommandError> {
    let path = retired_path(root);
    let mut retired = match yaml::read(&path) {
        Ok(value) => serde_json::from_value::<Retired>(value).map_err(|error| {
            CommandError::new(
                CommandErrorKind::CorruptState,
                format!("recette/{IDS_FILE} est illisible : {error}."),
            )
        })?,
        Err(_) if !path.exists() => Retired::default(),
        Err(error) => return Err(error),
    };
    if !retired.requirements.iter().any(|r| r == id) {
        retired.requirements.push(id.to_owned());
        retired.requirements.sort();
    }
    retired.format = FORMAT;
    let value = serde_json::to_value(&retired)
        .map_err(|e| CommandError::new(CommandErrorKind::Io, e.to_string()))?;
    yaml::write(&path, &value)
}

/// Identifiant proposé pour une nouvelle exigence du dossier `folder` (6.2-a ter) : préfixe des
/// voisins (le dossier, puis ses parents, puis tout le référentiel), numéro suivant.
pub fn propose_id(root: &Path, scan: &Scan, folder: &str) -> String {
    let mut nearby: Vec<&str> = Vec::new();
    let mut current = folder;
    loop {
        nearby.extend(
            scan.entries
                .iter()
                .filter(|e| e.folder == current)
                .map(|e| e.requirement.id.as_str()),
        );
        if current.is_empty() {
            break;
        }
        current = current.rsplit_once('/').map_or("", |(p, _)| p);
    }
    let prefix = if nearby.is_empty() && !folder.is_empty() {
        requirements::prefix_for(&[], folder)
    } else if nearby.is_empty() {
        let all: Vec<&str> = scan
            .entries
            .iter()
            .map(|e| e.requirement.id.as_str())
            .collect();
        requirements::prefix_for(&all, folder)
    } else {
        requirements::prefix_for(&nearby, folder)
    };
    let retired = retired(root);
    requirements::next_id(
        &prefix,
        scan.entries
            .iter()
            .map(|e| e.requirement.id.as_str())
            .chain(retired.iter().map(String::as_str)),
    )
}

/// Refuse un identifiant déjà pris ou retiré (R5).
pub fn check_free(root: &Path, scan: &Scan, id: &str) -> Result<(), CommandError> {
    let taken = scan
        .entries
        .iter()
        .any(|e| e.requirement.id.eq_ignore_ascii_case(id))
        || scan.problems.iter().any(|p| {
            p.path
                .to_lowercase()
                .ends_with(&format!("/{}.yml", id.to_lowercase()))
        });
    if taken {
        return Err(CommandError::new(
            CommandErrorKind::NameTaken,
            format!("{id} existe déjà dans ce projet."),
        ));
    }
    if retired(root).iter().any(|r| r.eq_ignore_ascii_case(id)) {
        return Err(CommandError::new(
            CommandErrorKind::NameTaken,
            format!("{id} a déjà servi : un identifiant n'est jamais réutilisé."),
        ));
    }
    Ok(())
}

/// Dossier existant (la racine existe toujours).
fn existing_folder(root: &Path, folder: &str) -> Result<PathBuf, CommandError> {
    let path = folder_dir(root, folder)?;
    if !folder.is_empty() && !path.is_dir() {
        return Err(not_found(format!("Le dossier « {folder} » n'existe plus.")));
    }
    Ok(path)
}

/// Écrit une nouvelle exigence dans `folder` ; rend son fichier.
pub fn create(
    root: &Path,
    folder: &str,
    requirement: &Requirement,
) -> Result<PathBuf, CommandError> {
    let path = existing_folder(root, folder)?.join(format!("{}.yml", requirement.id));
    write_file(&path, requirement)?;
    Ok(path)
}

fn join(parent: &str, name: &str) -> String {
    if parent.is_empty() {
        name.to_owned()
    } else {
        format!("{parent}/{name}")
    }
}

fn check_folder_name(
    parent_dir: &Path,
    name: &str,
    except: Option<&Path>,
) -> Result<String, CommandError> {
    let name = tree::item_name(name)?;
    if name.starts_with('.') {
        return Err(CommandError::new(
            CommandErrorKind::InvalidName,
            format!("« {name} » serait caché : choisissez un autre nom."),
        ));
    }
    let taken = fs::read_dir(parent_dir).is_ok_and(|entries| {
        entries.flatten().any(|entry| {
            Some(entry.path().as_path()) != except
                && entry.file_name().to_string_lossy().to_lowercase() == name.to_lowercase()
        })
    });
    if taken {
        return Err(CommandError::new(
            CommandErrorKind::NameTaken,
            format!("« {name} » existe déjà dans ce dossier."),
        ));
    }
    Ok(name)
}

/// « + Dossier », « + Sous-dossier » ; rend le chemin du dossier créé.
pub fn create_folder(root: &Path, parent: &str, name: &str) -> Result<String, CommandError> {
    let parent_dir = existing_folder(root, parent)?;
    let name = check_folder_name(&parent_dir, name, None)?;
    let path = parent_dir.join(&name);
    fs::create_dir_all(&path).map_err(|e| CommandError::io("Création impossible", &path, &e))?;
    Ok(join(parent, &name))
}

fn rename_dir(from: &Path, to: &Path) -> Result<(), CommandError> {
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| CommandError::io("Déplacement impossible", parent, &e))?;
    }
    fs::rename(from, to).map_err(|e| CommandError::io("Déplacement impossible", from, &e))?;
    crate::watch::settle(from);
    crate::watch::settle(to);
    Ok(())
}

/// « Renommer » un dossier ; rend son nouveau chemin. Les identifiants ne changent pas.
pub fn rename_folder(root: &Path, folder: &str, name: &str) -> Result<String, CommandError> {
    if folder.is_empty() {
        return Err(invalid("La racine des exigences ne se renomme pas."));
    }
    let from = existing_folder(root, folder)?;
    let parent = folder.rsplit_once('/').map_or("", |(p, _)| p);
    let parent_dir = folder_dir(root, parent)?;
    let name = check_folder_name(&parent_dir, name, Some(&from))?;
    let to = parent_dir.join(&name);
    if to != from {
        rename_dir(&from, &to)?;
    }
    Ok(join(parent, &name))
}

/// « Déplacer vers… » un dossier sous `parent` ; jamais en lui-même.
pub fn move_folder(root: &Path, folder: &str, parent: &str) -> Result<String, CommandError> {
    if folder.is_empty() {
        return Err(invalid("La racine des exigences ne se déplace pas."));
    }
    if parent == folder || parent.starts_with(&format!("{folder}/")) {
        return Err(invalid("Un dossier ne se range pas dans lui-même."));
    }
    let from = existing_folder(root, folder)?;
    let parent_dir = existing_folder(root, parent)?;
    let name = folder.rsplit('/').next().unwrap_or(folder);
    let name = check_folder_name(&parent_dir, name, Some(&from))?;
    let to = parent_dir.join(&name);
    if to != from {
        rename_dir(&from, &to)?;
    }
    Ok(join(parent, &name))
}

/// Range une exigence dans `folder` (« Déplacer vers… », glisser).
pub fn move_requirement(root: &Path, id: &str, folder: &str) -> Result<(), CommandError> {
    let entry = find(root, id)?;
    let to = existing_folder(root, folder)?.join(format!("{id}.yml"));
    if to != entry.file {
        rename_dir(&entry.file, &to)?;
    }
    Ok(())
}

/// « Supprimer le dossier… » : ses exigences (sous-dossiers compris) sont rangées dans `target`
/// (le parent par défaut) ; supprimer un dossier ne supprime jamais d'exigence.
pub fn delete_folder(
    root: &Path,
    folder: &str,
    target: Option<&str>,
    undo: &mut Undo,
) -> Result<usize, CommandError> {
    if folder.is_empty() {
        return Err(invalid("La racine des exigences ne se supprime pas."));
    }
    let dir = existing_folder(root, folder)?;
    let parent = folder.rsplit_once('/').map_or("", |(p, _)| p);
    let target = target.unwrap_or(parent);
    if target == folder || target.starts_with(&format!("{folder}/")) {
        return Err(invalid(
            "Rangez ses exigences hors du dossier que vous supprimez.",
        ));
    }
    let target_dir = existing_folder(root, target)?;
    let mut files = Vec::new();
    collect_files(&dir, &mut files);
    for file in &files {
        let name = file.file_name().unwrap_or_default();
        if target_dir.join(name).exists() {
            return Err(CommandError::new(
                CommandErrorKind::NameTaken,
                format!(
                    "{} existe déjà dans le dossier choisi.",
                    name.to_string_lossy()
                ),
            ));
        }
    }
    for file in &files {
        let to = target_dir.join(file.file_name().unwrap_or_default());
        rename_dir(file, &to)?;
        undo.moved(file.clone(), to);
    }
    let mut dirs = Vec::new();
    collect_dirs(&dir, &mut dirs);
    fs::remove_dir_all(&dir).map_err(|e| CommandError::io("Suppression impossible", &dir, &e))?;
    crate::watch::settle(&dir);
    for d in dirs {
        undo.removed_dir(d);
    }
    Ok(files.len())
}

fn collect_files(dir: &Path, out: &mut Vec<PathBuf>) {
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                collect_files(&path, out);
            } else {
                out.push(path);
            }
        }
    }
}

fn collect_dirs(dir: &Path, out: &mut Vec<PathBuf>) {
    out.push(dir.to_path_buf());
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            if entry.path().is_dir() {
                collect_dirs(&entry.path(), out);
            }
        }
    }
}

/// Supprime une exigence (son identifiant est retiré, R5) ; `undo` garde son texte.
pub fn delete(root: &Path, id: &str, undo: &mut Undo) -> Result<(), CommandError> {
    let entry = find(root, id)?;
    let text = fs::read_to_string(&entry.file)
        .map_err(|e| CommandError::io("Lecture impossible", &entry.file, &e))?;
    retire(root, id)?;
    fs::remove_file(&entry.file)
        .map_err(|e| CommandError::io("Suppression impossible", &entry.file, &e))?;
    crate::watch::settle(&entry.file);
    undo.restored(entry.file, text);
    Ok(())
}
