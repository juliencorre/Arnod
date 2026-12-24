//! Zones et fenêtres (`docs/plan-fenetres-zones.md`, règles Z1 à Z6).
//!
//! Module pur, sans Tauri ni disque : une fenêtre range ses onglets de contenu
//! dans des zones, disposées en arbre binaire de séparations. [`windows`]
//! regroupe les fenêtres de l'application (principale, de contenu, barre
//! latérale détachée) et les déplacements de l'une à l'autre.

pub mod windows;

#[cfg(test)]
mod tests;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};

/// Au plus 4 zones par fenêtre (Z1).
pub const MAX_ZONES: usize = 4;
/// Proportion minimale d'une séparation (Z4).
pub const MIN_RATIO: f64 = 0.1;
/// Proportion maximale d'une séparation (Z4).
pub const MAX_RATIO: f64 = 0.9;

/// Ce qu'affiche un onglet. Un même contenu n'est ouvert qu'une fois par fenêtre (Z3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ContentRef"))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Content {
    /// L'accueil d'un projet (1.2-d ter, `docs/plan-accueil-du-projet.md`, PA1). Sans aucun onglet,
    /// la fenêtre principale le montre sans lui en donner un.
    #[serde(rename_all = "camelCase")]
    Home { project_id: Uuid },
    /// Une requête du projet, par son chemin relatif.
    #[serde(rename_all = "camelCase")]
    Request { project_id: Uuid, path: String },
    /// Le run (en cours ou dernier) d'un projet.
    #[serde(rename_all = "camelCase")]
    Run { project_id: Uuid },
    /// Un contrat du projet, par son chemin relatif (`contracts/…`).
    #[serde(rename_all = "camelCase")]
    Contract { project_id: Uuid, path: String },
    /// Le résultat de la requête active, dans sa propre fenêtre
    /// (`docs/plan-resultat-detachable.md`).
    Result,
    /// Dernier rapport d'import d'un projet (docs/plan-mvp-c-import-bruno.md, 2.3-f).
    #[serde(rename_all = "camelCase")]
    ImportReport { project_id: Uuid },
    /// Un test du projet (dossier d'étapes), par son chemin relatif
    /// (`docs/plan-mvp-e-tests-etapes.md`, TE2).
    #[serde(rename_all = "camelCase")]
    Test { project_id: Uuid, path: String },
    /// Vue d'un dossier du référentiel : son contenu dans l'ordre d'exécution, par son chemin
    /// relatif (4.1-a bis, AM37).
    #[serde(rename_all = "camelCase")]
    Folder { project_id: Uuid, path: String },
    /// Environnements d'un projet (3.3-a, AM43) : la page qui remplace la fenêtre de gestion.
    #[serde(rename_all = "camelCase")]
    Environments { project_id: Uuid },
    /// V5 lot D : un mock du projet, par son nom (3.5-b).
    #[serde(rename_all = "camelCase")]
    Mock { project_id: Uuid, name: String },
    /// V7 lot A : un produit (6.1-a), ou l'une de ses versions métier (6.1-b).
    #[serde(rename_all = "camelCase")]
    Product {
        project_id: Uuid,
        product: String,
        version: Option<String>,
    },
    /// V7 lot B : le référentiel d'exigences (6.2-a) ou l'un de ses dossiers (6.2-a bis) ;
    /// `folder` relatif à `recette/exigences/`, `""` : la racine.
    #[serde(rename_all = "camelCase")]
    Requirements { project_id: Uuid, folder: String },
    /// V7 lot B : une exigence (6.2-b) ; `id` absent : « Nouvelle exigence » dans `folder`
    /// (6.2-a ter).
    #[serde(rename_all = "camelCase")]
    Requirement {
        project_id: Uuid,
        id: Option<String>,
        folder: String,
    },
    /// V7 lot C1 : la validation d'une version métier (6.3-a), identifiée par la version.
    #[serde(rename_all = "camelCase")]
    Validation { project_id: Uuid, version: String },
    /// V7 lot C1 : une campagne d'une validation (6.3-c, 6.3-d, 6.3-f).
    #[serde(rename_all = "camelCase")]
    Campaign {
        project_id: Uuid,
        version: String,
        id: String,
    },
    /// V7 lot C1 : un plan de test (6.3-e) ; `id` absent : nouveau plan.
    #[serde(rename_all = "camelCase")]
    TestPlan {
        project_id: Uuid,
        id: Option<String>,
    },
    /// V7 lot E1 : anomalies d'une version (6.4-b), d'un environnement ; tout absent : toutes.
    #[serde(rename_all = "camelCase")]
    Anomalies {
        project_id: Uuid,
        version: Option<String>,
        environment: Option<String>,
    },
    /// V7 lot E1 : une anomalie (6.4-c à 6.4-e).
    #[serde(rename_all = "camelCase")]
    Anomaly { project_id: Uuid, id: String },
    /// V8 lot A : le PV d'une décision de recette (6.5-d).
    #[serde(rename_all = "camelCase")]
    Pv {
        project_id: Uuid,
        version: String,
        number: u32,
    },
    /// V8 lot B : le tableau de bord de la recette (6.7, 6.5-b bis) ; le niveau affiché est
    /// gardé par la fenêtre.
    #[serde(rename_all = "camelCase")]
    Dashboard { project_id: Uuid },
    /// V8 lot C : les tests à revoir du projet (6.6-e).
    #[serde(rename_all = "camelCase")]
    Review { project_id: Uuid },
    /// V9 lot A : propositions de l'agent (4.10-b, 4.10-c), gardées par le cœur jusqu'à
    /// « Créer » ; `title` : « API Commandes », « EX-PAI-012 ».
    #[serde(rename_all = "camelCase")]
    Agent {
        project_id: Uuid,
        generation: Uuid,
        title: String,
    },
    /// V9 lot C : contrôles de sécurité d'un contrat (3.6-a, 3.6-b) ; `contract` : chemin du
    /// contrat dans `contracts/`.
    #[serde(rename_all = "camelCase")]
    Security { project_id: Uuid, contract: String },
    /// V9 lot D : charge d'un test (5.4-a, 5.4-b) ; `test` : chemin du test dans le projet.
    #[serde(rename_all = "camelCase")]
    Load { project_id: Uuid, test: String },
}

