//! Agent (`docs/plan-v9.md`, lot A : AG1 à AG4 ; R1 à R3 ; écrans 4.10-a à 4.10-e). La clé de
//! l'API va au coffre (`agent::KEY_NAME`) ; sans coffre, elle est gardée pour la session et
//! l'interface le dit. Une génération reste en mémoire jusqu'à « Créer » (Q3).

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{AppHandle, Manager, State, WebviewWindow};
use uuid::Uuid;

use crate::agent::analyze::{self, Analysis};
use crate::agent::client::{self, Ask};
use crate::agent::generate::{self, Generation, GenerationSource};
use crate::agent::prefs::{self, AgentPrefs, MODELS};
use crate::agent::prompt::{self, CriterionContext, OperationContext};
use crate::agent::{self as core_agent, KEY_NAME};
use crate::contract::{file as contract_file, parse};
use crate::error::{CommandError, CommandErrorKind};
use crate::history;
use crate::recette::{req_files, store};
use crate::results::{RequestResult, ResultBook};
use crate::secrets::{SecretStore, SystemSecretStore};
use crate::state::AppState;
use crate::tree::undo::{Undo, UndoBook};
use crate::windows::{self, ProjectScope};
use crate::workbench::Workbench;

/// État de l'agent pour la session : clé sans coffre, générations, annulations.
#[derive(Default)]
pub struct AgentState {
    key: Mutex<Option<String>>,
    generations: Mutex<HashMap<Uuid, Generation>>,
    undo: Mutex<UndoBook<(Uuid, Undo)>>,
}

/// Où est la clé de l'API.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(rename = "AgentKeyPlace"))]
#[serde(rename_all = "camelCase")]
pub enum KeyPlace {
    Vault,
    Session,
    Missing,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AgentModel {
    pub id: String,
    pub label: String,
}

/// Préférences › Agent (4.10-e).
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AgentView {
    pub prefs: AgentPrefs,
    pub models: Vec<AgentModel>,
    pub model_label: String,
    pub key: KeyPlace,
    /// « sk-ant-…a1b2 », jamais la clé.
    pub key_hint: String,
}

/// Tests créés depuis une génération, et le jeton de « Annuler ».
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AgentCreated {
    pub tests: Vec<String>,
    pub folder: String,
    pub token: Uuid,
}

fn unavailable() -> CommandError {
    CommandError::new(CommandErrorKind::Io, "Agent indisponible.")
}

fn key_of(state: &AgentState) -> (Option<String>, KeyPlace) {
    if let Some(key) = state.key.lock().ok().and_then(|k| k.clone()) {
        return (Some(key), KeyPlace::Session);
    }
    match SystemSecretStore.get(KEY_NAME) {
        Ok(Some(key)) if !key.is_empty() => (Some(key), KeyPlace::Vault),
        _ => (None, KeyPlace::Missing),
    }
}

fn hint(key: &str) -> String {
    let tail: String = key
        .chars()
        .rev()
        .take(4)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    let head: String = key.chars().take(7).collect();
    format!("{head}…{tail}")
}

fn view(state: &AgentState, prefs: AgentPrefs) -> AgentView {
    let (key, place) = key_of(state);
    AgentView {
        model_label: prefs.model_label(),
        prefs,
        models: MODELS
            .iter()
            .map(|(id, label)| AgentModel {
                id: (*id).to_owned(),
                label: (*label).to_owned(),
            })
            .collect(),
        key: place,
        key_hint: key.as_deref().map(hint).unwrap_or_default(),
    }
}

fn required_key(state: &AgentState) -> Result<String, CommandError> {
    key_of(state).0.ok_or_else(|| {
        CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Ajoutez d'abord la clé de l'API Anthropic dans Préférences › Agent.",
        )
    })
}

/// Préférences › Agent (4.10-e).
#[tauri::command]
pub fn agent_load(state: State<'_, AppState>, agent: State<'_, AgentState>) -> AgentView {
    view(&agent, prefs::load(state.data_dir()))
}

/// Enregistre modèle et effort ; une clé saisie va au coffre (sinon pour la session).
#[tauri::command]
pub fn agent_save(
    state: State<'_, AppState>,
    agent: State<'_, AgentState>,
    prefs: AgentPrefs,
    key: Option<String>,
) -> Result<AgentView, CommandError> {
    let prefs = prefs.checked()?;
    prefs::save(state.data_dir(), &prefs)?;
    if let Some(key) = key.map(|k| k.trim().to_owned()).filter(|k| !k.is_empty()) {
        if SystemSecretStore.set(KEY_NAME, &key).is_err() {
            *agent.key.lock().map_err(|_| unavailable())? = Some(key);
        } else if let Ok(mut session) = agent.key.lock() {
            *session = None;
        }
    }
    Ok(view(&agent, prefs))
}

