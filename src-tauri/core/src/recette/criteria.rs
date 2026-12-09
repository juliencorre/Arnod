//! Critères de sortie et décision de recette (`docs/plan-v8.md`, lot A : CS1 à CS3, R1, R2 ;
//! 6.5-a à c). Module pur : le modèle du projet (`recette/criteres.yml`), le calcul d'un critère
//! sur ce qu'a donné l'environnement de décision, les décisions possibles et les réserves
//! proposées. La lecture, l'écriture et le PV sont dans `decision.rs`.

use serde::{Deserialize, Serialize};

use crate::error::{CommandError, CommandErrorKind};

use super::anomalies::Severity;

pub const FORMAT: u32 = 1;

const fn format() -> u32 {
    FORMAT
}

/// Nature d'un critère (6.5-a). Fermée : chacune a son calcul.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ExitCriterionKind"))]
#[serde(rename_all = "camelCase")]
pub enum CriterionKind {
    /// Réussite des tests exécutés, au moins N %.
    PassRate,
    /// Anomalies bloquantes ouvertes, au plus N.
    Blocking,
    /// Anomalies majeures ouvertes, au plus N.
    Major,
    /// Anomalies mineures ouvertes, au plus N.
    Minor,
    /// Exigences critiques en vigueur sans test, au plus N.
    CriticalUncovered,
    /// Tests prévus exécutés, au moins N %.
    Executed,
}

/// Toutes les natures, dans l'ordre de 6.5-a.
pub const KINDS: [CriterionKind; 6] = [
    CriterionKind::PassRate,
    CriterionKind::Blocking,
    CriterionKind::Major,
    CriterionKind::CriticalUncovered,
    CriterionKind::Executed,
    CriterionKind::Minor,
];

impl CriterionKind {
    /// Seuil « au moins » (pourcentage) plutôt que « au plus » (nombre).
    pub const fn at_least(self) -> bool {
        matches!(self, Self::PassRate | Self::Executed)
    }

    pub const fn label(self) -> &'static str {
        match self {
            Self::PassRate => "Réussite des tests",
            Self::Blocking => "Anomalies bloquantes ouvertes",
            Self::Major => "Anomalies majeures ouvertes",
            Self::Minor => "Anomalies mineures ouvertes",
            Self::CriticalUncovered => "Exigences critiques sans test",
            Self::Executed => "Tests prévus exécutés",
        }
    }

    const fn severity(self) -> Option<Severity> {
        match self {
            Self::Blocking => Some(Severity::Blocking),
            Self::Major => Some(Severity::Major),
            Self::Minor => Some(Severity::Minor),
            _ => None,
        }
    }
}

/// Un critère et son seuil.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ExitCriterion"))]
#[serde(rename_all = "camelCase")]
pub struct Criterion {
    pub kind: CriterionKind,
    pub threshold: u32,
}

/// Le modèle du projet (6.5-a) : `recette/criteres.yml`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ExitCriteriaModel"))]
#[serde(rename_all = "camelCase")]
pub struct Model {
    #[serde(default = "format")]
    #[cfg_attr(feature = "ts", ts(skip))]
    pub format: u32,
    pub criteria: Vec<Criterion>,
    /// Environnement de décision proposé à chaque nouvelle validation.
    #[serde(default)]
    pub environment: Option<String>,
}

impl Default for Model {
    /// Sans fichier : les cinq premiers critères de 6.5-a.
    fn default() -> Self {
        Self {
            format: FORMAT,
            criteria: vec![
                Criterion {
                    kind: CriterionKind::PassRate,
                    threshold: 95,
                },
                Criterion {
                    kind: CriterionKind::Blocking,
                    threshold: 0,
                },
                Criterion {
                    kind: CriterionKind::Major,
                    threshold: 0,
                },
                Criterion {
                    kind: CriterionKind::CriticalUncovered,
                    threshold: 0,
                },
                Criterion {
                    kind: CriterionKind::Executed,
                    threshold: 100,
                },
            ],
            environment: None,
        }
    }
}

/// Contrôle d'une liste de critères : une nature une fois, un pourcentage ≤ 100.
pub fn check(criteria: &[Criterion]) -> Result<(), CommandError> {
    for (i, c) in criteria.iter().enumerate() {
        if criteria[..i].iter().any(|o| o.kind == c.kind) {
            return Err(CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!("« {} » est déjà un critère.", c.kind.label()),
            ));
        }
        if c.kind.at_least() && c.threshold > 100 {
            return Err(CommandError::new(
                CommandErrorKind::InvalidRequest,
                format!("« {} » : un pourcentage va de 0 à 100.", c.kind.label()),
            ));
        }
    }
    Ok(())
}

