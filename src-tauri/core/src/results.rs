//! Derniers résultats des requêtes envoyées (`docs/plan-resultat-detachable.md`, R5, R6).
//!
//! Module pur : le cœur garde, pour la session, le dernier envoi de chaque
//! requête (en cours, réponse ou erreur) afin que toutes les fenêtres le
//! montrent, dont la fenêtre de résultat.

use std::collections::VecDeque;

use serde::Serialize;
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::request::assertions;
use crate::request::model::Request;
use crate::workbench::SendOutcome;

/// Nombre de résultats gardés : les corps de réponse pèsent jusqu'à 5 Mo (R5). Les lignes d'un
/// run y entrent comme des envois (E9 de l'étude des parcours) : assez pour un run de dossier
/// sans chasser les envois de la session.
pub const MAX_RESULTS: usize = 150;

/// Dernier envoi d'une requête, diffusé par `arnod://resultat`.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RequestResult {
    pub project_id: Uuid,
    pub path: String,
    /// Un envoi est en cours.
    pub sending: bool,
    /// Dernière réponse reçue.
    pub outcome: Option<SendOutcome>,
    /// Message du dernier échec (réseau, délai, variable inconnue…).
    pub error: Option<String>,
    /// Lot H : échec réseau classé du dernier envoi (5.1-i), absent du JSON sinon.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub failure: Option<Box<crate::network::failure::NetworkFailure>>,
    /// Réception de la réponse, en millisecondes depuis l'époque Unix.
    pub received_at: Option<u64>,
    /// Requête telle qu'envoyée, pour « modifié, pas encore envoyé » et « Revenir à
    /// la version envoyée » (`docs/plan-mvp-e-tests-etapes.md`, R12).
    pub request: Option<Request>,
}

/// Résultat diffusé aux fenêtres, avec la fenêtre d'origine qui l'a déjà appliqué.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ResultChange {
    pub result: RequestResult,
    pub origin: String,
}

/// Réponse effacée (`response_clear`) et jeton qui la rétablit (`response_clear_undo`), absent
/// quand il n'y avait rien à effacer (étude des parcours E3, X11).
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ClearedResult {
    pub result: RequestResult,
    pub undo_token: Option<Uuid>,
}

/// Réponses effacées gardées pour « Annuler » (5.1-b bis, étude des parcours E3, X11) : peu, car
/// un corps pèse jusqu'à 5 Mo.
pub const MAX_CLEARED: usize = 5;

/// Résultats, du plus récent au plus ancien.
#[derive(Debug, Default)]
pub struct ResultBook {
    entries: VecDeque<RequestResult>,
    /// Résultats effacés, du plus récent au plus ancien, avec le jeton qui les rétablit.
    cleared: VecDeque<(Uuid, RequestResult)>,
}

impl ResultBook {
    pub fn get(&self, project_id: Uuid, path: &str) -> Option<&RequestResult> {
        self.entries
            .iter()
            .find(|e| e.project_id == project_id && e.path == path)
    }

    fn take(&mut self, project_id: Uuid, path: &str) -> Option<RequestResult> {
        let index = self
            .entries
            .iter()
            .position(|e| e.project_id == project_id && e.path == path)?;
        self.entries.remove(index)
    }

    fn put(&mut self, result: RequestResult) -> RequestResult {
        self.entries.push_front(result.clone());
        self.entries.truncate(MAX_RESULTS);
        result
    }

    /// Début d'un envoi : la réponse précédente reste affichée en attendant.
    pub fn start(&mut self, project_id: Uuid, path: &str) -> RequestResult {
        let mut result = self.take(project_id, path).unwrap_or(RequestResult {
            project_id,
            path: path.to_owned(),
            sending: false,
            outcome: None,
            error: None,
            failure: None,
            received_at: None,
            request: None,
        });
        result.sending = true;
        result.error = None;
        result.failure = None;
        self.put(result)
    }

    /// Fin d'un envoi. Annulé : la réponse précédente reste (R6).
    pub fn finish(
        &mut self,
        project_id: Uuid,
        path: &str,
        sent: &Result<SendOutcome, CommandError>,
        now_ms: u64,
    ) -> RequestResult {
        let mut result = self.start(project_id, path);
        result.sending = false;
        match sent {
            Ok(outcome) => {
                result.outcome = Some(outcome.clone());
                result.received_at = Some(now_ms);
            }
            Err(error) if error.kind == CommandErrorKind::Cancelled => {}
            Err(error) => {
                result.outcome = None;
                result.received_at = None;
                result.error = Some(error.message.clone());
                result.failure.clone_from(&error.failure);
            }
        }
        self.take(project_id, path);
        self.put(result)
    }

