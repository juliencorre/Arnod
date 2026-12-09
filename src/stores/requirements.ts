/**
 * Exigences de la recette (docs/plan-v7.md, lot B1, 6.2-a à 6.2-b quater). Le cœur tient les
 * règles (identifiants jamais réutilisés, cycle de vie, dossiers, liens des tests) et écrit sous
 * `recette/exigences/` ; ce store garde ce qui est affiché, ouvre les onglets, propose
 * « Annuler » et suit `arnod://projet` en portée `recette` (et `tree` : les liens des tests).
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { events, ipc } from "@/lib/ipc";
import { folderLabel, folderName, within } from "@/lib/requirements";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import type {
  ContentRef,
  NewRequirement,
  ProjectChange,
  RequirementCheck,
  RequirementDetail,
  RequirementDraft,
  RequirementRow,
  RequirementsChange,
  RequirementsView,
} from "@/types/ipc";

/** Fenêtre ouverte depuis un menu : déplacer, terminer, supprimer un dossier ou une exigence. */
export type RequirementDialog =
  | { kind: "moveRequirement"; projectId: string; id: string }
  | { kind: "moveFolder"; projectId: string; folder: string }
  | { kind: "deleteFolder"; projectId: string; folder: string }
  | { kind: "terminate"; projectId: string; id: string }
  | { kind: "delete"; projectId: string; id: string };

const detailKey = (projectId: string, id: string): string => `${projectId}::${id}`;

