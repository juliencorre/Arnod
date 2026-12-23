//! PA3 (`docs/plan-accueil-du-projet.md`, R2, R3) : test créé d'après une saisie, secrets au
//! coffre, et rien qui reste d'un échec.

use std::path::Path;
use std::sync::Arc;

use uuid::Uuid;

use super::*;
use crate::environment::Variable;
use crate::error::CommandErrorKind;
use crate::request::file;
use crate::request::model::AuthKind;
use crate::secrets::{MemorySecretStore, SecretStore};
use crate::tree;

const CURL: &str = "curl https://api.boutique.test/orders/42 -H 'Authorization: Bearer eyJ.abc' \
                    -H 'X-Canal: web' --compressed";

struct Fixture {
    _dir: tempfile::TempDir,
    ctx: ProjectCtx,
}

fn fixture() -> Fixture {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("projet");
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join("opencollection.yml"),
        "opencollection: 1.0.0\ninfo:\n  name: Boutique\n",
    )
    .unwrap();
    environment::init(&root).unwrap();
    Fixture {
        ctx: ProjectCtx {
            id: Uuid::new_v4(),
            root,
            data_dir: dir.path().join("data"),
        },
        _dir: dir,
    }
}

/// Texte de chaque fichier sous `dir`, par chemin relatif.
fn files(dir: &Path) -> BTreeMap<String, String> {
    let mut found = BTreeMap::new();
    if dir.is_dir() {
        tree::batch::walk(dir, &mut |path, is_dir| {
            if !is_dir {
                let name = path.strip_prefix(dir).unwrap_or(path);
                let text = std::fs::read_to_string(path).unwrap_or_default();
                found.insert(name.to_string_lossy().into_owned(), text);
            }
            Ok(true)
        })
        .unwrap();
    }
    found
}

#[test]
fn pa3_un_test_d_une_etape_a_la_racine_du_referentiel() {
    let f = fixture();
    let bench = Workbench::new(Arc::new(MemorySecretStore::default()));
    let first = bench
        .create_from_text(&f.ctx, "POST https://api.boutique.test/orders", "Local")
        .unwrap();
    assert_eq!(first.folder, "POST orders");
    assert_eq!(first.step, "POST orders/post-orders.yml");
    assert!(first.secrets.is_empty() && first.ignored.is_empty());
    let nodes = tree::read(&f.ctx.root).unwrap();
    assert!(matches!(
        &nodes[0],
        tree::TreeNode::Folder { test: true, .. }
    ));
    // Collée deux fois : un second test, jamais un nom refusé.
    let second = bench
        .create_from_text(&f.ctx, "POST https://api.boutique.test/orders", "Local")
        .unwrap();
    assert_eq!(second.folder, "POST orders 2");
}

#[test]
fn r3_le_jeton_d_une_commande_curl_va_au_coffre_jamais_dans_le_projet() {
    let f = fixture();
    let store = Arc::new(MemorySecretStore::default());
    let bench = Workbench::new(store.clone());
    let created = bench.create_from_text(&f.ctx, CURL, "Local").unwrap();
    assert_eq!(
        (
            created.secrets[0].name.as_str(),
            created.secrets[0].header.as_str()
        ),
        ("token", "Authorization")
    );
    assert_eq!(created.ignored[0].option, "--compressed");
    assert_eq!(
        store
            .get(&secret_key(&f.ctx, "Local", "token"))
            .unwrap()
            .as_deref(),
        Some("eyJ.abc")
    );
    assert_eq!(environment::list(&f.ctx.root)[0].locals, ["token"]);
    let request = file::read(&f.ctx.root.join(&created.step)).unwrap();
    assert_eq!(request.headers[0].value, "Bearer {{token}}");
    for dir in [&f.ctx.root, &f.ctx.data_dir] {
        for (name, text) in files(dir) {
            assert!(!text.contains("eyJ.abc"), "jeton en clair dans {name}");
        }
    }
    // La même commande : la variable est reprise, rien de plus à ranger.
    let again = bench.create_from_text(&f.ctx, CURL, "Local").unwrap();
    assert!(again.secrets.is_empty());
    assert_eq!(environment::list(&f.ctx.root)[0].locals, ["token"]);
}

