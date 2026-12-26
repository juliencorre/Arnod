import { defineStore } from "pinia";
import { ref } from "vue";

import { useDrafts } from "@/composables/useDrafts";
import { ipc } from "@/lib/ipc";
import type { StepSource } from "@/lib/requestDrag";
import { useCatalogStore } from "@/stores/catalog";
import { useContractsStore } from "@/stores/contracts";
import { useFlowsStore } from "@/stores/flows";
import { useToastStore } from "@/stores/toasts";
import { sameContent, useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type {
  FolderTransferDone,
  FolderTransferKind,
  TransferDone,
  TransferMode,
  TransferTarget,
  TransferTargets,
} from "@/types/ipc";

/** Requête à copier ou déplacer (dialogue 4.1-g, presse-papiers de la barre latérale). */
export interface TransferSource {
  projectId: string;
  path: string;
  name: string;
}

/** Requête copiée (Ctrl+C) ou coupée (Ctrl+X) dans la barre latérale. */
export interface Clipboard extends TransferSource {
  mode: TransferMode;
}

/** Dernier transfert, pour Ctrl+Z. */
interface LastTransfer {
  token: string;
  projects: string[];
  /** Test où une requête vient d'entrer : Ctrl+Z vaut aussi dans son onglet (CG7). */
  test: { projectId: string; path: string } | null;
}

/**
 * Fenêtre d'« Ajouter à un test ▸ » (3.2-c) : l'étape à ajouter, à un nouveau test (`new`) ou à un
 * test cherché par son nom (`existing`).
 */
export interface StepDialog {
  source: StepSource;
  mode: "new" | "existing";
}

/** Dossier, test ou template glissé dans la barre latérale. */
export interface FolderSource extends TransferSource {
  /** Un template (sous `templates/`) : déposé dans le référentiel, il devient un test. */
  template: boolean;
}

/**
 * Notification d'un dossier glissé : ce qui a été fait, puis ce qu'il faut vérifier dans la
 * destination (notes du cœur marquées `warning`).
 */
export function folderMessage(
  source: FolderSource,
  done: FolderTransferDone,
  kind: FolderTransferKind,
  mode: TransferMode,
  target: string,
): string {
  const elsewhere = target !== source.projectId;
  const project = elsewhere
    ? ` dans « ${useCatalogStore().projects.find((p) => p.id === target)?.name ?? "l'autre projet"} »`
    : "";
  const head =
    kind === "toTemplate"
      ? `Template « ${done.name} » créé${project}.`
      : kind === "fromTemplate"
        ? mode === "move" && !elsewhere
          ? `« ${done.name} » utilise le template « ${source.name} ».`
          : `Test « ${done.name} » créé${project} depuis le template.`
        : mode === "copy"
          ? `« ${done.name} » copié${project}.`
          : `« ${done.name} » déplacé${project}.`;
  const warnings = done.notes.filter((n) => n.warning).map((n) => n.detail);
  return warnings.length === 0 ? head : `${head} À vérifier : ${warnings.join(" ")}`;
}

function parentOf(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

/** Dernier segment d'un chemin. */
function lastSegment(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Dossier ou test que `destination` modifie ; aucun pour une opération d'un contrat. */
function folderOf(destination: TransferTarget): string | null {
  switch (destination.kind) {
    case "folder":
    case "newTest":
      return destination.folder;
    case "step":
    case "place":
      return destination.test;
    case "operation":
      return null;
  }
}

/** Test qui reçoit la requête, s'il existe déjà. */
function testOf(destination: TransferTarget): string | null {
  return destination.kind === "step" || destination.kind === "place" ? destination.test : null;
}

/** Notification d'une requête déposée : ce qui a été fait, et où. */
function dropMessage(
  done: TransferDone,
  from: TransferSource,
  destination: TransferTarget,
  mode: TransferMode,
): string {
  if (destination.kind === "newTest") return `Test « ${lastSegment(parentOf(done.path))} » créé.`;
  const test = testOf(destination);
  if (test !== null && mode === "copy")
    return `« ${done.name} » ajoutée à « ${lastSegment(test)} ».`;
  if (test !== null && (from.projectId !== done.projectId || parentOf(from.path) !== test))
    return `« ${done.name} » déplacée dans « ${lastSegment(test)} ».`;
  return mode === "copy" ? `« ${done.name} » copiée.` : `« ${done.name} » déplacée.`;
}

/**
 * Copier ou déplacer une requête (lot J, écrans 4.1-f et 4.1-g) : le cœur décide de tout
 * (destinations, « Ce qui change », écriture et annulation) ; ce store garde le dialogue ouvert,
 * le presse-papiers de la barre latérale (Ctrl+C, Ctrl+X, Ctrl+V) et le dernier transfert à
 * annuler (Ctrl+Z, « Annuler » de la notification). Propre à la fenêtre.
 */
export const useTransferStore = defineStore("transfer", () => {
  const dialog = ref<TransferSource | null>(null);
  /** Dossier, test ou template à copier ou déplacer au clavier (équivalent du glisser). */
  const folderDialog = ref<FolderSource | null>(null);
  const stepDialog = ref<StepDialog | null>(null);
  const clipboard = ref<Clipboard | null>(null);
  const last = ref<LastTransfer | null>(null);

  function openDialog(source: TransferSource): void {
    dialog.value = source;
  }

  function closeDialog(): void {
    dialog.value = null;
  }

  function openFolderDialog(source: FolderSource): void {
    folderDialog.value = source;
  }

  function closeFolderDialog(): void {
    folderDialog.value = null;
  }

  function openStepDialog(asked: StepDialog): void {
    stepDialog.value = asked;
  }

  function closeStepDialog(): void {
    stepDialog.value = null;
  }

  /** Destinations de `source` dans le projet `target` (dossiers, tests, proposition : 2.2-b). */
  function targets(source: TransferSource, target: string): Promise<TransferTargets> {
    return ipc.transferTargets(source.projectId, source.path, target);
  }

  /** Destinations d'une étape dans son projet (3.2-c) ; une opération n'a pas encore de chemin. */
  function stepTargets(source: StepSource): Promise<TransferTargets> {
    const { projectId } = source;
    return source.kind === "operation"
      ? ipc.transferTargets(projectId, "", projectId, source.operation)
      : ipc.transferTargets(projectId, source.path, projectId);
  }

  function copy(source: TransferSource, mode: TransferMode): void {
    clipboard.value = { ...source, mode };
    useToastStore().show(
      mode === "copy"
        ? `« ${source.name} » copiée : Ctrl+V sur un dossier ou un test pour la coller.`
        : `« ${source.name} » coupée : Ctrl+V sur un dossier ou un test pour la déplacer.`,
    );
  }

  /** Relit les projets touchés : arborescence, contrats et requêtes ouvertes du dossier. */
  async function refresh(projects: string[], folder?: { projectId: string; path: string }) {
    const workbench = useWorkbenchStore();
    const contracts = useContractsStore();
    await Promise.all(
      [...new Set(projects)].filter((id) => id in workbench.trees).map((id) => contracts.sync(id)),
    );
    if (folder) await workbench.reloadIn(folder.projectId, folder.path);
  }

  /** Copie ou déplace `source` vers `destination` du projet `target`, sans notification. */
  async function run(
    source: TransferSource,
    target: string,
    destination: TransferTarget,
    mode: TransferMode,
  ): Promise<TransferDone> {
    const workbench = useWorkbenchStore();
    // Les requêtes ouvertes sont enregistrées : rien ne réécrit un rang d'étape renuméroté. Un
    // brouillon non enregistré de la requête ou de sa destination arrête l'action (R6).
    const into = folderOf(destination);
    const refused = await useDrafts().saveTouching([
      { projectId: source.projectId, paths: [source.path] },
      ...(into === null || into === "" ? [] : [{ projectId: target, paths: [into] }]),
    ]);
    if (refused !== null) throw new Error(refused);
    const done = await ipc.transferApply(source.projectId, source.path, target, destination, mode);
    if (mode === "move")
      workbench.followTransfer(
        source.projectId,
        source.path,
        target === source.projectId ? done.path : null,
      );
    const projects = [source.projectId, target];
    const test = testOf(destination);
    last.value = {
      token: done.undoToken,
      projects,
      test: test === null ? null : { projectId: target, path: test },
    };
    if (clipboard.value?.mode === "move" && clipboard.value.path === source.path)
      clipboard.value = null;
    await refresh(projects, { projectId: target, path: parentOf(done.path) });
    return done;
  }

  /** « Annuler » d'une notification : l'échec est notifié par `runAction` (IN7). */
  const undoAction = {
    label: "Annuler",
    run: async () => {
      await undo();
    },
  };

  /** Copie ou déplace `source` vers `destination` du projet `target`, avec « Annuler ». */
  async function apply(
    source: TransferSource,
    target: string,
    destination: TransferTarget,
    mode: TransferMode,
  ): Promise<TransferDone> {
    const done = await run(source, target, destination, mode);
    useToastStore().show(
      mode === "copy" ? `« ${done.name} » copiée.` : `« ${done.name} » déplacée.`,
      { action: undoAction },
    );
    return done;
  }

  /** « Ouvrir le test » d'une notification. */
  function openAction(projectId: string, test: string) {
    return {
      label: "Ouvrir le test",
      run: () => useWorkbenchStore().openTest(projectId, test),
    };
  }

  /** L'onglet de ce test est devant : la notification n'a pas à proposer de l'ouvrir. */
  function isShown(projectId: string, path: string): boolean {
    const tab = useWindowsStore().activeTab;
    return tab !== null && sameContent(tab.content, { kind: "test", projectId, path });
  }

  /**
   * « Transférer au référentiel de tests » d'un essai de « Non classés » (2.2-b) : `source` quitte
   * la boîte et devient l'étape 1 d'un nouveau test ou une étape de plus d'un test existant du
   * projet `target` ; la notification propose « Ouvrir le test » puis « Annuler » (X5).
   */
  async function toTest(
    source: TransferSource,
    target: string,
    destination: TransferTarget,
  ): Promise<TransferDone> {
    const done = await run(source, target, destination, "move");
    const test = parentOf(done.path);
    useToastStore().show(
      destination.kind === "newTest"
        ? `« ${lastSegment(test)} » rejoint le référentiel de tests.`
        : `« ${done.name} » rejoint le test « ${lastSegment(test)} ».`,
      { action: openAction(done.projectId, test), secondary: undoAction },
    );
    return done;
  }

  /**
   * Dépôt dans le référentiel de tests, ou « Ajouter à un test » (plan « Créer en glissant », CG1 à
   * CG6) : `source` devient une étape, la première d'un nouveau test ou une requête d'un dossier du
   * projet `target`. Un endpoint est copié et reste dans son contrat (R1) ; l'opération qui n'en a
   * pas en reçoit un d'abord. L'étape ajoutée est choisie ; le presse-papiers n'est pas touché.
   */
  async function drop(
    source: StepSource,
    target: string,
    destination: TransferTarget,
  ): Promise<TransferDone> {
    const mode = source.kind === "operation" ? "copy" : source.mode;
    const path =
      source.kind === "operation"
        ? await useContractsStore().createRequest(
            source.projectId,
            source.contract,
            source.operation,
          )
        : source.path;
    const from = { projectId: source.projectId, path, name: source.name };
    const done = await run(from, target, destination, mode);
    const test = destination.kind === "newTest" ? parentOf(done.path) : testOf(destination);
    if (test !== null) await useFlowsStore().receive(target, test, lastSegment(done.path));
    useToastStore().show(
      dropMessage(done, from, destination, mode),
      test === null || isShown(target, test)
        ? { action: undoAction }
        : { action: openAction(target, test), secondary: undoAction },
    );
    return done;
  }

  /** Colle le presse-papiers (Ctrl+V) dans `destination` du projet `projectId`. */
  async function paste(projectId: string, destination: TransferTarget): Promise<void> {
    const source = clipboard.value;
    if (source) await apply(source, projectId, destination, source.mode);
  }

  /**
   * Glisser-déposer d'un dossier, d'un test ou d'un template (`source.template`), dans son projet
   * ou vers un autre projet ouvert : vers le dossier `folder` du référentiel du projet `target`,
   * ou vers ses « Templates » (`toTemplates`). Glisser déplace, Ctrl+glisser copie ; le cœur
   * signale ce qui manque dans la destination (variables, template, test appelé, contrat), repris
   * dans la notification avec « Annuler ».
   */
  async function moveFolder(
    source: FolderSource,
    target: string,
    folder: string,
    mode: TransferMode,
    toTemplates = false,
  ): Promise<FolderTransferDone> {
    const kind: FolderTransferKind = toTemplates
      ? "toTemplate"
      : source.template
        ? "fromTemplate"
        : "folder";
    const workbench = useWorkbenchStore();
    // Un brouillon non enregistré de ce qui part arrête l'action (R6).
    const refused = await useDrafts().saveTouching([
      { projectId: source.projectId, paths: [source.path] },
    ]);
    if (refused !== null) throw new Error(refused);
    const done = await ipc.transferFolder(
      source.projectId,
      source.path,
      target,
      folder,
      kind,
      mode,
    );
    if (mode === "move" && kind !== "fromTemplate")
      workbench.followTransfer(
        source.projectId,
        source.path,
        target === source.projectId && kind === "folder" ? done.path : null,
      );
    const projects = [source.projectId, target];
    last.value = { token: done.undoToken, projects, test: null };
    await refresh(projects);
    await Promise.all(
      [...new Set(projects)]
        .filter((id) => id in workbench.trees)
        .map((id) => workbench.refreshTree(id)),
    );
    useToastStore().show(folderMessage(source, done, kind, mode, target), {
      action: undoAction,
    });
    return done;
  }

  /** Annule le dernier transfert (Ctrl+Z) ; `false` s'il n'y en a pas. */
  async function undo(): Promise<boolean> {
    const done = last.value;
    if (!done) return false;
    const workbench = useWorkbenchStore();
    // Un brouillon non enregistré d'un projet touché arrête l'action (R6).
    const refused = await useDrafts().saveTouching(
      done.projects.map((projectId) => ({ projectId, paths: [""] })),
    );
    if (refused !== null) throw new Error(refused);
    last.value = null;
    await ipc.transferUndo(done.token);
    await refresh(done.projects);
    for (const projectId of done.projects) {
      for (const [key, editor] of Object.entries(workbench.editors)) {
        if (editor.projectId === projectId) await workbench.reload(key);
      }
    }
    useToastStore().show("Copie ou déplacement annulé.");
    return true;
  }

  return {
    dialog,
    folderDialog,
    stepDialog,
    clipboard,
    last,
    openDialog,
    closeDialog,
    openFolderDialog,
    closeFolderDialog,
    openStepDialog,
    closeStepDialog,
    targets,
    stepTargets,
    copy,
    apply,
    toTest,
    drop,
    paste,
    moveFolder,
    undo,
  };
});
