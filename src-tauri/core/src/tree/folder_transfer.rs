//! Copier ou déplacer un dossier ou un test du référentiel vers un autre projet ouvert (glisser-
//! déposer entre projets de la barre latérale ; glisser déplace, Ctrl+glisser copie).
//!
//! Tout le dossier suit, fichier par fichier : étapes, `folder.yml` (étiquettes, propriétés,
//! réglages), schéma du test et Avant / Après (`extensions.arnod`, R4 du plan V4). Ce qui vit
//! ailleurs dans le projet d'origine ne suit pas : le cœur le dit avant tout (« À vérifier ») :
//! variables inconnues de la destination, test appelé ou template joué absents, lien au contrat
//! retiré. Un jeu de données lié (`données/…`) est copié s'il manque. Chaque fichier touché est
//! gardé pour « Annuler ».

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

use super::batch::{copy_dir, keep_for_undo, walk};
use super::transfer::{Change, Mode, auth_label, list};
use super::undo::Undo;
use super::{
    RESERVED_DIRS, TEMPLATES_DIR, check_folder_name, exists_ignoring_case, folder_tags_raw,
    folder_template, folder_variables_raw, free_folder_name, is_request_file, relative_path,
    rename_folder_settings, resolve, set_folder_tags_raw,
};
use crate::contract::file as contract_file;
use crate::environment;
use crate::error::{CommandError, CommandErrorKind};
use crate::flow::store as flows;
use crate::input;
use crate::opencollection::FOLDER_FILE;
use crate::request::file;
use crate::request::inherit;
use crate::request::model::AuthKind;
use crate::template::{self, TEMPLATE_MARK, TemplateParam};

/// Dossier copié ou déplacé : son chemin dans le projet de destination, et ce qu'il faut
/// vérifier là-bas (`warning`) ou ce qui a été fait pour lui (jeu de données copié…).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "TransferredFolder"))]
#[serde(rename_all = "camelCase")]
pub struct Transferred {
    pub path: String,
    pub name: String,
    pub notes: Vec<Change>,
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

fn not_found(message: &str) -> CommandError {
    CommandError::new(CommandErrorKind::NotFound, message)
}

fn read_text(path: &Path) -> Result<String, CommandError> {
    fs::read_to_string(path).map_err(|e| CommandError::io("Lecture impossible", path, &e))
}

fn same_place(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => a == b,
    }
}

/// Fichiers de requête sous `dir` (sous-dossiers compris, `folder.yml` exclus, liens en boucle
/// ignorés).
fn request_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let _ = walk(dir, &mut |path, is_dir| {
        let hidden = path
            .file_name()
            .is_some_and(|n| n.to_string_lossy().starts_with('.'));
        if !is_dir
            && !hidden
            && path.file_name().is_some_and(|n| n != FOLDER_FILE)
            && is_request_file(path)
        {
            out.push(path.to_path_buf());
        }
        Ok(!hidden)
    });
}

/// `dir` et ses sous-dossiers (liens en boucle ignorés).
fn folders(dir: &Path, out: &mut Vec<PathBuf>) {
    out.push(dir.to_path_buf());
    let _ = walk(dir, &mut |path, is_dir| {
        let hidden = path
            .file_name()
            .is_some_and(|n| n.to_string_lossy().starts_with('.'));
        if is_dir && !hidden {
            out.push(path.to_path_buf());
        }
        Ok(!hidden)
    });
}

/// Chemin `relative` d'un fichier de `root`, seulement s'il y reste, liens résolus compris (un
/// jeu de données ou un contrat nommé par une étiquette importée peut viser `../…`).
fn inside(root: &Path, relative: &str) -> Option<PathBuf> {
    let path = resolve(root, relative).ok()?;
    let real_root = root.canonicalize().ok()?;
    // Le fichier peut ne pas exister encore : son premier ancêtre existant doit rester dedans.
    let mut probe = path.clone();
    loop {
        if let Ok(real) = probe.canonicalize() {
            return real.starts_with(&real_root).then_some(path);
        }
        if !probe.pop() {
            return None;
        }
    }
}

fn push_unique(list: &mut Vec<String>, item: impl Into<String>) {
    let item = item.into();
    if !list.contains(&item) {
        list.push(item);
    }
}

/// Dernier segment d'un chemin relatif, pour le nommer.
fn last_segment(path: &str) -> &str {
    path.rsplit_once('/').map_or(path, |(_, name)| name)
}

