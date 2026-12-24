//! Ce qui refuserait les tests et dossiers glissés (`docs/plan-glisser-partout.md`, R2) : lu au
//! début du glissé, pour que l'exigence, la campagne ou le plan le montre au survol ; lu aussi à
//! l'ouverture d'« Ajouter à une campagne ▸ ». Le dépôt lui-même est revérifié
//! ([`super::req_links::cover`], [`super::selection::add`]).

use std::path::Path;

use serde::Serialize;

use super::camp_files::{self, Referential};
use super::products::Products;
use super::selection::{SelectionRefusal, new_to_campaign, new_to_plan};
use super::{req_files, req_links};
use crate::error::CommandError;

/// Ce qui refuse, et pourquoi ; tout le reste accepte.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DropRefusals {
    /// Vide si un dossier est glissé : seul un test couvre une exigence.
    pub requirements: Vec<RequirementRefusal>,
    pub campaigns: Vec<CampaignRefusal>,
    pub plans: Vec<PlanRefusal>,
}

/// Une exigence qui refuse le lien, entière ou pour certains critères.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RequirementRefusal {
    pub id: String,
    /// Elle a pris fin ; sinon, les tests glissés lui sont déjà liés.
    pub ended: bool,
    /// Critères que les tests glissés couvrent déjà ; tous, si elle a pris fin.
    pub criteria: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CampaignRefusal {
    pub version: String,
    pub id: String,
    pub reason: SelectionRefusal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct PlanRefusal {
    pub id: String,
    pub reason: SelectionRefusal,
}

/// Où les tests et dossiers `paths` n'ajouteraient rien, ou seraient refusés.
pub fn refusals(
    root: &Path,
    products: &Products,
    paths: &[String],
) -> Result<DropRefusals, CommandError> {
    let referential = Referential::read(root, products)?;
    let mut out = DropRefusals {
        requirements: requirements(root, &referential, paths),
        ..DropRefusals::default()
    };
    let plans = camp_files::plans(root, &mut Vec::new());
    for (id, plan) in &plans {
        if let Err(reason) = new_to_plan(plan, &referential.known, paths) {
            out.plans.push(PlanRefusal {
                id: id.clone(),
                reason,
            });
        }
    }
    for version in camp_files::validated_versions(root) {
        let Ok(loaded) = camp_files::load(root, &version) else {
            continue;
        };
        let known = referential.known_for(products, &version)?;
        for (id, campaign) in loaded.campaigns {
            let plan = campaign
                .plan
                .as_ref()
                .and_then(|id| plans.iter().find(|(known, _)| known == id));
            let plan = plan.map(|(_, plan)| plan);
            if let Err(reason) = new_to_campaign(&campaign, plan, &known, paths) {
                out.campaigns.push(CampaignRefusal {
                    version: version.clone(),
                    id,
                    reason,
                });
            }
        }
    }
    Ok(out)
}

fn requirements(
    root: &Path,
    referential: &Referential,
    paths: &[String],
) -> Vec<RequirementRefusal> {
    let tests: Option<Vec<&[String]>> = paths
        .iter()
        .map(|path| referential.tags.iter().find(|test| &test.path == path))
        .map(|test| test.map(|test| test.tags.as_slice()))
        .collect();
    let Some(tests) = tests else {
        return Vec::new();
    };
    let linked = |id: &str, criterion: Option<&str>| {
        tests
            .iter()
            .all(|tags| req_links::is_linked(tags, id, criterion))
    };
    req_files::scan(root)
        .entries
        .into_iter()
        .filter_map(|entry| {
            let requirement = entry.requirement;
            let ended = requirement.ended();
            (ended || linked(&requirement.id, None)).then(|| RequirementRefusal {
                criteria: requirement
                    .criteria
                    .iter()
                    .map(|criterion| criterion.id.clone())
                    .filter(|criterion| ended || linked(&requirement.id, Some(criterion)))
                    .collect(),
                id: requirement.id,
                ended,
            })
        })
        .collect()
}
