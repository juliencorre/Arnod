//! Fichiers déposés sur la fenêtre (`docs/plan-glisser-partout.md`, GP1, GP2, R5, R6).
//!
//! La fenêtre ne donne pas l'adresse d'un fichier déposé, seulement son nom et son contenu.
//! [`receive`] le reconnaît d'après ce contenu. Un contrat est rendu à l'interface, qui l'ajoute au
//! projet. Une collection (Bruno, Postman, projet SoapUI) est rangée dans une copie de travail du
//! dossier de données, qu'« Importer » lit comme un fichier choisi ; elle est effacée ensuite
//! ([`forget`], [`sweep`]). Un refus nomme ce qui a été déposé et dit quoi en faire.

use std::fs;
use std::path::{Component, MAIN_SEPARATOR, Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use super::{ImportSource, detect};
use crate::bruno::read as bruno;
use crate::error::CommandError;
use crate::opencollection::ROOT_FILE;
use crate::opencollection::migrate::LEGACY_MANIFEST;
use crate::{contract, dataset, postman, soapui, tree};

/// Copies de travail des collections déposées, une par dépôt, dans le dossier de données.
const COPIES_DIR: &str = "depots";

/// Extensions des fichiers qu'Arnod lit : un refus dit alors que l'encodage est en cause.
const TEXT_FORMATS: [&str; 5] = ["json", "yaml", "yml", "xml", "wsdl"];

/// Un fichier déposé.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DroppedFile {
    /// Son nom, précédé de ses dossiers s'il vient d'un dossier déposé : `boutique/orders/get.bru`.
    pub path: String,
    /// Son texte ; `None` : ce n'en est pas un (image, archive, classeur).
    pub text: Option<String>,
}

/// Ce que l'interface fait de ce qui a été déposé.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Dropped {
    /// Contrats à ajouter au projet, par leur chemin déposé.
    pub contracts: Vec<String>,
    /// Ce qu'« Importer » montre, déjà reconnu ; son chemin est celui d'une copie de travail.
    pub source: Option<ImportSource>,
    pub refusals: Vec<DropRefusal>,
}

/// Un fichier ou un dossier déposé qu'Arnod ne prend pas.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DropRefusal {
    pub name: String,
    /// Pourquoi, et quoi en faire.
    pub message: String,
    /// C'est un projet : « Ouvrir un dossier… » le prend, là où il est.
    pub open_folder: bool,
}

impl DropRefusal {
    fn new(name: &str, message: impl Into<String>) -> Self {
        Self {
            name: name.to_owned(),
            message: message.into(),
            open_folder: false,
        }
    }

    fn project(name: &str, what: &str) -> Self {
        Self {
            open_folder: true,
            ..Self::new(
                name,
                format!("« {name} » est {what} : ouvrez son dossier, il reste à sa place."),
            )
        }
    }

    fn unknown(name: &str) -> Self {
        Self::new(
            name,
            format!(
                "Arnod ne reconnaît pas « {name} ». Déposez un contrat OpenAPI, Swagger ou WSDL, une collection Bruno ou Postman, ou un projet SoapUI."
            ),
        )
    }
}

/// Nature d'un fichier déposé seul.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    Contract,
    Postman,
    PostmanEnvironment,
    SoapUi,
}

/// Ce qu'« Importer » lira : les fichiers à recopier, et lequel (ou quel dossier) reconnaître.
struct Candidate<'a> {
    /// Fichier ou dossier déposé, pour un refus.
    name: String,
    postman: bool,
    entry: String,
    files: Vec<(String, &'a str)>,
}

