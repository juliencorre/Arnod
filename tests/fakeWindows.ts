/**
 * Faux cœur des fenêtres et zones (docs/plan-fenetres-zones.md) : en mémoire,
 * avec une version simplifiée des règles Z1 à Z6 (le vrai comportement est
 * testé côté Rust, `layout/tests.rs`).
 */
import type {
  ActiveRequest,
  CommandError,
  ContentRef,
  ContentTab,
  LayoutNode,
  LayoutPreset,
  ShownStep,
  Side,
  WindowLayout,
  WindowView,
  WindowsSnapshot,
  ZoneView,
} from "@/types/ipc";

type ZoneNode = { kind: "zone" } & ZoneView;

export interface FakeWindows {
  /** Fenêtre servie par l'interface testée (`main` par défaut). */
  label: string;
  windows: WindowView[];
  /** Fenêtres les plus récemment utilisées, la plus récente d'abord (Z5). */
  recent: string[];
}

const MAX_ZONES = 4;
let counter = 0;
const nextId = (prefix: string): string => `${prefix}-${String(++counter)}`;

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

/** Copie profonde tolérante aux proxys réactifs de Vue. */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function newZone(tabs: ContentTab[] = []): ZoneNode {
  return {
    kind: "zone",
    id: nextId("zone"),
    tabs,
    activeTab: tabs[0]?.id ?? null,
    placement: "auto",
    recent: tabs.map((t) => t.id),
  };
}

export function newWindow(kind: WindowView["kind"], tabs: ContentTab[] = []): WindowView {
  const zone = newZone(tabs);
  return {
    label: kind === "main" ? "main" : nextId("fenetre"),
    kind,
    layout: kind === "sidebar" ? null : { root: zone, activeZone: zone.id },
    follow: true,
    sidebarWidth: 260,
    sidebarDetached: false,
    bounds: null,
    sidebarHidden: false,
  };
}

export function createFakeWindows(): FakeWindows {
  return { label: "main", windows: [newWindow("main")], recent: ["main"] };
}

export function snapshotOf(fw: FakeWindows): WindowsSnapshot {
  return clone({ version: 1, windows: fw.windows });
}

export function zonesIn(node: LayoutNode): ZoneNode[] {
  return node.kind === "zone" ? [node] : [...zonesIn(node.first), ...zonesIn(node.second)];
}

export function tab(
  content: ContentRef,
  preview = false,
  step: ShownStep | null = null,
): ContentTab {
  if (step !== null) checkStep(content, step);
  return { id: nextId("onglet"), content, preview, ...(step !== null && { step: clone(step) }) };
}

/** Étape reçue par une commande, absente ou nulle comprises. */
const shownStep = (value: unknown): ShownStep | null => (value as ShownStep | undefined) ?? null;

function same(a: ContentRef, b: ContentRef): boolean {
  if (a.kind === "result" || b.kind === "result") return a.kind === b.kind;
  if (a.kind === "request" && b.kind === "request") {
    return a.projectId === b.projectId && a.path === b.path;
  }
  // Comme le cœur : un test, un dossier ou un contrat se reconnaît aussi à son chemin.
  if ("path" in a && "path" in b && a.kind === b.kind) {
    return a.projectId === b.projectId && a.path === b.path;
  }
  // Mock, produit… : toutes leurs clés (comme l'égalité du cœur).
  return JSON.stringify(a) === JSON.stringify(b);
}

function windowOf(fw: FakeWindows, label: string): WindowView {
  return (
    fw.windows.find((w) => w.label === label) ?? fail("notFound", "Cette fenêtre n'existe plus.")
  );
}

function layoutOf(fw: FakeWindows, label: string): WindowLayout {
  return (
    windowOf(fw, label).layout ?? fail("invalidRequest", "La barre latérale n'a pas de zones.")
  );
}

function zone(layout: WindowLayout, id: string): ZoneNode {
  return (
    zonesIn(layout.root).find((z) => z.id === id) ?? fail("notFound", "Cette zone n'existe plus.")
  );
}

function zoneOfTab(layout: WindowLayout, id: string): ZoneNode {
  return (
    zonesIn(layout.root).find((z) => z.tabs.some((t) => t.id === id)) ??
    fail("notFound", "Cet onglet n'existe plus.")
  );
}

