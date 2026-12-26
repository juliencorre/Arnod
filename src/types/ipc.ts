/**
 * Types échangés entre l'interface et le cœur Rust via IPC.
 *
 * Maintenus à la main : chaque type doit refléter exactement la
 * sérialisation serde de son équivalent Rust (champs en camelCase).
 * Toute modification côté Rust doit être reportée ici, et inversement.
 */

/**
 * Noms des commandes Rust enregistrées dans `generate_handler!` (`src-tauri/src/lib.rs`).
 *
 * Un test Rust vérifie que cette liste concorde avec les commandes enregistrées.
 */
export type CommandName =
  | "hello"
  | "catalog_load"
  | "undo"
  | "project_suggest_folder"
  | "project_pick_folder"
  | "project_create"
  | "project_add_existing"
  | "project_forget"
  | "project_open"
  | "workspace_open"
  | "workspace_create"
  | "workspace_rename"
  | "workspace_set_color"
  | "workspace_add_projects"
  | "workspace_remove_project"
  | "workspace_delete"
  | "window_set_title"
  | "windows_load"
  | "layout_open"
  | "layout_open_selection"
  // Test sur une page (docs/plan-test-une-page.md, R1, R2).
  | "layout_show_step"
  | "layout_become_test"
  | "layout_become_request"
  | "layout_activate"
  | "layout_close"
  | "layout_move"
  | "layout_split"
  | "layout_resize"
  | "layout_preset"
  | "layout_set_placement"
  | "layout_set_follow"
  | "layout_set_sidebar_width"
  | "window_detach_zone"
  | "window_detach_tab"
  | "window_detach_sidebar"
  | "window_detach_result"
  | "window_reattach"
  | "window_reattach_all"
  | "tree_load"
  | "tree_set_collapsed"
  | "tree_create_folder"
  | "tree_create_request"
  | "tree_rename"
  | "tree_move"
  | "tree_duplicate"
  | "tree_reorder"
  | "request_read"
  | "request_save"
  | "request_send"
  | "request_cancel"
  | "request_result"
  | "request_statuses"
  | "result_ignore_check"
  | "result_unignore_check"
  | "request_propose_assertions"
  | "request_example_from_response"
  | "environments_load"
  | "environment_select"
  | "environment_save"
  | "environment_delete"
  | "environment_delete_undo"
  | "environment_create"
  // Lot G de l'alignement : page des environnements (3.3-a, AM43).
  | "environment_copy"
  // V3 lot D : certificat client d'un environnement (3.4-d).
  | "environment_cert"
  | "environment_cert_pick"
  | "environment_cert_import"
  | "environment_cert_remove"
  | "environment_cert_domains"
  | "environment_usage"
  | "environments_reorder"
  | "local_set"
  // Lot E des parcours : portée proposée d'une variable nouvelle (S9, défaut 1).
  | "variable_scope"
  | "run_start"
  | "run_status"
  | "run_cancel"
  | "run_manual_answer"
  | "run_retry_failures"
  | "run_last"
  | "run_export"
  | "run_ignore_check"
  | "project_last_runs"
  | "contract_list"
  | "contract_read"
  | "contract_add"
  | "contract_import_file"
  | "contract_save"
  | "contract_delete"
  | "contract_delete_undo"
  | "contract_generate"
  | "contract_run"
  | "steps_catalog"
  | "steps_detect"
  | "steps_check"
  | "steps_seen"
  | "steps_pin"
  | "steps_run"
  | "ui_capture"
  | "ui_record_start"
  | "ui_record_stop"
  | "trial_send"
  | "response_render"
  | "response_preview"
  | "response_filter"
  | "response_save"
  | "response_clear"
  | "response_clear_undo"
  // Lot D - Barre latérale
  | "contract_count"
  // Lot B : saisie et cURL
  | "request_input"
  | "request_curl"
  | "pairs_to_text"
  | "pairs_from_text"
  // Lot C - Import Bruno.
  | "import_pick"
  | "import_detect"
  | "import_dropped"
  | "import_forget"
  | "import_run"
  | "import_report"
  // Lot F de l'alignement : scripts Bruno repris (2.3-f, AM42).
  | "import_script"
  | "import_script_undo"
  // Lot E : tests et étapes (docs/plan-mvp-e-tests-etapes.md).
  | "test_read"
  | "tree_create_test"
  | "tree_create_from_text"
  | "tree_add_step"
  | "request_variable_users"
  | "flow_save"
  | "flow_add_step"
  | "flow_add_call"
  | "flow_remove_step"
  | "flow_rewrite"
  | "mock_list"
  | "mock_running"
  | "mock_proposal"
  | "mock_port_free"
  | "mock_create"
  | "mock_start"
  | "mock_stop"
  | "mock_restart"
  | "mock_stop_all"
  | "mock_open"
  | "mock_save"
  | "mock_delete"
  | "mock_journal"
  | "mock_journal_clear"
  | "mock_rule_from_call"
  | "mock_curl"
  | "mock_endpoint_path"
  | "mock_add_endpoint"
  | "recette_products"
  | "recette_product_create"
  | "recette_product_rename"
  | "recette_product_delete"
  | "recette_version_create"
  | "recette_version_edit"
  | "recette_version_state"
  | "recette_version_reorder"
  | "recette_version_delete"
  | "recette_undo"
  | "recette_applied"
  | "recette_test_version"
  | "recette_test_new_version"
  | "recette_requirements"
  | "recette_requirement"
  | "recette_requirement_propose"
  | "recette_requirement_create"
  | "recette_requirement_check"
  | "recette_requirement_edit"
  | "recette_review"
  | "recette_review_valid"
  | "recette_review_undo"
  | "recette_requirement_terminate"
  | "recette_requirement_duplicate"
  | "recette_requirement_move"
  | "recette_requirement_delete"
  | "recette_requirement_folder_create"
  | "recette_requirement_folder_rename"
  | "recette_requirement_folder_move"
  | "recette_requirement_folder_delete"
  | "recette_requirement_undo"
  | "recette_test_coverage"
  | "recette_test_link"
  | "recette_requirement_cover"
  | "recette_drop_refusals"
  | "recette_requirement_test_proposal"
  | "recette_requirement_test_create"
  | "recette_coverage"
  | "recette_coverage_export"
  | "recette_requirement_import_pick"
  | "recette_requirement_import_preview"
  | "recette_requirement_import"
  | "recette_validations"
  | "recette_validation"
  | "recette_validation_proposal"
  | "recette_validation_create"
  | "recette_validation_delete"
  | "recette_campaign"
  | "recette_campaign_proposal"
  | "recette_campaign_create"
  | "recette_campaign_edit"
  | "recette_selection_add"
  | "recette_campaign_delete"
  | "recette_campaign_undo"
  | "recette_campaign_launch"
  | "recette_anomalies"
  | "recette_anomaly"
  | "recette_anomaly_proposal"
  | "recette_anomaly_create"
  | "recette_anomaly_occurrence"
  | "recette_anomaly_status"
  | "recette_anomaly_comment"
  | "recette_anomaly_close"
  | "recette_anomaly_attachment"
  | "recette_anomaly_replay"
  | "recette_tracker"
  | "recette_tracker_save"
  | "recette_tracker_unlink"
  | "recette_anomaly_ticket"
  | "recette_anomaly_sync"
  | "recette_anomaly_ticket_open"
  | "agent_load"
  | "agent_save"
  | "agent_forget_key"
  | "agent_check"
  | "agent_generate_contract"
  | "agent_generate_requirement"
  | "agent_generation"
  | "agent_create"
  | "agent_create_undo"
  | "agent_analyze"
  | "agent_fix_assertion"
  | "quality_test"
  | "quality_folder"
  | "security_plan"
  | "security_run"
  | "security_export"
  | "security_anomaly_proposal"
  | "load_plan"
  | "load_start"
  | "load_stop"
  | "load_export"
  | "recette_criteria"
  | "recette_criteria_save"
  | "recette_exit"
  | "recette_exit_set"
  | "recette_decide"
  | "recette_pv_save"
  | "recette_pv_open"
  | "recette_pv_attach"
  | "recette_dashboard"
  | "recette_dashboard_product"
  | "recette_dashboard_version"
  | "recette_failure_category"
  | "recette_dashboard_export"
  | "recette_campaign_report"
  | "recette_campaign_report_export"
  | "recette_plan"
  | "recette_plan_save"
  | "recette_plan_delete"
  | "flow_step_operation"
  | "hooks_remove_step"
  | "hooks_read"
  | "hooks_save"
  | "hooks_add_step"
  | "folder_properties"
  | "folder_set_properties"
  | "data_read"
  | "data_save"
  | "data_import"
  | "data_drop"
  | "body_file_pick"
  | "body_file_drop"
  | "body_files"
  | "graphql_introspect"
  | "graphql_schema"
  | "graphql_suggest"
  | "data_remove"
  | "data_parse"
  | "data_open"
  | "data_case"
  | "request_send_cases"
  | "template_list"
  | "template_categories"
  | "template_read"
  | "template_save_params"
  | "template_candidates"
  | "template_create"
  | "template_use"
  | "template_instance"
  | "template_set_values"
  | "template_literals"
  | "template_from_request"
  | "sections_show"
  // Essais : chemins généralisés et transfert au référentiel (2.2-b, 2.2-c).
  | "trial_generalization"
  | "trial_generalize"
  | "trial_keep_path"
  | "trial_transfer"
  // Essais rangés dans un projet (2.2-d).
  | "trial_file"
  | "trial_file_undo"
  // Valeurs dynamiques proposées à la saisie (5.1-h).
  | "dynamic_values"
  // Lot H - Réseau et authentification.
  | "network_load"
  | "network_save"
  | "network_pick_authority"
  | "network_add_authority"
  | "network_remove_authority"
  | "project_auth_load"
  | "project_auth_save"
  | "oauth2_token_renew"
  | "oauth2_token_forget"
  | "cookies_list"
  | "cookies_clear"
  | "cookies_set_sending"
  // Lot F : onglets et clavier (docs/plan-mvp-f-onglets-clavier.md).
  | "layout_pin"
  | "layout_close_tabs"
  | "layout_set_sidebar_hidden"
  // Lot I - Fichiers modifiés hors d'Arnod (docs/plan-mvp-i-fichiers-externes.md).
  | "request_conflict"
  | "request_conflict_resolve"
  // Lot G - Démarrage et erreurs.
  | "startup_status"
  | "startup_retry"
  | "startup_start_empty"
  | "startup_open"
  | "startup_quit"
  | "window_ready"
  | "transfer_targets"
  | "transfer_preview"
  | "transfer_apply"
  | "transfer_undo"
  | "transfer_folder"
  | "updates_load"
  | "updates_save"
  | "updates_check"
  | "updates_open"
  | "tree_batch"
  | "tree_batch_undo"
  | "run_selection"
  | "updates_download"
  | "updates_cancel"
  | "updates_install"
  | "window_quit_ready"
  // Version 1 (docs/plan-v1.md) : apparence, raccourcis, historique des envois.
  | "interface_load"
  | "interface_save_appearance"
  | "interface_set_shortcut"
  | "interface_reset_shortcuts"
  | "history_load"
  | "history_diff"
  | "history_clear"
  | "history_restore"
  // Version 2, lot A : recherche Ctrl+K.
  | "search_query"
  // Version 2, lot B : étiquettes partagées.
  | "tree_set_folder_tags"
  // Version 2, lot D : « Copier la commande ».
  | "cli_command"
  // Version 2, lots E et F : synchronisation Git.
  | "sync_status"
  | "sync_check"
  | "sync_login_options"
  | "sync_connect_start"
  | "sync_connect_wait"
  | "sync_connect_cancel"
  | "sync_token"
  | "sync_repositories"
  | "sync_create_repository"
  | "sync_link"
  | "sync_pull_push"
  | "sync_conflicts"
  | "sync_resolve"
  | "sync_abandon"
  | "sync_journal"
  | "sync_missing_secrets"
  | "sync_secrets_later";

/**
 * Nature d'une erreur de commande.
 *
 * Équivalent Rust : `CommandErrorKind` dans `src-tauri/src/error.rs`. Un test Rust
 * vérifie que les deux listes concordent (pas de guillemet droit dans les commentaires
 * de cette déclaration : le test en extrait les chaînes).
 */
export type CommandErrorKind =
  | "invalidName" // Nom vide, trop long ou inutilisable comme nom de dossier.
  | "nameTaken" // Nom déjà utilisé, sans tenir compte de la casse.
  | "folderNotEmpty" // Le dossier cible existe déjà et n'est pas vide.
  | "alreadyRegistered" // Le projet est déjà dans Tous les projets.
  | "notAProject" // Le dossier ne contient pas de manifeste arnod.yml.
  | "notFound" // Projet ou workspace introuvable.
  | "undoExpired" // Le jeton d'annulation n'est plus valable.
  | "io" // Erreur d'entrée-sortie : disque, droits, chemin.
  | "corruptState" // Le fichier d'état de l'application est illisible.
  | "newerVersion" // Fichier d'état écrit par une version plus récente d'Arnod.
  | "unknownVariable" // Une variable {{nom}} n'existe pas dans l'environnement actif.
  | "invalidRequest" // Fichier de requête invalide ou opération impossible dessus.
  | "network" // Échec réseau : hôte introuvable, connexion refusée, certificat.
  | "timeout" // Délai dépassé.
  | "cancelled" // Exécution annulée par l'utilisateur.
  | "secretStore" // Le coffre du système est indisponible.
  | "protectedEnvironment" // Envoi sur un environnement protégé sans confirmation.
  | "changedOnDisk" // Fichier modifié hors d'Arnod depuis sa lecture, rien n'est écrasé (lot I).
  | "conflict"; // Synchronisation : un élément changé des deux côtés attend un choix (V2, E et F).

/**
 * Erreur renvoyée par une commande Rust qui échoue : la promesse d'`invoke` est
 * rejetée avec cet objet.
 *
 * Équivalent Rust : `CommandError` dans `src-tauri/src/error.rs`.
 */
export interface CommandError {
  /** Nature de l'erreur, pour réagir selon le cas. */
  kind: CommandErrorKind;
  /** Message en français, prêt à afficher. */
  message: string;
  /** Lot H : échec réseau classé (absent sinon). */
  failure?: NetworkFailure;
}

/**
 * Réponse de la commande `hello`.
 *
 * Équivalent Rust : `HelloResponse` dans `src-tauri/src/commands/hello.rs`.
 */
export interface HelloResponse {
  /** Texte de salutation produit par le cœur natif (« Hello World »). */
  message: string;
  /** Heure du cœur natif au moment de l'appel, en millisecondes depuis l'epoch Unix (UTC). */
  timestampMs: number;
}

/*
 * Catalogue : « Tous les projets » et workspaces.
 * Équivalents Rust dans `src-tauri/src/catalog/model.rs` et `src-tauri/src/catalog/snapshot.rs`.
 * Les identifiants sont des UUID sérialisés en chaînes.
 */

/**
 * Couleur d'un workspace, rendue par le jeton `--color-ws-<couleur>` de `src/styles.css`.
 *
 * Équivalent Rust : `WorkspaceColor`. Un test Rust vérifie la concordance.
 */
export type WorkspaceColor =
  "gray" | "orange" | "blue" | "green" | "purple" | "red" | "yellow" | "teal";

/** Présence du dossier d'un projet sur disque (P10). */
export type ProjectStatus = "ok" | "missing";

/** Projet de « Tous les projets ». Équivalent Rust : `ProjectView`. */
export interface ProjectView {
  id: string;
  name: string;
  /** Dossier du projet, chemin absolu. */
  path: string;
  /** `missing` si le dossier a été déplacé ou supprimé hors d'Arnod. */
  status: ProjectStatus;
  /** Workspaces qui contiennent le projet, dans l'ordre des onglets ; vide si aucun. */
  workspaceIds: string[];
}

/** Workspace. Équivalent Rust : `WorkspaceView`. */
export interface WorkspaceView {
  id: string;
  name: string;
  color: WorkspaceColor;
  /** Projets du workspace, dans l'ordre où ils ont été ajoutés. */
  projectIds: string[];
}

/** État complet du catalogue, renvoyé par chaque modification. Équivalent Rust : `CatalogSnapshot`. */
export interface CatalogSnapshot {
  /** « Tous les projets », dans l'ordre de création. */
  projects: ProjectView[];
  /** Workspaces dans l'ordre des onglets : l'ordre de création (R11). */
  workspaces: WorkspaceView[];
  /** Dernier onglet ouvert, à rouvrir au démarrage ; `null` pour « Tous les projets » (R7). */
  lastWorkspaceId: string | null;
  /** Projet « Non classés », en tête de `projects` ; `null` s'il n'existe pas. */
  inboxProjectId: string | null;
}

/** Réponse de `catalog_load`. Équivalent Rust : `CatalogLoad`. */
export interface CatalogLoad {
  snapshot: CatalogSnapshot;
  /** Fichier d'état illisible mis de côté (nature `corruptState`), signalé une seule fois. */
  warning: CommandError | null;
}

/** Réponse d'une action annulable. Équivalent Rust : `Undoable`. */
export interface Undoable {
  snapshot: CatalogSnapshot;
  /** Jeton à passer à `undo`. */
  undoToken: string;
}

/** Réponse de `project_create`. Équivalent Rust : `ProjectCreated`. */
export interface ProjectCreated {
  snapshot: CatalogSnapshot;
  projectId: string;
}

/** Réponse de `workspace_create`. Équivalent Rust : `WorkspaceCreated`. */
export interface WorkspaceCreated {
  snapshot: CatalogSnapshot;
  workspaceId: string;
}

/** Données du formulaire de création d'un projet (P1, P2). */
export interface ProjectCreateInput {
  name: string;
  /** Emplacement parent ; `null` pour `~/arnod`. */
  location: string | null;
  /** Workspace choisi, facultatif : le projet est toujours dans « Tous les projets » (R4). */
  workspaceId: string | null;
}

/** Dernier run d'un projet, pour « Tous les projets » (O12). Équivalent Rust : `ProjectLastRun`. */
export interface ProjectLastRun {
  projectId: string;
  /** Début du run, en millisecondes depuis l'epoch Unix. */
  startedAt: number;
  /** Requêtes réussies. */
  passed: number;
  /** Requêtes exécutées. */
  total: number;
}

// ---------------------------------------------------------------------------
// Premier usage : arborescence, requêtes, environnements, runs
// ---------------------------------------------------------------------------

/** Méthode HTTP (`Method` en Rust). */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

/** Noeud de l'arborescence d'un projet (`TreeNode` en Rust). */
export type TreeNode =
  | {
      kind: "folder";
      name: string;
      path: string;
      children: TreeNode[];
      requestCount: number;
      /** Test : au moins une requête et aucun sous-dossier (docs/plan-mvp-e-tests-etapes.md, R1). */
      test: boolean;
      /** Étiquettes du dossier (`folder.yml`) : elles valent pour tout ce qu'il contient (V2, R4). */
      tags: string[];
      /** Utilisation d'un template : son chemin (étiquette `template:`, V4, R17). */
      template: string | null;
      /** Nombre d'étapes du schéma d'un test, toutes natures comprises (4.2-a) ; 0 sinon. */
      steps: number;
      /**
       * Étapes du schéma d'un test, toutes natures comprises, dans l'ordre (4.2-a) : la barre
       * latérale les montre toutes ; vide hors d'un test.
       */
      flowSteps: TreeStep[];
    }
  | {
      kind: "request";
      name: string;
      path: string;
      /** `null` : fichier illisible (`invalid`). */
      method: HttpMethod | null;
      assertionCount: number;
      invalid: boolean;
      /** Contrat lié (`contracts/petstore.yaml`), d'après l'étiquette `contract:`. */
      contract: string | null;
      /** Adresse, pour le filtre (docs/plan-mvp-d-barre-laterale.md, R1) ; vide si illisible. */
      url: string;
      /**
       * Étiquettes effectives, sans celle du lien au contrat (R1) : les siennes, puis celles de
       * ses dossiers parents (V2, R4).
       */
      tags: string[];
      /**
       * Numéro de l'étape dans le schéma de son test, toutes natures comprises (4.2-a : une seule
       * numérotation) ; `null` hors d'un test.
       */
      step: number | null;
    };

/** Étape d'un test dans la barre latérale (`TreeStep`, 4.2-a) : son numéro est sa place. */
export interface TreeStep {
  /** Identifiant de l'étape dans le schéma (`FlowStep.id`). */
  id: string;
  kind: StepKind;
  /**
   * Nom d'une étape qui n'est pas une requête : le sien, sinon le dernier segment du test ou du
   * template joué, sinon sa nature ; vide pour une requête (sa ligne la nomme).
   */
  name: string;
  /** Fichier joué par une étape requête, dans le dossier du test ; `null` sinon. */
  file: string | null;
}

