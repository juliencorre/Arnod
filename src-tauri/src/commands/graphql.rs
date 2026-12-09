//! Domaine « GraphQL » (`docs/plan-v3.md`, lot A, R5 et R6, écran 4.5-a) : schéma lu par
//! introspection, gardé sur le poste, et propositions à la saisie de la requête.

use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::State;
use uuid::Uuid;

use crate::error::CommandError;
use crate::graphql::{self, GraphqlSchema, GraphqlSuggestion};
use crate::request::inherit;
use crate::request::model::{GraphqlBody, Request};
use crate::state::AppState;
use crate::workbench::Workbench;

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

/// Requête d'introspection tirée de la requête de l'éditeur : même adresse, en-têtes et
/// authentification, sans assertion ni script (R6).
pub fn introspection_of(request: &Request) -> Request {
    let mut probe = request.clone();
    probe.graphql = GraphqlBody {
        query: graphql::INTROSPECTION.to_owned(),
        variables: String::new(),
    };
    probe.assertions.clear();
    probe.extractions.clear();
    probe.scripts = Default::default();
    probe
}

/// « Lire le schéma » : envoie l'introspection, résume la réponse et la garde sur le poste
/// (dossier de données du projet), sous l'adresse écrite de la requête.
#[tauri::command]
pub async fn graphql_introspect(
    state: State<'_, AppState>,
    bench: State<'_, Arc<Workbench>>,
    project: Uuid,
    environment: String,
    path: Option<String>,
    request: Request,
) -> Result<GraphqlSchema, CommandError> {
    let ctx = state.project_ctx(project)?;
    let mut probe = introspection_of(&request);
    probe.inherited = path
        .as_deref()
        .map(|path| inherit::resolve(&ctx.root, path))
        .unwrap_or_default();
    // L'introspection ne modifie rien : pas de confirmation d'environnement protégé.
    let outcome = bench
        .send(&ctx, Uuid::new_v4(), &environment, probe, true)
        .await?;
    let schema = graphql::summarize(&request.url, &outcome.response.body, now())?;
    let dir = crate::local::project_dir(state.data_dir(), project);
    graphql::save(&dir, &schema)?;
    Ok(schema)
}

/// Schéma gardé pour l'adresse écrite d'une requête, s'il y en a un.
#[tauri::command]
pub fn graphql_schema(
    state: State<'_, AppState>,
    project: Uuid,
    url: String,
) -> Option<GraphqlSchema> {
    graphql::load(&crate::local::project_dir(state.data_dir(), project), &url)
}

/// Propositions au curseur (`cursor` en caractères), d'après le schéma gardé.
#[tauri::command]
pub fn graphql_suggest(
    state: State<'_, AppState>,
    project: Uuid,
    url: String,
    query: String,
    cursor: usize,
) -> Vec<GraphqlSuggestion> {
    graphql::load(&crate::local::project_dir(state.data_dir(), project), &url)
        .map(|schema| graphql::suggest(&schema, &query, cursor))
        .unwrap_or_default()
}
