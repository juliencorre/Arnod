//! Règles des jeux de données (`docs/plan-v4.md`, R11, R12).

use std::fs;

use super::*;
use crate::opencollection::ROOT_FILE;
use crate::request::model::Request;

#[test]
fn r11_csv_avec_guillemets_et_separateurs() {
    let table = parse("statut;limite;note\npending;10;\"a;b\"\n\npaid;\"1\"\"0\";\n");
    assert_eq!(table.columns, ["statut", "limite", "note"]);
    assert_eq!(
        table.rows,
        [
            vec!["pending".to_owned(), "10".to_owned(), "a;b".to_owned()],
            vec!["paid".to_owned(), "1\"0".to_owned(), String::new()],
        ]
    );
    let again = parse(&render(&table));
    assert_eq!(again, table);
}

#[test]
fn r11_coller_depuis_un_tableur() {
    assert_eq!(
        parse_rows("pending\t10\t200\r\npaid\t10\t200\r\n"),
        [["pending", "10", "200"], ["paid", "10", "200"]].map(|r| r.map(str::to_owned).to_vec())
    );
}

#[test]
fn r12_un_cas_par_ligne_non_vide() {
    let table = DataTable {
        columns: vec!["statut".into(), "".into(), "limite".into()],
        rows: vec![
            vec!["pending".into(), "x".into(), "10".into()],
            vec!["".into(), "".into(), "".into()],
        ],
    };
    let cases = cases(&table);
    assert_eq!(cases.len(), 1);
    assert_eq!(cases[0].get("statut").map(String::as_str), Some("pending"));
    assert_eq!(cases[0].len(), 2, "une colonne sans nom est ignorée");
}

fn project() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    fs::write(
        dir.path().join(ROOT_FILE),
        "opencollection: 1.0.0\ninfo:\n  name: Projet\n",
    )
    .unwrap();
    file::write(
        &dir.path().join("lister.yml"),
        &Request::new("Lister les commandes"),
    )
    .unwrap();
    dir
}

#[test]
fn r11_le_tableau_d_arnod_va_dans_donnees_et_se_lie_par_etiquette() {
    let dir = project();
    let table = DataTable {
        columns: vec!["statut".into(), "limite".into()],
        rows: vec![vec!["pending".into(), "10".into()]],
    };
    let set = save(dir.path(), "lister.yml", &table).unwrap();
    assert!(set.link.editable);
    assert!(set.link.file.starts_with("données/"));
    assert_eq!(set.table, table);
    let text = fs::read_to_string(dir.path().join("lister.yml")).unwrap();
    assert!(text.contains("data:données/"), "{text}");
    // L'étiquette n'est pas montrée parmi celles de l'utilisateur (R20).
    let request = file::read(&dir.path().join("lister.yml")).unwrap();
    assert!(request.tags.is_empty());
    assert_eq!(request.data, Some(set.link.clone()));
    // L'arborescence ne montre pas `données/`.
    assert_eq!(tree::read(dir.path()).unwrap().len(), 1);
    remove(dir.path(), "lister.yml").unwrap();
    assert!(
        file::read(&dir.path().join("lister.yml"))
            .unwrap()
            .data
            .is_none()
    );
}

#[test]
fn r11_un_fichier_importe_est_en_lecture_seule() {
    let dir = project();
    let outside = tempfile::tempdir().unwrap();
    let source = outside.path().join("filtres.csv");
    fs::write(&source, "statut,limite\npending,10\npaid,1\n").unwrap();
    let (set, _) = import(dir.path(), "lister.yml", &source).unwrap();
    assert!(!set.link.editable);
    assert_eq!(set.table.rows.len(), 2);
    let refused = save(dir.path(), "lister.yml", &set.table);
    assert!(refused.is_err());
}

#[test]
fn a_bis_un_classeur_est_lu_par_sa_premiere_feuille() {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("src/dataset/fixtures/cas.xlsx");
    let rows = workbook_rows("cas.xlsx", &fs::read(&fixture).unwrap()).unwrap();
    assert_eq!(
        rows,
        [
            vec!["statut", "limite", "client"],
            vec!["pending", "10", "Testeur"],
            vec!["paid", "1.5", "Testeur, SA"],
        ]
    );
}

