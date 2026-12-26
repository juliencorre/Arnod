/**
 * Wrapper typé autour d'`invoke` : seul point d'accès aux commandes Rust et aux
 * événements du cœur.
 *
 * Les composants et stores n'importent jamais `@tauri-apps/api/core` ni
 * `@tauri-apps/api/event` directement ; ils passent par `ipc` et `events`.
 */
import { invoke, type InvokeArgs } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type {
  SelectionTarget,
  SelectionAdded,
  RequirementCovered,
  DroppedFile,
  Dropped,
  DropRefusals,
  DataReceived,
  SecurityCheckKind,
  SecurityPlan,
  LoadPlan,
  LoadReport,
  LoadSettings,
  SecurityReport,
  ManualAnswer,
  CampaignDraft,
  CampaignEdit,
  CampaignProposal,
  CampaignReport,
  CampaignView,
  CampaignsChange,
  AnomaliesView,
  AnomalyView,
  TrackerConfig,
  TrackerView,
  AgentCreated,
  AgentPrefs,
  AgentView,
  Analysis,
  FolderQuality,
  TestQuality,
  Generation,
  ProposedAssertion,
  CriteriaSettings,
  DashboardFormat,
  DashboardTarget,
  DashboardView,
  FailureCategory,
  ProductDashboard,
  VersionDashboard,
  DecisionDraft,
  DecisionRecord,
  ExitCriteriaModel,
  ExitCriterion,
  ExitView,
  AnomalyProposal,
  AnomalyDraft,
  AnomalyStatusChange,
  AnomalyResolution,
  PlanView,
  TestPlanDraft,
  ValidationProposal,
  ValidationView,
  ValidationsView,
  Applied,
  NewRequirement,
  RequirementCheck,
  RequirementDetail,
  RequirementDraft,
  RequirementsChange,
  ReviewChange,
  ReviewView,
  RequirementsView,
  TestCoverage,
  TestProposal,
  NewCoveringTest,
  Coverage,
  ImportPreview,
  NewAnomalyPlace,
  NewVersion,
  ProductVersionState,
  ProductsChange,
  ProductsView,
  VersionEdit,
  MockCall,
  MockCallChange,
  MockCreate,
  MockProposal,
  MockSpec,
  MockView,
  RunningMock,
  UiRecording,
  Appearance,
  CasePreview,
  CasesOutcome,
  BodyFile,
  GraphqlSchema,
  Protocol,
  GraphqlSuggestion,
  DataSet,
  DataTable,
  Flow,
  FolderHooks,
  FolderProperty,
  HookPhase,
  HooksView,
  InstanceView,
  Literal,
  StepAdded,
  StepRemoved,
  StepKind,
  StepPlacement,
  TemplateCandidate,
  TemplateParam,
  TemplateSummary,
  TemplateView,
  HistoryDiff,
  HistoryEntry,
  HistoryView,
  SearchResults,
  CliShell,
  JournalEntry,
  MissingSecrets,
  SyncAccount,
  SyncChoice,
  SyncConflicts,
  SyncDeviceCode,
  SyncForge,
  SyncLoginOptions,
  SyncRepository,
  SyncView,
  InterfaceView,
  ShortcutChange,
  ConflictSide,
  FilesChange,
  RequestConflict,
  ActiveRequest,
  CatalogLoad,
  CatalogSnapshot,
  CommandError,
  CommandErrorKind,
  CommandName,
  ContentRef,
  ContractSource,
  ContractSummary,
  ContractView,
  GenerateReport,
  LayoutPreset,
  Placement,
  ProjectChange,
  ShownStep,
  Side,
  WindowBounds,
  WindowContext,
  WindowsSnapshot,
  EnvironmentDeleted,
  EnvironmentDoc,
  EnvironmentsView,
  ClientCert,
  EnvironmentUsage,
  NewEnvironment,
  VariableScope,
  HelloResponse,
  Assertion,
  Example,
  ExampleInput,
  ProposeInput,
  RequestDoc,
  ClearedResult,
  RequestResult,
  ResultChange,
  RequestStatuses,
  SendProgress,
  RunChange,
  ReportFormat,
  RunView,
  StatusesChange,
  SendOutcome,
  StepCatalog,
  StepCheck,
  StepRunResult,
  Detection,
  TrialResult,
  CurlCopy,
  Pair,
  PairsFormat,
  PairsText,
  RequestInput,
  ImportDone,
  ImportOptions,
  ImportReport,
  ImportSource,
  ImportTarget,
  ScriptChoice,
  ScriptResolved,
  TreeView,
  ProjectCreated,
  ProjectCreateInput,
  ProjectLastRun,
  ProjectView,
  Undoable,
  WorkspaceColor,
  WorkspaceCreated,
  FilterResult,
  HtmlNode,
  RenderedBody,
  ResponseFormat,
  CreatedTest,
  PastedTest,
  TestView,
  VariableUser,
  PathGeneralization,
  TransferredTrial,
  FiledTrials,
  DynamicValue,
  Auth,
  CertificateInfo,
  CookieJarView,
  NetworkPrefsInput,
  NetworkView,
  ProjectAuthView,
  NetworkFailure,
  MenuShortcut,
  StartupProblem,
  StartupTarget,
  TransferChange,
  TransferDone,
  FolderTransferDone,
  FolderTransferKind,
  TransferMode,
  TransferTarget,
  TransferTargets,
  UpdateChannel,
  UpdatesView,
  BatchAction,
  BatchResult,
} from "@/types/ipc";

/** Natures connues : le type impose d'y lister chaque membre de `CommandErrorKind`. */
const COMMAND_ERROR_KINDS: Record<CommandErrorKind, true> = {
  invalidName: true,
  nameTaken: true,
  folderNotEmpty: true,
  alreadyRegistered: true,
  notAProject: true,
  notFound: true,
  undoExpired: true,
  io: true,
  corruptState: true,
  newerVersion: true,
  unknownVariable: true,
  invalidRequest: true,
  network: true,
  timeout: true,
  cancelled: true,
  secretStore: true,
  protectedEnvironment: true,
  changedOnDisk: true,
  conflict: true,
};

/** Indique si la cause d'un rejet est une `CommandError` renvoyée par le cœur natif. */
function isCommandError(cause: unknown): cause is CommandError {
  if (typeof cause !== "object" || cause === null) return false;
  if (!("kind" in cause) || !("message" in cause)) return false;
  const { kind, message } = cause;
  return (
    typeof kind === "string" &&
    Object.hasOwn(COMMAND_ERROR_KINDS, kind) &&
    typeof message === "string"
  );
}

/**
 * Erreur levée quand une commande Rust échoue ou que l'IPC est indisponible.
 *
 * Si le cœur natif a renvoyé une `CommandError`, `kind` en donne la nature et
 * `message` reprend son texte, prêt à afficher. Sinon `kind` vaut `null` et
 * `message` décrit la cause brute.
 */
export class IpcError extends Error {
  readonly command: CommandName;
  readonly kind: CommandErrorKind | null;
  /** Lot H : échec réseau classé, s'il y en a un (5.1-i). */
  readonly failure: NetworkFailure | null;

  constructor(command: CommandName, cause: unknown) {
    const commandError = isCommandError(cause) ? cause : null;
    super(commandError?.message ?? `La commande « ${command} » a échoué : ${describe(cause)}`, {
      cause,
    });
    this.name = "IpcError";
    this.command = command;
    this.kind = commandError?.kind ?? null;
    this.failure = commandError?.failure ?? null;
  }
}

function describe(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === "string") return cause;
  try {
    return JSON.stringify(cause);
  } catch {
    return String(cause);
  }
}

async function call<T>(command: CommandName, args?: InvokeArgs): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (cause) {
    throw new IpcError(command, cause);
  }
}

