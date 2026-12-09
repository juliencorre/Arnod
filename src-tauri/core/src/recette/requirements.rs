//! Exigences (`docs/plan-v7.md`, lot B, EX1 et EX2, R3 à R5) : règles pures sur une exigence,
//! ses critères et son cycle de vie. Une exigence est en vigueur dans une version V si elle est
//! créée en V ou avant, et sans fin avant V (R3), dans l'ordre de la liste des versions (R2).
//! Un identifiant d'exigence ou de critère n'est jamais réutilisé (R5).

use serde::{Deserialize, Serialize};

use super::products::{Product, Products};
use crate::error::{CommandError, CommandErrorKind};

/// Format d'un fichier d'exigence.
pub const FORMAT: u32 = 1;
/// Début de tout identifiant d'exigence.
pub const PREFIX: &str = "EX-";
/// Longueur maximale d'un intitulé.
pub const MAX_TITLE: usize = 120;

/// Nature d'une exigence (6.2-a).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum RequirementKind {
    #[default]
    Business,
    Security,
    Operations,
    Regulatory,
}

impl RequirementKind {
    /// Libellé de l'interface (« Métier »…), pour « Ce qui change ».
    pub const fn label(self) -> &'static str {
        match self {
            Self::Business => "Métier",
            Self::Security => "Sécurité",
            Self::Operations => "Exploitation",
            Self::Regulatory => "Réglementaire",
        }
    }
}

/// Criticité d'une exigence (6.2-a).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum Criticality {
    Critical,
    High,
    #[default]
    Medium,
    Low,
}

impl Criticality {
    pub const fn label(self) -> &'static str {
        match self {
            Self::Critical => "Critique",
            Self::High => "Haute",
            Self::Medium => "Moyenne",
            Self::Low => "Basse",
        }
    }
}

/// Critère d'acceptation : son identifiant (`C4`) ne change jamais.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Criterion {
    pub id: String,
    pub text: String,
}

/// Une exigence, telle qu'écrite dans `recette/exigences/<dossiers…>/<ID>.yml`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Requirement {
    #[serde(default = "format")]
    pub format: u32,
    /// `EX-PAI-012`.
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    /// Identifiant du produit (`recette/produits.yml`).
    pub product: String,
    #[serde(rename = "type", default)]
    pub kind: RequirementKind,
    #[serde(default)]
    pub criticality: Criticality,
    #[serde(default)]
    pub criteria: Vec<Criterion>,
    /// Dernier numéro de critère attribué : le suivant prend `C<n+1>` (R5).
    #[serde(default)]
    pub last_criterion: u32,
    /// Version métier de création (obligatoire).
    pub since: String,
    /// Dernière version où elle s'applique ; absente : toujours en vigueur.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub until: Option<String>,
    /// Exigence qu'elle remplace.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub replaces: Option<String>,
    /// Exigence qui la remplace.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub replaced_by: Option<String>,
    /// « SFD Paiement · §4.2 ».
    #[serde(default)]
    pub source: String,
    /// Endpoints concernés : « POST /payments ».
    #[serde(default)]
    pub endpoints: Vec<String>,
}

const fn format() -> u32 {
    FORMAT
}

/// Un critère saisi : `id` absent pour un critère nouveau.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CriterionDraft {
    pub id: Option<String>,
    pub text: String,
}

/// Ce qui se saisit dans la fiche (6.2-a ter, 6.2-b ter).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RequirementDraft {
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(rename = "type")]
    pub kind: RequirementKind,
    pub criticality: Criticality,
    pub criteria: Vec<CriterionDraft>,
    /// Dossier, relatif à `recette/exigences/` (`""` : la racine).
    #[serde(default)]
    pub folder: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub endpoints: Vec<String>,
}

/// « Nouvelle exigence » (6.2-a ter).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct NewRequirement {
    pub id: String,
    pub product: String,
    pub since: String,
    pub draft: RequirementDraft,
}