/** Arborescence et dossiers repliés (`TreeView`). */
export interface TreeView {
  nodes: TreeNode[];
  /**
   * Référentiel de tests : l'arborescence sans les requêtes rangées sous un contrat
   * (docs/plan-requetes-dans-contrats.md, R1, R5).
   */
  tests: TreeNode[];
  collapsed: string[];
  /** Templates du projet (V4, lot F) : la section « Templates » s'affiche dès qu'il y en a un. */
  templates: TemplateSummary[];
  /** Sections affichées depuis « Plus » (V4, R21). */
  sections: string[];
}

/** Emplacement d'un paramètre : adresse (`?nom=valeur`) ou chemin (`:nom`). */
export type ParamKind = "query" | "path";

/** Paire nom-valeur activable (paramètre, en-tête, champ de formulaire). */
export interface Pair {
  name: string;
  value: string;
  enabled: boolean;
  /** Sans objet pour un en-tête ou un champ de formulaire (`query`). */
  kind: ParamKind;
  /** Description de la ligne (EP2, EP4). */
  description: string;
}

/**
 * Type d'authentification. `inherit` (héritée du dossier) et `other` (digest, OAuth…)
 * sont conservés dans le fichier mais rien n'est envoyé.
 */
export type AuthKind =
  | "none"
  | "basic"
  | "bearer"
  | "apiKey"
  | "inherit"
  | "other"
  | "oauth2"
  | "ntlm"
  /** V5 lot B : WS-Security d'une requête SOAP (`type: wsse`). */
  | "wsse";
export type ApiKeyLocation = "header" | "query";

/** Authentification (`Auth` en Rust, structure plate). */
export interface Auth {
  type: AuthKind;
  username: string;
  password: string;
  token: string;
  name: string;
  value: string;
  location: ApiKeyLocation;
  /** Type OpenCollection d'une authentification `other` (`oauth2`…). */
  other: string;
  /** Lot H : OAuth 2 par identifiants client (`type: oauth2`). */
  oauth2: OAuth2;
  /** V3 lot D (AU3) : domaine Windows d'une authentification NTLM. */
  domain: string;
}

/** Lot H : où le client présente ses identifiants au serveur de jetons. */
export type CredentialsPlacement = "basicAuthHeader" | "body";
/** Lot H : où part le jeton OAuth 2. */
export type TokenPlacement = "header" | "query";

/** Lot H : OAuth 2 par identifiants client (`OAuth2` en Rust, R8). */
/** Flux OAuth 2 : identifiants client (lot H) ou connexion par le navigateur (V3 lot D, AU2). */
export type OAuth2Flow = "clientCredentials" | "authorizationCode";

export interface OAuth2 {
  flow: OAuth2Flow;
  /** Code d'autorisation : page de connexion du serveur. */
  authorizationUrl: string;
  /** Code d'autorisation : adresse de retour ; vide : http://127.0.0.1/callback, port choisi. */
  callbackUrl: string;
  /** Code d'autorisation : PKCE coupé ; par défaut, PKCE S256. */
  pkceDisabled: boolean;
  accessTokenUrl: string;
  clientId: string;
  /** Référence `{{oauth2ClientSecret}}` : la valeur est au coffre (R10). */
  clientSecret: string;
  scope: string;
  credentials: CredentialsPlacement;
  tokenPlacement: TokenPlacement;
  /** Nom de l'en-tête ou du paramètre. */
  tokenName: string;
}

/** Type de corps, commun aux variantes ; `other` (multipart, fichier…) est conservé mais pas envoyé. */
export type BodyKind = "none" | "json" | "text" | "xml" | "form" | "multipart" | "file" | "other";

/** Variante d'un corps (EP3) ; un titre vide pour un corps simple. */
export interface BodyVariant {
  title: string;
  content: string;
  form: Pair[];
  /** V3 lot B : parties d'un formulaire multipart (4.5-b). */
  parts: FormPart[];
  /** V3 lot B : chemin du fichier d'un corps `file`, relatif à la racine du projet (R1). */
  file: string;
  /** V3 lot B : type MIME du fichier d'un corps `file` ; vide : déduit du nom. */
  contentType: string;
}

/** V3 lot B : partie d'un formulaire multipart (4.5-b). */
export interface FormPart {
  name: string;
  /** Texte, ou chemin du fichier (relatif à la racine du projet). */
  value: string;
  /** Partie fichier. */
  file: boolean;
  /** Type MIME écrit ; vide : déduit du nom du fichier. */
  contentType: string;
  enabled: boolean;
  description: string;
}

/** V3 lot B : état d'un fichier d'un corps (`body_files`) : taille, absent, hors du projet. */
export interface BodyFile {
  path: string;
  name: string;
  /** Absente si le fichier est introuvable : l'envoi serait refusé (R3). */
  size?: number;
  sizeLabel: string;
  /** Le chemin sort du projet : signalé (R2). */
  outside: boolean;
  contentType: string;
}

/** Corps : une ou plusieurs variantes, la sélectionnée part à l'envoi (R2). */
export interface Body {
  kind: BodyKind;
  variants: BodyVariant[];
  selected: number;
  /** Type OpenCollection d'un corps `other` (`multipart-form`…). */
  other: string;
}

/** Réglages propres à la requête (EP7) ; `null` : hérité (R3). */
export interface RequestSettings {
  /** Délai en millisecondes ; 0 : aucun délai. */
  timeoutMs: number | null;
  followRedirects: boolean | null;
  maxRedirects: number | null;
  encodeUrl: boolean | null;
}

/** Réglages effectifs, après héritage (`ResolvedSettings`). */
export interface ResolvedSettings {
  timeoutMs: number;
  followRedirects: boolean;
  maxRedirects: number;
  encodeUrl: boolean;
}

/** Type du corps d'une réponse attendue. */
export type ExampleBodyKind = "none" | "json" | "text" | "xml" | "html" | "binary";

/** En-tête d'une réponse attendue. */
export interface ResponseHeader {
  name: string;
  value: string;
}

/** Réponse attendue (EP8) : un exemple OpenCollection. */
export interface Example {
  name: string;
  description: string;
  status: number | null;
  statusText: string;
  headers: ResponseHeader[];
  bodyKind: ExampleBodyKind;
  body: string;
}

/** Ce que la requête hérite de ses dossiers et de la collection (R3, R4). */
export interface Inherited {
  auth: { auth: Auth; source: string } | null;
  headers: { name: string; value: string; source: string }[];
  settings: ResolvedSettings;
  /** Propriétés des dossiers puis variables de la collection, de la plus proche (V4, R15). */
  variables: InheritedVariable[];
}

/** Propriété d'un dossier ou variable de la collection reprise par une requête (V4, R15). */
export interface InheritedVariable {
  name: string;
  value: string;
  /** « dossier « v2 » » ou « projet « Boutique » ». */
  source: string;
  /** Dossier qui la définit ; vide pour la collection. */
  folder: string;
}

/** Opérateurs d'OpenCollection et de Bruno (`Operator` en Rust). */
export type AssertionOperator =
  | "equals"
  | "notEquals"
  | "exists"
  | "contains"
  | "notContains"
  | "lessThan"
  | "lessOrEqual"
  | "greaterThan"
  | "greaterOrEqual"
  | "in"
  | "notIn"
  | "between"
  | "startsWith"
  | "endsWith"
  | "length"
  | "matches"
  | "notMatches"
  | "isNull"
  | "isUndefined"
  | "isEmpty"
  | "isNotEmpty"
  | "isTruthy"
  | "isFalsy"
  | "isJson"
  | "isNumber"
  | "isText"
  | "isBoolean"
  | "isArray";
/** Origine d'une vérification, connue pendant la session seulement. */
export type AssertionOrigin = "proposed" | "manual" | "default";
export type Scalar = boolean | number | string;

/** Vérification d'une requête (R10, R11). */
export interface Assertion {
  /** Identifiant de session, recalculé à chaque lecture du fichier. */
  id: string;
  /** `status`, `responseTime`, `body.chemin`, `headers.nom` ou une autre expression. */
  target: string;
  operator: AssertionOperator;
  value?: Scalar | null;
  origin: AssertionOrigin;
  /** Une vérification désactivée n'est pas évaluée. */
  enabled: boolean;
}

/** Requête éditée, lue d'un fichier OpenCollection : un endpoint. */
export interface RequestDoc {
  name: string;
  /** Description courte (EP1). */
  description: string;
  /** Étiquettes, sans celle du lien au contrat. */
  tags: string[];
  /** V3 : protocole (`info.type`) : `http`, `graphql` ou `websocket`. */
  protocol: Protocol;
  method: HttpMethod;
  url: string;
  params: Pair[];
  headers: Pair[];
  auth: Auth;
  body: Body;
  /** V3 lot A : requête et variables d'une requête GraphQL (4.5-a). */
  graphql: GraphqlBody;
  /** V3 lot C : message, attente et fermeture d'une connexion WebSocket (4.5-c). */
  websocket: WebsocketSpec;
  /** V5 lot A : opération, version, action et options d'une requête SOAP (4.3-f). */
  soap: SoapSpec;
  settings: RequestSettings;
  /** Documentation en Markdown (EP6). */
  docs: string;
  assertions: Assertion[];
  /** Extractions, appliquées après la réponse (lot E, R2 du plan d'ensemble). */
  extractions: Extraction[];
  /** Rang de l'étape dans son dossier (`info.seq`), s'il est écrit. */
  seq?: number;
  /** Réponses attendues (EP8). */
  examples: Example[];
  /** Opération du contrat liée (étiquette `contract:` du fichier, C7). */
  contract?: ContractLink;
  /** Jeu de données lié (étiquette `data:` ou `data-file:`, V4, R11). */
  data?: DataLink;
  /** Parties du fichier conservées sans être gérées par Arnod (scripts, variables…). */
  preserved: string[];
  /** Héritage, calculé à la lecture ; ignoré à l'enregistrement. */
  inherited: Inherited;
}

/** V3 : protocole d'une requête ; `soap` en V5 (écrite en HTTP, le reste dans
 * `extensions.arnod.soap`). */
export type Protocol = "http" | "graphql" | "websocket" | "soap";

/** V5 : version de SOAP (R3). */
export type SoapVersion = "1.1" | "1.2";

/** V5 lot A : requête SOAP (4.3-f). L'enveloppe est le corps `xml`. */
export interface SoapSpec {
  /** Contrat WSDL du projet dont vient l'opération ; vide : écrite à la main. */
  service: string;
  /** Opération du contrat WSDL ; vide : écrite à la main. */
  operation: string;
  version: SoapVersion;
  /** `SOAPAction` (1.1) ou `action` du type de contenu (1.2). */
  action: string;
  /** WS-Addressing : Action, MessageID et To ajoutés à l'envoi (R5). */
  addressing: boolean;
  /** Pièces jointes MTOM, chemins relatifs au projet (R6). */
  attachments: string[];
  /** V5 lot B (3.4-c) : ce que WS-Security ajoute à l'enveloppe (authentification `wsse`). */
  security: WsSecurity;
}

/** V5 lot B (3.4-c, R7, R8) : en-tête `wsse:Security` ajouté à l'enveloppe à chaque envoi. */
export interface WsSecurity {
  /** Jeton d'identité (UsernameToken). */
  usernameToken: boolean;
  /** Mot de passe condensé plutôt qu'en clair. */
  digest: boolean;
  /** Horodatage (`wsu:Timestamp`). */
  timestamp: boolean;
  /** Validité de l'horodatage, en secondes. */
  ttl: number;
  /** Signature du corps et de l'horodatage avec le certificat client de l'environnement. */
  sign: boolean;
}

/** V3 lot C : connexion WebSocket (4.5-c, R7) : le message est écrit dans le fichier, le reste
 * dans `extensions.arnod.websockets` du projet. */
export interface WebsocketSpec {
  /** Message envoyé après la connexion ; vide : aucun. */
  message: string;
  /** Condition sur un message reçu ; absente : aucune attente. */
  wait?: Assertion;
  /** Délai de l'attente, en ms (5 s par défaut). */
  timeoutMs: number;
  /** Fermer la connexion après l'attente. */
  close: boolean;
}

/** V3 lot C : message du fil d'une connexion. */
export interface WsMessage {
  /** ↑ envoyé par Arnod, sinon ↓ reçu. */
  outgoing: boolean;
  /** Heure, en ms depuis 1970. */
  at: number;
  /** Depuis la connexion, en ms. */
  afterMs: number;
  data: string;
}

/** V3 lot C : fil d'une connexion WebSocket (4.5-c). */
export interface WsTranscript {
  messages: WsMessage[];
  /** Durée de la connexion, en ms. */
  connectedMs: number;
  /** Rang du message qui a vérifié l'attente. */
  matched: number | null;
  /** Une attente était écrite. */
  waited: boolean;
  /** L'attente a dépassé son délai. */
  timedOut: boolean;
  /** Connexion fermée (par Arnod ou le serveur). */
  closed: boolean;
  /** Fermée par le serveur, avec son code. */
  closedByServer: number | null;
}

/** V3 lot A : corps d'une requête GraphQL (4.5-a). */
export interface GraphqlBody {
  /** Requête ou mutation. */
  query: string;
  /** Variables en texte JSON (un objet), `{{…}}` permis ; vide : aucune. */
  variables: string;
}

/** V3 lot A : schéma d'un serveur GraphQL lu par introspection, gardé sur le poste (R6). */
export interface GraphqlSchema {
  /** Adresse écrite de la requête qui l'a lu. */
  url: string;
  queryType: string | null;
  mutationType: string | null;
  subscriptionType: string | null;
  types: GraphqlType[];
  /** Lu le (millisecondes depuis 1970). */
  readAt: number;
}

/** V3 lot A : type d'un schéma GraphQL. */
export interface GraphqlType {
  name: string;
  /** `OBJECT`, `INPUT_OBJECT`, `ENUM`, `SCALAR`, `INTERFACE`, `UNION`. */
  kind: string;
  fields: GraphqlField[];
}

/** V3 lot A : champ d'un type, ou argument d'un champ. */
export interface GraphqlField {
  name: string;
  /** Type écrit comme en GraphQL : `[Item!]!`. */
  typeLabel: string;
  typeName: string;
  description: string;
  args: GraphqlField[];
}

/** V3 lot A : proposition à la saisie d'une requête GraphQL. */
export interface GraphqlSuggestion {
  insert: string;
  /** Type montré à droite (`Order`, `ID!`). */
  detail: string;
  kind: SuggestionKind;
  description: string;
}

/** V3 lot A : champ du type courant, ou argument d'un champ. */
export type SuggestionKind = "field" | "argument";

/** Lien d'une requête à une opération de contrat (`ContractLink`). */
export interface ContractLink {
  /** Fichier du contrat : `contracts/petstore.yaml`. */
  file: string;
  /** Clé de l'opération : `GET /pets/{petId}`. */
  operation: string;
}

/** Résultat d'une vérification (V3). */
export interface AssertionResult {
  id: string;
  /** Cible (`body.amount`), ou `contrat` pour la conformité au contrat lié. */
  target: string;
  passed: boolean;
  message: string | null;
  actual: string | null;
  /** Échec ignoré pour le résultat affiché (`docs/plan-fin-premier-usage.md`, R7). */
  ignored: boolean;
}

/** Réponse HTTP reçue. */
export interface HttpResponse {
  status: number;
  statusText: string;
  headers: [string, string][];
  body: string;
  truncated: boolean;
  sizeBytes: number;
  waitMs: number;
  receiveMs: number;
  totalMs: number;
  /** Lot K (5.1-c) : où le temps est passé. */
  timeline: Timeline;
  /** V3 lot C : fil d'une connexion WebSocket ; le corps est alors le message attendu. */
  websocket?: WsTranscript;
}

/** Chronologie d'un envoi (`http::Timeline`, 5.1-c), en ms. */
export interface Timeline {
  /** Résolution DNS ; `null` sans résolution (connexion réutilisée, adresse IP). */
  dnsMs: number | null;
  /** Connexion après le DNS (TCP, puis TLS) ; `null` si une connexion du pool a servi. */
  connectMs: number | null;
  /** Connexion chiffrée (HTTPS). */
  secure: boolean;
  /** Envoi et attente du premier octet, connexion déduite. */
  serverMs: number;
  receiveMs: number;
  totalMs: number;
}

/** Résultat d'un envoi. */
export interface SendOutcome {
  response: HttpResponse;
  assertions: AssertionResult[];
  passed: boolean;
  slow: boolean;
  /** Ce qui est parti, pour l'onglet « Envoyé » (lot E, VD2). */
  sent: Sent | null;
}

/** Variable partagée d'un environnement. */
export interface EnvVariable {
  name: string;
  value: string;
}

/** Couleurs proposées pour un environnement. */
export type EnvironmentColor = "gray" | "blue" | "green" | "orange" | "red" | "purple";

/** Environnement, tel que l'interface l'édite. */
export interface EnvironmentDoc {
  name: string;
  color: string;
  protected: boolean;
  variables: EnvVariable[];
  locals: string[];
}

/** Variable locale ; un secret n'expose jamais sa valeur (R9). */
export interface LocalVarView {
  name: string;
  secret: boolean;
  value: string | null;
  hasValue: boolean;
}

export interface EnvironmentView extends EnvironmentDoc {
  localVars: LocalVarView[];
}

export interface EnvironmentsView {
  environments: EnvironmentView[];
  active: string;
}

/**
 * Utilisation d'un environnement (3.3-a, AM43, `EnvironmentUsage`) : le dernier run fait dessus
 * parmi ceux que le cœur garde.
 */
export interface EnvironmentUsage {
  environment: string;
  /** Numéro du run dans le projet (0 : run gardé par une version précédente). */
  number: number;
  /** Dossier exécuté (`""` : tout le projet). */
  folder: string;
  /** Contrat exécuté, sinon `null`. */
  contract: string | null;
  /** Début du run, en millisecondes depuis l'époque Unix. */
  startedAt: number;
}

/**
 * Nouvel environnement, depuis la fenêtre « Nouvel environnement » (3.3-b, AM34). Équivalent
 * Rust : `environment::NewEnvironment`.
 */
export interface NewEnvironment {
  name: string;
  /** Adresse de base, qui devient la variable `baseUrl` ; vide : aucune. */
  baseUrl: string;
  /** Environnement dont les variables partagées et les noms des locales sont repris. */
  copyFrom: string | null;
  /** Environnement après lequel il prend place ; `null` : en tête de la chaîne. */
  after: string | null;
  protected: boolean;
  /** « Utiliser maintenant » (S10) : l'environnement créé devient l'actif, sauf s'il est protégé. */
  useNow: boolean;
}

/**
 * Portée d'une variable d'environnement : partagée (valeur écrite dans le projet) ou locale
 * (valeur sur le poste, au coffre). Équivalent Rust : `environment::Scope`.
 */
export type VariableScope = "shared" | "local";

/**
 * Environnements après une suppression, et le jeton de « Annuler » (`environment_delete_undo`,
 * ER1). Équivalent Rust : `commands::environments::EnvironmentDeleted`.
 */
export interface EnvironmentDeleted {
  view: EnvironmentsView;
  undoToken: string;
}

export type RunItemStatus =
  | "pending"
  | "running"
  | "passed"
  | "failed"
  | "error"
  | "cancelled"
  /** Non jouée : une étape précédente du test a échoué (lot E, R3). */
  | "skipped";

export interface RunItem {
  path: string;
  name: string;
  method: HttpMethod;
  status: RunItemStatus;
  httpStatus: number | null;
  durationMs: number | null;
  slow: boolean;
  assertions: AssertionResult[];
  error: string | null;
  /** Test dont la requête est une étape (lot E), sinon `null`. */
  test: string | null;
  /** Numéro de l'étape dans son test, à partir de 1. */
  step: number | null;
  /** Valeurs extraites par la ligne, masquées. */
  extracted: ExtractedValue[];
  /** Nature de l'étape (V4) ; une requête pour une ligne d'avant la V4. */
  kind: StepKind;
  /** Identifiant de l'étape dans le schéma de son test. */
  stepId: string | null;
  /** Résumé court : « oui », « 3 tours », « 9/12 », « 3 essais », « 12 cas ». */
  detail: string | null;
  /** Branche prise par une condition. */
  branch: boolean | null;
  /** Passages de l'étape (boucle, attente, Avant chaque test, cas). */
  passes: number;
  /** Phase d'un Avant / Après (R13) et son dossier. */
  hook: HookPhase | null;
  folder: string | null;
  /** Résultat de chaque cas d'un jeu de données (R12). */
  cases: CaseResult[];
  /** Exécution d'une étape IHM : actions, captures, console, réseau (V6 lot C, 4.3-i). */
  ui?: UiRun;
  /** Étape manuelle (V7 lot D1). */
  manual?: ManualRun;
  /** L'erreur vient du réseau : catégorie « environnement » d'un échec (V8, R5). */
  network: boolean;
}

/** Résultat d'un cas d'un jeu de données dans un run (4.7-b bis, R12). */
export interface CaseResult {
  /** Numéro du cas, à partir de 1. */
  number: number;
  /** Valeurs du cas, masquées. */
  values: [string, string][];
  status: RunItemStatus;
  httpStatus: number | null;
  durationMs: number | null;
  assertions: AssertionResult[];
  error: string | null;
}

