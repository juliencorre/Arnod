//! PV de recette en PDF (`docs/plan-v8.md`, lot A, CS4, R4 ; 6.5-d) : tout vient de la décision
//! enregistrée, qui garde ce que le PV écrit. Module pur.

use super::pdf::{Column, Flow};
use crate::recette::criteria::{self, DecisionKind};
use crate::recette::decision::DecisionRecord;
use crate::text::count;

/// `2026-11-06T10:05` → `06/11/2026 10:05`.
pub fn french_stamp(stamp: &str) -> String {
    let (date, time) = stamp.split_once('T').unwrap_or((stamp, ""));
    let mut parts = date.split('-');
    let (Some(y), Some(m), Some(d)) = (parts.next(), parts.next(), parts.next()) else {
        return stamp.to_owned();
    };
    if time.is_empty() {
        format!("{d}/{m}/{y}")
    } else {
        format!("{d}/{m}/{y} {time}")
    }
}

/// Titre d'une version : « Boutique v3 — paiement en plusieurs fois ».
pub fn version_title(record: &DecisionRecord) -> String {
    let base = format!("{} {}", record.product_name, record.version_number);
    if record.label.is_empty() {
        base
    } else {
        format!("{base} — {}", record.label)
    }
}

/// Le PV d'une décision.
pub fn render(record: &DecisionRecord) -> Vec<u8> {
    let mut f = Flow::new();
    f.para("PROCÈS-VERBAL DE RECETTE", 9.0, true, 0.45, 0.0);
    f.para(&version_title(record), 18.0, true, 0.0, 0.0);
    f.space(8.0);
    let facts = [
        Column {
            width: 130.0,
            bold: false,
        },
        Column {
            width: Flow::content_width() - 130.0,
            bold: true,
        },
    ];
    let execution = record.execution.as_ref().map_or_else(
        || "aucune exécution terminée".to_owned(),
        |e| format!("E{} · {}", e.number, french_stamp(&e.started)),
    );
    let results = record.execution.as_ref().map_or_else(
        || "—".to_owned(),
        |e| {
            format!(
                "campagne {} : {}, {}, {} en échec",
                e.campaign,
                count(e.played, "test", "tests"),
                count(e.passed, "réussi", "réussis"),
                e.played - e.passed
            )
        },
    );
    let contracts = if record.contracts.is_empty() {
        "—".to_owned()
    } else {
        record.contracts.join(", ")
    };
    for (label, value) in [
        ("Projet", record.project.as_str()),
        ("Environnement", record.environment.as_str()),
        ("Exécution", execution.as_str()),
        ("Contrats", contracts.as_str()),
        ("Résultats", results.as_str()),
    ] {
        f.row(&facts, &[label, value], 9.5, false);
    }

    f.space(14.0);
    f.para("Critères de sortie", 12.0, true, 0.0, 0.0);
    f.space(4.0);
    let cols = [
        Column {
            width: 245.0,
            bold: false,
        },
        Column {
            width: 80.0,
            bold: false,
        },
        Column {
            width: 80.0,
            bold: true,
        },
        Column {
            width: Flow::content_width() - 405.0,
            bold: false,
        },
    ];
    f.row(&cols, &["Critère", "Seuil", "Obtenu", "Atteint"], 9.0, true);
    for c in &record.criteria {
        let threshold = format!(
            "{}{}",
            criteria::threshold_text(c.kind, c.threshold),
            if c.adjusted { " (ajusté)" } else { "" }
        );
        let value = if c.kind == criteria::CriterionKind::Executed && !c.detail.is_empty() {
            c.detail.clone()
        } else {
            criteria::value_text(c)
        };
        f.row(
            &cols,
            &[
                c.kind.label(),
                &threshold,
                &value,
                if c.met { "oui" } else { "non" },
            ],
            9.5,
            false,
        );
    }

    f.space(16.0);
    let decision = match record.decision {
        DecisionKind::Validated => "VALIDÉE",
        DecisionKind::WithReserves => "AVEC RÉSERVES",
        DecisionKind::Refused => "REFUSÉE",
    };
    f.para(&format!("Décision : {decision}"), 13.0, true, 0.0, 0.0);
    if !record.reserves.is_empty() {
        f.space(10.0);
        f.para("Réserves", 12.0, true, 0.0, 0.0);
        for (i, r) in record.reserves.iter().enumerate() {
            f.para(&format!("{}. {}", i + 1, r.text), 10.0, false, 0.0, 8.0);
        }
    }
    if !record.comment.is_empty() {
        f.space(10.0);
        f.para("Commentaire", 12.0, true, 0.0, 0.0);
        f.para(&record.comment, 10.0, false, 0.0, 0.0);
    }

    f.space(24.0);
    f.ensure(90.0);
    let half = Flow::content_width() / 2.0;
    let top = f.y;
    for (i, who) in ["Responsable de recette", "Représentant métier"]
        .iter()
        .enumerate()
    {
        #[allow(clippy::cast_precision_loss)]
        let x = super::pdf::MARGIN + half * i as f32;
        f.pdf.rect(x, top - 80.0, half - 10.0, 80.0, 0.6, false);
        f.pdf.text(x + 8.0, top - 16.0, 10.0, true, 0.0, who);
        f.pdf.text(x + 8.0, top - 34.0, 9.0, false, 0.35, "Nom :");
        f.pdf
            .text(x + 8.0, top - 52.0, 9.0, false, 0.35, "Date et signature :");
    }
    f.y = top - 90.0;

    let footer = format!(
        "Produit par Arnod le {} · réf. {}",
        french_stamp(&record.date).replacen(' ', " à ", 1),
        record.reference
    );
    f.finish(
        &format!("PV de recette · {}", version_title(record)),
        &footer,
    )
}
