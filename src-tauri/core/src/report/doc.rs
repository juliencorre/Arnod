//! Document d'export du tableau de bord (`docs/plan-v8.md`, TB5, R4) : un titre, des chiffres
//! clés et des tableaux, rendus en HTML autonome (sans script) ou en PDF écrit à la main.
//! Module pur : rien n'est lu ni écrit ici.

use super::escape;
use super::pdf::{Column, Flow};

/// Un tableau du document.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Table {
    pub title: String,
    pub note: String,
    pub columns: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

/// Un document exporté : titre, sous-titre, chiffres clés (libellé, valeur), tableaux.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Doc {
    pub title: String,
    pub subtitle: String,
    pub figures: Vec<(String, String)>,
    pub tables: Vec<Table>,
    /// « Produit par Arnod le … ».
    pub footer: String,
}

const STYLE: &str = "
:root { color-scheme: light dark; --bg: #fbfaf8; --surface: #ffffff; --text: #1d1b18;
  --muted: #6b665e; --line: #e6e2db; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #1b1a18; --surface: #23221f; --text: #ecebe8; --muted: #a8a39b; --line: #3a3833; }
}
body { margin: 0; background: var(--bg); color: var(--text);
  font: 14px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; }
main { max-width: 960px; margin: 0 auto; padding: 32px 24px; }
h1 { font-size: 22px; margin: 0 0 4px; }
h2 { font-size: 15px; margin: 28px 0 4px; }
.sub, .note, footer { color: var(--muted); }
.figures { display: flex; flex-wrap: wrap; gap: 12px; margin: 20px 0 0; padding: 0; list-style: none; }
.figures li { background: var(--surface); border: 1px solid var(--line); border-radius: 8px;
  padding: 10px 14px; min-width: 120px; }
.figures b { display: block; font-size: 20px; }
table { width: 100%; border-collapse: collapse; background: var(--surface); margin-top: 8px; }
th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { font-size: 12px; color: var(--muted); font-weight: 600; }
footer { margin-top: 32px; font-size: 12px; }
";

impl Doc {
    /// HTML autonome : styles en ligne, aucun script ni ressource distante.
    pub fn to_html(&self) -> String {
        let mut out = String::from(
            "<!doctype html>\n<html lang=\"fr\">\n<head>\n<meta charset=\"utf-8\">\n\
             <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n",
        );
        out.push_str(&format!(
            "<title>{}</title>\n<style>{STYLE}</style>\n</head>\n<body>\n<main>\n",
            escape(&self.title)
        ));
        out.push_str(&format!("<h1>{}</h1>\n", escape(&self.title)));
        if !self.subtitle.is_empty() {
            out.push_str(&format!(
                "<p class=\"sub\">{}</p>\n",
                escape(&self.subtitle)
            ));
        }
        if !self.figures.is_empty() {
            out.push_str("<ul class=\"figures\">\n");
            for (label, value) in &self.figures {
                out.push_str(&format!(
                    "<li><b>{}</b>{}</li>\n",
                    escape(value),
                    escape(label)
                ));
            }
            out.push_str("</ul>\n");
        }
        for t in &self.tables {
            out.push_str(&format!("<h2>{}</h2>\n", escape(&t.title)));
            if !t.note.is_empty() {
                out.push_str(&format!("<p class=\"note\">{}</p>\n", escape(&t.note)));
            }
            out.push_str("<table>\n<thead><tr>");
            for c in &t.columns {
                out.push_str(&format!("<th>{}</th>", escape(c)));
            }
            out.push_str("</tr></thead>\n<tbody>\n");
            for row in &t.rows {
                out.push_str("<tr>");
                for cell in row {
                    out.push_str(&format!("<td>{}</td>", escape(cell)));
                }
                out.push_str("</tr>\n");
            }
            out.push_str("</tbody>\n</table>\n");
        }
        out.push_str(&format!(
            "<footer>{}</footer>\n</main>\n</body>\n</html>\n",
            escape(&self.footer)
        ));
        out
    }

    /// PDF A4 : les mêmes tableaux, colonnes de largeur égale (la première plus large).
    pub fn to_pdf(&self) -> Vec<u8> {
        let mut f = Flow::new();
        f.para(&self.title, 18.0, true, 0.0, 0.0);
        if !self.subtitle.is_empty() {
            f.para(&self.subtitle, 10.0, false, 0.4, 0.0);
        }
        if !self.figures.is_empty() {
            f.space(6.0);
            let text = self
                .figures
                .iter()
                .map(|(l, v)| format!("{v} {l}"))
                .collect::<Vec<_>>()
                .join(" · ");
            f.para(&text, 10.0, false, 0.0, 0.0);
        }
        for t in &self.tables {
            f.space(12.0);
            f.ensure(48.0);
            f.para(&t.title, 12.0, true, 0.0, 0.0);
            if !t.note.is_empty() {
                f.para(&t.note, 9.0, false, 0.4, 0.0);
            }
            f.space(4.0);
            let n = t.columns.len().max(1);
            let total = Flow::content_width();
            // La première colonne prend le double des autres.
            #[allow(clippy::cast_precision_loss)]
            let unit = total / (n as f32 + 1.0);
            let columns: Vec<Column> = (0..n)
                .map(|i| Column {
                    width: if i == 0 { unit * 2.0 } else { unit },
                    bold: false,
                })
                .collect();
            let head: Vec<&str> = t.columns.iter().map(String::as_str).collect();
            f.row(&columns, &head, 9.0, true);
            for row in &t.rows {
                let cells: Vec<&str> = row.iter().map(String::as_str).collect();
                f.row(&columns, &cells, 9.0, false);
            }
        }
        f.finish(&self.title, &self.footer)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn doc() -> Doc {
        Doc {
            title: "Tableau de bord · Boutique v3".into(),
            subtitle: "Recette fonctionnelle".into(),
            figures: vec![("réussite".into(), "89 %".into())],
            tables: vec![Table {
                title: "Échecs".into(),
                note: String::new(),
                columns: vec!["Test".into(), "Catégorie".into()],
                rows: vec![vec!["Créer <une> commande".into(), "Défaut produit".into()]],
            }],
            footer: "Produit par Arnod".into(),
        }
    }

    #[test]
    fn le_html_est_autonome_et_echappe() {
        let html = doc().to_html();
        assert!(html.contains("Créer &lt;une&gt; commande"));
        assert!(!html.contains("<script"));
        assert!(!html.contains("http://") && !html.contains("https://"));
    }

    #[test]
    fn le_pdf_est_un_pdf() {
        let pdf = doc().to_pdf();
        assert!(pdf.starts_with(b"%PDF-1.4"));
        assert!(pdf.ends_with(b"%%EOF\n"));
    }
}
