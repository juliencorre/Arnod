//! Anomalies (`docs/plan-v7.md`, lot E1 : AN1, AN2 ; R5, R7 ; écrans 6.4-a à 6.4-e) : règles
//! pures. Une anomalie naît d'un test en échec, préremplie de son exécution ; elle est rangée par
//! produit, version et environnement, suit son cycle (Créée → Prise en compte → En correction →
//! Corrigée · à vérifier → Clôturée, ou Rejetée), chaque changement daté et signé, et ne se
//! clôture qu'après un rejeu réussi dans le même environnement (R7).

use serde::{Deserialize, Serialize};

use crate::error::{CommandError, CommandErrorKind};

/// Format des fichiers d'anomalie.
pub const FORMAT: u32 = 1;
/// Préfixe des identifiants (`ANO-0042`).
pub const ID_PREFIX: &str = "ANO-";
/// Longueur maximale d'un intitulé.
const MAX_TITLE: usize = 160;

const fn format() -> u32 {
    FORMAT
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

/// Statut d'une anomalie (6.4-b, cycle).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum AnomalyStatus {
    #[default]
    Created,
    Acknowledged,
    InProgress,
    ToVerify,
    Closed,
    Rejected,
}

impl AnomalyStatus {
    pub const fn label(self) -> &'static str {
        match self {
            Self::Created => "Créée",
            Self::Acknowledged => "Prise en compte",
            Self::InProgress => "En correction",
            Self::ToVerify => "Corrigée · à vérifier",
            Self::Closed => "Clôturée",
            Self::Rejected => "Rejetée",
        }
    }

    /// Ouverte : ni clôturée ni rejetée.
    pub const fn is_open(self) -> bool {
        !matches!(self, Self::Closed | Self::Rejected)
    }
}

/// Gravité (6.4-a).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnomalySeverity"))]
#[serde(rename_all = "camelCase")]
pub enum Severity {
    Blocking,
    #[default]
    Major,
    Minor,
}

/// Cause d'une anomalie clôturée (6.4-d).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnomalyCause"))]
#[serde(rename_all = "camelCase")]
pub enum Cause {
    #[default]
    Code,
    Specification,
    Data,
    Environment,
    Other,
}

/// Résolution à la clôture (6.4-d).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnomalyResolutionKind"))]
#[serde(rename_all = "camelCase")]
pub enum ResolutionKind {
    #[default]
    Fixed,
    Workaround,
}

/// D'où vient l'anomalie : l'exécution qui l'a révélée (6.4-a, « Exécution d'origine »).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnomalyOrigin"))]
#[serde(rename_all = "camelCase")]
pub struct Origin {
    /// Requête en échec (chemin dans le projet).
    pub request: String,
    /// Test qui la contient, s'il y en a un : c'est lui que le rejeu joue.
    #[serde(default)]
    pub test: Option<String>,
    /// Nom du test, sinon de la requête.
    #[serde(default)]
    pub name: String,
    /// Date et heure de l'exécution, `AAAA-MM-JJTHH:MM:SS` (UTC).
    #[serde(default)]
    pub executed_at: String,
    /// « POST /orders ».
    #[serde(default)]
    pub endpoint: Option<String>,
    /// Contrat lié à la requête (fichier).
    #[serde(default)]
    pub contract: Option<String>,
    /// Exigence couverte par le test (`EX-CMD-004`).
    #[serde(default)]
    pub requirement: Option<String>,
}

/// Nature d'un événement du suivi (6.4-c).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnomalyEventKind"))]
#[serde(rename_all = "camelCase")]
pub enum EventKind {
    Created,
    Status,
    Comment,
    /// Le même échec, constaté à nouveau (6.4-a bis, « Ajouter à ANO-… »).
    Occurrence,
    Replay,
}

/// Un événement daté et signé du suivi.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnomalyEvent"))]
#[serde(rename_all = "camelCase")]
pub struct Event {
    /// `AAAA-MM-JJTHH:MM` (UTC).
    pub at: String,
    pub by: String,
    pub kind: EventKind,
    /// Statut posé (événement `status`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub status: Option<AnomalyStatus>,
    /// Issue d'un rejeu (événement `replay`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub passed: Option<bool>,
    /// Commentaire ou résumé.
    #[serde(default)]
    pub text: String,
}

/// Dernier rejeu du test (6.4-d, 6.4-e).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnomalyReplay"))]
#[serde(rename_all = "camelCase")]
pub struct Replay {
    pub at: String,
    pub passed: bool,
    /// Ce qui a été vérifié ou ce qui échoue encore, une ligne par assertion.
    #[serde(default)]
    pub checks: Vec<String>,
}

