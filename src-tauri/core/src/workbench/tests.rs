//! Tests de l'établi : envoi, environnements protégés, secrets et runs.

use std::time::Duration;

use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::*;
use crate::environment::Variable;
use crate::request::file;
use crate::request::model::{Assertion, Auth, AuthKind, Pair, Request};
use crate::secrets::MemorySecretStore;

struct Fixture {
    _dir: tempfile::TempDir,
    ctx: ProjectCtx,
    bench: Arc<Workbench>,
    store: Arc<MemorySecretStore>,
}

fn fixture() -> Fixture {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("projet");
    std::fs::create_dir_all(&root).unwrap();
    environment::init(&root).unwrap();
    let store = Arc::new(MemorySecretStore::default());
    Fixture {
        ctx: ProjectCtx {
            id: Uuid::new_v4(),
            root,
            data_dir: dir.path().join("data"),
        },
        bench: Arc::new(Workbench::new(store.clone())),
        store,
        _dir: dir,
    }
}

fn set_base_url(f: &Fixture, url: &str) {
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.variables = vec![Variable {
        name: "baseUrl".into(),
        value: url.into(),
    }];
    f.bench
        .save_environment(&f.ctx, &env, Some("Local"))
        .unwrap();
}

fn add_request(f: &Fixture, folder: &str, name: &str, url: &str, method: Method) -> String {
    let path = tree::create_request(&f.ctx.root, folder, Some(name)).unwrap();
    let full = tree::resolve(&f.ctx.root, &path).unwrap();
    let mut request = file::read(&full).unwrap();
    request.url = url.to_owned();
    request.method = method;
    file::write(&full, &request).unwrap();
    path
}

async fn wait(bench: &Workbench, id: Uuid) -> RunView {
    for _ in 0..200 {
        let view = bench.run_status(id).unwrap();
        if view.finished {
            return view;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    panic!("run non terminé");
}

#[tokio::test]
async fn envoi_evalue_les_verifications_par_defaut() {
    let server = MockServer::start().await;
    Mock::given(path("/ok"))
        .respond_with(ResponseTemplate::new(200).set_body_string("{}"))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let mut request = Request::new("ok");
    request.url = "{{baseUrl}}/ok".into();
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    assert_eq!(outcome.response.status, 200);
    assert!(outcome.passed);
}

#[tokio::test]
async fn variable_inconnue_bloque_l_envoi() {
    let f = fixture();
    let mut request = Request::new("x");
    request.url = "{{absente}}/a".into();
    let error = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap_err();
    assert_eq!(error.kind, CommandErrorKind::UnknownVariable);
}

#[tokio::test]
async fn environnement_protege_demande_confirmation_pour_les_ecritures() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(201))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.protected = true;
    f.bench
        .save_environment(&f.ctx, &env, Some("Local"))
        .unwrap();
    let mut request = Request::new("creer");
    request.method = Method::Post;
    request.url = "{{baseUrl}}/x".into();
    let error = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request.clone(), false)
        .await
        .unwrap_err();
    assert_eq!(error.kind, CommandErrorKind::ProtectedEnvironment);
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, true)
        .await
        .unwrap();
    assert_eq!(outcome.response.status, 201);
}

#[tokio::test]
async fn un_secret_local_est_envoye_mais_masque_dans_la_reponse() {
    let server = MockServer::start().await;
    Mock::given(path("/eco"))
        .respond_with(ResponseTemplate::new(200).set_body_string("jeton=abc123"))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.locals = vec!["token".into()];
    f.bench
        .save_environment(&f.ctx, &env, Some("Local"))
        .unwrap();
    f.bench
        .set_local(&f.ctx, "Local", "token", "abc123", true)
        .unwrap();

    let view = f.bench.environments(&f.ctx);
    let var = &view.environments[0].local_vars[0];
    assert!(var.secret && var.has_value && var.value.is_none());
    let json = serde_json::to_string(&view).unwrap();
    assert!(!json.contains("abc123"));
    let local =
        std::fs::read_to_string(local::project_dir(&f.ctx.data_dir, f.ctx.id).join("local.json"))
            .unwrap();
    assert!(!local.contains("abc123"));
    assert_eq!(
        f.store
            .get(&secret_key(&f.ctx, "Local", "token"))
            .unwrap()
            .as_deref(),
        Some("abc123")
    );

    let mut request = Request::new("eco");
    request.url = "{{baseUrl}}/eco".into();
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    assert_eq!(outcome.response.body, "jeton=••••");
}

/// ES4 : le serveur reçoit le vrai mot de passe ; « Envoyé » ne le montre sous aucune forme
/// (en-tête `Basic`, paramètre d'adresse, formulaire).
#[tokio::test]
async fn es4_un_secret_encode_est_masque_dans_envoye() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/login"))
        // « alice:S3cret!pass word »
        .and(wiremock::matchers::header(
            "authorization",
            "Basic YWxpY2U6UzNjcmV0IXBhc3Mgd29yZA==",
        ))
        .and(wiremock::matchers::query_param("cle", "S3cret!pass word"))
        .and(wiremock::matchers::body_string(
            "password=S3cret%21pass%20word",
        ))
        .respond_with(ResponseTemplate::new(200).set_body_string("{}"))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.locals = vec!["motDePasse".into()];
    f.bench
        .save_environment(&f.ctx, &env, Some("Local"))
        .unwrap();
    f.bench
        .set_local(&f.ctx, "Local", "motDePasse", "S3cret!pass word", true)
        .unwrap();
    let mut request = Request::new("connexion");
    request.method = Method::Post;
    request.url = "{{baseUrl}}/login".into();
    request.auth = Auth {
        kind: AuthKind::Basic,
        username: "alice".into(),
        password: "{{motDePasse}}".into(),
        ..Auth::default()
    };
    request.params = vec![Pair::new("cle", "{{motDePasse}}")];
    request.body = Body::form(vec![Pair::new("password", "{{motDePasse}}")]);
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    assert_eq!(outcome.response.status, 200);
    let sent = outcome.sent.unwrap();
    let authorization = sent
        .headers
        .iter()
        .find(|(name, _)| name == "Authorization")
        .map(|(_, value)| value.as_str());
    assert_eq!(authorization, Some("Basic ••••"));
    assert_eq!(sent.url, format!("{}/login?cle=••••", server.uri()));
    assert_eq!(sent.body.as_deref(), Some("password=••••"));
}

#[tokio::test]
async fn un_run_execute_le_dossier_et_garde_le_dernier() {
    let server = MockServer::start().await;
    Mock::given(path("/ok"))
        .respond_with(ResponseTemplate::new(200))
        .mount(&server)
        .await;
    Mock::given(path("/ko"))
        .respond_with(ResponseTemplate::new(500))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    tree::create_folder(&f.ctx.root, "", "Dossier").unwrap();
    add_request(&f, "Dossier", "Bon", "{{baseUrl}}/ok", Method::Get);
    let bad = add_request(&f, "Dossier", "Mauvais", "{{baseUrl}}/ko", Method::Get);
    let full = tree::resolve(&f.ctx.root, &bad).unwrap();
    let mut request = file::read(&full).unwrap();
    request.assertions.push(Assertion {
        id: "statut".into(),
        target: "status".into(),
        operator: crate::request::model::Operator::Equals,
        value: Some(crate::request::model::Scalar::Int(200)),
        origin: crate::request::model::Origin::Manual,
        enabled: true,
    });
    file::write(&full, &request).unwrap();
    add_request(&f, "Dossier", "Variable", "{{inconnue}}/x", Method::Get);

    let started = f
        .bench
        .start_run(&f.ctx, "Dossier", "Local", None, false)
        .unwrap();
    let view = wait(&f.bench, started.id).await;
    let status = |name: &str| view.items.iter().find(|i| i.name == name).unwrap().status;
    assert_eq!(status("Bon"), ItemStatus::Passed);
    assert_eq!(status("Mauvais"), ItemStatus::Failed);
    // « Dossier » est un test : l'étape après l'échec n'est pas jouée (lot E, R3).
    assert_eq!(status("Variable"), ItemStatus::Skipped);
    assert_eq!(view.tests[0].failed_step, Some(2));
    assert_eq!(Workbench::last_run(&f.ctx).unwrap().id, started.id);

    // Un test en échec est rejoué en entier (lot E, TE5).
    let retry = f.bench.retry_failures(&f.ctx, started.id, false).unwrap();
    assert_eq!(retry.items.len(), 3);
    wait(&f.bench, retry.id).await;
}