/// Une anomalie ouverte de la version sur l'environnement de décision.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpenAnomaly {
    pub id: String,
    pub severity: Severity,
    pub title: String,
}

/// Ce que donne l'environnement de décision (R1).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Inputs {
    /// Dernière exécution terminée : tests réussis, tests joués, tests prévus. `None` : aucune.
    pub execution: Option<(u32, u32, u32)>,
    pub anomalies: Vec<OpenAnomaly>,
    pub critical_uncovered: u32,
}

/// Un critère calculé (6.5-b).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "ExitCriterionResult"))]
#[serde(rename_all = "camelCase")]
pub struct CriterionResult {
    pub kind: CriterionKind,
    pub threshold: u32,
    /// Seuil ajusté pour cette validation (différent du modèle, ou ajouté).
    #[serde(default)]
    pub adjusted: bool,
    pub met: bool,
    /// Pourcentage ou nombre obtenu ; `None` : rien d'exécuté sur l'environnement.
    pub value: Option<u32>,
    /// « 16 / 18 ».
    #[serde(default)]
    pub detail: String,
    /// Anomalies comptées.
    #[serde(default)]
    pub anomalies: Vec<String>,
}

/// Pourcentage arrondi à l'unité la plus proche.
fn percent(part: u32, total: u32) -> u32 {
    if total == 0 {
        return 0;
    }
    (part * 200 + total) / (2 * total)
}

/// R1 : chaque critère sur les données de l'environnement ; `model` dit ce qui est ajusté.
pub fn evaluate(
    criteria: &[Criterion],
    model: &[Criterion],
    inputs: &Inputs,
) -> Vec<CriterionResult> {
    criteria
        .iter()
        .map(|c| {
            let adjusted = !model.contains(c);
            let mut result = CriterionResult {
                kind: c.kind,
                threshold: c.threshold,
                adjusted,
                met: false,
                value: None,
                detail: String::new(),
                anomalies: Vec::new(),
            };
            match c.kind {
                CriterionKind::PassRate => {
                    if let Some((passed, played, _)) = inputs.execution {
                        result.value = Some(percent(passed, played));
                        result.detail = format!("{passed} / {played}");
                        // Comparaison exacte, sans l'arrondi de l'affichage.
                        result.met = played > 0 && passed * 100 >= c.threshold * played;
                    }
                }
                CriterionKind::Executed => {
                    if let Some((_, played, planned)) = inputs.execution {
                        result.value = Some(if planned == 0 {
                            100
                        } else {
                            percent(played, planned)
                        });
                        result.detail = format!("{played} / {planned}");
                        result.met = played * 100 >= c.threshold * planned;
                    }
                }
                CriterionKind::CriticalUncovered => {
                    result.value = Some(inputs.critical_uncovered);
                    result.met = inputs.critical_uncovered <= c.threshold;
                }
                kind => {
                    let severity = kind.severity();
                    result.anomalies = inputs
                        .anomalies
                        .iter()
                        .filter(|a| Some(a.severity) == severity)
                        .map(|a| a.id.clone())
                        .collect();
                    let n = u32::try_from(result.anomalies.len()).unwrap_or(u32::MAX);
                    result.value = Some(n);
                    result.met = n <= c.threshold;
                }
            }
            result
        })
        .collect()
}

/// La décision de recette (6.5-c).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename = "DecisionKind"))]
#[serde(rename_all = "camelCase")]
pub enum DecisionKind {
    Validated,
    WithReserves,
    Refused,
}

impl DecisionKind {
    pub const fn label(self) -> &'static str {
        match self {
            Self::Validated => "Validée",
            Self::WithReserves => "Avec réserves",
            Self::Refused => "Refusée",
        }
    }
}

/// R2 : « Validée » seulement si tous les critères sont atteints.
pub fn allowed(results: &[CriterionResult]) -> Vec<DecisionKind> {
    let mut out = Vec::new();
    if results.iter().all(|r| r.met) {
        out.push(DecisionKind::Validated);
    }
    out.push(DecisionKind::WithReserves);
    out.push(DecisionKind::Refused);
    out
}

/// Une réserve : un texte, et l'anomalie qu'elle suit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Reserve {
    pub text: String,
    #[serde(default)]
    pub anomaly: Option<String>,
}

/// Valeur d'un critère telle qu'elle s'écrit (« 89 % », « 2 »).
pub fn value_text(r: &CriterionResult) -> String {
    match r.value {
        None => "non exécuté".to_owned(),
        Some(v) if r.kind.at_least() => format!("{v} %"),
        Some(v) => v.to_string(),
    }
}