/// Résolution d'une anomalie clôturée (6.4-d).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnomalyResolution"))]
#[serde(rename_all = "camelCase")]
pub struct Resolution {
    #[serde(default)]
    pub kind: ResolutionKind,
    /// Où elle est corrigée : « livraison 3.0.4 ».
    #[serde(default)]
    pub fixed_in: String,
    #[serde(default)]
    pub cause: Cause,
    #[serde(default)]
    pub info: String,
}

/// Une anomalie : `recette/anomalies/<produit>/<version>/<environnement>/ANO-NNNN.yml`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Anomaly {
    #[serde(default = "format")]
    #[cfg_attr(feature = "ts", ts(skip))]
    pub format: u32,
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub status: AnomalyStatus,
    #[serde(default)]
    pub severity: Severity,
    /// « Équipe fabricant ».
    #[serde(default)]
    pub assignee: String,
    /// Identifiants du produit et de la version, nom de l'environnement (rangement, 6.4-b).
    pub product: String,
    pub version: String,
    pub environment: String,
    pub origin: Origin,
    /// Résultat attendu, une ligne par assertion en échec (`headers.Location existe`).
    #[serde(default)]
    pub expected: Vec<String>,
    /// Résultat obtenu, ligne à ligne.
    #[serde(default)]
    pub obtained: Vec<String>,
    /// Pièces jointes, rangées dans `ANO-NNNN/` à côté du fichier.
    #[serde(default)]
    pub attachments: Vec<String>,
    #[serde(default)]
    pub history: Vec<Event>,
    #[serde(default)]
    pub replay: Option<Replay>,
    #[serde(default)]
    pub resolution: Option<Resolution>,
    /// Ticket chez le fabricant (6.4-f, lot E2), créé en même temps ou ensuite.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub ticket: Option<Ticket>,
}

/// Le ticket d'une anomalie dans l'outil du fabricant (GitHub, GitLab ou Jira, 6.4-f).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "AnomalyTicket"))]
#[serde(rename_all = "camelCase")]
pub struct Ticket {
    /// « BOUT-1287 », « #12 ».
    pub key: String,
    pub url: String,
    /// Dernier statut connu dans l'outil (« En cours », un libellé GitHub…).
    #[serde(default)]
    pub status: String,
    /// Événements du suivi déjà échangés avec l'outil.
    #[serde(default)]
    pub seen: usize,
    /// Commentaires de l'outil déjà connus (repris ou envoyés par Arnod).
    #[serde(default)]
    pub comments: Vec<String>,
    /// Dernière synchronisation, `AAAA-MM-JJTHH:MM`.
    #[serde(default)]
    pub synced_at: String,
}

/// Ce que l'on saisit pour créer une anomalie (6.4-a) ; le reste vient de l'exécution.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AnomalyDraft {
    pub title: String,
    pub severity: Severity,
    pub assignee: String,
    pub product: String,
    pub version: String,
    pub environment: String,
    pub origin: Origin,
    pub expected: Vec<String>,
    pub obtained: Vec<String>,
}

/// Numéro d'un identifiant `ANO-0042` ; `None` pour tout autre texte.
pub fn number_of(id: &str) -> Option<u32> {
    let digits = id.strip_prefix(ID_PREFIX)?;
    if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    digits.parse().ok()
}

/// Identifiant suivant : jamais un identifiant déjà pris ni retiré (R5).
pub fn next_id<'a>(taken: impl IntoIterator<Item = &'a str>) -> String {
    let next = taken.into_iter().filter_map(number_of).max().unwrap_or(0) + 1;
    format!("{ID_PREFIX}{next:04}")
}

/// Intitulé nettoyé, non vide.
pub fn clean_title(text: &str) -> Result<String, CommandError> {
    let title = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if title.is_empty() {
        return Err(invalid("Donnez un titre à l'anomalie."));
    }
    if title.chars().count() > MAX_TITLE {
        return Err(invalid(format!("Le titre dépasse {MAX_TITLE} caractères.")));
    }
    Ok(title)
}

fn event(at: &str, by: &str, kind: EventKind, text: impl Into<String>) -> Event {
    Event {
        at: at.to_owned(),
        by: by.to_owned(),
        kind,
        status: None,
        passed: None,
        text: text.into(),
    }
}

/// AN1 : l'anomalie créée depuis le brouillon, statut « Créée ».
pub fn create(
    draft: AnomalyDraft,
    id: String,
    by: &str,
    at: &str,
) -> Result<Anomaly, CommandError> {
    let title = clean_title(&draft.title)?;
    if draft.product.is_empty() || draft.version.is_empty() {
        return Err(invalid(
            "Choisissez la version du produit où l'anomalie a été constatée.",
        ));
    }
    if draft.environment.trim().is_empty() {
        return Err(invalid("L'environnement de l'exécution est inconnu."));
    }
    let origin_text = if draft.origin.name.is_empty() {
        "Créée depuis un test en échec".to_owned()
    } else {
        format!("Créée depuis « {} »", draft.origin.name)
    };
    Ok(Anomaly {
        format: FORMAT,
        id,
        title,
        status: AnomalyStatus::Created,
        severity: draft.severity,
        assignee: draft.assignee.trim().to_owned(),
        product: draft.product,
        version: draft.version,
        environment: draft.environment.trim().to_owned(),
        origin: draft.origin,
        expected: draft.expected,
        obtained: draft.obtained,
        attachments: Vec::new(),
        history: vec![event(at, by, EventKind::Created, origin_text)],
        replay: None,
        resolution: None,
        ticket: None,
    })
}

