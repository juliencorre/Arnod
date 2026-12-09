//! Agent (`docs/plan-v9.md`, lot A : AG1 à AG4 ; R1 à R3 ; écrans 4.10-a à 4.10-e).
//!
//! L'agent appelle l'API Messages d'Anthropic depuis le cœur, par le client réseau du poste
//! (`client`). Il répond à deux demandes fermées : proposer des tests (`generate`) et analyser
//! un échec (`analyze`). Rien ne part sans une action de l'utilisateur, et ni secret ni valeur
//! masquée n'est envoyé (R1) ; une proposition n'est écrite qu'à « Créer » (R2).

pub mod analyze;
pub mod client;
pub mod generate;
pub mod prefs;
pub mod prompt;

#[cfg(test)]
mod tests;

/// Clé de l'API au coffre du système (R1 : jamais dans un projet).
pub const KEY_NAME: &str = "arnod-agent:anthropic";

/// Adresse de l'API, remplacée par `ARNOD_AGENT_URL` (tests, e2e : faux serveur).
pub fn base_url() -> String {
    std::env::var("ARNOD_AGENT_URL")
        .ok()
        .map(|u| u.trim_end_matches('/').to_owned())
        .filter(|u| !u.is_empty())
        .unwrap_or_else(|| "https://api.anthropic.com".to_owned())
}