/** Fin d'un test joué par son schéma (V4, R5). */
export interface TestEnd {
  test: string;
  passed: boolean;
  /** « Fin en échec », « Avant en échec »… */
  reason: string | null;
  /** Identifiant de l'étape qui a arrêté le test. */
  failedStep: string | null;
}

/** Résultat d'un groupe de requêtes d'un run (`RunGroup`, R2). */
export interface RunGroup {
  /** Dossier, ou « Projet » pour la racine. */
  name: string;
  /** Chemin du dossier (vide pour la racine). */
  path: string;
  passed: number;
  /** En échec ou en erreur. */
  failed: number;
  total: number;
}

export interface RunView {
  id: string;
  /** Numéro du run dans le projet (R1) ; 0 pour un run gardé par une version précédente. */
  number: number;
  folder: string;
  environment: string;
  /** Requêtes envoyées en même temps. */
  concurrency: number;
  startedAt: number;
  finishedAt: number | null;
  finished: boolean;
  cancelled: boolean;
  items: RunItem[];
  /** Nom du contrat exécuté (C10), sinon `null`. */
  contract: string | null;
  /** Révision, croissante à chaque changement (R3). */
  revision: number;
  /** Résultat par dossier (R2). */
  groups: RunGroup[];
  /** Verdict de chaque test (lot E, R4). */
  tests: RunTest[];
  /** Fin de chaque test joué par son schéma (V4, R5). */
  ends: TestEnd[];
}

/**
 * Échec d'un test que le statut de ses requêtes ne dit pas (`StatusFailure`,
 * docs/plan-accueil-du-projet.md, R1).
 */
export interface StatusFailure {
  /** Étape en échec (identifiant dans le schéma) ; `null` : aucune étape n'est en cause. */
  step: string | null;
  /** Raison, prête à afficher. */
  reason: string | null;
}

/** Dernière exécution d'une requête, ou verdict d'un test (`RequestStatus`, R4). */
export interface RequestStatus {
  passed: boolean;
  /** Fin de l'exécution, en millisecondes depuis l'époque Unix. */
  at: number;
  /** Code HTTP reçu (4.2-a) ; absent sans réponse et dans un fichier écrit avant lui. */
  httpStatus?: number;
  /** Verdict d'un test seulement : ce qui l'a mis en échec, si ce n'est pas une requête. */
  failure?: StatusFailure;
}

/**
 * Statuts d'un projet (`Statuses`, R5) : par chemin de requête, et par dossier de test pour son
 * verdict.
 */
export type RequestStatuses = Record<string, RequestStatus>;

/** Statuts diffusés par `arnod://statuts` (`StatusesChange`). */
export interface StatusesChange {
  projectId: string;
  statuses: RequestStatuses;
}

/** Réponse sur laquelle proposer des vérifications. */
export interface ProposeInput {
  status: number;
  durationMs: number;
  headers: [string, string][];
  body: string;
}

/** Réponse reçue à reprendre comme réponse attendue (R7). */
export interface ExampleInput {
  status: number;
  statusText: string;
  headers: [string, string][];
  body: string;
}

// ---------------------------------------------------------------------------
// Fenêtres et zones (docs/plan-fenetres-zones.md)
// ---------------------------------------------------------------------------

/** Ce qu'affiche un onglet de contenu (`Content` en Rust). */
export type ContentRef =
  /** L'accueil d'un projet (1.2-d ter, docs/plan-accueil-du-projet.md, PA1). */
  | { kind: "home"; projectId: string }
  | { kind: "request"; projectId: string; path: string }
  | { kind: "run"; projectId: string }
  | { kind: "contract"; projectId: string; path: string }
  /** Résultat de la requête active, dans sa fenêtre (docs/plan-resultat-detachable.md). */
  | { kind: "result" }
  /** Dernier rapport d'import d'un projet (docs/plan-mvp-c-import-bruno.md, 2.3-f). */
  | { kind: "importReport"; projectId: string }
  /** Test du projet, dossier d'étapes (docs/plan-mvp-e-tests-etapes.md, TE2). */
  | { kind: "test"; projectId: string; path: string }
  /** Vue d'un dossier du référentiel, son contenu dans l'ordre d'exécution (4.1-a bis, AM37). */
  | { kind: "folder"; projectId: string; path: string }
  /** Environnements d'un projet (3.3-a, AM43) : la page qui remplace la fenêtre de gestion. */
  | { kind: "environments"; projectId: string }
  /** V5 lot D : un mock du projet, par son nom (3.5-b). */
  | { kind: "mock"; projectId: string; name: string }
  /** V7 lot A : un produit (6.1-a), ou l'une de ses versions métier (6.1-b). */
  | { kind: "product"; projectId: string; product: string; version: string | null }
  /** V7 lot B : référentiel d'exigences (6.2-a) ou un dossier (6.2-a bis), `""` : la racine. */
  | { kind: "requirements"; projectId: string; folder: string }
  /** V7 lot B : une exigence (6.2-b) ; `id` nul : « Nouvelle exigence » (6.2-a ter). */
  | { kind: "requirement"; projectId: string; id: string | null; folder: string }
  /** V7 lot C1 : validation d'une version métier (6.3-a). */
  | { kind: "validation"; projectId: string; version: string }
  /** V7 lot C1 : une campagne (6.3-c, 6.3-d, 6.3-f). */
  | { kind: "campaign"; projectId: string; version: string; id: string }
  /** V7 lot C1 : un plan de test (6.3-e) ; `id` nul : nouveau plan. */
  | { kind: "testPlan"; projectId: string; id: string | null }
  /** V7 lot E1 : anomalies d'une version et d'un environnement (6.4-b) ; nuls : toutes. */
  | {
      kind: "anomalies";
      projectId: string;
      version: string | null;
      environment: string | null;
    }
  /** V7 lot E1 : une anomalie (6.4-c à 6.4-e). */
  | { kind: "anomaly"; projectId: string; id: string }
  | { kind: "pv"; projectId: string; version: string; number: number }
  | { kind: "dashboard"; projectId: string }
  | { kind: "review"; projectId: string }
  | { kind: "agent"; projectId: string; generation: string; title: string }
  | { kind: "security"; projectId: string; contract: string }
  | { kind: "load"; projectId: string; test: string };

/**
 * Ce que montre l'onglet d'un test ou d'un contrat à côté de sa liste. Un test : une étape requête
 * par le chemin de sa requête, une autre nature par son identifiant dans le schéma
 * (docs/plan-test-une-page.md, R1). Un contrat : un endpoint par le chemin de sa requête, une
 * opération sans requête par sa clé (docs/plan-contrat-une-page.md, R1).
 */
export type ShownStep = { kind: "request"; path: string } | { kind: "other"; id: string };

/** Onglet de contenu d'une zone (`Tab`). */
export interface ContentTab {
  id: string;
  content: ContentRef;
  /** Onglet d'aperçu (1.3-a) : ouvert d'un simple clic, remplacé par le prochain aperçu. */
  preview: boolean;
  /** Page en liste et détail (test, contrat, campagne…) : élément choisi, absent sans choix (R1). */
  step?: ShownStep;
}

/** Place du résultat d'une requête dans sa zone (F6). */
export type Placement = "auto" | "right" | "below";

/** Orientation d'une séparation : `row` côte à côte, `column` l'une sous l'autre. */
export type Axis = "row" | "column";

/** Côté d'une nouvelle zone (F2, F3). */
export type Side = "right" | "bottom";

/** Découpages du menu Fenêtre › Dispositions (F7). */
export type LayoutPreset = "one" | "twoColumns" | "twoRows" | "three" | "four";

/** Zone : onglets, onglet actif, place du résultat. */
export interface ZoneView {
  id: string;
  tabs: ContentTab[];
  activeTab: string | null;
  placement: Placement;
  /** Onglets dans l'ordre d'utilisation, le plus récent d'abord (Ctrl+Tab, 1.3-c). */
  recent: string[];
}

/** Nœud de la disposition : une zone ou une séparation (`Node`). */
export type LayoutNode =
  | ({ kind: "zone" } & ZoneView)
  | {
      kind: "split";
      id: string;
      axis: Axis;
      /** Part de `first`, entre 0,1 et 0,9. */
      ratio: number;
      first: LayoutNode;
      second: LayoutNode;
    };

/** Disposition d'une fenêtre (`Layout`). */
export interface WindowLayout {
  root: LayoutNode;
  activeZone: string;
}

/** Rôle d'une fenêtre (`WindowKind`). */
export type WindowKind = "main" | "content" | "sidebar";

/** Position et taille logiques d'une fenêtre (`Bounds`). */
export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** État d'une fenêtre (`WindowState`). */
export interface WindowView {
  label: string;
  kind: WindowKind;
  /** Zones ; `null` pour la barre latérale détachée. */
  layout: WindowLayout | null;
  /** Fenêtre de contenu : suit la sélection (sinon épinglée). */
  follow: boolean;
  /** Fenêtre principale : largeur de la barre latérale, en pixels. */
  sidebarWidth: number;
  /** Fenêtre principale : barre latérale détachée. */
  sidebarDetached: boolean;
  bounds: WindowBounds | null;
  /** Fenêtre principale : barre latérale masquée (Ctrl+\, 1.4-j). */
  sidebarHidden: boolean;
}

/** Toutes les fenêtres (`WindowsFile`), aussi diffusé par `arnod://fenetres`. */
export interface WindowsSnapshot {
  version: number;
  windows: WindowView[];
}

/** Fenêtre appelante et état de toutes les fenêtres (`WindowContext`). */
export interface WindowContext {
  label: string;
  windows: WindowsSnapshot;
  /** Requête active, que suit la fenêtre de résultat (D2). */
  activeRequest: ActiveRequest | null;
}

/** Requête active (`ActiveRequest`), diffusée par `arnod://requete-active`. */
export interface ActiveRequest {
  projectId: string;
  path: string;
}

/** Dernier envoi d'une requête (`RequestResult`), gardé par le cœur (R5). */
export interface RequestResult {
  projectId: string;
  path: string;
  sending: boolean;
  outcome: SendOutcome | null;
  error: string | null;
  /** Lot H : échec réseau classé (5.1-i). */
  failure?: NetworkFailure;
  /** Réception de la réponse, en millisecondes depuis l'époque Unix. */
  receivedAt: number | null;
  /** Requête telle qu'envoyée (lot E, R12), `null` avant le premier envoi réussi. */
  request: RequestDoc | null;
}

/** Envoi diffusé par `arnod://resultat` (`ResultChange`). */
export interface ResultChange {
  result: RequestResult;
  /** Fenêtre à l'origine de l'envoi, qui l'a déjà appliqué. */
  origin: string;
}

/** Réponse effacée (`response_clear`) et jeton de `response_clear_undo` (E3, X11). */
export interface ClearedResult {
  result: RequestResult;
  /** Absent quand il n'y avait rien à effacer. */
  undoToken: string | null;
}

/**
 * Run démarré ou avancé, diffusé par `arnod://run` (`RunChange`) : toutes les fenêtres le suivent
 * (R7). `origin` vide : avancement diffusé par le cœur (R3 de la fin du premier usage).
 */
export interface RunChange {
  projectId: string;
  run: RunView;
  origin: string;
}

/** Partie d'un projet modifiée (`ProjectScope`). */
export type ProjectScope =
  "tree" | "request" | "environments" | "contracts" | "mocks" | "steps" | "recette";

/** Modification d'un projet diffusée par `arnod://projet` (`ProjectChange`). */
export interface ProjectChange {
  projectId: string;
  scope: ProjectScope;
  path: string | null;
  /** Fenêtre à l'origine du changement, qui l'a déjà appliqué. */
  origin: string;
  /** Requêtes ou dossiers renommés ou déplacés : les éditeurs suivent (plan qualité, IN5). */
  renamed: RenamedFile[];
  /** Requêtes ou dossiers retirés (corbeille, autre projet) : leurs éditeurs sont oubliés. */
  removed: string[];
}

// --- Contrats de services (docs/plan-contrats-services.md) ---

/** Famille de spécification d'un contrat (`SpecKind`). */
export type SpecKind = "openApi3" | "swagger2" | "wsdl";

/** Contrat de la barre latérale (`ContractSummary`). */
export interface ContractSummary {
  /** Contrat déduit des échanges réels (`x-arnod-deduced`) : version non affichée. */
  deduced: boolean;
  /** V5 : contrat WSDL (service SOAP). */
  wsdl: boolean;
  /** Chemin relatif au projet : `contracts/petstore.yaml`. */
  path: string;
  name: string;
  version: string;
  operationCount: number;
  /** Fichier illisible (R10) : la raison. */
  error: string | null;
  /** Ressources, opérations et requêtes liées, pour la barre latérale (R2, R3). */
  resources: ResourceView[];
  /** Requêtes liées sans opération dans le contrat, ou contrat illisible (R4). */
  unplaced: LinkedView[];
}

/** Ressource d'un contrat : premier segment du chemin de ses opérations (`ResourceView`). */
export interface ResourceView {
  /** `/pets`, ou `/` pour la racine. */
  path: string;
  operations: OperationNode[];
}

/** Opération d'une ressource et ses requêtes liées ; la première est l'endpoint (`OperationNode`). */
export interface OperationNode {
  key: string;
  method: string;
  path: string;
  summary: string | null;
  /** Méthode envoyable : une requête peut être créée. */
  supported: boolean;
  requests: LinkedView[];
}

/** Requête liée, telle que la barre latérale la montre (`LinkedView`). */
export interface LinkedView {
  path: string;
  name: string;
  method: HttpMethod;
  /** Réponses attendues, dans l'ordre du fichier (docs/plan-mvp-d-barre-laterale.md, R2). */
  examples: ExampleRef[];
}

/** Réponse attendue d'une requête liée, pour la barre latérale (`ExampleRef`, 3.2-a3). */
export interface ExampleRef {
  /** Position dans `examples` de la requête. */
  index: number;
  status: number | null;
  name: string;
}

/** Opération affichée dans l'onglet du contrat (`OperationView`). */
export interface OperationView {
  key: string;
  method: string;
  path: string;
  summary: string | null;
  operationId: string | null;
  tag: string | null;
  deprecated: boolean;
  /** Méthode envoyable (TRACE ne l'est pas). */
  supported: boolean;
  externalRefs: boolean;
  /** Requêtes liées, dans l'ordre de l'arborescence : la première est l'endpoint (R4). */
  requests: LinkedView[];
}

/** Requête liée dont l'opération n'est plus dans le contrat (R11), ou dont le contrat est illisible. */
export interface OrphanView {
  path: string;
  name: string;
  operation: string;
}

/** Contrat affiché dans son onglet (`ContractView`). */
export interface ContractView {
  /** Contrat déduit des échanges réels (`x-arnod-deduced`). */
  deduced: boolean;
  path: string;
  name: string;
  version: string;
  kind: SpecKind | null;
  specVersion: string;
  description: string | null;
  servers: string[];
  source: string;
  error: string | null;
  operations: OperationView[];
  orphans: OrphanView[];
}

/** Origine d'un contrat ajouté (`ContractSource`). */
export type ContractSource =
  /** Fichier glissé sur l'accueil du projet (PA4) : jamais lu comme une adresse. */
  | { kind: "file"; name: string; text: string }
  | { kind: "text"; text: string }
  | { kind: "url"; url: string }
  | { kind: "template"; name: string };

/** Opération sans requête créée, et pourquoi. */
export interface SkippedOperation {
  operation: string;
  reason: string;
}

/** `baseUrl` renseignée à la création des requêtes (R8). */
export interface BaseUrlSet {
  environment: string;
  value: string;
}

/** Bilan de « Créer les requêtes » (`GenerateReport`). */
export interface GenerateReport {
  folder: string;
  created: string[];
  skipped: SkippedOperation[];
  baseUrl: BaseUrlSet | null;
}

/*
 * Catalogue des étapes et essais (docs/plan-accueil-non-classes.md).
 * Équivalents Rust dans `src-tauri/src/steps/` et `src-tauri/src/commands/trial.rs`.
 */

/**
 * Famille d'une nature d'étape, qui donne sa couleur.
 *
 * Équivalent Rust : `Family` (`steps/definition.rs`) ; un test vérifie la concordance.
 */
export type StepFamily = "calls" | "data" | "messages" | "jobs" | "interface" | "code" | "files";

/** Nature d'un champ de formulaire. Équivalent Rust : `FieldKind`. */
export type StepFieldKind = "choice" | "text" | "multiline" | "secret";

/** Moteur d'une nature (`Engine`). */
export type StepEngine =
  | { kind: "builtin"; id: string; abi: number }
  | { kind: "wasm"; module: string; sha256: string; abi: number };

/** Champ principal, saisi dans l'entrée de l'accueil (`Subject`). */
export interface StepSubject {
  key: string;
  label: string;
  placeholder: string;
}

/** Condition d'affichage d'un champ (`VisibleWhen`). */
export interface StepVisibleWhen {
  key: string;
  in: string[];
}

/** Champ déclaratif du formulaire d'une nature (`Field`). */
export interface StepField {
  key: string;
  label: string;
  kind: StepFieldKind;
  default: string | null;
  placeholder: string | null;
  hint: string | null;
  options: string[];
  visibleWhen: StepVisibleWhen | null;
}

/** Règle de reconnaissance (`Rule`), affichée dans la fiche d'une nature. */
export type StepRule =
  | { kind: "url"; schemes: string[]; methodField: string | null }
  | { kind: "keywords"; words: string[] }
  | { kind: "prefix"; text: string }
  | { kind: "suffix"; text: string }
  | { kind: "curl" };

/** Nature d'étape disponible (`StepNature`). */
export interface StepNature {
  format: number;
  id: string;
  version: string;
  name: string;
  title: string;
  /** Ce que l'étape manipule, en un mot, après le nom : « REST · requête » (2.1-a ter). */
  noun: string;
  description: string;
  family: StepFamily;
  publisher: string;
  engine: StepEngine;
  /** Verbe du bouton : « Envoyer », « Exécuter »… */
  action: string;
  subject: StepSubject;
  detect: StepRule[];
  form: StepField[];
  /** Adresses que le moteur peut joindre, tirées des champs (V6, R5). */
  network?: StepNetworkAccess[];
  /** Champs dont la valeur est un fichier du projet (`.proto`), lu par le cœur (V6 lot F). */
  files?: string[];
  /** Livrée avec Arnod (toujours dans un projet) ou du catalogue (V6, R3). */
  origin: StepOrigin;
  /** Son moteur est livré : elle s'exécute dans un test. */
  runnable: boolean;
  /** Elle s'essaie depuis l'accueil (`trial_send`). */
  trial: boolean;
  /** Dans le projet demandé : toujours présente ou épinglée. */
  inProject: boolean;
  /** Version épinglée dans le projet. */
  pinned: string | null;
  /** Une version plus récente que l'épinglée est au catalogue (R4). */
  update: boolean;
  /** Arrivée depuis la dernière visite du catalogue (4.4-a). */
  new: boolean;
  /** Relue par l'équipe Arnod. */
  reviewed: boolean;
  /** Nombre de projets qui l'utilisent, selon la source. */
  projects: number;
  /** Ce qu'elle demande (4.4-d). */
  requires: string[];
  /** Dépôt de ses sources. */
  repository: string | null;
}

/** Adresse permise au moteur : la valeur du champ `field`, port `port` par défaut. */
export interface StepNetworkAccess {
  field: string;
  port: number;
}

/** Tableau rendu par une étape (`Table`) : lignes d'une requête SQL… */
export interface StepTable {
  columns: string[];
  /** Cellules en texte ; `null` pour une valeur nulle. */
  rows: (string | null)[][];
  /** Lignes renvoyées (le tableau peut en montrer moins). */
  total: number;
  /** La limite de la nature a coupé le résultat. */
  truncated: boolean;
}

/** Réponse de `steps_run` : résultat d'une nature du catalogue (V6 lot B, 2.1-a ter). */
export interface StepRunResult {
  ok: boolean;
  /** « 3 lignes · 12 ms », « UPDATE 1 · 8 ms ». */
  summary: string;
  /** Pourquoi l'étape a échoué. */
  message?: string;
  /** Code d'erreur du service (SQLSTATE…). */
  code?: string;
  table?: StepTable;
  /** Sortie d'un traitement (Batch), coupée à 64 Ko. */
  output?: string;
  durationMs: number;
}

/** Origine d'une nature (`Origin`). */
export type StepOrigin = "builtin" | "catalog";

/** Provenance de l'index en service (`IndexOrigin`). */
export type StepIndexOrigin = "embedded" | "downloaded";

/** Source des définitions (`CatalogSource`). */
export interface StepCatalogSource {
  name: string;
  /** Version de l'index en service, `AAAA.MM.JJ`. */
  updated: string;
  /** Index embarqué ou téléchargé et vérifié. */
  origin: StepIndexOrigin;
  /** Une source et sa clé sont fournies à cette version d'Arnod. */
  configured: boolean;
  /** Dernière vérification (ms depuis l'époque Unix). */
  checkedAt: number | null;
}

