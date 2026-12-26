//! Modifications d'un schéma depuis l'onglet du test (`docs/plan-v4.md`, R3) : insérer une étape
//! sur un lien, en fin de liste ou libre ; lire le schéma d'un dossier ; ce que chaque étape lit et
//! extrait (4.3-a « Données », 4.3-c « Entrées »).

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use super::reconcile::{normalize, reconcile};
use super::store::Extensions;
use super::{Action, Check, END, Flow, FolderHooks, HookPhase, Step, StepKind};
use crate::error::{CommandError, CommandErrorKind};
use crate::request::file;
use crate::request::model::Protocol;
use crate::request::resolve::variable_names;
use crate::template::used_names;
use crate::tree::undo::Undo;
use crate::tree::{self, TreeNode};

/// Lien sur lequel une étape est insérée (4.3-b bis, 4.3-b ter).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "StepPlacement"))]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum Placement {
    /// À la fin de la liste, à la suite de la dernière étape (« + Requête » de la liste).
    End,
    /// Dans le vide : une étape libre, à relier (4.3-b ter).
    Free,
    /// Entre « Départ » et la première étape.
    Start,
    /// Sur la suite de l'étape `after` (« puis », « si oui ») ou sur son « sinon ».
    Link { after: String, otherwise: bool },
}

/// Entrée d'une étape : une variable qu'elle lit, et l'étape qui la donne (4.3-c).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StepInput {
    pub name: String,
    /// Étape qui la donne ; `None` : l'environnement ou une propriété.
    pub from: Option<String>,
    /// `body.id`, « valeur », « élément de la boucle ».
    pub source: String,
}

/// Ce qu'une étape lit et extrait (4.3-a « utilise … · extrait … »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct FlowStepInfo {
    pub id: String,
    pub inputs: Vec<StepInput>,
    pub extracts: Vec<String>,
    /// Données disponibles à ce point (4.3-b quater) : extraites ou posées par les étapes
    /// d'avant, dans l'ordre des noms.
    pub available: Vec<StepInput>,
    /// Étape à réécrire (V5 lot C, 2.3-e) : ce qu'Arnod en comprend, et sa proposition.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub rewrite: Option<super::rewrite::RewriteProposal>,
}

/// Fichiers de requête candidats d'un test, dans l'ordre du dossier (sans contrat).
pub fn files_of(children: &[TreeNode]) -> Vec<String> {
    children
        .iter()
        .filter_map(|node| match node {
            TreeNode::Request {
                path,
                contract: None,
                invalid: false,
                ..
            } => Some(path.rsplit('/').next().unwrap_or(path).to_owned()),
            _ => None,
        })
        .collect()
}

/// Schéma réconcilié du test `path` (R2) ; les requêtes de ses attentes, absentes de
/// l'arborescence (R14), restent les siennes.
pub fn test_flow(root: &Path, ext: &Extensions, path: &str, children: &[TreeNode]) -> Flow {
    let stored = ext.flow(path);
    let mut files = files_of(children);
    if let Some(stored) = &stored {
        for step in &stored.steps {
            if let Action::Wait {
                file: Some(file), ..
            } = &step.action
                && !files.contains(file)
                && tree::resolve(root, &format!("{path}/{file}")).is_ok_and(|p| p.is_file())
            {
                files.push(file.clone());
            }
        }
    }
    reconcile(stored.as_ref(), &files, &ext.hook_files(path))
}

/// Schéma du test `path` tel que son onglet le montre : ce qui est écrit, accordé au dossier (R2).
pub fn read_flow(root: &Path, path: &str) -> Result<Flow, CommandError> {
    let ext = Extensions::read(root);
    let (_, children) = folder_files(root, &ext, path)?;
    Ok(test_flow(root, &ext, path, &children))
}