impl Content {
    /// Projet du contenu ; aucun pour le résultat, qui suit la requête active.
    pub fn project_id(&self) -> Option<Uuid> {
        match self {
            Self::Home { project_id }
            | Self::Request { project_id, .. }
            | Self::Run { project_id }
            | Self::Contract { project_id, .. }
            | Self::ImportReport { project_id }
            | Self::Test { project_id, .. }
            | Self::Folder { project_id, .. }
            | Self::Environments { project_id }
            | Self::Mock { project_id, .. }
            | Self::Product { project_id, .. }
            | Self::Requirements { project_id, .. }
            | Self::Requirement { project_id, .. }
            | Self::Validation { project_id, .. }
            | Self::Campaign { project_id, .. }
            | Self::TestPlan { project_id, .. }
            | Self::Anomalies { project_id, .. }
            | Self::Anomaly { project_id, .. }
            | Self::Pv { project_id, .. }
            | Self::Dashboard { project_id }
            | Self::Review { project_id }
            | Self::Agent { project_id, .. }
            | Self::Security { project_id, .. }
            | Self::Load { project_id, .. } => Some(*project_id),
            Self::Result => None,
        }
    }

    /// La page a une liste, et montre à côté l'élément choisi ([`ShownStep`]).
    fn has_list(&self) -> bool {
        matches!(
            self,
            Self::Test { .. }
                | Self::Contract { .. }
                | Self::Campaign { .. }
                | Self::Requirements { .. }
                | Self::Anomalies { .. }
        )
    }
}

/// Ce que montre une page à côté de sa liste : une étape d'un test (`docs/plan-test-une-page.md`,
/// R1), un endpoint d'un contrat (`docs/plan-contrat-une-page.md`, R1), un test d'une campagne, une
/// exigence ou une anomalie (`docs/plan-recette-courte.md`, RE12).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ShownStep {
    /// Une étape requête ou un endpoint, par le chemin de sa requête dans le projet.
    Request { path: String },
    /// Une étape d'une autre nature, par son identifiant dans le schéma du test ; dans l'onglet
    /// d'un contrat, une opération sans requête, par sa clé ; dans celui d'une campagne, des
    /// exigences ou des anomalies, la ligne choisie.
    Other { id: String },
}

/// Onglet de contenu.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ContentTab"))]
#[serde(rename_all = "camelCase")]
pub struct Tab {
    pub id: Uuid,
    pub content: Content,
    /// Onglet d'aperçu (1.3-a, `docs/plan-mvp-f-onglets-clavier.md`, R1) : ouvert d'un
    /// simple clic, il est remplacé par le prochain aperçu de sa zone.
    #[serde(default)]
    pub preview: bool,
    /// Onglet d'une page en liste et détail ([`Content::has_list`]) : l'élément qu'il montre,
    /// absent tant qu'aucun n'a été montré.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub step: Option<ShownStep>,
}

impl Tab {
    pub fn new(content: Content) -> Self {
        Self {
            id: Uuid::new_v4(),
            content,
            preview: false,
            step: None,
        }
    }