/// AN2 : change le statut, avec un commentaire facultatif. « Clôturée » passe par `close` (R7) ;
/// une anomalie clôturée ou rejetée ne se rouvre qu'en correction.
pub fn set_status(
    a: &mut Anomaly,
    to: AnomalyStatus,
    comment: &str,
    by: &str,
    at: &str,
) -> Result<(), CommandError> {
    if to == a.status {
        return Err(invalid(format!("L'anomalie est déjà « {} ».", to.label())));
    }
    if to == AnomalyStatus::Closed {
        return Err(invalid(
            "La clôture passe par un rejeu réussi du test, dans le même environnement.",
        ));
    }
    if !a.status.is_open() && to != AnomalyStatus::InProgress {
        return Err(invalid(format!(
            "L'anomalie est « {} » : rouvrez-la en correction.",
            a.status.label()
        )));
    }
    if to == AnomalyStatus::InProgress {
        // Repartie en correction : il faudra un nouveau rejeu pour la clôturer (R7).
        a.replay = None;
        a.resolution = None;
    }
    a.status = to;
    let mut e = event(at, by, EventKind::Status, comment.trim());
    e.status = Some(to);
    a.history.push(e);
    Ok(())
}

/// Ajoute un commentaire au suivi.
pub fn comment(a: &mut Anomaly, text: &str, by: &str, at: &str) -> Result<(), CommandError> {
    let text = text.trim();
    if text.is_empty() {
        return Err(invalid("Le commentaire est vide."));
    }
    a.history.push(event(at, by, EventKind::Comment, text));
    Ok(())
}

/// 6.4-a bis : le même échec, constaté à nouveau ; pas de doublon.
pub fn occurrence(a: &mut Anomaly, text: &str, by: &str, at: &str) -> Result<(), CommandError> {
    if !a.status.is_open() {
        return Err(invalid(format!(
            "{} est « {} » : créez une nouvelle anomalie.",
            a.id,
            a.status.label()
        )));
    }
    a.history
        .push(event(at, by, EventKind::Occurrence, text.trim()));
    Ok(())
}

/// Rejeu du test dans l'environnement de l'anomalie (R7) : gardé avec ses vérifications.
pub fn record_replay(a: &mut Anomaly, passed: bool, checks: Vec<String>, by: &str, at: &str) {
    let text = if passed {
        "Rejouée : test réussi".to_owned()
    } else {
        "Rejouée : test en échec".to_owned()
    };
    let mut e = event(at, by, EventKind::Replay, text);
    e.passed = Some(passed);
    a.history.push(e);
    a.replay = Some(Replay {
        at: at.to_owned(),
        passed,
        checks,
    });
}

/// Le rejeu en cours peut-il clôturer l'anomalie (6.4-d) ?
pub fn can_close(a: &Anomaly) -> bool {
    a.status.is_open() && a.replay.as_ref().is_some_and(|r| r.passed)
}

/// AN2, R7 : clôture après un rejeu réussi ; la résolution est gardée.
pub fn close(
    a: &mut Anomaly,
    resolution: Resolution,
    by: &str,
    at: &str,
) -> Result<(), CommandError> {
    if !a.status.is_open() {
        return Err(invalid(format!(
            "L'anomalie est déjà « {} ».",
            a.status.label()
        )));
    }
    match &a.replay {
        None => {
            return Err(invalid(
                "Rejouez d'abord le test : la clôture passe par un rejeu réussi.",
            ));
        }
        Some(r) if !r.passed => {
            return Err(invalid(
                "Le dernier rejeu a échoué : la clôture est refusée.",
            ));
        }
        Some(_) => {}
    }
    let resolution = Resolution {
        fixed_in: resolution.fixed_in.trim().to_owned(),
        info: resolution.info.trim().to_owned(),
        ..resolution
    };
    let text = if resolution.fixed_in.is_empty() {
        resolution.info.clone()
    } else {
        format!("Corrigée en {}", resolution.fixed_in)
    };
    a.status = AnomalyStatus::Closed;
    a.resolution = Some(resolution);
    let mut e = event(at, by, EventKind::Status, text);
    e.status = Some(AnomalyStatus::Closed);
    a.history.push(e);
    Ok(())
}

/// Date de création (premier événement).
pub fn created_at(a: &Anomaly) -> &str {
    a.history.first().map_or("", |e| e.at.as_str())
}