/** Issue de « Vérifier maintenant » (`CheckOutcome`). */
export type StepCheckOutcome = "updated" | "current" | "notConfigured";

/** Réponse de `steps_check`. */
export interface StepCheck {
  outcome: StepCheckOutcome;
  message: string;
}

/** Réponse de `steps_catalog`. */
export interface StepCatalog {
  source: StepCatalogSource;
  natures: StepNature[];
}

/** Réponse de `steps_detect` : nature reconnue, champ principal et valeurs lues. */
export interface Detection {
  nature: string;
  subject: string;
  values: Record<string, string>;
  /** Commande cURL reconnue : secrets retirés des en-têtes, options signalées. */
  curl?: CurlImport;
}

/** Réponse de `trial_send` : l'essai enregistré dans « Non classés ». */
export interface TrialResult {
  snapshot: CatalogSnapshot;
  projectId: string;
  /** Requête « Essai N », relative au projet. */
  path: string;
  /** Contrat déduit (`contracts/…`). */
  contract: string;
  outcome: SendOutcome;
}

// --- Lot A - Réponse (docs/plan-mvp-a-reponse.md, écran 5.1-b bis) -------------------------

/**
 * Format d'affichage d'un corps de réponse, détecté d'après `content-type` (R1).
 *
 * Équivalent Rust : `ResponseFormat` (`src-tauri/src/response/format.rs`).
 */
export type ResponseFormat = "json" | "xml" | "html" | "text";

/** Nature d'un jeton de la mise en forme, pour sa couleur (`TokenKind`). */
export type TokenKind =
  | "key"
  | "string"
  | "number"
  | "literal"
  | "punct"
  | "tag"
  | "attr"
  | "attrValue"
  | "comment"
  | "text";

/** Morceau d'une ligne mise en forme (`Token`). */
export interface BodyToken {
  text: string;
  kind: TokenKind;
  /** Chemin canonique de la valeur JSON (`$.items[0].sku`), comme ceux du filtre. */
  path?: string;
}

/** Réponse de `response_render` (`RenderedBody`). */
export interface RenderedBody {
  /** Format appliqué : celui choisi, sinon celui détecté. */
  format: ResponseFormat;
  detected: ResponseFormat;
  lines: BodyToken[][];
  /** Pourquoi le corps est montré sans mise en forme. */
  notice: string | null;
}

/** Nœud de l'aperçu HTML (`HtmlNode`) : balises sûres, sans attribut. */
export type HtmlNode =
  { kind: "text"; text: string } | { kind: "element"; tag: string; children: HtmlNode[] };

/** Correspondance du filtre JSONPath (`FilterMatch`). */
export interface FilterMatch {
  path: string;
  /** Valeur en JSON compact, raccourcie au-delà de 200 caractères. */
  value: string;
  /** Vérification tirée de la valeur ; absente pour un nom qui ne s'écrit pas en notation pointée. */
  assertion: Assertion | null;
}

/** Réponse de `response_filter` (`FilterResult`). */
export interface FilterResult {
  matches: FilterMatch[];
  /** Nombre total de correspondances (500 renvoyées au plus). */
  total: number;
  /** Expression invalide ou corps non JSON, en français. */
  error: string | null;
}

// --- Lot B : saisie, texte et cURL (docs/plan-mvp-b-saisie-curl.md) ------------

/** Environnement qui définit une variable inconnue de l'environnement actif (`VariableSource`). */
export interface VariableSource {
  environment: string;
  /** Valeur d'une variable partagée ; `null` pour une variable locale. */
  value: string | null;
}

/** Variable utilisée par la requête et absente de l'environnement actif (R2). */
export interface UnknownVariable {
  name: string;
  definedIn: VariableSource[];
}

/** D'où vient un en-tête ajouté à l'envoi (`AddedOrigin`). */
export type AddedOrigin = "auth" | "body" | "client";

/** En-tête ajouté par Arnod à l'envoi (R3), montré grisé. */
export interface AddedHeader {
  name: string;
  /** Valeur, secret masqué, ou ce qui la donne (« calculé à l'envoi »). */
  value: string;
  origin: AddedOrigin;
  /** Dossier ou collection d'une authentification héritée. */
  source: string | null;
}

/**
 * Variable connue proposée à la frappe de `{{` (5.1-h) : la source qui l'emporte à l'envoi
 * (« Recette », « locale », « dossier « v2 » », « extraite avant », « jeu de données ») et sa
 * valeur, jamais celle d'un secret.
 */
export interface KnownVariable {
  name: string;
  source: string;
  value: string | null;
  secret: boolean;
}

/** Réponse de `request_input` : variables connues et inconnues, en-têtes ajoutés. */
export interface RequestInput {
  environment: string;
  /** Variables connues : environnement actif, dossiers et collection (R1). */
  known: string[];
  /** Les mêmes avec leur source, pour la liste ouverte à la frappe de `{{` (5.1-h). */
  variables: KnownVariable[];
  /** Variables utilisées et inconnues, valeurs dynamiques `$…` exclues (R2). */
  unknown: UnknownVariable[];
  added: AddedHeader[];
  /** Lot K (4.2-c) : secrets saisis en clair dans l'authentification. */
  secrets: ClearSecret[];
}

/** Réponse de `request_curl` : la requête en commande cURL (R8 à R10). */
export interface CurlCopy {
  command: string;
  /** Environnement dont les variables sont résolues. */
  environment: string;
}

/** Écriture d'une liste en texte (`PairsFormat`) : `Nom: valeur` ou `nom=valeur`. */
export type PairsFormat = "header" | "query";

/** Ligne illisible d'une liste en texte. */
export interface TextError {
  /** Numéro de la ligne, à partir de 1. */
  line: number;
  message: string;
}

/** Réponse de `pairs_from_text` (R12, R13). */
export interface PairsText {
  pairs: Pair[];
  errors: TextError[];
}

/** Secret retiré d'une commande cURL collée (`Secret`), gardé au coffre à l'envoi. */
export interface CurlSecret {
  /** Variable locale qui le remplace (`token`). */
  name: string;
  value: string;
  /** En-tête d'où il vient. */
  header: string;
}

/** Option cURL sans équivalent (`Ignored`), signalée (R6). */
export interface CurlIgnored {
  option: string;
  reason: string;
}

/** Ce qu'une commande cURL collée a donné en plus des valeurs (`CurlImport`). */
export interface CurlImport {
  secrets: CurlSecret[];
  ignored: CurlIgnored[];
}

// ---------------------------------------------------------------------------
// Lot C - Import Bruno (docs/plan-mvp-c-import-bruno.md)
// ---------------------------------------------------------------------------

/** Format reconnu par l'import (`SourceFormat`). */
/** `soapui` : projet SoapUI `*-soapui-project.xml` (V5 lot C, 2.3-e). */
export type ImportFormat = "bruno" | "openCollection" | "openApi" | "postman" | "soapui";

/** Réponse de `import_detect` : ce que l'import a reconnu, avant toute écriture. */
export interface ImportSource {
  /** Dossier (ou fichier, pour un contrat) à importer. */
  path: string;
  format: ImportFormat;
  /** Nom de la collection, du projet, ou titre du contrat. */
  name: string;
  /** Ce que la conversion reprendra ; `requests` compte les opérations d'un contrat. */
  counts: ImportCounts;
  /** Fichiers `.bru` lus. */
  files: number;
  /** Environnements de la collection (Bruno), dans son ordre (2.3-b, AM41). */
  environments: SourceEnvironment[];
  /**
   * Variables partagées dont le nom ressemble à un secret (jeton, mot de passe, clé d'API…) :
   * avec `secretsLocal`, elles deviennent des variables locales, valeur au coffre.
   */
  secrets: string[];
}

/** Un fichier déposé sur la fenêtre, tel que la fenêtre peut le lire (jamais son adresse). */
export interface DroppedFile {
  /** Son nom, précédé de ses dossiers s'il vient d'un dossier déposé : `boutique/orders/get.bru`. */
  path: string;
  /** Son texte ; `null` : ce n'en est pas un (image, archive, classeur). */
  text: string | null;
}

/** Réponse de `import_dropped` : que faire de ce qui a été déposé. */
export interface Dropped {
  /** Contrats à ajouter au projet, par leur chemin déposé. */
  contracts: string[];
  /** Ce qu'« Importer » montre, déjà reconnu ; son chemin est celui d'une copie de travail. */
  source: ImportSource | null;
  refusals: DropRefusal[];
}

/** Un fichier ou un dossier déposé qu'Arnod ne prend pas. */
export interface DropRefusal {
  name: string;
  /** Pourquoi, et quoi en faire. */
  message: string;
  /** C'est un projet : « Ouvrir un dossier… » le prend, là où il est. */
  openFolder: boolean;
}

/** Environnement d'une collection, tel que l'import le reprendra (2.3-b, AM41). */
export interface SourceEnvironment {
  name: string;
  /** Noms de ses variables actives, partagées et locales. */
  variables: string[];
}

/** Choix de la fenêtre « Importer » (2.3-b, AM41). Équivalent Rust : `import::ImportOptions`. */
export interface ImportOptions {
  /**
   * Environnement du projet qui reçoit chaque environnement de la collection ; un environnement
   * sans choix garde son nom (complété s'il existe, sinon créé).
   */
  environments: EnvironmentChoice[];
  /** Valeurs qui ressemblent à des secrets en variables locales, au coffre du système. */
  secretsLocal: boolean;
}

/** Un environnement de la collection (`from`) et celui du projet qui le reçoit (`to`). */
export interface EnvironmentChoice {
  from: string;
  to: string;
}

/** Destination d'un import (`ImportTarget`). */
export type ImportTarget =
  | { kind: "newProject"; location: string | null; workspaceId: string | null }
  | { kind: "project"; projectId: string };

/** Nature d'un élément du rapport (`ItemKind`). */
export type ImportItemKind =
  | "tests"
  | "preRequest"
  | "postResponse"
  | "env"
  | "auth"
  | "body"
  | "request"
  | "assertion"
  | "extraction"
  | "option"
  /** Script Groovy de SoapUI : une étape à réécrire (2.3-e). */
  | "groovy"
  /** Interface WSDL de SoapUI : un contrat de service. */
  | "contract";

/**
 * Suite à donner à un élément du rapport (`ItemStatus`) ; `accepted` et `replaced` : script
 * retiré du fichier, sans lui ou remplacé par une assertion (AM42) ; `verified` : script Postman
 * gardé et relu (« Marquer comme vérifié », 2.3-d) ; `toRewrite` : étape Groovy à réécrire (2.3-e).
 */
export type ImportItemStatus =
  | "notRun"
  | "toFill"
  | "toCheck"
  | "skipped"
  | "stored"
  | "accepted"
  | "replaced"
  | "verified"
  | "toRewrite";

/** Étape d'un test ou d'un Avant / Après désignée par le rapport (SoapUI, 2.3-e). */
export interface ImportStepRef {
  /** Test, ou dossier d'un Avant / Après, relatif à la racine du projet. */
  path: string;
  phase?: HookPhase;
  id: string;
}

/** Ligne d'une proposition sans code (« Assertion · total · supérieur à · 0 »). */
export interface ProposalRow {
  kind: string;
  cells: string[];
  note?: string;
}

/** Ce qu'Arnod comprend d'un script à réécrire, et sa proposition quand tout est couvert. */
export interface RewriteProposal {
  covered: number;
  total: number;
  /** Vide : le script se réécrit à la main. */
  rows: ProposalRow[];
}

/** Élément signalé par l'import, avec son fichier d'origine. */
export interface ImportReportItem {
  kind: ImportItemKind;
  status: ImportItemStatus;
  name: string;
  /** Dossier ou environnement ; vide à la racine. */
  place: string;
  /** Fichier d'origine, relatif à la collection. */
  file: string;
  /** Bloc d'origine (`tests`, `auth:oauth2`…). */
  block: string | null;
  /** Requête créée dans le projet, relative à sa racine. */
  request: string | null;
  detail: string;
  /** Contenu d'origine (script, valeur). */
  code: string | null;
  /** Étape à réécrire (SoapUI, 2.3-e). */
  step?: ImportStepRef;
  /** Proposition sans code d'une étape à réécrire (SoapUI, 2.3-e). */
  proposal?: RewriteProposal;
}

/** Exemple de conversion sans code. */
export interface ConversionExample {
  before: string;
  after: string;
}

/** Comptes du rapport (`ImportCounts`). */
export interface ImportCounts {
  folders: number;
  requests: number;
  environments: number;
  assertions: number;
  extractions: number;
  secrets: number;
  dynamicValues: number;
  scripts: number;
  /** Contrats WSDL repris (SoapUI). */
  contracts: number;
  /** Étapes à réécrire (Groovy de SoapUI). */
  rewrites: number;
  /** Étapes à réécrire avec une proposition sans code. */
  proposals: number;
}

/** Rapport d'import (2.3-f), gardé sur le poste. */
export interface ImportReport {
  collection: string;
  format: ImportFormat;
  source: string;
  sourceFiles: number;
  projectId: string;
  projectName: string;
  /** Dossier créé dans un projet existant ; `null` pour un nouveau projet. */
  folder: string | null;
  /** Millisecondes depuis 1970. */
  importedAt: number;
  counts: ImportCounts;
  items: ImportReportItem[];
  examples: ConversionExample[];
}

/** Réponse de `import_run`. */
export interface ImportDone {
  projectId: string;
  /** Nouvel instantané si le catalogue a changé. */
  snapshot: CatalogSnapshot | null;
  report: ImportReport | null;
  /** Contrat ajouté (OpenAPI), relatif au projet. */
  contract: string | null;
}

/**
 * Suite donnée à un script du rapport (2.3-f, AM42 ; `verified` : « Marquer comme vérifié » d'un
 * script Postman, 2.3-d ; `proposal` et `javascript` : « Accepter la proposition » et « Réécrire en
 * JavaScript » d'une étape Groovy, 2.3-e). Équivalent Rust : `ScriptChoice`.
 */
export type ScriptChoice = "accept" | "replace" | "verified" | "proposal" | "javascript";

/** Réponse de `import_script` : le rapport à jour et le jeton de « Annuler ». */
export interface ScriptResolved {
  report: ImportReport;
  undoToken: string;
}

// ---------------------------------------------------------------------------
// Lot E : tests et étapes (docs/plan-mvp-e-tests-etapes.md)
// ---------------------------------------------------------------------------

/** Extraction (`Extraction`) : une valeur de la réponse rangée dans une variable (R7). */
export interface Extraction {
  /** Nom de la variable (`client.id`). */
  name: string;
  /** `body.id`, `headers.Location`, `status`, ou `request.body.ref` pour une valeur envoyée. */
  source: string;
  enabled: boolean;
  /** Portée de la variable, `variable.scope` de l'action (4.2-b bis, AM44). */
  scope: ExtractionScope;
}

/**
 * Portée d'une variable extraite (`ExtractionScope`) : `runtime` (le test) ou `environment`
 * (gardée aussi en variable locale de l'environnement de l'envoi) ; `request`, `folder` et
 * `collection`, écrites par Bruno ou à la main, sont gardées et appliquées comme `runtime`.
 */
export type ExtractionScope = "runtime" | "environment" | "request" | "folder" | "collection";

/** Valeur extraite à un envoi (`ExtractedValue`). */
export interface ExtractedValue {
  name: string;
  source: string;
  /** `null` : source absente, la variable n'est pas remplie. */
  value: string | null;
  message: string | null;
}

/** Valeur dynamique tirée (`DrawnValue`, R9, R10). */
export interface DrawnValue {
  /** Nom avec son `$` : `$randomUUID`. */
  name: string;
  value: string;
  /** Source de la valeur envoyée (`request.body.ref`), pour « Garder ». */
  source: string | null;
}

/**
 * D'où vient une variable lue par un envoi (`UsedSource`, AM29) : variable partagée de
 * l'environnement, variable locale de cet environnement, ou valeur extraite (variable d'exécution).
 */
export type UsedSource = "environment" | "local" | "extracted";

/** Variable lue par un envoi (`UsedVariable`) ; un secret est masqué. */
export interface UsedVariable {
  name: string;
  value: string;
  source: UsedSource;
}

/** Ce qui est parti (`Sent`, VD2). */
export interface Sent {
  /** Environnement de l'envoi, sur la ligne d'état de la réponse (5.1-b, AM28). */
  environment: string;
  method: string;
  url: string;
  headers: [string, string][];
  body: string | null;
  drawn: DrawnValue[];
  used: UsedVariable[];
  extracted: ExtractedValue[];
  /** Jeton OAuth 2 ajouté à l'envoi, s'il y en a un (3.4-b, AM35). */
  oauth2: SentToken | null;
}

/** Jeton OAuth 2 d'un envoi (`SentToken`), jamais sa valeur. */
export interface SentToken {
  tokenUrl: string;
  status: TokenStatus | null;
}

/** Verdict d'un test dans un run (`RunTest`, R4). */
export interface RunTest {
  path: string;
  name: string;
  status: RunItemStatus;
  steps: number;
  passed: number;
  /** Étape qui a arrêté le test (R3). */
  failedStep: number | null;
  /** Pourquoi il est en échec, dès qu'il l'est. */
  failure?: TestFailure;
}

/**
 * Pourquoi un test est en échec (`docs/plan-recette-courte.md`, R4) : son étape fautive, absente si
 * le test s'est arrêté sans elle, et la cause (« headers.Location — en-tête absent »).
 */
export interface TestFailure {
  stepNumber: number | null;
  step: string | null;
  cause: string;
}

/** Étape d'un test (`StepView`). */
export interface StepView {
  path: string;
  /** Nom du fichier dans le dossier du test : l'étape requête du schéma qui le joue (V4). */
  file: string;
  name: string;
  method: HttpMethod | null;
  url: string;
  /** Variables extraites par l'étape. */
  extractions: string[];
  invalid: boolean;
  /** V5 : protocole de la requête (« SOAP » sur la ligne de l'étape, 4.3-f). */
  protocol: Protocol;
  /** V5 : service, opération et options d'une étape SOAP. */
  soap?: SoapSpec;
}

/** Test ouvert dans un onglet (`TestView`, TE2). */
export interface TestView {
  path: string;
  name: string;
  /** Le dossier est un test ; sinon il range des dossiers. */
  test: boolean;
  /** Requêtes du test, celles de ses attentes comprises. */
  steps: StepView[];
  /** Schéma réconcilié (V4, R2) ; vide pour un dossier qui n'est pas un test. */
  flow: Flow;
  /** Ce que chaque étape du schéma lit et extrait (4.3-a, 4.3-c). */
  info: FlowStepInfo[];
}

/** Étape retirée d'un test (`commands::flows::StepRemoved`, ER1). */
export interface StepRemoved {
  view: TestView;
  /** Jeton de « Annuler » (`tree_batch_undo`). */
  undoToken: string;
}

/** Réponse de `tree_create_test` (`CreatedTest`, NT1). */
export interface CreatedTest {
  folder: string;
  step: string;
}

/**
 * Secret d'une commande cURL rangé au coffre (`KeptSecret`), jamais sa valeur
 * (docs/plan-accueil-du-projet.md, R3).
 */
export interface KeptSecret {
  /** Variable locale secrète qui le remplace (`token`). */
  name: string;
  header: string;
}

/** Réponse de `tree_create_from_text` (`PastedTest`, PA3 de l'accueil du projet). */
export interface PastedTest {
  /** Dossier du test, à la racine du référentiel. */
  folder: string;
  /** Requête de sa seule étape. */
  step: string;
  secrets: KeptSecret[];
  /** Options de la commande cURL sans équivalent. */
  ignored: CurlIgnored[];
}

/** Requête qui lit une variable (`VariableUser`, EX5). */
export interface VariableUser {
  path: string;
  name: string;
  method: HttpMethod;
  url: string;
  variables: string[];
}

/** Paramètre de chemin proposé (`PathParam`, 2.2-c). */
export interface PathParam {
  name: string;
  value: string;
}

/** Chemin généralisé proposé pour un essai (`Suggestion`, `trial_generalization`, 2.2-c). */
export interface PathGeneralization {
  /** Chemin actuel de l'opération : `/orders/42/tracking`. */
  path: string;
  template: { path: string; params: PathParam[] };
  /** Contrat déduit (`contracts/…`). */
  contract: string;
}

/** Essai transféré au référentiel de tests (`Transferred`, 2.2-b). */
export interface TransferredTrial {
  /** Dossier du test. */
  test: string;
  /** Son étape 1 : la requête de l'essai. */
  step: string;
}

/** Essais rangés dans un projet (`FiledTrials`, `trial_file`, 2.2-d). */
export interface FiledTrials {
  /** Chemins des essais déplacés : [dans « Non classés », dans le projet]. */
  moved: [string, string][];
  /** Essais restés dans « Non classés » : aucune opération du contrat choisi ne les sert. */
  left: string[];
  /** Contrat du projet qui les reçoit (`contracts/…`). */
  contract: string;
  contractName: string;
  /** Jeton de « Annuler » (`trial_file_undo`). */
  undoToken: string;
}

