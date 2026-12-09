use super::*;
use crate::environment::{Environment, Variable};
use crate::flow::store::{Extensions, save_flow};
use crate::flow::{Action, Flow, OnFailure, Step};
use crate::request::model::{ContractLink, DataLink, Extraction};
use crate::tree::{add_step, create_folder, create_test_named};
use tempfile::TempDir;

fn project(name: &str) -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    fs::write(
        dir.path().join(ROOT_FILE),
        format!("opencollection: 1.0.0\ninfo:\n  name: {name}\n"),
    )
    .unwrap();
    dir
}

fn env(root: &Path, name: &str, vars: &[&str]) {
    let environment = Environment {
        name: name.to_owned(),
        color: "gray".to_owned(),
        protected: false,
        variables: vars
            .iter()
            .map(|v| Variable {
                name: (*v).to_owned(),
                value: "x".to_owned(),
            })
            .collect(),
        locals: Vec::new(),
    };
    environment::save(root, &environment, None).unwrap();
}

/// Test « Parcours » (dossier `Commandes`) de deux étapes : la première extrait `orderId`, la
/// seconde lit `{{baseUrl}}`, `{{orderId}}` et `{{token}}`.
fn parcours(root: &Path) -> String {
    create_folder(root, "", "Commandes").unwrap();
    let created = create_test_named(root, "Commandes", Some("Parcours")).unwrap();
    let first = resolve(root, &created.step).unwrap();
    let mut request = file::read(&first).unwrap();
    request.url = "{{baseUrl}}/orders".to_owned();
    request.extractions.push(Extraction {
        name: "orderId".to_owned(),
        source: "body.id".to_owned(),
        enabled: true,
        scope: Default::default(),
    });
    file::write(&first, &request).unwrap();
    let second = add_step(root, &created.folder).unwrap();
    let second_path = resolve(root, &second).unwrap();
    let mut request = file::read(&second_path).unwrap();
    request.url = "{{baseUrl}}/orders/{{orderId}}?t={{token}}".to_owned();
    file::write(&second_path, &request).unwrap();
    created.folder
}

fn names(root: &Path, dir: &str) -> Vec<String> {
    let mut out: Vec<String> = fs::read_dir(root.join(dir))
        .unwrap()
        .flatten()
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .collect();
    out.sort();
    out
}

fn warnings(done: &Transferred) -> Vec<String> {
    done.notes
        .iter()
        .filter(|n| n.warning)
        .map(|n| n.detail.clone())
        .collect()
}

#[test]
fn un_test_deplace_vers_un_autre_projet_quitte_l_origine_et_annuler_le_remet() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    let test = parcours(a.path());
    env(a.path(), "Local", &["baseUrl", "token"]);
    env(b.path(), "Local", &["baseUrl", "token"]);
    let before = names(a.path(), &test);

    let (done, undo) = transfer(a.path(), &test, b.path(), "", Mode::Move, "PetShop").unwrap();
    assert_eq!(done.path, "Parcours");
    assert!(!a.path().join(&test).exists());
    assert_eq!(names(b.path(), "Parcours"), before);
    assert!(warnings(&done).is_empty(), "{:?}", done.notes);

    undo.apply().unwrap();
    assert_eq!(names(a.path(), &test), before);
    assert!(!b.path().join("Parcours").exists());
}

#[test]
fn une_copie_garde_l_original_et_prend_un_numero_si_le_nom_est_pris() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    let test = parcours(a.path());
    create_folder(b.path(), "", "Parcours").unwrap();

    let (done, _) = transfer(a.path(), &test, b.path(), "", Mode::Copy, "PetShop").unwrap();
    assert_eq!(done.path, "Parcours 2");
    assert!(a.path().join(&test).is_dir());
    assert!(b.path().join("Parcours 2").is_dir());
}

#[test]
fn les_variables_inconnues_de_la_destination_sont_signalees_pas_celles_extraites() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    let test = parcours(a.path());
    env(a.path(), "Local", &["baseUrl", "token"]);
    env(b.path(), "Local", &["baseUrl"]);

    let (done, _) = transfer(a.path(), &test, b.path(), "", Mode::Copy, "PetShop").unwrap();
    assert_eq!(
        warnings(&done),
        ["{{token}} inconnue dans « PetShop »."],
        "orderId est extraite par l'étape 1, baseUrl est connue"
    );
}

#[test]
fn le_schema_suit_et_un_test_appele_absent_est_signale() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    let test = parcours(a.path());
    create_folder(a.path(), "", "Connexion").unwrap();
    let flow = Flow {
        on_failure: OnFailure::Continue,
        steps: vec![Step {
            id: "t".to_owned(),
            name: "Se connecter".to_owned(),
            action: Action::Test {
                test: "Connexion".to_owned(),
            },
            next: None,
            on_failure: None,
            rewrite: None,
        }],
    };
    save_flow(a.path(), &test, Some(&flow)).unwrap();
    env(b.path(), "Local", &["baseUrl", "token"]);

    let (done, undo) = transfer(a.path(), &test, b.path(), "", Mode::Move, "PetShop").unwrap();
    let moved = Extensions::read(b.path()).flow("Parcours").unwrap();
    assert_eq!(moved.on_failure, OnFailure::Continue);
    assert!(Extensions::read(a.path()).flow(&test).is_none());
    assert_eq!(
        warnings(&done),
        ["« Connexion » n'existe pas dans « PetShop » : son étape échouera."]
    );

    undo.apply().unwrap();
    assert!(Extensions::read(a.path()).flow(&test).is_some());
    assert!(Extensions::read(b.path()).flow("Parcours").is_none());
}

