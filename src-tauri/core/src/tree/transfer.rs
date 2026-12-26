//! Copier ou déplacer une requête (lot J, écrans 4.1-f et 4.1-g) : vers un dossier du référentiel,
//! une place dans un test, une opération d'un contrat, ou un autre projet. Transférer au référentiel
//! de tests (2.2-b, 3.2-c) : un nouveau test dont la requête est l'étape 1, ou une étape de plus
//! d'un test existant, avec le nom et le dossier proposés d'après l'opération.
//!
//! Tout le contenu du fichier suit (corps et variantes, en-têtes, vérifications, étiquettes,
//! docs, champs conservés), comme ses options SOAP et son attente WebSocket, gardées dans la
//! racine du projet ; seuls le lien au contrat et le rang d'étape changent selon la destination.
//! Une requête liée à un contrat n'est jamais une étape ni une requête du référentiel : hors d'une
//! opération, le lien est retiré. Les secrets sont au coffre, jamais dans le fichier : ils ne sont
//! jamais copiés. Chaque fichier touché est gardé pour « Annuler ».
//!
//! Dans un test, la place est celle du schéma, toutes natures d'étape comprises, et les liens sont
//! reconnectés (`docs/plan-creer-en-glissant.md`, R2) ; une utilisation de template n'accepte rien
//! (R6).

use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use super::undo::Undo;
use super::{
    TreeNode, folder_template, free_file_name, read, relative_path, request_name_taken, resolve,
    slug, test_view,
};
use crate::contract::file as contract_file;
use crate::environment;
use crate::error::{CommandError, CommandErrorKind};
use crate::flow::edit::{self, Placement};
use crate::flow::{Flow, StepKind, store as flows};
use crate::input;
use crate::request::file;
use crate::request::inherit;
use crate::request::model::{AuthKind, BodyKind, ContractLink, Request};

/// Copier (l'original reste) ou déplacer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "TransferMode"))]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    Copy,
    Move,
}

/// Destination d'une requête copiée ou déplacée.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "TransferTarget"))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Target {
    /// Dossier du référentiel (`""` : racine du projet).
    Folder { folder: String },
    /// Test, à la place `position` de son schéma (0 : avant la première étape, `n` : après la
    /// n-ième) ; les suivantes reculent.
    Step { test: String, position: usize },
    /// Test, à la place montrée par le trait de la liste ou sur un lien du schéma.
    Place { test: String, placement: Placement },
    /// Opération d'un contrat du projet (`contract` : `contracts/…`, `operation` : `POST /orders`).
    Operation { contract: String, operation: String },
    /// Nouveau test `name` créé dans le dossier `folder` (`""` : racine) : la requête en est
    /// l'étape 1 (2.2-b, 3.2-c).
    NewTest { folder: String, name: String },
}

/// Opération d'un contrat qui peut recevoir la requête (même méthode).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct OperationTarget {
    pub contract: String,
    /// Titre et version du contrat (« API Commandes v2.4.0 »).
    pub contract_name: String,
    pub operation: String,
    /// La requête y est déjà rangée.
    pub current: bool,
}

/// Dossier du référentiel (« » : racine).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct FolderTarget {
    pub path: String,
    /// La requête y est déjà rangée.
    pub current: bool,
}

/// Test du référentiel et ses étapes, pour choisir la place.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TestTarget {
    pub path: String,
    pub name: String,
    /// Noms des étapes du schéma, toutes natures comprises, dans l'ordre.
    pub steps: Vec<String>,
    /// Place actuelle de la requête dans ce test.
    pub current: Option<usize>,
    /// Une de ses étapes appelle l'opération de la requête (« Comme étape d'un test existant »,
    /// 3.2-c).
    pub uses: bool,
}