/** Valeur dynamique proposée à la frappe de `{{$` (`DynamicValue`, 5.1-h). */
export interface DynamicValue {
  /** Nom avec son `$` : `$randomUUID`, `$date:+3d`. */
  name: string;
  description: string;
  /** Exemple tiré à la lecture ; une autre valeur est tirée à chaque envoi. */
  example: string;
}

/*
 * Lot H - Réseau et authentification (docs/plan-mvp-h-reseau-auth.md).
 * Équivalents Rust dans `src-tauri/src/network/` et `src-tauri/src/commands/network.rs`.
 */

/** Mode de proxy (`ProxyMode`). */
export type ProxyMode = "system" | "none" | "manual";
/** Origine du proxy du système (`ProxySource`). */
export type ProxySource = "environment" | "windows";

export interface ManualProxy {
  url: string;
  noProxy: string;
  username: string;
}

export interface ProxyPrefs {
  mode: ProxyMode;
  manual: ManualProxy;
}

/** Proxy du système détecté (`SystemProxy`). */
export interface SystemProxy {
  http: string | null;
  https: string | null;
  noProxy: string;
  source: ProxySource | null;
  /** Script de configuration automatique, non pris en charge. */
  autoConfig: string | null;
}

/** Certificat montré à l'utilisateur (`CertificateInfo`). */
export interface CertificateInfo {
  subject: string;
  issuer: string;
  notBefore: string;
  notAfter: string;
  fingerprint: string;
  names: string[];
  authority: boolean;
  selfSigned: boolean;
  pem: string;
}

/** Certificat client importé sur ce poste (`ClientCertInfo`, V3 lot D, 3.4-d). */
export interface ClientCertInfo {
  /** Nom du fichier importé. */
  fileName: string;
  subject: string;
  issuer: string;
  /** Fin de validité, `jj/mm/aaaa`. */
  notAfter: string;
  fingerprint: string;
}

/** Certificat client d'un environnement (`ClientCert`) : serveurs listés par le projet (R10),
 * certificat importé sur ce poste, gardé hors du projet (R9). */
export interface ClientCert {
  domains: string[];
  installed?: ClientCertInfo;
  /** Où le poste garde ce qui ouvre le certificat (« coffre de Windows »…). */
  vault: string;
}

/** Autorité interne ajoutée (`AuthorityView`). */
export interface AuthorityView extends CertificateInfo {
  addedAt: number;
}

/** Préférences réseau (`NetworkView`, 1.6-e). */
export interface NetworkView {
  proxy: ProxyPrefs;
  hasProxyPassword: boolean;
  system: SystemProxy;
  connectTimeoutMs: number;
  systemAuthorities: number;
  authorities: AuthorityView[];
}

/** Préférences modifiées (`NetworkPrefsInput`). */
export interface NetworkPrefsInput {
  proxy: ProxyPrefs;
  /** `null` : inchangé ; vide : retiré du coffre. */
  proxyPassword: string | null;
  connectTimeoutMs: number;
}

/** Cause d'un échec réseau (`FailureCause`, R5). */
export type FailureCause =
  "certificate" | "proxy" | "proxyAuth" | "dns" | "unreachable" | "timeout" | "tls" | "other";

/** Problème d'un certificat refusé (`CertificateProblem`). */
export type CertificateProblem =
  "unknownIssuer" | "expired" | "notYetValid" | "wrongName" | "revoked" | "other";

export interface CertificateFailure {
  problem: CertificateProblem;
  server: CertificateInfo;
  /** Autorité à laquelle « Faire confiance » (R7). */
  authority: CertificateInfo | null;
}

/** Échec réseau expliqué (`NetworkFailure`, 5.1-i). */
export interface NetworkFailure {
  cause: FailureCause;
  title: string;
  explanation: string;
  notSent: boolean;
  host: string;
  port: number;
  proxy: string | null;
  connectTimeoutMs: number;
  elapsedMs: number;
  certificate: CertificateFailure | null;
  /** Chronologie jusqu'à l'échec (5.1-i, E7) : DNS, absent s'il n'a pas eu lieu. */
  dnsMs: number | null;
  /** Connexion après le DNS (TCP, puis TLS) ; `null` : l'échec est survenu pendant la connexion. */
  connectMs: number | null;
  /** Adresse en HTTPS : la connexion comprend la négociation TLS. */
  secure: boolean;
  /** Requête préparée, secrets masqués, pour l'onglet « Envoyé » d'un échec (E7). */
  sent: Sent | null;
}

/**
 * Avancement d'un envoi en cours (`network::phases::Progress`, 5.1-a, E1) : les phases franchies,
 * en ms ; la phase en cours se déduit de la dernière.
 */
export interface SendPhases {
  /** Une nouvelle connexion a commencé ; faux tant qu'aucune n'a commencé (ou pool). */
  connecting: boolean;
  dnsMs: number | null;
  /** Connexion après le DNS (TCP, puis TLS), une fois établie. */
  connectMs: number | null;
  /** Premier octet de la réponse, depuis le début de l'envoi. */
  firstByteMs: number | null;
  secure: boolean;
}

/** Avancement d'un envoi diffusé par `arnod://envoi` (`SendProgress`). */
export interface SendProgress {
  projectId: string;
  path: string;
  progress: SendPhases;
}

/** État d'un jeton OAuth 2, sans sa valeur (`TokenStatus`). */
export interface TokenStatus {
  obtainedAt: number;
  expiresAt: number | null;
}

/** Ce qui remplace l'authentification du projet (`AuthOverride`, OA4). */
export interface AuthOverride {
  /** Vide : requêtes sans authentification. */
  label: string;
  path: string;
  type: AuthKind;
  other: string;
  count: number;
}

export interface AuthUsage {
  inheriting: number;
  overrides: AuthOverride[];
}

/** Authentification du projet (`ProjectAuthView`, 3.4-a). */
export interface ProjectAuthView {
  auth: Auth;
  environment: string;
  token: TokenStatus | null;
  hasClientSecret: boolean;
  usage: AuthUsage;
}

/** Cookie gardé, valeur masquée ou abrégée (`CookieView`, R14). */
export interface CookieView {
  name: string;
  value: string;
  path: string;
  expiresAt: number | null;
  httpOnly: boolean;
  secure: boolean;
  receivedFrom: string;
}

export interface CookieDomain {
  domain: string;
  sending: boolean;
  cookies: CookieView[];
}

/** Cookies gardés d'un environnement (`CookieJarView`, 3.4-g). */
export interface CookieJarView {
  environment: string;
  host: string | null;
  domains: CookieDomain[];
}

// Lot F : onglets et clavier (docs/plan-mvp-f-onglets-clavier.md).

/** Raccourci choisi dans le menu natif Fenêtre (`Shortcut`), reçu par `arnod://raccourci`. */
export type MenuShortcut = "placement" | "sidebar";

// --- Lot I - Fichiers modifiés hors d'Arnod (docs/plan-mvp-i-fichiers-externes.md) ---

/** Requête renommée ou déplacée hors d'Arnod (`Renamed`, R5). */
export interface RenamedFile {
  from: string;
  to: string;
}

/** Changements d'un projet faits hors d'Arnod, diffusés par `arnod://fichiers` (`FilesChange`). */
export interface FilesChange {
  projectId: string;
  /** Requêtes ajoutées, modifiées, supprimées (chemins relatifs au projet). */
  added: string[];
  modified: string[];
  removed: string[];
  renamed: RenamedFile[];
  tree: boolean;
  environments: boolean;
  contracts: boolean;
  /** V7 : la recette a changé (`recette/`). */
  recette: boolean;
}

/** Version gardée pour un élément en conflit (`ConflictSide`). */
export type ConflictSide = "disk" | "draft";

/** Élément d'une requête en conflit avec le disque (`ConflictItem`, R9, R10). */
export interface ConflictItem {
  /** Clé stable (`url`, `headers:x-request-id#0`). */
  key: string;
  /** Libellé en français (« En-tête X-Request-Id »). */
  label: string;
  /** Valeur sur le disque, prête à afficher ; `null` : absent sur le disque. */
  disk: string | null;
  /** Valeur du brouillon ; `null` : absent du brouillon. */
  draft: string | null;
  /** Même valeur des deux côtés, changée de la même façon. */
  identical: boolean;
  /** Version proposée : celle qui seule a changé. */
  suggested: ConflictSide | null;
}

/** Conflit d'une requête ouverte (`RequestConflict`). */
export interface RequestConflict {
  items: ConflictItem[];
  /** Date de modification du fichier (ms depuis l'époque Unix). */
  modifiedAt: number | null;
}

// Lot G - Démarrage et erreurs (docs/plan-mvp-g-demarrage-erreurs.md).

/** Nature d'une erreur bloquante au démarrage (`startup::ProblemNature`). */
export type ProblemNature = "newerVersion" | "corruptState" | "locked" | "inaccessible";

/** Issue proposée par l'écran d'erreur (`startup::StartupAction`). */
export type StartupAction = "openReleases" | "startEmpty" | "retry" | "openFolder";

/** Ce que `startup_open` ouvre avec le programme du système (`startup::StartupTarget`). */
export type StartupTarget = "folder" | "releases" | "issue";

/** Une issue et ses conséquences (`startup::StartupOption`). */
export interface StartupOption {
  action: StartupAction;
  title: string;
  description: string;
  button: string;
  /** La recommandée, toujours en premier. */
  recommended: boolean;
  /** Ligne de plus : essais automatiques épuisés. */
  note: string | null;
}

/** Prochain essai automatique d'un fichier verrouillé (`startup::RetryPlan`). */
export interface RetryPlan {
  attempt: number;
  maxAttempts: number;
  delaySeconds: number;
}

/** Ligne des détails pour le support (`startup::DetailRow`). */
export interface DetailRow {
  label: string;
  value: string;
}

/** Erreur bloquante décrite par le cœur (`startup::StartupProblem`). */
export interface StartupProblem {
  nature: ProblemNature;
  /** `arnod.json` ou `windows.json`. */
  file: string;
  title: string;
  /** La cause en clair. */
  message: string;
  /** Ce qui est intact : début en gras, puis la suite. */
  intactLead: string;
  intactText: string;
  /** Deux issues, la recommandée en premier. */
  options: StartupOption[];
  pathLabel: string;
  path: string;
  retry: RetryPlan | null;
  details: DetailRow[];
  /** Détails en texte, pour « Copier le détail ». */
  supportText: string;
  /** Issue GitHub préremplie : rien n'est envoyé sans l'utilisateur. */
  issueUrl: string;
  footer: string;
}

// --- Lot J - Copier et déplacer (4.1-f, 4.1-g) --------------------------------

/** Copier (l'original reste) ou déplacer (`tree::transfer::Mode`). */
export type TransferMode = "copy" | "move";

/** Destination d'une requête copiée ou déplacée (`tree::transfer::Target`). */
export type TransferTarget =
  /** Dossier du référentiel (`""` : racine du projet). */
  | { kind: "folder"; folder: string }
  /**
   * Test, à la place `position` parmi toutes les étapes de son schéma, la requête comprise si elle
   * en est une (0 : avant la première étape).
   */
  | { kind: "step"; test: string; position: number }
  /** Test, à la place montrée par le trait du dépôt : au début, sur un lien, à la fin ou libre. */
  | { kind: "place"; test: string; placement: StepPlacement }
  /** Opération d'un contrat du projet (`contracts/…`, `POST /orders`). */
  | { kind: "operation"; contract: string; operation: string }
  /** Nouveau test `name` créé dans `folder` (`""` : racine), la requête en étape 1 (2.2-b, 3.2-c). */
  | { kind: "newTest"; folder: string; name: string };

/** Opération de même méthode qui peut recevoir la requête. */
export interface OperationTarget {
  contract: string;
  /** Titre et version du contrat (« API Commandes v2.4.0 »). */
  contractName: string;
  operation: string;
  current: boolean;
}

/** Dossier du référentiel (`""` : racine). */
export interface FolderTarget {
  path: string;
  current: boolean;
}

/** Test et ses étapes, pour choisir la place. */
export interface TestTarget {
  path: string;
  name: string;
  /** Noms de toutes les étapes du schéma, dans l'ordre (conditions, scripts, templates compris). */
  steps: string[];
  /** Place actuelle de la requête dans ce test. */
  current: number | null;
  /** Une de ses étapes appelle l'opération de la requête (3.2-c). */
  uses: boolean;
}

/** Destinations d'une requête dans un projet (`transfer_targets`). */
export interface TransferTargets {
  /** Méthode de la requête, pour le titre du dialogue. */
  method: string;
  /** Nom proposé pour un nouveau test, tiré de l'opération liée (2.2-b, 3.2-c). */
  testName: string;
  /** Dossier proposé pour un nouveau test (autres tests de l'opération) ; `null` : aucun. */
  proposed: string | null;
  operations: OperationTarget[];
  folders: FolderTarget[];
  tests: TestTarget[];
}

/** Ligne de « Ce qui change » (`transfer_preview`). */
export interface TransferChange {
  title: string;
  detail: string;
  /** Quelque chose se perd ou manque (lien retiré, variable inconnue). */
  warning: boolean;
}

/** Requête copiée ou déplacée (`transfer_apply`). */
export interface TransferDone {
  projectId: string;
  path: string;
  name: string;
  /** Jeton de « Annuler » (`transfer_undo`). */
  undoToken: string;
}

/**
 * Ce qui est glissé où (`transfer_folder`) : un dossier ou un test vers un dossier du référentiel
 * (`folder`) ou vers « Templates » (`toTemplate`), un template vers le référentiel
 * (`fromTemplate`).
 */
export type FolderTransferKind = "folder" | "toTemplate" | "fromTemplate";

/** Dossier, test ou template copié ou déplacé (`folder_transfer::Transferred`). */
export interface TransferredFolder {
  path: string;
  name: string;
  /** À vérifier dans la destination (`warning`), ou fait pour lui (jeu de données copié). */
  notes: TransferChange[];
}

/** Dossier, test ou template copié ou déplacé (`transfer_folder`). */
export interface FolderTransferDone {
  projectId: string;
  path: string;
  name: string;
  notes: TransferChange[];
  /** Jeton de « Annuler » (`transfer_undo`). */
  undoToken: string;
}

// --- Lot L allégé - Mises à jour (1.6-g) -----------------------------------------

/** Canal suivi (`updates::Channel`). */
export type UpdateChannel = "stable" | "prerelease";

/** Préférences du poste (`updates::UpdatePrefs`). */
export interface UpdatePrefs {
  /** Chercher au démarrage, puis chaque jour. */
  automatic: boolean;
  channel: UpdateChannel;
  /** Dernière vérification réussie (ms). */
  lastCheck: number | null;
}

/** Version plus récente que celle installée (`updates::Release`). */
export interface Release {
  version: string;
  prerelease: boolean;
  highlights: string[];
  /** Page de la release. */
  url: string;
  /** `2026-11-14`. */
  published: string | null;
}

/** Section « Mises à jour » (`updates::UpdatesView`). */
export interface UpdatesView {
  current: string;
  prefs: UpdatePrefs;
  latest: Release | null;
  /** Une vérification a eu lieu pendant la session. */
  checked: boolean;
  /** Lot L : `latest` s'installe depuis Arnod ; sinon « Voir la version ». */
  installable: boolean;
  /** Lot L : installation de `latest`. */
  install: InstallState;
}

// --- Lot K - Vocabulaire et finitions (4.2-c, 5.1-c) ------------------------------

/** Secret saisi en clair dans l'authentification (`input::secret::ClearSecret`, 4.2-c). */
export interface ClearSecret {
  /** Champ de `Auth` : `token`, `password`, `value` ou `oauth2.clientSecret`. */
  field: string;
  /** « jeton », « mot de passe », « clé d'API », « secret client ». */
  label: string;
  /** Nom proposé pour la variable locale, libre parmi les variables connues. */
  suggested: string;
}

// --- Sélection multiple (4.1-a quater) ----------------------------------------------

/** Action sur une sélection de l'arborescence (`tree::batch::BatchAction`). */
export type BatchAction =
  /** Vers le dossier `target` (`""` : racine du projet). */
  | { kind: "move"; target: string }
  | { kind: "duplicate" }
  /** Corbeille du système, ou définitivement. */
  | { kind: "delete"; permanent: boolean };

/** Résultat d'une action sur la sélection (`commands::batch::BatchResult`). */
export interface BatchResult {
  /** Chemins d'avant et d'après (`null` après une mise à la corbeille). */
  items: [string, string | null][];
  /** Jeton de « Annuler » (`tree_batch_undo`). */
  undoToken: string;
}

// --- Lot L - Mises à jour installées par Arnod (1.6-g) -----------------------------

/** Installation de la version trouvée (`updates::InstallState`). */
export type InstallState =
  | { state: "idle" }
  /** Octets reçus, taille annoncée. */
  | { state: "downloading"; received: number; total: number | null }
  /** Paquet téléchargé et vérifié ; `onExit` : il s'installera à la fermeture d'Arnod. */
  | { state: "ready"; version: string; onExit: boolean }
  /** Échec du téléchargement ou de l'installation, message prêt à afficher. */
  | { state: "failed"; message: string };

// --- Version 1 : apparence et raccourcis (1.6-f, 1.6-f bis, docs/plan-v1.md) --------

/** Thème de l'interface (`interface::Theme`) : celui du système, ou forcé. */
export type InterfaceTheme = "system" | "light" | "dark";

/** Apparence du poste (`interface::Appearance`). */
export interface Appearance {
  theme: InterfaceTheme;
  /** Zoom de l'interface, en pour cent. */
  zoom: number;
  /** Police des éditeurs ; `null` : la police à chasse fixe du système. */
  editorFont: string | null;
  /** Taille du texte des éditeurs, en pixels. */
  editorFontSize: number;
}

/** Groupe de la liste des raccourcis (`interface::ShortcutGroup`). */
export type ShortcutGroup = "request" | "window" | "project";

/** Où agit une combinaison (`interface::ShortcutScope`). */
export type ShortcutScope = "global" | "editor" | "response" | "sidebar" | "contract";

/** Raccourci d'une action (`interface::ShortcutView`). */
export interface ShortcutView {
  id: string;
  label: string;
  group: ShortcutGroup;
  scope: ShortcutScope;
  /** Combinaisons en vigueur, canoniques (`Ctrl+Shift+K`) ; vide : aucun raccourci. */
  keys: string[];
  defaults: string[];
  /** Se change dans les préférences. */
  editable: boolean;
}

/** Préférences d'interface et valeurs proposées (`interface::InterfaceView`). */
export interface InterfaceView {
  appearance: Appearance;
  zooms: number[];
  fonts: string[];
  sizes: number[];
  shortcuts: ShortcutView[];
}

/** Action qui tient déjà une combinaison (`interface::ShortcutConflict`). */
export interface ShortcutConflict {
  keys: string;
  action: string;
  label: string;
}

/** Issue d'un changement de raccourci (`commands::interface::ShortcutChange`). */
export interface ShortcutChange {
  view: InterfaceView;
  /** Présent : rien n'a changé, l'action citée tient la combinaison. */
  conflict: ShortcutConflict | null;
}

// --- Version 1 : historique des envois (5.1-c bis) ---------------------------------

/** Ce qui est parti, masqué (`history::HistorySent`). */
export interface HistorySent {
  method: string;
  url: string;
  headers: [string, string][];
  body: string | null;
}

/** Envoi gardé sur le poste (`history::HistoryEntry`). */
export interface HistoryEntry {
  id: string;
  /** Réception, en ms depuis l'époque Unix. */
  at: number;
  environment: string | null;
  status: number;
  statusText: string;
  totalMs: number;
  sizeBytes: number;
  passed: boolean;
  assertions: AssertionResult[];
  headers: [string, string][];
  body: string;
  /** Corps coupé (5 Mo à l'envoi, 256 Ko dans l'historique). */
  truncated: boolean;
  sent: HistorySent | null;
}

/** Envoi comparé au précédent (`history::HistoryItem`). */
export interface HistoryItem {
  entry: HistoryEntry;
  /** Heure de l'envoi précédent, `null` pour le plus ancien. */
  previousAt: number | null;
  /** Ce qui a changé depuis, en français ; vide : rien de notable. */
  changes: string[];
}

/** Historique d'une requête, du plus récent au plus ancien (`history::HistoryView`). */
export interface HistoryView {
  path: string;
  items: HistoryItem[];
  /** Envois gardés au plus. */
  max: number;
}

/** Partie d'une différence (`history::DiffPart`). */
export type DiffPart = "status" | "header" | "body" | "assertion";

/** Ligne ajoutée ou retirée (`history::DiffLine`). */
export interface DiffLine {
  part: DiffPart;
  added: boolean;
  text: string;
}

/** Différences d'un envoi avec le précédent (`history::HistoryDiff`). */
export interface HistoryDiff {
  previousId: string;
  lines: DiffLine[];
  truncated: boolean;
}

// --- Version 2, lot A : recherche Ctrl+K (1.5-a, 1.5-b, docs/plan-v2.md) -------------

