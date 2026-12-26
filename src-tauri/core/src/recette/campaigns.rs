//! Validations, campagnes, exécutions et plans de test (`docs/plan-v7.md`, lot C1 : CP1 à CP3 ;
//! 6.3-0 à 6.3-f, 4.9-c). Modèle et règles purs : ce qu'une campagne joue, l'évolution d'un test
//! d'une exécution à l'autre, le compte rendu. La lecture et l'écriture sont dans `camp_files.rs`.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::error::{CommandError, CommandErrorKind};
use crate::text::count;

/// Format des fichiers de validation, de campagne, d'exécution et de plan.
pub const FORMAT: u32 = 1;
/// Format d'une campagne qui suit des dossiers du référentiel (`docs/plan-recette-courte.md`, R3) :
/// une version d'Arnod qui ne les connaît pas refuse de la réécrire, au lieu d'en perdre les tests.
pub const FOLDERS_FORMAT: u32 = 2;

const fn format() -> u32 {
    FORMAT
}

/// Validation d'une version métier (6.3-0, 6.3-a) : `recette/validations/<version>/validation.yml`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Validation {
    #[serde(default = "format")]
    pub format: u32,
    pub product: String,
    pub version: String,
    /// Date de création, `AAAA-MM-JJ`.
    #[serde(default)]
    pub created: String,
    /// Environnement de décision choisi pour cette validation (V8, 6.5-b) ; sinon celui du
    /// modèle du projet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub decision_environment: Option<String>,
    /// Critères ajustés pour cette validation (6.5-b) ; sinon ceux du modèle du projet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub criteria: Option<Vec<super::criteria::Criterion>>,
    /// Décisions prononcées, la plus récente en dernier (6.5-c à e).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub decisions: Vec<super::decision::DecisionRecord>,
}

/// Une campagne (6.3-b, 4.9-c) : `recette/validations/<version>/<campagne>.yml`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Campaign {
    #[serde(default = "format")]
    pub format: u32,
    pub name: String,
    /// Tests choisis par chemin.
    #[serde(default)]
    pub tests: Vec<String>,
    /// Étiquettes : un test qui en porte une y entre seul (4.9-c).
    #[serde(default)]
    pub tags: Vec<String>,
    /// Plan de test d'origine (son identifiant) : ses dossiers et tests sont repris à chaque lecture.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan: Option<String>,
    /// Dossiers du référentiel suivis en entier, « » (vide) pour tout le référentiel : un test
    /// ajouté rejoint la prochaine exécution (`docs/plan-recette-courte.md`, R3).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub folders: Vec<String>,
    /// Tests exclus d'un environnement : nom de l'environnement → chemins.
    #[serde(default)]
    pub excluded: BTreeMap<String, Vec<String>>,
    /// Conclusion du compte rendu, par environnement (6.3-d).
    #[serde(default)]
    pub conclusions: BTreeMap<String, String>,
    #[serde(default)]
    pub closed: bool,
}

impl Campaign {
    /// Le format le plus ancien qui dit tout de cette campagne.
    pub fn needed_format(&self) -> u32 {
        if self.folders.is_empty() {
            FORMAT
        } else {
            FOLDERS_FORMAT
        }
    }

    /// La campagne joue tout le référentiel.
    pub fn is_whole(&self) -> bool {
        self.folders.iter().any(String::is_empty)
    }
}

/// Résultat d'un test dans une exécution.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum TestOutcome {
    Passed,
    Failed,
    /// Pas joué (run arrêté, test sans étape jouable).
    NotRun,
}

/// Un test d'une exécution, tel qu'il a été joué.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ExecutedTest {
    pub path: String,
    pub outcome: TestOutcome,
    /// Catégorie d'un test en échec (`docs/plan-v8.md`, R5, Q5).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub category: Option<super::dashboard::FailureCategory>,
    /// Première cause de l'échec : « headers.Location — en-tête absent ».
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub cause: Option<String>,
    /// Étape en échec, telle qu'elle s'appelle.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub step: Option<String>,
    /// Son numéro dans le test ; absent d'une exécution faite avant qu'il soit gardé.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub step_number: Option<usize>,
    /// Durée du test, en millisecondes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub duration_ms: Option<u64>,
    /// La catégorie a été changée à la main (6.7-d).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub recategorized: Option<bool>,
}

impl ExecutedTest {
    /// Un test sans détail d'échec.
    pub fn new(path: impl Into<String>, outcome: TestOutcome) -> Self {
        Self {
            path: path.into(),
            outcome,
            category: None,
            cause: None,
            step: None,
            step_number: None,
            duration_ms: None,
            recategorized: None,
        }
    }
}

/// Une exécution d'une campagne sur un environnement (6.3-c, 6.3-f) :
/// `recette/validations/<version>/executions/<campagne>/<environnement>-E<n>.yml`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Execution {
    #[serde(default = "format")]
    pub format: u32,
    pub environment: String,
    pub number: u32,
    /// Début et fin, `AAAA-MM-JJTHH:MM` (UTC).
    pub started: String,
    #[serde(default)]
    pub finished: String,
    #[serde(default)]
    pub cancelled: bool,
    /// La liste exacte des tests joués (4.9-c : une campagne par étiquettes la fige ici).
    pub tests: Vec<ExecutedTest>,
    /// Qui l'a lancée (contexte du tableau de bord, 6.5-b bis).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub by: String,
}

