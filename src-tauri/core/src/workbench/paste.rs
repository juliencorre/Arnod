//! Test créé d'après une saisie collée dans l'accueil d'un projet, ses secrets rangés au coffre
//! (`docs/plan-accueil-du-projet.md`, PA3, R2, R3). Un essai de « Non classés » range les siens de
//! même.

use std::collections::BTreeMap;

use serde::Serialize;

use super::{ProjectCtx, Workbench, secret_key};
use crate::curl::Ignored;
use crate::environment::{self, Environment};
use crate::error::CommandError;
use crate::local::{self, LocalData, LocalVar};
use crate::opencollection::ROOT_FILE;
use crate::request::inherit;
use crate::tree::undo::Undo;
use crate::tree::{self, paste};

/// Secret d'une commande cURL rangé au coffre : sa variable et l'en-tête d'où il vient, jamais sa
/// valeur.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct KeptSecret {
    /// Variable locale secrète qui le remplace (`token`).
    pub name: String,
    pub header: String,
}

/// Test créé d'après une saisie, et ce que sa requête ne porte pas.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct PastedTest {
    /// Dossier du test, à la racine du référentiel.
    pub folder: String,
    /// Requête de sa seule étape.
    pub step: String,
    pub secrets: Vec<KeptSecret>,
    /// Options de la commande cURL sans équivalent.
    pub ignored: Vec<Ignored>,
}

/// De quoi reprendre des secrets rangés : fichiers du projet, données locales et coffre d'avant.
struct Kept {
    files: Undo,
    locals: LocalData,
    vault: Vec<(String, Option<String>)>,
}

impl Workbench {
    /// Range `secrets` (nom et valeur) au coffre, en variables locales secrètes de
    /// l'environnement `env`, déclarées au besoin. Tout ou rien : un échec remet comme avant le
    /// coffre, l'environnement et les données locales.
    pub fn keep_secrets(
        &self,
        ctx: &ProjectCtx,
        env: &str,
        secrets: &BTreeMap<String, String>,
    ) -> Result<(), CommandError> {
        self.put_secrets(ctx, env, secrets).map(|_| ())
    }

    /// Crée à la racine du référentiel le test d'une étape que décrit `text`, une adresse ou une
    /// commande cURL (R2) ; ses secrets vont au coffre, dans l'environnement `env` (R3). Une saisie
    /// refusée, un coffre indisponible ou un fichier impossible à écrire ne laissent rien.
    pub fn create_from_text(
        &self,
        ctx: &ProjectCtx,
        text: &str,
        env: &str,
    ) -> Result<PastedTest, CommandError> {
        let read = paste::read(text, || self.known_values(ctx, env))?;
        let values: BTreeMap<String, String> = read
            .secrets
            .iter()
            .map(|secret| (secret.name.clone(), secret.value.clone()))
            .collect();
        let kept = if values.is_empty() {
            None
        } else {
            let kept = self.put_secrets(ctx, env, &values).map_err(|mut error| {
                error.message = format!("{} Le test n'est pas créé.", error.message);
                error
            })?;
            Some(kept)
        };
        let created = tree::create_test_from(&ctx.root, "", &read.name, vec![read.request])
            .inspect_err(|_| {
                if let Some(kept) = &kept {
                    self.take_back(ctx, kept);
                }
            })?;
        Ok(PastedTest {
            folder: created.folder,
            step: created.step,
            secrets: read
                .secrets
                .into_iter()
                .map(|secret| KeptSecret {
                    name: secret.name,
                    header: secret.header,
                })
                .collect(),
            ignored: read.ignored,
        })
    }

