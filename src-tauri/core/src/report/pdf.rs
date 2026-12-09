//! Petit écrivain PDF 1.4 (`docs/plan-v8.md`, R4, Q2) : pages A4, Helvetica et Helvetica-Bold
//! (polices standard, sans fichier embarqué) en WinAnsi, texte, filets et rectangles. Assez pour
//! un PV de recette ou un tableau de bord ; écrit à la main, sans crate ni ressource distante.
//! Module pur : il rend des octets, rien n'est écrit ici.
//!
//! [`Pdf`] place à des coordonnées (points, origine en bas à gauche) ; [`Flow`] écrit de haut en
//! bas avec retour à la ligne et saut de page.

use std::fmt::Write as _;

/// Largeur et hauteur d'une page A4, en points.
pub const PAGE_WIDTH: f32 = 595.0;
pub const PAGE_HEIGHT: f32 = 842.0;

/// Largeurs des caractères ASCII 32 à 126 de Helvetica (millièmes de corps, AFM d'Adobe).
const HELVETICA: [u16; 95] = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
    556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
    611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
    667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
    222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

/// Lettre de base d'une lettre accentuée (pour sa largeur).
fn base(c: char) -> char {
    match c {
        'à' | 'â' | 'ä' | 'á' | 'ã' => 'a',
        'é' | 'è' | 'ê' | 'ë' => 'e',
        'î' | 'ï' | 'í' | 'ì' => 'i',
        'ô' | 'ö' | 'ó' | 'ò' | 'õ' => 'o',
        'ù' | 'û' | 'ü' | 'ú' => 'u',
        'ç' => 'c',
        'ÿ' => 'y',
        'À' | 'Â' | 'Ä' | 'Á' => 'A',
        'É' | 'È' | 'Ê' | 'Ë' => 'E',
        'Î' | 'Ï' => 'I',
        'Ô' | 'Ö' => 'O',
        'Ù' | 'Û' | 'Ü' => 'U',
        'Ç' => 'C',
        '«' | '»' => '<',
        '’' | '‘' => '\'',
        '“' | '”' => '"',
        '–' => '-',
        '—' | '…' | 'œ' | 'Œ' | '€' => 'm',
        '•' | '·' => '.',
        '\u{a0}' | '\u{202f}' => ' ',
        other => other,
    }
}

/// Largeur d'un texte, en points.
pub fn width(text: &str, size: f32, bold: bool) -> f32 {
    let units: u32 = text
        .chars()
        .map(|c| {
            let c = base(c);
            let code = c as u32;
            if (32..=126).contains(&code) {
                u32::from(HELVETICA[(code - 32) as usize])
            } else {
                556
            }
        })
        .sum();
    // Le gras est un peu plus large ; l'approximation suffit pour couper les lignes.
    let factor = if bold { 1.06 } else { 1.0 };
    #[allow(clippy::cast_precision_loss)]
    let units = units as f32;
    units * size / 1000.0 * factor
}

/// Coupe `text` en lignes qui tiennent dans `max` points (aux espaces ; un mot trop long reste
/// seul sur sa ligne).
pub fn wrap(text: &str, size: f32, bold: bool, max: f32) -> Vec<String> {
    let mut lines = Vec::new();
    for paragraph in text.split('\n') {
        let mut line = String::new();
        for word in paragraph.split(' ') {
            let candidate = if line.is_empty() {
                word.to_owned()
            } else {
                format!("{line} {word}")
            };
            if !line.is_empty() && width(&candidate, size, bold) > max {
                lines.push(std::mem::take(&mut line));
                line = word.to_owned();
            } else {
                line = candidate;
            }
        }
        lines.push(line);
    }
    lines
}

/// Octet WinAnsi (cp1252) d'un caractère ; `?` s'il n'y en a pas.
fn win_ansi(c: char) -> u8 {
    match c {
        '€' => 0x80,
        '…' => 0x85,
        'Œ' => 0x8C,
        '‘' => 0x91,
        '’' => 0x92,
        '“' => 0x93,
        '”' => 0x94,
        '•' => 0x95,
        '–' => 0x96,
        '—' => 0x97,
        'œ' => 0x9C,
        '\u{202f}' => 0xA0,
        c if (c as u32) < 0x80 => c as u8,
        c if (0xA0..=0xFF).contains(&(c as u32)) => u8::try_from(c as u32).unwrap_or(b'?'),
        _ => b'?',
    }
}