/// « Oublier la clé » : retirée du coffre et de la session.
#[tauri::command]
pub fn agent_forget_key(
    state: State<'_, AppState>,
    agent: State<'_, AgentState>,
) -> Result<AgentView, CommandError> {
    let _ = SystemSecretStore.delete(KEY_NAME);
    *agent.key.lock().map_err(|_| unavailable())? = None;
    Ok(view(&agent, prefs::load(state.data_dir())))
}

/// « Vérifier la clé » (4.10-e) : la clé saisie, sinon celle gardée.
#[tauri::command]
pub async fn agent_check(app: AppHandle, key: Option<String>) -> Result<(), CommandError> {
    let agent = app.state::<AgentState>();
    let key = match key.map(|k| k.trim().to_owned()).filter(|k| !k.is_empty()) {
        Some(k) => k,
        None => required_key(&agent)?,
    };
    let network = app.state::<Arc<Workbench>>().network().clone();
    client::check(&network, &core_agent::base_url(), &key).await
}

/// Noms des variables des environnements du projet, jamais leurs valeurs (R1).
fn variable_names(root: &std::path::Path) -> Vec<String> {
    let mut names: Vec<String> = crate::environment::list(root)
        .into_iter()
        .flat_map(|env| {
            env.variables
                .into_iter()
                .map(|v| v.name)
                .chain(env.locals)
                .collect::<Vec<_>>()
        })
        .collect();
    names.sort();
    names.dedup();
    names
}

async fn ask(
    app: &AppHandle,
    system: String,
    user: String,
    schema: serde_json::Value,
) -> Result<(serde_json::Value, String), CommandError> {
    let agent = app.state::<AgentState>();
    let key = required_key(&agent)?;
    let prefs = prefs::load(app.state::<AppState>().data_dir());
    let network = app.state::<Arc<Workbench>>().network().clone();
    let value = client::ask(
        &network,
        &core_agent::base_url(),
        &key,
        &prefs,
        &Ask {
            system,
            user,
            schema,
        },
    )
    .await?;
    Ok((value, prefs.model_label()))
}

fn keep(app: &AppHandle, generation: Generation) -> Result<Generation, CommandError> {
    let agent = app.state::<AgentState>();
    let mut all = agent.generations.lock().map_err(|_| unavailable())?;
    if all.len() >= 20 {
        all.clear();
    }
    all.insert(generation.id, generation.clone());
    Ok(generation)
}

/// AG1 (4.10-a, 4.10-b) : propositions pour les opérations cochées d'un contrat.
#[tauri::command]
pub async fn agent_generate_contract(
    app: AppHandle,
    project: Uuid,
    contract: String,
    operations: Vec<String>,
) -> Result<Generation, CommandError> {
    let ctx = app.state::<AppState>().project_ctx(project)?;
    let parsed = contract_file::read(&ctx.root, &contract)?;
    let chosen: Vec<&parse::Operation> = parsed
        .operations
        .iter()
        .filter(|o| operations.contains(&o.key))
        .collect();
    if chosen.is_empty() {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Cochez au moins une opération.",
        ));
    }
    let context: Vec<OperationContext> = chosen
        .iter()
        .map(|o| prompt::operation_context(&parsed, o))
        .collect();
    let user = prompt::contract_request(&parsed.title, &context, &variable_names(&ctx.root));
    let (reply, model) = ask(
        &app,
        prompt::generate_system(),
        user,
        prompt::generate_schema(),
    )
    .await?;
    let proposals = generate::read(&reply)?;
    let ops: Vec<(String, String)> = chosen
        .iter()
        .map(|o| (o.key.clone(), o.summary.clone().unwrap_or_default()))
        .collect();
    let groups = generate::by_operation(&proposals, &ops);
    keep(
        &app,
        Generation {
            id: Uuid::new_v4(),
            project,
            source: GenerationSource::Contract {
                path: contract,
                title: parsed.title.clone(),
            },
            folder: generate::folder_for_contract(&parsed.title),
            proposals,
            groups,
            model,
        },
    )
}