    /// Variables du projet et leur valeur, pour nommer un secret collé (R3) : celles de la
    /// collection, puis de l'environnement `env`. Une variable de la session l'emporte à l'envoi et
    /// disparaît avec elle : son nom est pris, sa valeur ne se reprend pas (`None`).
    fn known_values(
        &self,
        ctx: &ProjectCtx,
        env: &str,
    ) -> Result<BTreeMap<String, Option<String>>, CommandError> {
        let (variables, _) = self.variables(ctx, env)?;
        let mut known: BTreeMap<String, Option<String>> = inherit::folder_variables(&ctx.root, "")
            .into_iter()
            .map(|variable| (variable.name, Some(variable.value)))
            .collect();
        known.extend(variables.values.into_iter().map(|(k, v)| (k, Some(v))));
        known.extend(
            self.runtime_variables(ctx.id)
                .into_keys()
                .map(|name| (name, None)),
        );
        Ok(known)
    }

    fn put_secrets(
        &self,
        ctx: &ProjectCtx,
        env: &str,
        secrets: &BTreeMap<String, String>,
    ) -> Result<Kept, CommandError> {
        let environment = Self::find_environment(ctx, env)?;
        let mut kept = Kept {
            files: Undo::default(),
            locals: local::load(&ctx.data_dir, ctx.id),
            vault: Vec::new(),
        };
        match self.put_each(ctx, environment, secrets, &mut kept) {
            Ok(()) => Ok(kept),
            Err(error) => {
                self.take_back(ctx, &kept);
                Err(error)
            }
        }
    }

    /// Le coffre d'abord : s'il refuse, rien n'est encore écrit dans le projet.
    fn put_each(
        &self,
        ctx: &ProjectCtx,
        mut environment: Environment,
        secrets: &BTreeMap<String, String>,
        kept: &mut Kept,
    ) -> Result<(), CommandError> {
        for (name, value) in secrets {
            let key = secret_key(ctx, &environment.name, name);
            let before = self.secrets.get(&key)?;
            self.secrets.set(&key, value)?;
            kept.vault.push((key, before));
        }
        let missing: Vec<String> = secrets
            .keys()
            .filter(|name| !environment.locals.contains(name))
            .cloned()
            .collect();
        if !missing.is_empty() {
            // Une variable partagée du même nom céderait sa place à la locale.
            environment.variables.retain(|v| !missing.contains(&v.name));
            environment.locals.extend(missing);
            self.declare(ctx, &environment, kept)?;
        }
        let mut data = local::load(&ctx.data_dir, ctx.id);
        let vars = data.locals.entry(environment.name.clone()).or_default();
        vars.retain(|var| !secrets.contains_key(&var.name));
        vars.extend(secrets.keys().map(|name| LocalVar {
            name: name.clone(),
            value: None,
            secret: true,
        }));
        local::save(&ctx.data_dir, ctx.id, &data)
    }

    /// Enregistre `environment`, le texte d'avant de ses fichiers retenu dans `kept`.
    fn declare(
        &self,
        ctx: &ProjectCtx,
        environment: &Environment,
        kept: &mut Kept,
    ) -> Result<(), CommandError> {
        let before = environment::path_of(&ctx.root, &environment.name);
        for path in before.iter().cloned().chain([ctx.root.join(ROOT_FILE)]) {
            if let Ok(text) = std::fs::read_to_string(&path) {
                kept.files.restored(path, text);
            }
        }
        self.save_environment(ctx, environment, Some(&environment.name))?;
        // Un fichier qui ne portait pas le nom de l'environnement vient d'en changer.
        let after = environment::path_of(&ctx.root, &environment.name);
        if let Some(path) = after.filter(|path| before.as_ref() != Some(path)) {
            kept.files.created(path);
        }
        Ok(())
    }

    /// Remet comme avant [`Self::put_secrets`], au mieux : l'erreur d'origine est déjà rendue.
    fn take_back(&self, ctx: &ProjectCtx, kept: &Kept) {
        for (key, before) in kept.vault.iter().rev() {
            let _ = match before {
                Some(value) => self.secrets.set(key, value),
                None => self.secrets.delete(key),
            };
        }
        let _ = kept.files.apply();
        if local::load(&ctx.data_dir, ctx.id) != kept.locals {
            let _ = local::save(&ctx.data_dir, ctx.id, &kept.locals);
        }
    }
}

#[cfg(test)]
#[path = "paste_tests.rs"]
mod tests;
