/**
 * Faux cœur Rust pour les tests de composants : répond aux commandes IPC en
 * mémoire, en appliquant une version simplifiée des règles R1 à R12 (le vrai
 * comportement est testé côté Rust). Les appels sont notés dans `calls`.
 */
import { emit } from "@tauri-apps/api/event";
import { mockIPC } from "@tauri-apps/api/mocks";

import type {
  CatalogSnapshot,
  CommandError,
  Coverage,
  DropRefusals,
  RequirementDetail,
  ExitView,
  RunView,
  SendOutcome,
  VersionDashboard,
  WorkspaceColor,
} from "@/types/ipc";

import { createFakeContracts, handleContracts, type FakeContracts } from "./fakeContracts";
import {
  closePath,
  createFakeWindows,
  handleWindows,
  renamePath,
  snapshotOf,
  type FakeWindows,
} from "./fakeWindows";
import { handleInput } from "./fakeInput";
import { handleTrials } from "./fakeTrials";
import { handleTransfer } from "./fakeTransfer";
import { handleBatch } from "./fakeBatch";
import { handlePaste } from "./fakePaste";
import { publishedStatuses } from "./fakeStatuses";
import { handleV3, newUploads, type FakeUploads } from "./fakeV3";
import { handleV4 } from "./fakeV4";
import {
  createFakeInterface,
  type FakeInterface,
  handleInterface,
  recordSend,
} from "./fakeInterface";
import { fakeSearch } from "./fakeSearch";
import { createFakeSync, handleSync, type FakeSync } from "./fakeSync";
import { createFakeUpdates, type FakeUpdates, handleUpdates } from "./fakeUpdates";
import { createFakeSteps, detect, handleSteps } from "./fakeSteps";
import type { FakeSteps } from "./fakeSteps";
// Lot C - Import Bruno.
import { createFakeImports, handleImports, type FakeImports } from "./fakeImports";
import { createFakeMocks, handleMocks, type FakeMocks } from "./fakeMocks";
import { createFakeRecette, handleRecette, type FakeRecette } from "./fakeRecette";
import { createFakeAgent, handleAgent, type FakeAgent } from "./fakeAgent";
import { handleQuality } from "./fakeQuality";
import { createFakeSecurity, handleSecurity, type FakeSecurity } from "./fakeSecurity";
import { createFakeLoad, handleLoad, type FakeLoad } from "./fakeLoad";
import {
  createFakeAnomalies,
  handleAnomalies,
  openAnomaly,
  type FakeAnomalies,
} from "./fakeAnomalies";
import {
  createFakeCampaigns,
  handleCampaigns,
  recategorize,
  selectionRefusals,
  type FakeCampaigns,
} from "./fakeCampaigns";
import { knownTests } from "./fakeCampaignTests";
import { createFakeDashboard, handleDashboard, type FakeDashboard } from "./fakeDashboard";
import {
  createFakeReview,
  handleReview,
  liftOnSave,
  markRequirement,
  reviewView,
  type FakeReview,
} from "./fakeReview";
import { createFakeDecisions, handleDecisions, type FakeDecisions } from "./fakeDecisions";
import {
  createFakeRequirements,
  attachMatrix,
  coveredBy,
  handleRequirements,
  requirementRefusals,
  type FakeRequirements,
} from "./fakeRequirements";
import {
  createFakeWorkbench,
  handleWorkbench,
  newRequest,
  okOutcome,
  type FakeWorkbench,
} from "./fakeWorkbench";
import { createFakeResponse, handleResponse, type FakeResponse } from "./fakeResponse";
// Lot H - Réseau et authentification.
import { createFakeNetwork, handleNetwork, type FakeNetwork } from "./fakeNetwork";
// Lot I - Fichiers modifiés hors d'Arnod.
import { handleFilesLotI } from "./fakeFiles";
import { createFakeStartup, handleStartupLotG, type FakeStartup } from "./fakeStartup";

export const HOME = "/home/julien";
export const DEFAULT_LOCATION = `${HOME}/arnod`;
/** Identifiant du projet « Non classés » créé par le premier essai. */
export const INBOX = "p-non-classes";

