/**
 * Recette (docs/plan-v7.md), lot A : produits et versions métier de chaque projet (6.1-a à c).
 * Le cœur tient les règles (noms uniques, ordre de la liste, identifiants, version retenue de
 * chaque test) et écrit `recette/produits.yml` ; ce store garde ce qui est affiché, ouvre les
 * onglets et suit `arnod://projet` en portée `recette`.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { events, ipc } from "@/lib/ipc";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import type {
  Applied,
  ContentRef,
  NewVersion,
  Product,
  ProductVersion,
  ProductVersionState,
  ProductsChange,
  ProductsView,
  ProjectChange,
  VersionEdit,
} from "@/types/ipc";

/** Ouverture de la fenêtre « Nouvelle version » (6.1-c). */
export interface NewVersionRequest {
  projectId: string;
  product: string;
}

const appliedKey = (projectId: string, product: string, version: string): string =>
  `${projectId}::${product}::${version}`;

export const useRecetteStore = defineStore("recette", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  /** Produits lus, par projet. */
  const lists = ref<Record<string, ProductsView>>({});
  /** « Ce qui s'applique » lu, par projet, produit et version. */
  const applied = ref<Record<string, Applied>>({});
  /** Fenêtre « Nouvelle version » ouverte. */
  const dialog = ref<NewVersionRequest | null>(null);
  let subscribed = false;

  function products(projectId: string): Product[] {
    return lists.value[projectId]?.products ?? [];
  }

  function product(projectId: string, id: string): Product | null {
    return products(projectId).find((p) => p.id === id) ?? null;
  }

  function version(projectId: string, productId: string, id: string): ProductVersion | null {
    return product(projectId, productId)?.versions.find((v) => v.id === id) ?? null;
  }

  /** Nom d'un onglet produit : « Boutique », ou « Boutique v3 » pour une version. */
  function tabName(content: Extract<ContentRef, { kind: "product" }>): string {
    const found = product(content.projectId, content.product);
    const name = found?.name ?? content.product;
    if (content.version === null) return name;
    const v = found?.versions.find((x) => x.id === content.version);
    return `${name} ${v?.number ?? content.version}`;
  }

  async function load(projectId: string): Promise<ProductsView> {
    const view = await ipc.recetteProducts(projectId);
    lists.value[projectId] = view;
    return view;
  }

  function apply(projectId: string, change: ProductsChange): ProductsChange {
    lists.value[projectId] = change.view;
    return change;
  }

  async function open(
    projectId: string,
    productId: string,
    versionId: string | null = null,
    preview = false,
  ): Promise<void> {
    await windows.openSelection(
      { kind: "product", projectId, product: productId, version: versionId },
      preview,
    );
  }

  /** PV1 : crée un produit et l'ouvre. */
  async function createProduct(projectId: string, name: string): Promise<string> {
    const change = apply(projectId, await ipc.recetteProductCreate(projectId, name));
    const id = change.id ?? "";
    await open(projectId, id);
    return id;
  }

  async function renameProduct(projectId: string, productId: string, name: string): Promise<void> {
    apply(projectId, await ipc.recetteProductRename(projectId, productId, name));
  }

  /** Ferme les onglets d'un produit (ou d'une seule de ses versions). */
  async function closeTabs(
    projectId: string,
    productId: string,
    versionId?: string,
  ): Promise<void> {
    const tabs = windows.zones.flatMap((zone) => zone.tabs);
    for (const tab of tabs) {
      const c = tab.content;
      if (
        c.kind === "product" &&
        c.projectId === projectId &&
        c.product === productId &&
        (versionId === undefined || c.version === versionId)
      ) {
        await windows.close(tab.id);
      }
    }
  }

  function undoToast(projectId: string, message: string, token: string | null): void {
    toasts.show(message, {
      action: token
        ? {
            label: "Annuler",
            run: async () => {
              lists.value[projectId] = await ipc.recetteUndo(projectId, token);
            },
          }
        : undefined,
    });
  }

  /** Retire un produit, avec « Annuler » (ER1). */
  async function removeProduct(projectId: string, productId: string): Promise<void> {
    const name = product(projectId, productId)?.name ?? productId;
    const change = apply(projectId, await ipc.recetteProductDelete(projectId, productId));
    await closeTabs(projectId, productId);
    undoToast(projectId, `Produit « ${name} » supprimé.`, change.undo);
  }

  function openDialog(projectId: string, productId: string): void {
    dialog.value = { projectId, product: productId };
  }

  /** PV2 : « Créer » de la fenêtre « Nouvelle version ». */
  async function createVersion(
    projectId: string,
    productId: string,
    create: NewVersion,
  ): Promise<string> {
    const change = apply(projectId, await ipc.recetteVersionCreate(projectId, productId, create));
    dialog.value = null;
    return change.id ?? "";
  }

  async function editVersion(
    projectId: string,
    productId: string,
    versionId: string,
    edit: VersionEdit,
  ): Promise<void> {
    apply(projectId, await ipc.recetteVersionEdit(projectId, productId, versionId, edit));
  }

  async function setState(
    projectId: string,
    productId: string,
    versionId: string,
    value: ProductVersionState,
  ): Promise<void> {
    apply(projectId, await ipc.recetteVersionState(projectId, productId, versionId, value));
  }

  /** ⋮⋮ : nouvel ordre ; l'affichage suit aussitôt, le cœur tranche (R2). */
  async function reorder(projectId: string, productId: string, ids: string[]): Promise<void> {
    const current = product(projectId, productId);
    const view = lists.value[projectId];
    if (current && view) {
      const byId = new Map(current.versions.map((v) => [v.id, v]));
      const versions = ids.map((id) => byId.get(id)).filter((v) => v !== undefined);
      lists.value[projectId] = {
        ...view,
        products: view.products.map((p) => (p.id === productId ? { ...p, versions } : p)),
      };
    }
    try {
      apply(projectId, await ipc.recetteVersionReorder(projectId, productId, ids));
    } catch (error) {
      await load(projectId);
      throw error;
    }
  }

  /** Retire une version, avec « Annuler ». */
  async function removeVersion(
    projectId: string,
    productId: string,
    versionId: string,
  ): Promise<void> {
    const number = version(projectId, productId, versionId)?.number ?? versionId;
    const change = apply(
      projectId,
      await ipc.recetteVersionDelete(projectId, productId, versionId),
    );
    await closeTabs(projectId, productId, versionId);
    undoToast(projectId, `Version « ${number} » supprimée.`, change.undo);
  }

  function appliedOf(projectId: string, productId: string, versionId: string): Applied | null {
    return applied.value[appliedKey(projectId, productId, versionId)] ?? null;
  }

  async function loadApplied(
    projectId: string,
    productId: string,
    versionId: string,
  ): Promise<Applied> {
    const result = await ipc.recetteApplied(projectId, productId, versionId);
    applied.value[appliedKey(projectId, productId, versionId)] = result;
    return result;
  }

  /** Version métier d'un test ; `null` la retire. */
  async function setTestVersion(
    projectId: string,
    test: string,
    versionId: string | null,
  ): Promise<void> {
    await ipc.recetteTestVersion(projectId, test, versionId);
    await refreshApplied(projectId);
  }

  /** Nouvelle version d'un test : copie sœur « Nom (v3) », ouverte dans un onglet. */
  async function newTestVersion(
    projectId: string,
    test: string,
    versionId: string,
  ): Promise<string> {
    const path = await ipc.recetteTestNewVersion(projectId, test, versionId);
    await refreshApplied(projectId);
    await windows.openSelection({ kind: "test", projectId, path }, false);
    return path;
  }

  async function refreshApplied(projectId: string): Promise<void> {
    const keys = Object.keys(applied.value).filter((k) => k.startsWith(`${projectId}::`));
    await Promise.all(
      keys.map(async (k) => {
        const [, productId = "", versionId = ""] = k.split("::");
        await loadApplied(projectId, productId, versionId).catch(() => {
          applied.value = Object.fromEntries(
            Object.entries(applied.value).filter(([key]) => key !== k),
          );
        });
      }),
    );
  }

  async function onProjectChange(change: ProjectChange): Promise<void> {
    if (change.scope === "recette") {
      if (lists.value[change.projectId]) await load(change.projectId);
      await refreshApplied(change.projectId);
    } else if (change.scope === "tree") {
      await refreshApplied(change.projectId);
    }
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
    applied,
    dialog,
    products,
    product,
    version,
    tabName,
    load,
    open,
    createProduct,
    renameProduct,
    removeProduct,
    openDialog,
    createVersion,
    editVersion,
    setState,
    reorder,
    removeVersion,
    appliedOf,
    loadApplied,
    setTestVersion,
    newTestVersion,
    subscribe,
  };
});