/// Une différence qui change le sens de l'exigence (6.2-b ter, « Ce qui change »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "RequirementChangeLine"))]
#[serde(rename_all = "camelCase")]
pub struct Change {
    /// `C2`, « Type », « Criticité ».
    pub what: String,
    /// Avant (vide pour un critère ajouté).
    pub before: String,
    /// Après (vide pour un critère retiré).
    pub after: String,
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

/// Identifiant d'exigence saisi : majuscules, chiffres et tirets, commençant par `EX-`.
pub fn check_id(raw: &str) -> Result<String, CommandError> {
    let id = raw.trim().to_uppercase();
    let ok = id.starts_with(PREFIX)
        && id.len() > PREFIX.len()
        && id.len() <= 30
        && id
            .chars()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '-')
        && !id.ends_with('-')
        && !id.contains("--");
    if ok {
        Ok(id)
    } else {
        Err(CommandError::new(
            CommandErrorKind::InvalidName,
            format!(
                "« {} » n'est pas un identifiant d'exigence : écrivez par exemple EX-PAI-016.",
                raw.trim()
            ),
        ))
    }
}

/// Préfixe (`PAI`) et numéro (`12`) d'un identifiant `EX-PAI-012`.
fn split_id(id: &str) -> Option<(&str, u32)> {
    let rest = id.strip_prefix(PREFIX)?;
    let (prefix, number) = rest.rsplit_once('-')?;
    let number = number.parse().ok()?;
    (!prefix.is_empty()).then_some((prefix, number))
}

/// Préfixe proposé pour une exigence d'un dossier (6.2-a ter, « d'après les EX-PAI
/// existants ») : celui des identifiants voisins (`nearby`, le plus proche d'abord), sinon tiré du
/// premier dossier (« Paiement » → `PAI`), sinon `GEN`.
pub fn prefix_for(nearby: &[&str], folder: &str) -> String {
    if let Some(prefix) = nearby.iter().find_map(|id| split_id(id).map(|(p, _)| p)) {
        return prefix.to_owned();
    }
    let first = folder.split('/').next().unwrap_or_default().trim();
    if first.is_empty() {
        return "GEN".to_owned();
    }
    let letters: String = crate::tree::slug(first)
        .chars()
        .filter(char::is_ascii_alphabetic)
        .take(3)
        .collect::<String>()
        .to_uppercase();
    if letters.len() >= 2 {
        letters
    } else {
        "GEN".to_owned()
    }
}

/// Identifiant libre suivant pour `prefix` : jamais un identifiant déjà pris, ni un retiré (R5).
pub fn next_id<'a>(prefix: &str, taken: impl IntoIterator<Item = &'a str>) -> String {
    let highest = taken
        .into_iter()
        .filter_map(split_id)
        .filter(|(p, _)| *p == prefix)
        .map(|(_, n)| n)
        .max()
        .unwrap_or(0);
    format!("{PREFIX}{prefix}-{:03}", highest + 1)
}

/// Critères d'une saisie : un critère gardé garde son identifiant, un nouveau prend le suivant
/// (R5) ; un critère vide est ignoré. Rend les critères et le dernier numéro attribué.
pub fn criteria_from(
    drafts: &[CriterionDraft],
    old: &[Criterion],
    last: u32,
) -> Result<(Vec<Criterion>, u32), CommandError> {
    let mut last = last.max(
        old.iter()
            .filter_map(|c| c.id.strip_prefix('C')?.parse::<u32>().ok())
            .max()
            .unwrap_or(0),
    );
    let mut out: Vec<Criterion> = Vec::new();
    for draft in drafts {
        let text = draft.text.trim();
        if text.is_empty() {
            continue;
        }
        let id = match &draft.id {
            Some(id) if old.iter().any(|c| c.id == *id) => {
                if out.iter().any(|c| c.id == *id) {
                    return Err(invalid(format!("Le critère {id} est en double.")));
                }
                id.clone()
            }
            Some(id) => {
                return Err(invalid(format!(
                    "Le critère {id} n'existe pas dans cette exigence."
                )));
            }
            None => {
                last += 1;
                format!("C{last}")
            }
        };
        out.push(Criterion {
            id,
            text: text.to_owned(),
        });
    }
    Ok((out, last))
}

