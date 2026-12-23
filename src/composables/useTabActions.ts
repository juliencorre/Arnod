/**
 * Actions sur les onglets de contenu partagées par les zones : fermer (en
 * enregistrant), diviser, déplacer, détacher dans une fenêtre (F1 à F8) ; fermer les
 * autres ou tout (lot F, 1.3-b).
 */
import { useDrafts } from "@/composables/useDrafts";
import { useContractsStore } from "@/stores/contracts";
import { contentKey, useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ContentRef, ContentTab, Side, WindowBounds } from "@/types/ipc";

/** Taille d'une fenêtre ouverte à l'endroit d'un dépôt (F8). */
const DROPPED_WINDOW = { width: 980, height: 720 };

export function useTabActions() {
  const windows = useWindowsStore();
  const workbench = useWorkbenchStore();
  const contracts = useContractsStore();
  const drafts = useDrafts();

  function tab(id: string): ContentTab | null {
    for (const zone of windows.zones) {
      const found = zone.tabs.find((t) => t.id === id);
      if (found) return found;
    }
    return null;
  }

  /**
   * Enregistre la requête, le test ou le contrat de l'onglet s'il a changé : rien n'est
   * perdu. `false` (et la raison montrée) s'il n'a pas pu l'être : échec, conflit, secret en
   * attente, source illisible (R6, R10).
   */
  async function saveTab(id: string): Promise<boolean> {
    const content = tab(id)?.content;
    if (content?.kind === "request") return drafts.saveRequest(contentKey(content));
    if (content?.kind === "contract") return drafts.saveContract(contentKey(content));
    if (content?.kind === "test") return drafts.saveTest(content.projectId, content.path);
    return true;
  }

  /**
   * Oublie ce que montrait un onglet fermé (IN6) : le contrat, et les requêtes que plus rien ne
   * montre ici ; la page d'un contrat garde l'endpoint dont l'onglet se ferme.
   */
  function release(content: ContentRef): void {
    if (content.kind === "contract") contracts.release(contentKey(content));
    workbench.pruneEditors();
  }

  /** Ferme un onglet après avoir enregistré sa requête, son test ou son contrat (F1). */
  async function close(id: string): Promise<void> {
    const found = tab(id);
    if (!(await saveTab(id))) return;
    if ((await windows.close(id)) && found) release(found.content);
  }

  async function split(zone: string, id: string, side: Side): Promise<void> {
    await windows.split(zone, id, side);
  }

  /** L'onglet seul devient une fenêtre, à l'endroit d'un dépôt s'il est connu (F8). */
  async function detach(id: string, at: { x: number; y: number } | null = null): Promise<void> {
    if (!(await saveTab(id))) return;
    const bounds: WindowBounds | null = at
      ? { x: Math.round(at.x), y: Math.round(at.y), ...DROPPED_WINDOW }
      : null;
    await windows.detachTab(id, bounds);
  }

  /** La zone devient une fenêtre (F8). */
  async function detachZone(zone: string): Promise<void> {
    const found = windows.zones.find((z) => z.id === zone);
    for (const t of found?.tabs ?? []) if (!(await saveTab(t.id))) return;
    await windows.detachZone(zone, null);
  }

  /**
   * Ferme plusieurs onglets (« Fermer les autres », « Fermer tout », 1.3-b) après avoir
   * enregistré leurs requêtes, tests et contrats ; un brouillon non enregistré garde tout ouvert.
   */
  async function closeMany(ids: string[]): Promise<void> {
    const found = ids.map((id) => tab(id)).filter((t): t is ContentTab => t !== null);
    for (const t of found) if (!(await saveTab(t.id))) return;
    if (found.length === 0 || !(await windows.closeTabs(found.map((t) => t.id)))) return;
    for (const t of found) release(t.content);
  }

  return { tab, close, closeMany, split, detach, detachZone, saveTab };
}
