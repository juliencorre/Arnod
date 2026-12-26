/**
 * Onglets d'une zone, pour l'affichage (lot F, docs/plan-mvp-f-onglets-clavier.md) : onglets
 * qui tiennent dans la barre (1.3-b), ordre d'utilisation (1.3-c), exécution en cours (◐, 1.3-a).
 * Fonctions pures : l'ordre et l'état viennent du cœur, l'interface ne fait que les montrer.
 */
import type { ContentRef, ContentTab, RunView } from "@/types/ipc";

/**
 * Indices des onglets visibles quand la barre mesure `available` pixels : les premiers qui
 * tiennent, la place du bouton « +N » (`more`) réservée dès qu'un onglet déborde. L'onglet
 * actif reste toujours visible : il prend la place des derniers onglets visibles.
 */
export function fitTabs(
  widths: readonly number[],
  available: number,
  more: number,
  active: number,
): number[] {
  const all = widths.map((_, index) => index);
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (total <= available) return all;
  const budget = Math.max(0, available - more);
  const visible: number[] = [];
  let used = 0;
  for (const index of all) {
    const width = widths[index] ?? 0;
    if (used + width > budget) break;
    visible.push(index);
    used += width;
  }
  if (active >= 0 && active < widths.length && !visible.includes(active)) {
    const activeWidth = widths[active] ?? 0;
    while (visible.length > 0 && used + activeWidth > budget) {
      used -= widths[visible.pop() ?? 0] ?? 0;
    }
    visible.push(active);
  }
  return visible;
}

/**
 * Onglets d'une zone dans l'ordre d'utilisation (`recent`, tenu par le cœur), puis ceux qu'il
 * ne cite pas encore, dans l'ordre de la barre.
 */
export function byUse<T extends { id: string }>(
  tabs: readonly T[],
  recent: readonly string[],
): T[] {
  const ordered = recent.flatMap((id) => tabs.filter((tab) => tab.id === id));
  return [...ordered, ...tabs.filter((tab) => !recent.includes(tab.id))];
}

/**
 * Requête de ce projet que montre un onglet : la sienne, ou l'endpoint choisi dans la page de son
 * contrat (docs/plan-contrat-une-page.md, CO7).
 */
export function requestShown(tab: ContentTab | null, projectId: string): string | null {
  const content = tab?.content;
  if (content?.kind === "request") return content.projectId === projectId ? content.path : null;
  if (content?.kind !== "contract" || content.projectId !== projectId) return null;
  return tab?.step?.kind === "request" ? tab.step.path : null;
}

/** Ce que l'interface sait des exécutions en cours, pour ◐. */
export interface Activity {
  /** Envoi en cours de cette requête, d'une étape de ce test ou d'un endpoint de ce contrat. */
  sending: (projectId: string, path: string) => boolean;
  /** Run du projet, ou `null`. */
  run: (projectId: string) => RunView | null | undefined;
  /** Run lancé par une campagne (V7 C1), ou `null`. */
  campaignRun?: (projectId: string, version: string, id: string) => string | null;
  /** Requêtes liées à ce contrat. */
  linked?: (projectId: string, contract: string) => ReadonlySet<string>;
}

/**
 * Le contenu s'exécute-t-il (◐, 1.3-a) ? Une requête en cours d'envoi ou jouée par un run en
 * cours, un test dont une étape est envoyée ou jouée, un contrat dont un endpoint l'est, le run d'un
 * projet tant qu'il n'est pas fini.
 */
export function isRunning(content: ContentRef, activity: Activity): boolean {
  if (
    content.kind === "result" ||
    content.kind === "importReport" ||
    content.kind === "environments" ||
    content.kind === "home" ||
    content.kind === "mock" ||
    content.kind === "product" ||
    content.kind === "requirements" ||
    content.kind === "requirement" ||
    content.kind === "validation" ||
    content.kind === "testPlan" ||
    content.kind === "anomalies" ||
    content.kind === "anomaly" ||
    content.kind === "pv" ||
    content.kind === "dashboard" ||
    content.kind === "review" ||
    content.kind === "agent" ||
    content.kind === "security" ||
    content.kind === "load"
  )
    return false;
  const run = activity.run(content.projectId);
  const live = run && !run.finished ? run : null;
  switch (content.kind) {
    case "run":
      return live !== null;
    case "test":
      return (
        activity.sending(content.projectId, content.path) ||
        (live?.items.some(
          (item) =>
            item.test === content.path && (item.status === "running" || item.status === "pending"),
        ) ??
          false)
      );
    case "contract": {
      const linked = activity.linked?.(content.projectId, content.path);
      return (
        activity.sending(content.projectId, content.path) ||
        (live?.items.some(
          (item) =>
            linked?.has(item.path) && (item.status === "running" || item.status === "pending"),
        ) ??
          false)
      );
    }
    case "request":
      return (
        activity.sending(content.projectId, content.path) ||
        (live?.items.some((item) => item.path === content.path && item.status === "running") ??
          false)
      );
    case "campaign":
      return (
        live !== null &&
        activity.campaignRun?.(content.projectId, content.version, content.id) === live.id
      );
    case "folder":
      // Vue d'un dossier (AM37) : une de ses requêtes est jouée par le run en cours.
      return (
        live?.items.some(
          (item) => item.path.startsWith(`${content.path}/`) && item.status === "running",
        ) ?? false
      );
  }
}