fn clean_title(title: &str) -> Result<String, CommandError> {
    let title = title.trim();
    if title.is_empty() {
        return Err(invalid("Donnez un intitulé à l'exigence."));
    }
    if title.chars().count() > MAX_TITLE {
        return Err(invalid(format!(
            "L'intitulé dépasse {MAX_TITLE} caractères."
        )));
    }
    Ok(title.to_owned())
}

fn clean_list(items: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for item in items {
        let item = item.trim();
        if !item.is_empty() && !out.iter().any(|o| o == item) {
            out.push(item.to_owned());
        }
    }
    out
}

/// Position d'une version dans la liste de son produit.
fn position(product: &Product, version: &str) -> Option<usize> {
    product.versions.iter().position(|v| v.id == version)
}

fn version_of(product: &Product, version: &str) -> Result<usize, CommandError> {
    position(product, version).ok_or_else(|| {
        invalid(format!(
            "La version « {version} » n'est pas une version de {}.",
            product.name
        ))
    })
}

impl Requirement {
    /// Exigence créée depuis la fiche (6.2-a ter) ; `id` déjà vérifié libre.
    pub fn create(new: &NewRequirement, products: &Products) -> Result<Self, CommandError> {
        let id = check_id(&new.id)?;
        let product = products.product(&new.product)?;
        version_of(product, &new.since)?;
        let (criteria, last_criterion) = criteria_from(&new.draft.criteria, &[], 0)?;
        Ok(Self {
            format: FORMAT,
            id,
            title: clean_title(&new.draft.title)?,
            description: new.draft.description.trim().to_owned(),
            product: product.id.clone(),
            kind: new.draft.kind,
            criticality: new.draft.criticality,
            criteria,
            last_criterion,
            since: new.since.clone(),
            until: None,
            replaces: None,
            replaced_by: None,
            source: new.draft.source.trim().to_owned(),
            endpoints: clean_list(&new.draft.endpoints),
        })
    }

    /// Terminée : elle a une dernière version.
    pub const fn ended(&self) -> bool {
        self.until.is_some()
    }

    /// R3 : en vigueur dans `version` (créée en V ou avant, sans fin avant V).
    pub fn in_force(&self, product: &Product, version: &str) -> bool {
        let (Some(at), Some(since)) = (position(product, version), position(product, &self.since))
        else {
            return false;
        };
        since <= at
            && self
                .until
                .as_deref()
                .and_then(|u| position(product, u))
                .is_none_or(|until| at <= until)
    }

    /// Différences qui changent le sens (6.2-b ter) : un critère, le type ou la criticité.
    /// L'intitulé, la description, le dossier, la source et les endpoints n'en sont pas.
    pub fn changes(&self, draft: &RequirementDraft) -> Result<Vec<Change>, CommandError> {
        let (criteria, _) = criteria_from(&draft.criteria, &self.criteria, self.last_criterion)?;
        let mut out = Vec::new();
        for old in &self.criteria {
            match criteria.iter().find(|c| c.id == old.id) {
                Some(new) if new.text != old.text => out.push(Change {
                    what: old.id.clone(),
                    before: old.text.clone(),
                    after: new.text.clone(),
                }),
                Some(_) => {}
                None => out.push(Change {
                    what: old.id.clone(),
                    before: old.text.clone(),
                    after: String::new(),
                }),
            }
        }
        for new in &criteria {
            if !self.criteria.iter().any(|c| c.id == new.id) {
                out.push(Change {
                    what: new.id.clone(),
                    before: String::new(),
                    after: new.text.clone(),
                });
            }
        }
        if self.kind != draft.kind {
            out.push(Change {
                what: "Type".to_owned(),
                before: self.kind.label().to_owned(),
                after: draft.kind.label().to_owned(),
            });
        }
        if self.criticality != draft.criticality {
            out.push(Change {
                what: "Criticité".to_owned(),
                before: self.criticality.label().to_owned(),
                after: draft.criticality.label().to_owned(),
            });
        }
        Ok(out)
    }