/** Commandes du cœur natif, une fonction par commande. */
export const ipc = {
  /** Renvoie « Hello World » et l'heure du cœur natif. */
  hello: (): Promise<HelloResponse> => call<HelloResponse>("hello"),

  /** Catalogue au démarrage, avec l'avertissement éventuel d'un état illisible mis de côté. */
  catalogLoad: (): Promise<CatalogLoad> => call<CatalogLoad>("catalog_load"),

  /** Annule le retrait d'un projet ou la suppression d'un workspace (R6). */
  undo: (undoToken: string): Promise<CatalogSnapshot> =>
    call<CatalogSnapshot>("undo", { undoToken }),

  /** Dossier proposé `<emplacement>/<nom>` ; `location` vaut `null` pour `~/arnod`. */
  projectSuggestFolder: (name: string, location: string | null): Promise<string> =>
    call<string>("project_suggest_folder", { name, location }),

  /** Sélecteur de dossier natif, ouvert sur `location` ; `null` si l'utilisateur annule. */
  projectPickFolder: (location: string | null): Promise<string | null> =>
    call<string | null>("project_pick_folder", { location }),

  /** Crée le dossier et le manifeste du projet, puis l'inscrit (P1, P2). */
  projectCreate: (input: ProjectCreateInput): Promise<ProjectCreated> =>
    call<ProjectCreated>("project_create", { ...input }),

  /** Inscrit un dossier projet existant (avec `arnod.yml`) dans « Tous les projets » (P12). */
  projectAddExisting: (path: string, workspaceId: string | null): Promise<ProjectCreated> =>
    call<ProjectCreated>("project_add_existing", { path, workspaceId }),

  /** Oublie un projet (« Tous les projets » et workspaces), fichiers conservés ; annulable (P11). */
  projectForget: (projectId: string): Promise<Undoable> =>
    call<Undoable>("project_forget", { projectId }),

  /** Projet à ouvrir ; échoue si son dossier est introuvable (P10). */
  projectOpen: (projectId: string): Promise<ProjectView> =>
    call<ProjectView>("project_open", { projectId }),

  /** Ouvre l'onglet d'un workspace, ou « Tous les projets » avec `null`, et le mémorise (R7). */
  workspaceOpen: (workspaceId: string | null): Promise<CatalogSnapshot> =>
    call<CatalogSnapshot>("workspace_open", { workspaceId }),

  /** Crée un workspace vide (W5). */
  workspaceCreate: (name: string): Promise<WorkspaceCreated> =>
    call<WorkspaceCreated>("workspace_create", { name }),

  /** Renomme un workspace (W7). */
  workspaceRename: (workspaceId: string, name: string): Promise<CatalogSnapshot> =>
    call<CatalogSnapshot>("workspace_rename", { workspaceId, name }),

  /** Change la couleur d'un workspace (W8). */
  workspaceSetColor: (workspaceId: string, color: WorkspaceColor): Promise<CatalogSnapshot> =>
    call<CatalogSnapshot>("workspace_set_color", { workspaceId, color }),

  /** Transfère le rôle de workspace par défaut (W9). */
  /** Ajoute des projets à un workspace (W6, P6, O7). */
  workspaceAddProjects: (workspaceId: string, projectIds: string[]): Promise<CatalogSnapshot> =>
    call<CatalogSnapshot>("workspace_add_projects", { workspaceId, projectIds }),

  /** Retire un projet d'un workspace, sans le supprimer ; annulable (P7). */
  workspaceRemoveProject: (workspaceId: string, projectId: string): Promise<Undoable> =>
    call<Undoable>("workspace_remove_project", { workspaceId, projectId }),

  /** Supprime un workspace, sans supprimer ses projets ; annulable (W11). */
  workspaceDelete: (workspaceId: string): Promise<Undoable> =>
    call<Undoable>("workspace_delete", { workspaceId }),

  /** Titre de la fenêtre : « Arnod — <sujet> », ou « Arnod » si `subject` vaut `null`. */
  windowSetTitle: (subject: string | null): Promise<void> =>
    call<null>("window_set_title", { subject }).then(() => undefined),

  // --- Arborescence --------------------------------------------------------

  treeLoad: (project: string): Promise<TreeView> => call<TreeView>("tree_load", { project }),

  treeSetCollapsed: (project: string, collapsed: string[]): Promise<void> =>
    call<null>("tree_set_collapsed", { project, collapsed }).then(() => undefined),

  /** Crée un dossier ; sans `name`, « Nouveau dossier » (nom libre suivant, X6). */
  treeCreateFolder: (project: string, parent: string, name: string | null): Promise<string> =>
    call<string>("tree_create_folder", { project, parent, name }),

  /**
   * Crée une requête ; sans `name`, un nom par défaut est choisi. `protocol` : `graphql` pour une
   * requête GraphQL (V3 lot A). Renvoie son chemin.
   */
  treeCreateRequest: (
    project: string,
    folder: string,
    name: string | null,
    protocol: Protocol = "http",
  ): Promise<string> => call<string>("tree_create_request", { project, folder, name, protocol }),

  treeRename: (project: string, path: string, name: string): Promise<string> =>
    call<string>("tree_rename", { project, path, name }),

  treeMove: (project: string, path: string, targetFolder: string): Promise<string> =>
    call<string>("tree_move", { project, path, targetFolder }),

  treeDuplicate: (project: string, path: string): Promise<string> =>
    call<string>("tree_duplicate", { project, path }),

  /** Réordonne le contenu d'un dossier : rang de 1 à n dans l'ordre `order` (AM38). */
  treeReorder: (project: string, folder: string, order: string[]): Promise<void> =>
    call<null>("tree_reorder", { project, folder, order }).then(() => undefined),

  // --- Requêtes ------------------------------------------------------------

  requestRead: (project: string, path: string): Promise<RequestDoc> =>
    call<RequestDoc>("request_read", { project, path }),

  requestSave: (project: string, path: string, request: RequestDoc): Promise<void> =>
    call<null>("request_save", { project, path, request }).then(() => undefined),

  /**
   * Envoie la requête de l'éditeur ; `execId` permet de l'annuler, `path` la situe pour
   * l'héritage de ses dossiers (R3, R4).
   */
  requestSend: (
    project: string,
    execId: string,
    environment: string,
    path: string | null,
    request: RequestDoc,
    confirmed: boolean,
  ): Promise<SendOutcome> =>
    call<SendOutcome>("request_send", {
      project,
      execId,
      environment,
      path,
      request,
      confirmed,
    }),

  requestCancel: (execId: string): Promise<void> =>
    call<null>("request_cancel", { execId }).then(() => undefined),

  /** Dernier envoi de la requête gardé par le cœur, ou `null` (R5). */
  requestResult: (project: string, path: string): Promise<RequestResult | null> =>
    call<RequestResult | null>("request_result", { project, path }),

  requestProposeAssertions: (response: ProposeInput): Promise<Assertion[]> =>
    call<Assertion[]>("request_propose_assertions", { response }),

  /** Réponse attendue reprise d'une réponse reçue (R7). */
  requestExampleFromResponse: (response: ExampleInput, name: string): Promise<Example> =>
    call<Example>("request_example_from_response", { response, name }),

  // --- Environnements ------------------------------------------------------

  environmentsLoad: (project: string): Promise<EnvironmentsView> =>
    call<EnvironmentsView>("environments_load", { project }),

  environmentSelect: (project: string, name: string): Promise<EnvironmentsView> =>
    call<EnvironmentsView>("environment_select", { project, name }),

  /** Enregistre un environnement ; `previous` est l'ancien nom en cas de renommage. */
  environmentSave: (
    project: string,
    environment: EnvironmentDoc,
    previous: string | null,
  ): Promise<EnvironmentsView> =>
    call<EnvironmentsView>("environment_save", { project, environment, previous }),

  /** Supprime un environnement ; rend les environnements et le jeton de « Annuler » (ER1). */
  environmentDelete: (project: string, name: string): Promise<EnvironmentDeleted> =>
    call<EnvironmentDeleted>("environment_delete", { project, name }),
  /** « Annuler » la suppression : fichiers, place, valeurs locales et secrets reviennent. */
  environmentDeleteUndo: (undoToken: string): Promise<EnvironmentsView> =>
    call<EnvironmentsView>("environment_delete_undo", { undoToken }),

  /** Crée un environnement (3.3-b, AM34) : variables reprises, place dans la chaîne. */
  environmentCreate: (project: string, environment: NewEnvironment): Promise<EnvironmentsView> =>
    call<EnvironmentsView>("environment_create", { project, environment }),

  /** « Copier depuis un autre projet… » (3.3-a, AM43) : sans valeurs locales ni secrets. */
  environmentCopy: (
    project: string,
    fromProject: string,
    names: string[],
  ): Promise<EnvironmentsView> =>
    call<EnvironmentsView>("environment_copy", { project, fromProject, names }),

  /** Certificat client de l'environnement (V3 lot D, 3.4-d). */
  environmentCert: (project: string, name: string): Promise<ClientCert> =>
    call<ClientCert>("environment_cert", { project, name }),

  /** Sélecteur natif d'un PFX ; `null` si l'utilisateur annule. */
  environmentCertPick: (): Promise<string | null> => call<string | null>("environment_cert_pick"),

  /** Importe un PFX, gardé sur le poste, jamais dans le projet (R9). */
  environmentCertImport: (
    project: string,
    name: string,
    path: string,
    passphrase: string,
  ): Promise<ClientCert> =>
    call<ClientCert>("environment_cert_import", { project, name, path, passphrase }),

  /** Retire le certificat importé sur ce poste. */
  environmentCertRemove: (project: string, name: string): Promise<ClientCert> =>
    call<ClientCert>("environment_cert_remove", { project, name }),

  /** Serveurs auxquels présenter le certificat (R10), écrits dans le projet. */
  environmentCertDomains: (project: string, name: string, domains: string[]): Promise<ClientCert> =>
    call<ClientCert>("environment_cert_domains", { project, name, domains }),

  /** Dernier run de chaque environnement du projet (3.3-a, AM43, « Utilisation »). */
  environmentUsage: (project: string): Promise<EnvironmentUsage[]> =>
    call<EnvironmentUsage[]>("environment_usage", { project }),

  environmentsReorder: (project: string, names: string[]): Promise<EnvironmentsView> =>
    call<EnvironmentsView>("environments_reorder", { project, names }),

  /** Valeur d'une variable locale ; un secret va dans le coffre du système (R9). */
  localSet: (
    project: string,
    environment: string,
    name: string,
    value: string,
    secret: boolean,
  ): Promise<EnvironmentsView> =>
    call<EnvironmentsView>("local_set", { project, environment, name, value, secret }),

  /** Portée proposée pour une variable nouvelle d'après son nom (S9) : rien n'est écrit. */
  variableScope: (name: string): Promise<VariableScope> =>
    call<VariableScope>("variable_scope", { name }),

  // --- Runs ----------------------------------------------------------------

  contractList: (project: string): Promise<ContractSummary[]> =>
    call<ContractSummary[]>("contract_list", { project }),
  contractRead: (project: string, path: string): Promise<ContractView> =>
    call<ContractView>("contract_read", { project, path }),
  contractAdd: (project: string, source: ContractSource): Promise<ContractView> =>
    call<ContractView>("contract_add", { project, source }),
  /** Sélecteur de fichier natif ; `replace` remplace la source de ce contrat. `null` si annulé. */
  contractImportFile: (project: string, replace: string | null): Promise<ContractView | null> =>
    call<ContractView | null>("contract_import_file", { project, replace }),
  contractSave: (project: string, path: string, text: string): Promise<ContractView> =>
    call<ContractView>("contract_save", { project, path, text }),
  /** Met un contrat à la corbeille ; rend le jeton de « Annuler » (ER1). */
  contractDelete: (project: string, path: string, permanent: boolean): Promise<string> =>
    call<string>("contract_delete", { project, path, permanent }),
  /** « Annuler » la suppression d'un contrat : son fichier revient tel qu'il était. */
  contractDeleteUndo: (undoToken: string): Promise<void> =>
    call<null>("contract_delete_undo", { undoToken }).then(() => undefined),
  contractGenerate: (
    project: string,
    path: string,
    operations: string[],
    environment: string | null,
  ): Promise<GenerateReport> =>
    call<GenerateReport>("contract_generate", { project, path, operations, environment }),
  contractRun: (
    project: string,
    path: string,
    environment: string,
    confirmed: boolean,
  ): Promise<RunView> => call<RunView>("contract_run", { project, path, environment, confirmed }),

  // --- Catalogue des étapes et essais (docs/plan-accueil-non-classes.md)

  stepsCatalog: (project: string | null = null): Promise<StepCatalog> =>
    call<StepCatalog>("steps_catalog", { project }),
  stepsCheck: (): Promise<StepCheck> => call<StepCheck>("steps_check"),
  stepsSeen: (): Promise<void> => call<undefined>("steps_seen"),
  stepsPin: (project: string, nature: string, version: string | null): Promise<StepCatalog> =>
    call<StepCatalog>("steps_pin", { project, nature, version }),

  /** « Exécuter » une nature du catalogue depuis l'accueil (V6 lot B, 2.1-a ter). */
  stepsRun: (
    nature: string,
    subject: string,
    values: Record<string, string>,
  ): Promise<StepRunResult> => call<StepRunResult>("steps_run", { nature, subject, values }),

  /** Capture d'une action IHM en adresse `data:` (V6 lot C, 4.3-i). */
  uiCapture: (project: string, file: string): Promise<string> =>
    call<string>("ui_capture", { project, file }),

  /** Ouvre le navigateur du poste sur `url` et enregistre les gestes (V6 lot D1) ; rend sa version. */
  uiRecordStart: (url: string): Promise<string> => call<string>("ui_record_start", { url }),

  /** Ferme le navigateur et rend les gestes enregistrés. */
  uiRecordStop: (): Promise<UiRecording> => call<UiRecording>("ui_record_stop"),

  stepsDetect: (input: string): Promise<Detection | null> =>
    call<Detection | null>("steps_detect", { input }),

  /** `secrets` : secrets d'une commande cURL collée, gardés au coffre à l'envoi. */
  trialSend: (
    execId: string,
    nature: string,
    subject: string,
    values: Record<string, string>,
    secrets: Record<string, string> = {},
  ): Promise<TrialResult> =>
    call<TrialResult>("trial_send", { execId, nature, subject, values, secrets }),

  // Lot C - Import Bruno (docs/plan-mvp-c-import-bruno.md).
  /** Sélecteur natif : un dossier, ou un fichier avec `file` ; `null` si annulé. */
  importPick: (file: boolean): Promise<string | null> =>
    call<string | null>("import_pick", { file }),
  /** Reconnaît le format d'un dossier ou d'un fichier, sans rien écrire. */
  importDetect: (path: string): Promise<ImportSource> =>
    call<ImportSource>("import_detect", { path }),
  /** Reconnaît ce qui a été déposé sur la fenêtre, dans un projet ou non ; rien n'y est écrit. */
  importDropped: (
    files: DroppedFile[],
    folders: string[],
    intoProject: boolean,
  ): Promise<Dropped> => call<Dropped>("import_dropped", { files, folders, intoProject }),
  /** Efface la copie de travail d'un dépôt dont « Importer » n'a plus besoin. */
  importForget: (path: string): Promise<void> => call("import_forget", { path }),
  /** Importe dans un nouveau projet ou dans un projet existant. */
  importRun: (path: string, target: ImportTarget, options: ImportOptions): Promise<ImportDone> =>
    call<ImportDone>("import_run", { path, target, options }),
  /** Dernier rapport d'import d'un projet. */
  importReport: (projectId: string): Promise<ImportReport | null> =>
    call<ImportReport | null>("import_report", { projectId }),
  /** Reprend un script Bruno du rapport : retiré du fichier, sans lui ou par une assertion (AM42). */
  importScript: (projectId: string, index: number, choice: ScriptChoice): Promise<ScriptResolved> =>
    call<ScriptResolved>("import_script", { projectId, index, choice }),
  /** « Annuler » un script repris : il revient dans son fichier. */
  importScriptUndo: (undoToken: string): Promise<ImportReport> =>
    call<ImportReport>("import_script_undo", { undoToken }),
  runStart: (
    project: string,
    folder: string,
    environment: string,
    confirmed: boolean,
  ): Promise<RunView> => call<RunView>("run_start", { project, folder, environment, confirmed }),

  runStatus: (run: string): Promise<RunView> => call<RunView>("run_status", { run }),

  runCancel: (run: string): Promise<void> =>
    call<null>("run_cancel", { run }).then(() => undefined),
  runManualAnswer: (run: string, index: number, answer: ManualAnswer): Promise<void> =>
    call<null>("run_manual_answer", { run, index, answer }).then(() => undefined),

  runRetryFailures: (project: string, run: string, confirmed: boolean): Promise<RunView> =>
    call<RunView>("run_retry_failures", { project, run, confirmed }),

  runLast: (project: string): Promise<RunView | null> =>
    call<RunView | null>("run_last", { project }),

  /**
   * « Exporter ▾ » de l'en-tête d'un run (5.2-f, E9) : le rapport, écrit là où l'utilisateur le
   * choisit dans le sélecteur natif ; le chemin écrit, `null` si l'utilisateur annule.
   */
  runExport: (project: string, run: string, format: ReportFormat): Promise<string | null> =>
    call<string | null>("run_export", { project, run, format }),

  /** Ignore l'échec d'une vérification dans une ligne d'un run (R7 de la fin du premier usage). */
  runIgnoreCheck: (project: string, run: string, path: string, check: string): Promise<RunView> =>
    call<RunView>("run_ignore_check", { project, run, path, check }),

  /** Statut de la dernière exécution de chaque requête du projet (R5). */
  requestStatuses: (project: string): Promise<RequestStatuses> =>
    call<RequestStatuses>("request_statuses", { project }),

  /** Ignore l'échec d'une vérification dans le dernier résultat d'une requête (R7). */
  resultIgnoreCheck: (project: string, path: string, check: string): Promise<RequestResult> =>
    call<RequestResult>("result_ignore_check", { project, path, check }),
  /** « Annuler » après « Retirer » l'assertion : le résultat ne l'ignore plus (E6, X11). */
  resultUnignoreCheck: (project: string, path: string, check: string): Promise<RequestResult> =>
    call<RequestResult>("result_unignore_check", { project, path, check }),

  /** Dernier run de chaque projet qui en a un (O12). */
  projectLastRuns: (): Promise<ProjectLastRun[]> => call<ProjectLastRun[]>("project_last_runs"),

  // --- Fenêtres et zones (F1 à F13) -----------------------------------------

  /** Étiquette de la fenêtre appelante et état de toutes les fenêtres. */
  windowsLoad: (): Promise<WindowContext> => call<WindowContext>("windows_load"),

  /**
   * Ouvre un contenu dans cette fenêtre, dans `zone` ou la zone active (F1) ; un test, sur
   * `step` si elle est donnée (docs/plan-test-une-page.md, R2).
   */
  layoutOpen: (
    content: ContentRef,
    zone: string | null,
    step?: ShownStep,
  ): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_open", { content, zone, ...(step && { step }) }),

  /**
   * Ouvre la sélection de la barre latérale dans la fenêtre qui la suit (Z5) ; en aperçu si
   * `preview` (simple clic, 1.3-a) ; un test, sur `step` si elle est donnée.
   */
  layoutOpenSelection: (
    content: ContentRef,
    preview = false,
    step?: ShownStep,
  ): Promise<WindowsSnapshot> =>
    // Un argument sans effet est omis : le cœur le prend à `false`, ou à rien.
    call<WindowsSnapshot>("layout_open_selection", {
      content,
      ...(preview && { preview }),
      ...(step && { step }),
    }),

  /** L'onglet d'un test de cette fenêtre montre cette étape, ou aucune (R1). */
  layoutShowStep: (tab: string, step: ShownStep | null): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_show_step", { tab, step }),

  /** L'onglet d'une requête devenue l'étape de `test` devient celui du test (R2). */
  layoutBecomeTest: (tab: string, test: string, step: ShownStep): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_become_test", { tab, test, step }),

  /** L'onglet d'un test dont la requête montrée n'est plus une étape devient le sien (R2). */
  layoutBecomeRequest: (tab: string): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_become_request", { tab }),

  layoutActivate: (zone: string, tab: string): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_activate", { zone, tab }),

  layoutClose: (tab: string): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_close", { tab }),

  /** Déplace un onglet vers une zone de cette fenêtre ou d'une autre (F3). */
  layoutMove: (
    tab: string,
    toWindow: string,
    zone: string | null,
    index: number | null,
  ): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_move", { tab, toWindow, zone, index }),

  /** Ouvre l'onglet dans une nouvelle zone à droite ou en dessous de `zone` (F2). */
  layoutSplit: (zone: string, tab: string, side: Side): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_split", { zone, tab, side }),

  layoutResize: (split: string, ratio: number): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_resize", { split, ratio }),

  layoutPreset: (preset: LayoutPreset): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_preset", { preset }),

  layoutSetPlacement: (zone: string, placement: Placement): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_set_placement", { zone, placement }),

  layoutSetFollow: (follow: boolean): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_set_follow", { follow }),

  layoutSetSidebarWidth: (width: number): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_set_sidebar_width", { width }),

  /** La zone devient une fenêtre, à `bounds` si donné (F8). */
  windowDetachZone: (zone: string, bounds: WindowBounds | null): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("window_detach_zone", { zone, bounds }),

  /** L'onglet seul devient une fenêtre, à `bounds` si donné (F8). */
  windowDetachTab: (tab: string, bounds: WindowBounds | null): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("window_detach_tab", { tab, bounds }),

  /** La barre latérale devient une fenêtre pilote (F9). */
  windowDetachSidebar: (bounds: WindowBounds | null): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("window_detach_sidebar", { bounds }),

  /** Ouvre le résultat dans sa fenêtre, ou met la sienne au premier plan (D1, R1). */
  windowDetachResult: (bounds: WindowBounds | null): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("window_detach_result", { bounds }),

  /** Rattache cette fenêtre à la fenêtre principale (F12). */
  windowReattach: (): Promise<WindowsSnapshot> => call<WindowsSnapshot>("window_reattach"),

  windowReattachAll: (): Promise<WindowsSnapshot> => call<WindowsSnapshot>("window_reattach_all"),

  // --- Lot A - Réponse (docs/plan-mvp-a-reponse.md) ---------------------------------------

  /** Corps mis en forme dans `format`, ou dans le format détecté (`null`). */
  responseRender: (
    body: string,
    headers: [string, string][],
    format: ResponseFormat | null,
  ): Promise<RenderedBody> => call<RenderedBody>("response_render", { body, headers, format }),

  /** Aperçu d'un corps HTML, sans script ni ressource distante. */
  responsePreview: (body: string): Promise<HtmlNode[]> =>
    call<HtmlNode[]>("response_preview", { body }),

  /** Filtre JSONPath évalué par le cœur. */
  responseFilter: (body: string, expression: string): Promise<FilterResult> =>
    call<FilterResult>("response_filter", { body, expression }),

  /** Enregistre le corps (sélecteur natif) ; renvoie le chemin écrit, `null` si annulé. */
  responseSave: (
    body: string,
    name: string,
    format: ResponseFormat,
    truncated: boolean,
  ): Promise<string | null> =>
    call<string | null>("response_save", { body, name, format, truncated }),

  /** Efface la réponse affichée d'une requête, dans toutes les fenêtres. */
  responseClear: (project: string, path: string): Promise<ClearedResult> =>
    call<ClearedResult>("response_clear", { project, path }),
  /** « Annuler » l'effacement de la réponse (E3, X11). */
  responseClearUndo: (token: string): Promise<RequestResult> =>
    call<RequestResult>("response_clear_undo", { token }),
  // --- Lot D - Barre latérale (docs/plan-mvp-d-barre-laterale.md) -------------

  /** Nombre de contrats du projet, sans les lire (W1, R5). */
  contractCount: (project: string): Promise<number> => call<number>("contract_count", { project }),

  // --- Lot B : saisie, texte et cURL (docs/plan-mvp-b-saisie-curl.md) -------------

  /** Variables connues et inconnues, en-têtes ajoutés à l'envoi (R1 à R3). */
  requestInput: (
    project: string,
    environment: string,
    path: string | null,
    request: RequestDoc,
  ): Promise<RequestInput> =>
    call<RequestInput>("request_input", { project, environment, path, request }),

  /** La requête en commande cURL, secrets remplacés par une variable du shell (R8 à R10). */
  requestCurl: (
    project: string,
    environment: string,
    path: string | null,
    request: RequestDoc,
  ): Promise<CurlCopy> => call<CurlCopy>("request_curl", { project, environment, path, request }),

  /** Une liste de paires en texte, une ligne par paire (R11). */
  pairsToText: (pairs: Pair[], format: PairsFormat): Promise<string> =>
    call<string>("pairs_to_text", { pairs, format }),

  /** Les paires d'un texte et ses lignes illisibles (R12, R13). */
  pairsFromText: (text: string, format: PairsFormat, previous: Pair[]): Promise<PairsText> =>
    call<PairsText>("pairs_from_text", { text, format, previous }),

  // --- Lot E : tests et étapes (docs/plan-mvp-e-tests-etapes.md)

  /** Test ouvert dans un onglet : ses étapes dans l'ordre (TE2). */
  testRead: (project: string, path: string): Promise<TestView> =>
    call<TestView>("test_read", { project, path }),

  /** « Nouveau test » : dossier du test et son étape 1 (NT1). */
  /** « Nouveau test » sous `parent`, nommé `name` (vue du dossier, AM37) ou par défaut. */
  treeCreateTest: (
    project: string,
    parent: string,
    name: string | null = null,
  ): Promise<CreatedTest> => call<CreatedTest>("tree_create_test", { project, parent, name }),

  /**
   * Test d'une étape d'après une adresse ou une commande cURL collée dans l'accueil d'un projet
   * (docs/plan-accueil-du-projet.md, PA3) ; ses secrets vont au coffre, dans `environment`.
   */
  treeCreateFromText: (project: string, text: string, environment: string): Promise<PastedTest> =>
    call<PastedTest>("tree_create_from_text", { project, text, environment }),

  /** « + Étape » : étape suivante du test ; renvoie son chemin (NT2). */
  treeAddStep: (project: string, test: string): Promise<string> =>
    call<string>("tree_add_step", { project, test }),

  // --- Version 4 (docs/plan-v4.md) : tests en schéma, données, templates ---------------
  /** Enregistre le schéma d'un test (R1, R3) ; rend l'onglet du test. */
  flowSave: (project: string, path: string, flow: Flow): Promise<TestView> =>
    call<TestView>("flow_save", { project, path, flow }),
  /** Ajoute une étape sur un lien ou en fin de liste (4.3-e, 4.3-b bis). */
  flowAddStep: (
    project: string,
    path: string,
    kind: StepKind,
    placement: StepPlacement,
    name: string | null = null,
    protocol: Protocol | null = null,
    nature: string | null = null,
  ): Promise<StepAdded> =>
    call<StepAdded>("flow_add_step", { project, path, kind, placement, name, protocol, nature }),
  /** Ajoute une étape qui joue `target`, un test ou un template déposé (4.3-b ter). */
  flowAddCall: (
    project: string,
    path: string,
    target: string,
    placement: StepPlacement,
  ): Promise<StepAdded> => call<StepAdded>("flow_add_call", { project, path, target, placement }),
  /** Retire une étape (« Supprimer l'étape », « Annuler l'insertion ») ; « Annuler » la remet. */
  flowRemoveStep: (project: string, path: string, step: string): Promise<StepRemoved> =>
    call<StepRemoved>("flow_remove_step", { project, path, step }),
  /** Réécrit une étape importée (Groovy de SoapUI, 2.3-e) ; rend le rapport d'import à jour. */
  flowRewrite: (
    project: string,
    path: string,
    phase: HookPhase | null,
    step: string,
    choice: ScriptChoice,
  ): Promise<ImportReport | null> =>
    call<ImportReport | null>("flow_rewrite", { project, path, phase, step, choice }),
  // V5 lot D : mocks (3.5-a à 3.5-d).
  /** Mocks déclarés du projet, avec leur état. */
  mockList: (project: string): Promise<MockView[]> => call<MockView[]>("mock_list", { project }),
  /** Mocks en cours, tous projets (barre d'état). */
  mockRunning: (): Promise<RunningMock[]> => call<RunningMock[]>("mock_running"),
  /** Proposition de « Nouveau mock » pour un contrat. */
  mockProposal: (project: string, contract: string): Promise<MockProposal> =>
    call<MockProposal>("mock_proposal", { project, contract }),
  /** Le port est-il libre sur le poste ? */
  mockPortFree: (port: number): Promise<boolean> => call<boolean>("mock_port_free", { port }),
  /** Crée un mock, et le démarre si `start`. */
  mockCreate: (project: string, create: MockCreate, start: boolean): Promise<MockView> =>
    call<MockView>("mock_create", { project, create, start }),
  mockStart: (project: string, name: string): Promise<MockView> =>
    call<MockView>("mock_start", { project, name }),
  mockStop: (project: string, name: string): Promise<MockView> =>
    call<MockView>("mock_stop", { project, name }),
  mockRestart: (project: string, name: string): Promise<MockView> =>
    call<MockView>("mock_restart", { project, name }),
  mockStopAll: (): Promise<void> => call<undefined>("mock_stop_all"),
  /** « Ouvrir ↗ » : l'adresse du mock dans le navigateur du système. */
  mockOpen: (project: string, name: string): Promise<void> =>
    call<undefined>("mock_open", { project, name }),
  /** Enregistre un mock (règles, délais, port) ; remet aussi un mock supprimé. */
  mockSave: (project: string, name: string, spec: MockSpec): Promise<MockView> =>
    call<MockView>("mock_save", { project, name, spec }),
  /** Supprime un mock ; rend sa déclaration pour « Annuler ». */
  mockDelete: (project: string, name: string): Promise<MockSpec> =>
    call<MockSpec>("mock_delete", { project, name }),
  mockJournal: (project: string, name: string): Promise<MockCall[]> =>
    call<MockCall[]>("mock_journal", { project, name }),
  mockJournalClear: (project: string, name: string): Promise<void> =>
    call<undefined>("mock_journal_clear", { project, name }),
  /** « Créer une règle depuis cet appel ». */
  mockRuleFromCall: (project: string, name: string, callId: number): Promise<MockView> =>
    call<MockView>("mock_rule_from_call", { project, name, call: callId }),
  /** « Copier en cURL » d'un appel du journal. */
  mockCurl: (project: string, name: string, callId: number): Promise<string> =>
    call<string>("mock_curl", { project, name, call: callId }),
  /** Chemin proposé pour ajouter au contrat l'endpoint d'un appel non simulé. */
  mockEndpointPath: (project: string, name: string, callId: number): Promise<string> =>
    call<string>("mock_endpoint_path", { project, name, call: callId }),
  /** « Ajouter cet endpoint au contrat… ». */
  mockAddEndpoint: (
    project: string,
    name: string,
    method: string,
    path: string,
    summary: string,
  ): Promise<MockView> =>
    call<MockView>("mock_add_endpoint", { project, name, method, path, summary }),
  // V7 lot A : produits et versions métier (6.1-a à c).
  recetteProducts: (project: string): Promise<ProductsView> =>
    call<ProductsView>("recette_products", { project }),
  recetteProductCreate: (project: string, name: string): Promise<ProductsChange> =>
    call<ProductsChange>("recette_product_create", { project, name }),
  recetteProductRename: (project: string, product: string, name: string): Promise<ProductsChange> =>
    call<ProductsChange>("recette_product_rename", { project, product, name }),
  /** Retire un produit ; `undo` donne le jeton de « Annuler ». */
  recetteProductDelete: (project: string, product: string): Promise<ProductsChange> =>
    call<ProductsChange>("recette_product_delete", { project, product }),
  recetteVersionCreate: (
    project: string,
    product: string,
    version: NewVersion,
  ): Promise<ProductsChange> =>
    call<ProductsChange>("recette_version_create", { project, product, version }),
  recetteVersionEdit: (
    project: string,
    product: string,
    version: string,
    edit: VersionEdit,
  ): Promise<ProductsChange> =>
    call<ProductsChange>("recette_version_edit", { project, product, version, edit }),
  /** État d'une version (« Marquer livrée ») ; le cœur pose la date du jour. */
  recetteVersionState: (
    project: string,
    product: string,
    version: string,
    value: ProductVersionState,
  ): Promise<ProductsChange> =>
    call<ProductsChange>("recette_version_state", { project, product, version, value }),
  recetteVersionReorder: (
    project: string,
    product: string,
    ids: string[],
  ): Promise<ProductsChange> =>
    call<ProductsChange>("recette_version_reorder", { project, product, ids }),
  recetteVersionDelete: (
    project: string,
    product: string,
    version: string,
  ): Promise<ProductsChange> =>
    call<ProductsChange>("recette_version_delete", { project, product, version }),
  /** « Annuler » une suppression de produit ou de version. */
  recetteUndo: (project: string, token: string): Promise<ProductsView> =>
    call<ProductsView>("recette_undo", { project, token }),
  /** Ce qui s'applique à une version (6.1-b). */
  recetteApplied: (project: string, product: string, version: string): Promise<Applied> =>
    call<Applied>("recette_applied", { project, product, version }),
  /** Version métier d'un test ; `null` la retire. */
  recetteTestVersion: (project: string, test: string, version: string | null): Promise<void> =>
    call<undefined>("recette_test_version", { project, test, version }),
  /** Nouvelle version d'un test : copie sœur « Nom (v3) » ; rend son chemin. */
  recetteTestNewVersion: (project: string, test: string, version: string): Promise<string> =>
    call<string>("recette_test_new_version", { project, test, version }),
  // V7 lot B1 : exigences (6.2-a à 6.2-b quater).
  recetteRequirements: (project: string): Promise<RequirementsView> =>
    call<RequirementsView>("recette_requirements", { project }),
  recetteRequirement: (project: string, id: string): Promise<RequirementDetail> =>
    call<RequirementDetail>("recette_requirement", { project, id }),
  /** Identifiant proposé pour une nouvelle exigence du dossier (6.2-a ter). */
  recetteRequirementPropose: (project: string, folder: string): Promise<string> =>
    call<string>("recette_requirement_propose", { project, folder }),
  recetteRequirementCreate: (
    project: string,
    requirement: NewRequirement,
  ): Promise<RequirementsChange> =>
    call<RequirementsChange>("recette_requirement_create", { project, requirement }),
  /** Ce que change la saisie, et la remplaçante proposée (6.2-b ter). */
  recetteRequirementCheck: (
    project: string,
    id: string,
    draft: RequirementDraft,
  ): Promise<RequirementCheck> =>
    call<RequirementCheck>("recette_requirement_check", { project, id, draft }),
  /**
   * « Modifier » : correction sans `until`, sinon fin en `until` et remplaçante ; `review` : la
   * règle change sur place et ses tests sont à revoir (V8 lot C, IM1).
   */
  recetteRequirementEdit: (
    project: string,
    id: string,
    draft: RequirementDraft,
    until: string | null,
    replacement: string | null,
    review = false,
  ): Promise<RequirementsChange> =>
    call<RequirementsChange>("recette_requirement_edit", {
      project,
      id,
      draft,
      until,
      replacement,
      review,
    }),
  /** Tests à revoir du projet (6.6-e). */
  recetteReview: (project: string): Promise<ReviewView> =>
    call<ReviewView>("recette_review", { project }),
  /** « Toujours valable » (IM3). */
  recetteReviewValid: (project: string, tests: string[]): Promise<ReviewChange> =>
    call<ReviewChange>("recette_review_valid", { project, tests }),
  recetteReviewUndo: (project: string, token: string): Promise<ReviewView> =>
    call<ReviewView>("recette_review_undo", { project, token }),
  recetteRequirementTerminate: (
    project: string,
    id: string,
    until: string | null,
  ): Promise<RequirementsChange> =>
    call<RequirementsChange>("recette_requirement_terminate", { project, id, until }),
  recetteRequirementDuplicate: (project: string, id: string): Promise<RequirementsChange> =>
    call<RequirementsChange>("recette_requirement_duplicate", { project, id }),
  recetteRequirementMove: (
    project: string,
    id: string,
    folder: string,
  ): Promise<RequirementsChange> =>
    call<RequirementsChange>("recette_requirement_move", { project, id, folder }),
  recetteRequirementDelete: (project: string, id: string): Promise<RequirementsChange> =>
    call<RequirementsChange>("recette_requirement_delete", { project, id }),
  recetteRequirementFolderCreate: (
    project: string,
    parent: string,
    name: string,
  ): Promise<RequirementsChange> =>
    call<RequirementsChange>("recette_requirement_folder_create", { project, parent, name }),
  recetteRequirementFolderRename: (
    project: string,
    folder: string,
    name: string,
  ): Promise<RequirementsChange> =>
    call<RequirementsChange>("recette_requirement_folder_rename", { project, folder, name }),
  recetteRequirementFolderMove: (
    project: string,
    folder: string,
    parent: string,
  ): Promise<RequirementsChange> =>
    call<RequirementsChange>("recette_requirement_folder_move", { project, folder, parent }),
  recetteRequirementFolderDelete: (
    project: string,
    folder: string,
    target: string | null,
  ): Promise<RequirementsChange> =>
    call<RequirementsChange>("recette_requirement_folder_delete", { project, folder, target }),
  recetteRequirementUndo: (project: string, token: string): Promise<RequirementsView> =>
    call<RequirementsView>("recette_requirement_undo", { project, token }),
  /** « Couvre » d'un test (6.2-c). */
  recetteTestCoverage: (project: string, test: string): Promise<TestCoverage> =>
    call<TestCoverage>("recette_test_coverage", { project, test }),
  /** Lie le test à une exigence (entière si `criteria` est vide) ; `remove` retire le lien. */
  recetteTestLink: (
    project: string,
    test: string,
    requirement: string,
    criteria: string[],
    remove: boolean,
  ): Promise<TestCoverage> =>
    call<TestCoverage>("recette_test_link", { project, test, requirement, criteria, remove }),
  /** Lie des tests à une exigence, ou à son critère, en plus de ce qu'ils couvrent (6.2-c bis). */
  recetteRequirementCover: (
    project: string,
    id: string,
    criterion: string | null,
    tests: string[],
  ): Promise<RequirementCovered> =>
    call<RequirementCovered>("recette_requirement_cover", { project, id, criterion, tests }),
  /** Exigences, campagnes et plans qui refuseraient ces tests et dossiers, et pourquoi. */
  recetteDropRefusals: (project: string, paths: string[]): Promise<DropRefusals> =>
    call<DropRefusals>("recette_drop_refusals", { project, paths }),
  /** « Créer un test » sur l'exigence ou un critère (6.2-b quinquies). */
  recetteRequirementTestProposal: (
    project: string,
    id: string,
    criterion: string | null,
  ): Promise<TestProposal> =>
    call<TestProposal>("recette_requirement_test_proposal", { project, id, criterion }),
  recetteRequirementTestCreate: (
    project: string,
    id: string,
    test: NewCoveringTest,
  ): Promise<CreatedTest> =>
    call<CreatedTest>("recette_requirement_test_create", { project, id, test }),
  /** Couverture d'un produit dans une version métier (6.2-d). */
  recetteCoverage: (project: string, product: string, version: string): Promise<Coverage> =>
    call<Coverage>("recette_coverage", { project, product, version }),
  /** « Exporter la couverture » (CSV, sélecteur natif) ; `null` si annulé. */
  recetteCoverageExport: (
    project: string,
    product: string,
    version: string,
  ): Promise<string | null> =>
    call<string | null>("recette_coverage_export", { project, product, version }),
  /** « Importer (CSV) » : fichier choisi et ce qu'il donnerait ; `null` si annulé. */
  recetteRequirementImportPick: (
    project: string,
    product: string,
    since: string,
    folder: string,
  ): Promise<ImportPreview | null> =>
    call<ImportPreview | null>("recette_requirement_import_pick", {
      project,
      product,
      since,
      folder,
    }),
  recetteRequirementImportPreview: (
    project: string,
    product: string,
    since: string,
    folder: string,
    path: string,
  ): Promise<ImportPreview> =>
    call<ImportPreview>("recette_requirement_import_preview", {
      project,
      product,
      since,
      folder,
      path,
    }),
  recetteRequirementImport: (
    project: string,
    product: string,
    since: string,
    folder: string,
    path: string,
  ): Promise<RequirementsChange> =>
    call<RequirementsChange>("recette_requirement_import", {
      project,
      product,
      since,
      folder,
      path,
    }),
  /** Section « Campagnes » : validations et plans de test (V7 C1). */
  recetteValidations: (project: string): Promise<ValidationsView> =>
    call<ValidationsView>("recette_validations", { project }),
  /** Validation d'une version métier (6.3-a). */
  recetteValidation: (project: string, version: string): Promise<ValidationView> =>
    call<ValidationView>("recette_validation", { project, version }),
  /** Ce que couvrira la validation de `version` (6.3-0). */
  recetteValidationProposal: (project: string, version: string): Promise<ValidationProposal> =>
    call<ValidationProposal>("recette_validation_proposal", { project, version }),
  recetteValidationCreate: (project: string, version: string): Promise<CampaignsChange> =>
    call<CampaignsChange>("recette_validation_create", { project, version }),
  recetteValidationDelete: (project: string, version: string): Promise<CampaignsChange> =>
    call<CampaignsChange>("recette_validation_delete", { project, version }),
  /** Campagne vue depuis `environment` (6.3-c). */
  recetteCampaign: (
    project: string,
    version: string,
    id: string,
    environment: string,
  ): Promise<CampaignView> =>
    call<CampaignView>("recette_campaign", { project, version, id, environment }),
  /** Ce que donnera la campagne que décrit « Nouvelle campagne » (6.3-b). */
  recetteCampaignProposal: (project: string, draft: CampaignDraft): Promise<CampaignProposal> =>
    call<CampaignProposal>("recette_campaign_proposal", { project, draft }),
  /** Crée la campagne, avec le produit, la version et la validation qui lui manquent ; ou rien. */
  recetteCampaignCreate: (project: string, draft: CampaignDraft): Promise<CampaignsChange> =>
    call<CampaignsChange>("recette_campaign_create", { project, draft }),
  recetteCampaignEdit: (
    project: string,
    version: string,
    id: string,
    edit: CampaignEdit,
  ): Promise<CampaignsChange> =>
    call<CampaignsChange>("recette_campaign_edit", { project, version, id, edit }),
  /** Ajoute des tests et des dossiers à ce que joue une campagne ou un plan (6.3-e bis). */
  recetteSelectionAdd: (
    project: string,
    target: SelectionTarget,
    paths: string[],
  ): Promise<SelectionAdded> =>
    call<SelectionAdded>("recette_selection_add", { project, target, paths }),
  recetteCampaignDelete: (project: string, version: string, id: string): Promise<CampaignsChange> =>
    call<CampaignsChange>("recette_campaign_delete", { project, version, id }),
  /** Annule une suppression (validation, campagne, plan) ou la création d'une campagne. */
  recetteCampaignUndo: (project: string, token: string): Promise<CampaignsChange> =>
    call<CampaignsChange>("recette_campaign_undo", { project, token }),
  /** « ▶ Lancer sur … » : le run de l'établi ; l'exécution est écrite à sa fin. */
  recetteCampaignLaunch: (
    project: string,
    version: string,
    id: string,
    environment: string,
    confirmed = false,
  ): Promise<RunView> =>
    call<RunView>("recette_campaign_launch", { project, version, id, environment, confirmed }),
  // --- Anomalies (V7 lot E1) ---
  /** Section « Anomalies » et tableau par version (6.4-b). */
  recetteAnomalies: (project: string): Promise<AnomaliesView> =>
    call<AnomaliesView>("recette_anomalies", { project }),
  /** Une anomalie (6.4-c). */
  recetteAnomaly: (project: string, id: string): Promise<AnomalyView> =>
    call<AnomalyView>("recette_anomaly", { project, id }),
  /** Brouillon prérempli depuis le dernier résultat d'une requête (6.4-a, a bis). */
  recetteAnomalyProposal: (project: string, path: string): Promise<AnomalyProposal> =>
    call<AnomalyProposal>("recette_anomaly_proposal", { project, path }),
  /**
   * Crée l'anomalie ; rend son identifiant. `place` : le produit et la version à créer avec elle,
   * dans un projet qui n'en a pas.
   */
  recetteAnomalyCreate: (
    project: string,
    draft: AnomalyDraft,
    place: NewAnomalyPlace | null,
  ): Promise<string> => call<string>("recette_anomaly_create", { project, draft, place }),
  /** « Ajouter à ANO-… » : le même échec, constaté à nouveau (6.4-a bis). */
  recetteAnomalyOccurrence: (project: string, id: string, path: string): Promise<AnomalyView> =>
    call<AnomalyView>("recette_anomaly_occurrence", { project, id, path }),
  recetteAnomalyStatus: (
    project: string,
    id: string,
    change: AnomalyStatusChange,
  ): Promise<AnomalyView> => call<AnomalyView>("recette_anomaly_status", { project, id, change }),
  recetteAnomalyComment: (project: string, id: string, text: string): Promise<AnomalyView> =>
    call<AnomalyView>("recette_anomaly_comment", { project, id, text }),
  /** Clôture après un rejeu réussi (6.4-d, R7). */
  recetteAnomalyClose: (
    project: string,
    id: string,
    resolution: AnomalyResolution,
  ): Promise<AnomalyView> =>
    call<AnomalyView>("recette_anomaly_close", { project, id, resolution }),
  recetteAnomalyAttachment: (project: string, id: string, name: string): Promise<string> =>
    call<string>("recette_anomaly_attachment", { project, id, name }),
  /** « ▶ Rejouer le test » dans l'environnement de l'anomalie (R7). */
  recetteAnomalyReplay: (project: string, id: string, confirmed = false): Promise<RunView> =>
    call<RunView>("recette_anomaly_replay", { project, id, confirmed }),
  /** Outil de suivi du fabricant relié au projet (6.4-f). */
  recetteTracker: (project: string): Promise<TrackerView> =>
    call<TrackerView>("recette_tracker", { project }),
  /** « Relier » : vérifie l'accès, range le jeton au coffre (R8), écrit `recette/outil.yml`. */
  recetteTrackerSave: (
    project: string,
    config: TrackerConfig,
    token: string | null,
  ): Promise<TrackerView> => call<TrackerView>("recette_tracker_save", { project, config, token }),
  recetteTrackerUnlink: (project: string): Promise<TrackerView> =>
    call<TrackerView>("recette_tracker_unlink", { project }),
  /** Crée le ticket de l'anomalie chez le fabricant (6.4-a, 6.4-c). */
  recetteAnomalyTicket: (project: string, id: string): Promise<AnomalyView> =>
    call<AnomalyView>("recette_anomaly_ticket", { project, id }),
  /** Synchronise l'anomalie et son ticket (6.4-c). */
  recetteAnomalySync: (project: string, id: string): Promise<AnomalyView> =>
    call<AnomalyView>("recette_anomaly_sync", { project, id }),
  /** Ouvre le ticket de l'anomalie dans le navigateur du système. */
  recetteAnomalyTicketOpen: (project: string, id: string): Promise<null> =>
    call<null>("recette_anomaly_ticket_open", { project, id }),
  /** V9 lot A : Préférences › Agent (4.10-e). */
  agentLoad: (): Promise<AgentView> => call<AgentView>("agent_load"),
  /** Modèle et effort ; une clé saisie va au coffre (sinon pour la session). */
  agentSave: (prefs: AgentPrefs, key: string | null): Promise<AgentView> =>
    call<AgentView>("agent_save", { prefs, key }),
  agentForgetKey: (): Promise<AgentView> => call<AgentView>("agent_forget_key"),
  /** « Vérifier la clé » : la clé saisie, sinon celle gardée. */
  agentCheck: (key: string | null): Promise<null> => call<null>("agent_check", { key }),
  /** AG1 : propositions pour les opérations cochées d'un contrat (4.10-a, b). */
  agentGenerateContract: (
    project: string,
    contract: string,
    operations: string[],
  ): Promise<Generation> =>
    call<Generation>("agent_generate_contract", { project, contract, operations }),
  /** AG2 : propositions pour les critères d'une exigence (4.10-c). */
  agentGenerateRequirement: (project: string, id: string): Promise<Generation> =>
    call<Generation>("agent_generate_requirement", { project, id }),
  agentGeneration: (id: string): Promise<Generation> =>
    call<Generation>("agent_generation", { id }),
  /** « Créer N tests » (R2). */
  agentCreate: (project: string, generation: string, chosen: string[]): Promise<AgentCreated> =>
    call<AgentCreated>("agent_create", { project, generation, chosen }),
  agentCreateUndo: (project: string, token: string): Promise<null> =>
    call<null>("agent_create_undo", { project, token }),
  /** AG3 : analyse de l'échec de la dernière exécution d'une requête (4.10-d). */
  agentAnalyze: (project: string, path: string): Promise<Analysis> =>
    call<Analysis>("agent_analyze", { project, path }),
  /** « C'est le test : … » : l'assertion corrigée écrite dans la requête ; `false` si déjà là. */
  agentFixAssertion: (
    project: string,
    path: string,
    assertion: ProposedAssertion,
  ): Promise<boolean> => call<boolean>("agent_fix_assertion", { project, path, assertion }),

  // ---- V9 lot B : note de qualité (4.11-a, 4.11-b) ----
  qualityTest: (project: string, path: string): Promise<TestQuality | null> =>
    call<TestQuality | null>("quality_test", { project, path }),
  qualityFolder: (project: string, path: string): Promise<FolderQuality> =>
    call<FolderQuality>("quality_folder", { project, path }),

  // ---- V9 lot C : tests de sécurité (3.6-a, 3.6-b) ----
  securityPlan: (project: string, contract: string, environment: string): Promise<SecurityPlan> =>
    call<SecurityPlan>("security_plan", { project, contract, environment }),
  securityRun: (
    project: string,
    contract: string,
    environment: string,
    kinds: SecurityCheckKind[],
    confirmed: boolean,
  ): Promise<SecurityReport> =>
    call<SecurityReport>("security_run", { project, contract, environment, kinds, confirmed }),
  securityExport: (project: string, id: string, format: DashboardFormat): Promise<string | null> =>
    call<string | null>("security_export", { project, id, format }),
  securityAnomalyProposal: (
    project: string,
    id: string,
    kind: SecurityCheckKind,
  ): Promise<AnomalyProposal> =>
    call<AnomalyProposal>("security_anomaly_proposal", { project, id, kind }),
  /** V9 lot D : réglage d'une charge sur un test (5.4-a). */
  loadPlan: (project: string, test: string, environment: string): Promise<LoadPlan> =>
    call<LoadPlan>("load_plan", { project, test, environment }),
  /** Lance la charge ; la suite arrive par `arnod://charge`. */
  loadStart: (
    project: string,
    test: string,
    environment: string,
    settings: LoadSettings,
    confirmed: boolean,
  ): Promise<LoadReport> =>
    call<LoadReport>("load_start", { project, test, environment, settings, confirmed }),
  loadStop: (id: string): Promise<boolean> => call<boolean>("load_stop", { id }),
  loadExport: (project: string, id: string, format: DashboardFormat): Promise<string | null> =>
    call<string | null>("load_export", { project, id, format }),
  /** V8 lot A : critères de sortie du projet (6.5-a). */
  recetteCriteria: (project: string): Promise<CriteriaSettings> =>
    call<CriteriaSettings>("recette_criteria", { project }),
  recetteCriteriaSave: (project: string, model: ExitCriteriaModel): Promise<CriteriaSettings> =>
    call<CriteriaSettings>("recette_criteria_save", { project, model }),
  /** Critères et décisions d'une validation (6.5-b, e). */
  recetteExit: (project: string, version: string): Promise<ExitView> =>
    call<ExitView>("recette_exit", { project, version }),
  recetteExitSet: (
    project: string,
    version: string,
    environment: string | null,
    criteria: ExitCriterion[] | null,
  ): Promise<ExitView> =>
    call<ExitView>("recette_exit_set", { project, version, environment, criteria }),
  /** Prononce la décision et produit le PV (6.5-c, d). */
  recetteDecide: (
    project: string,
    version: string,
    draft: DecisionDraft,
  ): Promise<DecisionRecord> => call<DecisionRecord>("recette_decide", { project, version, draft }),
  recettePvSave: (
    project: string,
    version: string,
    number: number,
    signed: boolean,
  ): Promise<string | null> =>
    call<string | null>("recette_pv_save", { project, version, number, signed }),
  recettePvOpen: (
    project: string,
    version: string,
    number: number,
    signed: boolean,
  ): Promise<null> => call<null>("recette_pv_open", { project, version, number, signed }),
  recettePvAttach: (
    project: string,
    version: string,
    number: number,
  ): Promise<DecisionRecord | null> =>
    call<DecisionRecord | null>("recette_pv_attach", { project, version, number }),
  /** Tableau de bord des produits (6.7-a). */
  recetteDashboard: (project: string): Promise<DashboardView> =>
    call<DashboardView>("recette_dashboard", { project }),
  /** Un produit par version (6.7-b). */
  recetteDashboardProduct: (project: string, product: string): Promise<ProductDashboard> =>
    call<ProductDashboard>("recette_dashboard_product", { project, product }),
  /** Une version sur un environnement et ses échecs (6.5-b bis, 6.7-d). */
  recetteDashboardVersion: (
    project: string,
    version: string,
    environment: string | null,
  ): Promise<VersionDashboard> =>
    call<VersionDashboard>("recette_dashboard_version", { project, version, environment }),
  /** « Changer la catégorie » d'un échec (6.7-d). */
  recetteFailureCategory: (
    project: string,
    version: string,
    campaign: string,
    environment: string,
    number: number,
    path: string,
    category: FailureCategory,
  ): Promise<void> =>
    call<undefined>("recette_failure_category", {
      project,
      version,
      campaign,
      environment,
      number,
      path,
      category,
    }),
  /** Exporte le niveau affiché ; rend le chemin écrit, `null` si le choix est annulé. */
  recetteDashboardExport: (
    project: string,
    target: DashboardTarget,
    format: DashboardFormat,
  ): Promise<string | null> =>
    call<string | null>("recette_dashboard_export", { project, target, format }),
  /** Compte rendu (6.3-d). */
  recetteCampaignReport: (
    project: string,
    version: string,
    id: string,
    environment: string,
  ): Promise<CampaignReport> =>
    call<CampaignReport>("recette_campaign_report", { project, version, id, environment }),
  /** « Exporter en Markdown » ; `null` si l'utilisateur annule. */
  recetteCampaignReportExport: (
    project: string,
    version: string,
    id: string,
    environment: string,
  ): Promise<string | null> =>
    call<string | null>("recette_campaign_report_export", { project, version, id, environment }),
  /** Plan de test (6.3-e). */
  recettePlan: (project: string, id: string): Promise<PlanView> =>
    call<PlanView>("recette_plan", { project, id }),
  recettePlanSave: (
    project: string,
    id: string | null,
    plan: TestPlanDraft,
  ): Promise<CampaignsChange> => call<CampaignsChange>("recette_plan_save", { project, id, plan }),
  recettePlanDelete: (project: string, id: string): Promise<CampaignsChange> =>
    call<CampaignsChange>("recette_plan_delete", { project, id }),
  /** Étape requête insérée : la requête d'une opération d'un contrat, sans lien (4.3-b quater). */
  flowStepOperation: (
    project: string,
    path: string,
    step: string,
    contract: string,
    operation: string,
    environment: string | null,
  ): Promise<TestView> =>
    call<TestView>("flow_step_operation", {
      project,
      path,
      step,
      contract,
      operation,
      environment,
    }),
  hooksRemoveStep: (
    project: string,
    path: string,
    phase: HookPhase,
    step: string,
  ): Promise<HooksView> => call<HooksView>("hooks_remove_step", { project, path, phase, step }),
  /** Avant / Après d'un dossier (4.7-c). */
  hooksRead: (project: string, path: string): Promise<HooksView> =>
    call<HooksView>("hooks_read", { project, path }),
  hooksSave: (project: string, path: string, hooks: FolderHooks): Promise<HooksView> =>
    call<HooksView>("hooks_save", { project, path, hooks }),
  hooksAddStep: (
    project: string,
    path: string,
    phase: HookPhase,
    kind: StepKind,
    name: string | null = null,
  ): Promise<HooksView> => call<HooksView>("hooks_add_step", { project, path, phase, kind, name }),
  /** Propriétés d'un dossier et leur origine (4.8-a). */
  folderProperties: (
    project: string,
    path: string,
    environment: string,
  ): Promise<FolderProperty[]> =>
    call<FolderProperty[]>("folder_properties", { project, path, environment }),
  folderSetProperties: (
    project: string,
    path: string,
    properties: { name: string; value: string }[],
    environment: string,
  ): Promise<FolderProperty[]> =>
    call<FolderProperty[]>("folder_set_properties", { project, path, properties, environment }),
  /** Jeu de données d'une requête (4.7-a). */
  dataRead: (project: string, path: string): Promise<DataSet | null> =>
    call<DataSet | null>("data_read", { project, path }),
  dataSave: (project: string, path: string, table: DataTable): Promise<DataSet> =>
    call<DataSet>("data_save", { project, path, table }),
  /** « Fichier » : sélecteur natif (4.7-a bis) ; `null` si l'utilisateur annule. */
  dataImport: (project: string, path: string): Promise<DataReceived | null> =>
    call<DataReceived | null>("data_import", { project, path }),
  /** Fichier déposé sur « Données » (4.7-a ter) : même suite que `dataImport`. */
  dataDrop: (
    project: string,
    path: string,
    name: string,
    content: number[],
  ): Promise<DataReceived> => call<DataReceived>("data_drop", { project, path, name, content }),
  /** V3 lot B : « Choisir… » d'un fichier du corps, copié dans `fichiers/` (R2). */
  bodyFilePick: (project: string): Promise<BodyFile | null> =>
    call<BodyFile | null>("body_file_pick", { project }),
  /** V3 lot B : fichier glissé depuis l'explorateur, écrit dans `fichiers/` (R2). */
  bodyFileDrop: (project: string, name: string, content: number[]): Promise<BodyFile> =>
    call<BodyFile>("body_file_drop", { project, name, content }),
  /** V3 lot B : taille, présence et place des fichiers d'un corps (4.5-b). */
  bodyFiles: (project: string, paths: string[]): Promise<BodyFile[]> =>
    call<BodyFile[]>("body_files", { project, paths }),

  /** V3 lot A : lit le schéma GraphQL par introspection et le garde sur le poste (R6). */
  graphqlIntrospect: (
    project: string,
    environment: string,
    path: string | null,
    request: RequestDoc,
  ): Promise<GraphqlSchema> =>
    call<GraphqlSchema>("graphql_introspect", { project, environment, path, request }),

  /** V3 lot A : schéma gardé pour l'adresse écrite d'une requête. */
  graphqlSchema: (project: string, url: string): Promise<GraphqlSchema | null> =>
    call<GraphqlSchema | null>("graphql_schema", { project, url }),

  /** V3 lot A : propositions au curseur (en caractères). */
  graphqlSuggest: (
    project: string,
    url: string,
    query: string,
    cursor: number,
  ): Promise<GraphqlSuggestion[]> =>
    call<GraphqlSuggestion[]>("graphql_suggest", { project, url, query, cursor }),
  dataRemove: (project: string, path: string): Promise<void> =>
    call<undefined>("data_remove", { project, path }),
  /** Lignes d'un texte collé depuis un tableur (JD2). */
  dataParse: (text: string): Promise<string[][]> => call<string[][]>("data_parse", { text }),
  dataOpen: (project: string, path: string): Promise<void> =>
    call<undefined>("data_open", { project, path }),
  /** Requête d'un cas, résolue et masquée (4.7-a). */
  dataCase: (
    project: string,
    path: string,
    request: RequestDoc,
    environment: string,
    caseNumber: number,
  ): Promise<CasePreview> =>
    call<CasePreview>("data_case", { project, path, request, environment, case: caseNumber }),
  /** Envoie les cas d'un jeu de données (4.7-b, R12). */
  requestSendCases: (
    project: string,
    execId: string,
    environment: string,
    path: string,
    request: RequestDoc,
    confirmed: boolean,
    cases: number[] | null = null,
  ): Promise<CasesOutcome> =>
    call<CasesOutcome>("request_send_cases", {
      project,
      execId,
      environment,
      path,
      request,
      confirmed,
      cases,
    }),
  /** Templates du projet (R16). */
  templateList: (project: string): Promise<TemplateSummary[]> =>
    call<TemplateSummary[]>("template_list", { project }),
  templateCategories: (project: string): Promise<string[]> =>
    call<string[]>("template_categories", { project }),
  templateRead: (project: string, path: string): Promise<TemplateView> =>
    call<TemplateView>("template_read", { project, path }),
  templateSaveParams: (
    project: string,
    path: string,
    params: TemplateParam[],
  ): Promise<TemplateView> => call<TemplateView>("template_save_params", { project, path, params }),
  /** Paramètres proposés à la création d'un template (4.8-b, R18). */
  templateCandidates: (
    project: string,
    folder: string,
    environment: string,
  ): Promise<TemplateCandidate[]> =>
    call<TemplateCandidate[]>("template_candidates", { project, folder, environment }),
  templateCreate: (
    project: string,
    folder: string,
    name: string,
    category: string,
    params: TemplateParam[],
    replace: boolean,
  ): Promise<TemplateView> =>
    call<TemplateView>("template_create", { project, folder, name, category, params, replace }),
  /** « Utiliser dans un dossier… » (4.8-d) : chemin de l'utilisation ; sans nom, celui du template. */
  templateUse: (
    project: string,
    template: string,
    folder: string,
    name: string | null,
  ): Promise<string> => call<string>("template_use", { project, template, folder, name }),
  templateInstance: (project: string, path: string): Promise<InstanceView> =>
    call<InstanceView>("template_instance", { project, path }),
  templateSetValues: (
    project: string,
    path: string,
    values: Record<string, string>,
  ): Promise<InstanceView> => call<InstanceView>("template_set_values", { project, path, values }),
  /** Valeurs écrites d'un endpoint (3.2-d, R19). */
  templateLiterals: (project: string, path: string): Promise<Literal[]> =>
    call<Literal[]>("template_literals", { project, path }),
  templateFromRequest: (
    project: string,
    path: string,
    name: string,
    category: string,
    params: string[],
  ): Promise<TemplateView> =>
    call<TemplateView>("template_from_request", { project, path, name, category, params }),
  /** « Afficher » une section depuis « Plus » (1.2-d bis, R21). */
  sectionsShow: (project: string, section: string, shown: boolean): Promise<string[]> =>
    call<string[]>("sections_show", { project, section, shown }),

  /** Requêtes du projet, hors `path`, qui lisent l'une des variables `names` (EX5). */
  requestVariableUsers: (project: string, path: string, names: string[]): Promise<VariableUser[]> =>
    call<VariableUser[]>("request_variable_users", { project, path, names }),
  /** Chemin généralisé proposé pour un essai, s'il y en a un (2.2-c). */
  trialGeneralization: (project: string, path: string): Promise<PathGeneralization | null> =>
    call<PathGeneralization | null>("trial_generalization", { project, path }),
  /** « Généraliser » le chemin d'un essai ; renvoie les requêtes modifiées (2.2-c). */
  trialGeneralize: (project: string, path: string): Promise<string[]> =>
    call<string[]>("trial_generalize", { project, path }),
  /** « Garder tel quel » le chemin d'un essai (2.2-c). */
  trialKeepPath: (project: string, path: string): Promise<void> =>
    call<null>("trial_keep_path", { project, path }).then(() => undefined),
  /** « Transférer au référentiel de tests » : l'essai devient l'étape 1 d'un test (2.2-b). */
  trialTransfer: (
    project: string,
    path: string,
    name: string,
    parent: string,
  ): Promise<TransferredTrial> =>
    call<TransferredTrial>("trial_transfer", { project, path, name, parent }),
  /** « Ranger dans un projet » les essais d'un contrat déduit de « Non classés » (2.2-d). */
  trialFile: (
    project: string,
    contract: string,
    target: string,
    into: string | null,
  ): Promise<FiledTrials> => call<FiledTrials>("trial_file", { project, contract, target, into }),
  /** « Annuler » un rangement d'essais (2.2-d). */
  trialFileUndo: (undoToken: string): Promise<void> =>
    call<null>("trial_file_undo", { undoToken }).then(() => undefined),
  /** Valeurs dynamiques proposées à la frappe de `{{$`, avec un exemple (5.1-h). */
  dynamicValues: (): Promise<DynamicValue[]> => call<DynamicValue[]>("dynamic_values"),

  // --- Lot H - Réseau et authentification (docs/plan-mvp-h-reseau-auth.md) ----
  /** Préférences réseau du poste (1.6-e). */
  networkLoad: (): Promise<NetworkView> => call<NetworkView>("network_load"),
  networkSave: (prefs: NetworkPrefsInput): Promise<NetworkView> =>
    call<NetworkView>("network_save", { prefs }),
  /** Choisit un certificat et le lit, sans l'ajouter ; `null` : choix annulé (R4). */
  networkPickAuthority: (): Promise<CertificateInfo | null> =>
    call<CertificateInfo | null>("network_pick_authority"),
  networkAddAuthority: (pem: string): Promise<NetworkView> =>
    call<NetworkView>("network_add_authority", { pem }),
  networkRemoveAuthority: (fingerprint: string): Promise<NetworkView> =>
    call<NetworkView>("network_remove_authority", { fingerprint }),
  /** Authentification du projet, jeton et usage (3.4-a). */
  projectAuthLoad: (project: string, environment: string): Promise<ProjectAuthView> =>
    call<ProjectAuthView>("project_auth_load", { project, environment }),
  projectAuthSave: (
    project: string,
    environment: string,
    auth: Auth,
    clientSecret: string | null,
  ): Promise<ProjectAuthView> =>
    call<ProjectAuthView>("project_auth_save", { project, environment, auth, clientSecret }),
  oauth2TokenRenew: (project: string, environment: string): Promise<ProjectAuthView> =>
    call<ProjectAuthView>("oauth2_token_renew", { project, environment }),
  oauth2TokenForget: (project: string, environment: string): Promise<ProjectAuthView> =>
    call<ProjectAuthView>("oauth2_token_forget", { project, environment }),
  /** Cookies gardés de l'environnement ; avec `url`, ceux de son hôte (3.4-g). */
  cookiesList: (project: string, environment: string, url: string | null): Promise<CookieJarView> =>
    call<CookieJarView>("cookies_list", { project, environment, url }),
  cookiesClear: (
    project: string,
    environment: string,
    domain: string | null,
    url: string | null,
  ): Promise<CookieJarView> =>
    call<CookieJarView>("cookies_clear", { project, environment, domain, url }),
  cookiesSetSending: (
    project: string,
    environment: string,
    domain: string,
    enabled: boolean,
    url: string | null,
  ): Promise<CookieJarView> =>
    call<CookieJarView>("cookies_set_sending", { project, environment, domain, enabled, url }),
  // --- Lot F : onglets et clavier ---------------------------------------------

  /** L'onglet d'aperçu devient permanent : double-clic, modification, glisser (1.3-a). */
  layoutPin: (tab: string): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_pin", { tab }),

  /** Ferme plusieurs onglets de cette fenêtre : « Fermer les autres », « Fermer tout » (1.3-b). */
  layoutCloseTabs: (tabs: string[]): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_close_tabs", { tabs }),

  /** Masque ou affiche la barre latérale de la fenêtre principale (Ctrl+\, 1.4-j). */
  layoutSetSidebarHidden: (hidden: boolean): Promise<WindowsSnapshot> =>
    call<WindowsSnapshot>("layout_set_sidebar_hidden", { hidden }),
  // --- Lot I - Fichiers modifiés hors d'Arnod ---

  /** Éléments où le fichier et le brouillon diffèrent ; `base` : version de départ (R9). */
  requestConflict: (
    project: string,
    path: string,
    base: RequestDoc,
    draft: RequestDoc,
  ): Promise<RequestConflict> =>
    call<RequestConflict>("request_conflict", { project, path, base, draft }),

  /** Règle le conflit selon les choix et écrit le fichier une seule fois (R11). */
  requestConflictResolve: (
    project: string,
    path: string,
    draft: RequestDoc,
    choices: Record<string, ConflictSide>,
  ): Promise<RequestDoc> =>
    call<RequestDoc>("request_conflict_resolve", { project, path, draft, choices }),
  // Lot G - Démarrage et erreurs.

  /** Erreur bloquante du démarrage, décrite ; `null` si Arnod peut démarrer. */
  startupStatus: (): Promise<StartupProblem | null> =>
    call<StartupProblem | null>("startup_status"),

  /** Relit le fichier en échec ; `automatic` pour un essai automatique (R4). */
  startupRetry: (automatic: boolean): Promise<StartupProblem | null> =>
    call<StartupProblem | null>("startup_retry", { automatic }),

  /** Met le fichier en échec de côté (renommé, intact) et repart d'un état vide (R3). */
  startupStartEmpty: (): Promise<StartupProblem | null> =>
    call<StartupProblem | null>("startup_start_empty"),

  /** Ouvre le dossier de données, la page des versions ou l'issue préremplie (R6). */
  startupOpen: (target: StartupTarget): Promise<null> => call<null>("startup_open", { target }),

  /** Quitte Arnod sans rien écrire. */
  startupQuit: (): Promise<null> => call<null>("startup_quit"),

  /** L'interface est prête : la fenêtre, créée cachée, apparaît (0.3-a). */
  windowReady: (): Promise<null> => call<null>("window_ready"),

  // Lot J - Copier et déplacer (4.1-f, 4.1-g).
  /**
   * Destinations de la requête `path` de `project` dans le projet `target` ; avec `operation`,
   * celles d'une opération de contrat qui n'a pas encore de requête (`path` est vide).
   */
  transferTargets: (
    project: string,
    path: string,
    target: string,
    operation: string | null = null,
  ): Promise<TransferTargets> =>
    call<TransferTargets>("transfer_targets", { project, path, target, operation }),
  /** « Ce qui change » si la requête va à `destination` du projet `target`. */
  transferPreview: (
    project: string,
    path: string,
    target: string,
    destination: TransferTarget,
    mode: TransferMode,
  ): Promise<TransferChange[]> =>
    call<TransferChange[]>("transfer_preview", { project, path, target, destination, mode }),
  /** Copie ou déplace la requête ; le jeton sert à « Annuler ». */
  transferApply: (
    project: string,
    path: string,
    target: string,
    destination: TransferTarget,
    mode: TransferMode,
  ): Promise<TransferDone> =>
    call<TransferDone>("transfer_apply", { project, path, target, destination, mode }),
  /**
   * Glisse le dossier, le test ou le template `path` de `project` vers le dossier `folder` du
   * projet `target` (ou vers ses « Templates ») ; le jeton sert à « Annuler » (`transferUndo`).
   */
  transferFolder: (
    project: string,
    path: string,
    target: string,
    folder: string,
    kind: FolderTransferKind,
    mode: TransferMode,
  ): Promise<FolderTransferDone> =>
    call<FolderTransferDone>("transfer_folder", { project, path, target, folder, kind, mode }),
  /** « Annuler » une copie ou un déplacement. */
  transferUndo: (undoToken: string): Promise<void> =>
    call<null>("transfer_undo", { undoToken }).then(() => undefined),

  // Lot L allégé - Mises à jour (1.6-g).
  /** Préférences et dernière version trouvée. */
  updatesLoad: (): Promise<UpdatesView> => call<UpdatesView>("updates_load"),
  /** Enregistre la vérification automatique et le canal. */
  updatesSave: (automatic: boolean, channel: UpdateChannel): Promise<UpdatesView> =>
    call<UpdatesView>("updates_save", { automatic, channel }),
  /** Cherche une version plus récente ; `automatic` : seulement si c'est dû. */
  updatesCheck: (automatic: boolean): Promise<UpdatesView> =>
    call<UpdatesView>("updates_check", { automatic }),
  /** Ouvre la page d'une release dans le navigateur du système. */
  updatesOpen: (url: string): Promise<void> =>
    call<null>("updates_open", { url }).then(() => undefined),

  // Sélection multiple (4.1-a quater).
  /** Déplace, duplique ou met à la corbeille les éléments `paths` ; le jeton sert à « Annuler ». */
  treeBatch: (project: string, paths: string[], action: BatchAction): Promise<BatchResult> =>
    call<BatchResult>("tree_batch", { project, paths, action }),
  /** « Annuler » une action sur la sélection. */
  treeBatchUndo: (undoToken: string): Promise<void> =>
    call<null>("tree_batch_undo", { undoToken }).then(() => undefined),
  /** Exécute les requêtes de la sélection, contenu des dossiers compris. */
  runSelection: (
    project: string,
    paths: string[],
    environment: string,
    confirmed: boolean,
  ): Promise<RunView> => call<RunView>("run_selection", { project, paths, environment, confirmed }),

  // Lot L - Mises à jour installées par Arnod (1.6-g).
  /** Télécharge et vérifie la version trouvée ; la progression arrive par `onUpdates`. */
  updatesDownload: (): Promise<UpdatesView> => call<UpdatesView>("updates_download"),
  /** Arrête le téléchargement et oublie le paquet téléchargé. */
  updatesCancel: (): Promise<UpdatesView> => call<UpdatesView>("updates_cancel"),
  /**
   * Installe le paquet vérifié : `now`, Arnod se ferme et redémarre (la promesse ne se résout
   * pas) ; sinon, à la fermeture d'Arnod.
   */
  updatesInstall: (now: boolean): Promise<UpdatesView> =>
    call<UpdatesView>("updates_install", { now }),

  // --- Plan qualité, lot C : sortie sans perdre un brouillon (R6) ---
  /** Réponse à `arnod://quitter` : `saved` faux abandonne la sortie d'Arnod. */
  windowQuitReady: (saved: boolean): Promise<void> =>
    call<null>("window_quit_ready", { saved }).then(() => undefined),

  // --- Version 1 (docs/plan-v1.md) : apparence, raccourcis (1.6-f, 1.6-f bis) ---
  /** Préférences d'interface ; la fenêtre prend son thème et son zoom. */
  interfaceLoad: (): Promise<InterfaceView> => call<InterfaceView>("interface_load"),
  /** Thème, zoom et police des éditeurs ; appliqués et diffusés à toutes les fenêtres. */
  interfaceSaveAppearance: (appearance: Appearance): Promise<InterfaceView> =>
    call<InterfaceView>("interface_save_appearance", { appearance }),
  /**
   * Donne `keys` à l'action (`null` : retire son raccourci). Un conflit revient sans rien
   * changer, sauf `replace`.
   */
  interfaceSetShortcut: (
    action: string,
    keys: string | null,
    replace: boolean,
  ): Promise<ShortcutChange> =>
    call<ShortcutChange>("interface_set_shortcut", { action, keys, replace }),
  /** « Rétablir les raccourcis par défaut ». */
  interfaceResetShortcuts: (): Promise<InterfaceView> =>
    call<InterfaceView>("interface_reset_shortcuts"),

  // --- Version 1 : historique des envois (5.1-c bis) ---
  /** Envois gardés de la requête, chacun comparé au précédent. */
  historyLoad: (project: string, path: string): Promise<HistoryView> =>
    call<HistoryView>("history_load", { project, path }),
  /** Différences d'un envoi avec le précédent. */
  historyDiff: (project: string, path: string, id: string): Promise<HistoryDiff> =>
    call<HistoryDiff>("history_diff", { project, path, id }),
  /** « Effacer » l'historique de la requête. */
  historyClear: (project: string, path: string): Promise<HistoryView> =>
    call<HistoryView>("history_clear", { project, path }),
  /** « Annuler » après « Effacer » : les envois effacés reviennent. */
  historyRestore: (project: string, path: string, entries: HistoryEntry[]): Promise<HistoryView> =>
    call<HistoryView>("history_restore", { project, path, entries }),

  // --- Version 2, lot A : recherche Ctrl+K (1.5-a, 1.5-b) ---
  /**
   * Résultats de `text` dans les projets du workspace (`null` : tous les projets). `refresh` relit
   * les projets (à l'ouverture de la recherche) ; sinon le cœur reprend ceux qu'il a lus.
   */
  searchQuery: (workspace: string | null, text: string, refresh: boolean): Promise<SearchResults> =>
    call<SearchResults>("search_query", { workspace, text, refresh }),

  // --- Version 2, lot B : étiquettes partagées (4.9-b) ---
  /** Étiquettes d'un dossier : elles valent pour tout ce qu'il contient. */
  treeSetFolderTags: (project: string, path: string, tags: string[]): Promise<void> =>
    call<null>("tree_set_folder_tags", { project, path, tags }).then(() => undefined),

  // --- Version 2, lot D : ligne de commande (5.3-c) ---
  /**
   * Commande `arnod run` d'un test ou d'un dossier (`path`), avec l'environnement donné, citée
   * pour le terminal du poste (`shell` absent) ; refusée (`notFound`) si le dossier n'existe plus.
   */
  cliCommand: (
    project: string,
    path: string,
    environment: string | null,
    shell: CliShell | null = null,
  ): Promise<string> => call<string>("cli_command", { project, path, environment, shell }),

  // --- Version 2, lots E et F : synchronisation Git (7.1-a à 7.1-e) ---
  /** État de la synchronisation du projet, sans réseau. */
  syncStatus: (project: string): Promise<SyncView> => call<SyncView>("sync_status", { project }),
  /** Vérifie ce qui arrive des collègues (Q6), sans rien écrire dans le projet. */
  syncCheck: (project: string): Promise<SyncView> => call<SyncView>("sync_check", { project }),
  syncLoginOptions: (): Promise<SyncLoginOptions> => call<SyncLoginOptions>("sync_login_options"),
  /** Connexion par le navigateur : ouvre la page de la forge, rend le code à saisir. */
  syncConnectStart: (forge: SyncForge, host: string): Promise<SyncDeviceCode> =>
    call<SyncDeviceCode>("sync_connect_start", { forge, host }),
  /** Attend la validation dans le navigateur ; le jeton va au coffre. */
  syncConnectWait: (forge: SyncForge, host: string): Promise<SyncAccount> =>
    call<SyncAccount>("sync_connect_wait", { forge, host }),
  syncConnectCancel: (forge: SyncForge, host: string): Promise<void> =>
    call<null>("sync_connect_cancel", { forge, host }).then(() => undefined),
  /** Jeton personnel saisi, vérifié par la forge puis rangé au coffre. */
  syncToken: (
    forge: SyncForge,
    host: string,
    token: string,
    login: string | null,
  ): Promise<SyncAccount> => call<SyncAccount>("sync_token", { forge, host, token, login }),
  syncRepositories: (account: SyncAccount, query: string): Promise<SyncRepository[]> =>
    call<SyncRepository[]>("sync_repositories", { account, query }),
  syncCreateRepository: (account: SyncAccount, name: string): Promise<SyncRepository> =>
    call<SyncRepository>("sync_create_repository", { account, name }),
  /** « Relier et envoyer » (7.1-a). */
  syncLink: (
    project: string,
    url: string,
    branch: string,
    account: SyncAccount | null,
  ): Promise<SyncView> => call<SyncView>("sync_link", { project, url, branch, account }),
  /** Récupérer (`push` faux), récupérer puis envoyer, ou envoyer seulement (`pull` faux). */
  syncPullPush: (
    project: string,
    items: string[],
    message: string,
    pull: boolean,
    push: boolean,
  ): Promise<SyncView> => call<SyncView>("sync_pull_push", { project, items, message, pull, push }),
  syncConflicts: (project: string): Promise<SyncConflicts> =>
    call<SyncConflicts>("sync_conflicts", { project }),
  /** « Valider la résolution » : chemin → élément → version gardée. */
  syncResolve: (
    project: string,
    choices: Record<string, Record<string, SyncChoice>>,
  ): Promise<SyncView> => call<SyncView>("sync_resolve", { project, choices }),
  syncAbandon: (project: string): Promise<SyncView> => call<SyncView>("sync_abandon", { project }),
  syncJournal: (project: string, path: string): Promise<JournalEntry[]> =>
    call<JournalEntry[]>("sync_journal", { project, path }),
  syncMissingSecrets: (project: string): Promise<MissingSecrets[]> =>
    call<MissingSecrets[]>("sync_missing_secrets", { project }),
  syncSecretsLater: (project: string, environment: string, names: string[]): Promise<void> =>
    call<null>("sync_secrets_later", { project, environment, names }).then(() => undefined),
};

