//! Fichiers déposés sur la fenêtre (`docs/plan-glisser-partout.md`, GP1, GP2, R5, R6), sur les
//! collections d'exemple et de vrais dossiers temporaires.

use super::*;
use crate::import::{ImportOptions, ImportTarget, SourceFormat, run};
use crate::state::AppState;

const OPENAPI: &str = "openapi: 3.1.0\ninfo:\n  title: Commandes\n  version: 1.0.0\npaths:\n  /orders:\n    get:\n      responses:\n        '200':\n          description: ok\n";
const SWAGGER: &str = r#"{"swagger":"2.0","info":{"title":"Stock","version":"1"},"paths":{}}"#;

fn text(path: &str, text: &str) -> DroppedFile {
    DroppedFile {
        path: path.to_owned(),
        text: Some(text.to_owned()),
    }
}

fn binary(path: &str) -> DroppedFile {
    DroppedFile {
        path: path.to_owned(),
        text: None,
    }
}

fn source_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("src")
}

fn fixture(path: &str) -> String {
    fs::read_to_string(source_dir().join(path)).unwrap()
}

/// Fichiers du dossier `dir`, tels que déposés sous `prefix`.
fn tree_of(dir: &Path, prefix: &str) -> Vec<DroppedFile> {
    let mut out = Vec::new();
    for entry in fs::read_dir(dir).unwrap().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = format!("{prefix}{name}");
        if entry.path().is_dir() {
            out.extend(tree_of(&entry.path(), &format!("{path}/")));
        } else {
            out.push(text(&path, &fs::read_to_string(entry.path()).unwrap()));
        }
    }
    out
}

fn bruno_files(prefix: &str) -> Vec<DroppedFile> {
    tree_of(&source_dir().join("bruno/fixtures/boutique"), prefix)
}

/// Tous les fichiers sous `dir`, relatifs à lui.
fn files_under(dir: &Path) -> Vec<String> {
    let mut found: Vec<String> = tree_of(dir, "").into_iter().map(|f| f.path).collect();
    found.sort();
    found
}

fn data() -> tempfile::TempDir {
    tempfile::tempdir().unwrap()
}

/// Message du seul refus d'un dépôt.
fn refused(files: &[DroppedFile], folders: &[&str]) -> DropRefusal {
    let data = data();
    let folders: Vec<String> = folders.iter().map(|f| (*f).to_owned()).collect();
    let mut done = receive(data.path(), files, &folders, true);
    assert_eq!(done.source, None);
    assert!(done.contracts.is_empty());
    assert_eq!(done.refusals.len(), 1, "{:?}", done.refusals);
    let refusal = done.refusals.remove(0);
    assert!(
        !refusal.message.contains(&data.path().display().to_string()),
        "{}",
        refusal.message
    );
    refusal
}

#[test]
fn gp1_des_contrats_rejoignent_le_projet_sans_copie_de_travail() {
    let data = data();
    let files = [
        text("commandes.yaml", OPENAPI),
        text("stock.json", SWAGGER),
        text("scoring.wsdl", &fixture("contract/fixtures/scoring.wsdl")),
    ];
    let done = receive(data.path(), &files, &[], true);
    assert_eq!(
        done.contracts,
        ["commandes.yaml", "stock.json", "scoring.wsdl"]
    );
    assert_eq!((done.source, done.refusals), (None, Vec::new()));
    assert!(!data.path().join(COPIES_DIR).exists());
}

#[test]
fn gp1_sans_projet_le_premier_contrat_passe_par_importer() {
    let data = data();
    let files = [text("commandes.yaml", OPENAPI), text("stock.json", SWAGGER)];
    let done = receive(data.path(), &files, &[], false);
    let source = done.source.unwrap();
    assert_eq!(
        (source.format, source.name.as_str()),
        (SourceFormat::OpenApi, "Commandes")
    );
    assert!(done.contracts.is_empty());
    assert_eq!(done.refusals.len(), 1);
    assert_eq!(
        done.refusals[0].message,
        "Créez d'abord le projet, puis déposez « stock.json » dessus."
    );
}

#[test]
fn gp1_une_collection_postman_vient_avec_son_environnement() {
    let data = data();
    let files = [
        text(
            "recette.postman_environment.json",
            &fixture("postman/fixtures/recette.postman_environment.json"),
        ),
        text(
            "boutique.postman_collection.json",
            &fixture("postman/fixtures/boutique.postman_collection.json"),
        ),
        text("commandes.yaml", OPENAPI),
    ];
    let done = receive(data.path(), &files, &[], true);
    assert!(done.refusals.is_empty(), "{:?}", done.refusals);
    assert_eq!(done.contracts, ["commandes.yaml"]);
    let source = done.source.unwrap();
    assert_eq!(source.format, SourceFormat::Postman);
    assert_eq!(source.environments.len(), 1);
    assert!(Path::new(&source.path).starts_with(data.path().join(COPIES_DIR)));
    assert!(source.path.ends_with("boutique.postman_collection.json"));
}