    /// Ligne d'un run qui a joué la requête (E9 de l'étude des parcours) : comme la fin d'un
    /// envoi, avec la version jouée gardée pour « modifié, pas encore envoyé » (R12).
    pub fn played(
        &mut self,
        project_id: Uuid,
        path: &str,
        request: &Request,
        played: &Result<SendOutcome, CommandError>,
        now_ms: u64,
    ) -> RequestResult {
        let result = self.finish(project_id, path, played, now_ms);
        if played.is_ok() {
            return self
                .keep_request(project_id, path, request.clone())
                .unwrap_or(result);
        }
        result
    }

    /// Ignore l'échec d'une vérification dans le dernier résultat d'une requête
    /// (`docs/plan-fin-premier-usage.md`, R7) et recalcule son verdict.
    pub fn ignore(
        &mut self,
        project_id: Uuid,
        path: &str,
        check: &str,
    ) -> Result<RequestResult, CommandError> {
        self.set_ignored(project_id, path, check, true)
    }

    /// Lève l'ignorance d'une vérification (« Annuler » après « Retirer » l'assertion, étude des
    /// parcours E6, X11) et recalcule le verdict.
    pub fn unignore(
        &mut self,
        project_id: Uuid,
        path: &str,
        check: &str,
    ) -> Result<RequestResult, CommandError> {
        self.set_ignored(project_id, path, check, false)
    }

    fn set_ignored(
        &mut self,
        project_id: Uuid,
        path: &str,
        check: &str,
        ignored: bool,
    ) -> Result<RequestResult, CommandError> {
        let missing = || {
            CommandError::new(
                CommandErrorKind::NotFound,
                "Cette assertion n'est plus dans le dernier résultat : renvoyez la requête.",
            )
        };
        let entry = self
            .entries
            .iter_mut()
            .find(|e| e.project_id == project_id && e.path == path)
            .ok_or_else(missing)?;
        let outcome = entry.outcome.as_mut().ok_or_else(missing)?;
        let found = if ignored {
            assertions::ignore(&mut outcome.assertions, check)
        } else {
            assertions::unignore(&mut outcome.assertions, check)
        };
        if !found {
            return Err(missing());
        }
        outcome.passed = assertions::request_passed(&outcome.assertions, outcome.response.status);
        Ok(entry.clone())
    }

    /// Efface la réponse affichée d'une requête (`docs/plan-mvp-a-reponse.md`, R9) : le résultat
    /// est oublié ; un envoi en cours n'est pas touché.
    pub fn clear(&mut self, project_id: Uuid, path: &str) -> RequestResult {
        self.clear_undoable(project_id, path).0
    }

    /// Efface comme `clear` et garde le résultat effacé (réponse ou erreur) pour « Annuler »
    /// (étude des parcours E3, X11) : le jeton le rétablit par `restore`. Pas de jeton quand il
    /// n'y avait rien à effacer.
    pub fn clear_undoable(
        &mut self,
        project_id: Uuid,
        path: &str,
    ) -> (RequestResult, Option<Uuid>) {
        let token = self
            .get(project_id, path)
            .filter(|r| r.outcome.is_some() || r.error.is_some())
            .cloned()
            .map(|mut previous| {
                previous.sending = false;
                let token = Uuid::new_v4();
                self.cleared.push_front((token, previous));
                self.cleared.truncate(MAX_CLEARED);
                token
            });
        (self.clear_now(project_id, path), token)
    }

    /// Rétablit le résultat effacé sous `token` (une seule fois). Refusé si la requête a été
    /// renvoyée depuis : son nouveau résultat n'est jamais remplacé par l'ancien.
    pub fn restore(&mut self, token: Uuid) -> Result<RequestResult, CommandError> {
        let expired = || {
            CommandError::new(
                CommandErrorKind::UndoExpired,
                "Cette réponse effacée ne peut plus être rétablie.",
            )
        };
        let index = self
            .cleared
            .iter()
            .position(|(t, _)| *t == token)
            .ok_or_else(expired)?;
        let (_, previous) = self.cleared.remove(index).ok_or_else(expired)?;
        if self.get(previous.project_id, &previous.path).is_some() {
            return Err(CommandError::new(
                CommandErrorKind::UndoExpired,
                "La requête a été renvoyée depuis : la réponse effacée n'est pas rétablie.",
            ));
        }
        Ok(self.put(previous))
    }

