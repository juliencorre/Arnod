//! Exécution des contrôles de sécurité par l'établi (`docs/plan-v9.md`, SE1, SE2 ; R5, R6).
//! Chaque contrôle est une requête tirée de l'opération du contrat, modifiée selon sa nature,
//! envoyée dans l'environnement choisi ; sa réponse est lue par `judge` (pur).

use std::time::Instant;

use serde_json::Value;
use uuid::Uuid;

use super::{
    BAD_TOKEN, CheckKind, Exchange, Mark, PAYLOADS, Played, Probe, Report, Seen, Verdict, judge,
    path_params, plan, results, save,
};
use crate::contract::file as contract_file;
use crate::contract::generate as contract_generate;
use crate::contract::parse::{Contract, Operation, SpecKind};
use crate::error::{CommandError, CommandErrorKind};
use crate::request::inherit;
use crate::request::model::{Auth, AuthKind, Inherited, Method, ParamKind, Request};
use crate::workbench::{ProjectCtx, SendOutcome, Workbench, now_ms};

/// Chemin fictif à la racine du projet : la requête d'un contrôle hérite de la collection.
const AT_ROOT: &str = "securite.yml";

/// Taille montrée du corps d'une réponse dans l'échange.
const SHOWN_BODY: usize = 800;

fn refused(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

/// Contrôles proposés pour le contrat `path` (SE1) : l'authentification du projet compte
/// quand le contrat ne dit rien.
pub fn probes(ctx: &ProjectCtx, path: &str) -> Result<(Contract, Vec<Probe>), CommandError> {
    let contract = contract_file::read(&ctx.root, path)?;
    if contract.kind == SpecKind::Wsdl {
        return Err(refused(
            "Les contrôles de sécurité portent sur un contrat OpenAPI ou Swagger.",
        ));
    }
    let project_auth = inherit::resolve(&ctx.root, AT_ROOT).auth.is_some();
    let probes = plan(&contract, project_auth);
    Ok((contract, probes))
}

/// Requête de base d'une opération : celle que crée le contrat, sans assertion ni lien,
/// adresse du serveur du contrat si l'environnement n'a pas de `baseUrl`.
fn base_request(
    contract: &Contract,
    operation: &Operation,
    inherited: &Inherited,
    base_url: Option<&str>,
) -> Result<Request, CommandError> {
    let mut request = contract_generate::request_for(contract, operation, "")
        .map_err(|reason| refused(format!("{} : {reason}", operation.key)))?;
    request.assertions.clear();
    request.contract = None;
    request.examples.clear();
    request.inherited = inherited.clone();
    if inherited.auth.is_some() {
        request.auth = Auth {
            kind: AuthKind::Inherit,
            ..Auth::default()
        };
    }
    if let Some(base) = base_url {
        request.url = request
            .url
            .replace("{{baseUrl}}", base.trim_end_matches('/'));
    }
    Ok(request)
}

/// Chemin et requête de l'adresse envoyée, sans l'origine.
fn path_of(url: &str) -> &str {
    url.find("://")
        .and_then(|i| url[i + 3..].find('/').map(|j| &url[i + 3 + j..]))
        .unwrap_or(url)
}

fn exchange_of(kind: CheckKind, probe: &Probe, outcome: &SendOutcome) -> Exchange {
    let mut request = String::new();
    if let Some(sent) = &outcome.sent {
        request.push_str(&format!("{} {}", sent.method, path_of(&sent.url)));
        for (name, value) in &sent.headers {
            request.push_str(&format!("\n{name}: {value}"));
        }
        let has_auth = sent
            .headers
            .iter()
            .any(|(n, _)| n.eq_ignore_ascii_case("authorization"));
        if kind == CheckKind::NoAuth && !has_auth {
            request.push_str("\n(aucun en-tête Authorization)");
        }
        if let Some(body) = sent.body.as_deref().filter(|b| !b.is_empty()) {
            request.push_str(&format!("\n\n{body}"));
        }
    }
    let response = &outcome.response;
    let mut text = format!("HTTP/1.1 {} {}", response.status, response.status_text);
    for (name, value) in &response.headers {
        if kind == CheckKind::Headers || name.eq_ignore_ascii_case("content-type") {
            text.push_str(&format!("\n{name}: {value}"));
        }
    }
    if !response.body.is_empty() {
        let body: String = response.body.chars().take(SHOWN_BODY).collect();
        let cut = if response.body.chars().count() > SHOWN_BODY {
            "…"
        } else {
            ""
        };
        text.push_str(&format!("\n\n{body}{cut}"));
    }
    let title = match &probe.field {
        Some(field) => format!(
            "{} · {} · {}",
            kind.label(),
            probe.operation,
            super::field_name(field)
        ),
        None => format!("{} · {}", kind.label(), probe.operation),
    };
    Exchange {
        title,
        request,
        response: text,
    }
}

/// Valeur d'un champ remplacée par `payload` : `body.nom` dans le corps JSON, `query.nom`
/// dans les paramètres.
fn inject(request: &mut Request, field: &str, payload: &str) {
    if let Some(name) = field.strip_prefix("body.") {
        if let Some(variant) = request.body.variants.get_mut(request.body.selected)
            && let Ok(Value::Object(mut map)) = serde_json::from_str::<Value>(&variant.content)
        {
            map.insert(name.to_owned(), Value::String(payload.to_owned()));
            variant.content = serde_json::to_string_pretty(&Value::Object(map)).unwrap_or_default();
        }
    } else if let Some(name) = field.strip_prefix("query.")
        && let Some(pair) = request
            .params
            .iter_mut()
            .find(|p| p.kind == ParamKind::Query && p.name == name)
    {
        pair.value = payload.to_owned();
        pair.enabled = true;
    }
}

/// État d'une exécution : établi, projet, environnement, ce qui a été nettoyé.
struct Runner<'a> {
    bench: &'a Workbench,
    ctx: &'a ProjectCtx,
    env: &'a str,
    contract: &'a Contract,
    inherited: Inherited,
    base_url: Option<String>,
    cleaned: usize,
}