function activate(layout: WindowLayout, zoneId: string, tabId: string): void {
  const target = zone(layout, zoneId);
  target.activeTab = tabId;
  target.recent = [tabId, ...target.recent.filter((id) => id !== tabId)];
  layout.activeZone = zoneId;
}

/** Ouvre en aperçu (lot F, R1) : l'aperçu de la zone est remplacé sur place. */
function openPreview(layout: WindowLayout, zoneId: string, added: ContentTab): void {
  for (const z of zonesIn(layout.root)) {
    if (z.tabs.some((t) => same(t.content, added.content))) {
      insert(layout, zoneId, added, null);
      return;
    }
  }
  const target = zone(layout, zoneId);
  const index = target.tabs.findIndex((t) => t.preview);
  if (index === -1) {
    insert(layout, zoneId, added, null);
    return;
  }
  const replaced = target.tabs[index]?.id;
  target.tabs.splice(index, 1, added);
  target.recent = target.recent.filter((id) => id !== replaced);
  activate(layout, zoneId, added.id);
}

function pin(layout: WindowLayout, id: string): void {
  const found = zoneOfTab(layout, id).tabs.find((t) => t.id === id);
  if (found) found.preview = false;
}

/**
 * Refuse une étape qui n'est pas celle du test de l'onglet (docs/plan-test-une-page.md, R1) ;
 * l'onglet d'un contrat montre un endpoint, où que sa requête soit rangée
 * (docs/plan-contrat-une-page.md, R1) ; celui d'une campagne, des exigences ou des anomalies, un
 * élément de sa liste (docs/plan-recette-courte.md, RE12).
 */
function checkStep(content: ContentRef, step: ShownStep | null): void {
  const requests = ["test", "contract"].includes(content.kind);
  const recette = ["campaign", "requirements", "anomalies"].includes(content.kind);
  if (!requests && !(recette && step?.kind !== "request")) {
    fail("invalidRequest", "Cet onglet n'a pas de liste où choisir cet élément.");
  } else if (
    content.kind === "test" &&
    step?.kind === "request" &&
    parentOf(step.path) !== content.path
  ) {
    fail("invalidRequest", "Cette requête n'est pas une étape de ce test.");
  }
}

function parentOf(path: string): string {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
}

/** Étape montrée par l'onglet d'un test, endpoint montré par celui d'un contrat (R1). */
function showStep(layout: WindowLayout, id: string, step: ShownStep | null): void {
  const found = zoneOfTab(layout, id).tabs.find((t) => t.id === id);
  if (!found) return;
  checkStep(found.content, step);
  if (step === null) delete found.step;
  else found.step = clone(step);
}

/** L'onglet d'une requête devenue une étape devient celui de son test (R2). */
function becomeTest(layout: WindowLayout, id: string, path: string, step: ShownStep): void {
  const content = zoneOfTab(layout, id).tabs.find((t) => t.id === id)?.content;
  if (content?.kind !== "request") {
    fail("invalidRequest", "Cet onglet n'est pas celui d'une requête.");
    return;
  }
  const test: ContentRef = { kind: "test", projectId: content.projectId, path };
  checkStep(test, step);
  replaceContent(layout, id, test, step);
}

/** L'onglet d'un test dont la requête montrée n'est plus une étape devient le sien (R2). */
function becomeRequest(layout: WindowLayout, id: string): void {
  const found = zoneOfTab(layout, id).tabs.find((t) => t.id === id);
  if (found?.content.kind !== "test" || found.step?.kind !== "request") {
    fail("invalidRequest", "Cet onglet ne montre pas la requête d'un test.");
    return;
  }
  const { projectId } = found.content;
  replaceContent(layout, id, { kind: "request", projectId, path: found.step.path });
}

