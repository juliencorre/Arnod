//! Application Arnod (Tauri).
//!
//! L'interface (WebView) ne contient aucune logique métier : elle appelle
//! les commandes typées définies dans [`commands`]. Les commandes faillibles
//! renvoient une [`error::CommandError`]. Le travail se fait dans le cœur
//! (`arnod-core`, sans Tauri) : règles des projets et workspaces dans [`catalog`],
//! persistance dans [`storage`] et [`manifest`], état partagé dans [`state`].

// Le cœur sans Tauri (`core/`, crate `arnod-core`, V2 lot C) : modèle, fichiers, envoi, établi,
// recherche. Ses modules sont repris ici sous leur nom pour que `crate::tree`, `crate::workbench`…
// restent valables dans l'application.
#[cfg(test)]
pub(crate) use arnod_core::ts_contract;
pub use arnod_core::{
    agent, bruno, catalog, command, contract, curl, dataset, environment, error, flow, graphql,
    history, http, import, input, layout, load, local, manifest, mock, network, opencollection,
    quality, recette, report, request, response, results, script, search, secrets, security, soap,
    startup, state, statuses, steps, storage, sync, template, tree, trial, ui, websocket,
    workbench, xml,
};

pub mod commands;
pub mod instance;
pub mod interface;
mod menu;
pub mod quit;
#[cfg(test)]
mod ts_mirror;
pub mod updates;
/// Surveillance des projets : règles dans le cœur, branchement aux fenêtres ici (`app`).
pub mod watch {
    pub use arnod_core::watch::*;
    pub mod app;
}
pub mod windows;

use std::sync::{Arc, Mutex};

use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

use crate::results::ResultBook;
use crate::secrets::SystemSecretStore;
use crate::state::{AppState, DEFAULT_LOCATION_DIR};
use crate::watch::service::Watchers;
use crate::windows::WindowsState;
use crate::workbench::Workbench;

/// Point d'entrée de l'application, appelé par `main.rs`.
/// Lance les runs de l'établi sur le runtime de Tauri ([`workbench::Spawner`]).
struct TauriSpawner;