/// R3 : une variable d'une autre valeur garde la sienne, qu'elle soit partagée, au coffre, de la
/// collection ou de la session.
#[test]
fn r3_un_nom_deja_pris_n_est_jamais_ecrase() {
    // Au coffre.
    let f = fixture();
    let store = Arc::new(MemorySecretStore::default());
    let bench = Workbench::new(store.clone());
    bench.create_from_text(&f.ctx, CURL, "Local").unwrap();
    let other = CURL.replace("eyJ.abc", "eyJ.xyz");
    let created = bench.create_from_text(&f.ctx, &other, "Local").unwrap();
    assert_eq!(created.secrets[0].name, "token2");
    let kept = |name: &str| store.get(&secret_key(&f.ctx, "Local", name)).unwrap();
    assert_eq!(kept("token").as_deref(), Some("eyJ.abc"));
    assert_eq!(kept("token2").as_deref(), Some("eyJ.xyz"));

    // Partagée.
    let f = fixture();
    let bench = Workbench::new(Arc::new(MemorySecretStore::default()));
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.variables.push(Variable {
        name: "token".into(),
        value: "demo".into(),
    });
    bench.save_environment(&f.ctx, &env, Some("Local")).unwrap();
    let created = bench.create_from_text(&f.ctx, CURL, "Local").unwrap();
    assert_eq!(created.secrets[0].name, "token2");
    let after = environment::list(&f.ctx.root).remove(0);
    assert_eq!(after.variables, env.variables);

    // De la collection.
    let f = fixture();
    let bench = Workbench::new(Arc::new(MemorySecretStore::default()));
    std::fs::write(
        f.ctx.root.join("opencollection.yml"),
        "opencollection: 1.0.0\ninfo:\n  name: Boutique\nrequest:\n  variables:\n    - name: \
         token\n      value: demo\n",
    )
    .unwrap();
    let created = bench.create_from_text(&f.ctx, CURL, "Local").unwrap();
    assert_eq!(created.secrets[0].name, "token2");

    // De la session, même avec la valeur collée : elle s'en ira avec la session.
    let f = fixture();
    let bench = Workbench::new(Arc::new(MemorySecretStore::default()));
    bench.keep_runtime(
        f.ctx.id,
        &BTreeMap::from([("token".to_owned(), "eyJ.abc".to_owned())]),
    );
    let created = bench.create_from_text(&f.ctx, CURL, "Local").unwrap();
    assert_eq!(created.secrets[0].name, "token2");
}

/// Une variable locale déclarée par l'équipe, sans valeur sur ce poste, reçoit celle qu'on colle.
#[test]
fn r3_une_variable_declaree_sans_valeur_recoit_le_secret() {
    let f = fixture();
    let store = Arc::new(MemorySecretStore::default());
    let bench = Workbench::new(store.clone());
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.locals = vec!["token".into()];
    bench.save_environment(&f.ctx, &env, Some("Local")).unwrap();
    let created = bench.create_from_text(&f.ctx, CURL, "Local").unwrap();
    assert_eq!(created.secrets[0].name, "token");
    assert_eq!(environment::list(&f.ctx.root)[0].locals, ["token"]);
    let (variables, _) = bench.variables(&f.ctx, "Local").unwrap();
    assert_eq!(variables.values["token"], "eyJ.abc");
    assert!(variables.secrets.contains("token"));
}

/// L'authentification du projet est héritée (S13), sauf si la commande porte la sienne : les deux
/// partiraient.
#[test]
fn pa3_l_authentification_n_est_jamais_envoyee_en_double() {
    let f = fixture();
    let bench = Workbench::new(Arc::new(MemorySecretStore::default()));
    let mut env = environment::list(&f.ctx.root).remove(0);
    env.variables = vec![Variable {
        name: "baseUrl".into(),
        value: "https://api.boutique.test".into(),
    }];
    bench.save_environment(&f.ctx, &env, Some("Local")).unwrap();
    let kind = |text: &str| {
        let created = bench.create_from_text(&f.ctx, text, "Local").unwrap();
        file::read(&f.ctx.root.join(created.step))
            .unwrap()
            .auth
            .kind
    };
    assert_eq!(kind("https://api.boutique.test/orders"), AuthKind::Inherit);
    assert_eq!(kind("{{baseUrl}}/orders"), AuthKind::Inherit);
    assert_eq!(kind("https://ailleurs.test/orders"), AuthKind::None);
    assert_eq!(kind(CURL), AuthKind::None);
    let key = "curl https://api.boutique.test/orders -H 'X-Api-Key: k1'";
    assert_eq!(kind(key), AuthKind::None);
}

/// Coffre qui accepte `room` valeurs, puis refuse.
struct FullStore {
    inner: MemorySecretStore,
    room: std::sync::atomic::AtomicUsize,
}

impl SecretStore for FullStore {
    fn get(&self, key: &str) -> Result<Option<String>, CommandError> {
        self.inner.get(key)
    }