#[tokio::test]
async fn annuler_un_run_arrete_les_requetes_en_cours() {
    let server = MockServer::start().await;
    Mock::given(path("/lent"))
        .respond_with(ResponseTemplate::new(200).set_delay(Duration::from_secs(5)))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    tree::create_folder(&f.ctx.root, "", "D").unwrap();
    add_request(&f, "D", "Lent", "{{baseUrl}}/lent", Method::Get);
    let started = f
        .bench
        .start_run(&f.ctx, "D", "Local", None, false)
        .unwrap();
    tokio::time::sleep(Duration::from_millis(150)).await;
    f.bench.cancel_run(started.id).unwrap();
    let view = wait(&f.bench, started.id).await;
    assert!(view.cancelled);
    assert_eq!(view.items[0].status, ItemStatus::Cancelled);
}

/// Une annulation qui tombe entre le démarrage d'une requête et son envoi
/// (lecture du fichier, héritage) l'annule aussi : aucune ne part après elle.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn annuler_un_run_n_envoie_plus_aucune_requete() {
    let server = MockServer::start().await;
    Mock::given(path("/lent"))
        .respond_with(ResponseTemplate::new(200).set_delay(Duration::from_millis(400)))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    tree::create_folder(&f.ctx.root, "", "D").unwrap();
    for n in 0..24 {
        add_request(
            &f,
            "D",
            &format!("Lent {n}"),
            "{{baseUrl}}/lent",
            Method::Get,
        );
    }
    // Annulations à des instants variés du démarrage : de 0 à 6 ms.
    for attempt in 0..30u64 {
        let started = f
            .bench
            .start_run(&f.ctx, "D", "Local", None, false)
            .unwrap();
        tokio::time::sleep(Duration::from_micros(attempt * 200)).await;
        f.bench.cancel_run(started.id).unwrap();
        let view = wait(&f.bench, started.id).await;
        let sent: Vec<&str> = view
            .items
            .iter()
            .filter(|i| i.status != ItemStatus::Cancelled)
            .map(|i| i.name.as_str())
            .collect();
        assert!(
            sent.is_empty(),
            "essai {attempt} : envoyées malgré l'annulation : {sent:?}"
        );
    }
}

#[tokio::test]
async fn les_runs_termines_anciens_sont_oublies() {
    let f = fixture();
    tree::create_folder(&f.ctx.root, "", "Vide").unwrap();
    let mut ids = Vec::new();
    for _ in 0..MAX_FINISHED_RUNS + 15 {
        let view = f
            .bench
            .start_run(&f.ctx, "Vide", "Local", None, false)
            .unwrap();
        ids.push(view.id);
        tokio::time::sleep(Duration::from_millis(2)).await;
    }
    assert_eq!(f.bench.runs.lock().unwrap().len(), MAX_FINISHED_RUNS);
    // Les plus récents restent lisibles, le plus ancien est oublié.
    assert!(f.bench.run_status(*ids.last().unwrap()).is_ok());
    assert_eq!(
        f.bench.run_status(ids[0]).unwrap_err().kind,
        CommandErrorKind::NotFound
    );
}

#[tokio::test]
async fn le_dernier_run_se_relance_apres_un_redemarrage() {
    let f = fixture();
    tree::create_folder(&f.ctx.root, "", "D").unwrap();
    // Variable inconnue : la requête finit en erreur, donc à relancer.
    add_request(&f, "D", "Mauvais", "{{absente}}/ko", Method::Get);
    let started = f
        .bench
        .start_run(&f.ctx, "D", "Local", None, false)
        .unwrap();
    wait(&f.bench, started.id).await;

    // Nouvel établi, comme après un redémarrage : le run n'est plus en mémoire.
    let restarted = Arc::new(Workbench::new(f.store.clone()));
    let retry = restarted.retry_failures(&f.ctx, started.id, false).unwrap();
    assert_eq!(retry.items.len(), 1);
    wait(&restarted, retry.id).await;
    // Un identifiant inconnu reste refusé.
    assert_eq!(
        restarted
            .retry_failures(&f.ctx, Uuid::new_v4(), false)
            .unwrap_err()
            .kind,
        CommandErrorKind::NotFound
    );
}

#[tokio::test]
async fn dossier_vide_donne_un_run_termine() {
    let f = fixture();
    tree::create_folder(&f.ctx.root, "", "Vide").unwrap();
    let view = f
        .bench
        .start_run(&f.ctx, "Vide", "Local", None, false)
        .unwrap();
    assert!(view.finished && view.items.is_empty());
}

#[test]
fn le_dernier_environnement_utilise_est_retenu() {
    let f = fixture();
    let mut recette = environment::list(&f.ctx.root).remove(0);
    recette.name = "Recette".into();
    f.bench.save_environment(&f.ctx, &recette, None).unwrap();
    assert_eq!(f.bench.environments(&f.ctx).active, "Local");
    f.bench.select_environment(&f.ctx, "Recette").unwrap();
    assert_eq!(f.bench.environments(&f.ctx).active, "Recette");
    f.bench.delete_environment(&f.ctx, "Recette").unwrap();
    assert_eq!(f.bench.environments(&f.ctx).active, "Local");
}

/// ER1 : supprimer un environnement retire ses valeurs locales et ses secrets ; « Annuler » remet
/// tout, dernier choix compris, sans écrire le secret ailleurs que dans le coffre.
#[test]
fn er1_environnement_supprime_puis_remis_avec_ses_secrets() {
    let f = fixture();
    let mut recette = environment::list(&f.ctx.root).remove(0);
    recette.name = "Recette".into();
    recette.locals = vec!["token".into(), "region".into()];
    f.bench.save_environment(&f.ctx, &recette, None).unwrap();
    f.bench
        .set_local(&f.ctx, "Recette", "token", "s3cr3t", true)
        .unwrap();
    f.bench
        .set_local(&f.ctx, "Recette", "region", "eu", false)
        .unwrap();
    f.bench.select_environment(&f.ctx, "Recette").unwrap();
    let key = secret_key(&f.ctx, "Recette", "token");

    let restore = f.bench.delete_environment(&f.ctx, "Recette").unwrap();
    assert_eq!(f.store.get(&key).unwrap(), None);
    assert_eq!(f.bench.environments(&f.ctx).active, "Local");

    f.bench.restore_environment(&f.ctx, &restore).unwrap();
    assert_eq!(f.store.get(&key).unwrap().as_deref(), Some("s3cr3t"));
    let view = f.bench.environments(&f.ctx);
    assert_eq!(view.active, "Recette");
    let env = view
        .environments
        .iter()
        .find(|e| e.environment.name == "Recette")
        .unwrap();
    let region = env.local_vars.iter().find(|v| v.name == "region").unwrap();
    assert_eq!(region.value.as_deref(), Some("eu"));
    assert!(
        env.local_vars
            .iter()
            .any(|v| v.name == "token" && v.secret && v.has_value)
    );
    let local =
        std::fs::read_to_string(local::project_dir(&f.ctx.data_dir, f.ctx.id).join("local.json"))
            .unwrap();
    assert!(!local.contains("s3cr3t"));
}

/// Petit contrat : `GET /animaux/{id}` renvoie un animal `{ id, nom }`.
const CONTRAT: &str = r#"openapi: 3.0.3
info: { title: Animaux, version: 1.0.0 }
paths:
  /animaux/{id}:
    get:
      summary: Un animal
      parameters:
        - { name: id, in: path, required: true, schema: { type: integer }, example: 1 }
      responses:
        "200":
          description: ok
          content:
            application/json:
              schema:
                type: object
                required: [id, nom]
                properties:
                  id: { type: integer }
                  nom: { type: string }
"#;

