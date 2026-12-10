use super::*;
use crate::environment::{Environment, Variable};
use crate::flow::store::{Extensions, save_flow};
use crate::flow::{Action, Flow, OnFailure, Step};
use crate::opencollection::ROOT_FILE;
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

// --- Suivi de la revue de la PR 125 : chaque test échoue sans sa correction. ---

fn flow_calling(test: &str) -> Flow {
    Flow {
        on_failure: OnFailure::Stop,
        steps: vec![Step {
            id: "t".to_owned(),
            name: "Appel".to_owned(),
            action: Action::Test {
                test: test.to_owned(),
            },
            next: None,
            on_failure: None,
            rewrite: None,
        }],
    }
}

fn set_data(root: &Path, test: &str, file: &str) {
    let step = format!("{test}/{}", names(root, test)[0]);
    let path = resolve(root, &step).unwrap();
    let mut request = file::read(&path).unwrap();
    request.data = Some(DataLink {
        file: file.to_owned(),
        editable: true,
    });
    file::write(&path, &request).unwrap();
}

#[test]
fn un_jeu_de_donnees_hors_du_projet_n_est_ni_lu_ni_ecrit() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    // Un fichier voisin du projet, visé par `../`.
    let parent = a.path().parent().unwrap();
    let name = format!("{}.csv", a.path().file_name().unwrap().to_string_lossy());
    fs::write(parent.join(&name), "id\n1\n").unwrap();
    let test = parcours(a.path());
    set_data(a.path(), &test, &format!("../{name}"));

    let (done, _) = transfer(a.path(), &test, b.path(), "", Mode::Copy, "PetShop").unwrap();
    assert!(
        warnings(&done)
            .iter()
            .any(|w| w.contains("n'est pas dans le projet")),
        "{:?}",
        done.notes
    );
    assert!(!b.path().join("données").join(&name).exists());
    assert_eq!(fs::read_to_string(parent.join(&name)).unwrap(), "id\n1\n");
    fs::remove_file(parent.join(&name)).unwrap();
}

#[test]
fn annuler_un_deplacement_remet_les_fichiers_non_texte_et_les_dossiers_vides() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    create_folder(a.path(), "", "Groupe").unwrap();
    fs::create_dir_all(a.path().join("Groupe/Vide")).unwrap();
    fs::write(a.path().join("Groupe/image.bin"), [0xff, 0xfe, 0x00, 0x01]).unwrap();

    let (_, undo) = transfer(a.path(), "Groupe", b.path(), "", Mode::Move, "PetShop").unwrap();
    assert!(!a.path().join("Groupe").exists());
    assert_eq!(
        fs::read(b.path().join("Groupe/image.bin")).unwrap(),
        [0xff, 0xfe, 0x00, 0x01]
    );

    undo.apply().unwrap();
    assert_eq!(
        fs::read(a.path().join("Groupe/image.bin")).unwrap(),
        [0xff, 0xfe, 0x00, 0x01]
    );
    assert!(a.path().join("Groupe/Vide").is_dir());
}

#[test]
fn annuler_ne_reecrit_pas_le_reste_du_manifeste() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    let test = parcours(a.path());
    create_folder(a.path(), "", "Autre").unwrap();
    save_flow(a.path(), &test, Some(&flow_calling("Connexion"))).unwrap();

    let (_, undo) = transfer(a.path(), &test, b.path(), "", Mode::Move, "PetShop").unwrap();
    // Entre-temps, un autre test de chaque projet reçoit un schéma.
    save_flow(a.path(), "Autre", Some(&flow_calling("X"))).unwrap();
    create_folder(b.path(), "", "Ailleurs").unwrap();
    save_flow(b.path(), "Ailleurs", Some(&flow_calling("Y"))).unwrap();

    undo.apply().unwrap();
    assert!(Extensions::read(a.path()).flow(&test).is_some());
    assert!(
        Extensions::read(a.path()).flow("Autre").is_some(),
        "le schéma enregistré après le transfert reste"
    );
    assert!(Extensions::read(b.path()).flow("Ailleurs").is_some());
    assert!(Extensions::read(b.path()).flow("Parcours").is_none());
}

#[test]
fn annuler_un_deplacement_renomme_rend_son_nom_au_dossier() {
    let a = project("Boutique");
    let test = parcours(a.path());
    create_folder(a.path(), "", "Archives").unwrap();
    create_folder(a.path(), "Archives", "Parcours").unwrap();
    fs::write(
        a.path().join(&test).join(FOLDER_FILE),
        "info:\n  name: Parcours\n  type: folder\n",
    )
    .unwrap();
    let before = fs::read_to_string(a.path().join(&test).join(FOLDER_FILE)).ok();

    let (done, undo) = transfer(
        a.path(),
        &test,
        a.path(),
        "Archives",
        Mode::Move,
        "Boutique",
    )
    .unwrap();
    assert_eq!(done.name, "Parcours 2");
    assert!(
        fs::read_to_string(a.path().join(&done.path).join(FOLDER_FILE))
            .unwrap()
            .contains("Parcours 2")
    );

    undo.apply().unwrap();
    assert_eq!(
        fs::read_to_string(a.path().join(&test).join(FOLDER_FILE)).ok(),
        before
    );
}