    fn set(&self, key: &str, value: &str) -> Result<(), CommandError> {
        use std::sync::atomic::Ordering::SeqCst;
        self.room
            .fetch_update(SeqCst, SeqCst, |room| room.checked_sub(1))
            .map_err(|_| {
                CommandError::new(CommandErrorKind::SecretStore, "Le coffre est indisponible.")
            })?;
        self.inner.set(key, value)
    }

    fn delete(&self, key: &str) -> Result<(), CommandError> {
        self.inner.delete(key)
    }
}

fn full_store(room: usize) -> Arc<FullStore> {
    Arc::new(FullStore {
        inner: MemorySecretStore::default(),
        room: room.into(),
    })
}

/// R2, R3 : le coffre refuse le premier secret ou le second, rien n'est créé ni gardé.
#[test]
fn r3_un_coffre_qui_refuse_ne_laisse_rien() {
    let two = format!("{CURL} -H 'X-Api-Key: k1'");
    for room in [0, 1] {
        let f = fixture();
        let before = (files(&f.ctx.root), files(&f.ctx.data_dir));
        let store = full_store(room);
        let bench = Workbench::new(store.clone());
        let error = bench.create_from_text(&f.ctx, &two, "Local").unwrap_err();
        assert_eq!(error.kind, CommandErrorKind::SecretStore);
        assert_eq!(
            error.message,
            "Le coffre est indisponible. Le test n'est pas créé."
        );
        assert_eq!(
            (files(&f.ctx.root), files(&f.ctx.data_dir)),
            before,
            "{room}"
        );
        assert!(!f.ctx.root.join("GET orders 42").exists());
        for name in ["token", "xApiKey"] {
            assert_eq!(store.get(&secret_key(&f.ctx, "Local", name)).unwrap(), None);
        }
    }
}

/// R3 : reprendre des secrets rangés remet le coffre, l'environnement et le poste comme avant, même
/// quand la variable avait une valeur ou que le fichier de l'environnement a changé de nom.
#[test]
fn r3_reprendre_des_secrets_remet_tout_comme_avant() {
    let f = fixture();
    let store = Arc::new(MemorySecretStore::default());
    let bench = Workbench::new(store.clone());
    let dir = f.ctx.root.join("environments");
    std::fs::rename(dir.join("local.yml"), dir.join("poste.yml")).unwrap();
    let secrets = |value: &str, names: &[&str]| -> BTreeMap<String, String> {
        names
            .iter()
            .map(|name| ((*name).to_owned(), value.to_owned()))
            .collect()
    };
    let before = files(&f.ctx.root);
    let kept = bench
        .put_secrets(&f.ctx, "Local", &secrets("v1", &["token"]))
        .unwrap();
    assert!(
        dir.join("local.yml").exists(),
        "le fichier suit son environnement"
    );
    bench.take_back(&f.ctx, &kept);
    assert_eq!(files(&f.ctx.root), before);
    assert_eq!(
        store.get(&secret_key(&f.ctx, "Local", "token")).unwrap(),
        None
    );
    assert_eq!(local::load(&f.ctx.data_dir, f.ctx.id), LocalData::default());

    // Une valeur déjà rangée retrouve la sienne.
    bench
        .keep_secrets(&f.ctx, "Local", &secrets("v1", &["token"]))
        .unwrap();
    let before = (files(&f.ctx.root), files(&f.ctx.data_dir));
    let kept = bench
        .put_secrets(&f.ctx, "Local", &secrets("v2", &["cle", "token"]))
        .unwrap();
    bench.take_back(&f.ctx, &kept);
    assert_eq!((files(&f.ctx.root), files(&f.ctx.data_dir)), before);
    let (variables, _) = bench.variables(&f.ctx, "Local").unwrap();
    assert_eq!(variables.values["token"], "v1");
    assert!(!variables.values.contains_key("cle"));
}

/// R2 : une saisie refusée ne laisse rien, ni dans le projet ni sur le poste.
#[test]
fn r2_une_saisie_refusee_n_ecrit_rien() {
    let f = fixture();
    let bench = Workbench::new(full_store(0));
    let before = (files(&f.ctx.root), files(&f.ctx.data_dir));
    for text in ["bonjour", "", "curl 'https://api.boutique.test"] {
        let error = bench.create_from_text(&f.ctx, text, "Local").unwrap_err();
        assert_eq!(error.kind, CommandErrorKind::InvalidRequest);
    }
    assert_eq!((files(&f.ctx.root), files(&f.ctx.data_dir)), before);
}
