//! Produits et versions métier (`docs/plan-v7.md`, lot A, PV1 à PV3, R2) : règles pures sur
//! le contenu de `recette/produits.yml`. L'ordre des versions est celui de la liste (R2) : une
//! version se place où l'on veut, numéro (« v3.1 ») ou libellé (« Lot remboursement »).

use serde::{Deserialize, Serialize};

use crate::error::{CommandError, CommandErrorKind};
use crate::tree::slug;

/// Format du fichier des produits.
pub const FORMAT: u32 = 1;
/// Longueur maximale d'un nom de produit ou d'un numéro de version.
pub const MAX_NAME: usize = 60;

/// Produits d'un projet, dans l'ordre de la barre latérale.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Products {
    #[serde(default = "format")]
    pub format: u32,
    #[serde(default)]
    pub products: Vec<Product>,
}

const fn format() -> u32 {
    FORMAT
}

/// Ce que l'on valide (6.1) : un nom et ses versions métier ordonnées.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Product {
    /// Identifiant stable, tiré du nom à la création.
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub versions: Vec<Version>,
}

/// État d'une version métier (6.1-a).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ProductVersionState"))]
#[serde(rename_all = "camelCase")]
pub enum VersionState {
    #[default]
    Planned,
    InProgress,
    Delivered,
}

/// Contrat d'une version : son fichier et la version qu'elle en attend (6.1-a).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ContractPin {
    /// Chemin relatif au projet : `contracts/commandes.yaml`.
    pub file: String,
    pub version: String,
}

/// Version métier d'un produit (6.1-a, 6.1-b). Dates au format `AAAA-MM-JJ`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ProductVersion"))]
#[serde(rename_all = "camelCase")]
pub struct Version {
    /// Identifiant stable, unique dans le projet (étiquette `version:` d'un test, Q3).
    pub id: String,
    /// Numéro ou libellé court : « v3.1 », « Lot remboursement ».
    pub number: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub state: VersionState,
    /// Échéance prévue.
    #[serde(default)]
    pub due: String,
    /// Date de livraison (« Marquer livrée »).
    #[serde(default)]
    pub delivered: String,
    /// Date de validation (campagnes, lot C).
    #[serde(default)]
    pub validated: String,
    #[serde(default)]
    pub contracts: Vec<ContractPin>,
}

/// Contrats d'une nouvelle version (6.1-c, « Contrats »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "VersionContracts"))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ContractsFrom {
    /// « Reprendre ceux de v3.1 ».
    Version { id: String },
    /// « Versions actuelles des contrats du projet ».
    Project,
    /// « Aucun ».
    None,
}

/// « Nouvelle version » (6.1-c).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct NewVersion {
    pub number: String,
    #[serde(default)]
    pub label: String,
    /// Version après laquelle elle se place ; `None` : en tête de la liste.
    pub after: Option<String>,
    #[serde(default)]
    pub due: String,
    pub contracts: ContractsFrom,
}

/// Ce qui se modifie sur place dans la vue d'une version (6.1-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct VersionEdit {
    pub number: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub due: String,
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

fn not_found(what: &str) -> CommandError {
    CommandError::new(
        CommandErrorKind::NotFound,
        format!("{what} n'existe plus dans ce projet."),
    )
}

fn same(a: &str, b: &str) -> bool {
    a.trim().to_lowercase() == b.trim().to_lowercase()
}

/// Nom de produit ou numéro de version nettoyé, refusé vide ou trop long.
fn clean_name(text: &str, what: &str) -> Result<String, CommandError> {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.is_empty() {
        return Err(invalid(format!("Donnez un {what}.")));
    }
    if text.chars().count() > MAX_NAME {
        return Err(invalid(format!(
            "Le {what} ne dépasse pas {MAX_NAME} caractères."
        )));
    }
    Ok(text)
}

/// Nom de produit propre, ou pourquoi il est refusé.
pub fn product_name(text: &str) -> Result<String, CommandError> {
    clean_name(text, "nom de produit")
}

/// Numéro ou libellé de version propre, ou pourquoi il est refusé.
pub fn version_number(text: &str) -> Result<String, CommandError> {
    clean_name(text, "numéro ou libellé de version")
}