/** Un onglet montre un autre contenu ; déjà ouvert dans la fenêtre, c'est lui qui le montre. */
function replaceContent(
  layout: WindowLayout,
  id: string,
  content: ContentRef,
  step?: ShownStep,
): void {
  const source = zoneOfTab(layout, id);
  const found = source.tabs.find((t) => t.id === id);
  if (!found) return;
  const zone = zonesIn(layout.root).find((z) => z.tabs.some((t) => same(t.content, content)));
  const open = zone?.tabs.find((t) => same(t.content, content));
  if (!zone || !open) {
    found.content = content;
    if (step) found.step = clone(step);
    else delete found.step;
    return;
  }
  const [shown, focused] = [source.activeTab === id, layout.activeZone];
  take(layout, id);
  if (!shown) return;
  if (step) open.step = clone(step);
  activate(layout, zone.id, open.id);
  if (focused !== source.id && zonesIn(layout.root).some((z) => z.id === focused)) {
    layout.activeZone = focused;
  }
}

/**
 * Une requête, un dossier ou un test renommé : ses onglets en prennent le chemin. L'étape montrée
 * suit sa requête, ou s'oublie si elle a quitté le test (R1) ; l'endpoint d'un contrat suit toujours.
 */
export function renamePath(fw: FakeWindows, projectId: string, from: string, to: string): void {
  const moved = (path: string): string =>
    path === from || path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : path;
  for (const t of fw.windows.flatMap(tabsIn)) {
    const c = t.content;
    if (c.kind === "result" || c.projectId !== projectId) continue;
    if (c.kind === "request" || c.kind === "test" || c.kind === "folder") c.path = moved(c.path);
    if (t.step?.kind !== "request") continue;
    t.step = { kind: "request", path: moved(t.step.path) };
    if (c.kind === "test" && parentOf(t.step.path) !== c.path) delete t.step;
  }
}

/** Range un onglet ; un contenu déjà ouvert est seulement activé (Z3). */
function insert(
  layout: WindowLayout,
  zoneId: string,
  added: ContentTab,
  index: number | null,
): void {
  const target = zone(layout, zoneId);
  for (const z of zonesIn(layout.root)) {
    const existing = z.tabs.find((t) => same(t.content, added.content));
    if (existing) {
      activate(layout, z.id, existing.id);
      if (!added.preview) existing.preview = false;
      if (added.step) existing.step = added.step;
      return;
    }
  }
  target.tabs.splice(index ?? target.tabs.length, 0, added);
  activate(layout, zoneId, added.id);
}

/** Retire la zone `id` de l'arbre ; renvoie le nouvel arbre, ou `null` si c'était la seule. */
function without(node: LayoutNode, id: string): LayoutNode | null {
  if (node.kind === "zone") return node.id === id ? null : node;
  const first = without(node.first, id);
  const second = without(node.second, id);
  if (first === null) return second;
  if (second === null) return first;
  return { ...node, first, second };
}

function removeZone(layout: WindowLayout, id: string): boolean {
  const root = without(layout.root, id);
  if (root === null) return false;
  layout.root = root;
  if (layout.activeZone === id) layout.activeZone = zonesIn(root)[0]?.id ?? id;
  return true;
}

/** Retire un onglet ; une zone vidée disparaît, sauf la dernière (Z2). */
function take(layout: WindowLayout, id: string): ContentTab {
  const source = zoneOfTab(layout, id);
  const index = source.tabs.findIndex((t) => t.id === id);
  const [removed] = source.tabs.splice(index, 1);
  source.recent = source.recent.filter((t) => t !== id);
  if (source.activeTab === id) {
    source.activeTab = source.tabs[Math.min(index, source.tabs.length - 1)]?.id ?? null;
  }
  if (source.tabs.length === 0) removeZone(layout, source.id);
  return removed ?? fail("notFound", "Cet onglet n'existe plus.");
}

function wrap(node: LayoutNode, id: string, side: Side, added: ZoneNode): LayoutNode {
  if (node.kind === "zone") {
    if (node.id !== id) return node;
    return {
      kind: "split",
      id: nextId("separation"),
      axis: side === "right" ? "row" : "column",
      ratio: 0.5,
      first: node,
      second: added,
    };
  }
  return {
    ...node,
    first: wrap(node.first, id, side, added),
    second: wrap(node.second, id, side, added),
  };
}

function findSplit(node: LayoutNode, id: string): (LayoutNode & { kind: "split" }) | null {
  if (node.kind === "zone") return null;
  if (node.id === id) return node;
  return findSplit(node.first, id) ?? findSplit(node.second, id);
}

