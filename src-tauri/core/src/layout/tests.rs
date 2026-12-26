//! Tests des zones et fenêtres, regroupés par règle (Z1 à Z8) et cas d'usage.

use uuid::Uuid;

use super::windows::{
    ActiveRequest, Bounds, MAIN, MAX_SIDEBAR_WIDTH, WindowKind, WindowState, Windows, WindowsFile,
};
use super::*;
use crate::error::CommandErrorKind;

fn request(name: &str) -> Content {
    Content::Request {
        project_id: Uuid::from_u128(1),
        path: format!("{name}.yml"),
    }
}

/// Disposition d'une zone avec ces requêtes ouvertes ; renvoie aussi les onglets.
fn layout_with(names: &[&str]) -> (Layout, Vec<Uuid>) {
    let mut layout = Layout::single(Vec::new());
    let tabs = names
        .iter()
        .map(|name| layout.open(request(name), None).unwrap())
        .collect();
    (layout, tabs)
}

fn names(layout: &Layout) -> Vec<Vec<String>> {
    layout
        .zones()
        .iter()
        .map(|zone| {
            zone.tabs
                .iter()
                .map(|tab| match &tab.content {
                    Content::Home { .. } => "accueil".to_owned(),
                    Content::Request { path, .. } => path.trim_end_matches(".yml").to_owned(),
                    Content::Run { .. } => "run".to_owned(),
                    Content::Contract { path, .. } => format!("contrat:{path}"),
                    Content::Result => "résultat".to_owned(),
                    Content::ImportReport { .. } => "rapport".to_owned(),
                    Content::Environments { .. } => "environnements".to_owned(),
                    Content::Mock { name, .. } => format!("mock:{name}"),
                    Content::Product { product, .. } => format!("produit:{product}"),
                    Content::Requirements { folder, .. } => format!("exigences:{folder}"),
                    Content::Requirement { id, .. } => {
                        format!("exigence:{}", id.as_deref().unwrap_or_default())
                    }
                    Content::Validation { version, .. } => format!("validation:{version}"),
                    Content::Campaign { id, .. } => format!("campagne:{id}"),
                    Content::TestPlan { id, .. } => {
                        format!("plan:{}", id.as_deref().unwrap_or_default())
                    }
                    Content::Anomalies { version, .. } => {
                        format!("anomalies:{}", version.as_deref().unwrap_or_default())
                    }
                    Content::Anomaly { id, .. } => format!("anomalie:{id}"),
                    Content::Pv { number, .. } => format!("pv:{number}"),
                    Content::Dashboard { .. } => "tableau-de-bord".to_owned(),
                    Content::Review { .. } => "a-revoir".to_owned(),
                    Content::Agent { title, .. } => format!("agent {title}"),
                    Content::Security { contract, .. } => format!("sécurité {contract}"),
                    Content::Load { test, .. } => format!("charge {test}"),
                    Content::Test { path, .. } => format!("test:{path}"),
                    Content::Folder { path, .. } => format!("dossier:{path}"),
                })
                .collect()
        })
        .collect()
}

fn first_zone(layout: &Layout) -> Uuid {
    layout.zones()[0].id
}

fn kind<T: std::fmt::Debug>(result: Result<T, crate::error::CommandError>) -> CommandErrorKind {
    result.unwrap_err().kind
}

// F1, Z3 - onglets

#[test]
fn f1_ouvrir_ajoute_un_onglet_actif_dans_la_zone_active() {
    let (layout, tabs) = layout_with(&["lister", "creer"]);

    assert_eq!(names(&layout), [["lister", "creer"]]);
    assert_eq!(layout.zones()[0].active_tab, Some(tabs[1]));
}

#[test]
fn z3_un_contenu_deja_ouvert_est_seulement_active() {
    let (mut layout, tabs) = layout_with(&["lister", "creer"]);

    let again = layout.open(request("lister"), None).unwrap();

    assert_eq!(again, tabs[0]);
    assert_eq!(names(&layout), [["lister", "creer"]]);
    assert_eq!(layout.zones()[0].active_tab, Some(tabs[0]));
}

#[test]
fn f1_fermer_active_l_onglet_voisin() {
    let (mut layout, tabs) = layout_with(&["a", "b", "c"]);
    layout.activate(first_zone(&layout), tabs[1]).unwrap();

    layout.close(tabs[1]).unwrap();

    assert_eq!(names(&layout), [["a", "c"]]);
    assert_eq!(layout.zones()[0].active_tab, Some(tabs[2]));
    assert_eq!(kind(layout.close(tabs[1])), CommandErrorKind::NotFound);
}

// F2, F3, Z1, Z2 - diviser

#[test]
fn f2_diviser_a_droite_puis_en_dessous() {
    let (mut layout, tabs) = layout_with(&["a", "b", "c"]);
    let left = first_zone(&layout);

    let right = layout.split(left, tabs[2], Side::Right).unwrap();
    layout.split(right, tabs[1], Side::Bottom).unwrap();

    assert_eq!(names(&layout), vec![vec!["a"], vec!["c"], vec!["b"]]);
    let Node::Split { axis, second, .. } = &layout.root else {
        panic!("séparation attendue");
    };
    assert_eq!(*axis, Axis::Row);
    assert!(matches!(
        second.as_ref(),
        Node::Split {
            axis: Axis::Column,
            ..
        }
    ));
    assert_eq!(layout.active_zone, layout.zones()[2].id);
}

#[test]
fn z1_au_plus_quatre_zones() {
    let (mut layout, tabs) = layout_with(&["a", "b", "c", "d", "e"]);
    let zone = first_zone(&layout);
    for tab in &tabs[1..4] {
        layout.split(zone, *tab, Side::Right).unwrap();
    }

    let error = layout.split(zone, tabs[4], Side::Bottom).unwrap_err();

    assert_eq!(error.kind, CommandErrorKind::InvalidRequest);
    assert!(error.message.starts_with("Au plus 4 zones par fenêtre"));
    assert_eq!(layout.zones().len(), 4);
}

#[test]
fn f2_le_seul_onglet_d_une_zone_ne_divise_pas_sa_propre_zone() {
    let (mut layout, tabs) = layout_with(&["a"]);

    let error = layout
        .split(first_zone(&layout), tabs[0], Side::Right)
        .unwrap_err();

    assert_eq!(error.kind, CommandErrorKind::InvalidRequest);
    assert_eq!(layout.zones().len(), 1);
}

#[test]
fn z2_une_zone_videe_disparait_et_sa_voisine_prend_la_place() {
    let (mut layout, tabs) = layout_with(&["a", "b"]);
    let left = first_zone(&layout);
    let right = layout.split(left, tabs[1], Side::Right).unwrap();

    layout.close(tabs[1]).unwrap();

    assert!(matches!(layout.root, Node::Zone(_)));
    assert_eq!(names(&layout), [["a"]]);
    assert_eq!(layout.active_zone, left);
    assert_eq!(kind(layout.zone(right)), CommandErrorKind::NotFound);
}

#[test]
fn z2_la_derniere_zone_reste_vide() {
    let (mut layout, tabs) = layout_with(&["a"]);

    layout.close(tabs[0]).unwrap();

    assert_eq!(layout.zones().len(), 1);
    assert!(layout.zones()[0].tabs.is_empty());
    assert_eq!(layout.zones()[0].active_tab, None);
}

