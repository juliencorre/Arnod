use super::*;
use crate::request::model::{Assertion, Operator, Origin, Pair, Scalar};
use crate::tree::{ROOT_FILE, add_step, create_folder, create_request, create_test};
use tempfile::TempDir;

const SHOP: &str = r#"openapi: 3.0.3
info:
  title: API Commandes
  version: 2.4.0
paths:
  /orders:
    get:
      tags: [commandes]
      responses:
        "200": { description: ok }
    post:
      tags: [commandes]
      responses:
        "201": { description: créée }
  /orders/{id}:
    get:
      responses:
        "200": { description: ok }
"#;

fn project() -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    fs::write(
        dir.path().join(ROOT_FILE),
        "opencollection: 1.0.0\ninfo:\n  name: Boutique\n",
    )
    .unwrap();
    dir
}

/// Requête `name` dans `folder`, avec en-tête, vérification et variables.
fn order(root: &Path, folder: &str, name: &str) -> String {
    let path = create_request(root, folder, Some(name)).unwrap();
    let file_path = resolve(root, &path).unwrap();
    let mut request = file::read(&file_path).unwrap();
    request.method = crate::request::model::Method::Post;
    request.url = "{{baseUrl}}/orders/{{orderId}}".to_owned();
    request
        .headers
        .push(Pair::new("Content-Type", "application/json"));
    request.assertions.push(Assertion {
        id: "a1".to_owned(),
        target: "status".to_owned(),
        operator: Operator::Equals,
        value: Some(Scalar::Int(201)),
        origin: Origin::Manual,
        enabled: true,
    });
    request.tags.push("smoke".to_owned());
    file::write(&file_path, &request).unwrap();
    path
}

fn get(root: &Path, path: &str) -> Request {
    file::read(&resolve(root, path).unwrap()).unwrap()
}

fn link(root: &Path, path: &str, contract: &str, operation: &str) {
    let file_path = resolve(root, path).unwrap();
    let mut request = file::read(&file_path).unwrap();
    request.contract = Some(ContractLink {
        file: contract.to_owned(),
        operation: operation.to_owned(),
    });
    file::write(&file_path, &request).unwrap();
}

fn seqs(root: &Path, test: &str) -> Vec<(String, Option<f64>)> {
    test_view(root, test)
        .unwrap()
        .steps
        .iter()
        .map(|s| (s.name.clone(), get(root, &s.path).seq))
        .collect()
}

#[test]
fn j1_copie_dans_un_dossier_tout_le_contenu_suit_l_original_reste() {
    let dir = project();
    let root = dir.path();
    create_folder(root, "", "commandes").unwrap();
    let path = order(root, "", "Créer une commande");
    let (done, _) = transfer(
        root,
        &path,
        root,
        &Target::Folder {
            folder: "commandes".to_owned(),
        },
        Mode::Copy,
    )
    .unwrap();
    let copy = get(root, &done.path);
    assert_eq!(
        (
            done.path.as_str(),
            copy.name.as_str(),
            copy.headers.len(),
            copy.assertions.len(),
            copy.tags.clone(),
            resolve(root, &path).unwrap().exists()
        ),
        (
            "commandes/creer-une-commande.yml",
            "Créer une commande",
            1,
            2,
            vec!["smoke".to_owned()],
            true
        )
    );
}

#[test]
fn j2_copie_a_cote_de_l_original_prend_copie_dans_son_nom() {
    let dir = project();
    let root = dir.path();
    let path = order(root, "", "Créer");
    let target = Target::Folder {
        folder: String::new(),
    };
    let (first, _) = transfer(root, &path, root, &target, Mode::Copy).unwrap();
    let (second, _) = transfer(root, &path, root, &target, Mode::Copy).unwrap();
    assert_eq!(
        [first.name, second.name],
        ["Créer (copie)", "Créer (copie) 2"]
    );
}

#[test]
fn j3_deplacement_dans_un_test_a_une_place_renumerote_et_s_annule() {
    let dir = project();
    let root = dir.path();
    let created = create_test(root, "").unwrap();
    add_step(root, &created.folder).unwrap();
    let path = order(root, "", "Sans coupon");
    let before = seqs(root, &created.folder);
    let (done, undo) = transfer(
        root,
        &path,
        root,
        &Target::Step {
            test: created.folder.clone(),
            position: 1,
        },
        Mode::Move,
    )
    .unwrap();
    assert_eq!(
        seqs(root, &created.folder),
        [
            ("Étape 1".to_owned(), Some(1.0)),
            ("Sans coupon".to_owned(), Some(2.0)),
            ("Étape 2".to_owned(), Some(3.0)),
        ]
    );
    assert!(!resolve(root, &path).unwrap().exists());
    undo.apply().unwrap();
    assert_eq!(
        (
            seqs(root, &created.folder),
            resolve(root, &path).unwrap().exists(),
            resolve(root, &done.path).unwrap().exists()
        ),
        (before, true, false)
    );
}