/// Seuil tel qu'il s'écrit (« au moins 95 % », « aucune », « au plus 3 »), en WinAnsi pour le PV.
pub fn threshold_text(c: CriterionKind, threshold: u32) -> String {
    if c.at_least() {
        if threshold == 100 {
            "tous".to_owned()
        } else {
            format!("au moins {threshold} %")
        }
    } else if threshold == 0 {
        "aucune".to_owned()
    } else {
        format!("au plus {threshold}")
    }
}

const fn severity_label(s: Severity) -> &'static str {
    match s {
        Severity::Blocking => "Bloquante",
        Severity::Major => "Majeure",
        Severity::Minor => "Mineure",
    }
}

/// R2 : réserves proposées : chaque critère non atteint qui n'est pas un compte d'anomalies,
/// puis chaque anomalie bloquante ou majeure ouverte (et les mineures d'un critère manqué).
pub fn proposed_reserves(results: &[CriterionResult], inputs: &Inputs) -> Vec<Reserve> {
    let mut out = Vec::new();
    for r in results.iter().filter(|r| !r.met) {
        if r.kind.severity().is_some() {
            continue;
        }
        let text = match r.kind {
            CriterionKind::PassRate | CriterionKind::Executed if r.value.is_none() => {
                format!(
                    "{} : rien d'exécuté sur l'environnement de décision",
                    r.kind.label()
                )
            }
            CriterionKind::PassRate | CriterionKind::Executed => format!(
                "{} : {} au lieu de {} %",
                r.kind.label(),
                value_text(r),
                r.threshold
            ),
            _ => format!(
                "{} : {} au lieu de {} au plus",
                r.kind.label(),
                value_text(r),
                r.threshold
            ),
        };
        out.push(Reserve {
            text,
            anomaly: None,
        });
    }
    let minor_missed = results
        .iter()
        .any(|r| r.kind == CriterionKind::Minor && !r.met);
    for a in &inputs.anomalies {
        if a.severity == Severity::Minor && !minor_missed {
            continue;
        }
        out.push(Reserve {
            text: format!("{} · {} · {}", a.id, severity_label(a.severity), a.title),
            anomaly: Some(a.id.clone()),
        });
    }
    out
}

/// Contrôle d'une décision prononcée (R2) : « Validée » refusée si un critère manque, une
/// décision avec réserves en porte au moins une.
pub fn check_decision(
    decision: DecisionKind,
    results: &[CriterionResult],
    reserves: &[Reserve],
) -> Result<(), CommandError> {
    if !allowed(results).contains(&decision) {
        let missed = results.iter().filter(|r| !r.met).count();
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            format!(
                "« Validée » n'est pas possible : {missed} critère{} non atteint{}.",
                if missed > 1 { "s" } else { "" },
                if missed > 1 { "s" } else { "" }
            ),
        ));
    }
    if decision == DecisionKind::WithReserves && reserves.iter().all(|r| r.text.trim().is_empty()) {
        return Err(CommandError::new(
            CommandErrorKind::InvalidRequest,
            "Une décision avec réserves en porte au moins une.",
        ));
    }
    Ok(())
}