/// Ce qui dépend du projet d'origine, calculé avant d'écrire.
#[derive(Debug, Default)]
struct Plan {
    notes: Vec<Change>,
    /// Jeux de données à copier (origine, destination).
    datasets: Vec<(PathBuf, PathBuf)>,
    /// Liens au contrat à retirer : le contrat manque dans la destination.
    unlink: bool,
}

/// Dépendances du dossier `path` (`source`) envoyé dans `folder` du projet `target_root`
/// (nommé `project`).
fn plan(
    source_root: &Path,
    path: &str,
    source: &Path,
    target_root: &Path,
    folder: &str,
    project: &str,
) -> Plan {
    let mut out = Plan::default();
    let mut files = Vec::new();
    request_files(source, &mut files);

    // Ce que le dossier emporte : variables extraites, propriétés de ses dossiers, variables
    // posées par ses schémas.
    let refs = flows::references(source_root, path);
    let mut known: Vec<String> = refs.variables.clone();
    let mut dirs = Vec::new();
    folders(source, &mut dirs);
    for dir in &dirs {
        for (name, _, _) in folder_variables_raw(dir) {
            push_unique(&mut known, name);
        }
    }
    // Ce que la destination fournit : environnements, propriétés des dossiers parents, collection.
    for env in environment::list(target_root) {
        for var in env.variables {
            push_unique(&mut known, var.name);
        }
        for local in env.locals {
            push_unique(&mut known, local);
        }
    }
    let at = format!(
        "{}{}x.yml",
        folder,
        if folder.is_empty() { "" } else { "/" }
    );
    for name in inherit::variable_names(target_root, &at) {
        push_unique(&mut known, name);
    }

    let mut used: Vec<String> = Vec::new();
    let mut unlinked: Vec<String> = Vec::new();
    let mut inherits = false;
    for path in &files {
        let Ok(request) = file::read(path) else {
            continue;
        };
        // Une extraction désactivée ne pose rien (comme à l'envoi).
        for extraction in request
            .extractions
            .iter()
            .filter(|e| e.enabled && !e.name.trim().is_empty())
        {
            push_unique(&mut known, extraction.name.trim().to_owned());
        }
        for name in input::used_names(&request) {
            push_unique(&mut used, name);
        }
        inherits |= request.auth.kind == AuthKind::Inherit;
        if let Some(link) = &request.contract
            && !inside(target_root, &link.file).is_some_and(|f| f.is_file())
        {
            push_unique(&mut unlinked, link.operation.clone());
        }
        if let Some(data) = &request.data {
            // Hors de l'un des deux projets, le jeu de données n'est ni lu ni écrit.
            let (Some(from), Some(to)) = (
                inside(source_root, &data.file),
                inside(target_root, &data.file),
            ) else {
                out.notes.push(Change {
                    title: "Jeu de données".to_owned(),
                    detail: format!(
                        "« {} » n'est pas dans le projet : il n'est pas copié.",
                        data.file
                    ),
                    warning: true,
                });
                continue;
            };
            if !from.is_file() || out.datasets.iter().any(|(_, t)| *t == to) {
                continue;
            }
            if !to.exists() {
                out.notes.push(Change {
                    title: "Jeu de données".to_owned(),
                    detail: format!("« {} » est copié dans « {project} ».", data.file),
                    warning: false,
                });
                out.datasets.push((from, to));
            } else if fs::read(&from).ok() != fs::read(&to).ok() {
                out.notes.push(Change {
                    title: "Jeu de données".to_owned(),
                    detail: format!(
                        "« {} » existe déjà dans « {project} » avec d'autres cas : c'est lui qui sera lu.",
                        data.file
                    ),
                    warning: true,
                });
            }
        }
    }

    let unknown: Vec<String> = used
        .iter()
        .filter(|name| !known.contains(name))
        .map(|name| format!("{{{{{name}}}}}"))
        .collect();
    if !unknown.is_empty() {
        out.notes.push(Change {
            title: "Variables".to_owned(),
            detail: format!(
                "{} inconnue{} dans « {project} ».",
                list(&unknown),
                if unknown.len() > 1 { "s" } else { "" }
            ),
            warning: true,
        });
    }

    for test in &refs.tests {
        if !target_root.join(test).is_dir() {
            out.notes.push(Change {
                title: "Test appelé".to_owned(),
                detail: format!(
                    "« {} » n'existe pas dans « {project} » : son étape échouera.",
                    last_segment(test)
                ),
                warning: true,
            });
        }
    }
    let mut templates = refs.templates.clone();
    for dir in &dirs {
        if let Some(template) = folder_template(dir)
            && flows::moved(&template, path, path).is_none()
        {
            push_unique(&mut templates, template);
        }
    }
    for template in &templates {
        if !target_root.join(template).is_dir() {
            out.notes.push(Change {
                title: "Template".to_owned(),
                detail: format!(
                    "« {} » n'existe pas dans « {project} » : copiez-le aussi.",
                    last_segment(template)
                ),
                warning: true,
            });
        }
    }

    if !unlinked.is_empty() {
        out.unlink = true;
        out.notes.push(Change {
            title: "Lien au contrat".to_owned(),
            detail: format!(
                "N'est plus liée à {} : le contrat n'est pas dans « {project} ».",
                list(&unlinked)
            ),
            warning: true,
        });
    }

    if inherits {
        let detail = match inherit::resolve(target_root, &at).auth {
            Some(found) => format!(
                "« Hériter » prend celle de « {project} » : {}, {}.",
                auth_label(found.auth.kind),
                found.source
            ),
            None => format!("« Hériter » : aucune authentification dans « {project} »."),
        };
        out.notes.push(Change {
            title: "Authentification".to_owned(),
            detail,
            warning: false,
        });
    }
    out
}