#[test]
fn f3_deplacer_un_onglet_vers_une_autre_zone_ou_dans_la_sienne() {
    let (mut layout, tabs) = layout_with(&["a", "b", "c"]);
    let left = first_zone(&layout);
    let right = layout.split(left, tabs[2], Side::Right).unwrap();

    layout.move_tab(tabs[0], right, Some(0)).unwrap();
    assert_eq!(names(&layout), vec![vec!["b"], vec!["a", "c"]]);

    layout.move_tab(tabs[0], right, None).unwrap();
    assert_eq!(names(&layout), vec![vec!["b"], vec!["c", "a"]]);

    // Le dernier onglet de gauche part : la zone de gauche disparaît (Z2).
    layout.move_tab(tabs[1], right, None).unwrap();
    assert_eq!(names(&layout), vec![vec!["c", "a", "b"]]);
}

// F4, Z4 - séparations

#[test]
fn z4_la_proportion_reste_entre_10_et_90_pour_cent() {
    let (mut layout, tabs) = layout_with(&["a", "b"]);
    layout
        .split(first_zone(&layout), tabs[1], Side::Right)
        .unwrap();
    let Node::Split { id, .. } = layout.root else {
        panic!("séparation attendue");
    };
    let ratio = |layout: &Layout| match layout.root {
        Node::Split { ratio, .. } => ratio,
        Node::Zone(_) => f64::NAN,
    };

    layout.resize(id, 0.7).unwrap();
    assert!((ratio(&layout) - 0.7).abs() < f64::EPSILON);
    layout.resize(id, 0.01).unwrap();
    assert!((ratio(&layout) - MIN_RATIO).abs() < f64::EPSILON);
    layout.resize(id, 2.0).unwrap();
    assert!((ratio(&layout) - MAX_RATIO).abs() < f64::EPSILON);
    layout.resize(id, f64::NAN).unwrap();
    assert!((ratio(&layout) - 0.5).abs() < f64::EPSILON);
    assert_eq!(
        kind(layout.resize(Uuid::new_v4(), 0.5)),
        CommandErrorKind::NotFound
    );
}

// F6 - place du résultat

#[test]
fn f6_place_du_resultat_par_zone() {
    let (mut layout, _) = layout_with(&["a"]);
    let zone = first_zone(&layout);
    assert_eq!(layout.zones()[0].placement, Placement::Auto);

    layout.set_placement(zone, Placement::Below).unwrap();

    assert_eq!(layout.zones()[0].placement, Placement::Below);
}

// F7 - dispositions

#[test]
fn f7_dispositions_gardent_les_onglets() {
    let (mut layout, tabs) = layout_with(&["a", "b", "c"]);
    let zone = first_zone(&layout);
    layout.split(zone, tabs[1], Side::Right).unwrap();
    layout.split(zone, tabs[2], Side::Bottom).unwrap();
    assert_eq!(names(&layout), vec![vec!["a"], vec!["c"], vec!["b"]]);

    layout.apply_preset(Preset::Four);
    assert_eq!(layout.zones().len(), 4);
    let mut all: Vec<String> = names(&layout).concat();
    all.sort();
    assert_eq!(all, ["a", "b", "c"]);

    layout.apply_preset(Preset::One);
    assert_eq!(layout.zones().len(), 1);
    assert_eq!(names(&layout)[0].len(), 3);

    layout.apply_preset(Preset::TwoRows);
    assert!(matches!(
        layout.root,
        Node::Split {
            axis: Axis::Column,
            ..
        }
    ));
    assert_eq!(names(&layout), vec![vec!["a", "c", "b"], vec![]]);
}

#[test]
fn format_json_d_une_disposition() {
    let zone = Zone {
        id: Uuid::from_u128(2),
        tabs: vec![Tab {
            id: Uuid::from_u128(3),
            content: Content::Run {
                project_id: Uuid::from_u128(1),
            },
            preview: true,
            step: None,
        }],
        active_tab: Some(Uuid::from_u128(3)),
        placement: Placement::Right,
        recent: vec![Uuid::from_u128(3)],
    };
    let layout = Layout {
        active_zone: zone.id,
        root: Node::Zone(zone),
    };
    let id = |n: u128| Uuid::from_u128(n).to_string();

    assert_eq!(
        serde_json::to_value(&layout).unwrap(),
        serde_json::json!({
            "root": {
                "kind": "zone",
                "id": id(2),
                "tabs": [{
                    "id": id(3),
                    "content": { "kind": "run", "projectId": id(1) },
                    "preview": true
                }],
                "activeTab": id(3),
                "placement": "right",
                "recent": [id(3)]
            },
            "activeZone": id(2)
        })
    );
}

// Résultat détachable : docs/plan-resultat-detachable.md (D1 à D6, R1 à R4)

fn active(name: &str) -> Option<ActiveRequest> {
    Some(ActiveRequest {
        project_id: Uuid::from_u128(1),
        path: format!("{name}.yml"),
    })
}

#[test]
fn d1_le_resultat_s_ouvre_dans_sa_fenetre_qui_ne_prend_pas_la_selection() {
    let mut windows = Windows::default();
    windows
        .layout_mut(MAIN)
        .unwrap()
        .open(request("a"), None)
        .unwrap();

    let label = windows.detach_result(None);

    assert_eq!(tab_names(&windows, &label), [["résultat"]]);
    let window = windows.get(&label).unwrap();
    assert_eq!(window.kind, WindowKind::Content);
    assert!(!window.follow);
    // R2 : la sélection de la barre latérale va dans la principale.
    windows.focus(&label);
    assert_eq!(
        windows.open_selection(request("b"), false, None).unwrap(),
        MAIN
    );
    assert_eq!(tab_names(&windows, MAIN), [["a", "b"]]);
}

#[test]
fn r1_un_seul_resultat_le_redemander_renvoie_sa_fenetre() {
    let mut windows = Windows::default();
    let first = windows.detach_result(None);

    let again = windows.detach_result(None);

    assert_eq!(first, again);
    assert_eq!(windows.labels().len(), 2);
    assert_eq!(
        windows.result_window().map(|w| w.label.clone()),
        Some(first)
    );
}

#[test]
fn d2_la_requete_active_suit_la_derniere_fenetre_utilisee() {
    let mut windows = Windows::default();
    assert_eq!(windows.active_request(), None);
    let layout = windows.layout_mut(MAIN).unwrap();
    layout.open(request("a"), None).unwrap();
    let b = layout.open(request("b"), None).unwrap();
    assert_eq!(windows.active_request(), active("b"));

    let content = windows.detach_tab(MAIN, b, None).unwrap();
    assert_eq!(windows.active_request(), active("b"));
    windows.focus(MAIN);
    assert_eq!(windows.active_request(), active("a"));

    // Le focus de la fenêtre de résultat ne change pas la requête active.
    let result = windows.detach_result(None);
    windows.focus(&result);
    assert_eq!(windows.active_request(), active("a"));
    windows.focus(&content);
    assert_eq!(windows.active_request(), active("b"));
}

#[test]
fn d2_une_fenetre_sans_requete_active_est_passee() {
    let mut windows = Windows::default();
    let layout = windows.layout_mut(MAIN).unwrap();
    layout.open(request("a"), None).unwrap();
    layout
        .open(
            Content::Run {
                project_id: Uuid::from_u128(1),
            },
            None,
        )
        .unwrap();

    assert_eq!(windows.active_request(), None);

    let run_tab = windows.get(MAIN).unwrap().layout.as_ref().unwrap().tabs()[1].id;
    let label = windows.detach_tab(MAIN, run_tab, None).unwrap();
    windows.focus(&label);
    assert_eq!(windows.active_request(), active("a"));
}

#[test]
fn d2_le_resultat_dans_une_zone_laisse_active_la_requete_de_l_autre_zone() {
    let mut windows = Windows::default();
    let layout = windows.layout_mut(MAIN).unwrap();
    layout.open(request("a"), None).unwrap();
    let result = layout.open(Content::Result, None).unwrap();
    let zone = first_zone(layout);
    layout.split(zone, result, Side::Right).unwrap();

    assert_eq!(windows.active_request(), active("a"));
}

