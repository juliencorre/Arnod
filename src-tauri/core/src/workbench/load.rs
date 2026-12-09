//! Envoi d'une étape d'un test en charge (`docs/plan-v9.md`, lot D : CH1, CH2 ; R7) : les
//! variables d'un utilisateur virtuel restent à lui, rien n'est écrit (ni statut, ni historique,
//! ni environnement), seule l'issue compte.

use std::collections::BTreeMap;

use super::run::layered;
use super::{ProjectCtx, Workbench};
use crate::error::CommandErrorKind;
use crate::http::Cancel;
use crate::request::extract;
use crate::request::model::Request;
use crate::request::resolve::Variables;

/// Issue d'une étape jouée en charge.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Measured {
    /// Réponse reçue, assertions réussies.
    Passed,
    /// Assertion en échec ou erreur (réseau, variable absente…) : une erreur de la charge.
    Failed,
    /// Arrêtée par la fin de la charge ou « Arrêter » : pas une mesure.
    Cancelled,
}

impl Workbench {
    /// Joue `request` avec les variables de l'environnement `base`, puis celles de
    /// l'utilisateur virtuel `own`, qui priment ; ce que la réponse donne (extractions, scripts)
    /// rejoint `own`.
    pub async fn play_measured(
        &self,
        ctx: &ProjectCtx,
        cancel: &Cancel,
        base: &Variables,
        own: &mut BTreeMap<String, String>,
        request: Request,
    ) -> Measured {
        let mut variables = layered(base, &request);
        for (name, value) in own.iter() {
            variables.values.insert(name.clone(), value.clone());
        }
        match self.exchange(ctx, cancel, variables, request).await {
            Err(error) if error.kind == CommandErrorKind::Cancelled || cancel.is_cancelled() => {
                Measured::Cancelled
            }
            Err(_) => Measured::Failed,
            Ok(exchange) => {
                extract::store(&exchange.extracted, own);
                own.extend(exchange.set.clone());
                if Self::judge(ctx, &exchange).passed {
                    Measured::Passed
                } else {
                    Measured::Failed
                }
            }
        }
    }
}