#[test]
fn j4_deplacement_dans_son_propre_test_change_seulement_l_ordre() {
    let dir = project();
    let root = dir.path();
    let created = create_test(root, "").unwrap();
    let second = add_step(root, &created.folder).unwrap();
    let (done, _) = transfer(
        root,
        &second,
        root,
        &Target::Step {
            test: created.folder.clone(),
            position: 0,
        },
        Mode::Move,
    )
    .unwrap();
    assert_eq!(done.path, second);
    assert_eq!(
        seqs(root, &created.folder),
        [
            ("Étape 2".to_owned(), Some(1.0)),
            ("Étape 1".to_owned(), Some(2.0)),
        ]
    );
}

#[test]
fn j5_vers_une_operation_le_lien_est_pose_et_le_fichier_range_sous_le_contrat() {
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    let path = order(root, "", "Sans coupon");
    let (done, _) = transfer(
        root,
        &path,
        root,
        &Target::Operation {
            contract: contract.clone(),
            operation: "POST /orders".to_owned(),
        },
        Mode::Move,
    )
    .unwrap();
    let moved = get(root, &done.path);
    assert_eq!(
        (done.path.as_str(), moved.contract.map(|l| l.operation)),
        (
            "API Commandes/commandes/sans-coupon.yml",
            Some("POST /orders".to_owned())
        )
    );
}

#[test]
fn j6_hors_d_une_operation_le_lien_est_retire() {
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    let path = order(root, "", "Commande simple");
    link(root, &path, &contract, "POST /orders");
    let created = create_test(root, "").unwrap();
    let (done, _) = transfer(
        root,
        &path,
        root,
        &Target::Step {
            test: created.folder,
            position: 9,
        },
        Mode::Copy,
    )
    .unwrap();
    let copy = get(root, &done.path);
    assert_eq!((copy.contract, copy.seq), (None, Some(2.0)));
    assert!(get(root, &path).contract.is_some());
}

#[test]
fn j7_vers_un_autre_projet() {
    let source = project();
    let other = project();
    let path = order(source.path(), "", "Créer");
    let (done, _) = transfer(
        source.path(),
        &path,
        other.path(),
        &Target::Folder {
            folder: String::new(),
        },
        Mode::Move,
    )
    .unwrap();
    assert_eq!(done.path, "creer.yml");
    assert_eq!(get(other.path(), &done.path).headers.len(), 1);
    assert!(!resolve(source.path(), &path).unwrap().exists());
}

#[test]
fn j8_destinations_operations_de_meme_methode_dossiers_et_tests() {
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    create_folder(root, "", "commandes").unwrap();
    let created = create_test(root, "commandes").unwrap();
    let path = order(root, "commandes", "Créer");
    let found = targets(root, &path, root, true).unwrap();
    assert_eq!(
        found
            .operations
            .iter()
            .map(|o| (
                o.contract.as_str(),
                o.contract_name.as_str(),
                o.operation.as_str()
            ))
            .collect::<Vec<_>>(),
        [(contract.as_str(), "API Commandes v2.4.0", "POST /orders")]
    );
    assert_eq!(
        found
            .folders
            .iter()
            .map(|f| (f.path.as_str(), f.current))
            .collect::<Vec<_>>(),
        [("", false), ("commandes", true)]
    );
    assert_eq!(
        found
            .tests
            .iter()
            .map(|t| (t.path.as_str(), t.steps.clone()))
            .collect::<Vec<_>>(),
        [(created.folder.as_str(), vec!["Étape 1".to_owned()])]
    );
}