/// Opérations des contrats du projet qui servent les endpoints d'une exigence.
fn endpoint_operations(root: &std::path::Path, endpoints: &[String]) -> Vec<OperationContext> {
    let mut out = Vec::new();
    for summary in contract_file::list(root) {
        let Ok(contract) = contract_file::read(root, &summary.path) else {
            continue;
        };
        for op in &contract.operations {
            let hit = endpoints.iter().any(|e| {
                e.split_once(' ')
                    .is_some_and(|(m, p)| generate::matches_operation(m, p.trim(), &op.key))
            });
            if hit && !out.iter().any(|o: &OperationContext| o.key == op.key) {
                out.push(prompt::operation_context(&contract, op));
            }
        }
    }
    out
}

/// AG2 (4.10-c) : propositions pour les critères d'une exigence.
#[tauri::command]
pub async fn agent_generate_requirement(
    app: AppHandle,
    project: Uuid,
    id: String,
) -> Result<Generation, CommandError> {
    let ctx = app.state::<AppState>().project_ctx(project)?;
    let requirement = req_files::find(&ctx.root, &id)?.requirement;
    if requirement.criteria.is_empty() {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!("{id} n'a pas de critère d'acceptation : rien à couvrir."),
        ));
    }
    let products = store::read(&ctx.root).unwrap_or_default();
    let folder = crate::recette::req_links::propose_test(&ctx.root, &products, &id, None)
        .map(|p| p.folder)
        .unwrap_or_default();
    let criteria: Vec<CriterionContext> = requirement
        .criteria
        .iter()
        .map(|c| CriterionContext {
            id: c.id.clone(),
            text: c.text.clone(),
        })
        .collect();
    let operations = endpoint_operations(&ctx.root, &requirement.endpoints);
    let user = prompt::requirement_request(
        &requirement.id,
        &requirement.title,
        &requirement.description,
        &criteria,
        &operations,
        &variable_names(&ctx.root),
    );
    let (reply, model) = ask(
        &app,
        prompt::generate_system(),
        user,
        prompt::generate_schema(),
    )
    .await?;
    let proposals = generate::read(&reply)?;
    let list: Vec<(String, String)> = criteria.into_iter().map(|c| (c.id, c.text)).collect();
    let groups = generate::by_criterion(&proposals, &list);
    keep(
        &app,
        Generation {
            id: Uuid::new_v4(),
            project,
            source: GenerationSource::Requirement {
                id: requirement.id.clone(),
                title: requirement.title.clone(),
            },
            folder: if folder.is_empty() {
                "Exigences".to_owned()
            } else {
                folder
            },
            proposals,
            groups,
            model,
        },
    )
}

/// Une génération gardée (onglet des propositions rouvert).
#[tauri::command]
pub fn agent_generation(
    agent: State<'_, AgentState>,
    id: Uuid,
) -> Result<Generation, CommandError> {
    agent
        .generations
        .lock()
        .map_err(|_| unavailable())?
        .get(&id)
        .cloned()
        .ok_or_else(|| {
            CommandError::new(
                CommandErrorKind::NotFound,
                "Ces propositions ne sont plus gardées : générez de nouveau.",
            )
        })
}

/// « Créer N tests » (R2) : écrit les propositions cochées ; « Annuler » les retire.
#[tauri::command]
pub fn agent_create(
    window: WebviewWindow,
    state: State<'_, AppState>,
    agent: State<'_, AgentState>,
    project: Uuid,
    generation: Uuid,
    chosen: Vec<String>,
) -> Result<AgentCreated, CommandError> {
    let ctx = state.project_ctx(project)?;
    let found = agent_generation(agent.clone(), generation)?;
    if found.project != project {
        return Err(CommandError::new(
            CommandErrorKind::NotFound,
            "Ces propositions sont celles d'un autre projet.",
        ));
    }
    let products = store::read(&ctx.root).unwrap_or_default();
    let requirement = match &found.source {
        GenerationSource::Requirement { id, .. } => Some((
            id.clone(),
            req_files::find(&ctx.root, id)?.requirement.since,
        )),
        GenerationSource::Contract { .. } => None,
    };
    let mut undo = Undo::default();
    let created = generate::create(
        &ctx.root,
        &found,
        &chosen,
        requirement.as_ref().map(|(i, s)| (i.as_str(), s.as_str())),
        &products,
        &mut undo,
    );
    let created = match created {
        Ok(c) => c,
        Err(e) => {
            let _ = undo.apply();
            return Err(e);
        }
    };
    let token = agent
        .undo
        .lock()
        .map_err(|_| unavailable())?
        .push((project, undo));
    windows::project_changed(
        window.app_handle(),
        window.label(),
        project,
        ProjectScope::Tree,
        None,
    );
    if requirement.is_some() {
        windows::project_changed(
            window.app_handle(),
            window.label(),
            project,
            ProjectScope::Recette,
            None,
        );
    }
    Ok(AgentCreated {
        tests: created.into_iter().map(|c| c.folder).collect(),
        folder: found.folder,
        token,
    })
}