/// Référence d'un PV : `PV-BOUTIQUE-V3-01` (produit et version en capitales, sans accents).
pub fn reference(product: &str, version: &str, number: u32) -> String {
    let slug = |s: &str| -> String {
        let mut out = String::new();
        for c in s.chars() {
            let c = match c {
                'à' | 'â' | 'ä' | 'À' | 'Â' => 'A',
                'é' | 'è' | 'ê' | 'ë' | 'É' | 'È' | 'Ê' => 'E',
                'î' | 'ï' | 'Î' => 'I',
                'ô' | 'ö' | 'Ô' => 'O',
                'ù' | 'û' | 'ü' | 'Ù' | 'Û' => 'U',
                'ç' | 'Ç' => 'C',
                c if c.is_ascii_alphanumeric() => c.to_ascii_uppercase(),
                _ => '-',
            };
            if c != '-' || !out.ends_with('-') {
                out.push(c);
            }
        }
        out.trim_matches('-').to_owned()
    };
    format!("PV-{}-{}-{number:02}", slug(product), slug(version))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn inputs() -> Inputs {
        Inputs {
            execution: Some((16, 18, 18)),
            anomalies: vec![
                OpenAnomaly {
                    id: "ANO-0042".into(),
                    severity: Severity::Major,
                    title: "En-tête Location absent à la création".into(),
                },
                OpenAnomaly {
                    id: "ANO-0040".into(),
                    severity: Severity::Major,
                    title: "Montant renvoyé en texte".into(),
                },
                OpenAnomaly {
                    id: "ANO-0038".into(),
                    severity: Severity::Minor,
                    title: "Bouton « Payer » trop lent".into(),
                },
            ],
            critical_uncovered: 3,
        }
    }

    #[test]
    fn les_criteres_se_calculent_comme_en_6_5_b() {
        let model = Model::default().criteria;
        let mut criteria = model.clone();
        criteria[3].threshold = 3; // ajusté pour v3
        let r = evaluate(&criteria, &model, &inputs());
        assert_eq!(r[0].value, Some(89));
        assert_eq!(r[0].detail, "16 / 18");
        assert!(!r[0].met);
        assert!(r[1].met);
        assert!(!r[2].met);
        assert_eq!(r[2].anomalies, vec!["ANO-0042", "ANO-0040"]);
        assert!(r[3].met && r[3].adjusted);
        assert!(!r[0].adjusted);
        assert!(r[4].met);
        assert_eq!(r[4].detail, "18 / 18");
        assert_eq!(r.iter().filter(|r| r.met).count(), 3);
    }

    #[test]
    fn la_reussite_se_compare_sans_arrondi() {
        let c = [Criterion {
            kind: CriterionKind::PassRate,
            threshold: 95,
        }];
        // 189 / 199 = 94,97 % : affiché 95 %, mais pas atteint.
        let i = Inputs {
            execution: Some((189, 199, 199)),
            ..Inputs::default()
        };
        let r = evaluate(&c, &c, &i);
        assert_eq!(r[0].value, Some(95));
        assert!(!r[0].met);
    }

    #[test]
    fn sans_execution_les_pourcentages_ne_sont_pas_atteints() {
        let model = Model::default().criteria;
        let r = evaluate(&model, &model, &Inputs::default());
        assert!(!r[0].met && r[0].value.is_none());
        assert!(!r[4].met);
        assert!(r[1].met);
        let reserves = proposed_reserves(&r, &Inputs::default());
        assert!(reserves[0].text.contains("rien d'exécuté"));
    }

    #[test]
    fn validee_n_est_proposee_que_si_tout_est_atteint() {
        let model = Model::default().criteria;
        let r = evaluate(&model, &model, &inputs());
        assert_eq!(
            allowed(&r),
            vec![DecisionKind::WithReserves, DecisionKind::Refused]
        );
        assert!(check_decision(DecisionKind::Validated, &r, &[]).is_err());
        let ok = Inputs {
            execution: Some((18, 18, 18)),
            ..Inputs::default()
        };
        let r = evaluate(&model, &model, &ok);
        assert_eq!(allowed(&r)[0], DecisionKind::Validated);
        assert!(check_decision(DecisionKind::Validated, &r, &[]).is_ok());
        assert!(check_decision(DecisionKind::WithReserves, &r, &[]).is_err());
    }

    #[test]
    fn les_ecarts_et_les_anomalies_deviennent_des_reserves() {
        let model = Model::default().criteria;
        let mut criteria = model.clone();
        criteria[3].threshold = 3;
        let r = evaluate(&criteria, &model, &inputs());
        let reserves = proposed_reserves(&r, &inputs());
        let texts: Vec<&str> = reserves.iter().map(|r| r.text.as_str()).collect();
        assert_eq!(
            texts,
            vec![
                "Réussite des tests : 89 % au lieu de 95 %",
                "ANO-0042 · Majeure · En-tête Location absent à la création",
                "ANO-0040 · Majeure · Montant renvoyé en texte",
            ]
        );
        assert_eq!(reserves[1].anomaly.as_deref(), Some("ANO-0042"));
    }

    #[test]
    fn une_nature_ne_compte_qu_une_fois() {
        let c = Criterion {
            kind: CriterionKind::Major,
            threshold: 0,
        };
        assert!(check(&[c, c]).is_err());
        assert!(
            check(&[Criterion {
                kind: CriterionKind::PassRate,
                threshold: 120
            }])
            .is_err()
        );
        assert!(check(&Model::default().criteria).is_ok());
    }

    #[test]
    fn la_reference_du_pv_est_en_capitales_sans_accents() {
        assert_eq!(reference("Boutique", "v3", 1), "PV-BOUTIQUE-V3-01");
        assert_eq!(
            reference("Back-office été", "2.1", 12),
            "PV-BACK-OFFICE-ETE-2-1-12"
        );
    }
}