#[test]
fn gp1_un_projet_soapui_se_reconnait() {
    let data = data();
    let files = [text(
        "paiements-soapui-project.xml",
        &fixture("soapui/fixtures/paiements-soapui-project.xml"),
    )];
    let source = receive(data.path(), &files, &[], true).source.unwrap();
    assert_eq!(source.format, SourceFormat::SoapUi);
}

#[test]
fn gp2_un_dossier_bruno_est_recopie_sans_ce_qui_n_en_fait_pas_partie() {
    let data = data();
    let mut files = bruno_files("boutique/");
    files.push(text("boutique/README.md", "# Boutique"));
    files.push(text("boutique/.env", "JETON=abc"));
    files.push(text("boutique/Commandes/.env", "JETON=def"));
    files.push(binary("boutique/logo.png"));
    let done = receive(data.path(), &files, &["boutique".to_owned()], true);
    assert!(done.refusals.is_empty(), "{:?}", done.refusals);
    let source = done.source.unwrap();
    assert_eq!(
        (source.format, source.name.as_str()),
        (SourceFormat::Bruno, "Boutique API")
    );
    // Ce que l'import lit est ce que lirait la collection choisie dans son dossier.
    let chosen = detect(&source_dir().join("bruno/fixtures/boutique")).unwrap();
    assert_eq!((source.counts, source.files), (chosen.counts, chosen.files));
    let copied = files_under(Path::new(&source.path));
    assert!(copied.contains(&".env".to_owned()));
    assert!(copied.contains(&"bruno.json".to_owned()));
    assert!(
        copied
            .iter()
            .all(|f| f == ".env" || f == "bruno.json" || f.ends_with(".bru")),
        "{copied:?}"
    );
}

#[test]
fn gp2_la_collection_commence_au_bruno_json_le_moins_profond() {
    let data = data();
    let mut files = bruno_files("api/tests/bruno/");
    files.extend(bruno_files("api/tests/bruno/ancien/copie/"));
    let done = receive(data.path(), &files, &["api".to_owned()], true);
    let source = done.source.unwrap();
    assert_eq!(source.name, "Boutique API");
    assert!(source.path.ends_with("bruno"), "{}", source.path);
}

#[test]
fn gp2_le_contenu_d_une_collection_se_depose_sans_son_dossier() {
    let data = data();
    let mut files = bruno_files("");
    files.push(text("commandes.yaml", OPENAPI));
    let folders = ["Commandes", "Authentification", "environments"].map(str::to_owned);
    let done = receive(data.path(), &files, &folders, true);
    assert!(done.refusals.is_empty(), "{:?}", done.refusals);
    assert_eq!(done.contracts, ["commandes.yaml"]);
    let source = done.source.unwrap();
    assert_eq!(source.format, SourceFormat::Bruno);
    assert!(source.path.ends_with("Boutique API"), "{}", source.path);
}

#[test]
fn gp2_un_projet_se_refuse_et_propose_de_l_ouvrir() {
    for (files, folder, name) in [
        (
            vec![text("boutique/opencollection.yml", "info: {}")],
            "boutique",
            "boutique",
        ),
        (vec![text("ancien/arnod.yml", "nom: x")], "ancien", "ancien"),
        // Un projet qui garde une ancienne collection Bruno reste un projet.
        (
            vec![
                text("p/opencollection.yml", "info: {}"),
                text("p/bruno/bruno.json", "{}"),
            ],
            "p",
            "p",
        ),
        // Une collection Bruno passée au format OpenCollection aussi.
        (
            vec![
                text("api/b/opencollection.yml", "info: {}"),
                text("api/b/bruno.json", "{}"),
            ],
            "api",
            "b",
        ),
    ] {
        let refusal = refused(&files, &[folder]);
        assert!(refusal.open_folder);
        assert_eq!(refusal.name, name);
        assert_eq!(
            refusal.message,
            format!("« {name} » est un projet : ouvrez son dossier, il reste à sa place.")
        );
    }
    let root = refused(&[text("opencollection.yml", "info: {}")], &[]);
    assert!(root.open_folder);
    assert!(
        root.message.contains("la racine d'un projet"),
        "{}",
        root.message
    );
}