/// Étape neuve d'une nature, à configurer (4.3-b quater) ; `file` pour une requête ou une
/// attente.
pub fn new_step(flow: &Flow, kind: StepKind, file: Option<String>) -> Step {
    // Une étape requête prend l'identifiant de son fichier : un schéma linéaire n'est pas écrit
    // (R1), et sa relecture redonne ce même identifiant.
    let id = match (kind, &file) {
        (StepKind::Request, Some(file)) if flow.position(&super::request_id(file)).is_none() => {
            super::request_id(file)
        }
        _ => flow.free_id(),
    };
    let action = match kind {
        StepKind::Request => Action::Request {
            file: file.clone().unwrap_or_default(),
        },
        StepKind::Condition => Action::Condition {
            check: Check::new(),
            otherwise: None,
        },
        StepKind::Loop => Action::Loop {
            count: Some(3),
            list: None,
            item: "item".to_owned(),
            until: None,
        },
        StepKind::Wait => Action::Wait {
            file,
            check: Check::new(),
            interval_ms: 2_000,
            attempts: 5,
        },
        StepKind::Variable => Action::Variable {
            variable: String::new(),
            value: String::new(),
        },
        StepKind::Script => Action::Script {
            code: "// vars, response et assert() sont à disposition.\nassert(response.status === 200, \"statut 200\");\n".to_owned(),
        },
        StepKind::Test => Action::Test {
            test: String::new(),
        },
        StepKind::Template => Action::Template {
            template: String::new(),
            values: BTreeMap::new(),
        },
        StepKind::Nature => Action::Nature {
            nature: String::new(),
            subject: String::new(),
            values: BTreeMap::new(),
        },
        StepKind::Ui => Action::Ui {
            headless: true,
            actions: vec![crate::ui::Action::default()],
        },
        StepKind::Manual => Action::Manual {
            action: String::new(),
            expected: String::new(),
        },
    };
    let name = match kind {
        StepKind::Request => String::new(),
        StepKind::Condition => "Nouvelle condition".to_owned(),
        StepKind::Loop => "Nouvelle boucle".to_owned(),
        StepKind::Wait => "Nouvelle attente".to_owned(),
        StepKind::Variable => "Nouvelle variable".to_owned(),
        StepKind::Script => "Nouveau script".to_owned(),
        StepKind::Test => "Test existant".to_owned(),
        StepKind::Template => "Template".to_owned(),
        StepKind::Nature => "Étape du catalogue".to_owned(),
        StepKind::Ui => "Parcours dans le navigateur".to_owned(),
        StepKind::Manual => "Étape manuelle".to_owned(),
    };
    Step {
        id,
        name,
        action,
        next: None,
        on_failure: None,
        rewrite: None,
    }
}

/// Ajoute l'étape d'une nature du catalogue (V6 lot B2, 4.4-b) : la nature doit être dans le
/// projet (R3) ; l'étape prend son nom et attend son champ principal.
pub fn add_nature(
    root: &Path,
    path: &str,
    nature: &str,
    placement: &Placement,
) -> Result<StepAdded, CommandError> {
    let definition = crate::steps::project_nature(root, nature)
        .map_err(|message| CommandError::new(CommandErrorKind::InvalidRequest, message))?;
    let mut flow = read_flow(root, path)?;
    let ui = matches!(&definition.engine, crate::steps::definition::Engine::Builtin { id, .. } if id == "ui");
    let mut step = new_step(
        &flow,
        if ui { StepKind::Ui } else { StepKind::Nature },
        None,
    );
    if !ui {
        step.name = definition.name.clone();
        step.action = Action::Nature {
            nature: definition.id,
            subject: String::new(),
            values: BTreeMap::new(),
        };
    }
    let id = step.id.clone();
    insert(&mut flow, step, placement);
    save(root, path, &flow)?;
    Ok(StepAdded {
        step: id,
        request: None,
    })
}

/// Valeur d'un champ secret d'une étape gardée au coffre du poste (V6, R6).
pub const VAULT: &str = "coffre:";

/// Clé du coffre du champ secret `field` de l'étape `step` du test (ou dossier) `path`.
pub fn step_secret_key(
    project: impl std::fmt::Display,
    path: &str,
    step: &str,
    field: &str,
) -> String {
    crate::secrets::key(project, "étapes", &format!("{path}#{step}/{field}"))
}