const split = (axis: "row" | "column", first: LayoutNode, second: LayoutNode): LayoutNode => ({
  kind: "split",
  id: nextId("separation"),
  axis,
  ratio: 0.5,
  first,
  second,
});

function applyPreset(layout: WindowLayout, preset: LayoutPreset): void {
  const counts: Record<LayoutPreset, number> = {
    one: 1,
    twoColumns: 2,
    twoRows: 2,
    three: 3,
    four: 4,
  };
  const count = counts[preset];
  const zones = Array.from({ length: count }, () => newZone());
  zonesIn(layout.root).forEach((old, index) => {
    const target = zones[Math.min(index, count - 1)];
    if (!target) return;
    if (target.tabs.length === 0) {
      target.placement = old.placement;
      target.activeTab = old.activeTab;
    }
    target.tabs.push(...old.tabs);
    target.activeTab ??= target.tabs[0]?.id ?? null;
  });
  const [a, b, c, d] = zones as [ZoneNode, ZoneNode, ZoneNode, ZoneNode];
  layout.activeZone = a.id;
  layout.root =
    preset === "one"
      ? a
      : preset === "twoColumns"
        ? split("row", a, b)
        : preset === "twoRows"
          ? split("column", a, b)
          : preset === "three"
            ? split("row", a, split("column", b, c))
            : split("row", split("column", a, b), split("column", c, d));
}

/** Ferme les fenêtres de contenu restées sans onglet. */
function dropEmpty(fw: FakeWindows): void {
  fw.windows = fw.windows.filter(
    (w) =>
      w.kind !== "content" || zonesIn(w.layout?.root ?? newZone()).some((z) => z.tabs.length > 0),
  );
  fw.recent = fw.recent.filter((label) => fw.windows.some((w) => w.label === label));
}

function add(fw: FakeWindows, window: WindowView): void {
  fw.windows.push(window);
  fw.recent.unshift(window.label);
}

function main(fw: FakeWindows): WindowView {
  return windowOf(fw, "main");
}

function reattach(fw: FakeWindows, label: string): void {
  const window = windowOf(fw, label);
  if (window.kind === "main") fail("invalidRequest", "La fenêtre principale n'est pas détachée.");
  fw.windows = fw.windows.filter((w) => w.label !== label);
  fw.recent = fw.recent.filter((l) => l !== label);
  const host = main(fw);
  if (window.kind === "sidebar") {
    host.sidebarDetached = false;
    return;
  }
  const layout = host.layout;
  if (!layout) return;
  for (const z of zonesIn(window.layout?.root ?? newZone())) {
    // Le résultat revient dans l'onglet de chaque requête (R4).
    for (const t of z.tabs.filter((x) => x.content.kind !== "result")) {
      insert(layout, layout.activeZone, t, null);
    }
  }
}

/** Fenêtre qui reçoit la sélection de la barre latérale (Z5). */
function tabsIn(window: WindowView): ContentTab[] {
  return window.layout ? zonesIn(window.layout.root).flatMap((z) => z.tabs) : [];
}

/** Requête active (D2) : onglet actif d'une requête dans la fenêtre la plus récente. */
export function activeRequest(fw: FakeWindows): ActiveRequest | null {
  const ordered = [
    ...fw.recent.flatMap((l) => fw.windows.filter((w) => w.label === l)),
    ...fw.windows.filter((w) => !fw.recent.includes(w.label)),
  ];
  for (const w of ordered) {
    if (!w.layout) continue;
    const layout = w.layout;
    const zones = zonesIn(layout.root).sort(
      (a, b) => Number(b.id === layout.activeZone) - Number(a.id === layout.activeZone),
    );
    for (const z of zones) {
      const active = z.tabs.find((t) => t.id === z.activeTab);
      if (active?.content.kind === "request") {
        return { projectId: active.content.projectId, path: active.content.path };
      }
      if (
        (active?.content.kind === "test" || active?.content.kind === "contract") &&
        active.step?.kind === "request"
      ) {
        return { projectId: active.content.projectId, path: active.step.path };
      }
    }
  }
  return null;
}

function selectionTarget(fw: FakeWindows): string {
  for (const label of fw.recent) {
    const w = fw.windows.find((x) => x.label === label);
    if (w && (w.kind === "main" || (w.kind === "content" && w.follow))) return w.label;
  }
  return "main";
}