#[test]
fn a_bis_un_classeur_importe_est_range_tel_quel_et_relu() {
    let dir = project();
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("src/dataset/fixtures/cas.xlsx");
    let (set, _) = import(dir.path(), "lister.yml", &fixture).unwrap();
    assert!(!set.link.editable);
    assert!(set.link.file.ends_with("cas.xlsx"), "{}", set.link.file);
    assert_eq!(set.table.columns, ["statut", "limite", "client"]);
    assert_eq!(set.table.rows.len(), 2);
    let kept = dir.path().join(&set.link.file);
    assert_eq!(fs::read(&kept).unwrap(), fs::read(&fixture).unwrap());
    // Relu à chaque envoi : le jeu de la requête est celui du classeur.
    let again = of_request(dir.path(), "lister.yml").unwrap().unwrap();
    assert_eq!(again.table, set.table);
    assert!(save(dir.path(), "lister.yml", &set.table).is_err());
}

#[test]
fn a_bis_un_faux_classeur_est_refuse_sans_rien_ranger() {
    let dir = project();
    let outside = tempfile::tempdir().unwrap();
    let source = outside.path().join("faux.xlsx");
    fs::write(&source, "pas un classeur").unwrap();
    let error = import(dir.path(), "lister.yml", &source).unwrap_err();
    assert!(
        error.message.contains("n'est pas un classeur lisible"),
        "{}",
        error.message
    );
    assert!(!dir.path().join("données").join("faux.xlsx").exists());
}

// GP7 (docs/plan-glisser-partout.md) : un fichier déposé sur « Données ».

#[test]
fn gp7_un_fichier_depose_remplace_le_jeu_de_donnees_et_s_annule() {
    let dir = project();
    let table = DataTable {
        columns: vec!["statut".into()],
        rows: vec![vec!["pending".into()]],
    };
    let old = save(dir.path(), "lister.yml", &table).unwrap();
    let request = dir.path().join("lister.yml");
    let before = fs::read_to_string(&request).unwrap();

    let (set, undo) = receive(
        dir.path(),
        "lister.yml",
        "Clients 2026.csv",
        b"nom;ville\nAda;Lyon\n",
    )
    .unwrap();
    assert!(!set.link.editable);
    assert_eq!(set.table.columns, ["nom", "ville"]);
    let kept = dir.path().join(&set.link.file);
    assert_eq!(fs::read(&kept).unwrap(), b"nom;ville\nAda;Lyon\n");

    undo.apply().unwrap();
    assert_eq!(fs::read_to_string(&request).unwrap(), before);
    assert!(!kept.exists());
    let back = of_request(dir.path(), "lister.yml").unwrap().unwrap();
    assert_eq!(back, old);
}

#[test]
fn gp7_annuler_garde_ce_qui_a_change_depuis_dans_la_requete() {
    let dir = project();
    let request = dir.path().join("lister.yml");
    let (_, undo) = receive(dir.path(), "lister.yml", "cas.csv", b"statut\npaid\n").unwrap();
    let mut edited = file::read(&request).unwrap();
    edited.url = "https://exemple.fr/orders".into();
    file::write(&request, &edited).unwrap();

    undo.apply().unwrap();
    let back = file::read(&request).unwrap();
    assert_eq!(back.data, None);
    assert_eq!(back.url, "https://exemple.fr/orders");
}

#[test]
fn gp7_un_csv_qui_n_est_pas_en_utf8_se_refuse_par_son_nom() {
    let dir = project();
    // « é » écrit par un tableur en Windows-1252.
    let error = receive(dir.path(), "lister.yml", "cas.csv", b"libell\xe9\nx\n").unwrap_err();
    assert_eq!(
        error.message,
        "« cas.csv » n'est pas un texte UTF-8 : enregistrez-le en « CSV UTF-8 » depuis votre tableur."
    );
    assert!(!dir.path().join("données/cas.csv").exists());
    assert_eq!(
        file::read(&dir.path().join("lister.yml")).unwrap().data,
        None
    );
}

#[test]
fn gp7_un_fichier_qui_n_est_pas_un_tableau_se_refuse() {
    let dir = project();
    let error = receive(
        dir.path(),
        "lister.yml",
        "contrat.yaml",
        b"openapi: 3.0.0\n",
    )
    .unwrap_err();
    assert_eq!(
        error.message,
        "« contrat.yaml » n'est pas un jeu de données : il faut un fichier CSV ou un classeur."
    );
    assert!(receive(dir.path(), "lister.yml", "export.TXT", b"nom\nAda\n").is_ok());
}