/// Reconnaît ce qui vient d'être déposé : `files`, et le nom des dossiers déposés (`folders`, même
/// vides). `into_project` : un projet reçoit les contrats ; sinon, le premier crée le projet, par
/// « Importer ». Une seule collection à la fois.
pub fn receive(
    data_dir: &Path,
    files: &[DroppedFile],
    folders: &[String],
    into_project: bool,
) -> Dropped {
    let mut out = Dropped::default();
    let mut candidates: Vec<Candidate> = Vec::new();
    let mut environments: Vec<(&str, &str)> = Vec::new();
    let mut contracts: Vec<(&str, &str)> = Vec::new();

    // Le contenu d'une collection Bruno peut être déposé d'un bloc, sans son dossier.
    let whole = files.iter().any(|file| file.path == bruno::MANIFEST);
    let roots: Vec<&str> = if whole {
        vec![""]
    } else {
        folders.iter().map(String::as_str).collect()
    };
    for root in roots {
        match bruno_in(files, root) {
            Ok(candidate) => candidates.push(candidate),
            Err(refusal) => out.refusals.push(refusal),
        }
    }
    for file in files.iter().filter(|file| !file.path.contains('/')) {
        let name = file.path.as_str();
        if whole && (belongs_to_bruno(name) || name == bruno::DOTENV) {
            continue;
        }
        match recognize(name, file.text.as_deref()) {
            Ok((Kind::Contract, text)) => contracts.push((name, text)),
            Ok((Kind::PostmanEnvironment, text)) => environments.push((name, text)),
            Ok((kind, text)) => candidates.push(Candidate {
                postman: kind == Kind::Postman,
                ..single(name, text)
            }),
            Err(refusal) => out.refusals.push(refusal),
        }
    }

    let mut candidates = candidates.into_iter();
    let mut chosen = candidates.next();
    out.refusals.extend(candidates.map(|other| {
        let message = format!(
            "Une collection à la fois : déposez « {} » ensuite.",
            other.name
        );
        DropRefusal::new(&other.name, message)
    }));
    for (name, text) in environments {
        match &mut chosen {
            Some(candidate) if candidate.postman => candidate.files.push((name.to_owned(), text)),
            _ => out.refusals.push(DropRefusal::new(
                name,
                format!("« {name} » est un environnement Postman : déposez-le avec sa collection."),
            )),
        }
    }
    if into_project {
        out.contracts = contracts
            .iter()
            .map(|(name, _)| (*name).to_owned())
            .collect();
    } else {
        let mut contracts = contracts.into_iter();
        if chosen.is_none() {
            chosen = contracts.next().map(|(name, text)| single(name, text));
        }
        out.refusals.extend(contracts.map(|(name, _)| {
            DropRefusal::new(
                name,
                format!("Créez d'abord le projet, puis déposez « {name} » dessus."),
            )
        }));
    }
    if let Some(candidate) = chosen {
        match copy_of(data_dir, &candidate) {
            Ok(source) => out.source = Some(source),
            Err(message) => out
                .refusals
                .push(DropRefusal::new(&candidate.name, message)),
        }
    }
    out
}

/// Un seul fichier à importer.
fn single<'a>(name: &str, text: &'a str) -> Candidate<'a> {
    Candidate {
        name: name.to_owned(),
        postman: false,
        entry: name.to_owned(),
        files: vec![(name.to_owned(), text)],
    }
}

/// Nature du fichier `name`, d'après son contenu, et son texte.
fn recognize<'a>(name: &str, text: Option<&'a str>) -> Result<(Kind, &'a str), DropRefusal> {
    let lower = name.to_lowercase();
    if belongs_to_bruno(name) {
        return Err(DropRefusal::new(
            name,
            format!(
                "« {name} » fait partie d'une collection Bruno : déposez le dossier entier de la collection."
            ),
        ));
    }
    if name == ROOT_FILE || name == LEGACY_MANIFEST {
        return Err(DropRefusal::project(name, "la racine d'un projet"));
    }
    if dataset::is_data_file(Path::new(name)) {
        return Err(DropRefusal::new(
            name,
            format!(
                "« {name} » est un jeu de données : déposez-le dans « Données », sous le « ⋯ » d'une requête."
            ),
        ));
    }
    let Some(text) = text else {
        let format = lower.rsplit('.').next().unwrap_or_default();
        return Err(if TEXT_FORMATS.contains(&format) {
            DropRefusal::new(
                name,
                format!(
                    "« {name} » n'est pas un texte UTF-8 : enregistrez-le dans cet encodage, puis déposez-le."
                ),
            )
        } else {
            DropRefusal::unknown(name)
        });
    };
    if lower.ends_with(postman::ENVIRONMENT_SUFFIX) {
        return Ok((Kind::PostmanEnvironment, text));
    }
    let json = |text| serde_json::from_str::<Value>(text).ok();
    if lower.ends_with(".json") && json(text).is_some_and(|value| postman::is_collection(&value)) {
        return Ok((Kind::Postman, text));
    }
    if lower.ends_with(".xml") && soapui::is_project(text) {
        return Ok((Kind::SoapUi, text));
    }
    match contract::parse::load(text) {
        Ok(_) => Ok((Kind::Contract, text)),
        // Un contrat mal écrit dit ce qui ne va pas ; tout autre texte, ce qu'Arnod attend.
        Err(reason)
            if ["openapi", "swagger", "wsdl"]
                .iter()
                .any(|word| text.contains(word)) =>
        {
            Err(DropRefusal::new(
                name,
                format!("« {name} » n'est pas un contrat lisible : {reason}"),
            ))
        }
        Err(_) => Err(DropRefusal::unknown(name)),
    }
}

/// Fichier d'une collection Bruno, qui ne se lit pas sans les autres.
fn belongs_to_bruno(name: &str) -> bool {
    name == bruno::MANIFEST || name.ends_with(".bru")
}