/// « Annuler » de la création.
#[tauri::command]
pub fn agent_create_undo(
    window: WebviewWindow,
    agent: State<'_, AgentState>,
    project: Uuid,
    token: Uuid,
) -> Result<(), CommandError> {
    let entry = agent.undo.lock().map_err(|_| unavailable())?.take(token);
    let Some((owner, undo)) = entry.filter(|(owner, _)| *owner == project) else {
        return Err(CommandError::new(
            CommandErrorKind::UndoExpired,
            "Cette création ne peut plus être annulée.",
        ));
    };
    undo.apply()?;
    windows::project_changed(
        window.app_handle(),
        window.label(),
        owner,
        ProjectScope::Tree,
        None,
    );
    windows::project_changed(
        window.app_handle(),
        window.label(),
        owner,
        ProjectScope::Recette,
        None,
    );
    Ok(())
}

fn last_result(app: &AppHandle, project: Uuid, path: &str) -> Result<RequestResult, CommandError> {
    let results = app.state::<Mutex<ResultBook>>();
    let book = results
        .lock()
        .map_err(|_| CommandError::new(CommandErrorKind::Io, "Résultats indisponibles."))?;
    book.get(project, path).cloned().ok_or_else(|| {
        CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Jouez d'abord l'étape : l'analyse part d'un résultat en échec.",
        )
    })
}

/// Opération du contrat que vise la requête : son lien, sinon la méthode et le chemin envoyés.
fn operation_for(root: &std::path::Path, result: &RequestResult) -> Option<OperationContext> {
    let request = result.request.as_ref();
    if let Some(link) = request.and_then(|r| r.contract.as_ref()) {
        let contract = contract_file::read(root, &link.file).ok()?;
        let op = contract.operation(&link.operation)?;
        return Some(prompt::operation_context(&contract, op));
    }
    let sent = result.outcome.as_ref()?.sent.as_ref()?;
    let after = sent
        .url
        .split_once("://")
        .map_or(sent.url.as_str(), |(_, rest)| rest);
    let path = after.find('/').map_or("/", |i| &after[i..]);
    let path = path.split(['?', '#']).next().unwrap_or("/");
    endpoint_operations(root, &[format!("{} {path}", sent.method)])
        .into_iter()
        .next()
}

/// AG3 (4.10-d) : analyse de l'échec de la dernière exécution de `path`.
#[tauri::command]
pub async fn agent_analyze(
    app: AppHandle,
    project: Uuid,
    path: String,
) -> Result<Analysis, CommandError> {
    let ctx = app.state::<AppState>().project_ctx(project)?;
    let result = last_result(&app, project, &path)?;
    let name = result
        .request
        .as_ref()
        .map_or_else(|| path.clone(), |r| r.name.clone());
    let operation = operation_for(&ctx.root, &result);
    let entries = history::entries(&ctx.data_dir, project, &path);
    let user = analyze::context(&result, &name, operation.as_ref(), &entries)?;
    let (reply, model) = ask(
        &app,
        prompt::analyze_system(),
        user,
        prompt::analyze_schema(),
    )
    .await?;
    analyze::read(
        &reply,
        &path,
        analyze::history_line(&entries),
        analyze::sent_summary(operation.is_some()),
        model,
    )
}

/// « C'est le test : … » (4.10-d) : écrit l'assertion corrigée dans la requête ; toutes les
/// fenêtres relisent la requête (origine vide), l'éditeur ouvert compris.
#[tauri::command]
pub fn agent_fix_assertion(
    window: WebviewWindow,
    state: State<'_, AppState>,
    project: Uuid,
    path: String,
    assertion: generate::ProposedAssertion,
) -> Result<bool, CommandError> {
    let ctx = state.project_ctx(project)?;
    let file_path = crate::tree::resolve(&ctx.root, &path)?;
    let mut request = crate::request::file::read(&file_path)?;
    let changed = generate::fix_assertion(&mut request, &assertion)?;
    if changed {
        crate::request::file::write(&file_path, &request)?;
        windows::project_changed(
            window.app_handle(),
            "",
            project,
            ProjectScope::Request,
            Some(&path),
        );
    }
    Ok(changed)
}