/// Chaîne PDF littérale : `(…)` en WinAnsi, parenthèses et barres obliques échappées.
fn literal(text: &str) -> Vec<u8> {
    let mut out = vec![b'('];
    for c in text.chars() {
        let b = win_ansi(c);
        if matches!(b, b'(' | b')' | b'\\') {
            out.push(b'\\');
        }
        out.push(b);
    }
    out.push(b')');
    out
}

/// Un document en construction : une liste de pages, chacune un flux de contenu.
#[derive(Debug, Clone, Default)]
pub struct Pdf {
    pages: Vec<Vec<u8>>,
}

impl Pdf {
    pub fn new() -> Self {
        Self {
            pages: vec![Vec::new()],
        }
    }

    pub fn new_page(&mut self) {
        self.pages.push(Vec::new());
    }

    pub fn page_count(&self) -> usize {
        self.pages.len()
    }

    fn current(&mut self) -> &mut Vec<u8> {
        if self.pages.is_empty() {
            self.pages.push(Vec::new());
        }
        let last = self.pages.len() - 1;
        &mut self.pages[last]
    }

    fn page(&mut self, index: usize) -> &mut Vec<u8> {
        &mut self.pages[index]
    }

    /// Texte à `(x, y)` (ligne de base), en gris `gray` (0 : noir).
    pub fn text(&mut self, x: f32, y: f32, size: f32, bold: bool, gray: f32, text: &str) {
        let page = self.pages.len() - 1;
        self.text_on(page, x, y, size, bold, gray, text);
    }

    #[allow(clippy::too_many_arguments)]
    fn text_on(
        &mut self,
        page: usize,
        x: f32,
        y: f32,
        size: f32,
        bold: bool,
        gray: f32,
        text: &str,
    ) {
        let font = if bold { "F2" } else { "F1" };
        let out = self.page(page);
        out.extend_from_slice(
            format!("BT {gray:.2} g /{font} {size:.1} Tf {x:.1} {y:.1} Td ").as_bytes(),
        );
        out.extend_from_slice(&literal(text));
        out.extend_from_slice(b" Tj ET\n");
    }

    /// Filet de `(x1, y1)` à `(x2, y2)`.
    pub fn line(&mut self, x1: f32, y1: f32, x2: f32, y2: f32, width: f32, gray: f32) {
        let out = self.current();
        out.extend_from_slice(
            format!("{gray:.2} G {width:.2} w {x1:.1} {y1:.1} m {x2:.1} {y2:.1} l S\n").as_bytes(),
        );
    }

    /// Rectangle plein (`fill`) ou contour.
    pub fn rect(&mut self, x: f32, y: f32, w: f32, h: f32, gray: f32, fill: bool) {
        let out = self.current();
        let op = if fill {
            format!("{gray:.2} g {x:.1} {y:.1} {w:.1} {h:.1} re f\n")
        } else {
            format!("{gray:.2} G 0.6 w {x:.1} {y:.1} {w:.1} {h:.1} re S\n")
        };
        out.extend_from_slice(op.as_bytes());
    }

    /// Le fichier : catalogue, pages, deux polices, flux, table des renvois.
    pub fn finish(self, title: &str) -> Vec<u8> {
        let mut out: Vec<u8> = b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n".to_vec();
        let mut offsets: Vec<usize> = Vec::new();
        let pages = if self.pages.is_empty() {
            vec![Vec::new()]
        } else {
            self.pages
        };
        let n = pages.len();
        // 1 catalogue, 2 pages, 3 et 4 polices, 5 infos, puis (page, contenu) par page.
        let page_id = |i: usize| 6 + 2 * i;
        let mut push = |out: &mut Vec<u8>, id: usize, body: &[u8]| {
            offsets.push(out.len());
            out.extend_from_slice(format!("{id} 0 obj\n").as_bytes());
            out.extend_from_slice(body);
            out.extend_from_slice(b"\nendobj\n");
        };
        push(&mut out, 1, b"<< /Type /Catalog /Pages 2 0 R >>");
        let kids: String = (0..n).fold(String::new(), |mut s, i| {
            let _ = write!(s, "{} 0 R ", page_id(i));
            s
        });
        push(
            &mut out,
            2,
            format!("<< /Type /Pages /Kids [{}] /Count {n} >>", kids.trim_end()).as_bytes(),
        );
        for (id, name) in [(3, "Helvetica"), (4, "Helvetica-Bold")] {
            push(
                &mut out,
                id,
                format!(
                    "<< /Type /Font /Subtype /Type1 /BaseFont /{name} /Encoding /WinAnsiEncoding >>"
                )
                .as_bytes(),
            );
        }
        let mut info = b"<< /Producer (Arnod) /Title ".to_vec();
        info.extend_from_slice(&literal(title));
        info.extend_from_slice(b" >>");
        push(&mut out, 5, &info);
        for (i, content) in pages.into_iter().enumerate() {
            push(
                &mut out,
                page_id(i),
                format!(
                    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_WIDTH:.0} {PAGE_HEIGHT:.0}] \
                     /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {} 0 R >>",
                    page_id(i) + 1
                )
                .as_bytes(),
            );
            let mut stream = format!("<< /Length {} >>\nstream\n", content.len()).into_bytes();
            stream.extend_from_slice(&content);
            stream.extend_from_slice(b"\nendstream");
            push(&mut out, page_id(i) + 1, &stream);
        }
        let xref = out.len();
        let count = offsets.len() + 1;
        out.extend_from_slice(format!("xref\n0 {count}\n0000000000 65535 f \n").as_bytes());
        for offset in offsets {
            out.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
        }
        out.extend_from_slice(
            format!(
                "trailer\n<< /Size {count} /Root 1 0 R /Info 5 0 R >>\nstartxref\n{xref}\n%%EOF\n"
            )
            .as_bytes(),
        );
        out
    }
}