export interface FakeCore {
  calls: { cmd: string; args: Record<string, unknown> }[];
  snapshot: () => CatalogSnapshot;
  /** Dossier renvoyé par le prochain `project_pick_folder` (`null` : annulé). */
  pickedFolder: string | null;
  /** Projets dont le dossier a disparu (P10). */
  missing: Set<string>;
  commands: () => string[];
  /** Fait échouer le prochain appel de `cmd` avec `error`. */
  failNext: (cmd: string, error: CommandError) => void;
  /** Retient le prochain appel de `cmd` jusqu'à l'appel de la fonction rendue. */
  holdNext: (cmd: string) => () => void;
  /** État du faux cœur du premier usage (arborescence, requêtes, environnements, runs). */
  workbench: FakeWorkbench;
  /** Fenêtres et zones ; `windows.label` est la fenêtre servie par l'interface. */
  windows: FakeWindows;
  /** Contrats de services, communs à tous les projets. */
  contracts: FakeContracts;
  /** Diffuse un évènement du cœur (`arnod://…`) aux abonnés de l'interface. */
  emit: (event: string, payload: unknown) => Promise<void>;
  /** Diffuse l'état des fenêtres, comme après une opération faite ailleurs. */
  emitWindows: () => Promise<void>;
  /** Corps de la réponse (lot A) : fichier du prochain enregistrement. */
  response: FakeResponse;
  /** Lot C - Import Bruno : sources reconnues, rapports. */
  imports: FakeImports;
  /** Lot H - Réseau et authentification : préférences, authentification du projet, cookies. */
  network: FakeNetwork;
  /** Lot G - Démarrage et erreurs : erreur bloquante, démarrage lent. */
  startup: FakeStartup;
  /** Lot L allégé - Mises à jour : préférences, version trouvée. */
  updates: FakeUpdates;
  /** Version 1 : apparence, raccourcis (1.6-f, 1.6-f bis), historique des envois (5.1-c bis). */
  interface: FakeInterface;
  /** Version 2, lots E et F : synchronisation Git. */
  sync: FakeSync;
  /** V3 lot B : fichiers des corps. */
  uploads: FakeUploads;
  /** V5 lot D : mocks. */
  mocks: FakeMocks;
  /** V7 lot A : produits et versions. */
  recette: FakeRecette;
  requirements: FakeRequirements;
  campaigns: FakeCampaigns;
  anomalies: FakeAnomalies;
  /** V8 lot A : critères de sortie, décisions et PV. */
  decisions: FakeDecisions;
  dashboard: FakeDashboard;
  /** Version 8, lot C : tests à revoir. */
  review: FakeReview;
  /** Version 9, lot A : agent. */
  agent: FakeAgent;
  /** Version 9, lot C : tests de sécurité. */
  security: FakeSecurity;
  load: FakeLoad;
  /** V6 lot A : catalogue des étapes (épinglage, nouveautés). */
  steps: FakeSteps;
}

const COLORS: WorkspaceColor[] = [
  "orange",
  "blue",
  "green",
  "purple",
  "red",
  "yellow",
  "teal",
  "gray",
];

function fail(kind: CommandError["kind"], message: string): never {
  throw { kind, message } satisfies CommandError;
}