/// Range au coffre chaque champ secret saisi d'une étape du catalogue (V6, R6) : le schéma
/// n'en garde que `coffre:`. Une référence `{{…}}` reste écrite telle quelle ; un champ vidé
/// retire la valeur du coffre.
pub fn stash_secrets(
    steps: &mut [Step],
    project: impl std::fmt::Display + Copy,
    path: &str,
    store: &dyn crate::secrets::SecretStore,
) -> Result<(), CommandError> {
    for step in steps {
        let Action::Nature { nature, values, .. } = &mut step.action else {
            continue;
        };
        let Some(definition) = crate::steps::index::embedded()
            .natures
            .into_iter()
            .map(|entry| entry.definition)
            .find(|d| &d.id == nature)
        else {
            continue;
        };
        for field in definition
            .form
            .iter()
            .filter(|f| f.kind == crate::steps::definition::FieldKind::Secret)
        {
            let key = step_secret_key(project, path, &step.id, &field.key);
            match values.get(&field.key).map(String::as_str) {
                None | Some("") => {
                    // Rien à retirer sans valeur gardée : un poste sans coffre enregistre quand même.
                    if matches!(store.get(&key), Ok(Some(_))) {
                        store.delete(&key)?;
                    }
                    values.remove(&field.key);
                }
                Some(VAULT) => {}
                Some(value) if is_reference(value) => {}
                Some(value) => {
                    store.set(&key, value)?;
                    values.insert(field.key.clone(), VAULT.to_owned());
                }
            }
        }
    }
    Ok(())
}

/// `{{nom}}` seul : une variable (secrète de l'environnement), pas une valeur.
fn is_reference(value: &str) -> bool {
    let value = value.trim();
    value.starts_with("{{") && value.ends_with("}}") && value.matches("{{").count() == 1
}

/// Insère `step` dans `flow` (R3) : sur un lien, le lien est reconnecté (l'étape d'avant renvoie
/// vers la nouvelle, la nouvelle vers celle d'après) ; en fin de liste, à la suite de la dernière ;
/// libre, sans rien changer aux autres.
pub fn insert(flow: &mut Flow, mut step: Step, placement: &Placement) {
    match placement {
        Placement::Start => {
            flow.steps.insert(0, step);
        }
        Placement::End => flow.steps.push(step),
        Placement::Free => {
            // La dernière étape garde sa fin ; la nouvelle ne suit aucune autre.
            if let Some(last) = flow.steps.last_mut()
                && last.next.is_none()
            {
                last.next = Some(END.to_owned());
            }
            step.next = Some(END.to_owned());
            flow.steps.push(step);
        }
        Placement::Link { after, otherwise } => {
            let Some(at) = flow.position(after) else {
                flow.steps.push(step);
                normalize(flow);
                return;
            };
            let id = step.id.clone();
            let following = flow.following(at);
            if *otherwise {
                let old = match &flow.steps[at].action {
                    Action::Condition {
                        otherwise: Some(target),
                        ..
                    } => target.clone(),
                    _ => following.clone(),
                };
                let source = &mut flow.steps[at];
                // « Si oui » garde sa suite, écrite puisque la nouvelle étape vient juste après.
                source.next = Some(following);
                if let Action::Condition { otherwise, .. } = &mut source.action {
                    *otherwise = Some(id);
                }
                step.next = Some(old);
            } else {
                let source = &mut flow.steps[at];
                if source.next.is_some() {
                    source.next = Some(id);
                }
                step.next = Some(following);
            }
            flow.steps.insert(at + 1, step);
        }
    }
    normalize(flow);
}

/// Retire l'étape `id` : ce qui y menait mène à sa suite (R2, R3), qu'un renvoi soit écrit ou que
/// l'étape d'avant y passe d'elle-même. Dernière étape répétée d'une boucle : celle d'avant le
/// devient.
pub fn remove(flow: &mut Flow, id: &str) {
    let Some(at) = flow.position(id) else { return };
    let following = flow.following(at);
    if let Some(before) = at.checked_sub(1)
        && flow.steps[before].next.is_none()
    {
        flow.steps[before].next = Some(following.clone());
    }
    let previous = at.checked_sub(1).map(|p| flow.steps[p].id.clone());
    flow.steps.remove(at);
    for step in &mut flow.steps {
        if step.next.as_deref() == Some(id) {
            step.next = Some(following.clone());
        }
        match &mut step.action {
            Action::Condition {
                otherwise: Some(target),
                ..
            } if target == id => *target = following.clone(),
            Action::Loop { until, .. } if until.as_deref() == Some(id) => {
                // La boucle ne répétait que cette étape : elle répète celle qui la suit.
                *until = previous.clone().filter(|p| *p != step.id);
            }
            _ => {}
        }
    }
    normalize(flow);
}

/// Place n° `position` du schéma (0 : avant la première étape, `n` : après la n-ième), comme la
/// montre la liste : toutes natures comprises (`docs/plan-creer-en-glissant.md`, R2).
pub fn placement_at(flow: &Flow, position: usize) -> Placement {
    let after = position
        .min(flow.steps.len())
        .checked_sub(1)
        .and_then(|index| flow.steps.get(index));
    after.map_or(Placement::Start, |step| Placement::Link {
        after: step.id.clone(),
        otherwise: false,
    })
}