/** Nature d'un résultat de la recherche (`search::SearchKind`) : ce qu'il ouvre. */
export type SearchKind =
  | "request"
  | "test"
  | "folder"
  /** Opération d'un contrat : son endpoint (`path`), sinon son contrat (`contract`). */
  | "operation"
  | "contract"
  | "environment"
  | "project";

/** Un résultat (`search::SearchHit`). */
export interface SearchHit {
  kind: SearchKind;
  projectId: string;
  label: string;
  /** Où il se trouve : « boutique-tests · paiements ». */
  detail: string;
  method: string | null;
  /** Ce qui s'ouvre : requête, test, dossier, contrat, endpoint d'une opération. */
  path: string | null;
  /**
   * Contrat d'une opération, ouvert quand elle n'a pas d'endpoint, et la clé de l'opération, que sa
   * page montre (docs/plan-contrat-une-page.md, CO7).
   */
  contract: string | null;
  operation: string | null;
  /** Passages du libellé à surligner, en caractères `[début, fin)`. */
  highlight: [number, number][];
}

/** Un groupe de résultats (`search::SearchGroup`), au plus 8 montrés. */
export interface SearchGroup {
  title: string;
  hits: SearchHit[];
  total: number;
}

/** Résultats d'une saisie (`search::SearchResults`). */
export interface SearchResults {
  text: string;
  /** Recherche par adresse (`POST /orders`, URL) plutôt que par nom. */
  address: boolean;
  groups: SearchGroup[];
}

// --- Version 2, lot D : ligne de commande (docs/plan-v2.md, LC6) ---

/**
 * Terminal pour lequel « Copier la commande » cite les valeurs (`command::Shell`) ; absent, le
 * cœur prend celui du système (PowerShell sous Windows, sh ailleurs).
 */
export type CliShell = "powerShell" | "sh";

/** Rapport exporté depuis l'en-tête d'un run (`ReportFormat`, 5.2-f, E9, Q9). */
export type ReportFormat = "junit" | "allure" | "html";

// --- Version 2, lots E et F : synchronisation Git (docs/plan-v2.md, 7.1-a à 7.1-e) ---

/** Forge d'un dépôt (`sync::forge::Forge`). */
export type SyncForge = "github" | "gitlab" | "other";

/** Compte relié (`sync::state::Account`) ; son jeton est au coffre. */
export interface SyncAccount {
  forge: SyncForge;
  host: string;
  login: string;
  name: string;
  /** Adresse des envois (Q11). */
  email: string;
}

/** Dépôt distant relié (`sync::SyncRemote`). */
export interface SyncRemote {
  /** Adresse du dépôt, sans identifiant (R9). */
  url: string;
  forge: SyncForge;
  host: string;
  /** `acme/boutique-tests`. */
  name: string;
  branch: string;
}

/** Nature d'un élément partagé (`sync::describe::ItemKind`). */
export type SharedItemKind =
  "step" | "request" | "endpoint" | "folder" | "contract" | "environment" | "project" | "other";

/** Élément partagé changé, décrit en clair (`sync::describe::SharedItem`, R14). */
export interface SharedItem {
  /** Clé pour le choisir, jamais affichée. */
  key: string;
  kind: SharedItemKind;
  label: string;
  /** Où il se range (« commandes / v2 »). */
  place: string;
  /** Ce qui a changé (« 2 assertions modifiées »). */
  detail: string;
  author: string | null;
  at: number | null;
}

/** État de la synchronisation d'un projet (`sync::SyncView`). */
export interface SyncView {
  projectId: string;
  repository: boolean;
  /** `null` : « Pas encore partagé ». */
  remote: SyncRemote | null;
  account: SyncAccount | null;
  incoming: SharedItem[];
  outgoing: SharedItem[];
  conflicts: number;
  checkedAt: number | null;
  error: string | null;
  members: string[];
  /** Éléments changés par un collègue à la dernière récupération : chemin → auteur (CF4). */
  received: Record<string, string>;
}

/** Version gardée pour un élément en conflit (`sync::merge::Choice`). */
export type SyncChoice = "ours" | "theirs" | "both";

/** Élément changé des deux côtés (`sync::merge::Element`). */
export interface SyncConflictElement {
  key: string;
  label: string;
  ours: string | null;
  theirs: string | null;
  /** « Garder les deux » possible (ligne d'une liste). */
  both: boolean;
}

/** Élément pris sans question (`sync::merge::Auto`, CF2). */
export interface SyncMergedElement {
  label: string;
  /** `true` : la version du collègue. */
  theirs: boolean;
}

/** Fichier en conflit (`sync::FileConflict`, 7.1-c). */
export interface FileConflict {
  item: SharedItem;
  author: string;
  at: number;
  elements: SyncConflictElement[];
  merged: SyncMergedElement[];
  ours: string | null;
  theirs: string | null;
}

/** Conflits de la récupération en attente (`sync::SyncConflicts`). */
export interface SyncConflicts {
  projectId: string;
  conflicts: FileConflict[];
}

/** Entrée de l'historique d'un élément (`sync::JournalEntry`, CF5). */
export interface JournalEntry {
  author: string;
  at: number;
  detail: string;
  message: string;
  before: string | null;
  after: string | null;
}

/** Dépôt d'un compte (`sync::forge::Repository`). */
export interface SyncRepository {
  name: string;
  url: string;
  private: boolean;
  empty: boolean;
}

/** Code à saisir dans le navigateur (`sync::forge::DeviceCode`). */
export interface SyncDeviceCode {
  userCode: string;
  verificationUri: string;
  intervalSecs: number;
  expiresInSecs: number;
}

/** Secrets à renseigner après une récupération (`commands::sync::MissingSecrets`, R15). */
export interface MissingSecrets {
  environment: string;
  names: string[];
}

/** Connexion par le navigateur disponible, par forge (`commands::sync::SyncLoginOptions`). */
export interface SyncLoginOptions {
  githubBrowser: boolean;
  gitlabBrowser: boolean;
}

// ---------------------------------------------------------------------------
// Version 4 (docs/plan-v4.md) : tests en schéma, scripts, jeux de données, templates
// ---------------------------------------------------------------------------

/** Ce que fait un test quand une étape échoue (4.2-a, 4.3-c, R5). */
export type OnFailure = "stop" | "continue";

/** Nature d'une étape (`StepKind`). */
export type StepKind =
  | "request"
  | "condition"
  | "loop"
  | "wait"
  | "variable"
  | "script"
  | "test"
  | "template"
  | "nature"
  | "ui"
  | "manual";

/** Condition d'une étape (R6) : cible (`status`, `body.…`, `vars.nom`), opérateur, valeur. */
export interface FlowCheck {
  target: string;
  operator: AssertionOperator;
  value?: Scalar | null;
}

/**
 * Étape d'un schéma (`Step` en Rust, 4.3-a) : `next` vaut une étape, `end` ou `fail` ; absent,
 * l'étape suivante de la liste.
 */
export type FlowStep = {
  id: string;
  /** Nom affiché ; vide pour une requête (son nom est celui de la requête). */
  name: string;
  next?: string;
  onFailure?: OnFailure;
  /** Script importé à réécrire (Groovy de SoapUI, 2.3-e) : le test ne s'exécute pas avant. */
  rewrite?: FlowRewrite;
} & (
  | { kind: "request"; file: string }
  | { kind: "condition"; check: FlowCheck; otherwise?: string }
  | { kind: "loop"; count?: number; list?: string; item: string; until?: string }
  | { kind: "wait"; file?: string; check: FlowCheck; intervalMs: number; attempts: number }
  | { kind: "variable"; variable: string; value: string }
  | { kind: "script"; code: string }
  | { kind: "test"; test: string }
  | { kind: "template"; template: string; values: Record<string, string> }
  /**
   * Nature du catalogue des étapes (V6 lot B2 : SQL, Batch…) : champ principal et valeurs du
   * formulaire ; un champ secret vaut `coffre:`, sa valeur est au coffre du poste (R6).
   */
  | { kind: "nature"; nature: string; subject: string; values: Record<string, string> }
  /** Actions dans une page web, jouées dans le navigateur du poste (V6 lot C, 4.3-h). */
  | { kind: "ui"; headless: boolean; actions: UiAction[] }
  /** Intervention humaine (V7 lot D1, 4.6-a) : ce que la personne fait, le résultat attendu. */
  | { kind: "manual"; action: string; expected: string }
);

/** Réponse à une étape manuelle (4.6-b). */
export type ManualVerdict = "passed" | "failed" | "blocked";

/** Réponse donnée à une étape manuelle, commentaire facultatif. */
export interface ManualAnswer {
  verdict: ManualVerdict;
  comment: string;
}

/** Étape manuelle d'une ligne de run : consigne résolue, attente, réponse (4.6-b, 4.6-c). */
export interface ManualRun {
  name: string;
  test: string;
  /** Numéro de l'étape dans son test. */
  step: number | null;
  action: string;
  expected: string;
  waiting: boolean;
  verdict: ManualVerdict | null;
  comment: string;
}

/** Nature d'une action IHM (`ActionKind` du module `ui`). */
export type UiActionKind = "open" | "fill" | "click" | "check" | "read" | "wait";

/** Comment la cible désigne l'élément : sélecteur CSS, texte visible ou libellé d'un champ. */
export type UiBy = "css" | "text" | "label";

/** Action d'une étape IHM (4.3-h) ; `by` absent vaut `css`. */
export interface UiAction {
  kind: UiActionKind;
  by?: UiBy;
  target?: string;
  /** Adresse (ouvrir), texte saisi ou vérifié. */
  value?: string;
  /** Variable remplie par « Lire ». */
  variable?: string;
  timeoutMs?: number;
}

/** Résultat d'une action jouée (4.3-i). */
export interface UiActionResult {
  ok: boolean;
  durationMs: number;
  message?: string;
  value?: string;
  /** Capture après l'action, à lire par `ui_capture`. */
  capture?: string;
}

/** Message de la console de la page. */
export interface UiConsoleLine {
  level: string;
  text: string;
}

/** Requête faite par la page. */
export interface UiRequest {
  method: string;
  url: string;
  status?: number;
}

/** Exécution d'une étape IHM (`Run` du module `ui`, 4.3-i). */
export interface UiRun {
  /** « Chrome 131 », « Edge 131 ». */
  browser: string;
  headless: boolean;
  actions: UiActionResult[];
  console: UiConsoleLine[];
  network: UiRequest[];
  url: string;
  title: string;
}

/** Gestes enregistrés dans le navigateur (`Recording` du module `ui::record`, V6 lot D1). */
export interface UiRecording {
  actions: UiAction[];
  /** Variables secrètes à déclarer (saisies dans un champ mot de passe), sans leur valeur. */
  secrets: string[];
  /** Le navigateur a été fermé : l'enregistrement est fini. */
  closed: boolean;
}

/** Script importé à réécrire, joint à son étape (`Rewrite` en Rust, 2.3-e). */
export interface FlowRewrite {
  /** Langage d'origine (`groovy`). */
  language: string;
  code: string;
  /** Étapes du test d'origine, par nom, et leur identifiant dans Arnod. */
  targets: Record<string, string>;
}

/** Schéma d'un test (`Flow`, R1). */
export interface Flow {
  onFailure: OnFailure;
  steps: FlowStep[];
}

/** Entrée d'une étape : une variable qu'elle lit, et l'étape qui la donne (4.3-c). */
export interface StepInput {
  name: string;
  from: string | null;
  /** `body.id`, « valeur », « élément de la boucle ». */
  source: string;
}

/** Ce qu'une étape lit et extrait (4.3-a). */
export interface FlowStepInfo {
  id: string;
  inputs: StepInput[];
  extracts: string[];
  /** Données disponibles à ce point (4.3-b quater) : extraites ou posées par les étapes d'avant. */
  available: StepInput[];
  /** Étape à réécrire (2.3-e) : ce qu'Arnod en comprend, et sa proposition. */
  rewrite?: RewriteProposal;
}

/** Où insérer une étape (4.3-b bis) : fin de liste, libre, au départ, ou sur un lien. */
export type StepPlacement =
  | { kind: "end" }
  | { kind: "free" }
  | { kind: "start" }
  | { kind: "link"; after: string; otherwise: boolean };

/** Étape ajoutée (`flow_add_step`) et la requête créée pour elle. */
export interface StepAdded {
  step: string;
  request: string | null;
}

/** Phase d'un Avant / Après de dossier (4.7-c, R13). */
export type HookPhase = "beforeAll" | "beforeEach" | "afterEach" | "afterAll";

/** Avant / Après d'un dossier (`FolderHooks`). */
export interface FolderHooks {
  beforeAll: FlowStep[];
  beforeEach: FlowStep[];
  afterEach: FlowStep[];
  afterAll: FlowStep[];
}

/** Avant / Après d'un dossier et les requêtes de ses étapes (4.7-c). */
export interface HooksView {
  folder: string;
  hooks: FolderHooks;
  requests: StepView[];
}

/** Origine d'une propriété de dossier (4.8-a). */
export type PropertyOrigin =
  | { kind: "here" }
  | { kind: "folder"; folder: string }
  | { kind: "project" }
  | { kind: "environment"; name: string };

/** Propriété d'un dossier, avec son origine (4.8-a). */
export interface FolderProperty {
  name: string;
  value: string;
  origin: PropertyOrigin;
}

/** Jeu de données d'une requête (`DataLink`, R11). */
export interface DataLink {
  /** Fichier CSV, relatif au projet (`données/…`). */
  file: string;
  /** Tableau modifiable dans Arnod ; sinon fichier relu à chaque envoi, jamais écrit. */
  editable: boolean;
}

/** Tableau d'un jeu de données : une colonne par variable, une ligne par cas. */
export interface DataTable {
  columns: string[];
  rows: string[][];
}

/** Jeu de données lu (4.7-a) ; un fichier illisible donne sa raison. */
export interface DataSet {
  link: DataLink;
  error: string | null;
  columns: string[];
  rows: string[][];
}

/** Jeu de données tiré d'un fichier, et le jeton de « Annuler » (`tree_batch_undo`). */
export interface DataReceived {
  set: DataSet;
  undoToken: string;
}

/** Requête d'un cas, résolue et masquée (4.7-a). */
export interface CasePreview {
  method: string;
  url: string;
  values: [string, string][];
}

/** Envoi d'un cas d'un jeu de données (4.7-b). */
export interface CaseOutcome {
  number: number;
  values: [string, string][];
  outcome: SendOutcome | null;
  error: string | null;
}

/** Envoi de tous les cas (4.7-b, R12) : réussi si chaque cas réussit. */
export interface CasesOutcome {
  cases: CaseOutcome[];
  passed: boolean;
}

/** Nature d'un template, déduite de son contenu (R16). */
export type TemplateKind = "test" | "folder" | "tree";

/** Paramètre d'un template (4.8-c) : sans valeur par défaut, il est obligatoire. */
export interface TemplateParam {
  name: string;
  default: string;
  description: string;
}

/** Template de la barre latérale. */
export interface TemplateSummary {
  path: string;
  name: string;
  kind: TemplateKind;
  /** Dossier de rangement sous `templates/`. */
  category: string;
  params: number;
  folders: number;
  tests: number;
  assertions: number;
}

/** Utilisation d'un template (4.8-c). */
export interface TemplateUse {
  path: string;
  name: string;
  values: Record<string, string>;
}

/** Template ouvert dans un onglet (4.8-c). */
export interface TemplateView extends TemplateSummary {
  parameters: TemplateParam[];
  content: TreeNode[];
  uses: TemplateUse[];
}

/** Origine de la valeur d'un paramètre dans une utilisation (4.8-d). */
export type ValueOrigin =
  | { kind: "here" }
  | { kind: "property"; folder: string }
  | { kind: "default" }
  | { kind: "missing" };

/** Valeur d'un paramètre dans une utilisation (4.8-d). */
export interface ParamValue {
  name: string;
  /** Valeur saisie ici, vide sinon. */
  value: string;
  /** Valeur qui part. */
  effective: string;
  origin: ValueOrigin;
  default: string;
  description: string;
}

/** Utilisation ouverte dans un onglet (4.8-d). */
export interface InstanceView {
  path: string;
  name: string;
  template: TemplateSummary | null;
  templatePath: string;
  values: ParamValue[];
  content: TreeNode[];
}

/** Variable proposée comme paramètre à la création d'un template (4.8-b). */
export interface TemplateCandidate {
  name: string;
  value: string;
  origin: string;
  checked: boolean;
}

/** Valeur écrite d'un endpoint, proposée comme paramètre (3.2-d). */
export interface Literal {
  name: string;
  value: string;
  /** `body.items[0].sku`, `query.limit`. */
  location: string;
}

// ---------------------------------------------------------------------------
// Mocks (docs/plan-v5.md, lot D, MK1 à MK3, R10)
// ---------------------------------------------------------------------------

/** Règle de réponse d'un endpoint : si la condition tient sur l'appel reçu, cette réponse. */
export interface MockRule {
  /** Condition lue dans l'appel : `body.…`, `headers.…` ou un XPath. */
  when: FlowCheck;
  status: number;
  body: string;
  /** Libellé de la réponse (« Paiement refusé · plafond »). */
  note: string;
}

/** Réglages d'un endpoint simulé. */
export interface EndpointSpec {
  /** Délai avant la réponse, en millisecondes. */
  delay: number;
  rules: MockRule[];
}

/** Mock déclaré dans le projet (`extensions.arnod.mocks`). */
export interface MockSpec {
  contract: string;
  port: number;
  /** Environnement qui démarre le mock au lancement d'un run. */
  environment?: string;
  /** Variable de cet environnement qui pointe sur le mock. */
  variable?: string;
  endpoints: Record<string, EndpointSpec>;
}

/** Endpoint d'un mock. */
export interface MockEndpoint {
  key: string;
  method: string;
  path: string;
  summary?: string;
  /** Statut de l'exemple du contrat. */
  status: number;
  /** Le contrat donne un exemple de réponse. */
  example: boolean;
  delay: number;
  rules: MockRule[];
  calls: number;
}

/** Variable d'un environnement qui pointe sur le mock. */
export interface MockUse {
  environment: string;
  variable: string;
}

/** Mock du projet (3.5-b). */
export interface MockView {
  name: string;
  spec: MockSpec;
  contractTitle: string;
  contractVersion: string;
  /** Contrat illisible ou absent : le mock ne démarre pas. */
  error?: string;
  url: string;
  running: boolean;
  /** Démarré à (ms). */
  since?: number;
  endpoints: MockEndpoint[];
  calls: number;
  usedBy: MockUse[];
}

/** Mock en cours, tous projets (barre d'état, 3.5-d). */
export interface RunningMock {
  project: string;
  name: string;
  port: number;
  url: string;
  since: number;
  calls: number;
}

/** Appel reçu par un mock (journal, 3.5-c). */
export interface MockCall {
  id: number;
  at: number;
  method: string;
  path: string;
  /** Endpoint rapproché ; absent : aucun (404). */
  endpoint?: string;
  /** Règle appliquée, à partir de 1. */
  rule?: number;
  hasRules: boolean;
  status: number;
  statusText: string;
  duration: number;
  requestHeaders: ResponseHeader[];
  requestBody: string;
  responseHeaders: ResponseHeader[];
  responseBody: string;
  /** Requête ou étape d'Arnod à l'origine de l'appel. */
  origin?: string;
}

/** Appel reçu par un mock, diffusé par `arnod://mock-appel`. */
export interface MockCallChange {
  projectId: string;
  name: string;
  call: MockCall;
}

/** Proposition de « Nouveau mock » (3.5-a). */
export interface MockProposal {
  name: string;
  contract: string;
  contractTitle: string;
  contractVersion: string;
  port: number;
  endpoints: MockEndpoint[];
  environment?: string;
  variable: string;
  url: string;
}

/** Création d'un mock. */
export interface MockCreate {
  name: string;
  contract: string;
  port: number;
  environment: string | null;
  variable: string | null;
}

// Recette (docs/plan-v7.md) : produits et versions métier (lot A, 6.1-a à c)

/** État d'une version métier (6.1-a). */
export type ProductVersionState = "planned" | "inProgress" | "delivered";

/** Contrat d'une version : son fichier et la version qu'elle en attend. */
export interface ContractPin {
  file: string;
  version: string;
}

/** Version métier d'un produit ; dates `AAAA-MM-JJ`, vides si absentes. */
export interface ProductVersion {
  /** Identifiant stable, unique dans le projet (étiquette `version:` d'un test). */
  id: string;
  /** Numéro ou libellé court : « v3.1 », « Lot remboursement ». */
  number: string;
  label: string;
  state: ProductVersionState;
  due: string;
  delivered: string;
  validated: string;
  contracts: ContractPin[];
}

/** Ce que l'on valide : un nom et ses versions métier, dans l'ordre (R2). */
export interface Product {
  id: string;
  name: string;
  versions: ProductVersion[];
}

/** Produits du projet ; `error` : `recette/produits.yml` illisible (R1). */
export interface ProductsView {
  products: Product[];
  error: string | null;
}