/// Marge d'une page.
pub const MARGIN: f32 = 50.0;
/// Bas de la zone écrite (au-dessus du pied de page).
const BOTTOM: f32 = 70.0;

/// Écriture de haut en bas : chaque appel avance le curseur, une page pleine en ouvre une autre.
#[derive(Debug, Clone)]
pub struct Flow {
    pub pdf: Pdf,
    /// Ligne de base suivante.
    pub y: f32,
}

impl Default for Flow {
    fn default() -> Self {
        Self::new()
    }
}

/// Une colonne d'un tableau : largeur, texte en gras.
#[derive(Debug, Clone, Copy)]
pub struct Column {
    pub width: f32,
    pub bold: bool,
}

impl Flow {
    pub fn new() -> Self {
        Self {
            pdf: Pdf::new(),
            y: PAGE_HEIGHT - MARGIN,
        }
    }

    /// Largeur utile.
    pub fn content_width() -> f32 {
        PAGE_WIDTH - 2.0 * MARGIN
    }

    /// Garde `height` points de place, sinon passe à la page suivante.
    pub fn ensure(&mut self, height: f32) {
        if self.y - height < BOTTOM {
            self.pdf.new_page();
            self.y = PAGE_HEIGHT - MARGIN;
        }
    }

    pub fn space(&mut self, height: f32) {
        self.y -= height;
    }

    /// Paragraphe coupé à la largeur utile, à partir de `indent`.
    pub fn para(&mut self, text: &str, size: f32, bold: bool, gray: f32, indent: f32) {
        let leading = size * 1.35;
        for line in wrap(text, size, bold, Self::content_width() - indent) {
            self.ensure(leading);
            self.y -= leading;
            self.pdf.text(
                MARGIN + indent,
                self.y + size * 0.3,
                size,
                bold,
                gray,
                &line,
            );
        }
    }

    /// Filet sur toute la largeur.
    pub fn rule(&mut self, gray: f32) {
        self.ensure(6.0);
        self.y -= 4.0;
        self.pdf
            .line(MARGIN, self.y, PAGE_WIDTH - MARGIN, self.y, 0.6, gray);
        self.y -= 2.0;
    }

    /// Ligne d'un tableau : chaque cellule coupée à sa colonne, la ligne prend la plus haute ;
    /// `shade` : fond gris (en-tête).
    pub fn row(&mut self, columns: &[Column], cells: &[&str], size: f32, shade: bool) {
        let leading = size * 1.35;
        let wrapped: Vec<Vec<String>> = columns
            .iter()
            .zip(cells)
            .map(|(c, text)| wrap(text, size, c.bold, c.width - 6.0))
            .collect();
        let lines = wrapped.iter().map(Vec::len).max().unwrap_or(1).max(1);
        #[allow(clippy::cast_precision_loss)]
        let height = lines as f32 * leading + 6.0;
        self.ensure(height);
        if shade {
            self.pdf.rect(
                MARGIN,
                self.y - height,
                Self::content_width(),
                height,
                0.93,
                true,
            );
        }
        let mut x = MARGIN;
        for (column, lines) in columns.iter().zip(&wrapped) {
            let mut y = self.y - 3.0;
            for line in lines {
                y -= leading;
                self.pdf
                    .text(x + 3.0, y + size * 0.3, size, column.bold, 0.0, line);
            }
            x += column.width;
        }
        self.y -= height;
        self.pdf
            .line(MARGIN, self.y, PAGE_WIDTH - MARGIN, self.y, 0.4, 0.8);
    }

