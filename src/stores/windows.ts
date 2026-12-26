import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { events, ipc } from "@/lib/ipc";
import { byUse } from "@/lib/tabs";
import { movedPath } from "@/lib/tree";
import { useToastStore } from "@/stores/toasts";
import type {
  ActiveRequest,
  ContentRef,
  MenuShortcut,
  ContentTab,
  LayoutNode,
  LayoutPreset,
  Placement,
  ShownStep,
  Side,
  WindowBounds,
  WindowView,
  WindowsSnapshot,
  ZoneView,
} from "@/types/ipc";

/** Étiquette de la fenêtre principale. */
export const MAIN_WINDOW = "main";

/** Zones d'un nœud, dans l'ordre de lecture. */
export function zonesOf(node: LayoutNode): ZoneView[] {
  return node.kind === "zone" ? [node] : [...zonesOf(node.first), ...zonesOf(node.second)];
}

/** Séparation d'axe `axis` la plus proche de la zone `zone`, ou `null`. */
export function splitAround(
  node: LayoutNode,
  zone: string,
  axis: "row" | "column",
): (LayoutNode & { kind: "split" }) | null {
  if (node.kind === "zone") return null;
  const inFirst = zonesOf(node.first).some((z) => z.id === zone);
  const inSecond = !inFirst && zonesOf(node.second).some((z) => z.id === zone);
  if (!inFirst && !inSecond) return null;
  return (
    splitAround(inFirst ? node.first : node.second, zone, axis) ??
    (node.axis === axis ? node : null)
  );
}

/** Place du résultat montrée par l'onglet actif d'une zone, et celle de l'automatique. */
export interface ShownPlacement {
  shown: "right" | "below";
  auto: "right" | "below";
}

/**
 * Place suivante pour Ctrl+J (1.4-j) : l'autre côté que celui montré ; si c'est celui que
 * donnerait l'automatique, retour à l'automatique (comme un clic sur la place active, F6).
 */
export function nextPlacement(current: Placement, view: ShownPlacement | undefined): Placement {
  const shown = view?.shown ?? (current === "below" ? "below" : "right");
  const next = shown === "below" ? "right" : "below";
  return view?.auto === next ? "auto" : next;
}

/** Projet d'un contenu ; aucun pour le résultat, qui suit la requête active. */
export function contentProject(content: ContentRef): string | null {
  return content.kind === "result" ? null : content.projectId;
}

function isResult(tab: ContentTab): boolean {
  return tab.content.kind === "result";
}

function hasResult(zone: ZoneView): boolean {
  return zone.tabs.some(isResult);
}