#[test]
fn annuler_un_deplacement_dans_le_projet_rend_les_appels_des_autres_tests() {
    let a = project("Boutique");
    let test = parcours(a.path());
    create_folder(a.path(), "", "Archives").unwrap();
    create_folder(a.path(), "", "Appelant").unwrap();
    save_flow(a.path(), "Appelant", Some(&flow_calling(&test))).unwrap();

    let (done, undo) = transfer(
        a.path(),
        &test,
        a.path(),
        "Archives",
        Mode::Move,
        "Boutique",
    )
    .unwrap();
    let called =
        |root: &Path| match &Extensions::read(root).flow("Appelant").unwrap().steps[0].action {
            Action::Test { test } => test.clone(),
            _ => String::new(),
        };
    assert_eq!(called(a.path()), done.path);
    undo.apply().unwrap();
    assert_eq!(called(a.path()), test);
}

#[test]
fn une_utilisation_de_template_n_est_pas_une_destination() {
    let a = project("Boutique");
    let test = parcours(a.path());
    let (template, _) = to_template(a.path(), &test, a.path(), Mode::Copy, "Boutique").unwrap();
    let (used, _) = from_template(
        a.path(),
        &template.path,
        a.path(),
        "",
        Mode::Move,
        "Boutique",
    )
    .unwrap();
    create_folder(a.path(), "", "Autre").unwrap();
    let err = transfer(
        a.path(),
        "Autre",
        a.path(),
        &used.path,
        Mode::Move,
        "Boutique",
    )
    .unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::InvalidRequest);
}

#[test]
fn un_template_garde_les_appels_entre_ses_propres_tests() {
    let a = project("Boutique");
    create_folder(a.path(), "", "Groupe").unwrap();
    create_test_named(a.path(), "Groupe", Some("A")).unwrap();
    create_test_named(a.path(), "Groupe", Some("B")).unwrap();
    save_flow(a.path(), "Groupe/A", Some(&flow_calling("Groupe/B"))).unwrap();

    let (done, _) = to_template(a.path(), "Groupe", a.path(), Mode::Move, "Boutique").unwrap();
    let flow = Extensions::read(a.path())
        .flow(&format!("{}/A", done.path))
        .unwrap();
    assert!(
        matches!(&flow.steps[0].action, Action::Test { test } if *test == format!("{}/B", done.path)),
        "{:?}",
        flow.steps[0].action
    );
}

#[test]
fn une_extraction_desactivee_ne_fournit_pas_sa_variable_et_item_est_connu() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    let test = parcours(a.path());
    env(b.path(), "Local", &["baseUrl", "token"]);
    let step = format!("{test}/{}", names(a.path(), &test)[0]);
    let path = resolve(a.path(), &step).unwrap();
    let mut request = file::read(&path).unwrap();
    request.extractions[0].enabled = false;
    file::write(&path, &request).unwrap();

    let (done, _) = transfer(a.path(), &test, b.path(), "", Mode::Copy, "PetShop").unwrap();
    assert_eq!(warnings(&done), ["{{orderId}} inconnue dans « PetShop »."]);

    let flow = Flow {
        on_failure: OnFailure::Stop,
        steps: vec![Step {
            id: "l".to_owned(),
            name: "Boucle".to_owned(),
            action: Action::Loop {
                count: None,
                list: Some("a,b".to_owned()),
                item: String::new(),
                until: None,
            },
            next: None,
            on_failure: None,
            rewrite: None,
        }],
    };
    save_flow(a.path(), &test, Some(&flow)).unwrap();
    assert!(
        crate::flow::store::references(a.path(), &test)
            .variables
            .contains(&"item".to_owned())
    );
}

#[cfg(unix)]
#[test]
fn un_lien_symbolique_en_boucle_ne_fait_pas_tourner_la_copie() {
    let (a, b) = (project("Boutique"), project("PetShop"));
    let test = parcours(a.path());
    std::os::unix::fs::symlink(a.path().join(&test), a.path().join(&test).join("boucle")).unwrap();

    let (done, _) = transfer(a.path(), &test, b.path(), "", Mode::Copy, "PetShop").unwrap();
    assert!(b.path().join(&done.path).is_dir());
    assert!(!b.path().join(&done.path).join("boucle").exists());
}

#[cfg(unix)]
#[test]
fn une_destination_qui_mene_dans_la_source_est_refusee() {
    let a = project("Boutique");
    let test = parcours(a.path());
    // « Raccourci » : un dossier du référentiel qui est un lien vers le test lui-même.
    std::os::unix::fs::symlink(a.path().join(&test), a.path().join("Raccourci")).unwrap();
    let err = transfer(
        a.path(),
        &test,
        a.path(),
        "Raccourci",
        Mode::Copy,
        "Boutique",
    )
    .unwrap_err();
    assert_eq!(err.kind, CommandErrorKind::InvalidRequest);
}