/// L'étape `id` est déjà à `placement`.
fn is_at(flow: &Flow, id: &str, placement: &Placement) -> bool {
    let Some(at) = flow.position(id) else {
        return false;
    };
    match placement {
        Placement::Start => at == 0,
        Placement::End => at + 1 == flow.steps.len(),
        Placement::Free => false,
        Placement::Link { after, .. } if after == id => true,
        Placement::Link { after, otherwise } => {
            flow.position(after)
                .is_some_and(|before| match &flow.steps[before].action {
                    Action::Condition {
                        otherwise: Some(target),
                        ..
                    } if *otherwise => target == id,
                    _ => flow.following(before) == id,
                })
        }
    }
}

/// Déplace l'étape `id` à `placement` : elle garde son identifiant, son nom et son réglage « Si
/// cette étape échoue » (`docs/plan-creer-en-glissant.md`, R4), sa suite est celle de sa nouvelle
/// place. Déjà à cette place, rien ne change.
pub fn move_step(flow: &mut Flow, id: &str, placement: &Placement) {
    if is_at(flow, id, placement) {
        return;
    }
    let Some(mut step) = flow.steps.iter().find(|s| s.id == id).cloned() else {
        return;
    };
    remove(flow, id);
    step.next = None;
    insert(flow, step, placement);
}

/// Ce que chaque étape lit et extrait, dans l'ordre du schéma (4.3-a, 4.3-c).
pub fn info(root: &Path, folder: &str, flow: &Flow) -> Vec<FlowStepInfo> {
    // Variable → (étape qui la donne, source).
    let mut provided: BTreeMap<String, (String, String)> = BTreeMap::new();
    let mut out = Vec::new();
    for step in &flow.steps {
        let mut reads: Vec<String> = Vec::new();
        let mut extracts: Vec<(String, String)> = Vec::new();
        if let Some(file_name) = step.file()
            && let Ok(request) =
                tree::resolve(root, &format!("{folder}/{file_name}")).and_then(|p| file::read(&p))
        {
            reads.extend(used_names(&request));
            extracts.extend(
                request
                    .extractions
                    .iter()
                    .filter(|e| e.enabled && !e.name.trim().is_empty())
                    .map(|e| (e.name.trim().to_owned(), e.source.trim().to_owned())),
            );
        }
        match &step.action {
            Action::Variable { variable, value } => {
                reads.extend(variable_names(value));
                if !variable.trim().is_empty() {
                    extracts.push((variable.trim().to_owned(), "valeur".to_owned()));
                }
            }
            Action::Condition { check, .. } | Action::Wait { check, .. } => {
                if let Some(name) = super::check::variable_of(&check.target) {
                    reads.push(name.to_owned());
                }
            }
            Action::Loop { list, item, .. } => {
                if let Some(name) = list.as_deref().and_then(super::check::variable_of) {
                    reads.push(name.to_owned());
                }
                let name = if item.trim().is_empty() {
                    "item"
                } else {
                    item.trim()
                };
                extracts.push((name.to_owned(), "élément de la boucle".to_owned()));
            }
            Action::Template { values, .. } => {
                for value in values.values() {
                    reads.extend(variable_names(value));
                }
            }
            _ => {}
        }
        let available: Vec<StepInput> = provided
            .iter()
            .map(|(name, (from, source))| StepInput {
                name: name.clone(),
                from: Some(from.clone()),
                source: source.clone(),
            })
            .collect();
        let mut seen = HashSet::new();
        let inputs: Vec<StepInput> = reads
            .into_iter()
            .filter(|name| !name.starts_with('$') && seen.insert(name.clone()))
            .filter_map(|name| {
                provided.get(&name).map(|(from, source)| StepInput {
                    name: name.clone(),
                    from: Some(from.clone()),
                    source: source.clone(),
                })
            })
            .collect();
        for (name, source) in &extracts {
            provided.insert(name.clone(), (step.id.clone(), source.clone()));
        }
        out.push(FlowStepInfo {
            id: step.id.clone(),
            inputs,
            extracts: extracts.into_iter().map(|(name, _)| name).collect(),
            available,
            rewrite: step
                .rewrite
                .as_ref()
                .map(|r| super::rewrite::analyze(&r.code).view),
        });
    }
    out
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

/// Fichiers d'un dossier de test, attentes comprises, d'après le dossier sur disque.
fn folder_files(
    root: &Path,
    ext: &Extensions,
    path: &str,
) -> Result<(Vec<String>, Vec<TreeNode>), CommandError> {
    let nodes = tree::read(root)?;
    let children = match crate::template::find(&nodes, path) {
        Some(TreeNode::Folder { children, .. }) => children.clone(),
        _ => {
            return Err(CommandError::new(
                CommandErrorKind::NotFound,
                "Ce test n'existe plus.",
            ));
        }
    };
    let mut files = files_of(&children);
    for (_, step) in ext.hooks(path).steps() {
        if let Some(file) = step.file() {
            files.retain(|f| f != file);
        }
    }
    if let Some(stored) = ext.flow(path) {
        for step in &stored.steps {
            if let Action::Wait {
                file: Some(file), ..
            } = &step.action
                && !files.contains(file)
                && tree::resolve(root, &format!("{path}/{file}")).is_ok_and(|p| p.is_file())
            {
                files.push(file.clone());
            }
        }
    }
    Ok((files, children))
}

/// Enregistre le schéma du test `path` (R1) : vérifié, ses requêtes rangées dans son ordre
/// (`info.seq`), écrit dans `extensions.arnod` s'il n'est pas linéaire.
pub fn save(root: &Path, path: &str, flow: &Flow) -> Result<(), CommandError> {
    save_with(root, path, flow, &mut Undo::default())
}

/// [`save`], qui retient dans `undo` le rang d'avant de chaque requête (« Annuler »).
pub fn save_with(
    root: &Path,
    path: &str,
    flow: &Flow,
    undo: &mut Undo,
) -> Result<(), CommandError> {
    let ext = Extensions::read(root);
    let (files, _) = folder_files(root, &ext, path)?;
    let mut flow = flow.clone();
    normalize(&mut flow);
    super::reconcile::validate(&flow, &files).map_err(invalid)?;
    let order: Vec<String> = super::reconcile::files_in_order(&flow)
        .into_iter()
        .map(|file| format!("{path}/{file}"))
        .collect();
    tree::reorder_with(root, path, &order, undo)?;
    let requests: Vec<String> = flow
        .steps
        .iter()
        .filter_map(|s| match &s.action {
            Action::Request { file } => Some(file.clone()),
            _ => None,
        })
        .collect();
    let linear = flow.is_linear(&requests);
    super::store::save_flow(root, path, (!linear).then_some(&flow))
}

/// Étape ajoutée et son identifiant.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StepAdded {
    pub step: String,
    /// Requête créée pour l'étape (requête, attente), relative au projet.
    pub request: Option<String>,
}