/** Même contenu (Z3). */
export function sameContent(a: ContentRef, b: ContentRef): boolean {
  if (a.kind === "result" || b.kind === "result") return a.kind === b.kind;
  if (a.kind === "run" || b.kind === "run") {
    return a.kind === b.kind && a.projectId === b.projectId;
  }
  if (a.kind === "importReport" || b.kind === "importReport") {
    return a.kind === b.kind && a.projectId === b.projectId;
  }
  if (a.kind === "environments" || b.kind === "environments") {
    return a.kind === b.kind && a.projectId === b.projectId;
  }
  if (a.kind === "home" || b.kind === "home") {
    return a.kind === b.kind && a.projectId === b.projectId;
  }
  if (a.kind === "mock" || b.kind === "mock") {
    return (
      a.kind === "mock" && b.kind === "mock" && a.projectId === b.projectId && a.name === b.name
    );
  }
  if (a.kind === "product" || b.kind === "product") {
    return (
      a.kind === "product" &&
      b.kind === "product" &&
      a.projectId === b.projectId &&
      a.product === b.product &&
      a.version === b.version
    );
  }
  if (a.kind === "requirements" || b.kind === "requirements") {
    return (
      a.kind === "requirements" &&
      b.kind === "requirements" &&
      a.projectId === b.projectId &&
      a.folder === b.folder
    );
  }
  if (a.kind === "validation" || b.kind === "validation") {
    return (
      a.kind === "validation" &&
      b.kind === "validation" &&
      a.projectId === b.projectId &&
      a.version === b.version
    );
  }
  if (a.kind === "campaign" || b.kind === "campaign") {
    return (
      a.kind === "campaign" &&
      b.kind === "campaign" &&
      a.projectId === b.projectId &&
      a.version === b.version &&
      a.id === b.id
    );
  }
  if (a.kind === "testPlan" || b.kind === "testPlan") {
    return (
      a.kind === "testPlan" && b.kind === "testPlan" && a.projectId === b.projectId && a.id === b.id
    );
  }
  if (a.kind === "anomalies" || b.kind === "anomalies") {
    return (
      a.kind === "anomalies" &&
      b.kind === "anomalies" &&
      a.projectId === b.projectId &&
      a.version === b.version &&
      a.environment === b.environment
    );
  }
  if (a.kind === "anomaly" || b.kind === "anomaly") {
    return (
      a.kind === "anomaly" && b.kind === "anomaly" && a.projectId === b.projectId && a.id === b.id
    );
  }
  if (a.kind === "review" || b.kind === "review") {
    return a.kind === "review" && b.kind === "review" && a.projectId === b.projectId;
  }
  if (a.kind === "security" || b.kind === "security") {
    return (
      a.kind === "security" &&
      b.kind === "security" &&
      a.projectId === b.projectId &&
      a.contract === b.contract
    );
  }
  if (a.kind === "load" || b.kind === "load") {
    return (
      a.kind === "load" && b.kind === "load" && a.projectId === b.projectId && a.test === b.test
    );
  }
  if (a.kind === "agent" || b.kind === "agent") {
    return a.kind === "agent" && b.kind === "agent" && a.generation === b.generation;
  }
  if (a.kind === "dashboard" || b.kind === "dashboard") {
    return a.kind === "dashboard" && b.kind === "dashboard" && a.projectId === b.projectId;
  }
  if (a.kind === "pv" || b.kind === "pv") {
    return (
      a.kind === "pv" &&
      b.kind === "pv" &&
      a.projectId === b.projectId &&
      a.version === b.version &&
      a.number === b.number
    );
  }
  if (a.kind === "requirement" || b.kind === "requirement") {
    return (
      a.kind === "requirement" &&
      b.kind === "requirement" &&
      a.projectId === b.projectId &&
      a.id === b.id &&
      (a.id !== null || a.folder === b.folder)
    );
  }
  return a.kind === b.kind && a.projectId === b.projectId && a.path === b.path;
}

/** Clé d'un contenu, pour les brouillons et réponses de l'établi. */
export function contentKey(content: ContentRef): string {
  switch (content.kind) {
    case "request":
      return `${content.projectId}::${content.path}`;
    case "run":
      return `${content.projectId}::run`;
    case "contract":
      return `${content.projectId}::contrat::${content.path}`;
    case "result":
      return "resultat";
    case "importReport":
      return `${content.projectId}::import`;
    case "test":
      return `${content.projectId}::test::${content.path}`;
    case "folder":
      return `${content.projectId}::dossier::${content.path}`;
    case "environments":
      return `${content.projectId}::environnements`;
    case "home":
      return `${content.projectId}::accueil`;
    case "mock":
      return `${content.projectId}::mock::${content.name}`;
    case "product":
      return `${content.projectId}::produit::${content.product}::${content.version ?? ""}`;
    case "requirements":
      return `${content.projectId}::exigences::${content.folder}`;
    case "validation":
      return `${content.projectId}::validation::${content.version}`;
    case "campaign":
      return `${content.projectId}::campagne::${content.version}::${content.id}`;
    case "testPlan":
      return `${content.projectId}::plan::${content.id ?? "nouveau"}`;
    case "anomalies":
      return `${content.projectId}::anomalies::${content.version ?? ""}::${content.environment ?? ""}`;
    case "anomaly":
      return `${content.projectId}::anomalie::${content.id}`;
    case "pv":
      return `${content.projectId}::pv::${content.version}::${String(content.number)}`;
    case "dashboard":
      return `${content.projectId}::tableau-de-bord`;
    case "review":
      return `${content.projectId}::a-revoir`;
    case "agent":
      return `${content.projectId}::agent::${content.generation}`;
    case "security":
      return `${content.projectId}::securite::${content.contract}`;
    case "load":
      return `${content.projectId}::charge::${content.test}`;
    case "requirement":
      return `${content.projectId}::exigence::${content.id ?? `nouvelle::${content.folder}`}`;
  }
}