#[test]
fn j9_ce_qui_change_etape_lien_variables_et_copie() {
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    let path = order(root, "", "Commande simple");
    link(root, &path, &contract, "POST /orders");
    let created = create_test(root, "").unwrap();
    let changes = preview(
        root,
        &path,
        root,
        &Target::Step {
            test: created.folder,
            position: 0,
        },
        Mode::Copy,
        None,
    )
    .unwrap();
    let titles: Vec<(&str, bool)> = changes
        .iter()
        .map(|c| (c.title.as_str(), c.warning))
        .collect();
    assert_eq!(
        titles,
        [
            ("Devient l'étape 1 de « Nouveau test »", false),
            ("N'est plus liée à POST /orders", true),
            ("Authentification", false),
            ("Variables", true),
            ("Suivent la requête", false),
            ("Copie", false),
        ]
    );
    assert_eq!(changes[0].detail, "L'actuelle étape 1 devient la 2.");
    assert_eq!(
        changes[3].detail,
        "{{baseUrl}} et {{orderId}} inconnues dans la destination."
    );
    assert_eq!(
        changes[4].detail,
        "En-têtes, 2 assertions et étiquettes. Les secrets restent au coffre : ils ne sont jamais copiés."
    );
    assert_eq!(
        changes[5].detail,
        "« Commande simple » reste aussi sous POST /orders."
    );
}

#[test]
fn j10_reste_liee_a_son_operation() {
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    let path = order(root, "", "Commande simple");
    link(root, &path, &contract, "POST /orders");
    let changes = preview(
        root,
        &path,
        root,
        &Target::Operation {
            contract,
            operation: "POST /orders".to_owned(),
        },
        Mode::Copy,
        None,
    )
    .unwrap();
    assert_eq!(changes[0].title, "Reste liée à POST /orders");
    assert_eq!(
        changes[0].detail,
        "API Commandes v2.4.0 : conformité vérifiée à chaque envoi."
    );
}

/// Test `name` de `parent` dont l'étape 1 appelle `method` `url`.
fn test_calling(root: &Path, parent: &str, name: &str, method: &str, url: &str) -> String {
    let created = crate::tree::create_test_named(root, parent, Some(name)).unwrap();
    let file_path = resolve(root, &created.step).unwrap();
    let mut request = file::read(&file_path).unwrap();
    request.method = match method {
        "POST" => crate::request::model::Method::Post,
        _ => crate::request::model::Method::Get,
    };
    request.url = url.to_owned();
    file::write(&file_path, &request).unwrap();
    created.folder
}

#[test]
fn j11_nouveau_test_l_endpoint_devient_son_etape_1_sans_lien_et_s_annule() {
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    create_folder(root, "", "commandes").unwrap();
    let path = order(root, "", "Commande simple");
    link(root, &path, &contract, "POST /orders");
    let (done, undo) = transfer(
        root,
        &path,
        root,
        &Target::NewTest {
            folder: "commandes".to_owned(),
            name: "POST orders".to_owned(),
        },
        Mode::Move,
    )
    .unwrap();
    let step = get(root, &done.path);
    assert_eq!(
        (
            done.path.as_str(),
            step.contract,
            step.seq,
            step.assertions.len(),
            resolve(root, &path).unwrap().exists(),
        ),
        (
            "commandes/POST orders/commande-simple.yml",
            None,
            Some(1.0),
            2,
            false
        )
    );
    undo.apply().unwrap();
    assert_eq!(
        (
            resolve(root, "commandes/POST orders").unwrap().exists(),
            get(root, &path).contract.map(|l| l.operation),
        ),
        (false, Some("POST /orders".to_owned()))
    );
}

#[test]
fn j12_nouveau_test_au_nom_pris_rien_ne_bouge() {
    let dir = project();
    let root = dir.path();
    create_folder(root, "", "Clients").unwrap();
    let path = order(root, "", "Commande simple");
    let error = transfer(
        root,
        &path,
        root,
        &Target::NewTest {
            folder: String::new(),
            name: "clients".to_owned(),
        },
        Mode::Move,
    )
    .unwrap_err();
    assert_eq!(error.kind, CommandErrorKind::NameTaken);
    assert!(resolve(root, &path).unwrap().exists());
}

#[test]
fn j13_nouveau_test_dans_un_autre_projet_l_essai_quitte_non_classes() {
    let inbox = project();
    let other = project();
    let path = order(inbox.path(), "", "Essai 3");
    let (done, undo) = transfer(
        inbox.path(),
        &path,
        other.path(),
        &Target::NewTest {
            folder: String::new(),
            name: "Suivre une commande".to_owned(),
        },
        Mode::Move,
    )
    .unwrap();
    assert_eq!(done.path, "Suivre une commande/essai-3.yml");
    assert_eq!(get(other.path(), &done.path).seq, Some(1.0));
    assert!(!resolve(inbox.path(), &path).unwrap().exists());
    undo.apply().unwrap();
    assert!(resolve(inbox.path(), &path).unwrap().exists());
    assert!(!other.path().join("Suivre une commande").exists());
}