/// Nom d'une requête créée pour une étape.
fn request_name(kind: StepKind, name: Option<&str>) -> String {
    match name.map(str::trim).filter(|n| !n.is_empty()) {
        Some(name) => name.to_owned(),
        None if kind == StepKind::Wait => "Requête de l'attente".to_owned(),
        None => "Nouvelle requête".to_owned(),
    }
}

/// Requête neuve au nom libre dans `folder`.
fn create_free_request(
    root: &Path,
    folder: &str,
    base: &str,
    protocol: Protocol,
) -> Result<String, CommandError> {
    let mut name = base.to_owned();
    let mut n = 2;
    loop {
        match tree::create_request_as(root, folder, Some(&name), protocol) {
            Ok(path) => return Ok(path),
            Err(error) if error.kind == CommandErrorKind::NameTaken && n < 100 => {
                name = format!("{base} {n}");
                n += 1;
            }
            Err(error) => return Err(error),
        }
    }
}

/// Ajoute une étape de nature `kind` au test `path` (4.3-e, 4.3-b bis) : une requête ou une
/// attente reçoit sa requête neuve dans le dossier ; le lien choisi est reconnecté (R3).
pub fn add(
    root: &Path,
    path: &str,
    kind: StepKind,
    placement: &Placement,
    name: Option<&str>,
) -> Result<StepAdded, CommandError> {
    add_as(root, path, kind, placement, name, Protocol::Http)
}

