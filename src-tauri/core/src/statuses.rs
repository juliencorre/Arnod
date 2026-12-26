//! Statut de la dernière exécution de chaque requête
//! (`docs/plan-fin-premier-usage.md`, R4, R5) et verdict de chaque test
//! (`docs/plan-accueil-du-projet.md`, R1).
//!
//! `projects/<id>/statuses.json` dans le dossier de données de l'application,
//! jamais dans le projet : un résultat dépend du poste et de l'environnement.
//! La barre latérale en tire ses ✓ / ✕ et les compteurs des dossiers, l'accueil d'un projet ses
//! tests à corriger.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{CommandError, CommandErrorKind};
use crate::local;

/// Version du format de `statuses.json`.
pub const VERSION: u32 = 1;

/// Échec d'un test que le statut de ses requêtes ne dit pas (R1 de l'accueil du projet) : étape
/// d'une autre nature, « Avant en échec », « Fin en échec ».
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StatusFailure {
    /// Étape en échec (identifiant dans le schéma) ; `None` : aucune étape n'est en cause.
    pub step: Option<String>,
    /// Raison, en français, prête à afficher.
    pub reason: Option<String>,
}

/// Dernière exécution d'une requête, ou verdict d'un test.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RequestStatus {
    pub passed: bool,
    /// Fin de l'exécution, en millisecondes depuis l'époque Unix.
    pub at: u64,
    /// Code HTTP reçu (4.2-a : la marque d'une étape le montre, même sans run) ; absent sans
    /// réponse (erreur) et dans un fichier écrit avant lui.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub http_status: Option<u16>,
    /// Verdict d'un test seulement : ce qui l'a mis en échec, si ce n'est pas une requête.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub failure: Option<StatusFailure>,
}

/// Statuts d'un projet, par chemin (relatif au projet, `/`) : celui d'une requête, ou celui du
/// dossier d'un test pour son verdict ([`StatusBook::published`]).
pub type Statuses = BTreeMap<String, RequestStatus>;

/// Statuts d'un projet, tels que gardés en mémoire par l'établi.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct StatusBook {
    pub requests: Statuses,
    /// Fin des tests que le statut de leurs requêtes ne dit pas (R1 de l'accueil du projet), par
    /// dossier.
    pub tests: Statuses,
    /// Fichier d'une version plus récente : jamais réécrit (R5).
    pub read_only: bool,
}

/// Statuts des requêtes d'un même dossier.
#[derive(Debug, Clone, Copy, Default)]
struct Played {
    /// Exécution la plus récente.
    at: u64,
    /// Échec le plus récent.
    failed_at: Option<u64>,
}

impl Played {
    fn add(&mut self, status: &RequestStatus) {
        self.at = self.at.max(status.at);
        if !status.passed {
            self.failed_at = self.failed_at.max(Some(status.at));
        }
    }

    /// Verdict de ces requêtes : en échec dès que l'une d'elles l'est.
    fn verdict(self) -> RequestStatus {
        RequestStatus {
            passed: self.failed_at.is_none(),
            at: self.failed_at.unwrap_or(self.at),
            http_status: None,
            failure: None,
        }
    }
}

/// Le chemin `path` est `base` ou se trouve sous le dossier `base`.
fn under(path: &str, base: &str) -> bool {
    path == base
        || path
            .strip_prefix(base)
            .is_some_and(|rest| rest.starts_with('/'))
}

/// Renomme les clés de `statuses` sous `from` ; vrai si quelque chose a changé.
fn rename_in(statuses: &mut Statuses, from: &str, to: &str) -> bool {
    let moved: Vec<String> = statuses
        .keys()
        .filter(|path| under(path, from))
        .cloned()
        .collect();
    for path in &moved {
        if let Some(status) = statuses.remove(path) {
            let target = format!("{to}{}", &path[from.len()..]);
            statuses.insert(target, status);
        }
    }
    !moved.is_empty()
}

impl StatusBook {
    /// Fin d'une exécution (R4), avec le code HTTP reçu s'il y a eu une réponse.
    pub fn record(&mut self, path: &str, passed: bool, http_status: Option<u16>, at: u64) {
        self.requests.insert(
            path.to_owned(),
            RequestStatus {
                passed,
                at,
                http_status,
                failure: None,
            },
        );
    }