#[test]
fn j14_nom_du_test_tire_de_l_operation_sans_caractere_interdit() {
    assert_eq!(
        (
            test_name_from("POST /orders"),
            test_name_from("GET /orders/{id}/tracking"),
            test_name_from("GET /users/:id"),
        ),
        (
            "POST orders".to_owned(),
            "GET orders {id} tracking".to_owned(),
            "GET users id".to_owned()
        )
    );
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    let free = order(root, "", "Commande simple");
    let linked = order(root, "", "Sans coupon");
    link(root, &linked, &contract, "POST /orders");
    assert_eq!(
        (
            targets(root, &free, root, true).unwrap().test_name,
            targets(root, &linked, root, true).unwrap().test_name,
        ),
        ("Commande simple".to_owned(), "POST orders".to_owned())
    );
}

#[test]
fn j15_dossier_propose_d_apres_les_autres_tests_de_l_operation() {
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    create_folder(root, "", "clients").unwrap();
    create_folder(root, "", "commandes").unwrap();
    create_folder(root, "commandes", "v2").unwrap();
    test_calling(
        root,
        "clients",
        "Créer un client",
        "POST",
        "{{baseUrl}}/customers",
    );
    test_calling(root, "commandes", "Lister", "GET", "{{baseUrl}}/orders");
    let first = test_calling(
        root,
        "commandes/v2",
        "Créer une commande",
        "POST",
        "{{baseUrl}}/orders",
    );
    let second = test_calling(
        root,
        "commandes/v2",
        "Lire une commande",
        "POST",
        "https://api.boutique.dev/v2/orders?x=1",
    );
    let path = order(root, "", "Commande simple");
    link(root, &path, &contract, "POST /orders");
    let found = targets(root, &path, root, true).unwrap();
    let mut uses: Vec<&str> = found
        .tests
        .iter()
        .filter(|t| t.uses)
        .map(|t| t.path.as_str())
        .collect();
    uses.sort_unstable();
    assert_eq!(found.proposed.as_deref(), Some("commandes/v2"));
    assert_eq!(uses, [first.as_str(), second.as_str()]);
}

#[test]
fn j16_a_defaut_la_ressource_sinon_aucune_proposition() {
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    create_folder(root, "", "commandes").unwrap();
    test_calling(root, "commandes", "Lister", "GET", "{{baseUrl}}/orders");
    let path = order(root, "", "Commande simple");
    link(root, &path, &contract, "POST /orders");
    let near = targets(root, &path, root, true).unwrap();
    assert_eq!(
        (near.proposed.as_deref(), near.tests.iter().any(|t| t.uses)),
        (Some("commandes"), false)
    );
    let other = project();
    let alone = targets(root, &path, other.path(), false).unwrap();
    assert_eq!(alone.proposed, None);
    let free = order(root, "", "Libre");
    assert_eq!(targets(root, &free, root, true).unwrap().proposed, None);
}

#[test]
fn j17_ce_qui_change_pour_un_nouveau_test() {
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    let path = order(root, "", "Commande simple");
    link(root, &path, &contract, "POST /orders");
    let changes = preview(
        root,
        &path,
        root,
        &Target::NewTest {
            folder: "commandes".to_owned(),
            name: " POST orders ".to_owned(),
        },
        Mode::Move,
        None,
    )
    .unwrap();
    assert_eq!(
        (changes[0].title.as_str(), changes[0].detail.as_str()),
        (
            "Devient l'étape 1 du nouveau test « POST orders »",
            "Le test est créé dans « commandes »."
        )
    );
    assert_eq!(changes[1].title, "N'est plus liée à POST /orders");
}

/// 2.2-b, 3.2-c : un dossier qui ne range que des requêtes liées à un contrat (là où un contrat
/// ou « Non classés » range ses requêtes) n'est pas proposé pour un nouveau test : seul le
/// référentiel de tests l'est.
#[test]
fn j18_le_dossier_des_requetes_liees_n_est_pas_une_destination() {
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    create_folder(root, "", "API Commandes").unwrap();
    let path = order(root, "API Commandes", "Commande simple");
    link(root, &path, &contract, "POST /orders");
    create_folder(root, "", "commandes").unwrap();
    let found = targets(root, &path, root, true).unwrap();
    assert_eq!(
        found
            .folders
            .iter()
            .map(|f| f.path.as_str())
            .collect::<Vec<_>>(),
        ["", "commandes"]
    );
}

// ------------------------------- Créer en glissant (`docs/plan-creer-en-glissant.md`, R1 à R6)

