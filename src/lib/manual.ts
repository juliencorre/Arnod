/**
 * Étapes manuelles (docs/plan-v7.md, lot D1, 4.6-a à 4.6-c) : libellés et repérage des étapes
 * en attente dans les runs connus. Aucune règle : le cœur fait attendre le test et applique la
 * réponse ; ce module ne fait que nommer et lister pour l'affichage.
 */
import type { ManualRun, ManualVerdict, RunItem, RunView } from "@/types/ipc";

/** Libellé d'une réponse (4.6-a « Réussi Échec Bloqué »). */
export const MANUAL_VERDICTS: Record<ManualVerdict, string> = {
  passed: "Réussi",
  failed: "Échec",
  blocked: "Bloqué",
};

/** Ordre des boutons de réponse (4.6-b) : le bouton plein, « Réussi », en dernier. */
export const VERDICT_ORDER: ManualVerdict[] = ["blocked", "failed", "passed"];

/** Une étape manuelle qui attend sa réponse. */
export interface PendingManual {
  projectId: string;
  runId: string;
  index: number;
  item: RunItem;
  manual: ManualRun;
}

/** Étapes manuelles en attente dans les runs en cours, dans l'ordre des projets puis des lignes. */
export function pendingManual(runs: Record<string, RunView | null>): PendingManual[] {
  const out: PendingManual[] = [];
  for (const [projectId, run] of Object.entries(runs)) {
    if (!run || run.finished) continue;
    run.items.forEach((item, index) => {
      if (item.manual?.waiting)
        out.push({ projectId, runId: run.id, index, item, manual: item.manual });
    });
  }
  return out;
}

/** « 1 étape manuelle en attente », « 2 étapes manuelles en attente ». */
export function pendingLabel(count: number): string {
  return count > 1
    ? `${String(count)} étapes manuelles en attente`
    : `${String(count)} étape manuelle en attente`;
}

/** « étape 4 sur 5 » d'une ligne de run, d'après les lignes de son test. */
export function stepPosition(run: RunView, item: RunItem): string | null {
  if (item.step === null || item.test === null) return null;
  const total = run.items.filter((i) => i.test === item.test && i.hook === null).length;
  return `étape ${String(item.step)} sur ${String(total)}`;
}