impl workbench::Spawner for TauriSpawner {
    fn spawn(&self, task: workbench::Task) {
        tauri::async_runtime::spawn(task);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Sélecteur de dossier, appelé uniquement depuis Rust : aucune permission WebView.
        .plugin(tauri_plugin_dialog::init())
        // Lot L : vérification et installation des mises à jour, appelées depuis Rust seulement
        // (aucune permission WebView ; clé publique dans `tauri.conf.json`).
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(commands::updates::UpdatesState::default())
        .manage(commands::search::SearchCache::default())
        .manage(commands::recette::RecetteUndo::default())
        .manage(commands::requirements::RequirementUndo::default())
        .manage(commands::review::ReviewUndo::default())
        .manage(commands::campaigns::CampaignUndo::default())
        .manage(commands::tracker::TrackerTokens::default())
        .manage(commands::agent::AgentState::default())
        .manage(Arc::new(crate::load::run::Loads::default()))
        .menu(menu::build)
        .on_menu_event(menu::handle_event)
        .setup(|app| {
            let data_dir = app.path().app_local_data_dir()?;
            // V6 lot G : clé d'un serveur SSH vue la première fois, retenue sur le poste.
            crate::steps::ssh::set_known_hosts(data_dir.join("ssh").join("known_hosts"));
            // Plan qualité, ES8 : une seule instance par poste. La seconde ne charge rien, le
            // dit et s'arrête.
            match instance::acquire(&data_dir, instance::WAIT) {
                instance::Acquired::Alone(lock) => {
                    app.manage(lock);
                    // Seul sur le poste : les copies de travail d'un dépôt passé ne servent plus.
                    crate::import::dropped::sweep(&data_dir);
                }
                instance::Acquired::AlreadyRunning => {
                    // La fenêtre de la configuration existe déjà, cachée : elle part avant que
                    // l'interface ne démarre (elle appellerait des commandes sans état).
                    for window in app.webview_windows().into_values() {
                        let _ = window.destroy();
                    }
                    let handle = app.handle().clone();
                    std::thread::spawn(move || {
                        handle
                            .dialog()
                            .message(instance::ALREADY_RUNNING)
                            .title("Arnod")
                            .kind(MessageDialogKind::Info)
                            .blocking_show();
                        handle.exit(0);
                    });
                    return Ok(());
                }
                instance::Acquired::Unavailable => {}
            }
            let default_location = app.path().home_dir()?.join(DEFAULT_LOCATION_DIR);
            app.manage(AppState::load(data_dir.clone(), default_location));
            let bench = Arc::new(Workbench::new(Arc::new(SystemSecretStore)));
            // Lot H : préférences réseau du poste et cookies persistants (network.json).
            bench.network().attach(&data_dir);
            // Avancement des runs et statuts des requêtes diffusés aux fenêtres (R3, R4).
            bench.set_notifier(Arc::new(windows::EventNotifier::new(app.handle().clone())));
            // Les runs tournent sur le runtime de Tauri (lot C : le cœur ne le connaît pas).
            bench.set_spawner(Arc::new(TauriSpawner));
            // V5 lot D : mocks du poste, démarrés aussi par un run sur leur environnement.
            let mocks = crate::mock::Mocks::new();
            mocks.set_listener(Arc::new(commands::mocks::AppMockListener::new(
                app.handle().clone(),
            )));
            bench.set_mocks(mocks.clone());
            app.manage(mocks);
            app.manage(bench);
            // V2, lots E et F : récupérations en attente d'un choix, connexions aux forges.
            app.manage(Arc::new(sync::SyncBook::default()));
            app.manage(commands::sync::SyncLogins::default());
            app.manage(WindowsState::load(data_dir));
            app.manage(commands::steps::UiRecorder::default());
            app.manage(Mutex::new(ResultBook::default()));
            app.manage(Mutex::new(quit::QuitGate::default()));
            // Dossiers des projets ouverts surveillés : changements faits hors d'Arnod diffusés
            // aux fenêtres (lot I).
            app.manage(Watchers::new(Arc::new(watch::app::AppSink::new(
                app.handle().clone(),
            ))));
            // Chaque modification du catalogue est diffusée à toutes les fenêtres (F11).
            let handle = app.handle().clone();
            app.state::<AppState>().on_change(Box::new(move |snapshot| {
                windows::catalog_changed(&handle, snapshot);
                // Projet oublié ou dossier introuvable : plus de surveillance (lot I).
                handle.state::<Watchers>().retain(|id| {
                    snapshot.projects.iter().any(|project| {
                        project.id == id && project.status == catalog::snapshot::ProjectStatus::Ok
                    })
                });
            }));
            // Lot G : une erreur de démarrage s'explique d'abord ; les fenêtres détachées
            // reviennent une fois réglée (`startup_retry`, `startup_start_empty`).
            app.manage(commands::startup::StartupAttempts::default());
            if app.state::<AppState>().failure().is_none()
                && app.state::<WindowsState>().failure().is_none()
            {
                windows::restore(app.handle());
            }
            // Fenêtre créée cachée, montrée prête (`window_ready`) ou après 300 ms (0.3-a).
            windows::show_later(app.handle(), windows::MAIN_LABEL);
            Ok(())
        })
        .on_window_event(windows::on_window_event)
        .invoke_handler(tauri::generate_handler![
            commands::hello::hello,
            commands::catalog::catalog_load,
            commands::catalog::undo,
            commands::projects::project_suggest_folder,
            commands::projects::project_pick_folder,
            commands::projects::project_create,
            commands::projects::project_add_existing,
            commands::projects::project_forget,
            commands::projects::project_open,
            commands::workspaces::workspace_open,
            commands::workspaces::workspace_create,
            commands::workspaces::workspace_rename,
            commands::workspaces::workspace_set_color,
            commands::workspaces::workspace_add_projects,
            commands::workspaces::workspace_remove_project,
            commands::workspaces::workspace_delete,
            commands::window::window_set_title,
            commands::window::windows_load,
            commands::window::layout_open,
            commands::window::layout_open_selection,
            commands::window::layout_show_step,
            commands::window::layout_become_test,
            commands::window::layout_become_request,
            commands::window::layout_activate,
            commands::window::layout_close,
            commands::window::layout_move,
            commands::window::layout_split,
            commands::window::layout_resize,
            commands::window::layout_preset,
            commands::window::layout_set_placement,
            commands::window::layout_set_follow,
            commands::window::layout_set_sidebar_width,
            commands::window::window_detach_zone,
            commands::window::window_detach_tab,
            commands::window::window_detach_sidebar,
            commands::window::window_detach_result,
            commands::window::window_reattach,
            commands::window::window_reattach_all,
            commands::contracts::contract_list,
            commands::contracts::contract_read,
            commands::contracts::contract_add,
            commands::contracts::contract_import_file,
            commands::contracts::contract_save,
            commands::contracts::contract_delete,
            commands::contracts::contract_delete_undo,
            commands::contracts::contract_generate,
            commands::contracts::contract_run,
            commands::tree::tree_load,
            commands::tree::tree_set_collapsed,
            commands::tree::tree_create_folder,
            commands::tree::tree_create_request,
            commands::tree::tree_rename,
            commands::tree::tree_move,
            commands::tree::tree_duplicate,
            commands::tree::tree_reorder,
            commands::requests::request_read,
            commands::requests::request_save,
            commands::requests::request_send,
            commands::requests::request_cancel,
            commands::requests::request_result,
            commands::requests::request_statuses,
            commands::requests::result_ignore_check,
            commands::requests::result_unignore_check,
            commands::requests::request_propose_assertions,
            commands::requests::request_example_from_response,
            commands::environments::environments_load,
            commands::environments::environment_select,
            commands::environments::environment_save,
            commands::environments::environment_delete,
            commands::environments::environment_delete_undo,
            commands::environments::environment_create,
            commands::environments::environment_copy,
            commands::environments::environment_cert,
            commands::environments::environment_cert_pick,
            commands::environments::environment_cert_import,
            commands::environments::environment_cert_remove,
            commands::environments::environment_cert_domains,
            commands::environments::environment_usage,
            commands::environments::environments_reorder,
            commands::environments::local_set,
            commands::environments::variable_scope,
            commands::runs::run_start,
            commands::runs::run_status,
            commands::runs::run_cancel,
            commands::runs::run_manual_answer,
            commands::runs::run_retry_failures,
            commands::runs::run_ignore_check,
            commands::runs::run_last,
            commands::runs::run_export,
            commands::runs::project_last_runs,
            commands::steps::steps_catalog,
            commands::steps::steps_detect,
            commands::steps::steps_check,
            commands::steps::steps_seen,
            commands::steps::steps_pin,
            commands::steps::steps_run,
            commands::steps::ui_capture,
            commands::steps::ui_record_start,
            commands::steps::ui_record_stop,
            commands::trial::trial_send,
            commands::response::response_render,
            commands::response::response_preview,
            commands::response::response_filter,
            commands::response::response_save,
            commands::response::response_clear,
            commands::response::response_clear_undo,
            // Lot D - Barre latérale
            commands::contracts::contract_count,
            // Lot B : saisie et cURL (docs/plan-mvp-b-saisie-curl.md)
            commands::input::request_input,
            commands::input::request_curl,
            commands::input::pairs_to_text,
            commands::input::pairs_from_text,
            // Lot C - Import Bruno.
            commands::import::import_pick,
            commands::import::import_detect,
            commands::import::import_dropped,
            commands::import::import_forget,
            commands::import::import_run,
            commands::import::import_report,
            commands::import::import_script,
            commands::import::import_script_undo,
            // Lot E : tests et étapes.
            commands::test_steps::test_read,
            commands::test_steps::tree_create_test,
            commands::test_steps::tree_create_from_text,
            commands::test_steps::tree_add_step,
            commands::test_steps::request_variable_users,
            commands::flows::flow_save,
            commands::flows::flow_add_step,
            commands::flows::flow_add_call,
            commands::flows::flow_remove_step,
            commands::flows::flow_rewrite,
            commands::mocks::mock_list,
            commands::mocks::mock_running,
            commands::mocks::mock_proposal,
            commands::mocks::mock_port_free,
            commands::mocks::mock_create,
            commands::mocks::mock_start,
            commands::mocks::mock_stop,
            commands::mocks::mock_restart,
            commands::mocks::mock_stop_all,
            commands::mocks::mock_open,
            commands::mocks::mock_save,
            commands::mocks::mock_delete,
            commands::mocks::mock_journal,
            commands::mocks::mock_journal_clear,
            commands::mocks::mock_rule_from_call,
            commands::mocks::mock_curl,
            commands::mocks::mock_endpoint_path,
            commands::mocks::mock_add_endpoint,
            commands::recette::recette_products,
            commands::recette::recette_product_create,
            commands::recette::recette_product_rename,
            commands::recette::recette_product_delete,
            commands::recette::recette_version_create,
            commands::recette::recette_version_edit,
            commands::recette::recette_version_state,
            commands::recette::recette_version_reorder,
            commands::recette::recette_version_delete,
            commands::recette::recette_undo,
            commands::recette::recette_applied,
            commands::recette::recette_test_version,
            commands::recette::recette_test_new_version,
            commands::requirements::recette_requirements,
            commands::requirements::recette_requirement,
            commands::requirements::recette_requirement_propose,
            commands::requirements::recette_requirement_create,
            commands::requirements::recette_requirement_check,
            commands::requirements::recette_requirement_edit,
            commands::review::recette_review,
            commands::review::recette_review_valid,
            commands::review::recette_review_undo,
            commands::requirements::recette_requirement_terminate,
            commands::requirements::recette_requirement_duplicate,
            commands::requirements::recette_requirement_move,
            commands::requirements::recette_requirement_delete,
            commands::requirements::recette_requirement_folder_create,
            commands::requirements::recette_requirement_folder_rename,
            commands::requirements::recette_requirement_folder_move,
            commands::requirements::recette_requirement_folder_delete,
            commands::requirements::recette_requirement_undo,
            commands::requirements::recette_test_coverage,
            commands::requirements::recette_test_link,
            commands::requirements::recette_requirement_cover,
            commands::requirements::recette_drop_refusals,
            commands::requirements::recette_requirement_test_proposal,
            commands::requirements::recette_requirement_test_create,
            commands::requirements::recette_coverage,
            commands::requirements::recette_coverage_export,
            commands::requirements::recette_requirement_import_pick,
            commands::requirements::recette_requirement_import_preview,
            commands::requirements::recette_requirement_import,
            commands::campaigns::recette_validations,
            commands::campaigns::recette_validation,
            commands::campaigns::recette_validation_proposal,
            commands::campaigns::recette_validation_create,
            commands::campaigns::recette_validation_delete,
            commands::campaigns::recette_campaign,
            commands::campaigns::recette_campaign_proposal,
            commands::campaigns::recette_campaign_create,
            commands::campaigns::recette_campaign_edit,
            commands::campaigns::recette_selection_add,
            commands::campaigns::recette_campaign_delete,
            commands::campaigns::recette_campaign_undo,
            commands::campaigns::recette_campaign_launch,
            commands::anomalies::recette_anomalies,
            commands::anomalies::recette_anomaly,
            commands::anomalies::recette_anomaly_proposal,
            commands::anomalies::recette_anomaly_create,
            commands::anomalies::recette_anomaly_occurrence,
            commands::anomalies::recette_anomaly_status,
            commands::anomalies::recette_anomaly_comment,
            commands::anomalies::recette_anomaly_close,
            commands::anomalies::recette_anomaly_attachment,
            commands::anomalies::recette_anomaly_replay,
            commands::tracker::recette_tracker,
            commands::tracker::recette_tracker_save,
            commands::tracker::recette_tracker_unlink,
            commands::tracker::recette_anomaly_ticket,
            commands::tracker::recette_anomaly_sync,
            commands::tracker::recette_anomaly_ticket_open,
            commands::agent::agent_load,
            commands::agent::agent_save,
            commands::agent::agent_forget_key,
            commands::agent::agent_check,
            commands::agent::agent_generate_contract,
            commands::agent::agent_generate_requirement,
            commands::agent::agent_generation,
            commands::agent::agent_create,
            commands::agent::agent_create_undo,
            commands::agent::agent_analyze,
            commands::agent::agent_fix_assertion,
            commands::quality::quality_test,
            commands::quality::quality_folder,
            commands::security::security_plan,
            commands::security::security_run,
            commands::security::security_export,
            commands::security::security_anomaly_proposal,
            commands::load::load_plan,
            commands::load::load_start,
            commands::load::load_stop,
            commands::load::load_export,
            commands::decision::recette_criteria,
            commands::decision::recette_criteria_save,
            commands::decision::recette_exit,
            commands::decision::recette_exit_set,
            commands::decision::recette_decide,
            commands::decision::recette_pv_save,
            commands::decision::recette_pv_open,
            commands::decision::recette_pv_attach,
            commands::dashboard::recette_dashboard,
            commands::dashboard::recette_dashboard_product,
            commands::dashboard::recette_dashboard_version,
            commands::dashboard::recette_failure_category,
            commands::dashboard::recette_dashboard_export,
            commands::campaigns::recette_campaign_report,
            commands::campaigns::recette_campaign_report_export,
            commands::campaigns::recette_plan,
            commands::campaigns::recette_plan_save,
            commands::campaigns::recette_plan_delete,
            commands::flows::flow_step_operation,
            commands::flows::hooks_remove_step,
            commands::flows::hooks_read,
            commands::flows::hooks_save,
            commands::flows::hooks_add_step,
            commands::flows::folder_properties,
            commands::flows::folder_set_properties,
            commands::datasets::data_read,
            commands::datasets::data_save,
            commands::datasets::data_import,
            commands::datasets::data_drop,
            commands::upload::body_file_pick,
            commands::upload::body_file_drop,
            commands::upload::body_files,
            commands::graphql::graphql_introspect,
            commands::graphql::graphql_schema,
            commands::graphql::graphql_suggest,
            commands::datasets::data_remove,
            commands::datasets::data_parse,
            commands::datasets::data_open,
            commands::datasets::data_case,
            commands::datasets::request_send_cases,
            commands::templates::template_list,
            commands::templates::template_categories,
            commands::templates::template_read,
            commands::templates::template_save_params,
            commands::templates::template_candidates,
            commands::templates::template_create,
            commands::templates::template_use,
            commands::templates::template_instance,
            commands::templates::template_set_values,
            commands::templates::template_literals,
            commands::templates::template_from_request,
            commands::templates::sections_show,
            // Essais : chemins généralisés et transfert au référentiel (2.2-b et 2.2-c).
            commands::trial::trial_generalization,
            commands::trial::trial_generalize,
            commands::trial::trial_keep_path,
            commands::trial::trial_transfer,
            // Essais rangés dans un projet (2.2-d).
            commands::trial::trial_file,
            commands::trial::trial_file_undo,
            // Valeurs dynamiques proposées à la saisie (5.1-h).
            commands::input::dynamic_values,
            // Lot H - Réseau et authentification.
            commands::network::network_load,
            commands::network::network_save,
            commands::network::network_pick_authority,
            commands::network::network_add_authority,
            commands::network::network_remove_authority,
            commands::network::project_auth_load,
            commands::network::project_auth_save,
            commands::network::oauth2_token_renew,
            commands::network::oauth2_token_forget,
            commands::network::cookies_list,
            commands::network::cookies_clear,
            commands::network::cookies_set_sending,
            // Lot F : onglets et clavier.
            commands::window::layout_pin,
            commands::window::layout_close_tabs,
            commands::window::layout_set_sidebar_hidden,
            // Lot I - Fichiers modifiés hors d'Arnod.
            commands::files::request_conflict,
            commands::files::request_conflict_resolve,
            // Lot G - Démarrage et erreurs.
            commands::startup::startup_status,
            commands::startup::startup_retry,
            commands::startup::startup_start_empty,
            commands::startup::startup_open,
            commands::startup::startup_quit,
            commands::startup::window_ready,
            // Lot J - Copier et déplacer.
            commands::transfer::transfer_targets,
            commands::transfer::transfer_preview,
            commands::transfer::transfer_apply,
            commands::transfer::transfer_undo,
            commands::transfer::transfer_folder,
            // Lot L allégé - Mises à jour.
            commands::updates::updates_load,
            commands::updates::updates_save,
            commands::updates::updates_check,
            commands::updates::updates_open,
            commands::updates::updates_download,
            commands::updates::updates_cancel,
            commands::updates::updates_install,
            // Sélection multiple (4.1-a quater).
            commands::batch::tree_batch,
            commands::batch::tree_batch_undo,
            commands::batch::run_selection,
            commands::window::window_quit_ready,
            // Version 1 (docs/plan-v1.md) : apparence et raccourcis puis historique des envois.
            commands::interface::interface_load,
            commands::interface::interface_save_appearance,
            commands::interface::interface_set_shortcut,
            commands::interface::interface_reset_shortcuts,
            commands::history::history_load,
            commands::history::history_diff,
            commands::history::history_clear,
            commands::history::history_restore,
            // Version 2 (lot A) : recherche Ctrl+K.
            commands::search::search_query,
            // Version 2 (lot B) : étiquettes partagées.
            commands::tree::tree_set_folder_tags,
            // Version 2 (lot D) : « Copier la commande ».
            commands::cli::cli_command,
            // Version 2 (lots E et F) : synchronisation Git.
            commands::sync::sync_status,
            commands::sync::sync_check,
            commands::sync::sync_login_options,
            commands::sync::sync_connect_start,
            commands::sync::sync_connect_wait,
            commands::sync::sync_connect_cancel,
            commands::sync::sync_token,
            commands::sync::sync_repositories,
            commands::sync::sync_create_repository,
            commands::sync::sync_link,
            commands::sync::sync_pull_push,
            commands::sync::sync_conflicts,
            commands::sync::sync_resolve,
            commands::sync::sync_abandon,
            commands::sync::sync_journal,
            commands::sync::sync_missing_secrets,
            commands::sync::sync_secrets_later,
        ])
        .build(tauri::generate_context!())
        .expect("erreur au lancement d'Arnod")
        .run(|app, event| {
            // Seconde instance (ES8) : sans fenêtre, elle attend que son message soit lu.
            if let tauri::RunEvent::ExitRequested {
                api, code: None, ..
            } = &event
                && app.try_state::<WindowsState>().is_none()
            {
                api.prevent_exit();
            }
            if let tauri::RunEvent::Exit = event {
                // Positions et tailles des fenêtres détachées, pour la restauration (F13). Une
                // seconde instance (ES8) n'a rien chargé : elle n'écrit rien.
                if let Some(state) = app.try_state::<WindowsState>() {
                    state.flush();
                }
                // Lot L : version mise de côté pour « Au prochain lancement » (R9), que la
                // sortie vienne de la fenêtre principale fermée ou de Fichier > Quitter.
                commands::updates::install_on_exit(app);
                // V5 lot D (R10) : les mocks s'arrêtent avec Arnod.
                if let Some(mocks) = app.try_state::<Arc<crate::mock::Mocks>>() {
                    mocks.stop_all();
                }
                // V9 lot D : une charge en cours s'arrête avec Arnod.
                if let Some(loads) = app.try_state::<Arc<crate::load::run::Loads>>() {
                    loads.stop_all();
                }
            }
        });
}