/** Produits après une modification ; `id` : créé ; `undo` : jeton d'une suppression. */
export interface ProductsChange {
  view: ProductsView;
  id: string | null;
  undo: string | null;
}

/** Contrats d'une nouvelle version (6.1-c). */
export type VersionContracts =
  { kind: "version"; id: string } | { kind: "project" } | { kind: "none" };

/** « Nouvelle version » (6.1-c) ; `after` : version après laquelle elle se place. */
export interface NewVersion {
  number: string;
  label: string;
  after: string | null;
  due: string;
  contracts: VersionContracts;
}

/** Numéro, libellé et échéance d'une version (6.1-b). */
export interface VersionEdit {
  number: string;
  label: string;
  due: string;
}

/** Une version d'un test (6.1-b). */
export interface TestVersion {
  path: string;
  version: string;
}

/** Une ligne de « Ce qui s'applique » (6.1-b). */
export interface AppliedTest {
  name: string;
  versions: TestVersion[];
  retained: string | null;
  retainedVersion: string | null;
  reason: string;
}

/** « Ce qui s'applique » à une version (6.1-b). */
export interface Applied {
  version: string;
  tests: AppliedTest[];
}

// Exigences (docs/plan-v7.md, lot B1, 6.2-a à 6.2-b quater)

/** Nature d'une exigence (6.2-a). */
export type RequirementKind = "business" | "security" | "operations" | "regulatory";

/** Criticité d'une exigence (6.2-a). */
export type Criticality = "critical" | "high" | "medium" | "low";

/** Critère d'acceptation : son identifiant (`C4`) ne change jamais. */
export interface Criterion {
  id: string;
  text: string;
}

/** Une exigence, écrite dans `recette/exigences/<dossiers…>/<ID>.yml`. */
export interface Requirement {
  format: number;
  /** `EX-PAI-012`. */
  id: string;
  title: string;
  description: string;
  /** Identifiant du produit. */
  product: string;
  type: RequirementKind;
  criticality: Criticality;
  criteria: Criterion[];
  /** Dernier numéro de critère attribué (R5). */
  lastCriterion: number;
  /** Version métier de création. */
  since: string;
  /** Dernière version où elle s'applique ; absente : toujours en vigueur. */
  until?: string;
  replaces?: string;
  replacedBy?: string;
  source: string;
  endpoints: string[];
}

/** Un critère saisi ; `id` nul pour un critère nouveau. */
export interface CriterionDraft {
  id: string | null;
  text: string;
}

/** Ce qui se saisit dans la fiche (6.2-a ter, 6.2-b ter) ; `folder` relatif à `exigences/`. */
export interface RequirementDraft {
  title: string;
  description: string;
  type: RequirementKind;
  criticality: Criticality;
  criteria: CriterionDraft[];
  folder: string;
  source: string;
  endpoints: string[];
}

/** « Nouvelle exigence » (6.2-a ter). */
export interface NewRequirement {
  id: string;
  product: string;
  since: string;
  draft: RequirementDraft;
}

/** État d'une exigence dans le référentiel (6.2-a). */
export type RequirementStatus = "ended" | "covered" | "partial" | "uncovered";

/** Une ligne du référentiel (6.2-a, 6.2-a bis). */
export interface RequirementRow {
  id: string;
  title: string;
  folder: string;
  product: string;
  type: RequirementKind;
  criticality: Criticality;
  since: string;
  until: string | null;
  tests: number;
  /** Au moins un de ses tests est en échec à sa dernière exécution. */
  failed: boolean;
  status: RequirementStatus;
}

/** Un fichier de la recette illisible (R1), jamais réécrit. */
export interface FileProblem {
  path: string;
  message: string;
}

/** Le référentiel d'un projet. */
export interface RequirementsView {
  folders: string[];
  requirements: RequirementRow[];
  problems: FileProblem[];
}

/** Un critère et le nombre de tests qui le visent (6.2-b). */
export interface CriterionCoverage {
  id: string;
  text: string;
  tests: number;
}

/** Un test lié à l'exigence ; `criteria` vide : l'exigence entière. */
export interface LinkedTest {
  path: string;
  name: string;
  criteria: string[];
  version: string | null;
  /** Dernier résultat (ses requêtes jouées) ; `null` : jamais joué. */
  result: boolean | null;
  /** Exigences terminées qu'il couvre encore. */
  endedLinks: string[];
  /** Marqué à revoir (6.6-a, IM1). */
  review: boolean;
}

/** Une anomalie ouverte d'un test lié (6.6-a, IM4). */
export interface LinkedAnomaly {
  id: string;
  title: string;
  severity: AnomalySeverity;
  status: AnomalyStatus;
  /** Nom du test d'origine. */
  test: string | null;
}

/** Une exigence ouverte (6.2-b). */
export interface RequirementDetail {
  requirement: Requirement;
  folder: string;
  file: string;
  status: RequirementStatus;
  criteria: CriterionCoverage[];
  tests: LinkedTest[];
  replaces: RequirementRow | null;
  replacedBy: RequirementRow | null;
  suggestedEnd: string | null;
  /** Tests réussis à leur dernière exécution ; `failed` : au moins un en échec. */
  passed: number;
  failed: boolean;
  /** Dernière modification qui a marqué ses tests à revoir, tant qu'il en reste (6.6-a). */
  review: ReviewCause | null;
  /** Anomalies ouvertes de ses tests, ou qui la citent (IM4). */
  anomalies: LinkedAnomaly[];
}

/** Référentiel après une modification ; `id` : exigence ou dossier touché ; `undo` : jeton. */
export interface RequirementsChange {
  view: RequirementsView;
  id: string | null;
  undo: string | null;
}

/** Tests liés à une exigence d'un coup : ceux qui ont reçu le lien, et le référentiel relu. */
export interface RequirementCovered {
  change: RequirementsChange;
  tests: string[];
}

/** Ce qui refuserait les tests et dossiers glissés ; tout le reste accepte. */
export interface DropRefusals {
  /** Vide si un dossier est glissé : seul un test couvre une exigence. */
  requirements: RequirementRefusal[];
  campaigns: CampaignRefusal[];
  plans: PlanRefusal[];
}

/** Une exigence qui refuse le lien, entière ou pour certains critères. */
export interface RequirementRefusal {
  id: string;
  /** Elle a pris fin ; sinon, les tests glissés lui sont déjà liés. */
  ended: boolean;
  /** Critères que les tests glissés couvrent déjà ; tous, si elle a pris fin. */
  criteria: string[];
}

export interface CampaignRefusal {
  version: string;
  id: string;
  reason: SelectionRefusal;
}

export interface PlanRefusal {
  id: string;
  reason: SelectionRefusal;
}

/** Tout est déjà joué, campagne clôturée, ou ni un test ni un dossier qui en contient un. */
export type SelectionRefusal = "played" | "closed" | "noTest";

/** Ce qui reçoit des tests et des dossiers : une campagne ou un plan de test. */
export type SelectionTarget =
  { kind: "campaign"; version: string; id: string } | { kind: "plan"; id: string };

/** Une différence qui change le sens (6.2-b ter, « Ce qui change »). */
export interface RequirementChangeLine {
  what: string;
  before: string;
  after: string;
}

/** Ce que la fiche montre pendant une modification (6.2-b ter). */
export interface RequirementCheck {
  changes: RequirementChangeLine[];
  replacementId: string;
  until: string | null;
  from: string | null;
}

/** Une exigence que couvre un test (« Couvre », 6.2-c) ; `title` nul : elle n'existe plus. */
export interface CoverLink {
  id: string;
  title: string | null;
  criteria: string[];
  ended: boolean;
}

/** Une exigence proposée par « + Exigence » (6.2-c), et ceux de ses critères que le test ne couvre pas. */
export interface CoverCandidate {
  id: string;
  title: string;
  since: string;
  criteria: Criterion[];
}

/** « Couvre » d'un test (6.2-c) : ses liens et les exigences en vigueur dans sa version. */
export interface TestCoverage {
  test: string;
  product: string | null;
  version: string | null;
  versionNumber: string | null;
  links: CoverLink[];
  candidates: CoverCandidate[];
}

export interface TestProposalCriterion {
  id: string;
  text: string;
  tests: number;
}

/** Ce que propose « Créer un test » (6.2-b quinquies). */
export interface TestProposal {
  requirement: string;
  title: string;
  name: string;
  criteria: TestProposalCriterion[];
  checked: string[];
  folder: string;
  folderTests: number;
  folders: string[];
  version: string | null;
  versionNumber: string | null;
  endpoints: string[];
}

/** Le test à créer ; `criteria` vide : l'exigence entière ; `endpoint` nul : étape vide. */
export interface NewCoveringTest {
  name: string;
  folder: string;
  criteria: string[];
  endpoint: string | null;
}

/** Une exigence dans la couverture d'une version (6.2-d). */
export interface CoverageRow {
  id: string;
  title: string;
  type: RequirementKind;
  criticality: Criticality;
  status: RequirementStatus;
  tests: number;
  failed: boolean;
  failedTest: string | null;
  /** Anomalies ouvertes de ses tests (6.6-d, IM4). */
  anomalies: string[];
  /** Résultat sur chaque environnement de `Coverage.environments`. */
  cells: CoverageCell[];
  validated: boolean;
}

/** Une case de la matrice de couverture (6.2-d). */
export type CoverageCell = "passed" | "failed" | "notRun" | "noTest";

export interface KindCoverage {
  type: RequirementKind;
  total: number;
  covered: number;
  failed: number;
}

/** Couverture d'un produit dans une version métier (6.2-d). */
export interface Coverage {
  product: string;
  productName: string;
  version: string;
  versionNumber: string;
  inForce: number;
  covered: number;
  failed: number;
  uncovered: number;
  criticalUncovered: number;
  byType: KindCoverage[];
  priorities: CoverageRow[];
  rows: CoverageRow[];
  excluded: string[];
  /** Environnements de la matrice, dans l'ordre de la chaîne (6.2-d). */
  environments: string[];
  /** Exigences validées : tous leurs tests réussis à la dernière exécution qui les a joués. */
  validated: number;
}

/** Une ligne d'un CSV importé ; `problem` : raison du refus. */
export interface ImportRow {
  line: number;
  id: string;
  title: string;
  folder: string;
  problem: string | null;
}

/** Ce que donnerait « Importer (CSV) », avant d'écrire. */
export interface ImportPreview {
  file: string;
  path: string;
  columns: string[];
  ignored: string[];
  rows: ImportRow[];
  ready: number;
}

// --- Validations, campagnes et plans de test (V7 C1) ---

/** Section « Campagnes » : validations et plans de test (V7 C1). */
export interface ValidationsView {
  validations: ValidationSummary[];
  plans: PlanSummary[];
  problems: string[];
}

/** Une validation dans la barre latérale. */
export interface ValidationSummary {
  version: string;
  productName: string;
  versionNumber: string;
  state: ProductVersionState;
  campaigns: NamedItem[];
}

/** Un élément nommé : campagne ou plan. */
export interface NamedItem {
  id: string;
  name: string;
}

/** Un plan de test dans la barre latérale. */
export interface PlanSummary {
  id: string;
  name: string;
  tests: number;
}

/** Validation d'une version métier (6.3-a). */
export interface ValidationView {
  version: string;
  product: string;
  productName: string;
  versionNumber: string;
  label: string;
  state: ProductVersionState;
  due: string;
  validated: string;
  contracts: string[];
  environments: string[];
  campaigns: CampaignSummary[];
  matrix: MatrixRow[];
  problems: string[];
}

/** Une campagne dans sa validation (6.3-a). */
export interface CampaignSummary {
  id: string;
  name: string;
  tests: number;
  excluded: EnvCount[];
  source: CampaignSource;
  closed: boolean;
  launched: boolean;
  results: EnvResult[];
}

/** D'où viennent les tests d'une campagne ; `all` : tout le référentiel. */
export type CampaignSource =
  | { kind: "all" }
  | { kind: "hand" }
  | { kind: "plan"; id: string; name: string }
  | { kind: "tags"; tags: string[] };

/** Tests exclus d'un environnement. */
export interface EnvCount {
  environment: string;
  count: number;
}

/** Dernière exécution d'une campagne sur un environnement ; `last` nul : jamais lancée. */
export type EnvResult = { environment: string; passed: number; total: number; last: number | null };

/** Case de « Tests réalisés » (6.3-a). */
export type MatrixCell = "passed" | "failed" | "planned" | "excluded";

/** Une ligne de « Tests réalisés » : un résultat par environnement. */
export type MatrixRow = { path: string; name: string; version: string | null; cells: MatrixCell[] };

/** Ce que couvrira une nouvelle validation (6.3-0). */
export interface ValidationProposal {
  product: string;
  version: string;
  inForce: number;
  ended: number;
  uncovered: number;
  criticalUncovered: number;
  tests: number;
  contracts: string[];
  exists: boolean;
}

/** Une campagne (6.3-c) vue depuis `environment`. */
export interface CampaignView {
  version: string;
  id: string;
  name: string;
  productName: string;
  versionNumber: string;
  closed: boolean;
  source: CampaignSource;
  tags: string[];
  tests: CampaignTest[];
  missing: string[];
  contracts: string[];
  environments: string[];
  results: EnvResult[];
  environment: string;
  executions: ExecutionSummary[];
  rows: EvolutionRow[];
}

/** Un test d'une campagne ; `excluded` : environnements dont il est exclu. */
export type CampaignTest = {
  path: string;
  name: string;
  version: string | null;
  excluded: string[];
};

/** Une exécution E<n>, résumée. */
export interface ExecutionSummary {
  number: number;
  started: string;
  finished: string;
  passed: number;
  total: number;
  cancelled: boolean;
}

/** Un test au fil des exécutions ; un résultat par exécution (nul : absent). */
export type EvolutionRow = {
  path: string;
  name: string;
  version: string | null;
  results: (TestOutcome | null)[];
  evolution: Evolution;
  /** Exigences que le test couvre. */
  covers: string[];
  /** Ses passages, le plus récent d'abord. */
  history: HistoryPoint[];
  /** Pourquoi il échoue, si sa dernière exécution l'a trouvé en échec. */
  failure: FailureRow | null;
};

/** Évolution d'un test d'une exécution à l'autre (6.3-c). */
export type Evolution =
  | { kind: "stable" }
  | { kind: "alwaysFailed" }
  | { kind: "fixed"; since: number }
  | { kind: "regressed"; since: number }
  | { kind: "failing"; since: number }
  | { kind: "notRun" };

/** Résultat d'un test dans une exécution. */
export type TestOutcome = "passed" | "failed" | "notRun";

/** Verdict proposé par le compte rendu (6.3-d). */
export type Verdict = "notRun" | "validated" | "withReserves" | "notValidated";

/** Compte rendu d'une campagne sur un environnement (6.3-d). */
export type CampaignReport = {
  version: string;
  campaignId: string;
  campaign: string;
  productName: string;
  versionNumber: string;
  environment: string;
  contracts: string[];
  tests: number;
  passed: number;
  remaining: ReportFailure[];
  fixed: ReportFix[];
  executions: number;
  from: string | null;
  to: string | null;
  verdict: Verdict;
  conclusion: string;
  results: EnvResult[];
  generated: string;
};

/** Un test encore en échec au compte rendu ; `since` : « E1 (toujours) »… */
export type ReportFailure = { path: string; name: string; version: string | null; since: string };

/** Un test corrigé pendant la campagne. */
export interface ReportFix {
  path: string;
  name: string;
  since: number;
}

/** Plan de test (6.3-e) et les campagnes qui l'utilisent. */
export interface PlanView {
  id: string;
  plan: TestPlanDraft;
  tests: string[];
  usedBy: PlanUse[];
}

/** Une campagne qui utilise un plan (« Utilisé par »). */
export interface PlanUse {
  version: string;
  campaign: string;
  title: string;
  results: EnvResult[];
}

/** Plan de test tel qu'on l'enregistre : dossiers entiers et tests choisis. */
export interface TestPlanDraft {
  name: string;
  description: string;
  folders: string[];
  tests: string[];
}

/**
 * Ce que la fenêtre « Nouvelle campagne » a de rempli (6.3-b, 4.9-c) ; nul : ce que le cœur propose.
 * `launch` : environnement où la lancer aussitôt (nul : « Créer sans lancer »).
 */
export type CampaignDraft = {
  product: string | null;
  version: string | null;
  name: string | null;
  source: NewCampaignSource;
  launch: string | null;
};

/** D'où partent les tests d'une nouvelle campagne ; `all` : tout le référentiel. */
export type NewCampaignSource =
  | { kind: "all" }
  | { kind: "plan"; id: string }
  | { kind: "tags"; tags: string[] }
  | { kind: "campaign"; id: string }
  | { kind: "tests"; paths: string[] };

/** Ce que donnera la campagne que décrit la fenêtre (6.3-b). */
export interface CampaignProposal {
  product: string;
  version: string;
  /** Le produit, la version seront créés avec la campagne. */
  newProduct: boolean;
  newVersion: boolean;
  name: string;
  /** Tests de la campagne, et tests du référentiel qui valent pour cette version. */
  tests: number;
  all: number;
  /** Autres campagnes de la validation, à reprendre. */
  campaigns: CampaignChoice[];
  problems: CampaignProblem[];
}

/** Une campagne dont la sélection peut être reprise. */
export type CampaignChoice = { id: string; name: string; tests: number };

/** Ce qui empêche de créer la campagne, écrit sous son champ. */
export type CampaignProblem = { field: CampaignField; message: string };

/** Champ de « Nouvelle campagne ». */
export type CampaignField = "product" | "version" | "name" | "tests";

/** Modification d'une campagne (6.3-c, 6.3-d). */
export interface CampaignEdit {
  name?: string;
  tests?: string[];
  /** Retire un test qui n'existe plus, sans toucher au reste de la sélection. */
  drop?: string;
  tags?: string[];
  excluded?: EnvExclusions;
  closed?: boolean;
  conclusion?: EnvConclusion;
}

/** Exclusions d'un environnement : remplace sa liste. */
export interface EnvExclusions {
  environment: string;
  tests: string[];
}

/** Conclusion du compte rendu sur un environnement. */
export interface EnvConclusion {
  environment: string;
  text: string;
}

/**
 * Section « Campagnes » après une modification ; `id` : élément créé ; `version` : version métier
 * d'une campagne créée ; `undo` : jeton.
 */
export type CampaignsChange = {
  view: ValidationsView;
  id: string | null;
  version: string | null;
  undo: string | null;
};

/** Tests et dossiers ajoutés à une campagne ou à un plan : ceux qui l'ont été, la section relue. */
export interface SelectionAdded {
  change: CampaignsChange;
  added: string[];
}

// --- Anomalies (V7 lot E1 : 6.4-a à 6.4-e) ----------------------------------------------------

/** Statut d'une anomalie : Créée → Prise en compte → En correction → Corrigée · à vérifier →
 * Clôturée, ou Rejetée. */
export type AnomalyStatus =
  "created" | "acknowledged" | "inProgress" | "toVerify" | "closed" | "rejected";

export type AnomalySeverity = "blocking" | "major" | "minor";

export type AnomalyCause = "code" | "specification" | "data" | "environment" | "other";

export type AnomalyResolutionKind = "fixed" | "workaround";

/** L'exécution qui a révélé l'anomalie (6.4-a). */
export type AnomalyOrigin = {
  request: string;
  /** Test qui contient la requête : c'est lui que le rejeu joue. */
  test: string | null;
  name: string;
  /** `AAAA-MM-JJTHH:MM:SS` (UTC). */
  executedAt: string;
  endpoint: string | null;
  contract: string | null;
  requirement: string | null;
};

export type AnomalyEventKind = "created" | "status" | "comment" | "occurrence" | "replay";

/** Un événement daté et signé du suivi (6.4-c). */
export type AnomalyEvent = {
  at: string;
  by: string;
  kind: AnomalyEventKind;
  status?: AnomalyStatus;
  passed?: boolean;
  text: string;
};

export type AnomalyReplay = { at: string; passed: boolean; checks: string[] };

export type AnomalyResolution = {
  kind: AnomalyResolutionKind;
  fixedIn: string;
  cause: AnomalyCause;
  info: string;
};

/** Une anomalie : `recette/anomalies/<produit>/<version>/<environnement>/ANO-NNNN.yml`. */
export type Anomaly = {
  id: string;
  title: string;
  status: AnomalyStatus;
  severity: AnomalySeverity;
  assignee: string;
  product: string;
  version: string;
  environment: string;
  origin: AnomalyOrigin;
  expected: string[];
  obtained: string[];
  attachments: string[];
  history: AnomalyEvent[];
  replay: AnomalyReplay | null;
  resolution: AnomalyResolution | null;
  /** Ticket chez le fabricant (lot E2), absent sans outil relié. */
  ticket?: AnomalyTicket;
};

/** Ticket d'une anomalie chez le fabricant (6.4-c) : `seen` événements déjà échangés. */
export type AnomalyTicket = {
  key: string;
  url: string;
  status: string;
  seen: number;
  comments: string[];
  syncedAt: string;
};

export type TrackerKind = "github" | "gitlab" | "jira";