/// [`add`] dont la requête neuve est du protocole `protocol` (V5 : « + Étape › SOAP », 4.3-f).
pub fn add_as(
    root: &Path,
    path: &str,
    kind: StepKind,
    placement: &Placement,
    name: Option<&str>,
    protocol: Protocol,
) -> Result<StepAdded, CommandError> {
    let mut flow = read_flow(root, path)?;
    let request = match kind {
        StepKind::Request | StepKind::Wait => {
            let protocol = if kind == StepKind::Request {
                protocol
            } else {
                Protocol::Http
            };
            Some(create_free_request(
                root,
                path,
                &request_name(kind, name),
                protocol,
            )?)
        }
        _ => None,
    };
    let file = request
        .as_deref()
        .map(|p| p.rsplit('/').next().unwrap_or(p).to_owned());
    let mut step = new_step(&flow, kind, file);
    if kind == StepKind::Wait
        && let Some(name) = name.map(str::trim).filter(|n| !n.is_empty())
    {
        step.name = name.to_owned();
    }
    let id = step.id.clone();
    insert(&mut flow, step, placement);
    save(root, path, &flow)?;
    Ok(StepAdded { step: id, request })
}

/// Ajoute au test `path` une étape qui joue `target` (`docs/plan-glisser-partout.md`, GP5) : un test
/// du référentiel, ou un template avec les défauts de ses paramètres. Sans nom à elle, l'étape prend
/// celui de ce qu'elle joue.
pub fn add_call(
    root: &Path,
    path: &str,
    target: &str,
    placement: &Placement,
) -> Result<StepAdded, CommandError> {
    let missing = |message: &str| CommandError::new(CommandErrorKind::NotFound, message);
    let template = target.starts_with(&format!("{}/", tree::TEMPLATES_DIR));
    // Un test ne se joue pas lui-même, ni un template depuis un de ses propres tests.
    if path == target || path.starts_with(&format!("{target}/")) {
        return Err(invalid(
            if template {
                "Un template ne se joue pas lui-même."
            } else {
                "Un test ne se joue pas lui-même."
            }
            .to_owned(),
        ));
    }
    let mut flow = read_flow(root, path)?;
    let mut step = if template {
        crate::template::read(root, target)?;
        new_step(&flow, StepKind::Template, None)
    } else {
        let found = crate::template::node(root, target);
        if !matches!(found, Some(TreeNode::Folder { test: true, .. })) {
            return Err(missing(
                "Ce test n'existe plus, ou ce dossier n'est pas un test.",
            ));
        }
        new_step(&flow, StepKind::Test, None)
    };
    step.name.clear();
    match &mut step.action {
        Action::Test { test } => target.clone_into(test),
        Action::Template { template, .. } => target.clone_into(template),
        _ => {}
    }
    let id = step.id.clone();
    insert(&mut flow, step, placement);
    save(root, path, &flow)?;
    Ok(StepAdded {
        step: id,
        request: None,
    })
}

/// Donne à l'étape requête `id` du test `path` la requête de l'opération `operation` du contrat
/// `contract` (4.3-b quater) : méthode, adresse, paramètres, corps et assertion d'exemple, sans
/// lien au contrat (une étape n'est jamais liée). Le fichier et son rang restent ceux de
/// l'étape ; `environment` reçoit `baseUrl` si elle y est vide.
pub fn from_operation(
    root: &Path,
    path: &str,
    id: &str,
    contract: &str,
    operation: &str,
    environment: Option<&str>,
) -> Result<(), CommandError> {
    let file_name = read_flow(root, path)?
        .steps
        .iter()
        .find(|s| s.id == id)
        .and_then(|s| match &s.action {
            Action::Request { file } => Some(file.clone()),
            _ => None,
        })
        .ok_or_else(|| {
            CommandError::new(
                CommandErrorKind::NotFound,
                "Cette étape n'est plus une requête du test.",
            )
        })?;
    let parsed = crate::contract::file::read(root, contract)?;
    let found = parsed.operation(operation).ok_or_else(|| {
        CommandError::new(
            CommandErrorKind::NotFound,
            format!("L'opération {operation} n'est plus dans le contrat."),
        )
    })?;
    let mut request = crate::contract::generate::request_for(&parsed, found, contract)
        .map_err(|reason| invalid(format!("L'opération {operation} : {reason}.")))?;
    request.contract = None;
    let full = tree::resolve(root, &format!("{path}/{file_name}"))?;
    let current = file::read(&full)?;
    request.seq = current.seq;
    if let Some(dir) = full.parent() {
        let base = request.name.clone();
        let mut n = 2;
        while tree::request_name_taken(dir, &request.name, Some(&full)) {
            request.name = format!("{base} ({n})");
            n += 1;
        }
    }
    file::write(&full, &request)?;
    // V5 : une opération WSDL fait de l'étape une étape SOAP ; une opération REST la rend HTTP.
    crate::soap::store::save(root, &format!("{path}/{file_name}"), &request)?;
    if let Some(name) = environment {
        crate::contract::file::fill_base_url(root, name, &parsed);
    }
    Ok(())
}