    /// Une étape n'est montrée que par l'onglet de son test (R1) : la requête d'une étape est
    /// rangée dans le dossier du test. Celle d'un endpoint peut être rangée n'importe où dans le
    /// projet : c'est son lien au contrat, que la disposition ne lit pas, qui la désigne. Les pages
    /// de la recette n'ont pas de requête à montrer ; un autre contenu n'a pas de liste.
    fn check_step(&self, step: &ShownStep) -> Result<(), CommandError> {
        match (&self.content, step) {
            (Content::Test { path: test, .. }, ShownStep::Request { path })
                if parent(path) != Some(test.as_str()) =>
            {
                Err(refused("Cette requête n'est pas une étape de ce test."))
            }
            (Content::Test { .. } | Content::Contract { .. }, _) => Ok(()),
            (content, ShownStep::Other { .. }) if content.has_list() => Ok(()),
            _ => Err(only_pages_show()),
        }
    }

    /// Oublie une étape qui n'est plus celle de ce test, requête déplacée ou supprimée, ou un
    /// `windows.json` incohérent.
    fn repair_step(&mut self) {
        if self
            .step
            .as_ref()
            .is_some_and(|step| self.check_step(step).is_err())
        {
            self.step = None;
        }
    }
}

/// Place du résultat d'une requête dans sa zone (F6).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum Placement {
    /// Dessous quand la zone est étroite, à droite sinon.
    #[default]
    Auto,
    Right,
    Below,
}

/// Zone : des onglets, l'un d'eux actif.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ZoneView"))]
#[serde(rename_all = "camelCase")]
pub struct Zone {
    pub id: Uuid,
    pub tabs: Vec<Tab>,
    pub active_tab: Option<Uuid>,
    #[serde(default)]
    pub placement: Placement,
    /// Onglets dans l'ordre d'utilisation, le plus récent d'abord (Ctrl+Tab, 1.3-c, R5).
    /// Il contient toujours tous les onglets de la zone.
    #[serde(default)]
    pub recent: Vec<Uuid>,
}

impl Zone {
    fn new(tabs: Vec<Tab>) -> Self {
        let mut zone = Self {
            id: Uuid::new_v4(),
            active_tab: tabs.first().map(|tab| tab.id),
            recent: Vec::new(),
            tabs,
            placement: Placement::Auto,
        };
        zone.repair();
        zone
    }

    /// Garde un onglet actif valide après un retrait.
    fn repair_active(&mut self, removed_index: usize) {
        if self
            .active_tab
            .is_some_and(|id| self.tabs.iter().any(|tab| tab.id == id))
        {
            return;
        }
        let index = removed_index.min(self.tabs.len().saturating_sub(1));
        self.active_tab = self.tabs.get(index).map(|tab| tab.id);
        if let Some(id) = self.active_tab {
            self.touch(id);
        }
    }

    /// L'onglet `tab` vient d'être utilisé : il passe en tête de l'ordre d'utilisation (R5).
    fn touch(&mut self, tab: Uuid) {
        self.recent.retain(|id| *id != tab);
        self.recent.insert(0, tab);
    }

    /// Remet la zone en ordre : ordre d'utilisation complet et sans intrus (R5), un seul
    /// aperçu au plus (R2), étape montrée rangée dans son test, onglet actif valide. Sert après
    /// une fusion et à la lecture de `windows.json`.
    fn repair(&mut self) {
        let ids: Vec<Uuid> = self.tabs.iter().map(|tab| tab.id).collect();
        self.recent.retain(|id| ids.contains(id));
        let mut seen = std::collections::HashSet::new();
        self.recent.retain(|id| seen.insert(*id));
        for id in &ids {
            if !self.recent.contains(id) {
                self.recent.push(*id);
            }
        }
        let mut preview_kept = false;
        for tab in &mut self.tabs {
            if tab.preview && std::mem::replace(&mut preview_kept, true) {
                tab.preview = false;
            }
            tab.repair_step();
        }
        if !self.active_tab.is_some_and(|id| ids.contains(&id)) {
            self.active_tab = self.recent.first().copied();
        }
    }
}

/// Orientation d'une séparation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum Axis {
    /// Côte à côte : `first` à gauche, `second` à droite.
    Row,
    /// L'une sous l'autre : `first` en haut, `second` en bas.
    Column,
}

/// Côté où ouvrir une nouvelle zone (F2, F3).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum Side {
    Right,
    Bottom,
}

/// Nœud de la disposition : une zone, ou une séparation entre deux nœuds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LayoutNode"))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Node {
    Zone(Zone),
    #[serde(rename_all = "camelCase")]
    Split {
        id: Uuid,
        axis: Axis,
        /// Part de `first`, entre [`MIN_RATIO`] et [`MAX_RATIO`].
        ratio: f64,
        first: Box<Node>,
        second: Box<Node>,
    },
}

impl Node {
    fn split(axis: Axis, first: Node, second: Node) -> Self {
        Self::Split {
            id: Uuid::new_v4(),
            axis,
            ratio: 0.5,
            first: Box::new(first),
            second: Box::new(second),
        }
    }