/// Date `AAAA-MM-JJ` valide, ou vide.
pub fn check_date(date: &str) -> Result<String, CommandError> {
    let date = date.trim();
    if date.is_empty() {
        return Ok(String::new());
    }
    let parts: Vec<&str> = date.split('-').collect();
    let ok = parts.len() == 3
        && parts[0].len() == 4
        && parts[1].len() == 2
        && parts[2].len() == 2
        && parts.iter().all(|p| p.chars().all(|c| c.is_ascii_digit()))
        && matches!(parts[1].parse::<u32>(), Ok(1..=12))
        && matches!(parts[2].parse::<u32>(), Ok(1..=31));
    if ok {
        Ok(date.to_owned())
    } else {
        Err(invalid(format!(
            "« {date} » n'est pas une date (AAAA-MM-JJ)."
        )))
    }
}

impl Product {
    /// Sa version de ce numéro, sans tenir compte de la casse.
    pub fn version_named(&self, number: &str) -> Option<&Version> {
        self.versions.iter().find(|v| same(&v.number, number))
    }
}

impl Products {
    /// Le produit de ce nom, sans tenir compte de la casse.
    pub fn named(&self, name: &str) -> Option<&Product> {
        self.products.iter().find(|p| same(&p.name, name))
    }

    /// Un produit, par son identifiant.
    pub fn product(&self, id: &str) -> Result<&Product, CommandError> {
        self.products
            .iter()
            .find(|p| p.id == id)
            .ok_or_else(|| not_found("Ce produit"))
    }

    fn product_mut(&mut self, id: &str) -> Result<&mut Product, CommandError> {
        self.products
            .iter_mut()
            .find(|p| p.id == id)
            .ok_or_else(|| not_found("Ce produit"))
    }

    /// Une version, tous produits confondus, avec son produit.
    pub fn version(&self, id: &str) -> Option<(&Product, &Version)> {
        self.products
            .iter()
            .find_map(|p| p.versions.iter().find(|v| v.id == id).map(|v| (p, v)))
    }

    fn free_id(&self, base: &str, fallback: &str) -> String {
        let base = if base.is_empty() { fallback } else { base };
        let taken = |id: &str| {
            self.products
                .iter()
                .any(|p| p.id == id || p.versions.iter().any(|v| v.id == id))
        };
        let mut id = base.to_owned();
        let mut n = 2;
        while taken(&id) {
            id = format!("{base}-{n}");
            n += 1;
        }
        id
    }

    /// PV1 : crée un produit (nom unique sans tenir compte de la casse) ; rend son identifiant.
    pub fn create_product(&mut self, name: &str) -> Result<String, CommandError> {
        let name = product_name(name)?;
        if self.named(&name).is_some() {
            return Err(CommandError::new(
                CommandErrorKind::NameTaken,
                format!("Le produit « {name} » existe déjà."),
            ));
        }
        let id = self.free_id(&slug(&name), "produit");
        self.products.push(Product {
            id: id.clone(),
            name,
            versions: Vec::new(),
        });
        Ok(id)
    }

    /// Renomme un produit ; son identifiant ne change pas.
    pub fn rename_product(&mut self, id: &str, name: &str) -> Result<(), CommandError> {
        let name = product_name(name)?;
        if self
            .products
            .iter()
            .any(|p| p.id != id && same(&p.name, &name))
        {
            return Err(CommandError::new(
                CommandErrorKind::NameTaken,
                format!("Le produit « {name} » existe déjà."),
            ));
        }
        self.product_mut(id)?.name = name;
        Ok(())
    }

    /// Retire un produit et ses versions.
    pub fn delete_product(&mut self, id: &str) -> Result<Product, CommandError> {
        let index = self
            .products
            .iter()
            .position(|p| p.id == id)
            .ok_or_else(|| not_found("Ce produit"))?;
        Ok(self.products.remove(index))
    }

    /// PV2 : ajoute une version à sa place (6.1-c) ; `project` donne les contrats actuels du
    /// projet. Rend son identifiant.
    pub fn add_version(
        &mut self,
        product: &str,
        new: &NewVersion,
        project: &[ContractPin],
    ) -> Result<String, CommandError> {
        let number = version_number(&new.number)?;
        let due = check_date(&new.due)?;
        let current = self.product(product)?;
        if current.version_named(&number).is_some() {
            return Err(CommandError::new(
                CommandErrorKind::NameTaken,
                format!("La version « {number} » existe déjà dans {}.", current.name),
            ));
        }
        let index = match &new.after {
            None => 0,
            Some(after) => {
                current
                    .versions
                    .iter()
                    .position(|v| &v.id == after)
                    .ok_or_else(|| not_found("La version choisie pour la position"))?
                    + 1
            }
        };
        let contracts = match &new.contracts {
            ContractsFrom::Version { id } => current
                .versions
                .iter()
                .find(|v| &v.id == id)
                .ok_or_else(|| not_found("La version dont reprendre les contrats"))?
                .contracts
                .clone(),
            ContractsFrom::Project => project.to_vec(),
            ContractsFrom::None => Vec::new(),
        };
        let id = self.free_id(
            &format!("{}-{}", current.id, slug(&number)),
            &format!("{}-version", current.id),
        );
        let version = Version {
            id: id.clone(),
            number,
            label: new.label.trim().to_owned(),
            state: VersionState::Planned,
            due,
            delivered: String::new(),
            validated: String::new(),
            contracts,
        };
        self.product_mut(product)?.versions.insert(index, version);
        Ok(id)
    }

