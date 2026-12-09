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
import { useReviewStore } from "@/stores/review";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import type {
  ContentRef,
  Coverage,
  ImportPreview,
  NewCoveringTest,
  TestCoverage,
  TestProposal,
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
  | { kind: "delete"; projectId: string; id: string }
  | { kind: "newTest"; projectId: string; proposal: TestProposal }
  | { kind: "linkTest"; projectId: string; id: string }
  | {
      kind: "import";
      projectId: string;
      product: string;
      since: string;
      folder: string;
      preview: ImportPreview;
    };

const detailKey = (projectId: string, id: string): string => `${projectId}::${id}`;

export const useRequirementsStore = defineStore("requirements", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  /** Référentiel lu, par projet. */
  const lists = ref<Record<string, RequirementsView>>({});
  /** Exigences ouvertes, par projet et identifiant. */
  const details = ref<Record<string, RequirementDetail>>({});
  const dialog = ref<RequirementDialog | null>(null);
  /** « Couvre » des tests ouverts, par projet et chemin du test (6.2-c). */
  const covers = ref<Record<string, TestCoverage>>({});
  /** Couverture affichée, par projet (6.2-d). */
  const coverages = ref<Record<string, Coverage>>({});
  /** Exigence à lier au test dès sa création depuis « Couvre » (« + Créer une exigence »). */
  const pendingLink = ref<{ projectId: string; folder: string; test: string } | null>(null);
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
    const pending = pendingLink.value;
    if (pending?.projectId === projectId) {
      pendingLink.value = null;
      await link(projectId, pending.test, id);
    }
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
    review = false,
  ): Promise<string> {
    const change = await apply(
      projectId,
      await ipc.recetteRequirementEdit(projectId, id, draft, until, replacement, review),
    );
    // V8 lot C (IM1) : ses tests passent à revoir ; les repères ⟲ suivent.
    if (review) await useReviewStore().load(projectId);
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

  // --- Lot B2 : liens, couverture, import (6.2-b quinquies, 6.2-c, 6.2-d) ----------------------

  const coverKey = (projectId: string, test: string): string => `${projectId}::${test}`;

  function cover(projectId: string, test: string): TestCoverage | null {
    return covers.value[coverKey(projectId, test)] ?? null;
  }

  async function loadCover(projectId: string, test: string): Promise<TestCoverage> {
    const found = await ipc.recetteTestCoverage(projectId, test);
    covers.value[coverKey(projectId, test)] = found;
    return found;
  }

  /** « + Exigence » de « Couvre » (6.2-c), ou « Lier un test » de la fiche. */
  async function link(
    projectId: string,
    test: string,
    id: string,
    criteria: string[] = [],
  ): Promise<void> {
    covers.value[coverKey(projectId, test)] = await ipc.recetteTestLink(
      projectId,
      test,
      id,
      criteria,
      false,
    );
    await refreshDetails(projectId);
    if (lists.value[projectId]) await load(projectId);
  }

  /** « × » d'une exigence de « Couvre », ou « retirer le lien » (6.2-b). */
  async function unlink(projectId: string, test: string, id: string): Promise<void> {
    covers.value[coverKey(projectId, test)] = await ipc.recetteTestLink(
      projectId,
      test,
      id,
      [],
      true,
    );
    await refreshDetails(projectId);
    if (lists.value[projectId]) await load(projectId);
  }

  /** « Créer un test » sur l'exigence ou un critère : la fenêtre de 6.2-b quinquies. */
  async function proposeTest(
    projectId: string,
    id: string,
    criterion: string | null = null,
  ): Promise<void> {
    const proposal = await ipc.recetteRequirementTestProposal(projectId, id, criterion);
    dialog.value = { kind: "newTest", projectId, proposal };
  }

  /** « Créer et ouvrir » : le test s'ouvre, déjà lié. */
  async function createTest(projectId: string, id: string, test: NewCoveringTest): Promise<void> {
    const created = await ipc.recetteRequirementTestCreate(projectId, id, test);
    dialog.value = null;
    await refreshDetails(projectId);
    if (lists.value[projectId]) await load(projectId);
    await windows.openSelection({ kind: "test", projectId, path: created.folder }, false);
    toasts.show(`Test « ${test.name} » créé, lié à ${id}.`);
  }

  /** « + Créer une exigence « … » » de « Couvre » : la fiche s'ouvre, le lien suivra. */
  async function newForTest(projectId: string, test: string): Promise<void> {
    pendingLink.value = { projectId, folder: "", test };
    await openNew(projectId, "");
  }

  function coverage(projectId: string): Coverage | null {
    return coverages.value[projectId] ?? null;
  }

  async function loadCoverage(projectId: string, product: string, version: string): Promise<void> {
    coverages.value[projectId] = await ipc.recetteCoverage(projectId, product, version);
  }

  async function exportCoverage(
    projectId: string,
    product: string,
    version: string,
  ): Promise<void> {
    const path = await ipc.recetteCoverageExport(projectId, product, version);
    if (path !== null) toasts.show("Couverture exportée.");
  }

  /** « Importer (CSV) » : choisir le fichier, puis voir ce qu'il donnerait. */
  async function pickImport(
    projectId: string,
    product: string,
    since: string,
    folder: string,
  ): Promise<void> {
    const preview = await ipc.recetteRequirementImportPick(projectId, product, since, folder);
    if (preview !== null) {
      dialog.value = { kind: "import", projectId, product, since, folder, preview };
    }
  }

  async function previewImport(product: string, since: string, folder: string): Promise<void> {
    const d = dialog.value;
    if (d?.kind !== "import") return;
    const preview = await ipc.recetteRequirementImportPreview(
      d.projectId,
      product,
      since,
      folder,
      d.preview.path,
    );
    dialog.value = { ...d, product, since, folder, preview };
  }

  async function runImport(): Promise<void> {
    const d = dialog.value;
    if (d?.kind !== "import") return;
    const change = await apply(
      d.projectId,
      await ipc.recetteRequirementImport(d.projectId, d.product, d.since, d.folder, d.preview.path),
    );
    dialog.value = null;
    undoToast(
      d.projectId,
      `${String(d.preview.ready)} exigence${d.preview.ready > 1 ? "s" : ""} importée${d.preview.ready > 1 ? "s" : ""}.`,
      change.undo,
    );
  }

  async function refreshCovers(projectId: string): Promise<void> {
    const keys = Object.keys(covers.value).filter((k) => k.startsWith(`${projectId}::`));
    await Promise.all(
      keys.map(async (key) => {
        await loadCover(projectId, key.slice(projectId.length + 2)).catch(() => {
          covers.value = Object.fromEntries(
            Object.entries(covers.value).filter(([k]) => k !== key),
          );
        });
      }),
    );
    const shown = coverages.value[projectId];
    if (shown) await loadCoverage(projectId, shown.product, shown.version).catch(() => undefined);
  }

  async function onProjectChange(change: ProjectChange): Promise<void> {
    if (change.scope !== "recette" && change.scope !== "tree") return;
    if (lists.value[change.projectId]) await load(change.projectId);
    await refreshDetails(change.projectId);
    await refreshCovers(change.projectId);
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
    covers,
    coverages,
    pendingLink,
    cover,
    loadCover,
    link,
    unlink,
    proposeTest,
    createTest,
    newForTest,
    coverage,
    loadCoverage,
    exportCoverage,
    pickImport,
    previewImport,
    runImport,
    subscribe,
  };
});
