/**
 * Tableau de bord de la recette (docs/plan-v8.md, lot B, 6.7-a, 6.7-b, 6.5-b bis, 6.7-d). Le cœur
 * calcule chaque niveau (produits, produit, version sur un environnement et ses échecs) ; ce store
 * garde le niveau affiché par projet (un seul onglet « Tableau de bord » par projet, fil
 * d'Ariane dans l'onglet), les vues lues, l'export et « Changer la catégorie ». Il suit
 * `arnod://projet` en portée `recette` et `tree`.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { events, ipc } from "@/lib/ipc";
import type { FailureFilter } from "@/lib/dashboard";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import type {
  DashboardFormat,
  DashboardTarget,
  DashboardView,
  FailureCategory,
  ProductDashboard,
  ProjectChange,
  VersionDashboard,
} from "@/types/ipc";

/** Niveau affiché dans l'onglet d'un projet. */
export type DashboardLevel =
  | { kind: "products" }
  | { kind: "product"; product: string }
  | { kind: "version"; product: string; version: string; environment: string | null }
  | {
      kind: "failures";
      product: string;
      version: string;
      environment: string | null;
      filter: FailureFilter;
      selected: string | null;
    };

export const useDashboardStore = defineStore("dashboard", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  const levels = ref<Record<string, DashboardLevel>>({});
  const products = ref<Record<string, DashboardView>>({});
  const product = ref<Record<string, ProductDashboard>>({});
  const version = ref<Record<string, VersionDashboard>>({});
  let subscribed = false;

  function levelOf(projectId: string): DashboardLevel {
    return levels.value[projectId] ?? { kind: "products" };
  }

  /** Ouvre l'onglet du tableau de bord du projet (au niveau des produits la première fois). */
  async function open(projectId: string, preview = false): Promise<void> {
    await windows.openSelection({ kind: "dashboard", projectId }, preview);
  }

  async function load(projectId: string): Promise<void> {
    const level = levelOf(projectId);
    if (level.kind === "products") {
      products.value[projectId] = await ipc.recetteDashboard(projectId);
    } else if (level.kind === "product") {
      product.value[projectId] = await ipc.recetteDashboardProduct(projectId, level.product);
    } else {
      const view = await ipc.recetteDashboardVersion(projectId, level.version, level.environment);
      version.value[projectId] = view;
      // L'environnement retenu par le cœur devient celui du niveau.
      if (level.environment === null && view.environment !== null)
        levels.value[projectId] = { ...level, environment: view.environment };
    }
  }

  async function show(projectId: string, level: DashboardLevel): Promise<void> {
    levels.value[projectId] = level;
    await load(projectId);
  }

  function productsOf(projectId: string): DashboardView | null {
    return products.value[projectId] ?? null;
  }

  function productOf(projectId: string): ProductDashboard | null {
    const level = levelOf(projectId);
    const view = product.value[projectId];
    return level.kind === "product" && view?.id === level.product ? view : null;
  }

  function versionOf(projectId: string): VersionDashboard | null {
    const level = levelOf(projectId);
    const view = version.value[projectId];
    return (level.kind === "version" || level.kind === "failures") &&
      view?.version === level.version
      ? view
      : null;
  }

  /** Filtre ou ligne choisie des échecs (6.7-d), sans relire le cœur. */
  function setFailures(
    projectId: string,
    patch: { filter?: FailureFilter; selected?: string | null },
  ) {
    const level = levelOf(projectId);
    if (level.kind !== "failures") return;
    levels.value[projectId] = { ...level, ...patch };
  }

  function target(projectId: string): DashboardTarget {
    const level = levelOf(projectId);
    if (level.kind === "products") return { level: "products" };
    if (level.kind === "product") return { level: "product", product: level.product };
    return {
      level: "version",
      version: level.version,
      environment: level.environment,
      failures: level.kind === "failures",
    };
  }

  /** « Exporter ▾ » : HTML ou PDF du niveau affiché (TB5). */
  async function exportAs(projectId: string, format: DashboardFormat): Promise<void> {
    const path = await ipc.recetteDashboardExport(projectId, target(projectId), format);
    if (path !== null) toasts.show("Tableau de bord exporté.");
  }

  /** « Changer la catégorie » d'un échec de l'exécution retenue (6.7-d). */
  async function setCategory(
    projectId: string,
    path: string,
    category: FailureCategory,
  ): Promise<void> {
    const view = versionOf(projectId);
    if (!view?.execution || view.environment === null) return;
    await ipc.recetteFailureCategory(
      projectId,
      view.version,
      view.execution.campaignId,
      view.environment,
      view.execution.number,
      path,
      category,
    );
    await load(projectId);
  }

  async function onProjectChange(change: ProjectChange): Promise<void> {
    if (change.scope !== "recette" && change.scope !== "tree") return;
    const id = change.projectId;
    if (!(id in products.value) && !(id in product.value) && !(id in version.value)) return;
    await load(id);
  }

  async function subscribe(): Promise<void> {
    if (subscribed) return;
    subscribed = true;
    await events.onProject((change) => {
      void onProjectChange(change).catch(() => undefined);
    });
  }

  return {
    levels,
    levelOf,
    open,
    load,
    show,
    productsOf,
    productOf,
    versionOf,
    setFailures,
    target,
    exportAs,
    setCategory,
    onProjectChange,
    subscribe,
  };
});