impl Runner<'_> {
    async fn send(&self, request: Request) -> Result<SendOutcome, CommandError> {
        self.bench
            .send(self.ctx, Uuid::new_v4(), self.env, request, true)
            .await
    }

    fn base(&self, operation: &Operation) -> Result<Request, CommandError> {
        base_request(
            self.contract,
            operation,
            &self.inherited,
            self.base_url.as_deref(),
        )
    }

    /// R5 : une ressource créée par un contrôle est supprimée quand le contrat a l'opération
    /// `DELETE <chemin>/{…}` et que la réponse donne son `id`.
    async fn clean(&mut self, operation: &Operation, outcome: &SendOutcome) {
        if operation.method != "POST" || !(200..300).contains(&outcome.response.status) {
            return;
        }
        let Some(id) = serde_json::from_str::<Value>(&outcome.response.body)
            .ok()
            .and_then(|v| v.get("id").cloned())
            .map(|v| v.as_str().map_or_else(|| v.to_string(), str::to_owned))
        else {
            return;
        };
        let prefix = format!("{}/", operation.path.trim_end_matches('/'));
        let Some(delete) = self.contract.operations.iter().find(|o| {
            o.method == "DELETE"
                && o.path
                    .strip_prefix(&prefix)
                    .is_some_and(|rest| path_params(rest).len() == 1 && !rest.contains('/'))
        }) else {
            return;
        };
        let Ok(mut request) = self.base(delete) else {
            return;
        };
        if let Some(pair) = request
            .params
            .iter_mut()
            .find(|p| p.kind == ParamKind::Path)
        {
            pair.value = id;
        }
        if let Ok(done) = self.send(request).await
            && (200..300).contains(&done.response.status)
        {
            self.cleaned += 1;
        }
    }

    async fn play(&mut self, probe: &Probe) -> Played {
        let Some(operation) = self.contract.operation(&probe.operation).cloned() else {
            return Played {
                probe: probe.clone(),
                verdict: Verdict::error("opération absente du contrat"),
                exchange: None,
            };
        };
        let mut request = match self.base(&operation) {
            Ok(request) => request,
            Err(error) => {
                return Played {
                    probe: probe.clone(),
                    verdict: Verdict::error(error.message),
                    exchange: None,
                };
            }
        };
        let https = request.url.starts_with("https://");
        let mut tries: Vec<(Request, Option<String>)> = Vec::new();
        match probe.kind {
            CheckKind::NoAuth => {
                request.auth = Auth::default();
                request
                    .headers
                    .retain(|h| !h.name.eq_ignore_ascii_case("authorization"));
                tries.push((request, None));
            }
            CheckKind::BadToken => {
                request.auth = Auth {
                    kind: AuthKind::Bearer,
                    token: BAD_TOKEN.to_owned(),
                    ..Auth::default()
                };
                tries.push((request, None));
            }
            CheckKind::Headers => tries.push((request, None)),
            CheckKind::Injection => {
                let field = probe.field.clone().unwrap_or_default();
                for payload in PAYLOADS {
                    let mut one = request.clone();
                    inject(&mut one, &field, payload);
                    tries.push((one, Some(payload.to_owned())));
                }
            }
            CheckKind::Idor => {
                let last = path_params(&operation.path).pop().unwrap_or_default();
                let mut sent = None;
                if let Some(pair) = request
                    .params
                    .iter_mut()
                    .find(|p| p.kind == ParamKind::Path && p.name == last)
                {
                    let value = if pair.value.is_empty() {
                        "1".to_owned()
                    } else {
                        pair.value.clone()
                    };
                    pair.value = super::neighbour(&value);
                    sent = Some(pair.value.clone());
                }
                tries.push((request, sent));
            }
        }
        let mut last = None;
        for (request, sent) in tries {
            match self.send(request).await {
                Ok(outcome) => {
                    let https = https
                        || outcome
                            .sent
                            .as_ref()
                            .is_some_and(|s| s.url.starts_with("https://"));
                    let response = &outcome.response;
                    let verdict = judge(
                        probe.kind,
                        &Seen {
                            status: response.status,
                            headers: &response.headers,
                            body: &response.body,
                            https,
                        },
                        sent.as_deref(),
                    );
                    let exchange = exchange_of(probe.kind, probe, &outcome);
                    self.clean(&operation, &outcome).await;
                    let failed = verdict.mark == Mark::Failed;
                    last = Some(Played {
                        probe: probe.clone(),
                        verdict,
                        exchange: Some(exchange),
                    });
                    if failed {
                        break;
                    }
                }
                Err(error) => {
                    if error.kind == CommandErrorKind::Cancelled {
                        break;
                    }
                    last = Some(Played {
                        probe: probe.clone(),
                        verdict: Verdict::error(error.message),
                        exchange: None,
                    });
                    break;
                }
            }
        }
        last.unwrap_or_else(|| Played {
            probe: probe.clone(),
            verdict: Verdict::error("aucun envoi"),
            exchange: None,
        })
    }
}