/** Un statut d'Arnod et son pendant dans l'outil (6.4-f). */
export type StatusMapping = { arnod: AnomalyStatus; tracker: string };

/** L'outil relié au projet (`recette/outil.yml`) ; le jeton n'y est jamais (R8). */
export type TrackerConfig = {
  kind: TrackerKind;
  host: string;
  project: string;
  user: string;
  mapping: StatusMapping[];
};

export type TrackerDefault = { kind: TrackerKind; label: string; mapping: StatusMapping[] };

/** Où est le jeton : au coffre, pour la session (coffre indisponible), ou nulle part. */
export type TokenPlace = "vault" | "session" | "missing";

/** L'outil du projet et les correspondances proposées (6.4-f). */
export type TrackerView = {
  config: TrackerConfig | null;
  label: string;
  token: TokenPlace;
  defaults: TrackerDefault[];
};

/** Ce que l'on saisit pour créer une anomalie (6.4-a). */
export type AnomalyDraft = {
  title: string;
  severity: AnomalySeverity;
  assignee: string;
  product: string;
  version: string;
  environment: string;
  origin: AnomalyOrigin;
  expected: string[];
  obtained: string[];
};

export type AnomalyVersionChoice = { product: string; version: string; label: string };

export type OpenAnomaly = { id: string; title: string };

/** Produit et version à créer avec l'anomalie, dans un projet qui n'a aucune version (6.4-a). */
export type NewAnomalyPlace = { product: string; version: string };

/** Brouillon prérempli (6.4-a), ou l'anomalie ouverte qui signale déjà l'échec (6.4-a bis). */
export type AnomalyProposal = {
  draft: AnomalyDraft;
  versions: AnomalyVersionChoice[];
  /** Aucune version où la ranger : ce que la fenêtre propose à la place de la liste. */
  newPlace: NewAnomalyPlace | null;
  attachments: string[];
  existing: OpenAnomaly | null;
};

export type AnomalySummary = {
  id: string;
  title: string;
  test: string;
  executedAt: string;
  createdAt: string;
  severity: AnomalySeverity;
  status: AnomalyStatus;
  product: string;
  version: string;
  environment: string;
  request: string;
  testPath: string | null;
};

export type AnomalyEnvCount = { name: string; open: number };

export type AnomalyVersionCount = {
  id: string;
  number: string;
  open: number;
  closed: number;
  environments: AnomalyEnvCount[];
};

export type AnomalyProduct = { id: string; name: string; versions: AnomalyVersionCount[] };

/** Section « Anomalies » et tableau par version (6.4-b). */
export type AnomaliesView = {
  products: AnomalyProduct[];
  anomalies: AnomalySummary[];
  environments: string[];
  problems: string[];
};

/** Une anomalie et ses libellés (6.4-c) ; `canClose` : rejeu réussi (R7). */
export type AnomalyView = {
  anomaly: Anomaly;
  productName: string;
  versionNumber: string;
  requirementTitle: string | null;
  canClose: boolean;
};

export type AnomalyStatusChange = { status: AnomalyStatus; comment: string };

// --- V8 lot A : critères de sortie, décision et PV de recette (6.5-a à e) ---------------------

/** Nature d'un critère de sortie (6.5-a). */
export type ExitCriterionKind =
  "passRate" | "blocking" | "major" | "minor" | "criticalUncovered" | "executed";

export type ExitCriterion = { kind: ExitCriterionKind; threshold: number };

/** Modèle du projet (`recette/criteres.yml`). */
export type ExitCriteriaModel = { criteria: ExitCriterion[]; environment: string | null };

/** Onglet « Critères de sortie » des réglages du projet. */
export type CriteriaSettings = { model: ExitCriteriaModel; environments: string[] };

/** Un critère calculé (6.5-b) ; `value` absent : rien d'exécuté. */
export type ExitCriterionResult = {
  kind: ExitCriterionKind;
  threshold: number;
  adjusted: boolean;
  met: boolean;
  value: number | null;
  detail: string;
  anomalies: string[];
};

/** L'exécution sur laquelle se calculent les critères. */
export type ExitExecution = {
  campaign: string;
  number: number;
  started: string;
  passed: number;
  played: number;
  planned: number;
};

export type DecisionKind = "validated" | "withReserves" | "refused";

export type Reserve = { text: string; anomaly: string | null };

export type ReserveView = { text: string; anomaly: string | null; status: AnomalyStatus | null };

export type SignedPv = { file: string; original: string; date: string; author: string };

/** Une décision prononcée et ce que son PV écrit (6.5-c, d). */
export type DecisionRecord = {
  number: number;
  decision: DecisionKind;
  reserves: Reserve[];
  comment: string;
  environment: string;
  execution: ExitExecution | null;
  criteria: ExitCriterionResult[];
  author: string;
  date: string;
  reference: string;
  file: string;
  project: string;
  productName: string;
  versionNumber: string;
  label: string;
  contracts: string[];
  signed: SignedPv | null;
};

export type DecisionDraft = { decision: DecisionKind; reserves: Reserve[]; comment: string };

/** Critères de sortie et décisions d'une validation (6.5-b, c, e). */
export type ExitView = {
  version: string;
  environment: string | null;
  environments: string[];
  execution: ExitExecution | null;
  results: ExitCriterionResult[];
  adjusted: boolean;
  model: ExitCriterion[];
  allowed: DecisionKind[];
  proposed: Reserve[];
  decisions: DecisionRecord[];
  reserves: ReserveView[];
  problems: string[];
};

// --- Tableau de bord (V8 lot B : 6.7-a, b, d, 6.5-b bis) --------------------------------------

/** Catégorie d'un échec (R5). */
export type FailureCategory = "product" | "test" | "environment";

/** État d'une version vu du tableau de bord. */
export type DashboardVersionState = "planned" | "inProgress" | "validated" | "delivered";

export type VersionCard = {
  id: string;
  number: string;
  state: DashboardVersionState;
  /** Réussite de la dernière exécution, tous environnements ; `null` : rien d'exécuté. */
  passRate: number | null;
};

/** Carte d'un produit (6.7-a). */
export type ProductCard = {
  id: string;
  name: string;
  requirements: number;
  current: string | null;
  currentNumber: string | null;
  passRate: number | null;
  coverage: number | null;
  criticalUncovered: number;
  /** La plus récente d'abord. */
  versions: VersionCard[];
};

/** Une ligne de l'activité récente (6.7-a). */
export type Activity = {
  productId: string;
  product: string;
  version: string;
  versionNumber: string;
  text: string;
  /** `AAAA-MM-JJTHH:MM` (UTC). */
  at: string;
  failed: boolean;
};

/** Tableau de bord des produits (TB1, 6.7-a). */
export type DashboardView = {
  products: ProductCard[];
  activity: Activity[];
  problems: string[];
};

export type EnvOutcome = "passed" | "failed" | "notRun";

export type EnvState = { environment: string; outcome: EnvOutcome };

/** Une version d'un produit (6.7-b). */
export type VersionRow = {
  id: string;
  number: string;
  label: string;
  state: DashboardVersionState;
  due: string;
  validated: string;
  environments: EnvState[];
  passRate: number | null;
  coverage: number | null;
  requirements: number;
  criticalUncovered: number;
  /** Anomalies signalées sur la version. */
  defects: number;
};

/** Un produit par version (TB2, 6.7-b). */
export type ProductDashboard = {
  id: string;
  name: string;
  requirements: number;
  versions: VersionRow[];
  environments: string[];
};

/** Exécution retenue pour une version sur un environnement (« Statut »). */
export type DashboardExecution = {
  campaign: string;
  campaignId: string;
  number: number;
  started: string;
  finished: string;
  passed: number;
  /** Défaut produit (ou sans catégorie). */
  failed: number;
  /** Défaut de test ou environnement. */
  broken: number;
  skipped: number;
  total: number;
  by: string;
};

export type TrendPoint = {
  number: number;
  started: string;
  passed: number;
  failed: number;
  broken: number;
  total: number;
};

export type CategoryCount = { category: FailureCategory; count: number };

/** Test instable ou récurrent (R6). */
export type Flaky = {
  path: string;
  name: string;
  outcomes: (TestOutcome | null)[];
  recurrent: boolean;
  text: string;
};

export type KindShare = {
  type: RequirementKind;
  total: number;
  covered: number;
  failed: number;
};

export type RequirementsShare = {
  inForce: number;
  covered: number;
  criticalUncovered: number;
  byType: KindShare[];
};

export type ContextContract = { name: string; version: string };

export type DashboardContext = {
  contracts: ContextContract[];
  tool: string;
  by: string;
};

export type DashboardAnomaly = {
  id: string;
  severity: AnomalySeverity;
  status: AnomalyStatus;
  title: string;
};

/** Un passage d'un test dans la campagne ; `cause` : pourquoi il a échoué. */
export type HistoryPoint = {
  number: number;
  started: string;
  outcome: TestOutcome | null;
  cause: string | null;
  durationMs: number | null;
};

/** Un test en échec et ce qui l'explique (page d'une campagne, 6.3-c ; tableau de bord, 6.7-d). */
export type FailureRow = {
  path: string;
  name: string;
  /** Exécution dont vient cet échec. */
  number: number;
  category: FailureCategory;
  recategorized: boolean;
  cause: string;
  /** Étape fautive : son numéro et son nom ; absents si le test s'est arrêté sans elle. */
  stepNumber: number | null;
  step: string | null;
  /** Requête de l'étape fautive, si une anomalie peut partir de son dernier résultat. */
  request: string | null;
  /** Anomalie ouverte qui le signale déjà, et son statut. */
  anomaly: string | null;
  anomalyStatus: AnomalyStatus | null;
  covers: string[];
  endpoint: string | null;
  /** Le plus récent d'abord. */
  history: HistoryPoint[];
  evolution: Evolution;
  flaky: boolean;
};

/** Une version sur un environnement (TB3, 6.5-b bis) et ses échecs (TB4). */
export type VersionDashboard = {
  product: string;
  productName: string;
  version: string;
  versionNumber: string;
  state: DashboardVersionState;
  environment: string | null;
  environments: string[];
  execution: DashboardExecution | null;
  trend: TrendPoint[];
  categories: CategoryCount[];
  requirements: RequirementsShare | null;
  flaky: Flaky[];
  exit: ExitView | null;
  context: DashboardContext;
  anomalies: DashboardAnomaly[];
  failures: FailureRow[];
  problems: string[];
};

/** Niveau affiché, pour l'export (TB5). */
export type DashboardTarget =
  | { level: "products" }
  | { level: "product"; product: string }
  | { level: "version"; version: string; environment: string | null; failures: boolean };

export type DashboardFormat = "html" | "pdf";

// --- Analyse d'impact (V8 lot C, 6.6-a à 6.6-e) ------------------------------------------------

/** Ce qui arrive à un endpoint d'une version du contrat à l'autre. */
export type EndpointChangeKind = "added" | "removed" | "modified";

/** Un endpoint changé (6.6-c). */
export interface EndpointChange {
  key: string;
  method: string;
  path: string;
  summary: string | null;
  kind: EndpointChangeKind;
  breaking: boolean;
  /** Ce qui change, en clair. */
  details: string[];
}

/** Deux versions d'un contrat comparées (R8). */
export interface ContractComparison {
  previous: string;
  current: string;
  endpoints: EndpointChange[];
}

/** D'où vient un repère « à revoir ». */
export type ReviewCauseKind = "requirement" | "contract";

/** Un test marqué, et pourquoi (6.6-e). */
export interface ReviewTest {
  path: string;
  name: string;
  reason: string;
  /** Opération appelée, pour un contrat. */
  endpoint?: string;
}

/** Une exigence modifiée ou un contrat comparé, et les tests qu'il marque. */
export interface ReviewCause {
  id: string;
  kind: ReviewCauseKind;
  /** Identifiant de l'exigence, ou fichier du contrat. */
  subject: string;
  title: string;
  summary: string;
  /** `AAAA-MM-JJTHH:MM` (UTC). */
  at: string;
  by: string;
  changes: RequirementChangeLine[];
  /** Le texte d'avant d'une exigence (« Voir l'ancienne version »). */
  previous?: Requirement;
  comparison?: ContractComparison;
  tests: ReviewTest[];
}

/** Tests à revoir du projet (6.6-e, repères ⟲). */
export interface ReviewView {
  /** Causes qui marquent encore un test, la plus récente d'abord. */
  causes: ReviewCause[];
  /** Tests marqués, sans doublon. */
  tests: string[];
  /** Dernière comparaison de chaque contrat (6.6-c). */
  contracts: ReviewCause[];
}

/** Après « Toujours valable ». */
export interface ReviewChange {
  view: ReviewView;
  lifted: number;
  undo: string | null;
}

// --- V9 lot A : agent (4.10-a à 4.10-e) ---------------------------------------------------------

/** Effort demandé au modèle. */
export type AgentEffort = "low" | "medium" | "high" | "max";

/** Où est la clé de l'API : au coffre, pour la session (coffre indisponible), ou nulle part. */
export type AgentKeyPlace = "vault" | "session" | "missing";

export type AgentModel = { id: string; label: string };

/** Préférences de l'agent sur le poste (`agent.json`) ; la clé n'y est jamais. */
export type AgentPrefs = { model: string; effort: AgentEffort };

/** Préférences › Agent (4.10-e). */
export type AgentView = {
  prefs: AgentPrefs;
  models: AgentModel[];
  modelLabel: string;
  key: AgentKeyPlace;
  /** « sk-ant-…a1b2 », jamais la clé. */
  keyHint: string;
};

export type ProposedAssertion = { target: string; operator: string; value: string };

export type ProposedExtraction = { name: string; source: string };

export type ProposedStep = {
  name: string;
  method: string;
  /** Relatif à `{{baseUrl}}`. */
  path: string;
  body: string;
  assertions: ProposedAssertion[];
  extractions: ProposedExtraction[];
};

/** Un test proposé par l'agent (4.10-b). */
export type Proposal = {
  /** `P1`, `P2`… */
  id: string;
  name: string;
  intent: string;
  /** « nominal », « erreur », « enchaînement ». */
  kind: string;
  /** Critère couvert (`C1`), vide hors exigence. */
  criterion: string;
  steps: ProposedStep[];
  /** « POST /orders → GET /orders/{id} ». */
  route: string;
  /** « status = 201 · body.id existe ». */
  checks: string;
  /** Pourquoi elle ne peut pas être créée (R2). */
  problem?: string;
};

/** Propositions d'une opération (`POST /orders`) ou d'un critère (`C1`). */
export type ProposalGroup = { key: string; label: string; proposals: string[] };

export type GenerationSource =
  | { kind: "contract"; path: string; title: string }
  | { kind: "requirement"; id: string; title: string };

/** Une génération, gardée par le cœur jusqu'à « Créer » (Q3). */
export type Generation = {
  id: string;
  project: string;
  source: GenerationSource;
  /** Dossier du référentiel où les tests sont créés. */
  folder: string;
  proposals: Proposal[];
  groups: ProposalGroup[];
  model: string;
};

/** Tests créés et jeton de « Annuler ». */
export type AgentCreated = { tests: string[]; folder: string; token: string };

export type AnalysisCategory = "product" | "test" | "environment";

export type AnalysisConfidence = "high" | "medium" | "low";

export type AnalysisSuggestionKind = "anomaly" | "fixAssertion" | "rerun";

export type AnalysisSuggestion = {
  kind: AnalysisSuggestionKind;
  label: string;
  /** Pour `fixAssertion` : l'assertion corrigée. */
  assertion: ProposedAssertion | null;
};

/** Analyse d'un échec par l'agent (4.10-d). */
export type Analysis = {
  path: string;
  category: AnalysisCategory;
  confidence: AnalysisConfidence;
  title: string;
  explanation: string;
  expected: string;
  obtained: string;
  /** Compté par le cœur : « réussi aux 6 envois précédents ». */
  history: string;
  suggestions: AnalysisSuggestion[];
  /** Ce qui est parti chez Claude (R1). */
  sent: string;
  model: string;
};

/** Critère du barème de qualité (V9 lot B, 4.11-a). */
export type QualityCriterionId = "status" | "body" | "contract" | "data" | "literals" | "duration";

/** ✓ atteint, ○ en partie, ✕ manqué. */
export type QualityMark = "met" | "partial" | "missed";

/** Action qui reprend un critère (R4) : ouvrir l'étape, sur une assertion ajoutée, ou le contrat. */
export type QualityAction = {
  label: string;
  step: string;
  assertion: boolean;
  contract?: string;
};

export type QualityCriterion = {
  id: QualityCriterionId;
  label: string;
  /** Ce qui a été lu : « 2 / 2 étapes ». */
  detail: string;
  points: number;
  max: number;
  mark: QualityMark;
  action?: QualityAction;
};

/** Note d'un test, calculée sans l'exécuter (4.11-a). */
export type TestQuality = {
  path: string;
  name: string;
  score: number;
  /** A à E. */
  grade: string;
  criteria: QualityCriterion[];
  /** Critères à reprendre en mots courts, vide si aucun. */
  lost: string;
};

/** Notes des tests d'un dossier (4.11-b). */
export type FolderQuality = {
  path: string;
  tests: TestQuality[];
  average?: number;
  grade?: string;
  /** Nombre de tests notés A, B, C, D et E. */
  distribution: number[];
};

/** V9 lot C : nature d'un contrôle de sécurité (3.6-a). */
export type SecurityCheckKind = "noAuth" | "badToken" | "headers" | "injection" | "idor";

/** Gravité d'un constat. */
export type SecuritySeverity = "high" | "medium";

/** Réussi, constat, ou non joué (erreur d'envoi). */
export type SecurityMark = "passed" | "failed" | "error";

/** Une nature de contrôles proposée, et leur nombre (3.6-a). */
export type SecurityKindPlan = {
  kind: SecurityCheckKind;
  label: string;
  rule: string;
  count: number;
};

/** Échange d'un contrôle, en texte (3.6-b). */
export type SecurityExchange = { title: string; request: string; response: string };

/** Une ligne de résultat : la première en constat, sinon un résumé de ce qui a été lu. */
export type SecurityResult = {
  kind: SecurityCheckKind;
  label: string;
  /** `POST /orders`, « toutes », « 4 opérations », « 6 champs ». */
  target: string;
  mark: SecurityMark;
  detail: string;
  severity?: SecuritySeverity;
  operation?: string;
  count: number;
  exchange?: SecurityExchange;
};

/** Résultat des contrôles d'un contrat, gardé sur le poste (3.6-b). */
export type SecurityReport = {
  id: string;
  contract: string;
  title: string;
  environment: string;
  /** Fin, en ms depuis l'époque Unix. */
  at: number;
  durationMs: number;
  results: SecurityResult[];
  failed: number;
  total: number;
  /** Données créées puis supprimées par les contrôles (R5). */
  cleaned: number;
};

/** Contrôles proposés pour un contrat (3.6-a), avec le dernier résultat gardé. */
export type SecurityPlan = {
  contract: string;
  title: string;
  environment: string;
  protected: boolean;
  kinds: SecurityKindPlan[];
  total: number;
  refused?: string;
  last?: SecurityReport;
};

// V9 lot D : tests de charge (5.4-a, 5.4-b).

/** Profil d'une charge (5.4-a). */
export type LoadProfile = {
  users: number;
  rampSecs: number;
  durationSecs: number;
  pauseMs: number;
};

/** Seuils, le verdict de la charge ; `null` : non jugé. */
export type LoadThresholds = {
  p95Ms: number | null;
  errorsPct: number | null;
  throughput: number | null;
};

export type LoadSettings = { profile: LoadProfile; thresholds: LoadThresholds };

export type LoadState = "running" | "finished" | "stopped";

export type LoadThresholdKind = "p95" | "errors" | "throughput";

export type LoadThresholdResult = {
  kind: LoadThresholdKind;
  limit: number;
  actual: number;
  passed: boolean;
};

/** Une seconde de la charge (courbes). */
export type LoadSecond = {
  t: number;
  requests: number;
  errors: number;
  p95Ms: number;
  users: number;
};

export type LoadStepStats = {
  name: string;
  count: number;
  medianMs: number;
  p95Ms: number;
  errorsPct: number;
};

/** Une charge, en cours ou finie (5.4-b), diffusée par `arnod://charge`. */
export type LoadReport = {
  id: string;
  project: string;
  test: string;
  title: string;
  environment: string;
  settings: LoadSettings;
  state: LoadState;
  startedAt: number;
  elapsedMs: number;
  requests: number;
  throughput: number;
  medianMs: number;
  p95Ms: number;
  p99Ms: number;
  errorsPct: number;
  thresholds: LoadThresholdResult[];
  passed: boolean;
  breach?: string;
  series: LoadSecond[];
  steps: LoadStepStats[];
};

/** Réglage d'une charge sur un test (5.4-a). */
export type LoadPlan = {
  test: string;
  title: string;
  environment: string;
  protected: boolean;
  steps: string[];
  settings: LoadSettings;
  refused?: string;
  last?: LoadReport;
  running?: LoadReport;
};