#[test]
fn un_jeu_de_donnees_manquant_est_copie_et_un_lien_au_contrat_absent_est_retire() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    let test = parcours(a.path());
    let step = format!("{test}/{}", names(a.path(), &test)[0]);
    let step_path = resolve(a.path(), &step).unwrap();
    let mut request = file::read(&step_path).unwrap();
    request.data = Some(DataLink {
        file: "données/cas.csv".to_owned(),
        editable: true,
    });
    request.contract = Some(ContractLink {
        file: "contracts/api.yaml".to_owned(),
        operation: "GET /orders".to_owned(),
    });
    file::write(&step_path, &request).unwrap();
    fs::create_dir_all(a.path().join("données")).unwrap();
    fs::write(a.path().join("données/cas.csv"), "id\n1\n").unwrap();

    let (done, undo) = transfer(a.path(), &test, b.path(), "", Mode::Copy, "PetShop").unwrap();
    assert_eq!(
        fs::read_to_string(b.path().join("données/cas.csv")).unwrap(),
        "id\n1\n"
    );
    let copied = file::read(
        &b.path()
            .join("Parcours")
            .join(step_path.file_name().unwrap()),
    )
    .unwrap();
    assert_eq!(copied.contract, None);
    assert!(
        warnings(&done)
            .iter()
            .any(|w| w.starts_with("N'est plus liée à GET /orders"))
    );

    undo.apply().unwrap();
    assert!(!b.path().join("données").exists());
}

#[test]
fn un_dossier_ne_va_pas_dans_lui_meme_ni_un_dossier_reserve() {
    let a = project("Boutique");
    let test = parcours(a.path());
    let err = transfer(
        a.path(),
        "Commandes",
        a.path(),
        &test,
        Mode::Move,
        "Boutique",
    )
    .unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::InvalidRequest);
    fs::create_dir_all(a.path().join("templates/T")).unwrap();
    let err = transfer(
        a.path(),
        "templates/T",
        a.path(),
        "",
        Mode::Copy,
        "Boutique",
    )
    .unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::InvalidRequest);
}

#[test]
fn un_test_glisse_sur_les_templates_d_un_autre_projet_en_devient_un() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    let test = parcours(a.path());
    let steps = names(a.path(), &test);

    let (done, undo) = to_template(a.path(), &test, b.path(), Mode::Move, "PetShop").unwrap();
    assert_eq!(done.path, "templates/Parcours");
    assert!(names(b.path(), "templates/Parcours").starts_with(&steps));
    assert!(
        folder_tags_raw(&b.path().join("templates/Parcours")).contains(&TEMPLATE_MARK.to_owned())
    );
    // Pas de copie restée dans le référentiel de la destination ; l'origine est partie.
    assert!(!b.path().join("Parcours").exists());
    assert!(!a.path().join(&test).exists());

    undo.apply().unwrap();
    assert!(a.path().join(&test).is_dir());
    assert!(!b.path().join("templates").exists());
}

#[test]
fn une_copie_vers_les_templates_du_meme_projet_garde_le_test() {
    let a = project("Boutique");
    let test = parcours(a.path());
    fs::create_dir_all(a.path().join("templates/Parcours")).unwrap();

    let (done, _) = to_template(a.path(), &test, a.path(), Mode::Copy, "Boutique").unwrap();
    assert_eq!(done.path, "templates/Parcours 2");
    assert!(a.path().join(&test).is_dir());
}

#[test]
fn un_template_glisse_dans_le_referentiel_cree_une_utilisation_ou_une_copie() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    let test = parcours(a.path());
    let (template, _) = to_template(a.path(), &test, a.path(), Mode::Copy, "Boutique").unwrap();

    // Glisser dans le même projet : une utilisation.
    let (used, undo) = from_template(
        a.path(),
        &template.path,
        a.path(),
        "",
        Mode::Move,
        "Boutique",
    )
    .unwrap();
    assert_eq!(
        folder_template(&a.path().join(&used.path)).as_deref(),
        Some(template.path.as_str())
    );
    undo.apply().unwrap();
    assert!(!a.path().join(&used.path).exists());

    // Vers un autre projet : une copie indépendante, sans la marque du template.
    let (copy, _) = from_template(
        a.path(),
        &template.path,
        b.path(),
        "",
        Mode::Move,
        "PetShop",
    )
    .unwrap();
    assert_eq!(copy.path, "Parcours");
    let dir = b.path().join("Parcours");
    assert!(!folder_tags_raw(&dir).contains(&TEMPLATE_MARK.to_owned()));
    assert!(a.path().join(&template.path).is_dir(), "le template reste");
}