#[test]
fn gp2_un_autre_dossier_se_refuse() {
    let empty = refused(&[], &["specs"]);
    assert_eq!(
        empty.message,
        "« specs » n'est ni une collection Bruno ni un projet : déposez ses fichiers plutôt que le dossier."
    );
    let several = refused(
        &[
            text("api/a/bruno.json", "{}"),
            text("api/b/bruno.json", "{}"),
        ],
        &["api"],
    );
    assert_eq!(
        several.message,
        "« api » contient plusieurs collections Bruno : déposez-en une seule."
    );
    // Un `bruno.json` illisible : le refus ne cite pas l'adresse de la copie (`refused`).
    let broken = refused(&[text("api/bruno.json", "{")], &["api"]);
    assert!(broken.message.contains("api"), "{}", broken.message);
}

#[test]
fn r5_un_refus_nomme_le_fichier_et_dit_quoi_en_faire() {
    for (file, expected) in [
        (
            text("clients.csv", "nom\nAda"),
            "déposez-le dans « Données »",
        ),
        (binary("Clients.XLSX"), "déposez-le dans « Données »"),
        (text("créer.bru", "meta {}"), "déposez le dossier entier"),
        (
            text("recette.postman_environment.json", "{}"),
            "déposez-le avec sa collection",
        ),
        (binary("logo.png"), "Arnod ne reconnaît pas « logo.png »"),
        (
            binary("virement.WSDL"),
            "n'est pas un texte UTF-8 : enregistrez-le dans cet encodage",
        ),
        (
            text("notes.txt", "à faire"),
            "Arnod ne reconnaît pas « notes.txt »",
        ),
        (
            text("page.html", "<html></html>"),
            "Arnod ne reconnaît pas « page.html »",
        ),
        (
            text("commandes.yaml", "openapi: 4.0.0\n"),
            "« commandes.yaml » n'est pas un contrat lisible : la version OpenAPI « 4.0.0 »",
        ),
    ] {
        let name = file.path.clone();
        let refusal = refused(&[file], &[]);
        assert_eq!(refusal.name, name);
        assert!(refusal.message.contains(expected), "{}", refusal.message);
        assert!(refusal.message.contains(&name), "{}", refusal.message);
        assert!(!refusal.open_folder);
    }
}

#[test]
fn r6_une_collection_a_la_fois() {
    let data = data();
    let mut files = bruno_files("boutique/");
    files.push(text(
        "paiements-soapui-project.xml",
        &fixture("soapui/fixtures/paiements-soapui-project.xml"),
    ));
    let done = receive(data.path(), &files, &["boutique".to_owned()], true);
    assert_eq!(done.source.unwrap().format, SourceFormat::Bruno);
    assert_eq!(done.refusals.len(), 1);
    assert_eq!(
        done.refusals[0].message,
        "Une collection à la fois : déposez « paiements-soapui-project.xml » ensuite."
    );
}

#[test]
fn r6_un_nom_ne_sort_jamais_de_la_copie() {
    let data = data();
    let inside = data.path().join("données");
    fs::create_dir(&inside).unwrap();
    let mut files = bruno_files("boutique/");
    files.push(text("boutique/../../../intrus.bru", "meta {}"));
    let done = receive(&inside, &files, &["boutique".to_owned()], true);
    assert_eq!(done.source, None);
    assert_eq!(done.refusals.len(), 1);
    assert_eq!(files_under(data.path()), Vec::<String>::new());
}

#[test]
fn r6_le_rapport_garde_le_nom_depose_et_la_copie_s_efface() {
    let data = data();
    let state = AppState::load(data.path().join("data"), data.path().join("projets"));
    let drop = |prefix: &str| {
        let folders = [prefix.trim_end_matches('/').to_owned()];
        receive(state.data_dir(), &bruno_files(prefix), &folders, true)
            .source
            .unwrap()
    };
    let (first, second) = (drop("boutique/"), drop("autre/"));
    let target = ImportTarget::NewProject {
        location: None,
        workspace_id: None,
    };
    let done = run(
        &state,
        Path::new(&first.path),
        &target,
        &ImportOptions::default(),
        &|_, _| Ok(()),
    )
    .unwrap();
    assert_eq!(done.report.unwrap().source, "boutique");

    forget(state.data_dir(), Path::new(&first.path)).unwrap();
    assert!(!Path::new(&first.path).exists());
    assert!(Path::new(&second.path).exists());
    // Deux fois, ou pour un fichier de l'utilisateur : rien ne part.
    forget(state.data_dir(), Path::new(&first.path)).unwrap();
    let copies = state.data_dir().join(COPIES_DIR);
    for path in [
        data.path().join("projets"),
        copies.clone(),
        copies.join(".."),
    ] {
        forget(state.data_dir(), &path).unwrap();
        assert!(path.exists(), "{}", path.display());
    }
    sweep(state.data_dir());
    assert!(!copies.exists());
    assert!(data.path().join("projets").exists());
}