    /// « Non, c'est une correction » : tout est mis à jour sur place.
    pub fn correct(&mut self, draft: &RequirementDraft) -> Result<(), CommandError> {
        let (criteria, last) = criteria_from(&draft.criteria, &self.criteria, self.last_criterion)?;
        self.title = clean_title(&draft.title)?;
        self.description = draft.description.trim().to_owned();
        self.kind = draft.kind;
        self.criticality = draft.criticality;
        self.criteria = criteria;
        self.last_criterion = last;
        self.source = draft.source.trim().to_owned();
        self.endpoints = clean_list(&draft.endpoints);
        Ok(())
    }

    /// « Terminer… » : `until` est la dernière version où elle s'applique, jamais avant sa
    /// création ; `None` la remet en vigueur (sauf si elle est remplacée).
    pub fn terminate(
        &mut self,
        product: &Product,
        until: Option<&str>,
    ) -> Result<(), CommandError> {
        match until {
            Some(until) => {
                let at = version_of(product, until)?;
                let since = version_of(product, &self.since)?;
                if at < since {
                    return Err(invalid(format!(
                        "{} est créée après cette version : elle ne peut pas y prendre fin.",
                        self.id
                    )));
                }
                self.until = Some(until.to_owned());
            }
            None => {
                if let Some(by) = &self.replaced_by {
                    return Err(invalid(format!(
                        "{} est remplacée par {by} : elle reste terminée.",
                        self.id
                    )));
                }
                self.until = None;
            }
        }
        Ok(())
    }

    /// « Oui, la règle change » (6.2-b ter) : celle-ci prend fin en `until`, une remplaçante
    /// `new_id` reprend la saisie à partir de la version suivante. Les critères gardent leurs
    /// identifiants, pour relier les tests critère par critère.
    pub fn replace(
        &mut self,
        product: &Product,
        draft: &RequirementDraft,
        until: &str,
        new_id: &str,
    ) -> Result<Self, CommandError> {
        if self.ended() {
            return Err(invalid(format!(
                "{} est déjà terminée : modifiez-la comme une correction.",
                self.id
            )));
        }
        let at = version_of(product, until)?;
        let next = product.versions.get(at + 1).ok_or_else(|| {
            invalid(format!(
                "Aucune version ne suit {} : ajoutez-la d'abord à {}.",
                product.versions[at].number, product.name
            ))
        })?;
        let mut replacement = self.clone();
        replacement.correct(draft)?;
        replacement.id = check_id(new_id)?;
        replacement.since = next.id.clone();
        replacement.until = None;
        replacement.replaces = Some(self.id.clone());
        replacement.replaced_by = None;
        self.terminate(product, Some(until))?;
        self.replaced_by = Some(replacement.id.clone());
        Ok(replacement)
    }

    /// Copie sous un nouvel identifiant (« Dupliquer ») : en vigueur, sans lien de remplacement.
    pub fn duplicate(&self, new_id: &str) -> Result<Self, CommandError> {
        let mut copy = self.clone();
        copy.id = check_id(new_id)?;
        copy.title = format!("{} (copie)", self.title);
        copy.until = None;
        copy.replaces = None;
        copy.replaced_by = None;
        Ok(copy)
    }
}

/// Version proposée pour terminer une exigence (6.2-b quater, « Terminer en v3 ») : la dernière
/// version commencée (en cours ou livrée) qui n'est pas avant sa création, sinon sa création.
pub fn suggested_end(product: &Product, requirement: &Requirement) -> Option<String> {
    use super::products::VersionState;
    let since = position(product, &requirement.since)?;
    product
        .versions
        .iter()
        .enumerate()
        .skip(since)
        .rev()
        .find(|(_, v)| v.state != VersionState::Planned)
        .map_or_else(
            || Some(requirement.since.clone()),
            |(_, v)| Some(v.id.clone()),
        )
}