/// Joue les contrôles des natures `kinds` du contrat `path` dans l'environnement `env`, puis
/// garde le résultat sur le poste. Sur un environnement protégé, un contrôle qui écrit demande
/// confirmation (R5) : rien n'est envoyé sans elle.
pub async fn run(
    bench: &Workbench,
    ctx: &ProjectCtx,
    path: &str,
    env: &str,
    kinds: &[CheckKind],
    confirmed: bool,
) -> Result<Report, CommandError> {
    let (contract, probes) = probes(ctx, path)?;
    let probes: Vec<Probe> = probes
        .into_iter()
        .filter(|p| kinds.contains(&p.kind))
        .collect();
    if probes.is_empty() {
        return Err(refused("Aucun contrôle à lancer pour ce contrat."));
    }
    let (variables, environment) = bench.variables(ctx, env)?;
    let writes = probes.iter().any(|p| {
        contract
            .operation(&p.operation)
            .and_then(|o| Method::from_name(&o.method))
            .is_some_and(|m| !m.is_safe())
    });
    if environment.protected && writes && !confirmed {
        return Err(CommandError::new(
            CommandErrorKind::ProtectedEnvironment,
            format!(
                "L'environnement « {} » est protégé : confirmez pour lancer des contrôles qui envoient des écritures.",
                environment.name
            ),
        ));
    }
    let base_url = variables
        .values
        .get("baseUrl")
        .filter(|v| !v.trim().is_empty())
        .is_none()
        .then(|| contract.servers.first().cloned())
        .flatten();
    let started = Instant::now();
    let mut runner = Runner {
        bench,
        ctx,
        env,
        contract: &contract,
        inherited: inherit::resolve(&ctx.root, AT_ROOT),
        base_url,
        cleaned: 0,
    };
    let mut played = Vec::with_capacity(probes.len());
    for probe in &probes {
        played.push(runner.play(probe).await);
    }
    let results = results(&played);
    let report = Report {
        id: Uuid::new_v4(),
        contract: path.to_owned(),
        title: contract.title.clone(),
        environment: environment.name.clone(),
        at: now_ms(),
        duration_ms: u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX),
        failed: results.iter().filter(|r| r.mark == Mark::Failed).count(),
        total: probes.len(),
        cleaned: runner.cleaned,
        results,
    };
    save(&ctx.data_dir, ctx.id, &report).map_err(|e| {
        CommandError::io(
            "Écriture impossible",
            &super::dir(&ctx.data_dir, ctx.id),
            &e,
        )
    })?;
    Ok(report)
}