/// Test « Parcours » au schéma écrit : Étape 1, une condition, Étape 2.
fn written_flow(root: &Path) -> String {
    use crate::flow::StepKind;
    use crate::flow::edit::{Placement, add};
    let test = crate::tree::create_test_named(root, "", Some("Parcours"))
        .unwrap()
        .folder;
    add_step(root, &test).unwrap();
    let after = Placement::Link {
        after: "r:etape-1.yml".to_owned(),
        otherwise: false,
    };
    add(root, &test, StepKind::Condition, &after, None).unwrap();
    test
}

/// Noms des étapes du schéma d'un test, toutes natures comprises, dans l'ordre.
fn step_names(root: &Path, test: &str) -> Vec<String> {
    let view = test_view(root, test).unwrap();
    view.flow
        .steps
        .iter()
        .map(|step| match step.file() {
            Some(file) => view
                .steps
                .iter()
                .find(|s| s.file == file)
                .map_or_else(|| format!("? {file}"), |s| s.name.clone()),
            None => step.name.clone(),
        })
        .collect()
}

fn at(test: &str, position: usize) -> Target {
    Target::Step {
        test: test.to_owned(),
        position,
    }
}

/// CG1, R2 : la place compte toutes les étapes du schéma, pas seulement les requêtes.
#[test]
fn cg1_la_place_compte_toutes_les_etapes_du_schema() {
    let dir = project();
    let root = dir.path();
    let test = written_flow(root);
    let path = order(root, "", "Sans coupon");
    let before = step_names(root, &test);
    let (_, undo) = transfer(root, &path, root, &at(&test, 2), Mode::Copy).unwrap();
    assert_eq!(
        step_names(root, &test),
        ["Étape 1", "Nouvelle condition", "Sans coupon", "Étape 2"]
    );
    undo.apply().unwrap();
    assert_eq!(step_names(root, &test), before);
}

/// CG1 : « après l'étape 3 » reste après l'étape 3 quand la requête vient de plus haut.
#[test]
fn cg1_une_etape_descendue_se_range_a_la_place_montree() {
    let dir = project();
    let root = dir.path();
    let test = create_test(root, "").unwrap();
    for _ in 0..3 {
        add_step(root, &test.folder).unwrap();
    }
    transfer(root, &test.step, root, &at(&test.folder, 3), Mode::Move).unwrap();
    assert_eq!(
        step_names(root, &test.folder),
        ["Étape 2", "Étape 3", "Étape 1", "Étape 4"]
    );
}

/// Requête SOAP et connexion WebSocket : ce qu'elles gardent dans la racine du projet.
fn described(root: &Path, path: &str) -> (Request, Request) {
    let mut soap = get(root, path);
    crate::soap::store::merge(root, path, &mut soap);
    let mut websocket = get(root, path);
    crate::websocket::store::merge(root, path, &mut websocket);
    (soap, websocket)
}

fn soap_request(root: &Path, folder: &str) -> String {
    use crate::request::model::Protocol;
    let path =
        crate::tree::create_request_as(root, folder, Some("Solvabilité"), Protocol::Soap).unwrap();
    let mut request = get(root, &path);
    request.protocol = Protocol::Soap;
    request.soap.operation = "CheckCredit".to_owned();
    request.soap.addressing = true;
    crate::soap::store::save(root, &path, &request).unwrap();
    path
}

/// R3 : les options SOAP et l'attente WebSocket, gardées dans la racine du projet, suivent la
/// requête copiée.
#[test]
fn r3_les_options_soap_et_websocket_suivent_la_copie() {
    use crate::request::model::Protocol;
    let dir = project();
    let root = dir.path();
    let test = create_test(root, "").unwrap().folder;
    let soap = soap_request(root, "");
    let (copy, undo) = transfer(root, &soap, root, &at(&test, 1), Mode::Copy).unwrap();
    let (request, _) = described(root, &copy.path);
    assert_eq!(
        (
            request.protocol,
            request.soap.operation.as_str(),
            request.soap.addressing
        ),
        (Protocol::Soap, "CheckCredit", true)
    );
    assert_eq!(described(root, &soap).0.protocol, Protocol::Soap);
    undo.apply().unwrap();
    assert_eq!(
        crate::flow::store::entries_at(root, std::slice::from_ref(&test)),
        []
    );

    let socket =
        crate::tree::create_request_as(root, "", Some("Suivre"), Protocol::Websocket).unwrap();
    let mut request = get(root, &socket);
    request.websocket.timeout_ms = 1_234;
    crate::websocket::store::save(root, &socket, &request).unwrap();
    let (copy, _) = transfer(root, &socket, root, &at(&test, 1), Mode::Copy).unwrap();
    assert_eq!(described(root, &copy.path).1.websocket.timeout_ms, 1_234);
}