/// Destinations d'une requête dans un projet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "TransferTargets"))]
#[serde(rename_all = "camelCase")]
pub struct Targets {
    /// Méthode de la requête, pour le titre du dialogue.
    pub method: String,
    /// Nom proposé pour un nouveau test (2.2-b, 3.2-c) : tiré de l'opération liée, sinon le nom de
    /// la requête.
    pub test_name: String,
    /// Dossier proposé pour un nouveau test : celui des autres tests de l'opération, à défaut de
    /// sa ressource ; aucun sans test qui l'appelle.
    pub proposed: Option<String>,
    pub operations: Vec<OperationTarget>,
    pub folders: Vec<FolderTarget>,
    pub tests: Vec<TestTarget>,
}

/// Ce qui change pour la requête à cette destination (« Ce qui change », 4.1-g).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "TransferChange"))]
#[serde(rename_all = "camelCase")]
pub struct Change {
    pub title: String,
    pub detail: String,
    /// Quelque chose se perd ou manque (lien retiré, variable inconnue).
    pub warning: bool,
}

/// Requête copiée ou déplacée : son chemin dans le projet de destination.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "TransferredRequest"))]
#[serde(rename_all = "camelCase")]
pub struct Transferred {
    pub path: String,
    pub name: String,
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

/// Une utilisation de template joue son template : elle n'accepte ni requête ni étape
/// (`docs/plan-creer-en-glissant.md`, R6).
fn refuse_template_use(root: &Path, folder: &str) -> Result<(), CommandError> {
    if folder_template(&resolve(root, folder)?).is_some() {
        return Err(invalid(
            "Une utilisation de template ne joue que son template : rangez la requête à côté.",
        ));
    }
    Ok(())
}

/// Dossier parent d'un chemin relatif (`""` à la racine).
fn parent_of(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(parent, _)| parent)
}

/// Destinations de la requête `path` de `source_root` dans le projet `target_root` : opérations
/// de même méthode, dossiers et tests du référentiel. `same` : même projet.
pub fn targets(
    source_root: &Path,
    path: &str,
    target_root: &Path,
    same: bool,
) -> Result<Targets, CommandError> {
    let request = file::read(&resolve(source_root, path)?)?;
    let method = request.method.as_str().to_uppercase();
    let link = request.contract.as_ref().filter(|_| same);
    let operation = request.contract.as_ref().map(|l| l.operation.clone());
    let mut out = Targets {
        method: method.clone(),
        test_name: operation
            .as_deref()
            .map_or_else(|| request.name.clone(), test_name_from),
        ..Targets::default()
    };
    for summary in contract_file::list(target_root) {
        if summary.error.is_some() {
            continue;
        }
        let Ok(contract) = contract_file::read(target_root, &summary.path) else {
            continue;
        };
        let contract_name = if contract.version.is_empty() || summary.deduced {
            contract.title.clone()
        } else {
            format!("{} v{}", contract.title, contract.version)
        };
        for operation in contract.operations.iter().filter(|op| op.method == method) {
            out.operations.push(OperationTarget {
                contract: summary.path.clone(),
                contract_name: contract_name.clone(),
                operation: operation.key.clone(),
                current: link
                    .is_some_and(|l| l.file == summary.path && l.operation == operation.key),
            });
        }
    }
    let here = (same && request.contract.is_none()).then(|| parent_of(path));
    referential(
        target_root,
        operation.as_deref(),
        here,
        same.then_some(path),
        &mut out,
    )?;
    Ok(out)
}

/// Destinations d'une opération de contrat qui n'a pas encore de requête (« Ajouter à un test »,
/// CG5) : dossiers et tests du référentiel, avec le nom et le dossier que recevrait la requête
/// d'un endpoint. Une opération WSDL (sans méthode dans sa clé) s'envoie en POST.
pub fn operation_targets(target_root: &Path, key: &str) -> Result<Targets, CommandError> {
    let mut out = Targets {
        method: key
            .split_once(' ')
            .map_or("POST", |(method, _)| method)
            .to_owned(),
        test_name: test_name_from(key),
        ..Targets::default()
    };
    referential(target_root, Some(key), None, None, &mut out)?;
    Ok(out)
}