impl Execution {
    pub fn passed(&self) -> usize {
        self.tests
            .iter()
            .filter(|t| t.outcome == TestOutcome::Passed)
            .count()
    }

    pub fn outcome(&self, path: &str) -> Option<TestOutcome> {
        self.tests
            .iter()
            .find(|t| t.path == path)
            .map(|t| t.outcome)
    }
}

/// Plan de test (6.3-e) : `recette/plans/<plan>.yml`. Un dossier coché en entier suit ses
/// évolutions ; les tests choisis à la main sont gardés par chemin.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "TestPlanDraft"))]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    #[serde(default = "format")]
    #[cfg_attr(feature = "ts", ts(skip))]
    pub format: u32,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub folders: Vec<String>,
    #[serde(default)]
    pub tests: Vec<String>,
}

/// Un test du référentiel, tel que la sélection le voit : son chemin, son nom, ses étiquettes
/// visibles (les siennes et celles de ses dossiers) et le numéro de sa version métier.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KnownTest {
    pub path: String,
    pub name: String,
    pub tags: Vec<String>,
    pub version: Option<String>,
    /// Le test vaut pour la version métier de la campagne (`versions::applicable`) ; toujours vrai
    /// quand le référentiel est lu sans version.
    pub applies: bool,
}

fn invalid(message: impl Into<String>) -> CommandError {
    CommandError::new(CommandErrorKind::InvalidRequest, message)
}

/// Nom nettoyé d'une campagne ou d'un plan, non vide.
pub fn clean_name(text: &str, what: &str) -> Result<String, CommandError> {
    let name = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if name.is_empty() {
        return Err(invalid(format!("Donnez un nom à {what}.")));
    }
    if name.chars().count() > 80 {
        return Err(invalid(format!("Le nom de {what} dépasse 80 caractères.")));
    }
    Ok(name)
}

pub(super) fn under(path: &str, folder: &str) -> bool {
    folder.is_empty() || path == folder || path.starts_with(&format!("{folder}/"))
}

/// Tests d'un plan, dans l'ordre du référentiel.
pub fn plan_tests(plan: &Plan, known: &[KnownTest]) -> Vec<String> {
    known
        .iter()
        .filter(|t| plan.tests.contains(&t.path) || plan.folders.iter().any(|f| under(&t.path, f)))
        .map(|t| t.path.clone())
        .collect()
}

fn has_tag(test: &KnownTest, tags: &[String]) -> bool {
    tags.iter().any(|wanted| {
        test.tags
            .iter()
            .any(|t| t.to_lowercase() == wanted.to_lowercase())
    })
}

/// Tests d'une campagne (CP2, 4.9-c), dans l'ordre du référentiel : choisis, étiquetés, du plan
/// d'origine, ou des dossiers suivis, dont seuls ceux qui valent pour sa version
/// (`docs/plan-recette-courte.md`, R3) ; puis les chemins choisis qui n'existent plus (`missing`).
pub fn campaign_tests(
    campaign: &Campaign,
    plan: Option<&Plan>,
    known: &[KnownTest],
) -> (Vec<String>, Vec<String>) {
    let from_plan: BTreeSet<String> = plan
        .map(|p| plan_tests(p, known).into_iter().collect())
        .unwrap_or_default();
    let tests = known
        .iter()
        .filter(|t| {
            campaign.tests.contains(&t.path)
                || from_plan.contains(&t.path)
                || (!campaign.tags.is_empty() && has_tag(t, &campaign.tags))
                || (t.applies && campaign.folders.iter().any(|f| under(&t.path, f)))
        })
        .map(|t| t.path.clone())
        .collect();
    let missing = campaign
        .tests
        .iter()
        .filter(|p| !known.iter().any(|t| &t.path == *p))
        .cloned()
        .collect();
    (tests, missing)
}

/// Tests joués sur `environment` : ceux de la campagne moins les exclus de cet environnement.
pub fn played_on(campaign: &Campaign, tests: &[String], environment: &str) -> Vec<String> {
    let excluded = campaign.excluded.get(environment);
    tests
        .iter()
        .filter(|t| excluded.is_none_or(|e| !e.contains(t)))
        .cloned()
        .collect()
}

/// Évolution d'un test au fil des exécutions (6.3-c, 6.3-f).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum Evolution {
    /// Toujours réussi.
    Stable,
    /// Toujours en échec.
    AlwaysFailed,
    /// Réussi depuis l'exécution `since` après un échec.
    Fixed { since: u32 },
    /// En échec depuis l'exécution `since` après une réussite.
    Regressed { since: u32 },
    /// En échec, sans réussite avant (premier passage).
    Failing { since: u32 },
    /// Jamais joué.
    NotRun,
}