#[tokio::test]
async fn c8_c10_le_run_du_contrat_verifie_la_conformite() {
    use crate::contract::file as contracts;

    let server = MockServer::start().await;
    Mock::given(path("/animaux/1"))
        .respond_with(ResponseTemplate::new(200).set_body_string(r#"{ "id": 1, "nom": "Rex" }"#))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let contract = contracts::add(&f.ctx.root, CONTRAT).unwrap();
    contracts::generate(
        &f.ctx.root,
        &contract,
        &["GET /animaux/{id}".to_owned()],
        None,
    )
    .unwrap();
    add_request(&f, "", "Hors contrat", "{{baseUrl}}/autre", Method::Get);

    let run = f
        .bench
        .start_contract_run(&f.ctx, &contract, "Local", false)
        .unwrap();
    assert_eq!(run.contract.as_deref(), Some("Animaux"));
    assert_eq!(run.items.len(), 1, "seules les requêtes liées");
    let done = wait(&f.bench, run.id).await;
    let item = &done.items[0];
    assert_eq!(item.status, ItemStatus::Passed, "{:?}", item.assertions);
    let conformity = item.assertions.iter().find(|a| a.id == "contrat").unwrap();
    assert!(conformity.passed);

    // Un écart de schéma fait échouer la seule vérification de conformité.
    server.reset().await;
    Mock::given(path("/animaux/1"))
        .respond_with(ResponseTemplate::new(200).set_body_string(r#"{ "id": "un" }"#))
        .mount(&server)
        .await;
    let retry = f
        .bench
        .start_contract_run(&f.ctx, &contract, "Local", false)
        .unwrap();
    let done = wait(&f.bench, retry.id).await;
    let item = &done.items[0];
    assert_eq!(item.status, ItemStatus::Failed);
    let conformity = item.assertions.iter().find(|a| a.id == "contrat").unwrap();
    assert_eq!(
        conformity.message.as_deref(),
        Some("body.nom : champ obligatoire absent ; body.id : attendu entier, reçu \"un\"")
    );
    // Les vérifications écrites (durée, statut) passent toujours.
    assert!(
        item.assertions
            .iter()
            .filter(|a| a.id != "contrat")
            .all(|a| a.passed),
        "{:?}",
        item.assertions
    );
}

// ------------------------------------------------- fin du premier usage

/// Requête jouée par un run (E9) : chemin, code reçu ou message d'échec, adresse jouée.
type Played = (String, Result<u16, String>, String);

/// Notificateur qui garde ce qu'on lui diffuse.
#[derive(Default)]
struct Recorder {
    runs: Mutex<Vec<RunView>>,
    statuses: Mutex<Vec<Statuses>>,
    played: Mutex<Vec<Played>>,
    /// Ce qui est parti de chaque requête jouée (4.3-d) : chemin et adresse résolue.
    sent: Mutex<Vec<(String, Option<String>)>>,
}

impl Notifier for Recorder {
    fn run_changed(&self, _project: Uuid, run: &RunView) {
        self.runs.lock().unwrap().push(run.clone());
    }

    fn request_played(
        &self,
        _project: Uuid,
        path: &str,
        request: &Request,
        played: &Result<SendOutcome, CommandError>,
    ) {
        let result = match played {
            Ok(outcome) => Ok(outcome.response.status),
            Err(error) => Err(error.message.clone()),
        };
        if let Ok(outcome) = played {
            self.sent.lock().unwrap().push((
                path.to_owned(),
                outcome.sent.as_ref().map(|sent| sent.url.clone()),
            ));
        }
        self.played
            .lock()
            .unwrap()
            .push((path.to_owned(), result, request.url.clone()));
    }

    fn statuses_changed(&self, _project: Uuid, statuses: &Statuses) {
        self.statuses.lock().unwrap().push(statuses.clone());
    }
}

/// Notificateur lent à la première diffusion des statuts, le temps qu'une autre la rattrape.
#[derive(Default)]
struct SlowFirst {
    calls: std::sync::atomic::AtomicUsize,
    shown: Mutex<Statuses>,
}

impl Notifier for SlowFirst {
    fn run_changed(&self, _project: Uuid, _run: &RunView) {}

    fn statuses_changed(&self, _project: Uuid, statuses: &Statuses) {
        if self.calls.fetch_add(1, std::sync::atomic::Ordering::SeqCst) == 0 {
            std::thread::sleep(std::time::Duration::from_millis(200));
        }
        *self.shown.lock().unwrap() = statuses.clone();
    }
}

/// R4 : deux requêtes d'un run qui finissent presque ensemble ; la dernière diffusion est la plus
/// récente, sinon une marque manque dans la fenêtre jusqu'au changement suivant.
#[test]
fn r4_deux_statuts_simultanes_se_diffusent_dans_l_ordre() {
    let f = fixture();
    let window = Arc::new(SlowFirst::default());
    f.bench.set_notifier(window.clone());
    std::thread::scope(|scope| {
        scope.spawn(|| f.bench.record_status(&f.ctx, "a.yml", true, Some(200)));
        scope.spawn(|| {
            std::thread::sleep(std::time::Duration::from_millis(50));
            f.bench.record_status(&f.ctx, "b.yml", true, Some(201));
        });
    });
    let shown = window.shown.lock().unwrap();
    assert_eq!(shown.keys().collect::<Vec<_>>(), ["a.yml", "b.yml"]);
}

/// Serveur qui répond 200 sur `/ok` et 500 sur `/ko`.
async fn ok_ko_server() -> MockServer {
    let server = MockServer::start().await;
    Mock::given(path("/ok"))
        .respond_with(ResponseTemplate::new(200).set_body_string("{\"amount\":\"12.50\"}"))
        .mount(&server)
        .await;
    Mock::given(path("/ko"))
        .respond_with(ResponseTemplate::new(500))
        .mount(&server)
        .await;
    server
}

/// Requête qui vérifie que `body.amount` est un nombre (en échec contre `/ok`).
fn add_number_check(f: &Fixture, path: &str) {
    let full = tree::resolve(&f.ctx.root, path).unwrap();
    let mut request = file::read(&full).unwrap();
    request.assertions.push(Assertion {
        id: "x".into(),
        target: "body.amount".into(),
        operator: crate::request::model::Operator::IsNumber,
        value: None,
        origin: crate::request::model::Origin::Manual,
        enabled: true,
    });
    file::write(&full, &request).unwrap();
}

/// Requête qui exige le statut 200 (en échec contre `/ko`) : sans elle, seule la
/// durée est vérifiée et un 500 réussit.
fn add_status_check(f: &Fixture, path: &str) {
    let full = tree::resolve(&f.ctx.root, path).unwrap();
    let mut request = file::read(&full).unwrap();
    request.assertions.push(Assertion {
        id: "s".into(),
        target: "status".into(),
        operator: crate::request::model::Operator::Equals,
        value: Some(crate::request::model::Scalar::Int(200)),
        origin: crate::request::model::Origin::Manual,
        enabled: true,
    });
    file::write(&full, &request).unwrap();
}

#[tokio::test]
async fn r1_r2_un_run_porte_numero_duree_et_resultat_par_dossier() {
    let server = ok_ko_server().await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    tree::create_folder(&f.ctx.root, "", "Boutique").unwrap();
    tree::create_folder(&f.ctx.root, "Boutique", "Catalogue").unwrap();
    tree::create_folder(&f.ctx.root, "Boutique", "Commandes").unwrap();
    add_request(
        &f,
        "Boutique/Catalogue",
        "Lister",
        "{{baseUrl}}/ok",
        Method::Get,
    );
    let create = add_request(
        &f,
        "Boutique/Commandes",
        "Créer",
        "{{baseUrl}}/ko",
        Method::Post,
    );
    add_status_check(&f, &create);
    add_request(
        &f,
        "Boutique/Commandes",
        "Lire",
        "{{baseUrl}}/ok",
        Method::Get,
    );
    add_request(&f, "Boutique", "Santé", "{{baseUrl}}/ok", Method::Get);

    let first = f
        .bench
        .start_run(&f.ctx, "Boutique", "Local", None, false)
        .unwrap();
    assert_eq!(first.number, 1);
    assert_eq!(first.concurrency, RUN_CONCURRENCY);
    assert!(first.finished_at.is_none());
    let done = wait(&f.bench, first.id).await;
    assert!(done.finished_at.is_some_and(|end| end >= done.started_at));
    let groups: Vec<(&str, &str, usize, usize, usize)> = done
        .groups
        .iter()
        .map(|g| {
            (
                g.name.as_str(),
                g.path.as_str(),
                g.passed,
                g.failed,
                g.total,
            )
        })
        .collect();
    assert_eq!(
        groups,
        [
            ("Catalogue", "Boutique/Catalogue", 1, 0, 1),
            // Test « Commandes » arrêté à « Créer » : « Lire » n'est pas jouée (lot E, R3).
            ("Commandes", "Boutique/Commandes", 0, 1, 2),
            ("Boutique", "Boutique", 1, 0, 1),
        ]
    );

    // Le numéro suit celui du dernier run gardé, même après un redémarrage.
    let restarted = Arc::new(Workbench::new(f.store.clone()));
    let second = restarted
        .start_run(&f.ctx, "", "Local", None, false)
        .unwrap();
    assert_eq!(second.number, 2);
    let second = wait(&restarted, second.id).await;
    assert_eq!(second.groups[0].name, "Boutique");
    assert_eq!(second.groups[0].total, 4);
}

#[test]
fn r2_groupes_a_la_racine_du_projet() {
    let item = |path: &str, status| RunItem {
        path: path.into(),
        name: path.into(),
        method: Method::Get,
        status,
        http_status: None,
        duration_ms: None,
        slow: false,
        assertions: Vec::new(),
        error: None,
        test: None,
        step: None,
        extracted: Vec::new(),
        flow: Default::default(),
    };
    let groups = run_groups(
        "",
        &[
            item("a/x.yml", ItemStatus::Error),
            item("sante.yml", ItemStatus::Passed),
            item("a/b/y.yml", ItemStatus::Pending),
        ],
    );
    assert_eq!(groups.len(), 2);
    assert_eq!(
        (groups[0].name.as_str(), groups[0].failed, groups[0].total),
        ("a", 1, 2)
    );
    assert_eq!(
        (groups[1].name.as_str(), groups[1].path.as_str()),
        ("Projet", "")
    );
}

#[test]
fn un_dernier_run_d_une_version_precedente_se_relit() {
    let f = fixture();
    let dir = local::project_dir(&f.ctx.data_dir, f.ctx.id);
    std::fs::create_dir_all(&dir).unwrap();
    let old = serde_json::json!({
        "id": Uuid::new_v4(),
        "folder": "D",
        "environment": "Local",
        "startedAt": 5,
        "finished": true,
        "cancelled": false,
        "items": [{
            "path": "D/a.yml", "name": "a", "method": "GET", "status": "failed",
            "httpStatus": 500, "durationMs": 3, "slow": false, "error": null,
            "assertions": [{ "id": "x", "passed": false, "message": "m", "actual": null }]
        }]
    });
    std::fs::write(dir.join("last-run.json"), old.to_string()).unwrap();
    let run = Workbench::last_run(&f.ctx).unwrap();
    assert_eq!(run.number, 0);
    assert_eq!(run.concurrency, RUN_CONCURRENCY);
    assert_eq!(run.groups.len(), 1);
    assert_eq!(run.groups[0].failed, 1);
    assert_eq!(run.items[0].assertions[0].target, "");
    assert!(!run.items[0].assertions[0].ignored);
}

#[tokio::test]
async fn r3_r4_l_avancement_et_les_statuts_sont_diffuses() {
    let server = ok_ko_server().await;
    let f = fixture();
    let recorder = Arc::new(Recorder::default());
    f.bench.set_notifier(recorder.clone());
    set_base_url(&f, &server.uri());
    tree::create_folder(&f.ctx.root, "", "D").unwrap();
    let ok = add_request(&f, "D", "Bon", "{{baseUrl}}/ok", Method::Get);
    let ko = add_request(&f, "D", "Mauvais", "{{baseUrl}}/ko", Method::Get);
    add_status_check(&f, &ko);

    let started = f
        .bench
        .start_run(&f.ctx, "D", "Local", None, false)
        .unwrap();
    let done = wait(&f.bench, started.id).await;
    // La fin du run est diffusée juste après qu'il est marqué terminé : l'attendre aussi.
    for _ in 0..200 {
        if recorder
            .runs
            .lock()
            .unwrap()
            .last()
            .is_some_and(|run| run.finished)
        {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }

    let runs = recorder.runs.lock().unwrap().clone();
    // En cours puis terminée, pour chaque requête, puis la fin du run.
    assert_eq!(runs.len(), 5);
    assert!(runs.windows(2).all(|w| w[0].revision < w[1].revision));
    assert!(runs.last().unwrap().finished);
    assert_eq!(runs.last().unwrap().revision, done.revision);

    let statuses = f.bench.statuses(&f.ctx);
    assert!(statuses[&ok].passed);
    assert!(!statuses[&ko].passed);
    // 4.2-a : le statut garde le code reçu, pour la marque d'une étape sans run.
    assert_eq!(statuses[&ok].http_status, Some(200));
    assert_eq!(statuses[&ko].http_status, Some(500));
    assert_eq!(recorder.statuses.lock().unwrap().len(), 2);
    // Gardés sur disque (R5).
    let restarted = Workbench::new(f.store.clone());
    assert_eq!(restarted.statuses(&f.ctx), statuses);
}

#[tokio::test]
async fn e9_chaque_ligne_du_run_devient_la_derniere_execution_de_sa_requete() {
    let server = ok_ko_server().await;
    let f = fixture();
    let recorder = Arc::new(Recorder::default());
    f.bench.set_notifier(recorder.clone());
    set_base_url(&f, &server.uri());
    tree::create_folder(&f.ctx.root, "", "D").unwrap();
    tree::create_folder(&f.ctx.root, "D", "Sous").unwrap();
    let ok = add_request(&f, "D/Sous", "Bon", "{{baseUrl}}/ok", Method::Get);
    let ko = add_request(&f, "D", "Mauvais", "{{baseUrl}}/ko", Method::Get);
    let missing = add_request(&f, "D", "Sans hôte", "{{absente}}/x", Method::Get);

    let started = f
        .bench
        .start_run(&f.ctx, "D", "Local", None, false)
        .unwrap();
    wait(&f.bench, started.id).await;

    let mut played = recorder.played.lock().unwrap().clone();
    played.sort();
    assert_eq!(
        played
            .iter()
            .map(|(path, result, _)| (path.as_str(), result.clone()))
            .collect::<Vec<_>>(),
        [
            (ok.as_str(), Ok(200)),
            (ko.as_str(), Ok(500)),
            (
                missing.as_str(),
                Err("Variable « absente » absente de l'environnement Local.".to_owned())
            ),
        ]
    );
    // La version jouée est celle du fichier, variables non résolues (comparée au brouillon).
    assert!(played.iter().any(|(_, _, url)| url == "{{baseUrl}}/ok"));
    // 4.3-d : ce qui est parti accompagne la ligne jouée, adresse résolue.
    let sent = recorder.sent.lock().unwrap().clone();
    let ok_url = format!("{}/ok", server.uri());
    assert!(
        sent.iter()
            .any(|(path, url)| path == &ok && url.as_deref() == Some(ok_url.as_str())),
        "{sent:?}"
    );
}

#[test]
fn r5_les_statuts_suivent_renommage_et_suppression() {
    let f = fixture();
    let recorder = Arc::new(Recorder::default());
    f.bench.set_notifier(recorder.clone());
    f.bench.record_status(&f.ctx, "D/a.yml", true, Some(200));
    f.bench.record_status(&f.ctx, "D/b.yml", false, None);
    f.bench.rename_status(&f.ctx, "D", "E");
    // Le dossier porte le verdict de ses requêtes (`docs/plan-accueil-du-projet.md`, R1).
    let shown = |f: &Fixture| -> Vec<(String, bool)> {
        f.bench
            .statuses(&f.ctx)
            .into_iter()
            .map(|(path, status)| (path, status.passed))
            .collect()
    };
    let expected = |list: &[(&str, bool)]| -> Vec<(String, bool)> {
        list.iter().map(|(p, ok)| ((*p).to_owned(), *ok)).collect()
    };
    assert_eq!(
        shown(&f),
        expected(&[("E", false), ("E/a.yml", true), ("E/b.yml", false)])
    );
    f.bench.remove_status(&f.ctx, "E/b.yml");
    assert_eq!(shown(&f), expected(&[("E", true), ("E/a.yml", true)]));
    // Rien ne change : rien n'est diffusé.
    f.bench.rename_status(&f.ctx, "absent", "ailleurs");
    assert_eq!(recorder.statuses.lock().unwrap().len(), 4);
}

#[tokio::test]
async fn r7_ignorer_une_verification_dans_un_run() {
    let server = ok_ko_server().await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    tree::create_folder(&f.ctx.root, "", "D").unwrap();
    let path = add_request(&f, "D", "Montant", "{{baseUrl}}/ok", Method::Get);
    add_number_check(&f, &path);
    let started = f
        .bench
        .start_run(&f.ctx, "D", "Local", None, false)
        .unwrap();
    let done = wait(&f.bench, started.id).await;
    let item = &done.items[0];
    assert_eq!(item.status, ItemStatus::Failed);
    let failed = item.assertions.iter().find(|a| !a.passed).unwrap();
    assert_eq!(failed.target, "body.amount");
    assert_eq!(
        failed.message.as_deref(),
        Some("attendu number, reçu \"12.50\"")
    );
    assert!(!f.bench.statuses(&f.ctx)[&path].passed);
    let id = failed.id.clone();

    let after = f
        .bench
        .ignore_in_run(&f.ctx, started.id, &path, &id)
        .unwrap();

    assert_eq!(after.items[0].status, ItemStatus::Passed);
    assert!(after.revision > done.revision);
    assert_eq!(after.groups[0].passed, 1);
    assert!(f.bench.statuses(&f.ctx)[&path].passed);
    // Gardé dans le dernier run, mais pas dans la requête.
    assert_eq!(
        Workbench::last_run(&f.ctx).unwrap().items[0].status,
        ItemStatus::Passed
    );
    let request = file::read(&tree::resolve(&f.ctx.root, &path).unwrap()).unwrap();
    assert!(request.assertions.iter().any(|a| a.target == "body.amount"));
    // Un run oublié se relit sur disque ; une vérification absente est refusée.
    let restarted = Workbench::new(f.store.clone());
    let error = restarted
        .ignore_in_run(&f.ctx, started.id, &path, "absente")
        .unwrap_err();
    assert_eq!(error.kind, CommandErrorKind::NotFound);
    assert!(
        restarted
            .ignore_in_run(&f.ctx, started.id, &path, &id)
            .is_ok()
    );
}

#[test]
fn forme_json_du_run_et_des_statuts() {
    let mut run = RunView {
        id: Uuid::nil(),
        number: 3,
        folder: "D".into(),
        environment: "Recette".into(),
        concurrency: 8,
        started_at: 10,
        finished_at: Some(4_110),
        finished: true,
        cancelled: false,
        items: vec![RunItem {
            path: "D/a.yml".into(),
            name: "a".into(),
            method: Method::Post,
            status: ItemStatus::Failed,
            http_status: Some(201),
            duration_ms: Some(88),
            slow: false,
            assertions: vec![AssertionResult {
                id: "x".into(),
                target: "body.amount".into(),
                passed: false,
                message: Some("attendu number, reçu \"129.90\"".into()),
                actual: Some("\"129.90\"".into()),
                ignored: false,
            }],
            error: None,
            test: Some("D".into()),
            step: Some(1),
            extracted: Vec::new(),
            flow: Default::default(),
        }],
        contract: None,
        revision: 0,
        groups: Vec::new(),
        tests: Vec::new(),
        ends: Vec::new(),
    };
    run.touch();
    let json = serde_json::to_value(&run).unwrap();
    assert_eq!(json["number"], 3);
    assert_eq!(json["concurrency"], 8);
    assert_eq!(json["finishedAt"], 4_110);
    assert_eq!(json["revision"], 1);
    assert_eq!(
        json["groups"],
        serde_json::json!([{ "name": "D", "path": "D", "passed": 0, "failed": 1, "total": 1 }])
    );
    assert_eq!(
        json["tests"],
        serde_json::json!([{
            "path": "D", "name": "D", "status": "failed", "steps": 1, "passed": 0, "failedStep": 1,
            "failure": {
                "stepNumber": 1,
                "step": "a",
                "cause": "body.amount — attendu number, reçu \"129.90\""
            }
        }])
    );
    assert_eq!(json["items"][0]["test"], "D");
    assert_eq!(json["items"][0]["step"], 1);
    assert_eq!(
        json["items"][0]["assertions"][0],
        serde_json::json!({
            "id": "x",
            "target": "body.amount",
            "passed": false,
            "message": "attendu number, reçu \"129.90\"",
            "actual": "\"129.90\"",
            "ignored": false
        })
    );
}

// Tests et étapes (docs/plan-mvp-e-tests-etapes.md).

use crate::request::model::{Body, BodyKind, Extraction, Operator, Origin, Scalar};

fn step(f: &Fixture, test: &str, name: &str, seq: f64, edit: impl FnOnce(&mut Request)) -> String {
    let path = tree::create_request(&f.ctx.root, test, Some(name)).unwrap();
    let full = tree::resolve(&f.ctx.root, &path).unwrap();
    let mut request = file::read(&full).unwrap();
    request.seq = Some(seq);
    request.assertions.clear();
    edit(&mut request);
    file::write(&full, &request).unwrap();
    path
}

fn status_is(code: i64) -> Assertion {
    Assertion {
        id: "s".into(),
        target: "status".into(),
        operator: Operator::Equals,
        value: Some(Scalar::Int(code)),
        origin: Origin::Manual,
        enabled: true,
    }
}

/// Critère du lot : trois étapes, la valeur extraite de l'étape 1 sert à
/// l'étape 3 ; un échec à l'étape 2 arrête le test.
#[tokio::test]
async fn lot_e_un_test_passe_la_valeur_extraite_et_s_arrete_au_premier_echec() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/clients"))
        .respond_with(ResponseTemplate::new(201).set_body_string(r#"{"id":"cus_7"}"#))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/clients/cus_7"))
        .respond_with(ResponseTemplate::new(200).set_body_string("{}"))
        .mount(&server)
        .await;
    Mock::given(method("DELETE"))
        .and(path("/clients/cus_7"))
        .respond_with(ResponseTemplate::new(204))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let test = tree::create_folder(&f.ctx.root, "", "Créer puis lire").unwrap();
    let first = step(&f, &test, "Créer", 1.0, |r| {
        r.method = Method::Post;
        r.url = "{{baseUrl}}/clients".into();
        r.extractions.push(Extraction {
            name: "client.id".into(),
            source: "body.id".into(),
            scope: crate::request::model::ExtractionScope::Runtime,
            enabled: true,
        });
        r.assertions.push(status_is(201));
    });
    let second = step(&f, &test, "Lire", 2.0, |r| {
        r.url = "{{baseUrl}}/clients/{{client.id}}".into();
        r.assertions.push(status_is(200));
    });
    let third = step(&f, &test, "Supprimer", 3.0, |r| {
        r.method = Method::Delete;
        r.url = "{{baseUrl}}/clients/{{client.id}}".into();
        r.assertions.push(status_is(204));
    });

    let run = f
        .bench
        .start_run(&f.ctx, &test, "Local", None, false)
        .unwrap();
    assert_eq!(run.tests.len(), 1);
    assert_eq!(run.tests[0].status, ItemStatus::Pending);
    let run = wait(&f.bench, run.id).await;
    let summary: Vec<(&str, ItemStatus, Option<usize>)> = run
        .items
        .iter()
        .map(|i| (i.path.as_str(), i.status, i.step))
        .collect();
    assert_eq!(
        summary,
        [
            (first.as_str(), ItemStatus::Passed, Some(1)),
            (second.as_str(), ItemStatus::Passed, Some(2)),
            (third.as_str(), ItemStatus::Passed, Some(3)),
        ]
    );
    assert_eq!(run.items[0].extracted[0].value.as_deref(), Some("cus_7"));
    assert_eq!(run.tests[0].status, ItemStatus::Passed);
    assert_eq!((run.tests[0].passed, run.tests[0].steps), (3, 3));
    // Les valeurs du run restent pour les envois de la session (R6).
    assert_eq!(f.bench.runtime_variables(f.ctx.id)["client.id"], "cus_7");

    // L'étape 2 échoue : l'étape 3 n'est pas jouée et garde son statut (R3).
    let full = tree::resolve(&f.ctx.root, &second).unwrap();
    let mut request = file::read(&full).unwrap();
    request.assertions = vec![status_is(418)];
    file::write(&full, &request).unwrap();
    let run = f.bench.start_run(&f.ctx, "", "Local", None, false).unwrap();
    let run = wait(&f.bench, run.id).await;
    let statuses: Vec<ItemStatus> = run.items.iter().map(|i| i.status).collect();
    assert_eq!(
        statuses,
        [ItemStatus::Passed, ItemStatus::Failed, ItemStatus::Skipped]
    );
    assert_eq!(run.tests[0].status, ItemStatus::Failed);
    assert_eq!(run.tests[0].failed_step, Some(2));
    assert_eq!(run.groups[0].total, 3);
    assert_eq!((run.groups[0].passed, run.groups[0].failed), (1, 1));
    let book = f.bench.statuses(&f.ctx);
    assert!(
        book[&third].passed,
        "le statut de l'étape non jouée ne change pas"
    );
    assert!(!book[&second].passed);

    // Relancer les échecs rejoue le test entier (TE5).
    let retry = f.bench.retry_failures(&f.ctx, run.id, false).unwrap();
    assert_eq!(retry.items.len(), 3);
}

#[tokio::test]
async fn lot_e_les_tests_d_un_dossier_ont_chacun_leur_verdict() {
    let server = MockServer::start().await;
    Mock::given(path("/ok"))
        .respond_with(ResponseTemplate::new(200))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let shelf = tree::create_folder(&f.ctx.root, "", "Clients").unwrap();
    let good = tree::create_folder(&f.ctx.root, &shelf, "Bon").unwrap();
    let bad = tree::create_folder(&f.ctx.root, &shelf, "Mauvais").unwrap();
    step(&f, &good, "a", 1.0, |r| r.url = "{{baseUrl}}/ok".into());
    step(&f, &bad, "b", 1.0, |r| r.url = "{{baseUrl}}/absente".into());
    step(&f, &bad, "c", 2.0, |r| r.url = "{{baseUrl}}/ok".into());
    let run = f
        .bench
        .start_run(&f.ctx, &shelf, "Local", None, false)
        .unwrap();
    let run = wait(&f.bench, run.id).await;
    let verdicts: Vec<(&str, ItemStatus)> = run
        .tests
        .iter()
        .map(|t| (t.name.as_str(), t.status))
        .collect();
    assert_eq!(
        verdicts,
        [("Bon", ItemStatus::Passed), ("Mauvais", ItemStatus::Failed)]
    );
    assert_eq!(run.items[2].status, ItemStatus::Skipped);
}

#[tokio::test]
async fn lot_e_un_envoi_seul_extrait_tire_et_montre_ce_qui_est_parti() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(
            ResponseTemplate::new(201)
                .insert_header("Location", "/commandes/9")
                .set_body_string(r#"{"id":9}"#),
        )
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let mut request = Request::new("Créer");
    request.method = Method::Post;
    request.url = "{{baseUrl}}/commandes".into();
    request.body = Body::raw(BodyKind::Json, r#"{"ref": "{{$randomUUID}}"}"#);
    request.extractions = vec![
        Extraction {
            name: "commande".into(),
            source: "headers.Location".into(),
            scope: crate::request::model::ExtractionScope::Runtime,
            enabled: true,
        },
        Extraction {
            name: "ref".into(),
            source: "request.body.ref".into(),
            scope: crate::request::model::ExtractionScope::Runtime,
            enabled: true,
        },
    ];
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    let sent = outcome.sent.unwrap();
    assert_eq!(sent.method, "POST");
    assert!(sent.url.ends_with("/commandes"));
    assert_eq!(sent.drawn.len(), 1);
    assert_eq!(sent.drawn[0].source.as_deref(), Some("request.body.ref"));
    assert_eq!(sent.used[0].name, "baseUrl");
    assert_eq!(sent.used[0].source, UsedSource::Environment);
    assert_eq!(sent.environment, "Local");
    assert_eq!(sent.extracted[0].value.as_deref(), Some("/commandes/9"));
    assert_eq!(sent.extracted[1].value.as_ref(), Some(&sent.drawn[0].value));

    // La valeur extraite sert à l'envoi suivant, et y est signalée (R6).
    Mock::given(method("GET"))
        .and(path("/commandes/9"))
        .respond_with(ResponseTemplate::new(200))
        .mount(&server)
        .await;
    let mut next = Request::new("Lire");
    next.url = "{{baseUrl}}{{commande}}".into();
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", next, false)
        .await
        .unwrap();
    assert_eq!(outcome.response.status, 200);
    let used = outcome.sent.unwrap().used;
    assert!(
        used.iter()
            .any(|u| u.name == "commande" && u.source == UsedSource::Extracted)
    );
}

#[test]
fn lot_e_unites_et_verdicts() {
    let item = |path: &str, test: Option<&str>, status| RunItem {
        path: path.into(),
        name: path.into(),
        method: Method::Get,
        status,
        http_status: None,
        duration_ms: None,
        slow: false,
        assertions: Vec::new(),
        error: None,
        test: test.map(str::to_owned),
        step: None,
        extracted: Vec::new(),
        flow: Default::default(),
    };
    let items = [
        item("libre.yml", None, ItemStatus::Passed),
        item("t/a.yml", Some("t"), ItemStatus::Passed),
        item("t/b.yml", Some("t"), ItemStatus::Running),
        item("u/a.yml", Some("u"), ItemStatus::Pending),
        item("autre.yml", None, ItemStatus::Pending),
    ];
    assert_eq!(run_units(&items), [vec![0], vec![1, 2], vec![3], vec![4]]);
    let tests = run_tests(&items);
    assert_eq!(tests[0].status, ItemStatus::Running);
    assert_eq!(tests[1].status, ItemStatus::Pending);
    assert_eq!(tests[0].failed_step, None);
    assert_eq!(tests[0].failure, None);
}

/// `docs/plan-recette-courte.md`, R4 : le run dit pourquoi un test est en échec, dès qu'il l'est.
#[test]
fn re7_le_run_dit_pourquoi_un_test_echoue() {
    let item = |test: &str, name: &str, status, step, error: Option<&str>| RunItem {
        path: format!("{test}/{name}.yml"),
        name: name.to_owned(),
        method: Method::Get,
        status,
        http_status: None,
        duration_ms: None,
        slow: false,
        assertions: Vec::new(),
        error: error.map(str::to_owned),
        test: Some(test.to_owned()),
        step: Some(step),
        extracted: Vec::new(),
        flow: Default::default(),
    };
    let check =
        |target: &str, ignored, message: Option<&str>, actual: Option<&str>| AssertionResult {
            id: target.to_owned(),
            target: target.to_owned(),
            passed: false,
            ignored,
            actual: actual.map(str::to_owned),
            message: message.map(str::to_owned),
        };
    let mut wrong = item("t", "Lire", ItemStatus::Failed, 2, None);
    wrong.assertions = vec![
        check("status", true, Some("404 reçu"), None),
        check("body.total", false, None, Some("49.90")),
        check("body.id", false, Some("absent"), None),
    ];
    let long = format!("{}\nseconde ligne", "x".repeat(MAX_CAUSE + 1));
    let items = [
        item("t", "Créer", ItemStatus::Passed, 1, None),
        wrong,
        item("t", "Payer", ItemStatus::Running, 3, None),
        item("u", "Appeler", ItemStatus::Error, 1, Some(&long)),
        item("v", "Suivre", ItemStatus::Skipped, 1, None),
        item("w", "Valider", ItemStatus::Passed, 1, None),
    ];
    let ends = [
        TestEnd {
            test: "v".to_owned(),
            passed: false,
            reason: Some("Avant en échec".to_owned()),
            failed_step: None,
        },
        TestEnd {
            test: "w".to_owned(),
            passed: true,
            reason: None,
            failed_step: None,
        },
    ];
    let tests = run_tests_with(&items, &ends);
    let failure = |path: &str| {
        tests
            .iter()
            .find(|t| t.path == path)
            .and_then(|t| t.failure.clone())
    };
    // Encore en cours (« Continuer après un échec »), le test dit déjà sa première étape en échec ;
    // une assertion ignorée n'est pas une cause.
    assert_eq!(
        failure("t"),
        Some(TestFailure {
            step_number: Some(2),
            step: Some("Lire".to_owned()),
            cause: "body.total — reçu 49.90".to_owned(),
        })
    );
    // Une erreur ne garde que sa première ligne, coupée.
    let cut = failure("u").unwrap();
    assert_eq!(cut.cause.chars().count(), MAX_CAUSE);
    assert!(cut.cause.ends_with('…'), "{}", cut.cause);
    // Aucune étape n'est en cause : ce qui a empêché le test.
    assert_eq!(
        failure("v"),
        Some(TestFailure {
            step_number: None,
            step: None,
            cause: "Avant en échec".to_owned(),
        })
    );
    assert_eq!(failure("w"), None);
}

/// AM35 (3.4-b) : un envoi par OAuth 2 dit, dans « Envoyé », le serveur de jetons et quand le
/// jeton gardé a été obtenu ; jamais la valeur du jeton.
#[tokio::test]
async fn am35_envoye_dit_le_jeton_oauth2_sans_sa_valeur() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/oauth/token"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_string(r#"{"access_token":"jeton-secret","expires_in":3600}"#),
        )
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/orders"))
        .respond_with(ResponseTemplate::new(200))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let path = add_request(&f, "", "Commandes", "{{baseUrl}}/orders", Method::Get);
    let full = tree::resolve(&f.ctx.root, &path).unwrap();
    let mut request = file::read(&full).unwrap();
    request.auth.kind = crate::request::model::AuthKind::OAuth2;
    request.auth.oauth2.access_token_url = "{{baseUrl}}/oauth/token".into();
    request.auth.oauth2.client_id = "boutique".into();
    request.auth.oauth2.client_secret = "s3cr3t".into();
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    let sent = outcome.sent.unwrap();
    let token = sent.oauth2.as_ref().unwrap();
    assert_eq!(token.token_url, format!("{}/oauth/token", server.uri()));
    assert!(
        token
            .status
            .as_ref()
            .is_some_and(|s| s.expires_at.is_some())
    );
    assert!(
        !serde_json::to_string(&sent)
            .unwrap()
            .contains("jeton-secret")
    );
}

/// AM44 (4.2-b bis) : une extraction de portée « l'environnement » garde sa valeur en variable
/// locale (poste) de l'environnement de l'envoi, déclarée au besoin ; « le test » ne touche pas
/// l'environnement. Au run comme à l'envoi.
#[tokio::test]
async fn am44_portee_environnement_garde_la_valeur_en_variable_locale() {
    use crate::request::model::ExtractionScope;
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/token"))
        .respond_with(
            ResponseTemplate::new(200).set_body_string(r#"{"access":"jeton-42","id":"x"}"#),
        )
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let mut request = Request::new("Jeton");
    request.method = Method::Post;
    request.url = "{{baseUrl}}/token".into();
    request.extractions = vec![
        Extraction {
            name: "jeton".into(),
            source: "body.access".into(),
            scope: ExtractionScope::Environment,
            enabled: true,
        },
        Extraction {
            name: "seul.test".into(),
            source: "body.id".into(),
            scope: ExtractionScope::Runtime,
            enabled: true,
        },
    ];
    f.bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request.clone(), false)
        .await
        .unwrap();
    let env = &f.bench.environments(&f.ctx).environments[0];
    assert_eq!(
        env.environment.locals,
        ["jeton"],
        "seule la portée environnement est déclarée"
    );
    let local = env.local_vars.iter().find(|v| v.name == "jeton").unwrap();
    assert_eq!(local.value.as_deref(), Some("jeton-42"));
    assert!(!local.secret);
    // Jamais dans le projet : seul le nom est déclaré dans le fichier de l'environnement.
    let file = std::fs::read_to_string(f.ctx.root.join("environments/local.yml")).unwrap();
    assert!(!file.contains("jeton-42"), "{file}");

    // Au run : la valeur suivante remplace la précédente.
    Mock::given(method("POST"))
        .and(path("/token2"))
        .respond_with(ResponseTemplate::new(200).set_body_string(r#"{"access":"jeton-43"}"#))
        .mount(&server)
        .await;
    request.url = "{{baseUrl}}/token2".into();
    let saved = tree::create_request(&f.ctx.root, "", Some("Jeton")).unwrap();
    file::write(&tree::resolve(&f.ctx.root, &saved).unwrap(), &request).unwrap();
    // Le run du projet : la requête enregistrée est sa seule ligne.
    let run = f.bench.start_run(&f.ctx, "", "Local", None, false).unwrap();
    let run = wait(&f.bench, run.id).await;
    assert_eq!(run.items[0].path, saved);
    let env = &f.bench.environments(&f.ctx).environments[0];
    assert_eq!(
        env.local_vars
            .iter()
            .find(|v| v.name == "jeton")
            .unwrap()
            .value
            .as_deref(),
        Some("jeton-43")
    );
}

/// AM43 (3.3-a, Q8) : « Utilisation » d'un environnement, le dernier run fait dessus.
#[tokio::test]
async fn am43_utilisation_dernier_run_de_chaque_environnement() {
    let server = MockServer::start().await;
    Mock::given(path("/ok"))
        .respond_with(ResponseTemplate::new(200))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    assert!(f.bench.environment_usage(&f.ctx).is_empty());
    let saved = tree::create_request(&f.ctx.root, "", Some("Santé")).unwrap();
    let mut request = Request::new("Santé");
    request.url = "{{baseUrl}}/ok".into();
    file::write(&tree::resolve(&f.ctx.root, &saved).unwrap(), &request).unwrap();
    for _ in 0..2 {
        let run = f.bench.start_run(&f.ctx, "", "Local", None, false).unwrap();
        wait(&f.bench, run.id).await;
    }
    let usage = f.bench.environment_usage(&f.ctx);
    assert_eq!(usage.len(), 1);
    assert_eq!(
        (
            usage[0].environment.as_str(),
            usage[0].number,
            usage[0].folder.as_str()
        ),
        ("Local", 2, "")
    );
}

/// E7 (5.1-i) : un échec réseau garde la requête préparée, secrets masqués et origine de chaque
/// variable, pour l'onglet « Envoyé » du résultat.
#[tokio::test]
async fn e7_un_echec_reseau_garde_ce_qui_etait_pret_a_partir() {
    let f = fixture();
    // Port 1 : rien n'écoute, la connexion est refusée.
    set_base_url(&f, "http://127.0.0.1:1");
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.locals = vec!["token".into()];
    f.bench
        .save_environment(&f.ctx, &env, Some("Local"))
        .unwrap();
    f.bench
        .set_local(&f.ctx, "Local", "token", "s3cr3t-jeton", true)
        .unwrap();
    let mut request = Request::new("Créer");
    request.method = Method::Post;
    request.url = "{{baseUrl}}/commandes".into();
    request.headers = vec![crate::request::model::Pair::new(
        "Authorization",
        "Bearer {{token}}",
    )];
    request.body = Body::raw(BodyKind::Json, r#"{"jeton": "{{token}}"}"#);

    let error = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap_err();

    let failure = error.failure.expect("échec réseau classé");
    let sent = failure.sent.expect("requête préparée gardée");
    assert_eq!(sent.method, "POST");
    assert_eq!(sent.url, "http://127.0.0.1:1/commandes");
    assert_eq!(sent.environment, "Local");
    let json = serde_json::to_string(&sent).unwrap();
    assert!(!json.contains("s3cr3t-jeton"), "{json}");
    let token = sent.used.iter().find(|u| u.name == "token").unwrap();
    assert_eq!(token.source, UsedSource::Local);
    let base = sent.used.iter().find(|u| u.name == "baseUrl").unwrap();
    assert_eq!(base.source, UsedSource::Environment);
}

// V3 lot B : envoi de fichiers (docs/plan-v3.md, R3, R4).

#[tokio::test]
async fn v3_fi4_multipart_envoye_avec_le_fichier_du_projet() {
    use crate::request::model::{Body, BodyKind, BodyVariant, FormPart};
    use wiremock::matchers::{body_string_contains, header_regex};
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/documents"))
        .and(header_regex(
            "content-type",
            "^multipart/form-data; boundary=----arnod",
        ))
        .and(body_string_contains("name=\"titre\"\r\n\r\nFacture mars"))
        .and(body_string_contains(
            "filename=\"facture.pdf\"\r\nContent-Type: application/pdf",
        ))
        .and(body_string_contains("%PDF-contenu"))
        .respond_with(ResponseTemplate::new(201))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    std::fs::create_dir_all(f.ctx.root.join("fichiers")).unwrap();
    std::fs::write(f.ctx.root.join("fichiers/facture.pdf"), b"%PDF-contenu").unwrap();
    let mut request = Request::new("Déposer");
    request.method = Method::Post;
    request.url = "{{baseUrl}}/documents".into();
    request.body = Body {
        kind: BodyKind::Multipart,
        variants: vec![BodyVariant {
            parts: vec![
                FormPart::text("titre", "Facture mars"),
                FormPart::file("piece", "fichiers/facture.pdf"),
            ],
            ..BodyVariant::default()
        }],
        ..Body::default()
    };
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    assert_eq!(
        outcome.response.status, 201,
        "le serveur a reçu le multipart"
    );
    let shown = outcome.sent.unwrap().body.unwrap();
    assert!(shown.contains("[12 o]"), "{shown}");
    assert!(!shown.contains("%PDF-contenu"));
}

#[tokio::test]
async fn v3_r3_fichier_absent_rien_n_est_envoye() {
    use crate::request::model::{Body, BodyKind, BodyVariant};
    let server = MockServer::start().await;
    Mock::given(path("/x"))
        .respond_with(ResponseTemplate::new(200))
        .expect(0)
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let mut request = Request::new("Charger");
    request.method = Method::Put;
    request.url = "{{baseUrl}}/x".into();
    request.body = Body {
        kind: BodyKind::File,
        variants: vec![BodyVariant {
            file: "fichiers/absent.csv".into(),
            ..BodyVariant::default()
        }],
        ..Body::default()
    };
    let error = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap_err();
    assert!(error.message.contains("fichiers/absent.csv"));
}

/// R9 : un chemin de fichier tiré d'une variable secrète ne paraît jamais dans l'erreur.
#[tokio::test]
async fn v3_r3_fichier_absent_chemin_secret_masque() {
    use crate::request::model::{Body, BodyKind, BodyVariant};
    let f = fixture();
    set_base_url(&f, "http://127.0.0.1:9");
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.locals = vec!["dossierSecret".into()];
    f.bench
        .save_environment(&f.ctx, &env, Some("Local"))
        .unwrap();
    f.bench
        .set_local(&f.ctx, "Local", "dossierSecret", "cache-testeur", true)
        .unwrap();
    let mut request = Request::new("Charger");
    request.method = Method::Put;
    request.url = "{{baseUrl}}/x".into();
    request.body = Body {
        kind: BodyKind::File,
        variants: vec![BodyVariant {
            file: "{{dossierSecret}}/absent.csv".into(),
            ..BodyVariant::default()
        }],
        ..Body::default()
    };
    let error = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap_err();
    assert!(
        !error.message.contains("cache-testeur"),
        "{}",
        error.message
    );
    assert!(error.message.contains("absent.csv"), "{}", error.message);
}

#[tokio::test]
async fn v3_fi4_corps_fichier_envoye_tel_quel() {
    use crate::request::model::{Body, BodyKind, BodyVariant};
    use wiremock::matchers::{body_bytes, header};
    let server = MockServer::start().await;
    Mock::given(method("PUT"))
        .and(header("content-type", "text/csv"))
        .and(body_bytes(b"a;b\n1;2\n".to_vec()))
        .respond_with(ResponseTemplate::new(204))
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    std::fs::write(f.ctx.root.join("donnees.csv"), b"a;b\n1;2\n").unwrap();
    let mut request = Request::new("Charger");
    request.method = Method::Put;
    request.url = "{{baseUrl}}/x".into();
    request.body = Body {
        kind: BodyKind::File,
        variants: vec![BodyVariant {
            file: "donnees.csv".into(),
            ..BodyVariant::default()
        }],
        ..Body::default()
    };
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    assert_eq!(outcome.response.status, 204);
    assert_eq!(
        outcome.sent.unwrap().body.as_deref(),
        Some("[donnees.csv · 8 o]")
    );
}

/// Le type d'un corps `file` se déduit du chemin résolu : `{{piece}}` qui vaut `donnees.csv`
/// part en `text/csv`.
#[tokio::test]
async fn v3_fi4_type_deduit_du_chemin_resolu() {
    use crate::request::model::{Body, BodyKind, BodyVariant};
    use wiremock::matchers::header;
    let server = MockServer::start().await;
    Mock::given(method("PUT"))
        .and(header("content-type", "text/csv"))
        .respond_with(ResponseTemplate::new(204))
        .mount(&server)
        .await;
    let f = fixture();
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.variables = vec![
        Variable {
            name: "baseUrl".into(),
            value: server.uri(),
        },
        Variable {
            name: "piece".into(),
            value: "donnees.csv".into(),
        },
    ];
    f.bench
        .save_environment(&f.ctx, &env, Some("Local"))
        .unwrap();
    std::fs::write(f.ctx.root.join("donnees.csv"), b"a;b\n").unwrap();
    let mut request = Request::new("Charger");
    request.method = Method::Put;
    request.url = "{{baseUrl}}/x".into();
    request.body = Body {
        kind: BodyKind::File,
        variants: vec![BodyVariant {
            file: "{{piece}}".into(),
            ..BodyVariant::default()
        }],
        ..Body::default()
    };
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    assert_eq!(outcome.response.status, 204);
}

#[tokio::test]
async fn v3_gq4_graphql_envoye_en_json() {
    use crate::request::model::GraphqlBody;
    use wiremock::matchers::{body_json, header};
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/graphql"))
        .and(header("content-type", "application/json"))
        .and(body_json(serde_json::json!({
            "query": "query($id: ID!) { order(id: $id) { status } }",
            "variables": { "id": "42" }
        })))
        .respond_with(
            ResponseTemplate::new(200).set_body_string(r#"{"data":{"order":{"status":"OK"}}}"#),
        )
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let mut request = Request::graphql("Commande");
    request.graphql = GraphqlBody {
        query: "query($id: ID!) { order(id: $id) { status } }".to_owned(),
        variables: "{ \"id\": \"42\" }".to_owned(),
    };
    let outcome = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap();
    assert_eq!(outcome.response.status, 200);
    assert!(
        outcome.assertions.iter().all(|a| a.passed),
        "pas d'erreurs : {:?}",
        outcome.assertions
    );
}

#[tokio::test]
async fn v3_r5_variables_invalides_rien_n_est_envoye() {
    use crate::request::model::GraphqlBody;
    let server = MockServer::start().await;
    Mock::given(path("/graphql"))
        .respond_with(ResponseTemplate::new(200))
        .expect(0)
        .mount(&server)
        .await;
    let f = fixture();
    set_base_url(&f, &server.uri());
    let mut request = Request::graphql("Commande");
    request.graphql = GraphqlBody {
        query: "{ a }".to_owned(),
        variables: "[1, 2]".to_owned(),
    };
    let error = f
        .bench
        .send(&f.ctx, Uuid::new_v4(), "Local", request, false)
        .await
        .unwrap_err();
    assert!(error.message.contains("variables"), "{}", error.message);
}