export const useRequirementsStore = defineStore("requirements", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  /** Référentiel lu, par projet. */
  const lists = ref<Record<string, RequirementsView>>({});
  /** Exigences ouvertes, par projet et identifiant. */
  const details = ref<Record<string, RequirementDetail>>({});
  const dialog = ref<RequirementDialog | null>(null);
  let subscribed = false;

  function rows(projectId: string): RequirementRow[] {
    return lists.value[projectId]?.requirements ?? [];
  }

  function folders(projectId: string): string[] {
    return lists.value[projectId]?.folders ?? [];
  }

  function row(projectId: string, id: string): RequirementRow | null {
    return rows(projectId).find((r) => r.id === id) ?? null;
  }

  function detail(projectId: string, id: string): RequirementDetail | null {
    return details.value[detailKey(projectId, id)] ?? null;
  }

  /** Nom d'un onglet : « Exigences », « Fractionné », « EX-PAI-012 », « Nouvelle exigence ». */
  function tabName(
    content: Extract<ContentRef, { kind: "requirements" } | { kind: "requirement" }>,
  ): string {
    if (content.kind === "requirements") {
      return content.folder === "" ? "Exigences" : folderName(content.folder);
    }
    return content.id ?? "Nouvelle exigence";
  }

  /** Fil d'Ariane : « Exigences / Paiement / Fractionné / EX-PAI-012 ». */
  function crumbs(
    content: Extract<ContentRef, { kind: "requirements" } | { kind: "requirement" }>,
  ): string[] {
    const folder =
      content.kind === "requirement" && content.id !== null
        ? (detail(content.projectId, content.id)?.folder ??
          row(content.projectId, content.id)?.folder ??
          content.folder)
        : content.folder;
    const parts = ["Exigences", ...(folder === "" ? [] : folder.split("/"))];
    if (content.kind === "requirement") parts.push(content.id ?? "Nouvelle exigence");
    return parts;
  }

  async function load(projectId: string): Promise<RequirementsView> {
    const view = await ipc.recetteRequirements(projectId);
    lists.value[projectId] = view;
    return view;
  }

  async function loadDetail(projectId: string, id: string): Promise<RequirementDetail> {
    const found = await ipc.recetteRequirement(projectId, id);
    details.value[detailKey(projectId, id)] = found;
    return found;
  }

  function forget(projectId: string, id: string): void {
    const key = detailKey(projectId, id);
    details.value = Object.fromEntries(Object.entries(details.value).filter(([k]) => k !== key));
  }

  async function apply(projectId: string, change: RequirementsChange): Promise<RequirementsChange> {
    lists.value[projectId] = change.view;
    await refreshDetails(projectId);
    return change;
  }

  async function refreshDetails(projectId: string): Promise<void> {
    const keys = Object.keys(details.value).filter((k) => k.startsWith(`${projectId}::`));
    await Promise.all(
      keys.map(async (key) => {
        const id = key.slice(projectId.length + 2);
        await loadDetail(projectId, id).catch(() => {
          forget(projectId, id);
        });
      }),
    );
  }

  async function openList(projectId: string, folder = "", preview = false): Promise<void> {
    await windows.openSelection({ kind: "requirements", projectId, folder }, preview);
  }

  async function openRequirement(projectId: string, id: string, preview = false): Promise<void> {
    const folder = row(projectId, id)?.folder ?? "";
    await windows.openSelection({ kind: "requirement", projectId, id, folder }, preview);
  }

  /** « + Exigence » : la fiche s'ouvre dans le dossier choisi (6.2-a ter). */
  async function openNew(projectId: string, folder: string): Promise<void> {
    await windows.openSelection({ kind: "requirement", projectId, id: null, folder }, false);
  }

  function tabsWhere(test: (content: ContentRef) => boolean): string[] {
    return windows.zones.flatMap((zone) =>
      zone.tabs.filter((t) => test(t.content)).map((t) => t.id),
    );
  }

  async function closeWhere(test: (content: ContentRef) => boolean): Promise<void> {
    const tabs = tabsWhere(test);
    if (tabs.length > 0) await windows.closeTabs(tabs);
  }

  function undoToast(projectId: string, message: string, token: string | null): void {
    toasts.show(message, {
      action: token
        ? {
            label: "Annuler",
            run: async () => {
              lists.value[projectId] = await ipc.recetteRequirementUndo(projectId, token);
              await refreshDetails(projectId);
            },
          }
        : undefined,
    });
  }

  function propose(projectId: string, folder: string): Promise<string> {
    return ipc.recetteRequirementPropose(projectId, folder);
  }

  /** EX1 : « Créer l'exigence » ; la fiche cède la place à l'exigence créée. */
  async function create(projectId: string, requirement: NewRequirement): Promise<string> {
    const change = await apply(
      projectId,
      await ipc.recetteRequirementCreate(projectId, requirement),
    );
    const id = change.id ?? requirement.id;
    const folder = requirement.draft.folder;
    await windows.openSelection({ kind: "requirement", projectId, id, folder }, false);
    await closeWhere(
      (c) =>
        c.kind === "requirement" &&
        c.projectId === projectId &&
        c.id === null &&
        c.folder === folder,
    );
    return id;
  }

  /** Ferme la fiche « Nouvelle exigence » sans rien créer. */
  async function cancelNew(projectId: string, folder: string): Promise<void> {
    await closeWhere(
      (c) =>
        c.kind === "requirement" &&
        c.projectId === projectId &&
        c.id === null &&
        c.folder === folder,
    );
  }

  function check(
    projectId: string,
    id: string,
    draft: RequirementDraft,
  ): Promise<RequirementCheck> {
    return ipc.recetteRequirementCheck(projectId, id, draft);
  }

  /** EX2 : correction, ou fin et remplaçante (ouverte à son tour). */
  async function edit(
    projectId: string,
    id: string,
    draft: RequirementDraft,
    until: string | null = null,
    replacement: string | null = null,
  ): Promise<string> {
    const change = await apply(
      projectId,
      await ipc.recetteRequirementEdit(projectId, id, draft, until, replacement),
    );
    const opened = change.id ?? id;
    if (opened !== id) {
      await openRequirement(projectId, opened);
      toasts.show(`${id} prend fin ; ${opened} la remplace.`);
    }
    return opened;
  }

  async function terminate(projectId: string, id: string, until: string | null): Promise<void> {
    await apply(projectId, await ipc.recetteRequirementTerminate(projectId, id, until));
    dialog.value = null;
  }

  async function duplicate(projectId: string, id: string): Promise<void> {
    const change = await apply(projectId, await ipc.recetteRequirementDuplicate(projectId, id));
    if (change.id) await openRequirement(projectId, change.id);
  }

  async function move(projectId: string, id: string, folder: string): Promise<void> {
    await apply(projectId, await ipc.recetteRequirementMove(projectId, id, folder));
    dialog.value = null;
    toasts.show(`${id} rangée dans « ${folderLabel(folder)} ».`);
  }

  /** « Supprimer définitivement » : fichier et liens des tests, avec « Annuler ». */
  async function remove(projectId: string, id: string): Promise<void> {
    const change = await ipc.recetteRequirementDelete(projectId, id);
    forget(projectId, id);
    await apply(projectId, change);
    dialog.value = null;
    await closeWhere((c) => c.kind === "requirement" && c.projectId === projectId && c.id === id);
    undoToast(projectId, `${id} supprimée.`, change.undo);
  }

  async function createFolder(projectId: string, parent: string, name: string): Promise<string> {
    const change = await apply(
      projectId,
      await ipc.recetteRequirementFolderCreate(projectId, parent, name),
    );
    return change.id ?? "";
  }

  /** Les onglets d'un dossier renommé ou déplacé suivent son nouveau chemin. */
  async function follow(projectId: string, from: string, to: string): Promise<void> {
    const shown = tabsWhere(
      (c) => c.kind === "requirements" && c.projectId === projectId && within(c.folder, from),
    );
    if (shown.length === 0) return;
    await windows.openSelection({ kind: "requirements", projectId, folder: to }, false);
    await windows.closeTabs(shown);
  }

  async function renameFolder(projectId: string, folder: string, name: string): Promise<string> {
    const change = await apply(
      projectId,
      await ipc.recetteRequirementFolderRename(projectId, folder, name),
    );
    const to = change.id ?? folder;
    await follow(projectId, folder, to);
    return to;
  }

  async function moveFolder(projectId: string, folder: string, parent: string): Promise<string> {
    const change = await apply(
      projectId,
      await ipc.recetteRequirementFolderMove(projectId, folder, parent),
    );
    dialog.value = null;
    const to = change.id ?? folder;
    await follow(projectId, folder, to);
    return to;
  }

  /** « Supprimer le dossier… » : ses exigences rejoignent `target`, avec « Annuler ». */
  async function removeFolder(
    projectId: string,
    folder: string,
    target: string | null,
  ): Promise<void> {
    const change = await apply(
      projectId,
      await ipc.recetteRequirementFolderDelete(projectId, folder, target),
    );
    dialog.value = null;
    await closeWhere(
      (c) => c.kind === "requirements" && c.projectId === projectId && within(c.folder, folder),
    );
    undoToast(projectId, `Dossier « ${folderName(folder)} » supprimé.`, change.undo);
  }

  async function onProjectChange(change: ProjectChange): Promise<void> {
    if (change.scope !== "recette" && change.scope !== "tree") return;
    if (lists.value[change.projectId]) await load(change.projectId);
    await refreshDetails(change.projectId);
  }

  async function subscribe(): Promise<void> {
    if (subscribed) return;
    subscribed = true;
    await events.onProject((change) => {
      void onProjectChange(change).catch(() => undefined);
    });
  }

  return {
    lists,
    details,
    dialog,
    rows,
    folders,
    row,
    detail,
    tabName,
    crumbs,
    load,
    loadDetail,
    openList,
    openRequirement,
    openNew,
    propose,
    create,
    cancelNew,
    check,
    edit,
    terminate,
    duplicate,
    move,
    remove,
    createFolder,
    renameFolder,
    moveFolder,
    removeFolder,
    subscribe,
  };
});