/// Dossiers et tests du référentiel de `target_root`, avec le dossier proposé pour un nouveau test
/// de l'opération `key`. `here`, `source` : voir `collect`.
fn referential(
    target_root: &Path,
    key: Option<&str>,
    here: Option<&str>,
    source: Option<&str>,
    out: &mut Targets,
) -> Result<(), CommandError> {
    let linked_dirs = contract_file::paths(target_root);
    let tests = super::tests_view(&read(target_root)?, &linked_dirs);
    out.folders.push(FolderTarget {
        path: String::new(),
        current: here == Some(""),
    });
    collect(&tests, here, source, out);
    if let Some(key) = key {
        out.proposed = propose(&tests, key, &mut out.tests);
    }
    Ok(())
}

/// Nom de test tiré de l'opération `key` (« POST /orders ») : sa méthode et son chemin, sans les
/// caractères interdits dans un nom de dossier (« POST orders », « GET orders {id} tracking »).
pub fn test_name_from(key: &str) -> String {
    key.split(|c: char| crate::catalog::names::FORBIDDEN_CHARS.contains(&c))
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

/// L'étape `method` `url` appelle l'opération `key` (« GET /orders/{id} ») : même méthode, et un
/// chemin que le modèle de l'opération sert (un segment variable vaut n'importe lequel).
fn calls(key: &str, method: Option<&str>, url: &str) -> bool {
    let Some((op_method, template)) = key.split_once(' ') else {
        return false;
    };
    method.is_some_and(|m| m.eq_ignore_ascii_case(op_method))
        && crate::search::path_served(template, &crate::search::request_path(url))
}

/// L'étape `url` vise la ressource de l'opération `key` : le premier segment fixe de son chemin
/// (`/orders` pour `POST /orders/{id}/status`).
fn same_resource(key: &str, url: &str) -> bool {
    let Some((_, template)) = key.split_once(' ') else {
        return false;
    };
    let Some(resource) = crate::search::segments(template)
        .into_iter()
        .find(|s| !crate::search::is_variable(s))
    else {
        return false;
    };
    crate::search::segments(&crate::search::request_path(url)).contains(&resource)
}

/// Dossier proposé pour un nouveau test de l'opération `key` (3.2-c) : celui qui range le plus de
/// tests qui l'appellent, à défaut le plus de tests qui appellent sa ressource ; aucun sinon (à
/// égalité, le premier dans l'ordre de l'arborescence). Marque aussi les tests qui l'appellent.
fn propose(tests: &[TreeNode], key: &str, targets: &mut [TestTarget]) -> Option<String> {
    let mut exact: Vec<(String, usize)> = Vec::new();
    let mut near: Vec<(String, usize)> = Vec::new();
    let mut visit = |path: &str, steps: &[(Option<String>, String)]| {
        let parent = parent_of(path).to_owned();
        let bump =
            |list: &mut Vec<(String, usize)>| match list.iter_mut().find(|(p, _)| *p == parent) {
                Some((_, n)) => *n += 1,
                None => list.push((parent.clone(), 1)),
            };
        if steps.iter().any(|(m, url)| calls(key, m.as_deref(), url)) {
            bump(&mut exact);
            if let Some(target) = targets.iter_mut().find(|t| t.path == path) {
                target.uses = true;
            }
        } else if steps.iter().any(|(_, url)| same_resource(key, url)) {
            bump(&mut near);
        }
    };
    walk_tests(tests, &mut visit);
    let best = |list: Vec<(String, usize)>| {
        let max = list.iter().map(|(_, n)| *n).max()?;
        list.into_iter().find(|(_, n)| *n == max).map(|(p, _)| p)
    };
    best(exact).or_else(|| best(near))
}

/// Tests du référentiel dont une étape appelle l'une des opérations `keys` (analyse d'impact,
/// V8 lot C) : chemin du test et opération appelée, dans l'ordre de l'arborescence.
pub fn tests_calling(root: &Path, keys: &[String]) -> Result<Vec<(String, String)>, CommandError> {
    let linked_dirs = contract_file::paths(root);
    let tests = super::tests_view(&read(root)?, &linked_dirs);
    let mut out = Vec::new();
    walk_tests(&tests, &mut |path, steps| {
        if let Some(key) = keys
            .iter()
            .find(|k| steps.iter().any(|(m, url)| calls(k, m.as_deref(), url)))
        {
            out.push((path.to_owned(), key.clone()));
        }
    });
    Ok(out)
}

/// Appelle `visit` pour chaque test (chemin, puis méthode et adresse de ses étapes), dans l'ordre
/// de l'arborescence.
fn walk_tests(nodes: &[TreeNode], visit: &mut impl FnMut(&str, &[(Option<String>, String)])) {
    for node in nodes {
        let TreeNode::Folder {
            path,
            children,
            test,
            ..
        } = node
        else {
            continue;
        };
        if *test {
            let steps: Vec<(Option<String>, String)> = children
                .iter()
                .filter_map(|c| match c {
                    TreeNode::Request { method, url, .. } => Some((
                        method.as_ref().map(|m| m.as_str().to_uppercase()),
                        url.clone(),
                    )),
                    TreeNode::Folder { .. } => None,
                })
                .collect();
            visit(path, &steps);
        }
        walk_tests(children, visit);
    }
}

/// Dossiers et tests qui peuvent recevoir la requête. `here` : son dossier dans le référentiel,
/// `source` : son chemin, l'un et l'autre seulement dans son propre projet.
fn collect(nodes: &[TreeNode], here: Option<&str>, source: Option<&str>, out: &mut Targets) {
    for node in nodes {
        // Une utilisation de template n'est jamais proposée (R6).
        let TreeNode::Folder {
            path: folder,
            name,
            children,
            test,
            template: None,
            flow_steps,
            ..
        } = node
        else {
            continue;
        };
        if *test || children.is_empty() {
            let played = |file: &str| {
                children.iter().find_map(|c| match c {
                    TreeNode::Request { name, path, .. }
                        if path.rsplit('/').next() == Some(file) =>
                    {
                        Some((name, path))
                    }
                    _ => None,
                })
            };
            let requests: Vec<Option<(&String, &String)>> = flow_steps
                .iter()
                .map(|step| step.file.as_deref().and_then(played))
                .collect();
            out.tests.push(TestTarget {
                path: folder.clone(),
                name: name.clone(),
                steps: flow_steps
                    .iter()
                    .zip(&requests)
                    .map(|(step, request)| request.map_or(&step.name, |(name, _)| name).clone())
                    .collect(),
                current: source.and_then(|source| {
                    requests
                        .iter()
                        .position(|r| r.is_some_and(|(_, path)| path == source))
                }),
                uses: false,
            });
        }
        if !*test {
            out.folders.push(FolderTarget {
                path: folder.clone(),
                current: here == Some(folder.as_str()),
            });
        }
        collect(children, here, source, out);
    }
}

/// Dossier (relatif) où la requête est écrite, et le lien qu'elle prend.
fn place(
    target_root: &Path,
    target: &Target,
) -> Result<(String, Option<ContractLink>), CommandError> {
    match target {
        Target::Folder { folder } => Ok((folder.clone(), None)),
        Target::Step { test, .. } | Target::Place { test, .. } => {
            if test.is_empty() {
                return Err(invalid("La racine du projet n'est pas un test."));
            }
            Ok((test.clone(), None))
        }
        Target::Operation {
            contract,
            operation,
        } => {
            let read = contract_file::read(target_root, contract)?;
            let op = read
                .operations
                .iter()
                .find(|op| op.key == *operation)
                .ok_or_else(|| not_found("Cette opération n'existe plus dans le contrat."))?;
            Ok((
                contract_file::operation_dir(&read, op),
                Some(ContractLink {
                    file: contract.clone(),
                    operation: operation.clone(),
                }),
            ))
        }
        Target::NewTest { folder, name } => {
            let name = name.trim();
            Ok((
                if folder.is_empty() {
                    name.to_owned()
                } else {
                    format!("{folder}/{name}")
                },
                None,
            ))
        }
    }
}

/// Nom libre dans `dir` : le même, sinon « (copie) » pour une copie à côté de l'original,
/// sinon suivi d'un numéro.
fn free_name(dir: &Path, name: &str, copy_beside: bool) -> String {
    let base = if copy_beside {
        format!("{name} (copie)")
    } else {
        name.to_owned()
    };
    let mut candidate = base.clone();
    let mut n = 2;
    while request_name_taken(dir, &candidate, None) {
        candidate = format!("{base} {n}");
        n += 1;
    }
    candidate
}

/// Copie ou déplace la requête `path` de `source_root` vers `target` dans `target_root`. Un échec
/// en chemin remet ce qui était déjà écrit (un nouveau test créé est retiré).
pub fn transfer(
    source_root: &Path,
    path: &str,
    target_root: &Path,
    target: &Target,
    mode: Mode,
) -> Result<(Transferred, Undo), CommandError> {
    let mut undo = Undo::default();
    match write(source_root, path, target_root, target, mode, &mut undo) {
        Ok(done) => {
            undo.seal();
            Ok((done, undo))
        }
        Err(error) => {
            let _ = undo.apply();
            Err(error)
        }
    }
}

fn write(
    source_root: &Path,
    path: &str,
    target_root: &Path,
    target: &Target,
    mode: Mode,
    undo: &mut Undo,
) -> Result<Transferred, CommandError> {
    let source = resolve(source_root, path)?;
    if !source.is_file() {
        return Err(not_found("Cette requête n'existe plus."));
    }
    let original = read_text(&source)?;
    let request = file::read(&source)?;
    let (folder, link) = match target {
        // Le test est créé d'abord : un nom refusé ou déjà pris ne déplace rien.
        Target::NewTest { folder, name } => {
            refuse_template_use(target_root, folder)?;
            let created = super::create_folder(target_root, folder, name)?;
            undo.created_dir(resolve(target_root, &created)?);
            (created, None)
        }
        _ => place(target_root, target)?,
    };
    let dir = resolve(target_root, &folder)?;
    if !matches!(target, Target::Operation { .. }) {
        if !dir.is_dir() {
            return Err(not_found("Ce dossier n'existe plus."));
        }
        refuse_template_use(target_root, &folder)?;
    }
    // Le schéma du test, lu avant d'y ajouter la requête.
    let test = match target {
        Target::Step { test, .. } | Target::Place { test, .. } => {
            let has_folder = fs::read_dir(&dir)
                .map_err(|e| CommandError::io("Lecture du dossier impossible", &dir, &e))?
                .flatten()
                .any(|e| e.path().is_dir() && !e.file_name().to_string_lossy().starts_with('.'));
            if has_folder {
                return Err(invalid(
                    "Ce dossier range d'autres dossiers : ce n'est pas un test.",
                ));
            }
            Some((test, edit::read_flow(target_root, test)?))
        }
        _ => None,
    };
    fs::create_dir_all(&dir)
        .map_err(|e| CommandError::io("Création du dossier impossible", &dir, &e))?;

    let beside = source.parent() == Some(dir.as_path());
    // Déplacée dans son propre dossier : seul son rang (ou son lien) change, sur place.
    let in_place = mode == Mode::Move && beside;
    let (written, name) = if in_place {
        undo.restored(source.clone(), original.clone());
        (source.clone(), request.name.clone())
    } else {
        let name = free_name(&dir, &request.name, beside);
        let to = dir.join(free_file_name(&dir, &slug(&name)));
        file::copy_as(&source, &to, &name)?;
        undo.created(to.clone());
        (to, name)
    };
    let to = relative_path(target_root, &written);
    undo.flows(target_root, &[test.as_ref().map_or(&to, |(test, _)| test)]);
    if !in_place {
        flows::copy_into(source_root, path, target_root, &to)?;
    }

    let mut moved = file::read(&written)?;
    moved.contract = link;
    // L'étape 1 d'un nouveau test ; dans un test, le rang est posé avec le schéma.
    moved.seq = match &test {
        Some(_) => moved.seq,
        None => matches!(target, Target::NewTest { .. }).then_some(1.0),
    };
    file::write(&written, &moved)?;

    if let Some((test, flow)) = test {
        let (flow, _) = settle_step(flow, target, &written);
        edit::save_with(target_root, test, &flow, undo)?;
    }

    if mode == Mode::Move && !in_place {
        fs::remove_file(&source)
            .map_err(|e| CommandError::io("Déplacement impossible", &source, &e))?;
        crate::watch::settle(&source);
        undo.restored(source.clone(), original);
        undo.relocated(source, written);
        flows::forget(source_root, path)?;
        undo.flows_sent(source_root, path, target_root, &to);
    }
    Ok(Transferred { path: to, name })
}

/// Schéma `flow` du test, la requête `written` rangée à la place de `target`, et son étape : la
/// sienne si elle y est déjà (R4), une nouvelle sinon.
fn settle_step(mut flow: Flow, target: &Target, written: &Path) -> (Flow, String) {
    let file = written
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let placement = match target {
        Target::Step { position, .. } => edit::placement_at(&flow, *position),
        Target::Place { placement, .. } => placement.clone(),
        _ => Placement::End,
    };
    let known = flow.steps.iter().find(|step| {
        matches!(&step.action, crate::flow::Action::Request { file: played } if *played == file)
    });
    let id = match known.map(|step| step.id.clone()) {
        Some(id) => {
            edit::move_step(&mut flow, &id, &placement);
            id
        }
        None => {
            let step = edit::new_step(&flow, StepKind::Request, Some(file));
            let id = step.id.clone();
            edit::insert(&mut flow, step, &placement);
            id
        }
    };
    (flow, id)
}

/// « Devient l'étape 3 de « Parcours » » : le rang de l'étape `id` dans `flow`, d'après son test
/// `before`.
fn rank_change(
    test: &str,
    elsewhere: &str,
    before: &Flow,
    flow: &Flow,
    id: &str,
    target: &Target,
) -> Change {
    let rank = flow.position(id).unwrap_or(0) + 1;
    let detail = match before.position(id) {
        Some(old) if old + 1 == rank => "Elle y est déjà.".to_owned(),
        Some(old) => format!("C'était l'étape {}.", old + 1),
        None if matches!(
            target,
            Target::Place {
                placement: Placement::Free,
                ..
            }
        ) =>
        {
            "Étape libre, à relier dans le schéma.".to_owned()
        }
        None if before.steps.is_empty() => "Première étape du test.".to_owned(),
        None if rank > before.steps.len() => "Dernière étape du test.".to_owned(),
        None => format!("L'actuelle étape {rank} devient la {}.", rank + 1),
    };
    Change {
        title: format!("Devient l'étape {rank} de « {test} »{elsewhere}"),
        detail,
        warning: false,
    }
}

pub(super) fn auth_label(kind: AuthKind) -> &'static str {
    match kind {
        AuthKind::None => "aucune",
        AuthKind::Basic => "Basic",
        AuthKind::Bearer => "Bearer",
        AuthKind::ApiKey => "clé d'API",
        AuthKind::Inherit => "héritée",
        AuthKind::Other => "autre",
        AuthKind::OAuth2 => "OAuth 2",
        AuthKind::Ntlm => "NTLM",
        AuthKind::Wsse => "WS-Security",
    }
}