    /// Pied de chaque page : `text` à gauche, « page i / n » à droite.
    pub fn finish(mut self, title: &str, footer: &str) -> Vec<u8> {
        let n = self.pdf.page_count();
        for i in 0..n {
            let page = format!("page {} / {n}", i + 1);
            let size = 7.5;
            self.pdf.text_on(i, MARGIN, 40.0, size, false, 0.45, footer);
            let w = width(&page, size, false);
            self.pdf
                .text_on(i, PAGE_WIDTH - MARGIN - w, 40.0, size, false, 0.45, &page);
        }
        self.pdf.finish(title)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Chaque renvoi de la table pointe sur le début de son objet.
    fn check_xref(bytes: &[u8]) {
        let tail = &bytes[bytes.len() - 40..];
        let tail = std::str::from_utf8(tail).expect("fin en ASCII");
        let start: usize = tail
            .rsplit("startxref\n")
            .next()
            .and_then(|s| s.lines().next())
            .and_then(|s| s.parse().ok())
            .expect("startxref");
        let table = std::str::from_utf8(&bytes[start..]).expect("table en ASCII");
        assert!(table.starts_with("xref"));
        let entries: Vec<&str> = table
            .lines()
            .skip(3)
            .take_while(|l| l.ends_with(" n "))
            .collect();
        assert!(!entries.is_empty());
        for (i, entry) in entries.iter().enumerate() {
            let offset: usize = entry[..10].parse().expect("décalage");
            let head = format!("{} 0 obj", i + 1);
            assert_eq!(
                &bytes[offset..offset + head.len()],
                head.as_bytes(),
                "objet {}",
                i + 1
            );
        }
    }

    #[test]
    fn un_document_a_des_renvois_justes_et_du_texte_en_winansi() {
        let mut flow = Flow::new();
        flow.para(
            "Procès-verbal de recette (« Boutique v3 ») — 89 %",
            16.0,
            true,
            0.0,
            0.0,
        );
        for i in 0..80 {
            flow.para(
                &format!("Ligne {i} : réserve à lever"),
                10.0,
                false,
                0.0,
                0.0,
            );
        }
        assert!(
            flow.pdf.page_count() >= 2,
            "le flux passe à la page suivante"
        );
        let bytes = flow.finish("PV", "Produit par Arnod");
        assert!(bytes.starts_with(b"%PDF-1.4"));
        assert!(bytes.ends_with(b"%%EOF\n"));
        check_xref(&bytes);
        // « è » en WinAnsi (0xE8), parenthèses échappées, guillemets français (0xAB, 0xBB).
        let needle: &[u8] = b"(Proc\xE8s-verbal de recette \\(\xAB Boutique v3 \xBB\\) \x97 89 %)";
        assert!(bytes.windows(needle.len()).any(|w| w == needle));
    }

    #[test]
    fn le_texte_se_coupe_a_la_largeur() {
        let lines = wrap("un deux trois quatre cinq six sept huit", 10.0, false, 60.0);
        assert!(lines.len() > 2);
        assert!(
            lines
                .iter()
                .all(|l| width(l, 10.0, false) <= 60.0 || !l.contains(' '))
        );
        assert!((width("i", 10.0, false) - 2.22).abs() < 0.01);
    }

    #[test]
    fn pdftotext_relit_le_document_quand_il_est_installe() {
        let Ok(dir) = tempfile::tempdir() else { return };
        let mut flow = Flow::new();
        flow.para("Décision : AVEC RÉSERVES", 12.0, true, 0.0, 0.0);
        let cols = [
            Column {
                width: 200.0,
                bold: false,
            },
            Column {
                width: 100.0,
                bold: true,
            },
        ];
        flow.row(&cols, &["Réussite des tests", "89 %"], 10.0, true);
        let file = dir.path().join("pv.pdf");
        std::fs::write(&file, flow.finish("PV", "pied")).expect("écrit");
        let Ok(out) = std::process::Command::new("pdftotext")
            .args(["-enc", "UTF-8"])
            .arg(&file)
            .arg("-")
            .output()
        else {
            return;
        };
        let text = String::from_utf8_lossy(&out.stdout);
        assert!(text.contains("AVEC RÉSERVES"), "{text}");
        assert!(text.contains("Réussite des tests"), "{text}");
        assert!(text.contains("page 1 / 1"), "{text}");
    }
}