/// Copie ou déplace le dossier (ou le test) `path` de `source_root` dans le dossier `folder`
/// (`""` : racine) de `target_root`, nommé `project` dans les messages. Un nom déjà pris prend un
/// numéro (« (copie) » pour une copie à côté de l'original). Un échec en chemin remet tout.
pub fn transfer(
    source_root: &Path,
    path: &str,
    target_root: &Path,
    folder: &str,
    mode: Mode,
    project: &str,
) -> Result<(Transferred, Undo), CommandError> {
    let mut undo = Undo::default();
    match write(
        source_root,
        path,
        target_root,
        folder,
        mode,
        project,
        false,
        &mut undo,
    ) {
        Ok(done) => Ok((done, undo)),
        Err(error) => {
            let _ = undo.apply();
            Err(error)
        }
    }
}

/// `template` : `path` est un template (sous `templates/`), copié en test indépendant.
#[allow(clippy::too_many_arguments)]
fn write(
    source_root: &Path,
    path: &str,
    target_root: &Path,
    folder: &str,
    mode: Mode,
    project: &str,
    template: bool,
    undo: &mut Undo,
) -> Result<Transferred, CommandError> {
    let path = path.trim_matches('/');
    let folder = folder.trim_matches('/');
    if path.is_empty() {
        return Err(invalid("Le projet lui-même ne se copie pas ici."));
    }
    let first = path.split('/').next().unwrap_or_default();
    let allowed = template && first == TEMPLATES_DIR;
    if !allowed && RESERVED_DIRS.contains(&first) {
        return Err(invalid(
            "Seul un dossier ou un test du référentiel se copie ou se déplace ainsi.",
        ));
    }
    let source = resolve(source_root, path)?;
    if !source.is_dir() {
        return Err(not_found("Ce dossier n'existe plus."));
    }
    if folder
        .split('/')
        .next()
        .is_some_and(|f| RESERVED_DIRS.contains(&f))
    {
        return Err(invalid(
            "Un dossier ou un test se range dans le référentiel de tests.",
        ));
    }
    let dir = resolve(target_root, folder)?;
    if !dir.is_dir() {
        return Err(not_found("Le dossier de destination n'existe plus."));
    }
    let same = same_place(source_root, target_root);
    // Chemins réels : un lien vers la source, ou un projet rangé dans la source, ne trompe pas.
    let real = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    if (same && (dir == source || dir.starts_with(&source)))
        || real(&dir).starts_with(real(&source))
    {
        return Err(invalid(
            "Un dossier ne peut pas être copié ou déplacé dans lui-même.",
        ));
    }
    if folder_template(&dir).is_some() {
        return Err(invalid(
            "Une utilisation de template ne joue que son template : rangez le test à côté.",
        ));
    }
    let name = source
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let beside = source.parent() == Some(dir.as_path());
    if same && beside && mode == Mode::Move && !template {
        return Ok(Transferred {
            path: path.to_owned(),
            name,
            notes: Vec::new(),
        });
    }
    check_folder_name(target_root, &dir, &name)?;
    let base = if beside {
        format!("{name} (copie)")
    } else {
        name.clone()
    };
    let mut free = base.clone();
    let mut n = 2;
    while exists_ignoring_case(&dir, &free) {
        free = format!("{base} {n}");
        n += 1;
    }

    let plan = if same {
        Plan::default()
    } else {
        plan(source_root, path, &source, target_root, folder, project)
    };
    let to = dir.join(&free);
    let to_rel = relative_path(target_root, &to);

    if same && mode == Mode::Move && !template {
        // `folder.yml` reprend son nom d'avant à l'annulation (il en prend un nouveau ici).
        let settings = source.join(FOLDER_FILE);
        match fs::read_to_string(&settings) {
            Ok(text) => undo.restored(settings, text),
            Err(_) => undo.created(settings),
        }
        fs::rename(&source, &to)
            .map_err(|e| CommandError::io("Déplacement impossible", &to, &e))?;
        crate::watch::settle(&source);
        crate::watch::settle(&to);
        undo.moved(source, to.clone());
        if free != name {
            rename_folder_settings(&to, &free);
        }
        flows::follow(target_root, path, &to_rel)?;
        undo.flows_moved(target_root, path, &to_rel);
        return Ok(Transferred {
            path: to_rel,
            name: free,
            notes: Vec::new(),
        });
    }

    // Schémas et Avant / Après touchés, gardés pour « Annuler » (le reste du manifeste non).
    undo.flows(target_root, &[&to_rel]);
    if mode == Mode::Move && !template {
        undo.flows(source_root, &[path]);
    }
    undo.created_dir(to.clone());
    copy_dir(&source, &to)?;
    if free != name {
        rename_folder_settings(&to, &free);
    }
    if plan.unlink {
        let mut files = Vec::new();
        request_files(&to, &mut files);
        for file_path in files {
            let Ok(mut request) = file::read(&file_path) else {
                continue;
            };
            if request
                .contract
                .as_ref()
                .is_some_and(|link| !inside(target_root, &link.file).is_some_and(|f| f.is_file()))
            {
                request.contract = None;
                file::write(&file_path, &request)?;
            }
        }
    }
    for (from, data) in &plan.datasets {
        if let Some(parent) = data.parent()
            && !parent.exists()
        {
            fs::create_dir_all(parent)
                .map_err(|e| CommandError::io("Création du dossier impossible", parent, &e))?;
            undo.created_dir(parent.to_path_buf());
        }
        contract_file::write_text(data, &read_text(from)?)?;
        undo.created(data.clone());
    }
    flows::copy_into(source_root, path, target_root, &to_rel)?;
    if template {
        // La copie d'un template est un test ordinaire : ses paramètres restent ses propriétés.
        let tags: Vec<String> = folder_tags_raw(&to)
            .into_iter()
            .filter(|t| t != TEMPLATE_MARK)
            .collect();
        set_folder_tags_raw(target_root, &to_rel, &tags)?;
    } else if mode == Mode::Move {
        remove_source(source_root, path, &source, undo)?;
    }

    Ok(Transferred {
        path: to_rel,
        name: free,
        notes: plan.notes,
    })
}

