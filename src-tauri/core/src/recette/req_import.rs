//! « Importer (CSV) » du référentiel d'exigences (6.2-a, `docs/plan-v7.md` lot B2). La première
//! ligne nomme les colonnes (sans casse ni accents) : identifiant, intitulé, description, type,
//! criticité, critères (un par ligne de la cellule, ou séparés par « | »), dossier (« A / B »),
//! création (numéro de version), source, endpoints. Seul l'intitulé est obligatoire ; une ligne
//! refusée est dite et rien n'est inventé. Rien n'est écrit avant « Importer ».

use std::path::Path;

use serde::Serialize;

use super::products::{Product, Products};
use super::req_files::{self, Entry, Scan};
use super::requirements::{
    CriterionDraft, Criticality, NewRequirement, Requirement, RequirementDraft, RequirementKind,
};
use crate::dataset;
use crate::error::{CommandError, CommandErrorKind};
use crate::tree::{self, undo::Undo};

/// Lignes au plus dans un fichier importé.
pub const MAX_ROWS: usize = 2_000;

/// Une ligne du fichier, telle qu'elle sera importée.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ImportRow {
    /// Numéro de la ligne dans le fichier (l'en-tête est la ligne 1).
    pub line: u32,
    pub id: String,
    pub title: String,
    pub folder: String,
    /// Raison du refus ; `None` : la ligne sera importée.
    pub problem: Option<String>,
}

/// Ce que donnerait l'import (montré avant d'importer).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ImportPreview {
    /// Nom du fichier choisi.
    pub file: String,
    /// Chemin du fichier choisi, repris par « Importer ».
    pub path: String,
    /// Colonnes reconnues, dans l'ordre du fichier.
    pub columns: Vec<String>,
    /// Colonnes ignorées.
    pub ignored: Vec<String>,
    pub rows: Vec<ImportRow>,
    pub ready: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Column {
    Id,
    Title,
    Description,
    Kind,
    Criticality,
    Criteria,
    Folder,
    Since,
    Source,
    Endpoints,
}

impl Column {
    const fn label(self) -> &'static str {
        match self {
            Self::Id => "Identifiant",
            Self::Title => "Intitulé",
            Self::Description => "Description",
            Self::Kind => "Type",
            Self::Criticality => "Criticité",
            Self::Criteria => "Critères",
            Self::Folder => "Dossier",
            Self::Since => "Création",
            Self::Source => "Source",
            Self::Endpoints => "Endpoints",
        }
    }
}