/// Collection Bruno du dossier déposé `folder` (vide : tout ce qui a été déposé) : elle commence au
/// `bruno.json` le moins profond. Seuls ses fichiers sont recopiés.
fn bruno_in<'a>(files: &'a [DroppedFile], folder: &str) -> Result<Candidate<'a>, DropRefusal> {
    let under = |file: &'a DroppedFile| {
        if folder.is_empty() {
            Some(file.path.as_str())
        } else {
            file.path.strip_prefix(folder)?.strip_prefix('/')
        }
    };
    let inside: Vec<(&str, Option<&str>)> = files
        .iter()
        .filter_map(|file| Some((under(file)?, file.text.as_deref())))
        .collect();
    let at = |dir: &str, name: &str| {
        inside
            .iter()
            .find(|(path, _)| path.strip_prefix(dir) == Some(name))
    };
    let is_project = |dir: &str| at(dir, ROOT_FILE).or(at(dir, LEGACY_MANIFEST)).is_some();
    if !folder.is_empty() && is_project("") {
        return Err(DropRefusal::project(folder, "un projet"));
    }

    // Dossier de chaque `bruno.json`, avec son « / » final ; vide à la racine.
    let manifests: Vec<&str> = inside
        .iter()
        .filter_map(|(path, _)| path.strip_suffix(bruno::MANIFEST))
        .filter(|dir| dir.is_empty() || dir.ends_with('/'))
        .collect();
    let depth = |dir: &str| dir.matches('/').count();
    let top = manifests.iter().map(|dir| depth(dir)).min();
    let mut roots = manifests.iter().filter(|dir| Some(depth(dir)) == top);
    let Some(root) = roots.next() else {
        return Err(DropRefusal::new(
            folder,
            format!(
                "« {folder} » n'est ni une collection Bruno ni un projet : déposez ses fichiers plutôt que le dossier."
            ),
        ));
    };
    if roots.next().is_some() {
        return Err(DropRefusal::new(
            folder,
            format!("« {folder} » contient plusieurs collections Bruno : déposez-en une seule."),
        ));
    }
    let manifest = at(root, bruno::MANIFEST).and_then(|(_, text)| *text);
    let place = format!("{folder}/{root}");
    let name = match place.trim_matches('/').rsplit('/').next() {
        Some(name) if !name.is_empty() => name.to_owned(),
        _ => manifest
            .and_then(bruno::manifest_name)
            .and_then(|name| tree::item_name(&name).ok())
            .unwrap_or_else(|| "Collection Bruno".to_owned()),
    };
    if is_project(root) {
        return Err(DropRefusal::project(&name, "un projet"));
    }
    let files = inside
        .iter()
        .filter_map(|(path, text)| Some((path.strip_prefix(root)?, (*text)?)))
        .filter(|(path, _)| belongs_to_bruno(path) || *path == bruno::DOTENV)
        .map(|(path, text)| (format!("{name}/{path}"), text))
        .collect();
    Ok(Candidate {
        postman: false,
        entry: name.clone(),
        name,
        files,
    })
}

/// Range `candidate` dans une copie de travail neuve et la fait reconnaître ; l'erreur ne cite
/// jamais l'adresse de la copie.
fn copy_of(data_dir: &Path, candidate: &Candidate) -> Result<ImportSource, String> {
    let dir = data_dir.join(COPIES_DIR).join(Uuid::new_v4().to_string());
    write_copy(&dir, &candidate.files)
        .and_then(|()| detect(&dir.join(&candidate.entry)))
        .map_err(|error| {
            let _ = fs::remove_dir_all(&dir);
            error
                .message
                .replace(&format!("{}{MAIN_SEPARATOR}", dir.display()), "")
        })
}

fn write_copy(dir: &Path, files: &[(String, &str)]) -> Result<(), CommandError> {
    for (path, text) in files {
        let target = tree::resolve(dir, path)?;
        let parent = target.parent().unwrap_or(dir);
        fs::create_dir_all(parent)
            .map_err(|error| CommandError::io("Création du dossier impossible", parent, &error))?;
        fs::write(&target, text)
            .map_err(|error| CommandError::io("Écriture impossible", &target, &error))?;
    }
    Ok(())
}

/// Copie de travail à laquelle appartient `path`, et le reste du chemin ; `None` : c'est un fichier
/// de l'utilisateur.
fn copy_holding(data_dir: &Path, path: &Path) -> Option<(PathBuf, PathBuf)> {
    let copies = data_dir.join(COPIES_DIR);
    let mut inside = path.strip_prefix(&copies).ok()?.components();
    let Component::Normal(id) = inside.next()? else {
        return None;
    };
    Uuid::parse_str(id.to_str()?).ok()?;
    Some((copies.join(id), inside.as_path().to_path_buf()))
}

/// Nom de ce qui a été déposé, quand `path` est dans une copie de travail : le rapport d'import le
/// garde, plutôt qu'une adresse qui n'existera plus.
pub fn origin(data_dir: &Path, path: &Path) -> Option<String> {
    let (_, inside) = copy_holding(data_dir, path)?;
    Some(inside.display().to_string())
}

/// Efface la copie de travail qui contient `path` ; tout autre fichier reste.
pub fn forget(data_dir: &Path, path: &Path) -> Result<(), CommandError> {
    match copy_holding(data_dir, path) {
        Some((dir, _)) if dir.exists() => fs::remove_dir_all(&dir)
            .map_err(|error| CommandError::io("Effacement impossible", &dir, &error)),
        _ => Ok(()),
    }
}

/// Efface les copies de travail d'une session passée (au démarrage, seul sur le poste).
pub fn sweep(data_dir: &Path) {
    let _ = fs::remove_dir_all(data_dir.join(COPIES_DIR));
}

#[cfg(test)]
#[path = "dropped_tests.rs"]
mod tests;