/// R3 : elles suivent aussi vers un autre projet, et reviennent avec « Annuler ».
#[test]
fn r3_vers_un_autre_projet_les_options_partent_et_reviennent() {
    use crate::request::model::Protocol;
    let source = project();
    let other = project();
    let test = create_test(other.path(), "").unwrap().folder;
    let path = soap_request(source.path(), "");
    let (done, undo) = transfer(
        source.path(),
        &path,
        other.path(),
        &at(&test, 1),
        Mode::Move,
    )
    .unwrap();
    assert_eq!(
        described(other.path(), &done.path).0.soap.operation,
        "CheckCredit"
    );
    let kept = |root: &Path| {
        crate::opencollection::collection::read_arnod(root)
            .and_then(|a| a.get("soap").cloned())
            .is_some()
    };
    assert!(
        !kept(source.path()),
        "les options ne restent pas orphelines"
    );
    undo.apply().unwrap();
    assert_eq!(described(source.path(), &path).0.protocol, Protocol::Soap);
    assert!(!kept(other.path()), "rien ne reste dans l'autre projet");
}

/// R4 : une étape déplacée dans son propre test reste la même étape.
#[test]
fn r4_une_etape_deplacee_dans_son_test_garde_son_reglage() {
    use crate::flow::{OnFailure, edit};
    let dir = project();
    let root = dir.path();
    let test = written_flow(root);
    let mut flow = test_view(root, &test).unwrap().flow;
    flow.steps[2].on_failure = Some(OnFailure::Continue);
    edit::save(root, &test, &flow).unwrap();
    let id = flow.steps[2].id.clone();
    let path = format!("{test}/etape-2.yml");
    let (done, undo) = transfer(root, &path, root, &at(&test, 0), Mode::Move).unwrap();
    assert_eq!(done.path, path);
    let moved = test_view(root, &test).unwrap().flow;
    assert_eq!(
        (moved.steps[0].id.as_str(), moved.steps[0].on_failure),
        (id.as_str(), Some(OnFailure::Continue))
    );
    assert_eq!(
        step_names(root, &test),
        ["Étape 2", "Étape 1", "Nouvelle condition"]
    );
    undo.apply().unwrap();
    assert_eq!(test_view(root, &test).unwrap().flow, flow);
}

/// R5 : « Annuler » ne défait que le dépôt ; une étape voisine modifiée depuis garde sa
/// modification, seul son rang revient.
#[test]
fn r5_annuler_garde_la_modification_d_une_etape_voisine() {
    let dir = project();
    let root = dir.path();
    let test = create_test(root, "").unwrap();
    let path = order(root, "", "Sans coupon");
    let (_, undo) = transfer(root, &path, root, &at(&test.folder, 0), Mode::Copy).unwrap();
    let full = resolve(root, &test.step).unwrap();
    let mut neighbour = file::read(&full).unwrap();
    assert_eq!(neighbour.seq, Some(2.0));
    neighbour.url = "{{baseUrl}}/clients".to_owned();
    file::write(&full, &neighbour).unwrap();
    undo.apply().unwrap();
    let after = file::read(&full).unwrap();
    assert_eq!(
        (after.url.as_str(), after.seq),
        ("{{baseUrl}}/clients", Some(1.0))
    );
    assert_eq!(step_names(root, &test.folder), ["Étape 1"]);
}

/// R5 : une requête déplacée puis modifiée revient avec sa modification.
#[test]
fn r5_une_requete_deplacee_revient_avec_ce_qui_a_change_depuis() {
    let dir = project();
    let root = dir.path();
    let test = create_test(root, "").unwrap();
    let path = order(root, "", "Sans coupon");
    let (done, undo) = transfer(root, &path, root, &at(&test.folder, 0), Mode::Move).unwrap();
    let full = resolve(root, &done.path).unwrap();
    let mut moved = file::read(&full).unwrap();
    moved.url = "{{baseUrl}}/paniers".to_owned();
    file::write(&full, &moved).unwrap();
    undo.apply().unwrap();
    let back = get(root, &path);
    assert_eq!((back.url.as_str(), back.seq), ("{{baseUrl}}/paniers", None));
    assert!(!full.exists());
}