/// Retire le dossier d'origine d'un déplacement (ses fichiers gardés pour « Annuler »).
fn remove_source(
    root: &Path,
    path: &str,
    source: &Path,
    undo: &mut Undo,
) -> Result<(), CommandError> {
    keep_for_undo(source, undo)?;
    fs::remove_dir_all(source)
        .map_err(|e| CommandError::io("Déplacement impossible", source, &e))?;
    crate::watch::settle(source);
    flows::forget(root, path)
}

/// Test (ou dossier) `path` glissé sur « Templates » du projet `target_root` : il en devient un
/// template, au nom du test, avec pour paramètres ses propriétés et celles héritées (les cochées
/// de 4.8-b). Dans le même projet, glisser (`Move`) remplace le test par une utilisation du
/// template (même résultat), Ctrl+glisser (`Copy`) le laisse tel quel. Vers un autre projet, le
/// test y est d'abord copié (dépendances signalées comme pour un dossier), puis retiré de
/// l'origine s'il est déplacé.
pub fn to_template(
    source_root: &Path,
    path: &str,
    target_root: &Path,
    mode: Mode,
    project: &str,
) -> Result<(Transferred, Undo), CommandError> {
    let mut undo = Undo::default();
    match write_template(source_root, path, target_root, mode, project, &mut undo) {
        Ok(done) => Ok((done, undo)),
        Err(error) => {
            let _ = undo.apply();
            Err(error)
        }
    }
}