    /// Statuts des requêtes du dossier `folder`, sans celles de ses sous-dossiers.
    fn played_in(&self, folder: &str) -> Option<Played> {
        let prefix = format!("{folder}/");
        let mut played: Option<Played> = None;
        for (path, status) in self.requests.range(prefix.clone()..) {
            let Some(file) = path.strip_prefix(&prefix) else {
                break;
            };
            if !file.contains('/') {
                played.get_or_insert_default().add(status);
            }
        }
        played
    }

    /// Fin d'un test joué en entier (R1 de l'accueil du projet) : gardée seulement si le statut de
    /// ses requêtes ne la dit pas. `failure` : ce qui l'a mis en échec, `None` quand c'est une
    /// requête. Renvoie vrai si quelque chose a changé.
    pub fn record_test(
        &mut self,
        path: &str,
        passed: bool,
        failure: Option<StatusFailure>,
        at: u64,
    ) -> bool {
        let told = if passed {
            // Une requête encore en échec, ou aucune : une étape d'une autre branche, un script…
            self.played_in(path)
                .is_some_and(|played| played.failed_at.is_none())
        } else {
            failure.is_none()
        };
        if told {
            return self.tests.remove(path).is_some();
        }
        self.tests.insert(
            path.to_owned(),
            RequestStatus {
                passed,
                at,
                http_status: None,
                failure,
            },
        );
        true
    }

    /// L'échec de l'étape `step` du test `path` est ignoré (R7 du premier usage) : le test se lit
    /// de nouveau sur ses requêtes. Renvoie vrai si quelque chose a changé.
    pub fn ignore_failure(&mut self, path: &str, step: &str) -> bool {
        let held = self
            .tests
            .get(path)
            .and_then(|status| status.failure.as_ref())
            .is_some_and(|failure| failure.step.as_deref() == Some(step));
        held && self.tests.remove(path).is_some()
    }

    /// Statuts à montrer : ceux des requêtes, puis le verdict de chaque dossier qui en a joué (R1
    /// de l'accueil du projet). La fin gardée d'un test l'emporte, sauf sur une requête qui a
    /// échoué depuis, envoyée seule.
    pub fn published(&self) -> Statuses {
        let mut folders: BTreeMap<&str, Played> = BTreeMap::new();
        for (path, status) in &self.requests {
            if let Some((folder, _)) = path.rsplit_once('/') {
                folders.entry(folder).or_default().add(status);
            }
        }
        let mut found = self.requests.clone();
        for (folder, played) in folders {
            let verdict = match self.tests.get(folder) {
                Some(end) if !end.passed => end.clone(),
                Some(end) if played.failed_at <= Some(end.at) => RequestStatus {
                    at: end.at.max(played.at),
                    ..end.clone()
                },
                _ => played.verdict(),
            };
            found.insert(folder.to_owned(), verdict);
        }
        for (path, end) in &self.tests {
            found.entry(path.clone()).or_insert_with(|| end.clone());
        }
        found
    }

    /// Une requête ou un dossier renommé ou déplacé garde ses statuts (R5).
    /// Renvoie vrai si quelque chose a changé.
    pub fn rename(&mut self, from: &str, to: &str) -> bool {
        let requests = rename_in(&mut self.requests, from, to);
        rename_in(&mut self.tests, from, to) || requests
    }

    /// Une requête ou un dossier supprimé perd ses statuts (R5).
    pub fn remove(&mut self, path: &str) -> bool {
        let count = |book: &Self| book.requests.len() + book.tests.len();
        let before = count(self);
        self.requests.retain(|key, _| !under(key, path));
        self.tests.retain(|key, _| !under(key, path));
        count(self) != before
    }

    /// Oublie l'échec des requêtes supprimées pendant qu'Arnod était fermé : il mettrait leur test
    /// en échec sans que rien le montre. Rien n'est oublié si le dossier du projet est introuvable.
    pub fn forget_missing(&mut self, root: &Path) {
        if root.is_dir() {
            self.requests
                .retain(|path, status| status.passed || root.join(path).exists());
        }
    }
}

/// Contenu de `statuses.json`.
#[derive(Debug, Serialize, Deserialize)]
struct StatusFile {
    version: u32,
    #[serde(default)]
    requests: Statuses,
    /// Absent d'un fichier écrit avant les verdicts des tests.
    #[serde(default, skip_serializing_if = "Statuses::is_empty")]
    tests: Statuses,
}

fn file(data_dir: &Path, project: Uuid) -> PathBuf {
    local::project_dir(data_dir, project).join("statuses.json")
}