/// R6 : une utilisation de template joue son template : elle n'est ni proposée, ni acceptée.
#[test]
fn r6_une_utilisation_de_template_n_accepte_pas_de_requete() {
    let dir = project();
    let root = dir.path();
    create_folder(root, "", "Paiement").unwrap();
    crate::tree::set_folder_tags_raw(
        root,
        "Paiement",
        &["template:templates/paiement".to_owned()],
    )
    .unwrap();
    let path = order(root, "", "Sans coupon");
    let found = targets(root, &path, root, true).unwrap();
    assert_eq!(
        (
            found.tests.iter().map(|t| t.path.as_str()).collect(),
            found.folders.iter().map(|f| f.path.as_str()).collect(),
        ),
        (Vec::<&str>::new(), vec![""])
    );
    for target in [
        at("Paiement", 0),
        Target::Folder {
            folder: "Paiement".to_owned(),
        },
        Target::NewTest {
            folder: "Paiement".to_owned(),
            name: "Autre".to_owned(),
        },
    ] {
        let error = transfer(root, &path, root, &target, Mode::Copy).unwrap_err();
        assert_eq!(
            (error.kind, error.message.as_str()),
            (
                CommandErrorKind::InvalidRequest,
                "Une utilisation de template ne joue que son template : rangez la requête à côté."
            )
        );
    }
    assert_eq!(
        crate::tree::requests_in(root, "Paiement").unwrap(),
        Vec::<String>::new()
    );
}

/// 4.1-g : la place annoncée est celle que la requête prendra.
#[test]
fn cg1_ce_qui_change_annonce_la_place_dans_le_schema() {
    let dir = project();
    let root = dir.path();
    let test = written_flow(root);
    let path = format!("{test}/etape-1.yml");
    let first = |target: &Target, mode| {
        let changes = preview(root, &path, root, target, mode, None).unwrap();
        (changes[0].title.clone(), changes[0].detail.clone())
    };
    assert_eq!(
        first(&at(&test, 3), Mode::Copy),
        (
            "Devient l'étape 4 de « Parcours »".to_owned(),
            "Dernière étape du test.".to_owned()
        )
    );
    assert_eq!(
        first(&at(&test, 3), Mode::Move),
        (
            "Devient l'étape 3 de « Parcours »".to_owned(),
            "C'était l'étape 1.".to_owned()
        )
    );
    let other = project();
    let elsewhere = written_flow(other.path());
    let found = targets(root, &path, other.path(), false).unwrap();
    let there = found.tests.iter().find(|t| t.path == elsewhere).unwrap();
    assert_eq!(
        (there.steps.clone(), there.current),
        (
            vec![
                "Étape 1".to_owned(),
                "Nouvelle condition".to_owned(),
                "Étape 2".to_owned()
            ],
            None
        )
    );
}

/// CG3 : un dossier encore vide reçoit sa première étape et devient un test ; « Annuler » le vide.
#[test]
fn cg3_un_dossier_vide_devient_un_test() {
    let dir = project();
    let root = dir.path();
    let empty = create_folder(root, "", "Parcours").unwrap();
    let path = order(root, "", "Commande simple");
    let start = Target::Place {
        test: empty.clone(),
        placement: crate::flow::edit::Placement::Start,
    };
    for target in [at(&empty, usize::MAX), start] {
        let (done, undo) = transfer(root, &path, root, &target, Mode::Copy).unwrap();
        assert_eq!(done.path, "Parcours/commande-simple.yml");
        assert_eq!(step_names(root, &empty), ["Commande simple"]);
        undo.apply().unwrap();
        assert!(!resolve(root, &done.path).unwrap().exists());
    }
}

/// CG5 : une opération sans requête a les destinations de la requête qui lui serait liée.
#[test]
fn cg5_destinations_d_une_operation_sans_requete() {
    let dir = project();
    let root = dir.path();
    let contract = contract_file::add(root, SHOP).unwrap();
    create_folder(root, "", "commandes").unwrap();
    let calling = test_calling(root, "commandes", "Créer", "POST", "{{baseUrl}}/orders");
    test_calling(root, "", "Clients", "GET", "{{baseUrl}}/customers");
    let found = operation_targets(root, "POST /orders").unwrap();
    assert_eq!(
        (
            found.method.as_str(),
            found.test_name.as_str(),
            found.proposed.as_deref()
        ),
        ("POST", "POST orders", Some("commandes"))
    );
    assert_eq!(
        found
            .tests
            .iter()
            .filter(|t| t.uses)
            .map(|t| t.path.as_str())
            .collect::<Vec<_>>(),
        [calling.as_str()]
    );

    let path = order(root, "commandes", "Commande simple");
    link(root, &path, &contract, "POST /orders");
    let linked = targets(root, &path, root, true).unwrap();
    assert_eq!(
        (found.folders, found.tests, found.proposed),
        (linked.folders, linked.tests, linked.proposed)
    );
}