fn write_template(
    source_root: &Path,
    path: &str,
    target_root: &Path,
    mode: Mode,
    project: &str,
    undo: &mut Undo,
) -> Result<Transferred, CommandError> {
    let path = path.trim_matches('/');
    let first = path.split('/').next().unwrap_or_default();
    if path.is_empty() || RESERVED_DIRS.contains(&first) {
        return Err(invalid(
            "Seul un dossier ou un test du référentiel devient un template.",
        ));
    }
    let source = resolve(source_root, path)?;
    if !source.is_dir() {
        return Err(not_found("Ce test n'existe plus."));
    }
    let same = same_place(source_root, target_root);
    let templates = target_root.join(TEMPLATES_DIR);
    if !templates.exists() {
        fs::create_dir_all(&templates)
            .map_err(|e| CommandError::io("Création du dossier impossible", &templates, &e))?;
        undo.created_dir(templates.clone());
    }
    let (work, notes) = if same {
        (path.to_owned(), Vec::new())
    } else {
        // Copie de travail dans le référentiel de la destination, retirée une fois le template
        // créé : les dépendances sont signalées comme pour un dossier glissé.
        let done = write(
            source_root,
            path,
            target_root,
            "",
            Mode::Copy,
            project,
            false,
            undo,
        )?;
        (done.path, done.notes)
    };
    let name = last_segment(path).to_owned();
    let free = free_folder_name(target_root, TEMPLATES_DIR, &name)?;
    let template_path = format!("{TEMPLATES_DIR}/{free}");
    if same {
        undo.flows(target_root, &[path, &template_path]);
    } else {
        undo.flows(target_root, &[&template_path]);
        if mode == Mode::Move {
            undo.flows(source_root, &[path]);
        }
    }
    let params: Vec<TemplateParam> =
        template::candidates(target_root, &work, &BTreeMap::new(), "")?
            .into_iter()
            .filter(|c| c.checked)
            .map(|c| TemplateParam {
                name: c.name,
                default: c.value,
                description: String::new(),
            })
            .collect();
    let replace = same && mode == Mode::Move;
    if replace {
        let settings = source.join(FOLDER_FILE);
        if !settings.exists() {
            undo.created(settings.clone());
        }
        keep_for_undo(&source, undo)?;
    }
    undo.created_dir(templates.join(&free));
    let view = template::create(target_root, &work, &free, "", &params, replace)?;
    if !same {
        let copy = resolve(target_root, &work)?;
        fs::remove_dir_all(&copy)
            .map_err(|e| CommandError::io("Suppression impossible", &copy, &e))?;
        crate::watch::settle(&copy);
        flows::forget(target_root, &work)?;
        if mode == Mode::Move {
            remove_source(source_root, path, &source, undo)?;
        }
    }
    Ok(Transferred {
        path: view.summary.path,
        name: view.summary.name,
        notes,
    })
}

/// Template `path` glissé sur le dossier `folder` (`""` : racine) du référentiel de
/// `target_root`. Dans le même projet, glisser (`Move`) crée une utilisation du template (un test
/// qui le joue, comme « Depuis un template ▸ ») ; Ctrl+glisser (`Copy`), ou un autre projet,
/// copie son contenu en test indépendant (ses paramètres deviennent les propriétés du test). Un
/// template ne quitte jamais sa place : ses utilisations en dépendent.
pub fn from_template(
    source_root: &Path,
    path: &str,
    target_root: &Path,
    folder: &str,
    mode: Mode,
    project: &str,
) -> Result<(Transferred, Undo), CommandError> {
    let path = path.trim_matches('/');
    if !path.starts_with(&format!("{TEMPLATES_DIR}/")) {
        return Err(invalid("Ce n'est pas un template."));
    }
    let mut undo = Undo::default();
    let result = if same_place(source_root, target_root) && mode == Mode::Move {
        let folder = folder.trim_matches('/');
        template::use_in_named(target_root, path, folder, None).map(|created| {
            if let Ok(dir) = resolve(target_root, &created) {
                undo.created_dir(dir);
            }
            Transferred {
                name: last_segment(&created).to_owned(),
                path: created,
                notes: Vec::new(),
            }
        })
    } else {
        write(
            source_root,
            path,
            target_root,
            folder,
            Mode::Copy,
            project,
            true,
            &mut undo,
        )
    };
    match result {
        Ok(done) => Ok((done, undo)),
        Err(error) => {
            let _ = undo.apply();
            Err(error)
        }
    }
}

#[cfg(test)]
#[path = "folder_transfer_tests.rs"]
mod tests;