/// Liste lisible : « a, b et c ».
pub(super) fn list(items: &[String]) -> String {
    match items {
        [] => String::new(),
        [one] => one.clone(),
        [rest @ .., last] => format!("{} et {last}", rest.join(", ")),
    }
}

/// Ce qui suit la requête, pour « Suivent la requête ».
fn follows(request: &Request) -> String {
    let mut parts = Vec::new();
    if request.body.kind != BodyKind::None {
        parts.push(if request.body.variants.len() > 1 {
            "corps et variantes".to_owned()
        } else {
            "corps".to_owned()
        });
    }
    if !request.headers.is_empty() {
        parts.push("en-têtes".to_owned());
    }
    match request.assertions.len() {
        0 => {}
        1 => parts.push("1 assertion".to_owned()),
        n => parts.push(format!("{n} assertions")),
    }
    if !request.extractions.is_empty() {
        parts.push("extractions".to_owned());
    }
    if !request.tags.is_empty() {
        parts.push("étiquettes".to_owned());
    }
    if !request.examples.is_empty() {
        parts.push("réponses attendues".to_owned());
    }
    if !request.docs.trim().is_empty() {
        parts.push("docs".to_owned());
    }
    if parts.is_empty() {
        parts.push("l'adresse et les réglages".to_owned());
    }
    let mut text = list(&parts);
    if let Some(first) = text.get(..1) {
        text = format!("{}{}", first.to_uppercase(), &text[1..]);
    }
    format!("{text}. Les secrets restent au coffre : ils ne sont jamais copiés.")
}