/// Texte sans casse ni accents, espaces réduits.
fn plain(text: &str) -> String {
    crate::search::fold(text.trim())
        .into_iter()
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn column(header: &str) -> Option<Column> {
    Some(match plain(header).as_str() {
        "identifiant" | "id" | "ref" | "reference" => Column::Id,
        "intitule" | "titre" | "exigence" | "libelle" | "title" => Column::Title,
        "description" => Column::Description,
        "type" | "nature" => Column::Kind,
        "criticite" | "priorite" | "criticality" => Column::Criticality,
        "criteres"
        | "criteres d'acceptation"
        | "criteres dacceptation"
        | "critere"
        | "criteria" => Column::Criteria,
        "dossier" | "folder" => Column::Folder,
        "creation" | "creee en" | "depuis" | "version" | "since" => Column::Since,
        "source" => Column::Source,
        "endpoints" | "endpoints concernes" => Column::Endpoints,
        _ => return None,
    })
}

fn kind(text: &str) -> Result<RequirementKind, String> {
    Ok(match plain(text).as_str() {
        "" | "metier" | "fonctionnel" | "fonctionnelle" | "business" => RequirementKind::Business,
        "securite" | "security" => RequirementKind::Security,
        "exploitation" | "operations" => RequirementKind::Operations,
        "reglementaire" | "regulatory" => RequirementKind::Regulatory,
        _ => return Err(format!("type « {} » inconnu", text.trim())),
    })
}

fn criticality(text: &str) -> Result<Criticality, String> {
    Ok(match plain(text).as_str() {
        "critique" | "critical" => Criticality::Critical,
        "haute" | "elevee" | "high" => Criticality::High,
        "" | "moyenne" | "normale" | "medium" => Criticality::Medium,
        "basse" | "faible" | "low" => Criticality::Low,
        _ => return Err(format!("criticité « {} » inconnue", text.trim())),
    })
}

fn split_list(text: &str, separators: &[char]) -> Vec<String> {
    text.split(|c| separators.contains(&c))
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .collect()
}

fn folder_of(text: &str) -> Result<String, String> {
    let mut parts = Vec::new();
    for part in text.split('/').map(str::trim).filter(|p| !p.is_empty()) {
        let name = tree::item_name(part).map_err(|e| e.message)?;
        if name.starts_with('.') {
            return Err(format!("dossier « {name} » caché"));
        }
        parts.push(name);
    }
    Ok(parts.join("/"))
}

fn since_of(product: &Product, text: &str, default: &str) -> Result<String, String> {
    let text = text.trim();
    if text.is_empty() {
        return Ok(default.to_owned());
    }
    product
        .versions
        .iter()
        .find(|v| plain(&v.number) == plain(text) || v.id == text)
        .map(|v| v.id.clone())
        .ok_or_else(|| format!("{} n'a pas de version « {text} »", product.name))
}

/// Une ligne prête : son dossier et l'exigence à écrire.
pub type Planned = Vec<(String, Requirement)>;

/// Lit le fichier et dit ce qui serait importé, sans rien écrire.
#[allow(clippy::too_many_arguments)]
pub fn plan(
    root: &Path,
    products: &Products,
    product: &str,
    since: &str,
    folder: &str,
    file: &str,
    path: &str,
    text: &str,
) -> Result<(ImportPreview, Planned), CommandError> {
    let p = products.product(product)?;
    let mut rows = dataset::parse_rows(text).into_iter();
    let header = rows.next().ok_or_else(|| {
        CommandError::new(CommandErrorKind::InvalidRequest, "Ce fichier est vide.")
    })?;
    let columns: Vec<Option<Column>> = header.iter().map(|h| column(h)).collect();
    if !columns.contains(&Some(Column::Title)) {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Aucune colonne « Intitulé » : la première ligne doit nommer les colonnes.",
        ));
    }
    let mut scan: Scan = req_files::scan(root);
    let mut out = Vec::new();
    let mut planned = Vec::new();
    for (index, cells) in rows.enumerate() {
        if index >= MAX_ROWS {
            return Err(CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!("Plus de {MAX_ROWS} lignes : découpez le fichier."),
            ));
        }
        let line = u32::try_from(index + 2).unwrap_or(u32::MAX);
        let cell = |c: Column| -> &str {
            columns
                .iter()
                .position(|k| *k == Some(c))
                .and_then(|i| cells.get(i))
                .map_or("", String::as_str)
        };
        let title = cell(Column::Title).trim().to_owned();
        let mut row = ImportRow {
            line,
            id: cell(Column::Id).trim().to_owned(),
            title: title.clone(),
            folder: String::new(),
            problem: None,
        };
        let built = (|| -> Result<(String, Requirement), String> {
            let sub = folder_of(cell(Column::Folder))?;
            let target = match (folder.is_empty(), sub.is_empty()) {
                (_, true) => folder.to_owned(),
                (true, false) => sub,
                (false, false) => format!("{folder}/{sub}"),
            };
            let id = if row.id.is_empty() {
                req_files::propose_id(root, &scan, &target)
            } else {
                row.id.clone()
            };
            req_files::check_free(root, &scan, &id).map_err(|e| e.message)?;
            let draft = RequirementDraft {
                title,
                description: cell(Column::Description).trim().to_owned(),
                kind: kind(cell(Column::Kind))?,
                criticality: criticality(cell(Column::Criticality))?,
                criteria: split_list(cell(Column::Criteria), &['\n', '|'])
                    .into_iter()
                    .map(|text| CriterionDraft { id: None, text })
                    .collect(),
                folder: target.clone(),
                source: cell(Column::Source).trim().to_owned(),
                endpoints: split_list(cell(Column::Endpoints), &['\n', ',', '|']),
            };
            let new = NewRequirement {
                id,
                product: p.id.clone(),
                since: since_of(p, cell(Column::Since), since)?,
                draft,
            };
            let requirement = Requirement::create(&new, products).map_err(|e| e.message)?;
            Ok((target, requirement))
        })();
        match built {
            Ok((target, requirement)) => {
                row.id.clone_from(&requirement.id);
                row.folder.clone_from(&target);
                scan.entries.push(Entry {
                    folder: target.clone(),
                    file: req_files::dir(root).join(format!("{}.yml", requirement.id)),
                    requirement: requirement.clone(),
                });
                planned.push((target, requirement));
            }
            Err(problem) => row.problem = Some(problem),
        }
        out.push(row);
    }
    let preview = ImportPreview {
        file: file.to_owned(),
        path: path.to_owned(),
        columns: columns
            .iter()
            .flatten()
            .map(|c| c.label().to_owned())
            .collect(),
        ignored: header
            .iter()
            .zip(&columns)
            .filter(|(h, c)| c.is_none() && !h.trim().is_empty())
            .map(|(h, _)| h.trim().to_owned())
            .collect(),
        ready: u32::try_from(planned.len()).unwrap_or(u32::MAX),
        rows: out,
    };
    Ok((preview, planned))
}

/// Écrit les exigences prêtes, dossiers compris ; `undo` retient tout ce qui est créé.
pub fn apply(root: &Path, planned: &Planned, undo: &mut Undo) -> Result<Vec<String>, CommandError> {
    let mut ids = Vec::new();
    for (folder, requirement) in planned {
        let mut current = String::new();
        for part in folder.split('/').filter(|p| !p.is_empty()) {
            let next = if current.is_empty() {
                part.to_owned()
            } else {
                format!("{current}/{part}")
            };
            let dir = req_files::folder_dir(root, &next)?;
            if !dir.is_dir() {
                req_files::create_folder(root, &current, part)?;
                undo.created_dir(dir);
            }
            current = next;
        }
        let file = req_files::create(root, folder, requirement)?;
        undo.created(file);
        ids.push(requirement.id.clone());
    }
    Ok(ids)
}