/** Ferme les onglets d'une requête ou d'un contrat supprimé (ou de ce qu'il contenait). */
export function closePath(fw: FakeWindows, projectId: string, path: string): void {
  for (const t of fw.windows.flatMap(tabsIn)) {
    if (t.content.kind !== "test" && t.content.kind !== "contract") continue;
    if (t.content.projectId !== projectId || t.step?.kind !== "request") continue;
    if (t.step.path === path || t.step.path.startsWith(`${path}/`)) delete t.step;
  }
  for (const w of fw.windows) {
    if (!w.layout) continue;
    for (const z of zonesIn(w.layout.root)) {
      for (const t of [...z.tabs]) {
        const c = t.content;
        if (
          c.kind !== "run" &&
          c.kind !== "result" &&
          c.kind !== "importReport" &&
          c.kind !== "environments" &&
          c.kind !== "home" &&
          c.kind !== "mock" &&
          c.kind !== "product" &&
          c.kind !== "requirements" &&
          c.kind !== "requirement" &&
          c.kind !== "validation" &&
          c.kind !== "campaign" &&
          c.kind !== "testPlan" &&
          c.kind !== "anomalies" &&
          c.kind !== "anomaly" &&
          c.kind !== "pv" &&
          c.kind !== "dashboard" &&
          c.kind !== "review" &&
          c.kind !== "agent" &&
          c.kind !== "security" &&
          c.kind !== "load" &&
          c.projectId === projectId &&
          (c.path === path || c.path.startsWith(`${path}/`))
        ) {
          take(w.layout, t.id);
        }
      }
    }
  }
  dropEmpty(fw);
}

/**
 * Répond aux commandes des fenêtres ; `undefined` si la commande n'est pas une
 * commande des fenêtres.
 */