impl Evolution {
    /// Le test a changé au moins une fois (6.3-c : « tests ayant changé au moins une fois »).
    pub fn changed(&self) -> bool {
        !matches!(self, Self::Stable | Self::NotRun)
    }
}

/// Évolution d'après les résultats dans l'ordre des exécutions (`(numéro, résultat)`).
pub fn evolution(results: &[(u32, Option<TestOutcome>)]) -> Evolution {
    let played: Vec<(u32, bool)> = results
        .iter()
        .filter_map(|(n, o)| match o {
            Some(TestOutcome::Passed) => Some((*n, true)),
            Some(TestOutcome::Failed) => Some((*n, false)),
            _ => None,
        })
        .collect();
    let Some(&(_, last)) = played.last() else {
        return Evolution::NotRun;
    };
    if played.iter().all(|(_, ok)| *ok) {
        return Evolution::Stable;
    }
    if played.iter().all(|(_, ok)| !*ok) {
        return if played.len() == 1 {
            Evolution::Failing { since: played[0].0 }
        } else {
            Evolution::AlwaysFailed
        };
    }
    // Début de la dernière série de résultats identiques.
    let since = played
        .iter()
        .rev()
        .take_while(|(_, ok)| *ok == last)
        .last()
        .map_or(0, |(n, _)| *n);
    if last {
        Evolution::Fixed { since }
    } else {
        Evolution::Regressed { since }
    }
}

/// Verdict proposé par le compte rendu (6.3-d).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum Verdict {
    /// Pas encore exécutée sur cet environnement.
    NotRun,
    /// Tous les tests réussis à la dernière exécution.
    Validated,
    /// Des tests restent en échec : validée avec réserves si la conclusion les accepte.
    WithReserves,
    /// Aucun test réussi à la dernière exécution.
    NotValidated,
}

/// Verdict d'après la dernière exécution.
pub fn verdict(last: Option<&Execution>) -> Verdict {
    match last {
        None => Verdict::NotRun,
        Some(e) if e.tests.iter().all(|t| t.outcome == TestOutcome::Passed) => Verdict::Validated,
        Some(e) if !e.tests.iter().any(|t| t.outcome == TestOutcome::Passed) => {
            Verdict::NotValidated
        }
        Some(_) => Verdict::WithReserves,
    }
}

/// Horodatage `AAAA-MM-JJTHH:MM` (UTC) d'un instant en millisecondes.
pub fn stamp(ms: u64) -> String {
    let secs = ms / 1000;
    let days = i64::try_from(secs / 86_400).unwrap_or(0);
    let (y, m, d) = crate::startup::civil(days);
    let rest = secs % 86_400;
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}",
        rest / 3600,
        (rest % 3600) / 60
    )
}

/// Compte rendu en Markdown (6.3-d, « Exporter en Markdown »).
pub fn report_markdown(report: &super::camp_files::CampaignReport) -> String {
    use std::fmt::Write as _;
    let mut out = String::new();
    let _ = writeln!(
        out,
        "# Compte rendu de campagne : {} {} · {} · {}\n",
        report.product_name, report.version_number, report.campaign, report.environment
    );
    let verdict = match report.verdict {
        Verdict::NotRun => "Pas encore exécutée",
        Verdict::Validated => "Validée",
        Verdict::WithReserves => "Validée avec réserves",
        Verdict::NotValidated => "Non validée",
    };
    let _ = writeln!(out, "**{verdict}**\n");
    if !report.contracts.is_empty() {
        let _ = writeln!(out, "Contrats : {}\n", report.contracts.join(" · "));
    }
    let _ = writeln!(
        out,
        "- {} de la campagne\n- {} à la dernière exécution\n- {} en échec\n- {} pendant la campagne\n- {}{}\n",
        count(report.tests, "test", "tests"),
        count(report.passed, "réussi", "réussis"),
        report.remaining.len(),
        count(report.fixed.len(), "corrigé", "corrigés"),
        count(report.executions, "exécution", "exécutions"),
        match (&report.from, &report.to) {
            (Some(from), Some(to)) => format!(
                ", du {} au {}",
                &from[..10.min(from.len())],
                &to[..10.min(to.len())]
            ),
            _ => String::new(),
        }
    );
    if !report.remaining.is_empty() {
        let _ = writeln!(
            out,
            "## Tests en échec\n\n| Test | Métier | Depuis |\n| --- | --- | --- |"
        );
        for r in &report.remaining {
            let _ = writeln!(
                out,
                "| {} | {} | {} |",
                r.name,
                r.version.as_deref().unwrap_or("—"),
                r.since
            );
        }
        out.push('\n');
    }
    if !report.fixed.is_empty() {
        let _ = writeln!(out, "## Corrigés pendant la campagne\n");
        for f in &report.fixed {
            let _ = writeln!(out, "- {} (E{})", f.name, f.since);
        }
        out.push('\n');
    }
    if !report.conclusion.trim().is_empty() {
        let _ = writeln!(out, "## Conclusion\n\n{}\n", report.conclusion.trim());
    }
    let _ = writeln!(
        out,
        "_Généré par Arnod le {} · chiffres issus des exécutions enregistrées._",
        report.generated
    );
    out
}