    /// Le produit nommé `name` et sa version `number`, créés s'ils manquent (anomalie signalée
    /// dans un projet sans version, 6.4-a) ; la version se place à la fin, avec les contrats
    /// actuels du projet. Rend leurs identifiants.
    pub fn ensure_version(
        &mut self,
        name: &str,
        number: &str,
        project: &[ContractPin],
    ) -> Result<(String, String), CommandError> {
        let name = product_name(name)?;
        let number = version_number(number)?;
        let known = self.named(&name);
        let version = known.and_then(|p| p.version_named(&number));
        if let (Some(product), Some(version)) = (known, version) {
            return Ok((product.id.clone(), version.id.clone()));
        }
        let after = known.and_then(|p| p.versions.last()).map(|v| v.id.clone());
        let product = match known {
            Some(product) => product.id.clone(),
            None => self.create_product(&name)?,
        };
        let new = NewVersion {
            number,
            label: String::new(),
            after,
            due: String::new(),
            contracts: ContractsFrom::Project,
        };
        let version = self.add_version(&product, &new, project)?;
        Ok((product, version))
    }

    fn version_mut(&mut self, product: &str, id: &str) -> Result<&mut Version, CommandError> {
        self.product_mut(product)?
            .versions
            .iter_mut()
            .find(|v| v.id == id)
            .ok_or_else(|| not_found("Cette version"))
    }

    /// Modifie numéro, libellé et échéance d'une version ; son identifiant ne change pas.
    pub fn edit_version(
        &mut self,
        product: &str,
        id: &str,
        edit: &VersionEdit,
    ) -> Result<(), CommandError> {
        let number = version_number(&edit.number)?;
        let due = check_date(&edit.due)?;
        let current = self.product(product)?;
        if current
            .versions
            .iter()
            .any(|v| v.id != id && same(&v.number, &number))
        {
            return Err(CommandError::new(
                CommandErrorKind::NameTaken,
                format!("La version « {number} » existe déjà dans {}.", current.name),
            ));
        }
        let version = self.version_mut(product, id)?;
        version.number = number;
        version.label = edit.label.trim().to_owned();
        version.due = due;
        Ok(())
    }

    /// Change l'état d'une version (« Marquer livrée ») : livrée, elle prend la date du jour si
    /// elle n'en a pas ; revenue en arrière, elle perd sa date de livraison.
    pub fn set_state(
        &mut self,
        product: &str,
        id: &str,
        state: VersionState,
        today: &str,
    ) -> Result<(), CommandError> {
        let version = self.version_mut(product, id)?;
        version.state = state;
        if state == VersionState::Delivered {
            if version.delivered.is_empty() {
                version.delivered = today.to_owned();
            }
        } else {
            version.delivered.clear();
        }
        Ok(())
    }

    /// PV2 : nouvel ordre des versions (⋮⋮) : `ids` est une permutation des versions (R2).
    pub fn reorder(&mut self, product: &str, ids: &[String]) -> Result<(), CommandError> {
        let current = self.product_mut(product)?;
        let mut sorted: Vec<&String> = ids.iter().collect();
        sorted.sort();
        sorted.dedup();
        let mut known: Vec<&String> = current.versions.iter().map(|v| &v.id).collect();
        known.sort();
        if sorted.len() != ids.len() || sorted != known {
            return Err(invalid(
                "Les versions ont changé entre-temps : relisez la liste.",
            ));
        }
        let mut versions = std::mem::take(&mut current.versions);
        for id in ids {
            if let Some(index) = versions.iter().position(|v| &v.id == id) {
                current.versions.push(versions.remove(index));
            }
        }
        Ok(())
    }

    /// Retire une version.
    pub fn delete_version(&mut self, product: &str, id: &str) -> Result<(), CommandError> {
        let current = self.product_mut(product)?;
        let index = current
            .versions
            .iter()
            .position(|v| v.id == id)
            .ok_or_else(|| not_found("Cette version"))?;
        current.versions.remove(index);
        Ok(())
    }
}