#[test]
fn r4_rattacher_le_resultat_le_ferme_sans_rien_deplacer() {
    let mut windows = Windows::default();
    windows
        .layout_mut(MAIN)
        .unwrap()
        .open(request("a"), None)
        .unwrap();
    let label = windows.detach_result(None);

    windows.reattach(&label).unwrap();

    assert_eq!(windows.labels(), [MAIN]);
    assert_eq!(tab_names(&windows, MAIN), [["a"]]);
    assert!(windows.result_window().is_none());
}

#[test]
fn d6_la_fenetre_de_resultat_est_restauree_et_ignoree_par_les_projets_oublies() {
    let mut windows = Windows::default();
    windows
        .layout_mut(MAIN)
        .unwrap()
        .open(request("a"), None)
        .unwrap();
    let label = windows.detach_result(None);
    let json = serde_json::to_string(&windows.to_file()).unwrap();
    assert!(json.contains(r#"{"kind":"result"}"#));

    let mut restored = Windows::from_file(serde_json::from_str::<WindowsFile>(&json).unwrap());
    assert_eq!(tab_names(&restored, &label), [["résultat"]]);

    assert!(restored.retain_projects(&[]));
    assert_eq!(restored.labels(), [MAIN.to_owned(), label.clone()]);
    assert_eq!(tab_names(&restored, &label), [["résultat"]]);
}

// Fenêtres : F8 à F13, Z5 à Z8

fn main_layout(windows: &mut Windows) -> &mut Layout {
    windows.layout_mut(MAIN).unwrap()
}

fn tab_names(windows: &Windows, label: &str) -> Vec<Vec<String>> {
    names(windows.get(label).unwrap().layout.as_ref().unwrap())
}

#[test]
fn f8_une_zone_devient_une_fenetre_de_contenu() {
    let mut windows = Windows::default();
    let layout = main_layout(&mut windows);
    let a = layout.open(request("a"), None).unwrap();
    let b = layout.open(request("b"), None).unwrap();
    let left = first_zone(layout);
    let right = layout.split(left, b, Side::Right).unwrap();
    let bounds = Bounds {
        x: 1920,
        y: 40,
        width: 900,
        height: 700,
    };

    let label = windows.detach_zone(MAIN, right, Some(bounds)).unwrap();

    assert!(label.starts_with("fenetre-"));
    assert_eq!(tab_names(&windows, MAIN), [["a"]]);
    assert_eq!(tab_names(&windows, &label), [["b"]]);
    let detached = windows.get(&label).unwrap();
    assert_eq!(detached.kind, WindowKind::Content);
    assert!(detached.follow);
    assert_eq!(detached.bounds, Some(bounds));
    let _ = a;
}

#[test]
fn f8_detacher_la_seule_zone_laisse_une_zone_vide() {
    let mut windows = Windows::default();
    main_layout(&mut windows).open(request("a"), None).unwrap();
    let zone = first_zone(main_layout(&mut windows));

    let label = windows.detach_zone(MAIN, zone, None).unwrap();

    assert_eq!(tab_names(&windows, MAIN), [Vec::<String>::new()]);
    assert_eq!(tab_names(&windows, &label), [["a"]]);
    // Une zone vide ne se détache pas.
    assert_eq!(
        kind(windows.detach_zone(MAIN, zone, None)),
        CommandErrorKind::InvalidRequest
    );
}

#[test]
fn f8_un_onglet_seul_en_fenetre_puis_fenetre_videe_fermee() {
    let mut windows = Windows::default();
    let tab = main_layout(&mut windows).open(request("a"), None).unwrap();

    let label = windows.detach_tab(MAIN, tab, None).unwrap();
    assert_eq!(tab_names(&windows, &label), [["a"]]);

    let moved = windows.get(&label).unwrap().layout.as_ref().unwrap().tabs()[0].id;
    windows.close_tab(&label, moved).unwrap();

    assert_eq!(windows.labels(), [MAIN]);
}

#[test]
fn f3_deplacer_un_onglet_vers_une_autre_fenetre() {
    let mut windows = Windows::default();
    let layout = main_layout(&mut windows);
    let a = layout.open(request("a"), None).unwrap();
    let b = layout.open(request("b"), None).unwrap();
    let label = windows.detach_tab(MAIN, b, None).unwrap();

    windows.move_tab(MAIN, a, &label, None, None).unwrap();
    assert_eq!(tab_names(&windows, &label), [["b", "a"]]);

    // Retour : la fenêtre de contenu vidée se ferme.
    for tab in [a, b] {
        windows.move_tab(&label, tab, MAIN, None, None).unwrap();
    }
    assert_eq!(windows.labels(), [MAIN]);
    assert_eq!(tab_names(&windows, MAIN), [["a", "b"]]);
}

#[test]
fn z5_la_selection_va_a_la_derniere_fenetre_qui_la_suit() {
    let mut windows = Windows::default();
    let layout = main_layout(&mut windows);
    let a = layout.open(request("a"), None).unwrap();
    let b = layout.open(request("b"), None).unwrap();
    let pinned = windows.detach_tab(MAIN, a, None).unwrap();
    let following = windows.detach_tab(MAIN, b, None).unwrap();
    windows.set_follow(&pinned, false).unwrap();
    let sidebar = windows.detach_sidebar(None);

    windows.focus(&following);
    windows.focus(&pinned);
    windows.focus(&sidebar);
    assert_eq!(windows.selection_target(), following);
    assert_eq!(windows.followers(), 2);

    let target = windows.open_selection(request("c"), false, None).unwrap();
    assert_eq!(target, following);
    assert_eq!(tab_names(&windows, &following), [["b", "c"]]);
    assert_eq!(tab_names(&windows, &pinned), [["a"]]);

    windows.focus(MAIN);
    assert_eq!(
        windows.open_selection(request("d"), false, None).unwrap(),
        MAIN
    );
    assert_eq!(
        kind(windows.set_follow(MAIN, false)),
        CommandErrorKind::InvalidRequest
    );
}

#[test]
fn f9_la_barre_laterale_detachee_puis_rattachee() {
    let mut windows = Windows::default();

    let label = windows.detach_sidebar(None);
    assert!(windows.get(MAIN).unwrap().sidebar_detached);
    assert_eq!(windows.get(&label).unwrap().kind, WindowKind::Sidebar);
    assert_eq!(
        windows.detach_sidebar(None),
        label,
        "une seule barre détachée"
    );
    assert_eq!(
        kind(windows.layout_mut(&label)),
        CommandErrorKind::InvalidRequest
    );

    windows.reattach(&label).unwrap();

    assert!(!windows.get(MAIN).unwrap().sidebar_detached);
    assert_eq!(windows.labels(), [MAIN]);
}

#[test]
fn z6_rattacher_ramene_les_onglets_dans_la_zone_active_sans_doublon() {
    let mut windows = Windows::default();
    let layout = main_layout(&mut windows);
    layout.open(request("a"), None).unwrap();
    let b = layout.open(request("b"), None).unwrap();
    let label = windows.detach_tab(MAIN, b, None).unwrap();
    windows
        .layout_mut(&label)
        .unwrap()
        .open(request("c"), None)
        .unwrap();
    // « a » est aussi ouvert dans la fenêtre détachée.
    windows
        .layout_mut(&label)
        .unwrap()
        .open(request("a"), None)
        .unwrap();

    windows.reattach(&label).unwrap();

    assert_eq!(windows.labels(), [MAIN]);
    assert_eq!(tab_names(&windows, MAIN), [["a", "b", "c"]]);
    assert_eq!(
        kind(windows.reattach(MAIN)),
        CommandErrorKind::InvalidRequest
    );
    assert_eq!(
        kind(windows.reattach("fenetre-inconnue")),
        CommandErrorKind::NotFound
    );
}

#[test]
fn f12_rattacher_toutes_les_fenetres() {
    let mut windows = Windows::default();
    let layout = main_layout(&mut windows);
    let a = layout.open(request("a"), None).unwrap();
    let b = layout.open(request("b"), None).unwrap();
    windows.detach_tab(MAIN, a, None).unwrap();
    windows.detach_tab(MAIN, b, None).unwrap();
    windows.detach_sidebar(None);

    windows.reattach_all().unwrap();

    assert_eq!(windows.labels(), [MAIN]);
    assert!(!windows.get(MAIN).unwrap().sidebar_detached);
    assert_eq!(tab_names(&windows, MAIN), [["a", "b"]]);
}

#[test]
fn f5_largeur_de_la_barre_laterale_bornee() {
    let mut windows = Windows::default();

    windows.set_sidebar_width(10_000);

    assert_eq!(windows.get(MAIN).unwrap().sidebar_width, MAX_SIDEBAR_WIDTH);
}

#[test]
fn oublier_un_projet_ferme_ses_onglets_partout() {
    let mut windows = Windows::default();
    let layout = main_layout(&mut windows);
    let a = layout.open(request("a"), None).unwrap();
    layout
        .open(
            Content::Run {
                project_id: Uuid::from_u128(9),
            },
            None,
        )
        .unwrap();
    windows.detach_tab(MAIN, a, None).unwrap();

    windows.forget_project(Uuid::from_u128(1));

    assert_eq!(windows.labels(), [MAIN]);
    assert_eq!(tab_names(&windows, MAIN), [["run"]]);
}

#[test]
fn f11_garder_les_onglets_des_seuls_projets_connus() {
    let mut windows = Windows::default();
    main_layout(&mut windows).open(request("a"), None).unwrap();
    assert!(!windows.retain_projects(&[Uuid::from_u128(1)]));

    assert!(windows.retain_projects(&[]));

    assert!(main_layout(&mut windows).tabs().is_empty());
}

#[test]
fn f11_renommer_ou_supprimer_un_chemin_met_les_onglets_a_jour_partout() {
    let mut windows = Windows::default();
    let project = Uuid::from_u128(1);
    let open = |windows: &mut Windows, path: &str| {
        main_layout(windows)
            .open(
                Content::Request {
                    project_id: project,
                    path: path.to_owned(),
                },
                None,
            )
            .unwrap()
    };
    open(&mut windows, "clients/lister.yml");
    let detached = open(&mut windows, "clients/v2/creer.yml");
    open(&mut windows, "clients-old/a.yml");
    let label = windows.detach_tab(MAIN, detached, None).unwrap();

    windows.rename_path(project, "clients", "comptes");

    assert_eq!(
        tab_names(&windows, MAIN),
        [["comptes/lister", "clients-old/a"]]
    );
    assert_eq!(tab_names(&windows, &label), [["comptes/v2/creer"]]);

    windows.close_path(project, "comptes/v2");
    assert_eq!(windows.labels(), [MAIN], "fenêtre vidée fermée");
    windows.close_path(project, "comptes/lister.yml");
    assert_eq!(tab_names(&windows, MAIN), [["clients-old/a"]]);
}

#[test]
fn c11_supprimer_un_contrat_ferme_ses_onglets() {
    let mut windows = Windows::default();
    let project = Uuid::from_u128(1);
    let contract = |path: &str| Content::Contract {
        project_id: project,
        path: path.to_owned(),
    };
    main_layout(&mut windows)
        .open(contract("contracts/petstore.yaml"), None)
        .unwrap();
    main_layout(&mut windows)
        .open(contract("contracts/commandes.json"), None)
        .unwrap();
    // Même contenu : une seule fois par fenêtre (Z3).
    main_layout(&mut windows)
        .open(contract("contracts/petstore.yaml"), None)
        .unwrap();
    assert_eq!(
        tab_names(&windows, MAIN),
        [[
            "contrat:contracts/petstore.yaml",
            "contrat:contracts/commandes.json"
        ]]
    );

    windows.close_path(project, "contracts/petstore.yaml");
    assert_eq!(
        tab_names(&windows, MAIN),
        [["contrat:contracts/commandes.json"]]
    );
}

#[test]
fn le_menu_fenetre_agit_sur_la_derniere_fenetre_a_zones() {
    let mut windows = Windows::default();
    let a = main_layout(&mut windows).open(request("a"), None).unwrap();
    let detached = windows.detach_tab(MAIN, a, None).unwrap();
    let sidebar = windows.detach_sidebar(None);

    windows.focus(&sidebar);
    assert_eq!(windows.last_with_layout(), detached);
    windows.focus(MAIN);
    assert_eq!(windows.last_with_layout(), MAIN);
}

#[test]
fn z8_aller_retour_par_le_fichier() {
    let mut windows = Windows::default();
    let b = main_layout(&mut windows).open(request("b"), None).unwrap();
    main_layout(&mut windows).open(request("a"), None).unwrap();
    windows.detach_tab(MAIN, b, None).unwrap();
    windows.detach_sidebar(None);
    windows.set_sidebar_width(320);

    let restored = Windows::from_file(windows.to_file());

    assert_eq!(restored.to_file(), windows.to_file());
}

#[test]
fn z8_fichier_incoherent_repare() {
    let content = WindowState {
        label: "fenetre-vide".to_owned(),
        kind: WindowKind::Content,
        layout: Some(Layout::single(Vec::new())),
        follow: true,
        sidebar_width: 260,
        sidebar_detached: false,
        bounds: None,
        sidebar_hidden: false,
    };
    let foreign = WindowState {
        label: "autre".to_owned(),
        kind: WindowKind::Sidebar,
        ..content.clone()
    };
    let mut main = Windows::default().to_file().windows.remove(0);
    main.sidebar_detached = true;

    let windows = Windows::from_file(WindowsFile {
        version: 1,
        windows: vec![content, foreign, main.clone(), main],
    });

    // Fenêtre de contenu vide et étiquette étrangère écartées, principale unique,
    // barre latérale réputée rattachée faute de sa fenêtre.
    assert_eq!(windows.labels(), [MAIN]);
    assert!(!windows.get(MAIN).unwrap().sidebar_detached);
    assert_eq!(
        Windows::from_file(WindowsFile {
            version: 1,
            windows: vec![]
        })
        .labels(),
        [MAIN]
    );
}

#[test]
fn unions_typescript_concordantes() {
    use crate::ts_contract::{serialized_name, union_members};
    use std::collections::BTreeSet;

    fn names<T: serde::Serialize>(values: impl IntoIterator<Item = T>) -> BTreeSet<String> {
        values.into_iter().map(serialized_name).collect()
    }

    assert_eq!(
        union_members("Placement"),
        names([Placement::Auto, Placement::Right, Placement::Below])
    );
    assert_eq!(union_members("Axis"), names([Axis::Row, Axis::Column]));
    assert_eq!(union_members("Side"), names([Side::Right, Side::Bottom]));
    assert_eq!(
        union_members("LayoutPreset"),
        names([
            Preset::One,
            Preset::TwoColumns,
            Preset::TwoRows,
            Preset::Three,
            Preset::Four
        ])
    );
    assert_eq!(
        union_members("WindowKind"),
        names([WindowKind::Main, WindowKind::Content, WindowKind::Sidebar])
    );
}

// Lot C - Import Bruno.
#[test]
fn rapport_d_import_forme_json_et_projet() {
    let project_id = Uuid::from_u128(7);
    let content = Content::ImportReport { project_id };
    assert_eq!(
        serde_json::to_value(&content).unwrap(),
        serde_json::json!({ "kind": "importReport", "projectId": project_id })
    );
    assert_eq!(content.project_id(), Some(project_id));
}

#[test]
fn lot_e_un_onglet_de_test_suit_renommage_et_suppression() {
    let project = Uuid::from_u128(9);
    let mut layout = Layout::single(Vec::new());
    layout
        .open(
            Content::Test {
                project_id: project,
                path: "Clients/Créer".into(),
            },
            None,
        )
        .unwrap();
    layout.rename_path(project, "Clients", "Comptes");
    assert_eq!(names(&layout), [["test:Comptes/Créer"]]);
    let json = serde_json::to_value(&layout.zones()[0].tabs[0].content).unwrap();
    assert_eq!(
        json,
        serde_json::json!({ "kind": "test", "projectId": project.to_string(), "path": "Comptes/Créer" })
    );
    layout.close_path(project, "Comptes");
    assert!(layout.zones()[0].tabs.is_empty());
}

// Lot F - Onglets et clavier : docs/plan-mvp-f-onglets-clavier.md (R1 à R8)

fn preview_of(layout: &Layout) -> Vec<bool> {
    layout.tabs().iter().map(|tab| tab.preview).collect()
}

#[test]
fn r1_un_apercu_remplace_l_apercu_de_la_zone_sur_place() {
    let (mut layout, _) = layout_with(&["a"]);
    let b = layout.open_tab(request("b"), None, true).unwrap();
    layout.open(request("c"), None).unwrap();

    let d = layout.open_tab(request("d"), None, true).unwrap();

    assert_ne!(b, d);
    assert_eq!(names(&layout), vec![vec!["a", "d", "c"]]);
    assert_eq!(preview_of(&layout), [false, true, false]);
    assert_eq!(layout.zones()[0].active_tab, Some(d));
    assert!(!layout.zones()[0].recent.contains(&b));
}

#[test]
fn r1_un_apercu_deja_ouvert_est_seulement_active() {
    let (mut layout, tabs) = layout_with(&["a", "b"]);

    let again = layout.open_tab(request("a"), None, true).unwrap();

    assert_eq!(again, tabs[0]);
    assert_eq!(names(&layout), vec![vec!["a", "b"]]);
    assert_eq!(preview_of(&layout), [false, false]);
}

#[test]
fn r2_un_seul_apercu_par_zone_apres_une_fusion() {
    let (mut layout, tabs) = layout_with(&["a", "b"]);
    layout
        .split(first_zone(&layout), tabs[1], Side::Right)
        .unwrap();
    let left = first_zone(&layout);
    let right = layout.zones()[1].id;
    layout.open_tab(request("c"), Some(left), true).unwrap();
    layout.open_tab(request("d"), Some(right), true).unwrap();
    assert_eq!(preview_of(&layout), [false, true, false, true]);

    layout.apply_preset(Preset::One);

    assert_eq!(preview_of(&layout).iter().filter(|p| **p).count(), 1);
}

#[test]
fn r3_double_clic_glisser_ou_modification_rendent_l_onglet_permanent() {
    let mut layout = Layout::single(Vec::new());
    let a = layout.open_tab(request("a"), None, true).unwrap();
    // Double-clic : le même contenu, ouvert sans aperçu.
    layout.open_tab(request("a"), None, false).unwrap();
    assert_eq!(preview_of(&layout), [false]);

    let b = layout.open_tab(request("b"), None, true).unwrap();
    layout.pin(b).unwrap();
    layout.open_tab(request("c"), None, true).unwrap();
    assert_eq!(names(&layout), vec![vec!["a", "b", "c"]]);
    assert_eq!(
        kind(layout.pin(Uuid::from_u128(99))),
        CommandErrorKind::NotFound
    );

    // Glisser : un onglet déplacé ou divisé devient permanent.
    let c = layout.tabs()[2].id;
    layout.split(first_zone(&layout), c, Side::Bottom).unwrap();
    assert_eq!(preview_of(&layout), [false, false, false]);
    let d = layout.open_tab(request("d"), None, true).unwrap();
    layout.move_tab(d, first_zone(&layout), None).unwrap();
    assert!(layout.tabs().iter().all(|tab| !tab.preview));
    assert_ne!(a, d);
}

#[test]
fn r3_un_onglet_detache_ou_rattache_devient_permanent() {
    let mut windows = Windows::default();
    windows
        .layout_mut(MAIN)
        .unwrap()
        .open(request("a"), None)
        .unwrap();
    let b = windows
        .layout_mut(MAIN)
        .unwrap()
        .open_tab(request("b"), None, true)
        .unwrap();

    let label = windows.detach_tab(MAIN, b, None).unwrap();

    let detached = windows.get(&label).unwrap().layout.as_ref().unwrap();
    assert!(!detached.tabs()[0].preview);
}

#[test]
fn r4_l_apercu_suit_la_selection_dans_la_fenetre_qui_la_suit() {
    let mut windows = Windows::default();
    windows.open_selection(request("a"), true, None).unwrap();
    windows.open_selection(request("b"), true, None).unwrap();

    let main = windows.get(MAIN).unwrap().layout.as_ref().unwrap();
    assert_eq!(names(main), vec![vec!["b"]]);
    assert_eq!(preview_of(main), [true]);
}

#[test]
fn r5_ordre_d_utilisation_de_la_zone() {
    let (mut layout, tabs) = layout_with(&["a", "b", "c"]);
    let zone = first_zone(&layout);
    assert_eq!(layout.zones()[0].recent, [tabs[2], tabs[1], tabs[0]]);

    layout.activate(zone, tabs[0]).unwrap();
    assert_eq!(layout.zones()[0].recent, [tabs[0], tabs[2], tabs[1]]);

    // Fermer l'onglet actif : le nouvel actif passe en tête, l'ordre reste complet.
    layout.close(tabs[0]).unwrap();
    let after = &layout.zones()[0];
    assert_eq!(after.recent.len(), 2);
    assert_eq!(after.recent.first().copied(), after.active_tab);
}

#[test]
fn r5_ordre_d_utilisation_repare_a_la_lecture() {
    let (mut layout, tabs) = layout_with(&["a", "b"]);
    if let Node::Zone(zone) = &mut layout.root {
        zone.recent = vec![Uuid::from_u128(42), tabs[1], tabs[1]];
        for tab in &mut zone.tabs {
            tab.preview = true;
        }
    }
    let mut file = Windows::default().to_file();
    file.windows[0].layout = Some(layout);

    let windows = Windows::from_file(file);

    let zone = windows.get(MAIN).unwrap().layout.as_ref().unwrap().zones()[0].clone();
    assert_eq!(zone.recent, [tabs[1], tabs[0]]);
    assert_eq!(zone.tabs.iter().filter(|t| t.preview).count(), 1);
}

#[test]
fn r6_fermer_les_autres_et_fermer_tout() {
    let mut windows = Windows::default();
    let tabs: Vec<Uuid> = ["a", "b", "c"]
        .iter()
        .map(|n| {
            windows
                .layout_mut(MAIN)
                .unwrap()
                .open(request(n), None)
                .unwrap()
        })
        .collect();

    windows.close_tabs(MAIN, &[tabs[0], tabs[2]]).unwrap();
    assert_eq!(
        names(windows.get(MAIN).unwrap().layout.as_ref().unwrap()),
        vec![vec!["b"]]
    );

    let error = windows.close_tabs(MAIN, &[tabs[1], Uuid::from_u128(7)]);
    assert_eq!(kind(error), CommandErrorKind::NotFound);

    // Fermer tout dans une fenêtre de contenu la ferme.
    let label = windows.detach_tab(MAIN, tabs[1], None).unwrap();
    windows.close_tabs(&label, &[tabs[1]]).unwrap();
    assert_eq!(windows.labels(), [MAIN]);
}

#[test]
fn r8_barre_laterale_masquee_gardee_par_la_fenetre_principale() {
    let mut windows = Windows::default();
    let a = windows
        .layout_mut(MAIN)
        .unwrap()
        .open(request("a"), None)
        .unwrap();
    let label = windows.detach_tab(MAIN, a, None).unwrap();

    windows.set_sidebar_hidden(MAIN, true).unwrap();
    assert_eq!(
        kind(windows.set_sidebar_hidden(&label, true)),
        CommandErrorKind::InvalidRequest
    );

    let restored = Windows::from_file(windows.to_file());
    assert!(restored.get(MAIN).unwrap().sidebar_hidden);
    let json = serde_json::to_value(restored.get(MAIN).unwrap()).unwrap();
    assert_eq!(json["sidebarHidden"], serde_json::json!(true));
    // Un fichier d'une version précédente : barre latérale affichée.
    let mut old = json;
    old.as_object_mut().unwrap().remove("sidebarHidden");
    let read: WindowState = serde_json::from_value(old).unwrap();
    assert!(!read.sidebar_hidden);
}

/// AM37 (4.1-a bis) : la vue d'un dossier est un contenu `folder` ; elle suit le renommage d'un
/// dossier parent et se ferme quand le dossier part à la corbeille.
#[test]
fn am37_la_vue_d_un_dossier_suit_renommage_et_suppression() {
    let project = Uuid::from_u128(9);
    let mut layout = Layout::single(Vec::new());
    layout
        .open(
            Content::Folder {
                project_id: project,
                path: "commandes/v2".into(),
            },
            None,
        )
        .unwrap();
    layout.rename_path(project, "commandes", "ventes");
    assert_eq!(names(&layout), [["dossier:ventes/v2"]]);
    let json = serde_json::to_value(&layout.zones()[0].tabs[0].content).unwrap();
    assert_eq!(
        json,
        serde_json::json!({ "kind": "folder", "projectId": project.to_string(), "path": "ventes/v2" })
    );
    layout.close_path(project, "ventes");
    assert!(layout.zones()[0].tabs.is_empty());
}

// Test sur une page : docs/plan-test-une-page.md (R1, R2)

const PROJECT: Uuid = Uuid::from_u128(1);

fn test_content(path: &str) -> Content {
    Content::Test {
        project_id: PROJECT,
        path: path.into(),
    }
}

fn step_content(path: &str) -> Content {
    Content::Request {
        project_id: PROJECT,
        path: path.into(),
    }
}

fn request_step(path: &str) -> ShownStep {
    ShownStep::Request { path: path.into() }
}

fn other_step(id: &str) -> ShownStep {
    ShownStep::Other { id: id.into() }
}

fn step_of(layout: &Layout, tab: Uuid) -> Option<ShownStep> {
    layout
        .tabs()
        .into_iter()
        .find(|t| t.id == tab)
        .unwrap()
        .step
        .clone()
}

fn active_tab(layout: &Layout) -> Option<Uuid> {
    layout.zone(layout.active_zone).unwrap().active_tab
}

#[test]
fn r1_l_onglet_d_un_test_retient_l_etape_montree() {
    let mut layout = Layout::single(Vec::new());
    let test = layout.open(test_content("Clients/Créer"), None).unwrap();
    assert_eq!(step_of(&layout, test), None);
    let json = |layout: &Layout| serde_json::to_value(&layout.zones()[0].tabs[0]).unwrap();
    assert!(json(&layout).get("step").is_none());

    layout
        .show_step(test, Some(request_step("Clients/Créer/2.yml")))
        .unwrap();
    assert_eq!(
        json(&layout)["step"],
        serde_json::json!({ "kind": "request", "path": "Clients/Créer/2.yml" })
    );
    layout.show_step(test, Some(other_step("c1"))).unwrap();
    assert_eq!(
        json(&layout)["step"],
        serde_json::json!({ "kind": "other", "id": "c1" })
    );
    layout.show_step(test, None).unwrap();
    assert_eq!(step_of(&layout, test), None);
}

#[test]
fn r1_une_etape_n_est_montree_que_par_l_onglet_de_son_test() {
    let mut layout = Layout::single(Vec::new());
    let test = layout.open(test_content("Clients/Créer"), None).unwrap();
    let free = layout.open(step_content("Libre.yml"), None).unwrap();
    for path in ["Clients/Lire/1.yml", "Clients/Créer/a/1.yml", "1.yml"] {
        assert_eq!(
            kind(layout.show_step(test, Some(request_step(path)))),
            CommandErrorKind::InvalidRequest,
            "{path}"
        );
    }
    for step in [None, Some(other_step("c1"))] {
        assert_eq!(
            kind(layout.show_step(free, step)),
            CommandErrorKind::InvalidRequest
        );
    }
    assert_eq!(
        kind(layout.show_step(Uuid::from_u128(99), None)),
        CommandErrorKind::NotFound
    );
    assert_eq!(step_of(&layout, test), None);
}

/// `docs/plan-recette-courte.md`, RE12 : la ligne choisie dans une campagne, les exigences ou les
/// anomalies appartient à leur onglet, comme l'étape d'un test.
#[test]
fn re12_une_page_de_la_recette_retient_la_ligne_choisie() {
    let pages = [
        Content::Campaign {
            project_id: PROJECT,
            version: "boutique-v3".into(),
            id: "complete".into(),
        },
        Content::Requirements {
            project_id: PROJECT,
            folder: String::new(),
        },
        Content::Anomalies {
            project_id: PROJECT,
            version: None,
            environment: None,
        },
    ];
    for page in pages {
        let mut layout = Layout::single(Vec::new());
        let tab = layout.open(page.clone(), None).unwrap();
        layout.show_step(tab, Some(other_step("EX-1"))).unwrap();
        assert_eq!(step_of(&layout, tab), Some(other_step("EX-1")));
        // Rouverte, la page garde sa ligne ; relue de `windows.json` aussi.
        layout.open(page.clone(), None).unwrap();
        let kept: Layout = serde_json::from_value(serde_json::to_value(&layout).unwrap()).unwrap();
        assert_eq!(step_of(&kept, tab), Some(other_step("EX-1")), "{page:?}");
        // Elle n'a pas de requête à montrer.
        assert_eq!(
            kind(layout.show_step(tab, Some(request_step("a/1.yml")))),
            CommandErrorKind::InvalidRequest
        );
        layout.show_step(tab, None).unwrap();
        assert_eq!(step_of(&layout, tab), None);
    }
}

#[test]
fn r1_l_etape_montree_suit_renommages_et_deplacements_puis_s_oublie() {
    let mut layout = Layout::single(Vec::new());
    let test = layout.open(test_content("Clients/Créer"), None).unwrap();
    layout
        .show_step(test, Some(request_step("Clients/Créer/2.yml")))
        .unwrap();

    // La requête renommée, puis un dossier au-dessus du test.
    layout.rename_path(PROJECT, "Clients/Créer/2.yml", "Clients/Créer/lire.yml");
    layout.rename_path(PROJECT, "Clients", "Comptes");
    assert_eq!(names(&layout), [["test:Comptes/Créer"]]);
    assert_eq!(
        step_of(&layout, test),
        Some(request_step("Comptes/Créer/lire.yml"))
    );
    // Un autre projet, une autre requête : rien ne change.
    layout.rename_path(Uuid::from_u128(2), "Comptes", "Autre");
    layout.close_path(PROJECT, "Comptes/Créer/1.yml");
    assert_eq!(
        step_of(&layout, test),
        Some(request_step("Comptes/Créer/lire.yml"))
    );

    // Sortie du test : l'onglet reste, l'étape est oubliée.
    layout.rename_path(PROJECT, "Comptes/Créer/lire.yml", "Comptes/lire.yml");
    assert_eq!(names(&layout), [["test:Comptes/Créer"]]);
    assert_eq!(step_of(&layout, test), None);

    // Supprimée : de même.
    layout
        .show_step(test, Some(request_step("Comptes/Créer/1.yml")))
        .unwrap();
    layout.close_path(PROJECT, "Comptes/Créer/1.yml");
    assert_eq!(names(&layout), [["test:Comptes/Créer"]]);
    assert_eq!(step_of(&layout, test), None);

    // Une étape d'une autre nature ne dépend d'aucun fichier.
    layout.show_step(test, Some(other_step("c1"))).unwrap();
    layout.rename_path(PROJECT, "Comptes/Créer", "Comptes/Nouveau");
    assert_eq!(step_of(&layout, test), Some(other_step("c1")));
}

#[test]
fn r1_la_requete_de_l_etape_montree_est_la_requete_active() {
    let mut windows = Windows::default();
    let open = |windows: &mut Windows, step| {
        windows
            .open_selection(test_content("Clients/Créer"), true, step)
            .unwrap();
    };
    open(&mut windows, None);
    assert_eq!(windows.active_request(), None);

    open(&mut windows, Some(request_step("Clients/Créer/2.yml")));
    assert_eq!(
        windows.active_request(),
        Some(ActiveRequest {
            project_id: PROJECT,
            path: "Clients/Créer/2.yml".into(),
        })
    );
    // Rouvert sans étape, le test garde celle qu'il montre, en aperçu comme avant.
    open(&mut windows, None);
    assert!(windows.active_request().is_some());
    assert_eq!(preview_of(main_layout(&mut windows)), [true]);

    // Une condition n'a pas de requête.
    open(&mut windows, Some(other_step("c1")));
    assert_eq!(windows.active_request(), None);
}

#[test]
fn r2_l_onglet_d_une_requete_devient_celui_de_son_test() {
    let mut layout = Layout::single(Vec::new());
    let first = layout.open(step_content("a.yml"), None).unwrap();
    let step = layout
        .open(step_content("Clients/Créer/2.yml"), None)
        .unwrap();
    layout.open(step_content("b.yml"), None).unwrap();

    let test = layout
        .become_test(step, "Clients/Créer", request_step("Clients/Créer/2.yml"))
        .unwrap();
    // Le même onglet, à la même place.
    assert_eq!(test, step);
    assert_eq!(names(&layout), [["a", "test:Clients/Créer", "b"]]);
    assert_eq!(
        step_of(&layout, test),
        Some(request_step("Clients/Créer/2.yml"))
    );

    for (tab, step) in [
        (test, request_step("Clients/Créer/2.yml")),
        (first, request_step("Clients/Lire/2.yml")),
    ] {
        assert_eq!(
            kind(layout.become_test(tab, "Clients/Créer", step)),
            CommandErrorKind::InvalidRequest
        );
    }
    assert_eq!(
        kind(layout.become_test(Uuid::from_u128(99), "Clients/Créer", other_step("c1"))),
        CommandErrorKind::NotFound
    );
    assert_eq!(names(&layout), [["a", "test:Clients/Créer", "b"]]);
}

#[test]
fn r2_la_requete_qui_n_est_plus_une_etape_reprend_son_onglet() {
    let mut layout = Layout::single(Vec::new());
    let first = layout.open(step_content("a.yml"), None).unwrap();
    let test = layout.open(test_content("Clients/Créer"), None).unwrap();
    layout.open(step_content("b.yml"), None).unwrap();

    // Aucune étape montrée, une étape sans requête, l'onglet d'une requête : rien à montrer.
    assert_eq!(
        kind(layout.become_request(test)),
        CommandErrorKind::InvalidRequest
    );
    layout.show_step(test, Some(other_step("c1"))).unwrap();
    for tab in [test, first] {
        assert_eq!(
            kind(layout.become_request(tab)),
            CommandErrorKind::InvalidRequest
        );
    }

    layout
        .show_step(test, Some(request_step("Clients/Créer/2.yml")))
        .unwrap();
    assert_eq!(layout.become_request(test).unwrap(), test);
    assert_eq!(names(&layout), [["a", "Clients/Créer/2", "b"]]);
    assert_eq!(step_of(&layout, test), None);
}

#[test]
fn r2_un_test_deja_ouvert_prend_la_place_de_l_onglet_de_sa_requete() {
    let mut layout = Layout::single(Vec::new());
    let test = layout.open(test_content("Clients/Créer"), None).unwrap();
    layout
        .show_step(test, Some(request_step("Clients/Créer/1.yml")))
        .unwrap();
    let hidden = layout
        .open(step_content("Clients/Créer/3.yml"), None)
        .unwrap();
    let shown = layout
        .open(step_content("Clients/Créer/2.yml"), None)
        .unwrap();

    // Onglet caché : il se ferme, rien ne change à l'écran.
    assert_eq!(
        layout
            .become_test(hidden, "Clients/Créer", request_step("Clients/Créer/3.yml"))
            .unwrap(),
        test
    );
    assert_eq!(active_tab(&layout), Some(shown));
    assert_eq!(
        step_of(&layout, test),
        Some(request_step("Clients/Créer/1.yml"))
    );

    // Onglet affiché : le test le remplace, sur cette étape.
    layout
        .become_test(shown, "Clients/Créer", request_step("Clients/Créer/2.yml"))
        .unwrap();
    assert_eq!(names(&layout), [["test:Clients/Créer"]]);
    assert_eq!(active_tab(&layout), Some(test));
    assert_eq!(
        step_of(&layout, test),
        Some(request_step("Clients/Créer/2.yml"))
    );
}

#[test]
fn r2_un_onglet_d_une_autre_zone_ne_prend_pas_le_focus() {
    let mut layout = Layout::single(Vec::new());
    let test = layout.open(test_content("Clients/Créer"), None).unwrap();
    layout.open(step_content("a.yml"), None).unwrap();
    let left = layout.active_zone;
    let free = layout.open(step_content("b.yml"), None).unwrap();
    let right = layout.split(left, free, Side::Right).unwrap();
    let step = layout
        .open(step_content("Clients/Créer/2.yml"), None)
        .unwrap();
    layout.activate(left, test).unwrap();

    layout
        .become_test(step, "Clients/Créer", request_step("Clients/Créer/2.yml"))
        .unwrap();
    assert_eq!(names(&layout), [vec!["test:Clients/Créer", "a"], vec!["b"]]);
    assert_eq!(layout.active_zone, left);

    // La zone de l'onglet disparaît avec lui : le focus va au test.
    layout.close(free).unwrap();
    let step = layout
        .open(step_content("Clients/Créer/3.yml"), None)
        .unwrap();
    layout.split(left, step, Side::Right).unwrap();
    assert!(layout.zone(right).is_err());
    layout
        .become_test(step, "Clients/Créer", request_step("Clients/Créer/3.yml"))
        .unwrap();
    assert_eq!(layout.active_zone, left);
    assert_eq!(active_tab(&layout), Some(test));
}

#[test]
fn r1_un_test_deja_ouvert_reprend_l_etape_de_l_onglet_qui_le_rejoint() {
    let mut windows = Windows::default();
    windows
        .open_selection(
            test_content("Clients/Créer"),
            false,
            Some(request_step("Clients/Créer/1.yml")),
        )
        .unwrap();
    let tab = main_layout(&mut windows).tabs()[0].id;
    let label = windows.detach_tab(MAIN, tab, None).unwrap();
    windows
        .layout_mut(&label)
        .unwrap()
        .show_step(tab, Some(request_step("Clients/Créer/2.yml")))
        .unwrap();
    let again = main_layout(&mut windows)
        .open(test_content("Clients/Créer"), None)
        .unwrap();

    windows.reattach(&label).unwrap();
    assert_eq!(tab_names(&windows, MAIN), [["test:Clients/Créer"]]);
    assert_eq!(
        step_of(main_layout(&mut windows), again),
        Some(request_step("Clients/Créer/2.yml"))
    );
}

#[test]
fn r1_une_etape_incoherente_est_oubliee_a_la_lecture() {
    let mut layout = Layout::single(Vec::new());
    let test = layout.open(test_content("Clients/Créer"), None).unwrap();
    let free = layout.open(step_content("a.yml"), None).unwrap();
    let mut json = serde_json::to_value(&layout).unwrap();
    let step = serde_json::json!({ "kind": "request", "path": "a.yml" });
    for tab in json["root"]["tabs"].as_array_mut().unwrap() {
        tab["step"] = step.clone();
    }
    let mut read: Layout = serde_json::from_value(json).unwrap();
    read.repair();
    assert_eq!(step_of(&read, test), None);
    assert_eq!(step_of(&read, free), None);
}

// Contrat sur une page : docs/plan-contrat-une-page.md (R1)

const CONTRACT: &str = "contracts/api-commandes.yaml";

fn contract_content(path: &str) -> Content {
    Content::Contract {
        project_id: PROJECT,
        path: path.into(),
    }
}

#[test]
fn co7_un_contrat_s_ouvre_sur_un_endpoint_et_le_retient() {
    let mut windows = Windows::default();
    let open = |windows: &mut Windows, step| {
        windows
            .open_selection(contract_content(CONTRACT), true, step)
            .unwrap();
    };
    open(&mut windows, None);
    let tab = main_layout(&mut windows).tabs()[0].id;
    assert_eq!(step_of(main_layout(&mut windows), tab), None);

    // La requête d'un endpoint est rangée où l'on veut dans le projet.
    for path in [
        "API Commandes/Commandes/creer.yml",
        "Ailleurs/creer.yml",
        "creer.yml",
    ] {
        open(&mut windows, Some(request_step(path)));
        assert_eq!(
            step_of(main_layout(&mut windows), tab),
            Some(request_step(path))
        );
    }
    // Rouvert sans endpoint, le contrat garde celui qu'il montre.
    open(&mut windows, None);
    assert_eq!(
        step_of(main_layout(&mut windows), tab),
        Some(request_step("creer.yml"))
    );
    main_layout(&mut windows).show_step(tab, None).unwrap();
    assert_eq!(step_of(main_layout(&mut windows), tab), None);
    assert_eq!(
        tab_names(&windows, MAIN),
        [["contrat:contracts/api-commandes.yaml"]]
    );
}

#[test]
fn r1_l_endpoint_montre_suit_sa_requete_puis_s_oublie() {
    let mut layout = Layout::single(Vec::new());
    let tab = layout.open(contract_content(CONTRACT), None).unwrap();
    layout
        .show_step(tab, Some(request_step("API Commandes/creer.yml")))
        .unwrap();

    // Renommée, son dossier renommé, puis rangée ailleurs : c'est toujours le même endpoint.
    for (from, to) in [
        ("API Commandes/creer.yml", "API Commandes/passer.yml"),
        ("API Commandes", "Commandes"),
        ("Commandes/passer.yml", "passer.yml"),
    ] {
        layout.rename_path(PROJECT, from, to);
    }
    assert_eq!(step_of(&layout, tab), Some(request_step("passer.yml")));
    assert_eq!(names(&layout), [["contrat:contracts/api-commandes.yaml"]]);
    // Un autre projet, une autre requête : rien ne change.
    layout.rename_path(Uuid::from_u128(2), "passer.yml", "autre.yml");
    layout.close_path(PROJECT, "lire.yml");
    assert_eq!(step_of(&layout, tab), Some(request_step("passer.yml")));

    // Supprimée : l'onglet du contrat reste.
    layout.close_path(PROJECT, "passer.yml");
    assert_eq!(names(&layout), [["contrat:contracts/api-commandes.yaml"]]);
    assert_eq!(step_of(&layout, tab), None);

    // Une opération sans requête ne dépend d'aucun fichier.
    layout
        .show_step(tab, Some(other_step("GET /orders")))
        .unwrap();
    layout.rename_path(PROJECT, "GET ", "Autre");
    layout.close_path(PROJECT, "GET ");
    assert_eq!(step_of(&layout, tab), Some(other_step("GET /orders")));

    // Le fichier du contrat supprimé ferme son onglet.
    layout.close_path(PROJECT, CONTRACT);
    assert!(layout.zones()[0].tabs.is_empty());
}

#[test]
fn r1_la_requete_de_l_endpoint_montre_est_la_requete_active() {
    let mut windows = Windows::default();
    let open = |windows: &mut Windows, step| {
        windows
            .open_selection(contract_content(CONTRACT), false, step)
            .unwrap();
    };
    open(&mut windows, None);
    assert_eq!(windows.active_request(), None);
    open(&mut windows, Some(request_step("API Commandes/creer.yml")));
    assert_eq!(
        windows.active_request(),
        Some(ActiveRequest {
            project_id: PROJECT,
            path: "API Commandes/creer.yml".into(),
        })
    );
    // Une opération sans requête n'a rien reçu.
    open(&mut windows, Some(other_step("GET /orders")));
    assert_eq!(windows.active_request(), None);
}

#[test]
fn r1_l_endpoint_montre_se_relit_et_ne_devient_pas_un_onglet_de_test() {
    let mut layout = Layout::single(Vec::new());
    let tab = layout.open(contract_content(CONTRACT), None).unwrap();
    layout
        .show_step(tab, Some(request_step("API Commandes/creer.yml")))
        .unwrap();
    let json = serde_json::to_value(&layout).unwrap();
    let mut read: Layout = serde_json::from_value(json).unwrap();
    read.repair();
    assert_eq!(
        step_of(&read, tab),
        Some(request_step("API Commandes/creer.yml"))
    );
    assert_eq!(
        kind(read.become_request(tab)),
        CommandErrorKind::InvalidRequest
    );
}

/// PA1 (`docs/plan-accueil-du-projet.md`) : l'accueil d'un projet s'ouvre dans un onglet comme les
/// autres. En aperçu, la sélection suivante prend sa place ; un double-clic l'y laisse ; il n'y en a
/// qu'un par projet, et seul le projet oublié l'emporte.
#[test]
fn pa1_l_accueil_d_un_projet_dans_un_onglet() {
    let home = |project: Uuid| Content::Home {
        project_id: project,
    };
    let other = Uuid::from_u128(2);
    let mut windows = Windows::default();
    windows.open_selection(request("a"), false, None).unwrap();
    windows.open_selection(home(PROJECT), true, None).unwrap();
    windows.open_selection(home(PROJECT), true, None).unwrap();
    assert_eq!(names(main_layout(&mut windows)), [["a", "accueil"]]);
    windows.open_selection(home(other), true, None).unwrap();
    assert_eq!(names(main_layout(&mut windows)), [["a", "accueil"]]);
    windows.open_selection(request("b"), true, None).unwrap();
    assert_eq!(names(main_layout(&mut windows)), [["a", "b"]]);

    windows.open_selection(home(PROJECT), false, None).unwrap();
    windows.open_selection(request("c"), true, None).unwrap();
    assert_eq!(names(main_layout(&mut windows)), [["a", "c", "accueil"]]);
    windows.close_path(PROJECT, "c.yml");
    windows.close_path(PROJECT, "a.yml");
    assert_eq!(names(main_layout(&mut windows)), [["accueil"]]);
    windows.forget_project(PROJECT);
    assert!(main_layout(&mut windows).tabs().is_empty());
}