    fn collect_zones<'a>(&'a self, into: &mut Vec<&'a Zone>) {
        match self {
            Self::Zone(zone) => into.push(zone),
            Self::Split { first, second, .. } => {
                first.collect_zones(into);
                second.collect_zones(into);
            }
        }
    }

    fn zone_mut(&mut self, id: Uuid) -> Option<&mut Zone> {
        match self {
            Self::Zone(zone) => (zone.id == id).then_some(zone),
            Self::Split { first, second, .. } => first.zone_mut(id).or_else(|| second.zone_mut(id)),
        }
    }

    fn for_each_zone_mut(&mut self, visit: &mut impl FnMut(&mut Zone)) {
        match self {
            Self::Zone(zone) => visit(zone),
            Self::Split { first, second, .. } => {
                first.for_each_zone_mut(visit);
                second.for_each_zone_mut(visit);
            }
        }
    }

    fn split_ratio_mut(&mut self, id: Uuid) -> Option<&mut f64> {
        match self {
            Self::Zone(_) => None,
            Self::Split {
                id: split_id,
                ratio,
                first,
                second,
                ..
            } => {
                if *split_id == id {
                    Some(ratio)
                } else {
                    first
                        .split_ratio_mut(id)
                        .or_else(|| second.split_ratio_mut(id))
                }
            }
        }
    }

    /// Retire la zone `id` : sa voisine prend la place de leur séparation (Z2).
    /// Renvoie `false` si la zone est la racine ou absente.
    fn remove_zone(&mut self, id: Uuid) -> bool {
        let Self::Split { first, second, .. } = self else {
            return false;
        };
        let replacement = if matches!(first.as_ref(), Self::Zone(zone) if zone.id == id) {
            Some(std::mem::replace(second.as_mut(), placeholder()))
        } else if matches!(second.as_ref(), Self::Zone(zone) if zone.id == id) {
            Some(std::mem::replace(first.as_mut(), placeholder()))
        } else {
            None
        };
        match replacement {
            Some(node) => {
                *self = node;
                true
            }
            None => first.remove_zone(id) || second.remove_zone(id),
        }
    }

    /// Remplace la zone `id` par une séparation entre elle et `added`.
    fn wrap_zone(&mut self, id: Uuid, side: Side, added: Zone) -> bool {
        match self {
            Self::Zone(zone) if zone.id == id => {
                let current = Self::Zone(zone.clone());
                let axis = match side {
                    Side::Right => Axis::Row,
                    Side::Bottom => Axis::Column,
                };
                *self = Self::split(axis, current, Self::Zone(added));
                true
            }
            Self::Zone(_) => false,
            Self::Split { first, second, .. } => {
                if first.wrap_zone(id, side, added.clone()) {
                    true
                } else {
                    second.wrap_zone(id, side, added)
                }
            }
        }
    }
}

/// Reste du chemin `path` sous `prefix` (lui-même ou un descendant) : `""`
/// pour lui-même, `"/x.yml"` pour un descendant.
fn within<'a>(path: &'a str, prefix: &str) -> Option<&'a str> {
    let rest = path.strip_prefix(prefix)?;
    (rest.is_empty() || rest.starts_with('/')).then_some(rest)
}

/// Dossier qui contient `path`, s'il n'est pas à la racine du projet.
fn parent(path: &str) -> Option<&str> {
    path.rsplit_once('/').map(|(folder, _)| folder)
}

/// Nœud provisoire, remplacé aussitôt (évite un `Option` dans l'arbre).
fn placeholder() -> Node {
    Node::Zone(Zone::new(Vec::new()))
}

/// Découpages vides du menu Fenêtre › Dispositions (F7).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "LayoutPreset"))]
#[serde(rename_all = "camelCase")]
pub enum Preset {
    One,
    TwoColumns,
    TwoRows,
    /// Une zone à gauche, deux l'une sous l'autre à droite.
    Three,
    /// Deux colonnes de deux zones.
    Four,
}

impl Preset {
    pub fn zone_count(self) -> usize {
        match self {
            Self::One => 1,
            Self::TwoColumns | Self::TwoRows => 2,
            Self::Three => 3,
            Self::Four => 4,
        }
    }
}

/// Disposition d'une fenêtre : l'arbre des zones et la zone active.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "WindowLayout"))]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    pub root: Node,
    pub active_zone: Uuid,
}

fn not_found(message: &str) -> CommandError {
    CommandError::new(CommandErrorKind::NotFound, message)
}