    fn clear_now(&mut self, project_id: Uuid, path: &str) -> RequestResult {
        let sending = self.get(project_id, path).is_some_and(|r| r.sending);
        let cleared = RequestResult {
            project_id,
            path: path.to_owned(),
            sending,
            outcome: None,
            error: None,
            failure: None,
            received_at: None,
            request: None,
        };
        self.take(project_id, path);
        if sending {
            return self.put(cleared);
        }
        cleared
    }

    /// Garde la requête envoyée avec le dernier résultat (R12).
    pub fn keep_request(
        &mut self,
        project_id: Uuid,
        path: &str,
        request: Request,
    ) -> Option<RequestResult> {
        let entry = self
            .entries
            .iter_mut()
            .find(|e| e.project_id == project_id && e.path == path)?;
        entry.request = Some(request);
        Some(entry.clone())
    }

    /// Une requête renommée ou déplacée garde son résultat, et sa réponse effacée.
    pub fn rename(&mut self, project_id: Uuid, from: &str, to: &str) {
        let cleared = self.cleared.iter_mut().map(|(_, entry)| entry);
        for entry in self.entries.iter_mut().chain(cleared) {
            if entry.project_id == project_id && entry.path == from {
                to.clone_into(&mut entry.path);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::http::HttpResponse;

    const P: Uuid = Uuid::from_u128(7);

    fn outcome(status: u16) -> SendOutcome {
        SendOutcome {
            response: HttpResponse {
                status,
                status_text: "OK".into(),
                headers: Vec::new(),
                body: "{}".into(),
                size_bytes: 2,
                truncated: false,
                wait_ms: 1,
                receive_ms: 1,
                total_ms: 2,
                timeline: Default::default(),
                websocket: None,
            },
            assertions: Vec::new(),
            passed: true,
            slow: false,
            sent: None,
        }
    }

    #[test]
    fn lot_e_r12_la_version_envoyee_est_gardee_avec_le_resultat() {
        let mut book = ResultBook::default();
        assert!(book.keep_request(P, "a.yml", Request::new("x")).is_none());
        book.finish(P, "a.yml", &Ok(outcome(200)), 1);
        let kept = book
            .keep_request(P, "a.yml", Request::new("Envoyée"))
            .unwrap();
        assert_eq!(kept.request.unwrap().name, "Envoyée");
        // Un nouvel envoi garde la version précédente jusqu'à sa fin.
        let started = book.start(P, "a.yml");
        assert_eq!(started.request.unwrap().name, "Envoyée");
    }

    #[test]
    fn un_envoi_reussi_garde_la_reponse() {
        let mut book = ResultBook::default();
        let started = book.start(P, "a.yml");
        assert!(started.sending);
        assert!(started.outcome.is_none());

        let done = book.finish(P, "a.yml", &Ok(outcome(201)), 1_000);

        assert!(!done.sending);
        assert_eq!(done.outcome.map(|o| o.response.status), Some(201));
        assert_eq!(done.received_at, Some(1_000));
        assert_eq!(book.get(P, "a.yml").map(|r| r.sending), Some(false));
    }

    #[test]
    fn la_reponse_precedente_reste_pendant_l_envoi_et_apres_une_annulation() {
        let mut book = ResultBook::default();
        book.finish(P, "a.yml", &Ok(outcome(200)), 1);
        let sending = book.start(P, "a.yml");
        assert!(sending.sending);
        assert!(sending.outcome.is_some());

        let cancelled = CommandError::new(CommandErrorKind::Cancelled, "Annulé.");
        let after = book.finish(P, "a.yml", &Err(cancelled), 2);

        assert!(!after.sending);
        assert_eq!(after.outcome.map(|o| o.response.status), Some(200));
        assert_eq!(after.received_at, Some(1));
    }

    #[test]
    fn un_echec_remplace_la_reponse_par_son_message() {
        let mut book = ResultBook::default();
        book.finish(P, "a.yml", &Ok(outcome(200)), 1);
        let failed = CommandError::new(CommandErrorKind::Network, "Hôte introuvable.");

        let after = book.finish(P, "a.yml", &Err(failed), 2);

        assert!(after.outcome.is_none());
        assert_eq!(after.error.as_deref(), Some("Hôte introuvable."));
        assert!(book.start(P, "a.yml").error.is_none());
    }

    #[test]
    fn e9_une_ligne_de_run_devient_la_derniere_execution_de_sa_requete() {
        let mut book = ResultBook::default();
        book.finish(P, "a.yml", &Ok(outcome(500)), 1);
        let mut played = Request::new("a");
        played.url = "https://exemple.test/a".into();
        let result = book.played(P, "a.yml", &played, &Ok(outcome(201)), 7);
        assert!(!result.sending);
        assert_eq!(result.received_at, Some(7));
        assert_eq!(result.outcome.map(|o| o.response.status), Some(201));
        assert_eq!(
            result.request.map(|r| r.url).as_deref(),
            Some("https://exemple.test/a")
        );
        // Un échec du run remplace la réponse ; une annulation la garde.
        let failed = book.played(
            P,
            "a.yml",
            &played,
            &Err(CommandError::new(
                CommandErrorKind::Network,
                "Hôte introuvable.",
            )),
            8,
        );
        assert_eq!(failed.error.as_deref(), Some("Hôte introuvable."));
        book.finish(P, "b.yml", &Ok(outcome(200)), 9);
        let kept = book.played(
            P,
            "b.yml",
            &played,
            &Err(CommandError::new(CommandErrorKind::Cancelled, "Annulé.")),
            10,
        );
        assert_eq!(kept.outcome.map(|o| o.response.status), Some(200));
    }

    #[test]
    fn e9_un_run_de_cent_lignes_ne_chasse_pas_l_envoi_precedent() {
        let mut book = ResultBook::default();
        book.finish(P, "envoi.yml", &Ok(outcome(201)), 1);
        // Chaque ligne d'un run entre dans les résultats comme un envoi (E9).
        for i in 0..100 {
            book.finish(P, &format!("run/{i}.yml"), &Ok(outcome(200)), 2);
        }
        assert!(book.get(P, "envoi.yml").is_some());
        assert!(book.get(P, "run/0.yml").is_some());
    }

    #[test]
    fn garde_au_plus_max_results_resultats_les_plus_recents() {
        let mut book = ResultBook::default();
        for i in 0..=MAX_RESULTS {
            book.finish(P, &format!("{i}.yml"), &Ok(outcome(200)), 1);
        }
        assert!(book.get(P, "0.yml").is_none());
        assert!(book.get(P, &format!("{MAX_RESULTS}.yml")).is_some());
        assert_eq!(book.entries.len(), MAX_RESULTS);
    }

    #[test]
    fn ignorer_un_echec_recalcule_le_verdict() {
        let mut book = ResultBook::default();
        let mut failed = outcome(201);
        failed.passed = false;
        failed.assertions = vec![
            assertions::AssertionResult {
                id: "a1".into(),
                target: "headers.Location".into(),
                passed: false,
                message: Some("en-tête absent de la réponse".into()),
                actual: None,
                ignored: false,
            },
            assertions::AssertionResult {
                id: "a2".into(),
                target: "status".into(),
                passed: true,
                message: None,
                actual: Some("201".into()),
                ignored: false,
            },
        ];
        book.finish(P, "a.yml", &Ok(failed), 1);

        let after = book.ignore(P, "a.yml", "a1").unwrap();

        let outcome = after.outcome.unwrap();
        assert!(outcome.passed);
        assert!(outcome.assertions[0].ignored);
        assert!(
            book.get(P, "a.yml")
                .unwrap()
                .outcome
                .as_ref()
                .unwrap()
                .passed
        );
        assert_eq!(
            book.ignore(P, "a.yml", "absente").unwrap_err().kind,
            CommandErrorKind::NotFound
        );
        assert_eq!(
            book.ignore(P, "b.yml", "a1").unwrap_err().kind,
            CommandErrorKind::NotFound
        );
    }

    #[test]
    fn une_requete_renommee_garde_son_resultat() {
        let mut book = ResultBook::default();
        book.finish(P, "a.yml", &Ok(outcome(200)), 1);

        book.rename(P, "a.yml", "dossier/b.yml");

        assert!(book.get(P, "a.yml").is_none());
        assert!(book.get(P, "dossier/b.yml").is_some());
    }

    #[test]
    fn forme_json_du_resultat() {
        let mut book = ResultBook::default();
        let result = book.start(P, "a.yml");
        let json = serde_json::to_value(ResultChange {
            result,
            origin: "main".into(),
        })
        .unwrap();
        assert_eq!(
            json,
            serde_json::json!({
                "result": {
                    "projectId": P.to_string(),
                    "path": "a.yml",
                    "sending": true,
                    "outcome": null,
                    "error": null,
                    "receivedAt": null,
                    "request": null
                },
                "origin": "main"
            })
        );
    }

    #[test]
    fn e6_lever_l_ignorance_recalcule_le_verdict() {
        let mut book = ResultBook::default();
        let mut failed = outcome(201);
        failed.passed = false;
        failed.assertions = vec![assertions::AssertionResult {
            id: "a1".into(),
            target: "headers.Location".into(),
            passed: false,
            message: Some("absent".into()),
            actual: None,
            ignored: false,
        }];
        book.finish(P, "a.yml", &Ok(failed), 1);
        assert!(
            book.ignore(P, "a.yml", "a1")
                .unwrap()
                .outcome
                .unwrap()
                .passed
        );

        let after = book.unignore(P, "a.yml", "a1").unwrap();

        let outcome = after.outcome.unwrap();
        assert!(!outcome.passed);
        assert!(!outcome.assertions[0].ignored);
        assert_eq!(
            book.unignore(P, "a.yml", "absente").unwrap_err().kind,
            CommandErrorKind::NotFound
        );
    }

    #[test]
    fn e3_une_reponse_effacee_se_retablit_une_fois_sauf_apres_un_nouvel_envoi() {
        let mut book = ResultBook::default();
        book.finish(P, "a.yml", &Ok(outcome(200)), 7);
        let (cleared, token) = book.clear_undoable(P, "a.yml");
        assert!(cleared.outcome.is_none());
        let token = token.expect("jeton d'annulation");

        let restored = book.restore(token).unwrap();

        assert_eq!(restored.outcome.unwrap().response.status, 200);
        assert_eq!(restored.received_at, Some(7));
        assert!(book.get(P, "a.yml").is_some());
        // Un jeton ne sert qu'une fois.
        assert_eq!(
            book.restore(token).unwrap_err().kind,
            CommandErrorKind::UndoExpired
        );
        // Renvoyée depuis l'effacement : l'ancienne réponse ne remplace pas la nouvelle.
        let (_, token) = book.clear_undoable(P, "a.yml");
        book.finish(P, "a.yml", &Ok(outcome(404)), 8);
        assert_eq!(
            book.restore(token.unwrap()).unwrap_err().kind,
            CommandErrorKind::UndoExpired
        );
        assert_eq!(
            book.get(P, "a.yml")
                .and_then(|r| r.outcome.as_ref())
                .map(|o| o.response.status),
            Some(404)
        );
        // Rien à effacer : pas de jeton ; renommée entre-temps, elle revient sous son nom.
        assert!(book.clear_undoable(P, "vide.yml").1.is_none());
        let (_, token) = book.clear_undoable(P, "a.yml");
        book.rename(P, "a.yml", "b.yml");
        assert_eq!(book.restore(token.unwrap()).unwrap().path, "b.yml");
    }

    #[test]
    fn e3_seules_les_max_cleared_dernieres_reponses_effacees_sont_gardees() {
        let mut book = ResultBook::default();
        let mut tokens = Vec::new();
        for n in 0..=MAX_CLEARED {
            let path = format!("{n}.yml");
            book.finish(P, &path, &Ok(outcome(200)), 1);
            tokens.push(book.clear_undoable(P, &path).1.unwrap());
        }
        assert_eq!(
            book.restore(tokens[0]).unwrap_err().kind,
            CommandErrorKind::UndoExpired
        );
        assert!(book.restore(tokens[MAX_CLEARED]).is_ok());
    }

    #[test]
    fn effacer_oublie_la_reponse_sans_toucher_un_envoi_en_cours() {
        let mut book = ResultBook::default();
        book.finish(P, "a.yml", &Ok(outcome(200)), 1);
        let cleared = book.clear(P, "a.yml");
        assert!(cleared.outcome.is_none() && !cleared.sending);
        assert!(book.get(P, "a.yml").is_none());

        book.finish(P, "b.yml", &Ok(outcome(200)), 1);
        book.start(P, "b.yml");
        let cleared = book.clear(P, "b.yml");
        assert!(cleared.sending && cleared.outcome.is_none());
        assert!(book.get(P, "b.yml").is_some_and(|r| r.sending));
        // Une requête sans résultat s'efface sans erreur.
        assert!(book.clear(P, "c.yml").outcome.is_none());
    }
}