/**
 * Fenêtres et zones (docs/plan-fenetres-zones.md). Le cœur tient la disposition
 * de toutes les fenêtres et la diffuse à chaque changement ; ce store garde
 * l'instantané, sait quelle fenêtre il sert, et relaie les opérations.
 * Seul l'agrandissement d'une zone (F14) reste local à la fenêtre.
 */
export const useWindowsStore = defineStore("windows", () => {
  const toasts = useToastStore();
  const label = ref(MAIN_WINDOW);
  const snapshot = ref<WindowsSnapshot | null>(null);
  /** Requête active, que suit la fenêtre de résultat (D2). */
  const activeRequest = ref<ActiveRequest | null>(null);
  /** Zone agrandie dans cette fenêtre (⤢), ou `null`. */
  const maximizedZone = ref<string | null>(null);
  /** Place du résultat montrée dans chaque zone de cette fenêtre (affichage, Ctrl+J). */
  const shownPlacements = ref<Record<string, ShownPlacement>>({});
  /**
   * Étape ou endpoint que cette fenêtre a demandé au cœur de montrer, par onglet : celui qu'il donne
   * et qui en diffère a été choisi ailleurs (barre latérale, recherche, run ; `useShownItem`).
   */
  const askedSteps = ref<Record<string, ShownStep | null>>({});
  /** Test, exigence ou anomalie choisi dans la page d'un onglet (`useShownId`). */
  const chosenItems = ref<Record<string, string>>({});
  /** Liste de Ctrl+Tab ouverte (1.3-c) : zone et onglet choisi dans l'ordre d'utilisation. */
  const tabSwitcher = ref<{ zone: string; index: number } | null>(null);
  let subscribed = false;

  const me = computed<WindowView | null>(
    () => snapshot.value?.windows.find((w) => w.label === label.value) ?? null,
  );
  const kind = computed(() => me.value?.kind ?? "main");
  const main = computed(() => snapshot.value?.windows.find((w) => w.kind === "main") ?? null);
  const layout = computed(() => me.value?.layout ?? null);
  const zones = computed(() => (layout.value ? zonesOf(layout.value.root) : []));
  const activeZone = computed(
    () => zones.value.find((z) => z.id === layout.value?.activeZone) ?? zones.value[0] ?? null,
  );
  const activeTab = computed<ContentTab | null>(() => {
    const zone = activeZone.value;
    return zone?.tabs.find((t) => t.id === zone.activeTab) ?? null;
  });
  /** Fenêtres qui suivent la sélection de la barre latérale (Z5). */
  const followers = computed(
    () =>
      snapshot.value?.windows.filter((w) => w.kind === "main" || (w.kind === "content" && w.follow))
        .length ?? 0,
  );
  /** Fenêtre qui porte l'onglet de résultat, s'il existe (R1). */
  const resultWindow = computed(
    () =>
      snapshot.value?.windows.find(
        (w) => w.layout && zonesOf(w.layout.root).some((z) => hasResult(z)),
      ) ?? null,
  );
  /** Le résultat a son onglet : celui des requêtes ne montre que l'éditeur (R3). */
  const resultDetached = computed(() => resultWindow.value !== null);
  /** Cette fenêtre ne montre que le résultat : elle suit la requête active (R2). */
  const resultOnly = computed(
    () => zones.value.length > 0 && zones.value.every((z) => z.tabs.every(isResult)),
  );
  /** Autres fenêtres à zones, pour « Déplacer vers » (F3). */
  const others = computed(
    () => snapshot.value?.windows.filter((w) => w.label !== label.value && w.layout) ?? [],
  );

  /** Prévenus, avant l'affichage, qu'un onglet de requête ou de test a changé de chemin. */
  const moveListeners: ((projectId: string, from: string, to: string) => void)[] = [];

  /** Contenu de chaque onglet de requête ou de test de cette fenêtre, par identifiant. */
  function tabPaths(
    from: WindowsSnapshot | null,
  ): Map<string, Extract<ContentRef, { kind: "request" | "test" }>> {
    const layout = from?.windows.find((w) => w.label === label.value)?.layout;
    const tabs = layout ? zonesOf(layout.root).flatMap((zone) => zone.tabs) : [];
    return new Map(
      tabs.flatMap(({ id, content }) =>
        content.kind === "request" || content.kind === "test" ? [[id, content] as const] : [],
      ),
    );
  }

  /**
   * Un contenu ouvert, renommé ou déplacé, garde son onglet : ce qu'il montre change de chemin avec
   * lui, avant le prochain affichage. Sans cela, l'éditeur serait relu depuis le disque. L'onglet
   * d'une requête qui devient celui de son test n'a pas déplacé la requête : elle garde le sien.
   */
  function announceMoves(next: WindowsSnapshot): void {
    const before = tabPaths(snapshot.value);
    for (const [id, now] of tabPaths(next)) {
      const old = before.get(id);
      if (old === undefined || old.kind !== now.kind || old.path === now.path) continue;
      for (const listener of moveListeners) listener(now.projectId, old.path, now.path);
    }
  }

  function onTabMoved(listener: (projectId: string, from: string, to: string) => void): void {
    moveListeners.push(listener);
  }

  /**
   * La réponse d'un renommage peut arriver avant l'état des fenêtres qu'il change : ses onglets en
   * prennent déjà le chemin.
   */
  function followMove(projectId: string, from: string, to: string): void {
    for (const { content, step } of zones.value.flatMap((zone) => zone.tabs)) {
      if (contentProject(content) !== projectId) continue;
      if (content.kind === "request" || content.kind === "test")
        content.path = movedPath(content.path, from, to) ?? content.path;
      if (step?.kind === "request") step.path = movedPath(step.path, from, to) ?? step.path;
    }
  }

  function apply(next: WindowsSnapshot): void {
    announceMoves(next);
    snapshot.value = next;
    if (maximizedZone.value !== null && !zones.value.some((z) => z.id === maximizedZone.value)) {
      maximizedZone.value = null;
    }
  }

  /** Charge l'état des fenêtres et s'abonne à ses changements. */
  async function load(): Promise<void> {
    const context = await ipc.windowsLoad();
    label.value = context.label;
    apply(context.windows);
    activeRequest.value = context.activeRequest;
    if (!subscribed) {
      subscribed = true;
      await events.onWindows(apply);
      await events.onActiveRequest((active) => {
        activeRequest.value = active;
      });
      await events.onShortcut(onShortcut);
    }
  }

  /** Relaie une opération du cœur ; ses erreurs sont notifiées, sauf `quiet`. */
  async function run(operation: () => Promise<WindowsSnapshot>, quiet = false): Promise<boolean> {
    try {
      apply(await operation());
      return true;
    } catch (error) {
      if (!quiet) toasts.showError(error);
      return false;
    }
  }

  /** Onglet ouvert sur ce contenu dans cette fenêtre (Z3). */
  function tabFor(content: ContentRef): ContentTab | null {
    for (const zone of zones.value) {
      const tab = zone.tabs.find((t) => sameContent(t.content, content));
      if (tab) return tab;
    }
    return null;
  }

  function zoneOf(tab: string): ZoneView | null {
    return zones.value.find((z) => z.tabs.some((t) => t.id === tab)) ?? null;
  }

  // --- Lot F : onglets et clavier ----------------------------------------------

  /** Barre latérale de la fenêtre principale masquée (Ctrl+\, 1.4-j). */
  const sidebarHidden = computed(() => main.value?.sidebarHidden ?? false);

  /** Masque ou affiche la barre latérale (Ctrl+\) ; sans effet si elle est détachée. */
  async function toggleSidebar(): Promise<boolean> {
    if (kind.value !== "main" || main.value?.sidebarDetached === true) return false;
    const hidden = !sidebarHidden.value;
    if (!(await run(() => ipc.layoutSetSidebarHidden(hidden)))) return false;
    if (hidden) {
      toasts.show("Barre latérale masquée · Ctrl+\\ pour l'afficher", {
        action: { label: "Afficher", run: () => toggleSidebar() },
      });
    }
    return true;
  }

  /** La place montrée par l'onglet de requête actif de `zone` (RequestTab). */
  function reportPlacement(zone: string, view: ShownPlacement | null): void {
    const kept = Object.entries(shownPlacements.value).filter(([id]) => id !== zone);
    shownPlacements.value = Object.fromEntries(view === null ? kept : [...kept, [zone, view]]);
  }

  /** Ctrl+J (1.4-j) : le résultat de la zone active passe dessous ou à côté. */
  async function togglePlacement(zone: string | null = activeZone.value?.id ?? null) {
    const found = zones.value.find((z) => z.id === zone);
    if (!found) return false;
    const next = nextPlacement(found.placement, shownPlacements.value[found.id]);
    if (!(await run(() => ipc.layoutSetPlacement(found.id, next)))) return false;
    return true;
  }

  /**
   * Ctrl+Tab (`delta` = 1) ou Ctrl+Maj+Tab (-1) dans la zone active (1.3-c) : ouvre la liste
   * sur l'onglet suivant dans l'ordre d'utilisation, ou avance dans la liste ouverte.
   */
  function stepTabSwitcher(delta: 1 | -1): boolean {
    const zone = activeZone.value;
    if (!zone || zone.tabs.length < 2) return false;
    const count = zone.tabs.length;
    const current = tabSwitcher.value;
    const from = current?.zone === zone.id ? current.index : 0;
    tabSwitcher.value = { zone: zone.id, index: (from + delta + count) % count };
    return true;
  }

  /** Ctrl relâché, Entrée ou clic : l'onglet choisi devient actif. */
  async function commitTabSwitcher(tab: string | null = null): Promise<void> {
    const current = tabSwitcher.value;
    tabSwitcher.value = null;
    const zone = zones.value.find((z) => z.id === current?.zone);
    if (!zone || !current) return;
    const chosen = tab ?? byUse(zone.tabs, zone.recent)[current.index]?.id;
    if (chosen !== undefined) await activate(zone.id, chosen);
  }

  function cancelTabSwitcher(): void {
    tabSwitcher.value = null;
  }

  function activate(zone: string, tab: string): Promise<boolean> {
    return run(() => ipc.layoutActivate(zone, tab));
  }

  /** Raccourci choisi dans le menu natif Fenêtre : comme au clavier (R7). */
  function onShortcut(shortcut: MenuShortcut): void {
    if (shortcut === "sidebar") void toggleSidebar();
    else void togglePlacement();
  }

  /** Ouvre un contenu là où suit la sélection (Z5). */
  function openSelection(content: ContentRef, preview = false, step?: ShownStep): Promise<boolean> {
    return run(() => ipc.layoutOpenSelection(content, preview, step));
  }

  /**
   * Accueil d'un projet (docs/plan-accueil-du-projet.md, PA1) : la fenêtre principale le montre
   * d'elle-même tant qu'elle n'a aucun onglet ; sinon, il prend un onglet.
   */
  function openHome(projectId: string, preview = false): Promise<boolean> {
    const bare = zones.value.length <= 1 && (zones.value[0]?.tabs.length ?? 0) === 0;
    if (kind.value === "main" && bare) return Promise.resolve(true);
    return openSelection({ kind: "home", projectId }, preview);
  }

  /** Séparation à régler depuis la zone `zone` (Alt+Maj+flèches, F4). */
  function splitNear(zone: string, axis: "row" | "column") {
    return layout.value ? splitAround(layout.value.root, zone, axis) : null;
  }

  return {
    label,
    snapshot,
    maximizedZone,
    activeRequest,
    resultWindow,
    resultDetached,
    resultOnly,
    me,
    kind,
    main,
    layout,
    zones,
    activeZone,
    activeTab,
    followers,
    others,
    apply,
    load,
    onTabMoved,
    followMove,
    tabFor,
    zoneOf,
    splitAround: splitNear,
    open: (content: ContentRef, zone: string | null = null, step?: ShownStep) =>
      run(() => ipc.layoutOpen(content, zone, step)),
    openSelection,
    openHome,
    // Test et contrat sur une page (docs/plan-test-une-page.md et plan-contrat-une-page.md, R1, R2).
    // L'élément montré suit la page : un onglet fermé entre-temps n'a rien à dire.
    showStep: (tab: string, step: ShownStep | null) =>
      run(() => ipc.layoutShowStep(tab, step), true),
    becomeTest: (tab: string, test: string, step: ShownStep) =>
      run(() => ipc.layoutBecomeTest(tab, test, step)),
    becomeRequest: (tab: string) => run(() => ipc.layoutBecomeRequest(tab)),
    activate,
    close: (tab: string) => run(() => ipc.layoutClose(tab)),
    move: (tab: string, toWindow: string, zone: string | null, index: number | null = null) =>
      run(() => ipc.layoutMove(tab, toWindow, zone, index)),
    split: (zone: string, tab: string, side: Side) => run(() => ipc.layoutSplit(zone, tab, side)),
    resize: (split: string, ratio: number) => run(() => ipc.layoutResize(split, ratio)),
    preset: (preset: LayoutPreset) => run(() => ipc.layoutPreset(preset)),
    setPlacement: (zone: string, placement: Placement) =>
      run(() => ipc.layoutSetPlacement(zone, placement)),
    setFollow: (follow: boolean) => run(() => ipc.layoutSetFollow(follow)),
    setSidebarWidth: (width: number) => run(() => ipc.layoutSetSidebarWidth(width)),
    detachZone: (zone: string, bounds: WindowBounds | null = null) =>
      run(() => ipc.windowDetachZone(zone, bounds)),
    detachTab: (tab: string, bounds: WindowBounds | null = null) =>
      run(() => ipc.windowDetachTab(tab, bounds)),
    detachSidebar: () => run(() => ipc.windowDetachSidebar(null)),
    detachResult: () => run(() => ipc.windowDetachResult(null)),
    reattach: () => run(() => ipc.windowReattach()),
    reattachAll: () => run(() => ipc.windowReattachAll()),
    toggleMaximize(zone: string): void {
      maximizedZone.value = maximizedZone.value === zone ? null : zone;
    },
    // Lot F : onglets et clavier.
    sidebarHidden,
    shownPlacements,
    askedSteps,
    chosenItems,
    pin: (tab: string) => run(() => ipc.layoutPin(tab)),
    closeTabs: (tabs: string[]) => run(() => ipc.layoutCloseTabs(tabs)),
    toggleSidebar,
    tabSwitcher,
    stepTabSwitcher,
    commitTabSwitcher,
    cancelTabSwitcher,
    reportPlacement,
    togglePlacement,
    onShortcut,
  };
});