/// CG1, CG2 : la place du trait ou du lien, sur le schéma du test.
#[test]
fn cg2_la_place_est_un_lien_du_schema() {
    use crate::flow::edit::Placement;
    use crate::flow::{Action, END};
    let dir = project();
    let root = dir.path();
    let test = written_flow(root);
    let path = order(root, "", "Sans coupon");
    let before = test_view(root, &test).unwrap().flow;
    let condition = before.steps[1].id.clone();
    let drop = |placement: Placement| {
        let target = Target::Place {
            test: test.clone(),
            placement,
        };
        let title = preview(root, &path, root, &target, Mode::Copy, None).unwrap()[0].clone();
        let (done, undo) = transfer(root, &path, root, &target, Mode::Copy).unwrap();
        assert!(done.path.starts_with("Parcours/"), "{}", done.path);
        let flow = test_view(root, &test).unwrap().flow;
        let names = step_names(root, &test);
        undo.apply().unwrap();
        assert_eq!(test_view(root, &test).unwrap().flow, before);
        (flow, names, title.title, title.detail)
    };

    let (_, names, title, detail) = drop(Placement::Start);
    assert_eq!(names[0], "Sans coupon");
    assert_eq!(
        (title.as_str(), detail.as_str()),
        (
            "Devient l'étape 1 de « Parcours »",
            "L'actuelle étape 1 devient la 2."
        )
    );

    // Sur « sinon » : la condition y renvoie, « si oui » garde sa suite.
    let (flow, names, _, _) = drop(Placement::Link {
        after: condition,
        otherwise: true,
    });
    assert_eq!(names[2], "Sans coupon");
    let added = flow.steps[2].id.clone();
    assert!(
        matches!(&flow.steps[1].action, Action::Condition { otherwise: Some(o), .. } if *o == added)
    );
    assert_eq!(flow.following(1), before.steps[2].id);

    // Dans le vide : une étape libre, que rien n'atteint.
    let (flow, names, _, detail) = drop(Placement::Free);
    assert_eq!(names[3], "Sans coupon");
    assert_eq!(flow.following(2), END);
    assert_eq!(detail, "Étape libre, à relier dans le schéma.");
}

/// R5 : un schéma modifié depuis le dépôt garde sa modification ; l'étape déposée s'en va.
#[test]
fn r5_annuler_garde_un_schema_modifie_depuis() {
    use crate::flow::StepKind;
    use crate::flow::edit::{Placement, add};
    let dir = project();
    let root = dir.path();
    let test = create_test(root, "").unwrap().folder;
    let path = order(root, "", "Sans coupon");
    let (_, undo) = transfer(root, &path, root, &at(&test, 1), Mode::Copy).unwrap();
    add(root, &test, StepKind::Condition, &Placement::End, None).unwrap();
    undo.apply().unwrap();
    assert_eq!(step_names(root, &test), ["Étape 1", "Nouvelle condition"]);
}

/// R5 : une étape voisine supprimée depuis le dépôt n'est pas recréée.
#[test]
fn r5_annuler_ne_recree_pas_une_etape_supprimee_depuis() {
    let dir = project();
    let root = dir.path();
    let test = create_test(root, "").unwrap();
    add_step(root, &test.folder).unwrap();
    let path = order(root, "", "Sans coupon");
    let (_, undo) = transfer(root, &path, root, &at(&test.folder, 0), Mode::Copy).unwrap();
    crate::tree::delete(root, &test.step, true).unwrap();
    undo.apply().unwrap();
    assert_eq!(step_names(root, &test.folder), ["Étape 2"]);
}

/// R3, R5 : les options SOAP modifiées depuis un déplacement reviennent avec la requête, dans son
/// projet comme depuis un autre.
#[test]
fn r3_les_options_modifiees_depuis_reviennent_avec_la_requete() {
    let source = project();
    let other = project();
    for target_root in [source.path(), other.path()] {
        let test = create_test(target_root, "").unwrap().folder;
        let path = soap_request(source.path(), "");
        let (done, undo) =
            transfer(source.path(), &path, target_root, &at(&test, 1), Mode::Move).unwrap();
        let mut request = described(target_root, &done.path).0;
        request.soap.operation = "CheckScore".to_owned();
        crate::soap::store::save(target_root, &done.path, &request).unwrap();
        undo.apply().unwrap();
        let back = described(source.path(), &path).0;
        assert_eq!(
            (back.soap.operation.as_str(), back.soap.addressing),
            ("CheckScore", true)
        );
        assert_eq!(crate::flow::store::entries_at(target_root, &[test]), []);
        fs::remove_file(resolve(source.path(), &path).unwrap()).unwrap();
    }
}