/** Événements diffusés par le cœur à toutes les fenêtres (F11). */
export const EVENTS = {
  windows: "arnod://fenetres",
  catalog: "arnod://catalogue",
  project: "arnod://projet",
  close: "arnod://fermer",
  activeRequest: "arnod://requete-active",
  result: "arnod://resultat",
  // 5.1-a (E1) : phase franchie par un envoi en cours.
  sendProgress: "arnod://envoi",
  run: "arnod://run",
  statuses: "arnod://statuts",
  // Lot H : « Préférences… » du menu natif.
  preferences: "arnod://preferences",
  // Lot F : raccourci choisi dans le menu natif Fenêtre.
  shortcut: "arnod://raccourci",
  // Lot I : fichiers modifiés hors d'Arnod.
  files: "arnod://fichiers",
  // Lot L : version trouvée et installation.
  updates: "arnod://mise-a-jour",
  // Plan qualité, lot C : sortie demandée, chaque fenêtre enregistre puis répond (R6).
  quit: "arnod://quitter",
  // Version 1 : préférences d'interface du poste (thème, police, raccourcis).
  interface: "arnod://interface",
  // Version 2, lot E : état de la synchronisation d'un projet.
  sync: "arnod://synchro",
  // V5 lot D : mocks en cours, et chaque appel reçu par un mock.
  mocks: "arnod://mocks",
  mockCall: "arnod://mock-appel",
  // V6 lot D1 : gestes enregistrés dans le navigateur du poste.
  uiRecording: "arnod://ihm-enregistrement",
  // V9 lot D : avancement d'une charge, chaque seconde puis à la fin.
  load: "arnod://charge",
} as const;

