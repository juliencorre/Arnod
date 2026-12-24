import { defineStore } from "pinia";
import { ref } from "vue";

import type { DroppedContent } from "@/lib/droppedFiles";
import { ipc } from "@/lib/ipc";
import { useCatalogStore } from "@/stores/catalog";
import { useFlowsStore } from "@/stores/flows";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type {
  Dropped,
  ImportDone,
  ImportOptions,
  ImportReport,
  ImportSource,
  ImportStepRef,
  ImportTarget,
  ScriptChoice,
} from "@/types/ipc";

/** Fenêtre « Importer » : projet ouvert (destination proposée) et workspace courant. */
export interface ImportDialogState {
  /** Projet où proposer l'import (« Dans <projet> »), ou aucun : nouveau projet. */
  projectId: string | null;
  /** Workspace du nouveau projet. */
  workspaceId: string | null;
  /** Source déjà choisie et reconnue. */
  source: ImportSource | null;
}

/**
 * Import (docs/plan-mvp-c-import-bruno.md) : choix d'un dossier ou d'un fichier, format reconnu
 * par le cœur, import, puis rapport (2.3-f). Le cœur fait tout ; le store garde la fenêtre
 * ouverte et les rapports lus.
 */
export const useImportStore = defineStore("imports", () => {
  const catalog = useCatalogStore();
  const windows = useWindowsStore();
  const toasts = useToastStore();
  const dialog = ref<ImportDialogState | null>(null);
  /** Pourquoi ce qu'on vient de déposer sur la fenêtre « Importer » est refusé. */
  const refusal = ref<string | null>(null);
  /** Copie de travail de ce qui a été déposé, tant que la fenêtre la montre (glisser partout, R6). */
  let copy: string | null = null;
  /** Dernier rapport d'import par projet (`null` : aucun). */
  const reports = ref<Record<string, ImportReport | null>>({});

  /** Ouvre la fenêtre « Importer », vide ou avec une source reconnue. */
  function open(
    projectId: string | null,
    workspaceId: string | null,
    source: ImportSource | null = null,
  ): void {
    forgetCopy();
    dialog.value = { projectId, workspaceId, source };
  }

  function close(): void {
    forgetCopy();
    dialog.value = null;
  }

  /** La fenêtre montre autre chose : le refus n'est plus d'actualité, la copie ne sert plus. */
  function forgetCopy(): void {
    refusal.value = null;
    if (copy === null) return;
    // Oubliée ici, elle est effacée au prochain démarrage.
    ipc.importForget(copy).catch(() => undefined);
    copy = null;
  }

  /**
   * Reconnaît ce qui a été déposé sur la fenêtre (docs/plan-glisser-partout.md, R5) ; `intoProject` :
   * un projet le reçoit.
   */
  function recognize(content: DroppedContent, intoProject: boolean): Promise<Dropped> {
    return ipc.importDropped(content.files, content.folders, intoProject);
  }

  /** Ouvre « Importer » sur ce qui a été déposé : `source` est lue dans sa copie de travail. */
  function openDropped(
    projectId: string | null,
    workspaceId: string | null,
    source: ImportSource,
  ): void {
    open(projectId, workspaceId, source);
    copy = source.path;
  }

  /** Sélecteur natif (dossier, ou fichier avec `file`), puis reconnaissance ; `null` si annulé. */
  async function pick(file: boolean): Promise<ImportSource | null> {
    const path = await ipc.importPick(file);
    if (path === null) return null;
    const source = await ipc.importDetect(path);
    forgetCopy();
    return source;
  }

  /**
   * Choisit un dossier (ou un fichier) puis ouvre « Importer » avec le format reconnu ; un
   * format inconnu est notifié.
   */
  async function choose(
    projectId: string | null,
    workspaceId: string | null,
    file = false,
  ): Promise<void> {
    try {
      const source = await pick(file);
      if (source) open(projectId, workspaceId, source);
    } catch (error) {
      toasts.showError(error);
    }
  }

  /**
   * Importe avec les choix de la fenêtre (environnements, secrets : AM41) ; le catalogue et le
   * rapport sont mis à jour.
   */
  async function run(
    path: string,
    target: ImportTarget,
    options: ImportOptions,
  ): Promise<ImportDone> {
    const done = await ipc.importRun(path, target, options);
    if (done.snapshot) catalog.apply(done.snapshot);
    if (done.report) reports.value[done.projectId] = done.report;
    return done;
  }

  /** Lit le dernier rapport d'un projet. */
  async function load(projectId: string): Promise<ImportReport | null> {
    const report = await ipc.importReport(projectId);
    reports.value[projectId] = report;
    return report;
  }

  /**
   * Reprend le script Bruno de l'élément `index` (2.3-f, AM42) : le cœur le retire du fichier et
   * marque l'élément ; la requête ouverte est relue. « Annuler » dans la notification le remet.
   */
  async function resolveScript(
    projectId: string,
    index: number,
    choice: ScriptChoice,
  ): Promise<ImportReport> {
    const workbench = useWorkbenchStore();
    const resolved = await ipc.importScript(projectId, index, choice);
    reports.value[projectId] = resolved.report;
    const request = resolved.report.items[index]?.request ?? null;
    const step = resolved.report.items[index]?.step ?? null;
    const reread = async (): Promise<void> => {
      if (request !== null) await workbench.reloadOpened(projectId, [request]);
      if (step) await rereadStep(projectId, step);
    };
    await reread();
    toasts.show(
      choice === "accept"
        ? "Script retiré du fichier : la requête s'exécute sans lui."
        : choice === "verified"
          ? "Script marqué vérifié : il s'exécute à chaque envoi."
          : choice === "proposal"
            ? "Proposition acceptée : l'étape est remplacée par des étapes sans code."
            : choice === "javascript"
              ? "L'étape est une étape script : écrivez son JavaScript."
              : "Script retiré du fichier : complétez l'assertion qui le remplace.",
      {
        action: {
          label: "Annuler",
          run: async () => {
            reports.value[projectId] = await ipc.importScriptUndo(resolved.undoToken);
            await reread();
          },
        },
      },
    );
    return resolved.report;
  }

  /** Relit le test ou l'Avant / Après d'une étape réécrite (2.3-e), s'il est ouvert. */
  async function rereadStep(projectId: string, step: ImportStepRef): Promise<void> {
    const workbench = useWorkbenchStore();
    const flows = useFlowsStore();
    if (step.phase === undefined) {
      if (flows.draft(projectId, step.path) !== null) await flows.load(projectId, step.path);
    } else if (flows.hooks[flows.folderKey(projectId, step.path)] !== undefined) {
      await flows.loadHooks(projectId, step.path);
    }
    await workbench.refreshTree(projectId);
  }

  /**
   * Réécrit une étape depuis l'onglet de son test (2.3-e) : « Accepter la proposition » ou
   * « Réécrire en JavaScript » ; le rapport d'import suit.
   */
  async function rewriteStep(
    projectId: string,
    step: ImportStepRef,
    choice: "proposal" | "javascript",
  ): Promise<void> {
    const report = await ipc.flowRewrite(projectId, step.path, step.phase ?? null, step.id, choice);
    if (report) reports.value[projectId] = report;
    await rereadStep(projectId, step);
    toasts.show(
      choice === "proposal"
        ? "Proposition acceptée : l'étape est remplacée par des étapes sans code."
        : "L'étape est une étape script : écrivez son JavaScript.",
    );
  }

  /** Ouvre l'étape à réécrire d'un élément du rapport : l'onglet du test, ou du dossier. */
  async function openStep(projectId: string, step: ImportStepRef): Promise<void> {
    if (step.phase === undefined) {
      await windows.openSelection({ kind: "test", projectId, path: step.path });
      useFlowsStore().select(projectId, step.path, step.id);
    } else {
      await windows.openSelection({ kind: "folder", projectId, path: step.path });
    }
  }

  /** Ouvre l'onglet du rapport d'import d'un projet. */
  async function openReport(projectId: string): Promise<void> {
    await windows.openSelection({ kind: "importReport", projectId });
  }

  return {
    dialog,
    refusal,
    reports,
    open,
    openDropped,
    recognize,
    close,
    pick,
    choose,
    run,
    load,
    resolveScript,
    rewriteStep,
    openStep,
    openReport,
  };
});