export function handleWindows(
  fw: FakeWindows,
  cmd: string,
  args: Record<string, unknown>,
): unknown {
  const me = fw.label;
  const opt = (key: string): string | null => {
    const value = args[key];
    return typeof value === "string" ? value : null;
  };
  const str = (key: string): string => opt(key) ?? "";
  const done = (): WindowsSnapshot => snapshotOf(fw);
  switch (cmd) {
    case "windows_load":
      return { label: me, windows: snapshotOf(fw), activeRequest: activeRequest(fw) };
    case "layout_open": {
      const layout = layoutOf(fw, me);
      const added = tab(args.content as ContentRef, false, shownStep(args.step));
      insert(layout, opt("zone") ?? layout.activeZone, added, null);
      return done();
    }
    case "layout_open_selection": {
      const layout = layoutOf(fw, selectionTarget(fw));
      const preview = args.preview === true;
      const added = tab(args.content as ContentRef, preview, shownStep(args.step));
      if (preview) openPreview(layout, layout.activeZone, added);
      else insert(layout, layout.activeZone, added, null);
      return done();
    }
    // Test sur une page (docs/plan-test-une-page.md, R1, R2).
    case "layout_show_step":
      showStep(layoutOf(fw, me), str("tab"), shownStep(args.step));
      return done();
    case "layout_become_test":
      becomeTest(layoutOf(fw, me), str("tab"), str("test"), args.step as ShownStep);
      return done();
    case "layout_become_request":
      becomeRequest(layoutOf(fw, me), str("tab"));
      return done();
    // Lot F : onglets et clavier.
    case "layout_pin":
      pin(layoutOf(fw, me), str("tab"));
      return done();
    case "layout_close_tabs": {
      const layout = layoutOf(fw, me);
      const ids = (args.tabs as string[] | undefined) ?? [];
      for (const id of ids) zoneOfTab(layout, id);
      for (const id of ids) take(layout, id);
      dropEmpty(fw);
      return done();
    }
    case "layout_set_sidebar_hidden": {
      const window = windowOf(fw, me);
      if (window.kind !== "main") {
        fail("invalidRequest", "Seule la fenêtre principale a une barre latérale.");
      }
      window.sidebarHidden = Boolean(args.hidden);
      return done();
    }
    case "layout_activate":
      activate(layoutOf(fw, me), str("zone"), str("tab"));
      return done();
    case "layout_close":
      take(layoutOf(fw, me), str("tab"));
      dropEmpty(fw);
      return done();
    case "layout_move": {
      const to = str("toWindow");
      const target = layoutOf(fw, to);
      const zoneId = opt("zone") ?? target.activeZone;
      zone(target, zoneId);
      const index = args.index == null ? null : Number(args.index);
      const source = layoutOf(fw, me);
      if (to === me && zoneOfTab(source, str("tab")).id === zoneId) {
        const z = zone(source, zoneId);
        const from = z.tabs.findIndex((t) => t.id === str("tab"));
        const [moved] = z.tabs.splice(from, 1);
        if (moved) z.tabs.splice(index ?? z.tabs.length, 0, { ...moved, preview: false });
        activate(source, zoneId, str("tab"));
      } else {
        insert(target, zoneId, { ...take(source, str("tab")), preview: false }, index);
      }
      dropEmpty(fw);
      return done();
    }
    case "layout_split": {
      const layout = layoutOf(fw, me);
      const zoneId = str("zone");
      zone(layout, zoneId);
      if (zonesIn(layout.root).length >= MAX_ZONES) {
        fail(
          "invalidRequest",
          `Au plus ${String(MAX_ZONES)} zones par fenêtre : fermez ou détachez une zone d'abord.`,
        );
      }
      const source = zoneOfTab(layout, str("tab"));
      if (source.id === zoneId && source.tabs.length === 1) {
        fail(
          "invalidRequest",
          "Seul onglet de sa zone : il n'y a rien à diviser. Glissez-le dans une autre zone.",
        );
      }
      const added = newZone([{ ...take(layout, str("tab")), preview: false }]);
      layout.root = wrap(layout.root, zoneId, args.side as Side, added);
      layout.activeZone = added.id;
      return done();
    }
    case "layout_resize": {
      const found =
        findSplit(layoutOf(fw, me).root, str("split")) ??
        fail("notFound", "Cette séparation n'existe plus.");
      found.ratio = Math.min(0.9, Math.max(0.1, Number(args.ratio)));
      return done();
    }
    case "layout_preset":
      applyPreset(layoutOf(fw, me), args.preset as LayoutPreset);
      return done();
    case "layout_set_placement":
      zone(layoutOf(fw, me), str("zone")).placement = args.placement as ZoneView["placement"];
      return done();
    case "layout_set_follow": {
      const window = windowOf(fw, me);
      if (window.kind !== "content") {
        fail("invalidRequest", "Seule une fenêtre de contenu peut être épinglée.");
      }
      window.follow = Boolean(args.follow);
      return done();
    }
    case "layout_set_sidebar_width":
      main(fw).sidebarWidth = Math.min(600, Math.max(200, Number(args.width)));
      return done();
    case "window_detach_zone": {
      const layout = layoutOf(fw, me);
      const z = zone(layout, str("zone"));
      if (z.tabs.length === 0) {
        fail("invalidRequest", "Cette zone est vide : il n'y a rien à ouvrir dans une fenêtre.");
      }
      const tabs = [...z.tabs];
      if (!removeZone(layout, z.id)) {
        z.tabs = [];
        z.activeTab = null;
      }
      add(fw, newWindow("content", tabs));
      dropEmpty(fw);
      return done();
    }
    case "window_detach_tab":
      add(fw, newWindow("content", [{ ...take(layoutOf(fw, me), str("tab")), preview: false }]));
      dropEmpty(fw);
      return done();
    case "window_detach_sidebar":
      if (!fw.windows.some((w) => w.kind === "sidebar")) {
        main(fw).sidebarDetached = true;
        add(fw, newWindow("sidebar"));
      }
      return done();
    case "window_detach_result":
      if (!fw.windows.some((w) => w.layout && tabsIn(w).some((t) => t.content.kind === "result"))) {
        const window = newWindow("content", [tab({ kind: "result" })]);
        window.follow = false;
        add(fw, window);
      }
      return done();
    case "window_reattach":
      reattach(fw, me);
      return done();
    case "window_reattach_all":
      for (const w of fw.windows.filter((x) => x.kind !== "main")) reattach(fw, w.label);
      return done();
    case "window_quit_ready":
      return null;
    default:
      return undefined;
  }
}