export function installFakeCore(initial: CatalogSnapshot): FakeCore {
  let state: CatalogSnapshot = structuredClone(initial);
  const undo = new Map<string, CatalogSnapshot>();
  let counter = 0;
  const failures = new Map<string, CommandError>();
  const holds = new Map<string, Promise<void>>();
  const core: FakeCore = {
    calls: [],
    snapshot: () => structuredClone(state),
    pickedFolder: null,
    missing: new Set(),
    commands: () => core.calls.map((call) => call.cmd),
    failNext: (cmd, error) => {
      failures.set(cmd, error);
    },
    holdNext: (cmd) => {
      let release = (): void => undefined;
      holds.set(
        cmd,
        new Promise((resolve) => {
          release = resolve;
        }),
      );
      return () => {
        release();
      };
    },
    workbench: createFakeWorkbench(),
    windows: createFakeWindows(),
    contracts: createFakeContracts(),
    emit: (event, payload) => emit(event, payload),
    emitWindows: () => emit("arnod://fenetres", snapshotOf(core.windows)),
    response: createFakeResponse(),
    imports: createFakeImports(),
    network: createFakeNetwork(),
    startup: createFakeStartup(),
    updates: createFakeUpdates(),
    interface: createFakeInterface(),
    sync: createFakeSync(),
    uploads: newUploads(),
    mocks: createFakeMocks(),
    recette: createFakeRecette(),
    requirements: createFakeRequirements(),
    campaigns: createFakeCampaigns(),
    anomalies: createFakeAnomalies(),
    decisions: createFakeDecisions(),
    dashboard: createFakeDashboard(),
    review: createFakeReview(),
    agent: createFakeAgent(),
    security: createFakeSecurity(),
    load: createFakeLoad(),
    steps: createFakeSteps(),
  };

  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  const workspace = (id: unknown) =>
    state.workspaces.find((w) => w.id === id) ?? fail("notFound", "Ce workspace n'existe plus.");
  const project = (id: unknown) =>
    state.projects.find((p) => p.id === id) ??
    fail("notFound", "Ce projet n'existe plus dans le référentiel.");

  /** Recalcule les champs dérivés, comme l'instantané Rust (onglets dans l'ordre de création, R11). */
  function normalize(): CatalogSnapshot {
    for (const p of state.projects) {
      p.workspaceIds = state.workspaces.filter((w) => w.projectIds.includes(p.id)).map((w) => w.id);
      p.status = core.missing.has(p.id) ? "missing" : "ok";
    }
    return structuredClone(state);
  }

  function undoable(before: CatalogSnapshot) {
    const undoToken = `jeton-${++counter}`;
    undo.set(undoToken, before);
    return { snapshot: normalize(), undoToken };
  }

  function checkWorkspaceName(name: string, except?: string): string {
    const trimmed = name.trim();
    if (trimmed === "") fail("invalidName", "Le nom ne peut pas être vide.");
    const taken = state.workspaces.find((w) => w.id !== except && same(w.name, trimmed));
    if (taken) fail("nameTaken", `Un workspace « ${taken.name} » existe déjà.`);
    return trimmed;
  }

  /** Exécutions : ce qu'elles jouent devient le dernier résultat de chaque requête (E9). */
  const RUNS = new Set(["run_start", "run_selection", "run_retry_failures", "contract_run"]);
  /** Commandes après lesquelles le cœur diffuse les statuts des requêtes (R4). */
  const STATUS_CHANGES = new Set([
    ...RUNS,
    "request_send",
    "run_manual_answer",
    "run_ignore_check",
    "result_ignore_check",
    "result_unignore_check",
  ]);

  mockIPC(
    (cmd, rawArgs) => {
      const held = holds.get(cmd);
      if (held) {
        holds.delete(cmd);
        return held.then(() => reviewed(cmd, rawArgs));
      }
      return reviewed(cmd, rawArgs);
    },
    { shouldMockEvents: true },
  );

  /**
   * Version 8, lot C : l'analyse d'impact autour des autres commandes, comme le cœur : exigence
   * modifiée « à revoir », levée à l'enregistrement d'un test (R7), repères et anomalies dans la
   * fiche d'une exigence et la couverture (IM4).
   */
  function reviewed(cmd: string, rawArgs: unknown): unknown {
    const args = (rawArgs ?? {}) as Record<string, unknown>;
    const handled = handleReview(core.review, cmd, args);
    if (handled !== undefined) {
      core.calls.push({ cmd, args });
      return handled;
    }
    const project = args.project as string;
    const detailOf = (id: string): RequirementDetail =>
      handleRequirements(
        core.requirements,
        core.recette,
        "recette_requirement",
        { project, id },
        core.workbench,
      ) as RequirementDetail;
    const before =
      cmd === "recette_requirement_edit" && args.review === true && args.until == null
        ? detailOf(args.id as string)
        : null;
    const post = (out: unknown): unknown => {
      if (before) {
        const after = detailOf(args.id as string);
        markRequirement(core.review, project, before.requirement, after.requirement, before.tests);
      }
      if ((cmd === "request_save" || cmd === "flow_save") && typeof args.path === "string") {
        if (liftOnSave(core.review, project, args.path) > 0)
          void core.emit("arnod://projet", {
            projectId: project,
            scope: "recette",
            path: null,
            origin: "",
            renamed: [],
            removed: [],
          });
      }
      const anomalies = [...(core.anomalies.projects[project]?.values() ?? [])].filter(
        (a) => a.status !== "closed" && a.status !== "rejected",
      );
      const linked = (id: string, tests: string[]): string[] =>
        anomalies
          .filter((a) => a.origin.requirement === id || tests.includes(a.origin.test ?? ""))
          .map((a) => a.id)
          .sort();
      if (cmd === "recette_requirement") {
        const detail = out as RequirementDetail;
        const view = reviewView(core.review, project);
        detail.review =
          view.causes.find(
            (c) => c.kind === "requirement" && c.subject === detail.requirement.id,
          ) ?? null;
        for (const t of detail.tests) t.review = view.tests.includes(t.path);
        const ids = linked(
          detail.requirement.id,
          detail.tests.map((t) => t.path),
        );
        detail.anomalies = anomalies
          .filter((a) => ids.includes(a.id))
          .map((a) => ({
            id: a.id,
            title: a.title,
            severity: a.severity,
            status: a.status,
            test: a.origin.test ? a.origin.name : null,
          }));
      }
      if (cmd === "recette_coverage") {
        const coverage = out as Coverage;
        const links = core.requirements.links[project] ?? new Map<string, string[]>();
        for (const row of [...coverage.rows, ...coverage.priorities]) {
          const tests = [...links.entries()]
            .filter(([, tags]) =>
              tags.some((t) => t === `exig:${row.id}` || t.startsWith(`exig:${row.id}#`)),
            )
            .map(([path]) => path);
          row.anomalies = linked(row.id, tests);
        }
        // 6.2-d : la matrice d'après les exécutions des campagnes de la version.
        const executions = [
          ...(core.campaigns.projects[project]?.validations
            .get(args.version as string)
            ?.executions.values() ?? []),
        ].flat();
        attachMatrix(
          coverage,
          core.workbench.envs.map((e) => e.name),
          executions,
          (id) =>
            [...links.entries()]
              .filter(([, tags]) =>
                tags.some((t) => t === `exig:${id}` || t.startsWith(`exig:${id}#`)),
              )
              .map(([path]) => path),
        );
      }
      return out;
    };
    const out = answer(cmd, rawArgs);
    return out instanceof Promise ? out.then(post) : post(out);
  }

  function answer(cmd: string, rawArgs: unknown): unknown {
    const args = (rawArgs ?? {}) as Record<string, unknown>;
    core.calls.push({ cmd, args });
    const failure = failures.get(cmd);
    if (failure) {
      failures.delete(cmd);
      throw failure;
    }
    switch (cmd) {
      case "catalog_load":
        // Lot G : démarrage lent, le squelette reste affiché (0.3-a).
        if (core.startup.slow) return new Promise(() => undefined);
        return { snapshot: normalize(), warning: null };
      case "window_set_title":
        return null;
      case "project_suggest_folder": {
        const location = (args.location as string | null) ?? DEFAULT_LOCATION;
        const name = String(args.name).trim();
        return name === "" ? location : `${location}/${name}`;
      }
      case "project_pick_folder":
        return core.pickedFolder;
      case "project_create": {
        const name = String(args.name).trim();
        if (name === "") fail("invalidName", "Le nom ne peut pas être vide.");
        if (name.includes("/"))
          fail("invalidName", "Le caractère « / » n'est pas autorisé dans un nom de projet.");
        const taken = state.projects.find((p) => same(p.name, name));
        if (taken)
          fail("nameTaken", `Un projet « ${taken.name} » existe déjà dans « Tous les projets ».`);
        const target = args.workspaceId == null ? null : workspace(args.workspaceId);
        const location = (args.location as string | null) ?? DEFAULT_LOCATION;
        const id = `p-${name}`;
        state.projects.push({
          id,
          name,
          path: `${location}/${name}`,
          status: "ok",
          workspaceIds: [],
        });
        target?.projectIds.push(id);
        return { snapshot: normalize(), projectId: id };
      }
      case "project_add_existing": {
        const path = String(args.path);
        if (path.endsWith("/vide")) {
          fail(
            "notAProject",
            `Le dossier ${path} ne contient pas de projet Arnod (arnod.yml absent).`,
          );
        }
        const name = path.split("/").at(-1) ?? path;
        const taken = state.projects.find((p) => same(p.name, name));
        if (taken)
          fail("nameTaken", `Un projet « ${taken.name} » existe déjà dans « Tous les projets ».`);
        const target = args.workspaceId == null ? null : workspace(args.workspaceId);
        const id = `p-${name}`;
        state.projects.push({ id, name, path, status: "ok", workspaceIds: [] });
        target?.projectIds.push(id);
        return { snapshot: normalize(), projectId: id };
      }
      case "project_forget": {
        const before = structuredClone(state);
        project(args.projectId);
        state.projects = state.projects.filter((p) => p.id !== args.projectId);
        for (const w of state.workspaces) {
          w.projectIds = w.projectIds.filter((id) => id !== args.projectId);
        }
        return undoable(before);
      }
      case "project_open": {
        const found = project(args.projectId);
        if (core.missing.has(found.id)) {
          fail(
            "notFound",
            `Le dossier du projet « ${found.name} » est introuvable : ${found.path}.`,
          );
        }
        return { ...found };
      }
      case "workspace_open":
        if (args.workspaceId != null) workspace(args.workspaceId);
        state.lastWorkspaceId = (args.workspaceId as string | null) ?? null;
        return normalize();
      case "workspace_create": {
        const name = checkWorkspaceName(String(args.name));
        const used = new Set(state.workspaces.map((w) => w.color));
        const color = COLORS.find((c) => !used.has(c)) ?? "orange";
        const id = `ws-${name.toLowerCase().replaceAll(" ", "-")}`;
        state.workspaces.push({ id, name, color, projectIds: [] });
        return { snapshot: normalize(), workspaceId: id };
      }
      case "workspace_rename": {
        const target = workspace(args.workspaceId);
        target.name = checkWorkspaceName(String(args.name), target.id);
        return normalize();
      }
      case "workspace_set_color":
        workspace(args.workspaceId).color = args.color as WorkspaceColor;
        return normalize();
      case "workspace_add_projects": {
        const target = workspace(args.workspaceId);
        const ids = args.projectIds as string[];
        ids.forEach(project);
        for (const id of ids) if (!target.projectIds.includes(id)) target.projectIds.push(id);
        return normalize();
      }
      case "workspace_remove_project": {
        const before = structuredClone(state);
        const target = workspace(args.workspaceId);
        if (!target.projectIds.includes(String(args.projectId))) {
          fail("notFound", "Ce projet n'est pas dans ce workspace.");
        }
        target.projectIds = target.projectIds.filter((id) => id !== args.projectId);
        return undoable(before);
      }
      case "workspace_delete": {
        const before = structuredClone(state);
        workspace(args.workspaceId);
        state.workspaces = state.workspaces.filter((w) => w.id !== args.workspaceId);
        if (state.lastWorkspaceId === args.workspaceId) state.lastWorkspaceId = null;
        return undoable(before);
      }
      case "steps_catalog":
      case "steps_check":
      case "steps_seen":
      case "steps_pin":
      case "steps_run":
      case "ui_record_start":
      case "ui_record_stop":
        return handleSteps(core.steps, cmd, args);
      case "steps_detect":
        return detect(String(args.input));
      case "trial_send": {
        // Essai REST : « Non classés » créé au besoin, « Essai N » sous le contrat déduit.
        const subject = String(args.subject);
        const host = /^https?:\/\/([^/:?#]+)/i.exec(subject)?.[1];
        if (host === undefined) fail("invalidRequest", "L'adresse doit commencer par http(s)://.");
        if (!state.projects.some((p) => p.id === INBOX)) {
          state.projects.unshift({
            id: INBOX,
            name: "Non classés",
            path: `${DEFAULT_LOCATION}/Non classés`,
            status: "ok",
            workspaceIds: [],
          });
        }
        state.inboxProjectId = INBOX;
        const count = [...core.workbench.requests.values()].filter((r) =>
          r.name.startsWith("Essai "),
        ).length;
        const name = `Essai ${String(count + 1)}`;
        const path = `${host}/essai-${String(count + 1)}.yml`;
        const values = (args.values ?? {}) as Record<string, string>;
        const method = (values.method ?? "GET") as "GET";
        const route = /^https?:\/\/[^/?#]+(\/[^?#]*)?/i.exec(subject)?.[1] ?? "/";
        const key = `${method} ${route}`;
        const file = `contracts/${host.replaceAll(".", "-")}.yaml`;
        const contract = core.contracts.files.get(file) ?? {
          name: host,
          version: "0.0.0",
          deduced: true,
          wsdl: false,
          source: `openapi: 3.1.0\ninfo:\n  title: ${host}\n  version: 0.0.0\n`,
          operations: [],
        };
        if (!contract.operations.some((o) => o.key === key)) {
          contract.operations.push({ key, method, path: route, summary: null, tag: null });
        }
        core.contracts.files.set(file, contract);
        core.workbench.folders.add(host);
        core.workbench.requests.set(
          path,
          newRequest(name, { url: subject, method, contract: { file, operation: key } }),
        );
        const outcome = okOutcome();
        core.workbench.results.set(path, {
          projectId: INBOX,
          path,
          sending: false,
          outcome,
          error: null,
          receivedAt: 1_700_000_000_000,
          request: null,
        });
        return {
          snapshot: normalize(),
          projectId: INBOX,
          path,
          contract: file,
          outcome,
        };
      }
      case "undo": {
        const before = undo.get(String(args.undoToken));
        if (!before) fail("undoExpired", "Cette action ne peut plus être annulée.");
        undo.delete(String(args.undoToken));
        state = before;
        return normalize();
      }
      default: {
        const windows = handleWindows(core.windows, cmd, args);
        if (windows !== undefined) return windows;
        const response = handleResponse(core.response, core.workbench, cmd, args);
        if (response !== undefined) return response;
        // Lot B : saisie et cURL.
        const input = handleInput(core.workbench, cmd, args);
        if (input !== undefined) return input;
        // Lot C - Import Bruno.
        const imported = handleImports(
          core.imports,
          cmd,
          args,
          (name, path, workspaceId) => {
            const taken = state.projects.find((p) => same(p.name, name));
            if (taken) {
              fail(
                "nameTaken",
                `Un projet « ${taken.name} » existe déjà dans « Tous les projets ».`,
              );
            }
            const id = `p-${name}`;
            state.projects.push({ id, name, path, status: "ok", workspaceIds: [] });
            if (workspaceId !== null) workspace(workspaceId).projectIds.push(id);
            return { snapshot: normalize(), projectId: id };
          },
          (id) => project(id).name,
          DEFAULT_LOCATION,
        );
        if (imported !== undefined) return imported;
        // Essais rangés (2.2-b, 2.2-c).
        const trials = handleTrials(core.workbench, core.contracts, cmd, args);
        if (trials !== undefined) return trials;
        // Lot H - Réseau et authentification.
        const network = handleNetwork(core.network, cmd, args);
        if (network !== undefined) return network;
        // Lot I - Fichiers modifiés hors d'Arnod.
        const files = handleFilesLotI(core.workbench, cmd, args);
        if (files !== undefined) return files;
        const started = handleStartupLotG(core.startup, cmd, args);
        if (started !== undefined) return started;
        // Lot J - Copier et déplacer.
        const transferred = handleTransfer(core.workbench, core.contracts, cmd, args);
        if (transferred !== undefined) return transferred;
        // Lot L allégé - Mises à jour.
        const updated = handleUpdates(core.updates, cmd, args);
        if (updated !== undefined) return updated;
        // Version 1 : apparence, raccourcis, historique des envois.
        const iface = handleInterface(core.interface, cmd, args);
        if (iface !== undefined) return iface;
        // Version 2, lot A : recherche Ctrl+K.
        if (cmd === "search_query") {
          const scope = args.workspace as string | null;
          const projects = state.projects.filter(
            (p) => scope === null || p.workspaceIds.includes(scope),
          );
          return fakeSearch(core.workbench, core.contracts, projects, String(args.text));
        }
        // Version 2, lots E et F : synchronisation Git.
        const synced = handleSync(core.sync, cmd, args);
        if (synced !== undefined) return synced;
        if (cmd === "cli_command") {
          const path = String(args.path);
          const env = args.environment;
          return `arnod run "${path}"${typeof env === "string" ? ` --env "${env}"` : ""}`;
        }
        // Version 9, lot A : agent (propositions et analyses écrites d'avance).
        const agented = handleAgent(
          core.agent,
          core.workbench,
          cmd,
          args,
          (_project, path) => {
            const c = core.contracts.files.get(path);
            return c ? { title: c.name, operations: c.operations } : null;
          },
          (project, id) => {
            try {
              const d = handleRequirements(
                core.requirements,
                core.recette,
                "recette_requirement",
                { project, id },
                core.workbench,
              ) as RequirementDetail;
              const first = d.tests[0]?.path ?? "";
              return {
                title: d.requirement.title,
                criteria: d.requirement.criteria,
                folder: first.includes("/") ? first.slice(0, first.lastIndexOf("/")) : "",
              };
            } catch {
              return null;
            }
          },
        );
        if (agented !== undefined) return agented;
        // Version 9, lot B : note de qualité, sur les opérations des faux contrats.
        const graded = handleQuality(
          core.workbench,
          cmd,
          args,
          [...core.contracts.files].flatMap(([contract, c]) =>
            c.operations.map((o) => ({ key: o.key, contract })),
          ),
        );
        if (graded !== undefined) return graded;
        // Version 9, lot C : tests de sécurité tirés des faux contrats.
        const secured = handleSecurity(
          core.security,
          core.contracts,
          core.workbench,
          core.recette,
          cmd,
          args,
        );
        if (secured !== undefined) return secured;
        // Version 9, lot D : tests de charge.
        const loaded = handleLoad(core.load, core.workbench, cmd, args, (event, payload) => {
          void core.emit(event, payload);
        });
        if (loaded !== undefined) return loaded;
        // Version 3, lot B : fichiers des corps.
        const v3 = handleV3(core.uploads, cmd, args);
        if (v3 !== undefined) return v3;
        // Version 5, lot D : mocks.
        const mocked = handleMocks(core.mocks, core.contracts, cmd, args, (event, payload) => {
          void core.emit(event, payload);
        });
        if (mocked !== undefined) return mocked;
        // Version 7, lot E1 : anomalies.
        const anomaly = handleAnomalies(
          core.anomalies,
          core.recette,
          core.workbench,
          core.requirements,
          cmd,
          args,
        );
        if (anomaly !== undefined) return anomaly;
        // Version 8, lot A : critères de sortie, décisions et PV.
        const decisionsCtx: Parameters<typeof handleDecisions>[0] = {
          d: core.decisions,
          campaigns: core.campaigns,
          anomalies: core.anomalies,
          recette: core.recette,
          wb: core.workbench,
          coverage: (project, product, version) =>
            handleRequirements(
              core.requirements,
              core.recette,
              "recette_coverage",
              { project, product, version },
              core.workbench,
            ) as Coverage,
        };
        // Version 8, lot B : tableau de bord ; les critères de sortie viennent du faux cœur du
        // lot A, comme dans le cœur.
        if (cmd === "recette_failure_category" && recategorize(core.campaigns, args)) {
          // La même exécution se lit aussi au tableau de bord, s'il l'a retenue.
          try {
            handleDashboard(core.dashboard, cmd, args);
          } catch {
            // Elle n'y est pas.
          }
          return null;
        }
        const board = handleDashboard(core.dashboard, cmd, args);
        if (board !== undefined) {
          if (cmd === "recette_dashboard_version") {
            const view = board as VersionDashboard;
            try {
              view.exit = handleDecisions(decisionsCtx, "recette_exit", {
                project: args.project,
                version: args.version,
              }) as ExitView;
            } catch {
              view.exit = null;
            }
          }
          return board;
        }
        const decided = handleDecisions(decisionsCtx, cmd, args);
        if (decided !== undefined) return decided;
        // Tests et dossiers glissés vers la recette (docs/plan-glisser-partout.md, R2).
        if (cmd === "recette_drop_refusals") {
          const project = args.project as string;
          const paths = args.paths as string[];
          const known = knownTests(core.workbench, core.recette, project);
          const onlyTests = paths.every((path) => known.some((test) => test.path === path));
          return {
            requirements: onlyTests ? requirementRefusals(core.requirements, project, paths) : [],
            ...selectionRefusals(core.campaigns, core.workbench, core.recette, project, paths),
          } satisfies DropRefusals;
        }
        // Version 7, lot C1 : validations, campagnes et plans de test.
        const campaigned = handleCampaigns(
          core.campaigns,
          core.recette,
          core.workbench,
          cmd,
          args,
          {
            coverage: (project, product, version) =>
              handleRequirements(
                core.requirements,
                core.recette,
                "recette_coverage",
                { project, product, version },
                core.workbench,
              ) as Coverage,
            covers: (project, test) => coveredBy(core.requirements, project, test),
            anomaly: (project, version, environment, test) =>
              openAnomaly(core.anomalies, project, version, environment, test),
          },
        );
        if (campaigned !== undefined) return campaigned;
        // Version 7, lot B : exigences.
        const required = handleRequirements(
          core.requirements,
          core.recette,
          cmd,
          args,
          core.workbench,
        );
        if (required !== undefined) return required;
        // Version 7, lot A : produits et versions.
        const recette = handleRecette(core.recette, core.workbench, cmd, args);
        if (recette !== undefined) return recette;
        // Version 4 : schémas, Avant / Après, jeux de données, templates, « Plus ».
        const v4 = handleV4(core.workbench, cmd, args);
        if (v4 !== undefined) return v4;
        // Test créé d'après une adresse ou une commande cURL collée (1.2-d).
        const pasted = handlePaste(core.workbench, cmd, args);
        if (pasted !== undefined) return pasted;
        // Sélection multiple (4.1-a quater).
        const batched = handleBatch(core.workbench, cmd, args);
        if (batched !== undefined) {
          if (cmd === "tree_batch" && (args.action as { kind: string }).kind === "delete") {
            // Le cœur ferme les onglets de ce qui est mis à la corbeille et le diffuse.
            for (const path of args.paths as string[])
              closePath(core.windows, String(args.project), path);
            void core.emitWindows();
          }
          return batched;
        }
        const contracts = handleContracts(core.contracts, core.workbench, cmd, args);
        const handled =
          contracts !== undefined ? contracts : handleWorkbench(core.workbench, cmd, args);
        if (handled === undefined) throw new Error(`commande inattendue : ${cmd}`);
        if (cmd === "tree_rename" && typeof handled === "string" && handled !== args.path) {
          // Les onglets de ce qui change de chemin le suivent, et le cœur le diffuse.
          renamePath(core.windows, String(args.project), String(args.path), handled);
          void core.emitWindows();
        }
        if (RUNS.has(cmd)) {
          // E9 : chaque requête jouée devient le dernier résultat de sa requête, diffusé.
          for (const item of (handled as RunView).items) {
            const result = core.workbench.results.get(item.path);
            if (result && item.status !== "skipped" && item.status !== "pending")
              void core.emit("arnod://resultat", { origin: "", result: structuredClone(result) });
          }
        }
        if (STATUS_CHANGES.has(cmd)) {
          // Le cœur diffuse les statuts après chaque exécution (R4).
          void core.emit("arnod://statuts", {
            projectId: String(args.project),
            statuses: publishedStatuses(core.workbench),
          });
        }
        if (cmd === "request_send") {
          // 5.1-c bis : la réponse reçue rejoint l'historique avant d'être rendue (H1).
          return Promise.resolve(handled).then((outcome) => {
            recordSend(core.interface, args, outcome as SendOutcome);
            return outcome;
          });
        }
        if (cmd === "contract_delete") {
          // Le cœur ferme les onglets de ce qui est supprimé et le diffuse.
          closePath(core.windows, String(args.project), String(args.path));
          void core.emitWindows();
        }
        return handled;
      }
    }
  }
  return core;
}