/// Retire l'étape `id` du test `path` (« Supprimer l'étape », « Annuler l'insertion », 4.3-b
/// quater) : ses renvois passent à sa suite (R3) ; sa requête va à la corbeille. Rend cette requête
/// et de quoi remettre l'étape à sa place (« Annuler »), sans toucher à ce qui a changé depuis.
pub fn remove_step(
    root: &Path,
    path: &str,
    id: &str,
) -> Result<(Option<String>, Undo), CommandError> {
    remove_step_with(root, path, id, false)
}

/// [`remove_step`], la requête supprimée sans corbeille si `permanent` (tests).
pub(crate) fn remove_step_with(
    root: &Path,
    path: &str,
    id: &str,
    permanent: bool,
) -> Result<(Option<String>, Undo), CommandError> {
    let mut flow = read_flow(root, path)?;
    let Some(step) = flow.steps.iter().find(|s| s.id == id).cloned() else {
        return Err(CommandError::new(
            CommandErrorKind::NotFound,
            "Cette étape n'existe plus.",
        ));
    };
    let mut undo = Undo::default();
    undo.flows(root, &[path]);
    remove(&mut flow, id);
    save_with(root, path, &flow, &mut undo)?;
    let mut removed = None;
    if let Some(file) = step.file() {
        let request = format!("{path}/{file}");
        let full = tree::resolve(root, &request).ok().filter(|p| p.is_file());
        if let Some(full) = full {
            let text = fs::read_to_string(&full).ok();
            if let Err(error) = tree::delete(root, &request, permanent) {
                // La requête reste : l'étape aussi.
                let _ = undo.apply();
                return Err(error);
            }
            if let Some(text) = text {
                undo.restored(full, text);
            }
            removed = Some(request);
        }
    }
    undo.seal();
    Ok((removed, undo))
}

/// Retire l'étape `id` de la phase `phase` du dossier `path` ; sa requête va à la corbeille.
pub fn remove_hook(
    root: &Path,
    path: &str,
    phase: HookPhase,
    id: &str,
) -> Result<HooksView, CommandError> {
    let mut hooks = Extensions::read(root).hooks(path);
    let steps = hooks.phase_mut(phase);
    let Some(at) = steps.iter().position(|s| s.id == id) else {
        return Err(CommandError::new(
            CommandErrorKind::NotFound,
            "Cette étape n'existe plus.",
        ));
    };
    let step = steps.remove(at);
    let view = save_hooks(root, path, &hooks)?;
    if let Some(file) = step.file() {
        let request = format!("{path}/{file}");
        if tree::resolve(root, &request).is_ok_and(|p| p.is_file()) {
            tree::delete(root, &request, false)?;
        }
    }
    Ok(HooksView {
        requests: view
            .requests
            .into_iter()
            .filter(|r| Some(r.file.as_str()) != step.file())
            .collect(),
        ..view
    })
}

/// Avant / Après d'un dossier, pour sa vue (4.7-c).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct HooksView {
    pub folder: String,
    pub hooks: FolderHooks,
    /// Requêtes jouées par les étapes (rangées dans le dossier, absentes de l'arborescence).
    pub requests: Vec<tree::StepView>,
}

/// Avant / Après du dossier `path` (4.7-c).
pub fn hooks_view(root: &Path, path: &str) -> HooksView {
    let hooks = Extensions::read(root).hooks(path);
    let requests = hooks
        .steps()
        .filter_map(|(_, step)| step.file().map(str::to_owned))
        .map(|file| tree::step_view(root, &format!("{path}/{file}"), &file))
        .collect();
    HooksView {
        folder: path.to_owned(),
        hooks,
        requests,
    }
}

