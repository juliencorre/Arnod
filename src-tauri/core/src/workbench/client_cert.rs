//! V3 lot D (3.4-d, AU1 ; R9, R10) : certificat client d'un environnement, vu et changé par la
//! page des environnements, joint aux envois vers les serveurs listés.

use std::path::Path;
use std::sync::Arc;

use reqwest::Url;

use super::{ProjectCtx, Workbench};
use crate::environment;
use crate::error::{CommandError, CommandErrorKind};
use crate::network::client_cert::{self, ClientCert, ClientIdentity};

/// Taille maximale d'un fichier choisi comme certificat.
const MAX_FILE: u64 = 1024 * 1024;

impl Workbench {
    /// Certificat client de l'environnement `name` : serveurs listés par le projet, certificat
    /// importé sur ce poste (un fichier devenu illisible se lit comme absent).
    pub fn client_cert(&self, ctx: &ProjectCtx, name: &str) -> Result<ClientCert, CommandError> {
        let env = Self::find_environment(ctx, name)?;
        let installed = client_cert::load(&ctx.data_dir, self.secrets.as_ref(), ctx.id, &env.name)
            .ok()
            .flatten()
            .map(|(info, _, _)| info);
        Ok(ClientCert {
            domains: environment::client_cert_domains(&ctx.root, &env.name),
            installed,
            vault: client_cert::vault_name().to_owned(),
        })
    }

    /// Importe le PFX `file` pour l'environnement `name`, ouvert avec `passphrase` (R9).
    pub fn import_client_cert(
        &self,
        ctx: &ProjectCtx,
        name: &str,
        file: &Path,
        passphrase: &str,
    ) -> Result<ClientCert, CommandError> {
        let env = Self::find_environment(ctx, name)?;
        let size = std::fs::metadata(file)
            .map_err(|e| CommandError::io("Lecture du certificat impossible", file, &e))?
            .len();
        if size > MAX_FILE {
            return Err(CommandError::new(
                CommandErrorKind::InvalidRequest,
                "Ce fichier est trop gros pour un certificat (1 Mo au plus).",
            ));
        }
        let bytes = std::fs::read(file)
            .map_err(|e| CommandError::io("Lecture du certificat impossible", file, &e))?;
        let file_name = file.file_name().map_or_else(
            || "certificat.pfx".to_owned(),
            |n| n.to_string_lossy().into_owned(),
        );
        client_cert::import(
            &ctx.data_dir,
            self.secrets.as_ref(),
            ctx.id,
            &env.name,
            &file_name,
            &bytes,
            passphrase,
        )?;
        self.client_cert(ctx, &env.name)
    }

    /// Retire le certificat importé sur ce poste pour `name` ; les serveurs restent listés.
    pub fn remove_client_cert(
        &self,
        ctx: &ProjectCtx,
        name: &str,
    ) -> Result<ClientCert, CommandError> {
        let env = Self::find_environment(ctx, name)?;
        client_cert::remove(&ctx.data_dir, self.secrets.as_ref(), ctx.id, &env.name)?;
        self.client_cert(ctx, &env.name)
    }

    /// Fixe les serveurs auxquels `name` présente le certificat (R10), écrits dans le projet.
    pub fn set_client_cert_domains(
        &self,
        ctx: &ProjectCtx,
        name: &str,
        domains: &[String],
    ) -> Result<ClientCert, CommandError> {
        let env = Self::find_environment(ctx, name)?;
        environment::set_client_cert_domains(&ctx.root, &env.name, domains)?;
        self.client_cert(ctx, &env.name)
    }

    /// Certificat à présenter pour un envoi vers `url` depuis `environment` : seulement si son
    /// hôte est listé (R10) ; le coffre n'est lu que dans ce cas.
    pub(super) fn identity_for(
        &self,
        ctx: &ProjectCtx,
        environment: &str,
        url: &str,
    ) -> Option<Arc<ClientIdentity>> {
        let address = crate::websocket::http_url(url.trim()).unwrap_or_else(|_| url.to_owned());
        let host = Url::parse(&address).ok()?.host_str()?.to_ascii_lowercase();
        let domains = environment::client_cert_domains(&ctx.root, environment);
        if !domains
            .iter()
            .any(|domain| client_cert::host_matches(domain, &host))
        {
            return None;
        }
        let (info, chain, key) =
            client_cert::load(&ctx.data_dir, self.secrets.as_ref(), ctx.id, environment)
                .ok()
                .flatten()?;
        Some(Arc::new(ClientIdentity {
            fingerprint: info.fingerprint,
            chain,
            key,
            domains,
        }))
    }
}