/// Lit les statuts d'un projet. Absent ou illisible : aucun statut (R5).
pub fn load(data_dir: &Path, project: Uuid) -> StatusBook {
    let Some(content) = fs::read_to_string(file(data_dir, project))
        .ok()
        .and_then(|text| serde_json::from_str::<StatusFile>(&text).ok())
    else {
        return StatusBook::default();
    };
    if content.version > VERSION {
        return StatusBook {
            read_only: true,
            ..StatusBook::default()
        };
    }
    StatusBook {
        requests: content.requests,
        tests: content.tests,
        read_only: false,
    }
}

/// Écrit les statuts de façon atomique ; un fichier d'une version plus récente
/// est laissé tel quel (R5).
pub fn save(data_dir: &Path, project: Uuid, book: &StatusBook) -> Result<(), CommandError> {
    if book.read_only {
        return Ok(());
    }
    let dir = local::project_dir(data_dir, project);
    fs::create_dir_all(&dir)
        .map_err(|error| CommandError::io("Création du dossier local impossible", &dir, &error))?;
    let path = file(data_dir, project);
    let tmp = path.with_extension("json.tmp");
    let text = serde_json::to_string(&StatusFile {
        version: VERSION,
        requests: book.requests.clone(),
        tests: book.tests.clone(),
    })
    .map_err(|error| {
        CommandError::new(
            CommandErrorKind::Io,
            format!("Écriture impossible : {error}"),
        )
    })?;
    fs::write(&tmp, text).map_err(|error| CommandError::io("Écriture impossible", &tmp, &error))?;
    fs::rename(&tmp, &path).map_err(|error| CommandError::io("Écriture impossible", &path, &error))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn book(paths: &[&str]) -> StatusBook {
        let mut book = StatusBook::default();
        for (index, path) in paths.iter().enumerate() {
            book.record(path, index % 2 == 0, None, index as u64);
        }
        book
    }

    #[test]
    fn une_execution_remplace_la_precedente() {
        let mut book = StatusBook::default();
        book.record("a.yml", false, Some(500), 1);
        book.record("a.yml", true, Some(201), 2);
        assert_eq!(
            book.requests.get("a.yml"),
            Some(&RequestStatus {
                passed: true,
                at: 2,
                http_status: Some(201),
                failure: None,
            })
        );
    }

    #[test]
    fn t10_le_code_http_est_garde_et_un_ancien_fichier_reste_lisible() {
        let dir = tempfile::tempdir().unwrap();
        let id = Uuid::new_v4();
        let mut book = StatusBook::default();
        book.record("a.yml", true, Some(201), 3);
        book.record("b.yml", false, None, 4);
        save(dir.path(), id, &book).unwrap();
        assert_eq!(load(dir.path(), id), book);
        let text = fs::read_to_string(file(dir.path(), id)).unwrap();
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&text).unwrap()["requests"],
            serde_json::json!({
                "a.yml": { "passed": true, "at": 3, "httpStatus": 201 },
                "b.yml": { "passed": false, "at": 4 }
            })
        );
        // Un fichier écrit avant le code se relit, sans code.
        let old = r#"{"version":1,"requests":{"a.yml":{"passed":true,"at":1}}}"#;
        fs::write(file(dir.path(), id), old).unwrap();
        assert_eq!(
            load(dir.path(), id).requests.get("a.yml"),
            Some(&RequestStatus {
                passed: true,
                at: 1,
                http_status: None,
                failure: None,
            })
        );
    }

    #[test]
    fn renommer_un_dossier_deplace_ses_requetes_seulement() {
        let mut book = book(&["cmd/a.yml", "cmd/sous/b.yml", "cmdes/c.yml", "d.yml"]);
        assert!(book.rename("cmd", "commandes"));
        let paths: Vec<&str> = book.requests.keys().map(String::as_str).collect();
        assert_eq!(
            paths,
            [
                "cmdes/c.yml",
                "commandes/a.yml",
                "commandes/sous/b.yml",
                "d.yml"
            ]
        );
        assert!(book.rename("d.yml", "cmdes/d.yml"));
        assert!(!book.rename("absent", "ailleurs"));
    }

    #[test]
    fn supprimer_retire_la_requete_ou_le_dossier() {
        let mut book = book(&["cmd/a.yml", "cmd/sous/b.yml", "cmdes/c.yml"]);
        assert!(book.remove("cmd"));
        assert_eq!(book.requests.len(), 1);
        assert!(book.remove("cmdes/c.yml"));
        assert!(!book.remove("cmdes/c.yml"));
    }

    fn failure(step: Option<&str>, reason: &str) -> StatusFailure {
        StatusFailure {
            step: step.map(str::to_owned),
            reason: Some(reason.to_owned()),
        }
    }

    /// Réussi, date et étape en échec du dossier `path`, tels que diffusés.
    fn verdict(book: &StatusBook, path: &str) -> Option<(bool, u64, Option<String>)> {
        book.published().get(path).map(|s| {
            (
                s.passed,
                s.at,
                s.failure.as_ref().and_then(|f| f.step.clone()),
            )
        })
    }

    #[test]
    fn pa10_le_verdict_d_un_test_suit_ses_requetes() {
        let mut book = StatusBook::default();
        assert!(book.published().is_empty());
        book.record("cmd/T/a.yml", true, Some(200), 1);
        assert_eq!(verdict(&book, "cmd/T"), Some((true, 1, None)));
        book.record("cmd/T/b.yml", false, Some(404), 2);
        book.record("cmd/T/a.yml", true, Some(200), 3);
        // En échec, daté de son échec ; un dossier qui n'a pas de requête à lui n'en a pas.
        assert_eq!(verdict(&book, "cmd/T"), Some((false, 2, None)));
        assert_eq!(verdict(&book, "cmd"), None);
        // Une fin que ses requêtes disent déjà n'est pas gardée.
        assert!(!book.record_test("cmd/T", false, None, 4));
        book.record("cmd/T/b.yml", true, Some(200), 5);
        assert!(!book.record_test("cmd/T", true, None, 6));
        assert!(book.tests.is_empty());
        assert_eq!(verdict(&book, "cmd/T"), Some((true, 5, None)));
        // À la racine, une requête n'a pas de dossier.
        book.record("seule.yml", false, None, 7);
        assert_eq!(book.published().len(), 4);
    }

    #[test]
    fn pa10_l_echec_d_une_etape_qui_n_est_pas_une_requete_tient_jusqu_au_prochain_run() {
        let mut book = StatusBook::default();
        book.record("T/a.yml", true, Some(200), 1);
        let script = failure(Some("s1"), "le total doit être positif");
        assert!(book.record_test("T", false, Some(script.clone()), 2));
        assert_eq!(verdict(&book, "T"), Some((false, 2, Some("s1".into()))));
        assert_eq!(book.published()["T"].failure, Some(script));
        // Envoyer une requête seule ne rejoue pas l'étape en échec.
        book.record("T/a.yml", true, Some(200), 3);
        assert_eq!(verdict(&book, "T"), Some((false, 2, Some("s1".into()))));
        // Le run suivant le dit : réussi, puis en échec sur une requête.
        assert!(book.record_test("T", true, None, 4));
        assert_eq!(verdict(&book, "T"), Some((true, 3, None)));
        book.record_test("T", false, Some(failure(None, "Avant en échec")), 5);
        assert_eq!(verdict(&book, "T"), Some((false, 5, None)));
        book.record("T/a.yml", false, Some(500), 6);
        assert!(book.record_test("T", false, None, 6));
        assert_eq!(verdict(&book, "T"), Some((false, 6, None)));
        assert!(book.tests.is_empty());
    }

    #[test]
    fn pa10_un_test_reussi_ne_garde_pas_l_echec_d_une_branche_non_jouee() {
        let mut book = StatusBook::default();
        book.record("T/a.yml", true, Some(200), 1);
        book.record("T/autre-branche.yml", false, Some(500), 2);
        book.record("T/a.yml", true, Some(200), 3);
        assert!(book.record_test("T", true, None, 4));
        assert_eq!(verdict(&book, "T"), Some((true, 4, None)));
        // Une requête qui échoue depuis, envoyée seule, remet le test en échec.
        book.record("T/a.yml", false, Some(503), 5);
        assert_eq!(verdict(&book, "T"), Some((false, 5, None)));
        book.record("T/a.yml", true, Some(200), 6);
        assert_eq!(verdict(&book, "T"), Some((true, 6, None)));
        // Un test sans requête, ou une utilisation de template : sa fin seule.
        assert!(book.record_test("Manuel", true, None, 7));
        assert_eq!(verdict(&book, "Manuel"), Some((true, 7, None)));
    }

    #[test]
    fn pa10_ignorer_l_echec_d_une_etape_rend_le_test_a_ses_requetes() {
        let mut book = StatusBook::default();
        book.record("T/a.yml", true, None, 1);
        book.record_test("T", false, Some(failure(Some("s2"), "encore 404")), 2);
        assert!(!book.ignore_failure("T", "s1"));
        assert!(!book.ignore_failure("Autre", "s2"));
        assert!(book.ignore_failure("T", "s2"));
        assert_eq!(verdict(&book, "T"), Some((true, 1, None)));
    }

    #[test]
    fn pa10_les_verdicts_suivent_leur_test_et_le_disque() {
        let dir = tempfile::tempdir().unwrap();
        let id = Uuid::new_v4();
        let mut book = book(&["cmd/T/a.yml"]);
        book.record_test("cmd/T", false, Some(failure(Some("s1"), "refusé")), 3);
        save(dir.path(), id, &book).unwrap();
        assert_eq!(load(dir.path(), id), book);
        let text = fs::read_to_string(file(dir.path(), id)).unwrap();
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&text).unwrap()["tests"],
            serde_json::json!({
                "cmd/T": {
                    "passed": false,
                    "at": 3,
                    "failure": { "step": "s1", "reason": "refusé" }
                }
            })
        );
        assert!(book.rename("cmd", "commandes"));
        assert_eq!(
            verdict(&book, "commandes/T"),
            Some((false, 3, Some("s1".into())))
        );
        // Un test sans requête jouée suit aussi.
        book.record_test("Manuel", true, None, 4);
        assert!(book.rename("Manuel", "Rangé/Manuel"));
        assert!(book.remove("Rangé"));
        assert!(book.remove("commandes/T"));
        assert_eq!(book, StatusBook::default());
    }

    #[test]
    fn pa10_une_requete_supprimee_hors_d_arnod_ne_tient_plus_son_test_en_echec() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join("T")).unwrap();
        fs::write(dir.path().join("T/a.yml"), "").unwrap();
        fs::write(dir.path().join("T/c.yml"), "").unwrap();
        let mut book = StatusBook::default();
        book.record("T/a.yml", true, None, 1);
        book.record("T/supprimee.yml", false, None, 2);
        let before = book.clone();
        // Dossier du projet introuvable (disque débranché) : rien n'est oublié.
        book.forget_missing(&dir.path().join("absent"));
        assert_eq!(book, before);
        book.forget_missing(dir.path());
        assert_eq!(verdict(&book, "T"), Some((true, 1, None)));
        book.record("T/c.yml", false, None, 3);
        book.forget_missing(dir.path());
        assert_eq!(verdict(&book, "T"), Some((false, 3, None)));
    }

    #[test]
    fn aller_retour_sur_disque() {
        let dir = tempfile::tempdir().unwrap();
        let id = Uuid::new_v4();
        assert_eq!(load(dir.path(), id), StatusBook::default());
        let book = book(&["a.yml", "b/c.yml"]);
        save(dir.path(), id, &book).unwrap();
        assert_eq!(load(dir.path(), id), book);
        let text = fs::read_to_string(file(dir.path(), id)).unwrap();
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&text).unwrap(),
            serde_json::json!({
                "version": 1,
                "requests": {
                    "a.yml": { "passed": true, "at": 0 },
                    "b/c.yml": { "passed": false, "at": 1 }
                }
            })
        );
    }

    #[test]
    fn fichier_illisible_vaut_aucun_statut() {
        let dir = tempfile::tempdir().unwrap();
        let id = Uuid::new_v4();
        fs::create_dir_all(local::project_dir(dir.path(), id)).unwrap();
        fs::write(file(dir.path(), id), "{").unwrap();
        assert_eq!(load(dir.path(), id), StatusBook::default());
    }

    #[test]
    fn version_plus_recente_jamais_reecrite() {
        let dir = tempfile::tempdir().unwrap();
        let id = Uuid::new_v4();
        fs::create_dir_all(local::project_dir(dir.path(), id)).unwrap();
        let newer = r#"{"version":2,"requests":{"a.yml":{"passed":true,"at":1}},"autre":1}"#;
        fs::write(file(dir.path(), id), newer).unwrap();
        let mut book = load(dir.path(), id);
        assert!(book.read_only);
        assert!(book.requests.is_empty());
        book.record("b.yml", true, None, 2);
        save(dir.path(), id, &book).unwrap();
        assert_eq!(fs::read_to_string(file(dir.path(), id)).unwrap(), newer);
    }
}