fn refused(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

/// Seule une page en liste et détail montre un élément choisi ([`ShownStep`]).
fn only_pages_show() -> CommandError {
    refused("Cet onglet n'a pas de liste où choisir cet élément.")
}

impl Layout {
    /// Une zone avec ces onglets.
    pub fn single(tabs: Vec<Tab>) -> Self {
        let zone = Zone::new(tabs);
        Self {
            active_zone: zone.id,
            root: Node::Zone(zone),
        }
    }

    /// Zones dans l'ordre de lecture (gauche puis droite, haut puis bas).
    pub fn zones(&self) -> Vec<&Zone> {
        let mut zones = Vec::new();
        self.root.collect_zones(&mut zones);
        zones
    }

    pub fn zone(&self, id: Uuid) -> Result<&Zone, CommandError> {
        self.zones()
            .into_iter()
            .find(|zone| zone.id == id)
            .ok_or_else(|| not_found("Cette zone n'existe plus."))
    }

    fn zone_mut(&mut self, id: Uuid) -> Result<&mut Zone, CommandError> {
        self.root
            .zone_mut(id)
            .ok_or_else(|| not_found("Cette zone n'existe plus."))
    }

    pub fn tabs(&self) -> Vec<&Tab> {
        self.zones()
            .into_iter()
            .flat_map(|zone| &zone.tabs)
            .collect()
    }

    /// Zone qui contient l'onglet `tab`.
    pub fn zone_of(&self, tab: Uuid) -> Option<Uuid> {
        self.zones()
            .into_iter()
            .find(|zone| zone.tabs.iter().any(|t| t.id == tab))
            .map(|zone| zone.id)
    }

    fn find_content(&self, content: &Content) -> Option<(Uuid, Uuid)> {
        self.zones().into_iter().find_map(|zone| {
            zone.tabs
                .iter()
                .find(|tab| tab.content == *content)
                .map(|tab| (zone.id, tab.id))
        })
    }

    /// Ouvre un contenu dans `zone` (ou la zone active) ; déjà ouvert, il est
    /// seulement activé (Z3). Renvoie l'onglet.
    pub fn open(&mut self, content: Content, zone: Option<Uuid>) -> Result<Uuid, CommandError> {
        self.open_tab(content, zone, false)
    }

    /// Ouvre un contenu, en aperçu si `preview` (1.3-a) : l'aperçu de la zone est
    /// remplacé sur place (R1). Un contenu déjà ouvert est activé ; ouvert sans
    /// aperçu (double-clic), il devient permanent (R3).
    pub fn open_tab(
        &mut self,
        content: Content,
        zone: Option<Uuid>,
        preview: bool,
    ) -> Result<Uuid, CommandError> {
        if let Some((zone_id, tab_id)) = self.find_content(&content) {
            self.activate(zone_id, tab_id)?;
            if !preview {
                self.pin(tab_id)?;
            }
            return Ok(tab_id);
        }
        let target = zone.unwrap_or(self.active_zone);
        let mut tab = Tab::new(content);
        tab.preview = preview;
        let id = tab.id;
        if preview {
            let found = self.zone_mut(target)?;
            if let Some(index) = found.tabs.iter().position(|t| t.preview) {
                let replaced = std::mem::replace(&mut found.tabs[index], tab);
                found.recent.retain(|t| *t != replaced.id);
                found.active_tab = Some(id);
                found.touch(id);
                self.active_zone = target;
                return Ok(id);
            }
        }
        self.insert(target, tab, None)?;
        Ok(id)
    }

    /// [`Self::open_tab`], sur l'étape `step` d'un test ou l'endpoint `step` d'un contrat s'il est
    /// donné (`docs/plan-test-une-page.md`, R2) ; sinon, l'onglet garde ce qu'il montrait.
    pub fn open_on(
        &mut self,
        content: Content,
        zone: Option<Uuid>,
        preview: bool,
        step: Option<ShownStep>,
    ) -> Result<Uuid, CommandError> {
        let tab = self.open_tab(content, zone, preview)?;
        if step.is_some() {
            self.show_step(tab, step)?;
        }
        Ok(tab)
    }

    fn tab_mut(&mut self, tab: Uuid) -> Result<&mut Tab, CommandError> {
        let zone = self
            .zone_of(tab)
            .ok_or_else(|| not_found("Cet onglet n'existe plus."))?;
        self.zone_mut(zone)?
            .tabs
            .iter_mut()
            .find(|t| t.id == tab)
            .ok_or_else(|| not_found("Cet onglet n'existe plus."))
    }

    /// L'onglet devient permanent : double-clic, modification, glisser (R3).
    pub fn pin(&mut self, tab: Uuid) -> Result<(), CommandError> {
        self.tab_mut(tab)?.preview = false;
        Ok(())
    }

    /// L'onglet d'un test montre cette étape, celui d'un contrat cet endpoint, celui d'une campagne,
    /// des exigences ou des anomalies cette ligne ; `None` : aucun en particulier.
    pub fn show_step(&mut self, tab: Uuid, step: Option<ShownStep>) -> Result<(), CommandError> {
        let found = self.tab_mut(tab)?;
        match &step {
            Some(shown) => found.check_step(shown)?,
            None if !found.content.has_list() => return Err(only_pages_show()),
            None => {}
        }
        found.step = step;
        Ok(())
    }

    /// L'onglet d'une requête devenue l'étape d'un test devient celui du test, sur cette étape :
    /// une étape n'a pas de page à elle (`docs/plan-test-une-page.md`, R2). Renvoie l'onglet du
    /// test.
    pub fn become_test(
        &mut self,
        tab: Uuid,
        test: &str,
        step: ShownStep,
    ) -> Result<Uuid, CommandError> {
        let Content::Request { project_id, .. } = &self.tab_mut(tab)?.content else {
            return Err(refused("Cet onglet n'est pas celui d'une requête."));
        };
        let mut wanted = Tab::new(Content::Test {
            project_id: *project_id,
            path: test.to_owned(),
        });
        wanted.check_step(&step)?;
        wanted.step = Some(step);
        self.replace(tab, wanted)
    }

    /// L'inverse : la requête que montre l'onglet d'un test n'en est plus une étape (reliée à son
    /// contrat, test devenu un dossier ordinaire), l'onglet devient le sien (R2). Renvoie l'onglet
    /// de la requête.
    pub fn become_request(&mut self, tab: Uuid) -> Result<Uuid, CommandError> {
        let found = self.tab_mut(tab)?;
        let (Content::Test { project_id, .. }, Some(ShownStep::Request { path })) =
            (&found.content, &found.step)
        else {
            return Err(refused("Cet onglet ne montre pas la requête d'un test."));
        };
        let wanted = Tab::new(Content::Request {
            project_id: *project_id,
            path: path.clone(),
        });
        self.replace(tab, wanted)
    }

    /// L'onglet `tab` montre ce que montre `wanted`, à la même place. Si c'est déjà ouvert dans la
    /// fenêtre, il se ferme et, s'il était affiché, l'autre onglet prend sa place à l'écran.
    /// Renvoie l'onglet qui montre `wanted`.
    fn replace(&mut self, tab: Uuid, wanted: Tab) -> Result<Uuid, CommandError> {
        let zone_id = self
            .zone_of(tab)
            .ok_or_else(|| not_found("Cet onglet n'existe plus."))?;
        let Some((open_zone, open)) = self.find_content(&wanted.content) else {
            let found = self.tab_mut(tab)?;
            found.content = wanted.content;
            found.step = wanted.step;
            return Ok(tab);
        };
        let shown = self.zone(zone_id)?.active_tab == Some(tab);
        let active_zone = self.active_zone;
        self.take(tab)?;
        if shown {
            if wanted.step.is_some() {
                self.show_step(open, wanted.step)?;
            }
            self.activate(open_zone, open)?;
            // Une autre zone avait le focus : elle le garde.
            if active_zone != zone_id && self.zone(active_zone).is_ok() {
                self.active_zone = active_zone;
            }
        }
        Ok(open)
    }

    /// Remet chaque zone en ordre (lecture de `windows.json`).
    pub fn repair(&mut self) {
        self.root.for_each_zone_mut(&mut Zone::repair);
        if self.zone(self.active_zone).is_err() {
            self.active_zone = self.zones().first().map_or(self.active_zone, |z| z.id);
        }
    }

    /// Active un onglet et sa zone ; il passe en tête de l'ordre d'utilisation (R5).
    pub fn activate(&mut self, zone: Uuid, tab: Uuid) -> Result<(), CommandError> {
        let target = self.zone_mut(zone)?;
        if !target.tabs.iter().any(|t| t.id == tab) {
            return Err(not_found("Cet onglet n'existe plus."));
        }
        target.active_tab = Some(tab);
        target.touch(tab);
        self.active_zone = zone;
        Ok(())
    }

    /// Range un onglet dans une zone, à `index` ou à la fin, et l'active. Un
    /// contenu déjà ouvert ailleurs dans la fenêtre est seulement activé (Z3), sur l'étape que
    /// montrait l'onglet.
    pub fn insert(
        &mut self,
        zone: Uuid,
        tab: Tab,
        index: Option<usize>,
    ) -> Result<(), CommandError> {
        self.zone(zone)?;
        if let Some((zone_id, tab_id)) = self.find_content(&tab.content) {
            if tab.step.is_some() {
                self.show_step(tab_id, tab.step)?;
            }
            return self.activate(zone_id, tab_id);
        }
        let target = self.zone_mut(zone)?;
        let at = index.unwrap_or(target.tabs.len()).min(target.tabs.len());
        let id = tab.id;
        target.active_tab = Some(id);
        target.tabs.insert(at, tab);
        target.touch(id);
        target.repair();
        self.active_zone = zone;
        Ok(())
    }

    /// Retire un onglet ; une zone vidée disparaît, sauf la dernière (Z2).
    pub fn take(&mut self, tab: Uuid) -> Result<Tab, CommandError> {
        let zone_id = self
            .zone_of(tab)
            .ok_or_else(|| not_found("Cet onglet n'existe plus."))?;
        let zone = self.zone_mut(zone_id)?;
        let index = zone
            .tabs
            .iter()
            .position(|t| t.id == tab)
            .ok_or_else(|| not_found("Cet onglet n'existe plus."))?;
        let removed = zone.tabs.remove(index);
        zone.recent.retain(|id| *id != tab);
        zone.repair_active(index);
        if zone.tabs.is_empty() {
            self.remove_zone(zone_id);
        }
        Ok(removed)
    }

    /// Retire une zone (Z2) ; la dernière reste, vidée. Renvoie ses onglets.
    pub fn take_zone(&mut self, zone: Uuid) -> Result<Zone, CommandError> {
        let taken = self.zone(zone)?.clone();
        if !self.remove_zone(zone) {
            let only = self.zone_mut(zone)?;
            only.tabs.clear();
            only.active_tab = None;
        }
        Ok(taken)
    }

    fn remove_zone(&mut self, zone: Uuid) -> bool {
        let removed = self.root.remove_zone(zone);
        if removed && self.active_zone == zone {
            self.active_zone = self.zones().first().map_or(zone, |z| z.id);
        }
        removed
    }

    /// Ferme un onglet (F1).
    pub fn close(&mut self, tab: Uuid) -> Result<(), CommandError> {
        self.take(tab).map(|_| ())
    }

    /// Déplace un onglet de la fenêtre dans une autre de ses zones (F3) ; il
    /// devient permanent (R3).
    pub fn move_tab(
        &mut self,
        tab: Uuid,
        zone: Uuid,
        index: Option<usize>,
    ) -> Result<(), CommandError> {
        self.zone(zone)?;
        let source = self
            .zone_of(tab)
            .ok_or_else(|| not_found("Cet onglet n'existe plus."))?;
        if source == zone {
            let target = self.zone_mut(zone)?;
            let from = target
                .tabs
                .iter()
                .position(|t| t.id == tab)
                .ok_or_else(|| not_found("Cet onglet n'existe plus."))?;
            let mut moved = target.tabs.remove(from);
            moved.preview = false;
            let at = index.unwrap_or(target.tabs.len()).min(target.tabs.len());
            target.tabs.insert(at, moved);
            return self.activate(zone, tab);
        }
        let mut moved = self.take(tab)?;
        moved.preview = false;
        self.insert(zone, moved, index)
    }

    /// Ouvre l'onglet `tab` dans une nouvelle zone, à droite ou en dessous de
    /// `zone` (F2, F3). Au plus [`MAX_ZONES`] zones (Z1).
    pub fn split(&mut self, zone: Uuid, tab: Uuid, side: Side) -> Result<Uuid, CommandError> {
        self.zone(zone)?;
        if self.zones().len() >= MAX_ZONES {
            return Err(refused(format!(
                "Au plus {MAX_ZONES} zones par fenêtre : fermez ou détachez une zone d'abord."
            )));
        }
        let source = self
            .zone_of(tab)
            .ok_or_else(|| not_found("Cet onglet n'existe plus."))?;
        if source == zone && self.zone(zone)?.tabs.len() == 1 {
            return Err(refused(
                "Seul onglet de sa zone : il n'y a rien à diviser. Glissez-le dans une autre zone.",
            ));
        }
        let mut moved = self.take(tab)?;
        moved.preview = false;
        let added = Zone::new(vec![moved]);
        let added_id = added.id;
        if !self.root.wrap_zone(zone, side, added) {
            return Err(not_found("Cette zone n'existe plus."));
        }
        self.active_zone = added_id;
        Ok(added_id)
    }

    /// Règle une séparation (F4) ; la proportion reste entre 10 % et 90 % (Z4).
    pub fn resize(&mut self, split: Uuid, ratio: f64) -> Result<(), CommandError> {
        let value = self
            .root
            .split_ratio_mut(split)
            .ok_or_else(|| not_found("Cette séparation n'existe plus."))?;
        *value = if ratio.is_finite() {
            ratio.clamp(MIN_RATIO, MAX_RATIO)
        } else {
            0.5
        };
        Ok(())
    }

    pub fn set_placement(&mut self, zone: Uuid, placement: Placement) -> Result<(), CommandError> {
        self.zone_mut(zone)?.placement = placement;
        Ok(())
    }

    /// Applique un découpage (F7) : les onglets des zones existantes vont, dans
    /// l'ordre, dans les nouvelles zones ; le surplus rejoint la dernière.
    pub fn apply_preset(&mut self, preset: Preset) {
        let old: Vec<Zone> = self.zones().into_iter().cloned().collect();
        let count = preset.zone_count();
        let mut zones: Vec<Zone> = (0..count).map(|_| Zone::new(Vec::new())).collect();
        for (index, zone) in old.into_iter().enumerate() {
            let target = &mut zones[index.min(count - 1)];
            if target.tabs.is_empty() {
                target.placement = zone.placement;
                target.active_tab = zone.active_tab;
            }
            target.tabs.extend(zone.tabs);
            target.recent.extend(zone.recent);
            if target.active_tab.is_none() {
                target.active_tab = target.tabs.first().map(|tab| tab.id);
            }
        }
        for zone in &mut zones {
            zone.repair();
        }
        self.active_zone = zones[0].id;
        let mut nodes = zones.into_iter().map(Node::Zone);
        let mut next = || nodes.next().unwrap_or_else(placeholder);
        self.root = match preset {
            Preset::One => next(),
            Preset::TwoColumns => Node::split(Axis::Row, next(), next()),
            Preset::TwoRows => Node::split(Axis::Column, next(), next()),
            Preset::Three => {
                let left = next();
                let right = Node::split(Axis::Column, next(), next());
                Node::split(Axis::Row, left, right)
            }
            Preset::Four => {
                // Ordre de lecture des zones : colonne de gauche, puis de droite.
                let left = Node::split(Axis::Column, next(), next());
                let right = Node::split(Axis::Column, next(), next());
                Node::split(Axis::Row, left, right)
            }
        };
    }

    /// Accueille des onglets dans la zone active, sans doublon (Z3, Z6) ; ils
    /// deviennent permanents (R3).
    pub fn absorb(&mut self, tabs: Vec<Tab>) -> Result<(), CommandError> {
        let target = self.active_zone;
        for mut tab in tabs {
            tab.preview = false;
            self.insert(target, tab, None)?;
        }
        Ok(())
    }

    /// Renomme le chemin des requêtes `from` (fichier ou dossier) en `to`. L'étape montrée par
    /// l'onglet d'un test suit ; sa requête sortie du test, elle est oubliée (R1). L'endpoint
    /// montré par celui d'un contrat suit de même, où que sa requête soit rangée.
    pub fn rename_path(&mut self, project_id: Uuid, from: &str, to: &str) {
        let renamed = |path: &mut String| {
            if let Some(rest) = within(path, from) {
                *path = format!("{to}{rest}");
            }
        };
        self.root.for_each_zone_mut(&mut |zone| {
            for tab in &mut zone.tabs {
                if tab.content.project_id() != Some(project_id) {
                    continue;
                }
                if let Content::Request { path, .. }
                | Content::Test { path, .. }
                | Content::Folder { path, .. } = &mut tab.content
                {
                    renamed(path);
                }
                if let Some(ShownStep::Request { path }) = &mut tab.step {
                    renamed(path);
                }
                tab.repair_step();
            }
        });
    }

    /// Ferme les onglets des requêtes ou du contrat situés à `path` (fichier ou dossier) ;
    /// l'onglet d'un test oublie l'étape dont la requête a disparu (R1), celui d'un contrat
    /// l'endpoint.
    pub fn close_path(&mut self, project_id: Uuid, path: &str) {
        self.root.for_each_zone_mut(&mut |zone| {
            for tab in &mut zone.tabs {
                if tab.content.project_id() == Some(project_id)
                    && matches!(&tab.step, Some(ShownStep::Request { path: shown })
                        if within(shown, path).is_some())
                {
                    tab.step = None;
                }
            }
        });
        let ids: Vec<Uuid> = self
            .tabs()
            .into_iter()
            .filter(|tab| match &tab.content {
                Content::Request {
                    project_id: id,
                    path: tab_path,
                }
                | Content::Contract {
                    project_id: id,
                    path: tab_path,
                }
                | Content::Test {
                    project_id: id,
                    path: tab_path,
                }
                | Content::Folder {
                    project_id: id,
                    path: tab_path,
                } => *id == project_id && within(tab_path, path).is_some(),
                Content::Home { .. }
                | Content::Run { .. }
                | Content::Result
                | Content::ImportReport { .. }
                | Content::Environments { .. }
                | Content::Mock { .. }
                | Content::Product { .. }
                | Content::Requirements { .. }
                | Content::Requirement { .. }
                | Content::Validation { .. }
                | Content::Campaign { .. }
                | Content::TestPlan { .. }
                | Content::Anomalies { .. }
                | Content::Anomaly { .. }
                | Content::Pv { .. }
                | Content::Dashboard { .. }
                | Content::Review { .. }
                | Content::Agent { .. }
                | Content::Security { .. }
                | Content::Load { .. } => false,
            })
            .map(|tab| tab.id)
            .collect();
        for id in ids {
            let _ = self.take(id);
        }
    }

    /// Retire les onglets d'un projet oublié.
    pub fn forget_project(&mut self, project_id: Uuid) {
        let ids: Vec<Uuid> = self
            .tabs()
            .into_iter()
            .filter(|tab| tab.content.project_id() == Some(project_id))
            .map(|tab| tab.id)
            .collect();
        for id in ids {
            let _ = self.take(id);
        }
    }
}