/// Enregistre les Avant / Après du dossier `path` : chaque étape vérifiée comme dans un test.
pub fn save_hooks(root: &Path, path: &str, hooks: &FolderHooks) -> Result<HooksView, CommandError> {
    let dir = tree::resolve(root, path)?;
    if !dir.is_dir() {
        return Err(CommandError::new(
            CommandErrorKind::NotFound,
            "Ce dossier n'existe plus.",
        ));
    }
    for phase in HookPhase::ALL {
        let steps = hooks.phase(phase);
        let files: Vec<String> = steps
            .iter()
            .filter_map(|s| s.file().map(str::to_owned))
            .filter(|f| dir.join(f).is_file())
            .collect();
        let flow = Flow {
            on_failure: Default::default(),
            steps: steps
                .iter()
                .cloned()
                .map(|mut s| {
                    s.next = None;
                    s
                })
                .collect(),
        };
        super::reconcile::validate(&flow, &files)
            .map_err(|reason| invalid(format!("{} : {reason}", phase.label())))?;
    }
    let mut clean = hooks.clone();
    for phase in HookPhase::ALL {
        for step in clean.phase_mut(phase) {
            step.next = None;
            step.on_failure = None;
        }
    }
    super::store::save_hooks(root, path, &clean)?;
    Ok(hooks_view(root, path))
}

/// Ajoute une étape de nature `kind` à la phase `phase` du dossier `path` (« + Étape », 4.7-c).
pub fn add_hook(
    root: &Path,
    path: &str,
    phase: HookPhase,
    kind: StepKind,
    name: Option<&str>,
) -> Result<HooksView, CommandError> {
    let mut hooks = Extensions::read(root).hooks(path);
    let request = match kind {
        StepKind::Request | StepKind::Wait => Some(create_free_request(
            root,
            path,
            &request_name(kind, name),
            Protocol::Http,
        )?),
        _ => None,
    };
    let file = request
        .as_deref()
        .map(|p| p.rsplit('/').next().unwrap_or(p).to_owned());
    let taken: Vec<String> = hooks.steps().map(|(_, s)| s.id.clone()).collect();
    let probe = Flow {
        on_failure: Default::default(),
        steps: hooks.steps().map(|(_, s)| s.clone()).collect(),
    };
    let mut step = new_step(&probe, kind, file);
    let mut n = 1;
    while taken.contains(&step.id) {
        step.id = format!("h{n}");
        n += 1;
    }
    hooks.phase_mut(phase).push(step);
    save_hooks(root, path, &hooks)
}

/// Origine d'une propriété (4.8-a).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum PropertyOrigin {
    /// « défini ici ».
    Here,
    /// « hérité de commandes ».
    Folder { folder: String },
    /// Variable de la collection.
    Project,
    /// « environnement Recette fonctionnelle ».
    Environment { name: String },
}

/// Propriété d'un dossier, avec son origine (4.8-a).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct FolderProperty {
    pub name: String,
    pub value: String,
    pub origin: PropertyOrigin,
}

/// Propriétés du dossier `path` (4.8-a) : définies ici, puis héritées (du dossier le plus proche
/// à la collection), puis les variables de l'environnement `environment` que lisent ses requêtes.
pub fn properties(
    root: &Path,
    path: &str,
    environment: &str,
    environment_values: &BTreeMap<String, String>,
) -> Vec<FolderProperty> {
    let mut out: Vec<FolderProperty> = Vec::new();
    for variable in crate::request::inherit::folder_variables(root, path) {
        let origin = if variable.folder == path {
            PropertyOrigin::Here
        } else if variable.folder.is_empty() {
            PropertyOrigin::Project
        } else {
            PropertyOrigin::Folder {
                folder: variable.folder.clone(),
            }
        };
        out.push(FolderProperty {
            name: variable.name,
            value: variable.value,
            origin,
        });
    }
    // Variables de l'environnement lues par les requêtes du dossier.
    let mut used = std::collections::BTreeSet::new();
    if let Some(node) = crate::template::node(root, path) {
        let mut paths = Vec::new();
        fn walk(nodes: &[TreeNode], out: &mut Vec<String>) {
            for node in nodes {
                match node {
                    TreeNode::Folder { children, .. } => walk(children, out),
                    TreeNode::Request { path, .. } => out.push(path.clone()),
                }
            }
        }
        walk(std::slice::from_ref(&node), &mut paths);
        for request_path in paths {
            if let Ok(request) = tree::resolve(root, &request_path).and_then(|p| file::read(&p)) {
                used.extend(used_names(&request));
            }
        }
    }
    for name in used {
        if out.iter().any(|p| p.name == name) {
            continue;
        }
        if let Some(value) = environment_values.get(&name) {
            out.push(FolderProperty {
                name,
                value: value.clone(),
                origin: PropertyOrigin::Environment {
                    name: environment.to_owned(),
                },
            });
        }
    }
    out
}
