//! Collections Bruno en fichiers `.bru` (docs/plan-mvp-c-import-bruno.md).
//!
//! `parse` lit le langage `.bru`, `read` une collection sur disque (sans
//! jamais l'écrire), `convert` la traduit en fichiers OpenCollection 1.0.0
//! valides et en rapport d'import. L'écriture du projet est dans
//! [`crate::import`].

pub mod convert;
pub mod parse;
pub mod read;

#[cfg(test)]
pub(crate) mod tests;

use serde::{Deserialize, Serialize};

/// Nature d'un élément du rapport : ce qui l'a produit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ImportItemKind"))]
#[serde(rename_all = "camelCase")]
pub enum ItemKind {
    /// Bloc `tests`.
    Tests,
    /// `script:pre-request`.
    PreRequest,
    /// `script:post-response`.
    PostResponse,
    /// Variable d'environnement (`vars:secret`, `.env`).
    Env,
    /// Authentification.
    Auth,
    /// Corps de requête.
    Body,
    /// Requête entière (GraphQL, fichier illisible…).
    Request,
    /// Vérification (`assert`).
    Assertion,
    /// Extraction (`vars:post-response`).
    Extraction,
    /// Réglage ou bloc sans équivalent.
    Option,
    /// Script Groovy de SoapUI : une étape à réécrire (V5 lot C, 2.3-e).
    Groovy,
    /// Interface WSDL de SoapUI : un contrat de service (V5 lot C).
    Contract,
}

/// Suite à donner à un élément du rapport.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ImportItemStatus"))]
#[serde(rename_all = "camelCase")]
pub enum ItemStatus {
    /// Script gardé dans le fichier, exécuté à chaque envoi (V4, R10).
    NotRun,
    /// Valeur à renseigner (secret).
    ToFill,
    /// Repris, à vérifier (opérateur non évalué, authentification non envoyée…).
    ToCheck,
    /// Non importé.
    Skipped,
    /// Valeur connue, rangée dans le coffre du système.
    Stored,
    /// Script retiré du fichier : la requête s'exécute sans lui (« Accepter sans ce script »,
    /// AM42).
    Accepted,
    /// Script retiré du fichier, remplacé par une assertion (« Remplacer par une
    /// assertion… », AM42).
    Replaced,
    /// Script gardé et relu : « Marquer comme vérifié » (Postman, 2.3-d) retire le repère.
    Verified,
    /// Étape à réécrire (Groovy de SoapUI, 2.3-e) : le test ne s'exécute pas avant.
    ToRewrite,
}

/// Étape d'un test ou d'un Avant / Après, désignée par le rapport (V5 lot C, 2.3-e).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ImportStepRef"))]
#[serde(rename_all = "camelCase")]
pub struct StepRef {
    /// Test, ou dossier d'un Avant / Après, relatif à la racine du projet.
    pub path: String,
    /// Phase d'un Avant / Après ; absente pour une étape de test.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub phase: Option<crate::flow::HookPhase>,
    pub id: String,
}

/// Élément signalé par l'import, avec le fichier d'origine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ImportReportItem"))]
#[serde(rename_all = "camelCase")]
pub struct ReportItem {
    pub kind: ItemKind,
    pub status: ItemStatus,
    /// Requête, dossier ou variable concerné.
    pub name: String,
    /// Dossier (« Commandes ») ou environnement ; vide à la racine.
    pub place: String,
    /// Fichier d'origine, relatif à la collection (`Commandes/Créer.bru`).
    pub file: String,
    /// Bloc d'origine (`tests`, `auth:oauth2`…), s'il y en a un.
    pub block: Option<String>,
    /// Fichier créé dans le projet, relatif à sa racine, pour l'ouvrir.
    pub request: Option<String>,
    /// Ce qu'Arnod en a fait, en français.
    pub detail: String,
    /// Contenu d'origine (script, valeur), pour « Avant · Bruno ».
    pub code: Option<String>,
    /// Étape à réécrire (SoapUI, 2.3-e).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub step: Option<StepRef>,
    /// Proposition sans code d'une étape à réécrire (SoapUI, 2.3-e).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub proposal: Option<crate::flow::rewrite::RewriteProposal>,
}

/// Exemple de conversion sans code : avant (Bruno), après (Arnod).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ConversionExample {
    pub before: String,
    pub after: String,
}

/// Comptes du rapport.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ImportCounts {
    pub folders: usize,
    pub requests: usize,
    pub environments: usize,
    pub assertions: usize,
    pub extractions: usize,
    /// Variables locales créées (`vars:secret`, `.env`).
    pub secrets: usize,
    /// Valeurs dynamiques (`{{$randomUUID}}`…) rencontrées.
    pub dynamic_values: usize,
    /// Scripts et tests gardés sans exécution.
    pub scripts: usize,
    /// Contrats WSDL repris (SoapUI, V5 lot C).
    #[serde(default)]
    pub contracts: usize,
    /// Étapes à réécrire (Groovy de SoapUI).
    #[serde(default)]
    pub rewrites: usize,
    /// Étapes à réécrire avec une proposition sans code.
    #[serde(default)]
    pub proposals: usize,
}