/// « Ce qui change » si la requête `path` va à `target` (4.1-g). `project` : nom du projet de
/// destination quand il diffère.
pub fn preview(
    source_root: &Path,
    path: &str,
    target_root: &Path,
    target: &Target,
    mode: Mode,
    project: Option<&str>,
) -> Result<Vec<Change>, CommandError> {
    let source = resolve(source_root, path)?;
    let request = file::read(&source)?;
    let (folder, link) = place(target_root, target)?;
    match target {
        Target::Operation { .. } => {}
        Target::NewTest { folder: parent, .. } => refuse_template_use(target_root, parent)?,
        _ => refuse_template_use(target_root, &folder)?,
    }
    // Le test tel qu'il sera : la requête à sa place, avec ce que les étapes d'avant lui donnent.
    let step = match target {
        Target::Step { test, .. } | Target::Place { test, .. } => {
            let view = test_view(target_root, test)?;
            let own = project.is_none() && parent_of(path) == test.as_str();
            let written = if mode == Mode::Move && own {
                source.clone()
            } else {
                // Une copie, au nom de fichier que rien ne porte encore.
                Path::new("").to_path_buf()
            };
            let before = view.flow.clone();
            let (flow, id) = settle_step(view.flow, target, &written);
            Some((test, view.name, before, flow, id))
        }
        _ => None,
    };
    let mut changes = Vec::new();
    let elsewhere = project
        .map(|p| format!(" du projet « {p} »"))
        .unwrap_or_default();

    // Destination.
    match target {
        Target::Step { .. } | Target::Place { .. } => {
            if let Some((_, test, before, flow, id)) = &step {
                changes.push(rank_change(test, &elsewhere, before, flow, id, target));
            }
        }
        Target::Folder { folder } => {
            let place = if folder.is_empty() {
                "la racine".to_owned()
            } else {
                format!("« {folder} »")
            };
            changes.push(Change {
                title: format!("Rangée dans {place}{elsewhere}"),
                detail: "Une requête du référentiel de tests, hors de tout test.".to_owned(),
                warning: false,
            });
        }
        Target::NewTest {
            folder: parent,
            name,
        } => {
            let place = if parent.is_empty() {
                "à la racine".to_owned()
            } else {
                format!("dans « {parent} »")
            };
            changes.push(Change {
                title: format!(
                    "Devient l'étape 1 du nouveau test « {} »{elsewhere}",
                    name.trim()
                ),
                detail: format!("Le test est créé {place}."),
                warning: false,
            });
        }
        Target::Operation { operation, .. } => {
            let same = request
                .contract
                .as_ref()
                .is_some_and(|l| Some(l) == link.as_ref());
            if !same {
                changes.push(Change {
                    title: format!("Rangée sous {operation}{elsewhere}"),
                    detail: format!("Dans le dossier « {folder} » du contrat."),
                    warning: false,
                });
            }
        }
    }

    // Lien au contrat.
    match (&request.contract, &link, target) {
        (_, Some(new), Target::Operation { contract, .. }) => {
            let name = contract_file::read(target_root, contract)
                .map(|c| {
                    if c.version.is_empty() {
                        c.title
                    } else {
                        format!("{} v{}", c.title, c.version)
                    }
                })
                .unwrap_or_default();
            let kept = request.contract.as_ref() == Some(new) && project.is_none();
            changes.push(Change {
                title: format!(
                    "{} {}",
                    if kept { "Reste liée à" } else { "Liée à" },
                    new.operation
                ),
                detail: format!("{name} : conformité vérifiée à chaque envoi."),
                warning: false,
            });
        }
        (Some(old), None, _) => changes.push(Change {
            title: format!("N'est plus liée à {}", old.operation),
            detail: "Une étape ou une requête du référentiel n'est jamais liée à un contrat : la conformité n'est plus vérifiée.".to_owned(),
            warning: true,
        }),
        _ => {}
    }

    // Authentification.
    let at = format!(
        "{}{}x.yml",
        folder,
        if folder.is_empty() { "" } else { "/" }
    );
    let auth = if request.auth.kind == AuthKind::Inherit {
        match inherit::resolve(target_root, &at).auth {
            Some(found) => format!(
                "« Hériter » prend celle de la destination : {}, {}.",
                auth_label(found.auth.kind),
                found.source
            ),
            None => "« Hériter » : aucune authentification dans la destination.".to_owned(),
        }
    } else {
        format!("Garde la sienne : {}.", auth_label(request.auth.kind))
    };
    changes.push(Change {
        title: "Authentification".to_owned(),
        detail: auth,
        warning: false,
    });

    // Variables.
    let used = input::used_names(&request);
    if !used.is_empty() {
        let mut known: Vec<String> = Vec::new();
        for env in environment::list(target_root) {
            known.extend(env.variables.into_iter().map(|v| v.name));
            known.extend(env.locals);
        }
        known.extend(inherit::variable_names(target_root, &at));
        if let Some((test, _, _, flow, id)) = &step {
            let given = edit::info(target_root, test, flow);
            known.extend(
                given
                    .into_iter()
                    .filter(|info| info.id == *id)
                    .flat_map(|info| info.available)
                    .map(|input| input.name),
            );
        }
        let unknown: Vec<String> = used
            .iter()
            .filter(|name| !known.contains(name))
            .map(|name| format!("{{{{{name}}}}}"))
            .collect();
        let shown: Vec<String> = used
            .iter()
            .take(3)
            .map(|n| format!("{{{{{n}}}}}"))
            .collect();
        changes.push(if unknown.is_empty() {
            Change {
                title: "Variables".to_owned(),
                detail: format!(
                    "{} connue{} dans la destination ; aucune inconnue.",
                    list(&shown),
                    if used.len() > 1 { "s" } else { "" }
                ),
                warning: false,
            }
        } else {
            Change {
                title: "Variables".to_owned(),
                detail: format!(
                    "{} inconnue{} dans la destination.",
                    list(&unknown),
                    if unknown.len() > 1 { "s" } else { "" }
                ),
                warning: true,
            }
        });
    }

    changes.push(Change {
        title: "Suivent la requête".to_owned(),
        detail: follows(&request),
        warning: false,
    });

    let from = match &request.contract {
        Some(old) => old.operation.clone(),
        None if parent_of(path).is_empty() => "la racine".to_owned(),
        None => format!("« {} »", parent_of(path)),
    };
    changes.push(match mode {
        Mode::Copy => Change {
            title: "Copie".to_owned(),
            detail: format!("« {} » reste aussi sous {from}.", request.name),
            warning: false,
        },
        Mode::Move => Change {
            title: "Déplacement".to_owned(),
            detail: format!("« {} » quitte {from}.", request.name),
            warning: false,
        },
    });
    Ok(changes)
}

#[cfg(test)]
#[path = "transfer_tests.rs"]
mod tests;