/** Abonnements aux événements du cœur ; chacun renvoie sa fonction de désabonnement. */
export const events = {
  /** Toutes les fenêtres, après chaque changement de disposition. */
  onWindows: (handler: (snapshot: WindowsSnapshot) => void): Promise<UnlistenFn> =>
    listen<WindowsSnapshot>(EVENTS.windows, (event) => {
      handler(event.payload);
    }),

  /** Nouvel instantané du catalogue, après une modification dans n'importe quelle fenêtre. */
  onCatalog: (handler: (snapshot: CatalogSnapshot) => void): Promise<UnlistenFn> =>
    listen<CatalogSnapshot>(EVENTS.catalog, (event) => {
      handler(event.payload);
    }),

  /** Modification d'un projet (arborescence, requête, environnements). */
  onProject: (handler: (change: ProjectChange) => void): Promise<UnlistenFn> =>
    listen<ProjectChange>(EVENTS.project, (event) => {
      handler(event.payload);
    }),

  /** Requête active changée (onglet, fenêtre) : la fenêtre de résultat la suit (D2). */
  onActiveRequest: (handler: (active: ActiveRequest | null) => void): Promise<UnlistenFn> =>
    listen<ActiveRequest | null>(EVENTS.activeRequest, (event) => {
      handler(event.payload);
    }),

  /** Début ou fin d'un envoi, dans n'importe quelle fenêtre (R5). */
  onResult: (handler: (change: ResultChange) => void): Promise<UnlistenFn> =>
    listen<ResultChange>(EVENTS.result, (event) => {
      handler(event.payload);
    }),

  /** 5.1-a (E1) : phase franchie par un envoi en cours, pour la chronologie en direct. */
  onSendProgress: (handler: (change: SendProgress) => void): Promise<UnlistenFn> =>
    listen<SendProgress>(EVENTS.sendProgress, (event) => {
      handler(event.payload);
    }),

  /** Run démarré dans n'importe quelle fenêtre (R7), ou avancé par le cœur (R3). */
  onRun: (handler: (change: RunChange) => void): Promise<UnlistenFn> =>
    listen<RunChange>(EVENTS.run, (event) => {
      handler(event.payload);
    }),

  /** Statuts des requêtes d'un projet, après un envoi, un run ou un renommage (R4). */
  onStatuses: (handler: (change: StatusesChange) => void): Promise<UnlistenFn> =>
    listen<StatusesChange>(EVENTS.statuses, (event) => {
      handler(event.payload);
    }),

  /** Lot H : « Préférences… » du menu, pour la fenêtre nommée. */
  onPreferences: (handler: (window: string) => void): Promise<UnlistenFn> =>
    listen<{ window: string }>(EVENTS.preferences, (event) => {
      handler(event.payload.window);
    }),

  /** Fermeture demandée pour cette fenêtre détachée : enregistrer puis se rattacher. */
  onClose: (handler: () => void): Promise<UnlistenFn> =>
    listen(EVENTS.close, () => {
      handler();
    }),

  /** Sortie d'Arnod demandée : enregistrer, puis répondre par `windowQuitReady` (R6). */
  onQuit: (handler: () => void): Promise<UnlistenFn> =>
    listen(EVENTS.quit, () => {
      handler();
    }),

  /** Raccourci choisi dans le menu natif Fenêtre, pour cette fenêtre (lot F, 1.4-j). */
  onShortcut: (handler: (shortcut: MenuShortcut) => void): Promise<UnlistenFn> =>
    listen<MenuShortcut>(EVENTS.shortcut, (event) => {
      handler(event.payload);
    }),
  /** Fichiers d'un projet modifiés hors d'Arnod : renommés, supprimés… (lot I, R6). */
  onFiles: (handler: (change: FilesChange) => void): Promise<UnlistenFn> =>
    listen<FilesChange>(EVENTS.files, (event) => {
      handler(event.payload);
    }),

  /** Lot L : version trouvée et installation, à chaque étape du téléchargement (R8). */
  onUpdates: (handler: (view: UpdatesView) => void): Promise<UnlistenFn> =>
    listen<UpdatesView>(EVENTS.updates, (event) => {
      handler(event.payload);
    }),

  /** Version 1 : préférences d'interface changées dans n'importe quelle fenêtre. */
  onInterface: (handler: (view: InterfaceView) => void): Promise<UnlistenFn> =>
    listen<InterfaceView>(EVENTS.interface, (event) => {
      handler(event.payload);
    }),
  /** Version 2, lot E : synchronisation vérifiée, récupérée ou envoyée (toutes les fenêtres). */
  onSync: (handler: (view: SyncView) => void): Promise<UnlistenFn> =>
    listen<SyncView>(EVENTS.sync, (event) => {
      handler(event.payload);
    }),

  /** V5 lot D : mocks en cours (démarrage, arrêt, journal effacé). */
  onMocks: (handler: (running: RunningMock[]) => void): Promise<UnlistenFn> =>
    listen<RunningMock[]>(EVENTS.mocks, (event) => {
      handler(event.payload);
    }),

  /** V5 lot D : appel reçu par un mock (journal en direct). */
  onMockCall: (handler: (change: MockCallChange) => void): Promise<UnlistenFn> =>
    listen<MockCallChange>(EVENTS.mockCall, (event) => {
      handler(event.payload);
    }),

  /** V6 lot D1 : gestes enregistrés jusqu'ici, et fermeture du navigateur. */
  onUiRecording: (handler: (recording: UiRecording) => void): Promise<UnlistenFn> =>
    listen<UiRecording>(EVENTS.uiRecording, (event) => {
      handler(event.payload);
    }),

  /** V9 lot D : avancement d'une charge. */
  onLoad: (handler: (report: LoadReport) => void): Promise<UnlistenFn> =>
    listen<LoadReport>(EVENTS.load, (event) => {
      handler(event.payload);
    }),
};
