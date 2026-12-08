/**
 * Onglet du run (écran 5.2-f ; étude des parcours, E9 et E10) : ce que l'en-tête et le côté droit
 * du run demandent au cœur, en plus du run lui-même (store `workbench`). Une ligne du run est la
 * dernière exécution de sa requête (`ResultBook`, alimenté par le cœur) : le côté droit la relit et
 * fait mettre son corps en forme. « Exporter ▾ » fait écrire le rapport par le cœur.
 */
import { defineStore } from "pinia";

import { ipc } from "@/lib/ipc";
import { useWindowsStore } from "@/stores/windows";
import type { RenderedBody, ReportFormat, RequestResult } from "@/types/ipc";

/** Dernière exécution d'une ligne du run, et son corps mis en forme par le cœur. */
export interface LineResult {
  result: RequestResult | null;
  body: RenderedBody | null;
}

export const useRunsStore = defineStore("runs", () => {
  /** « Voir le run », « Dernier run », le lien d'un test exécuté : l'onglet du run du projet. */
  async function open(projectId: string): Promise<void> {
    await useWindowsStore().openSelection({ kind: "run", projectId });
  }

  /** La dernière exécution de la requête `path`, celle du run quand il l'a jouée (E9). */
  async function lineResult(projectId: string, path: string): Promise<LineResult> {
    const result = await ipc.requestResult(projectId, path);
    const response = result?.outcome?.response ?? null;
    const body =
      response === null ? null : await ipc.responseRender(response.body, response.headers, null);
    return { result, body };
  }

  /**
   * Corps envoyé par une étape (4.3-d), mis en forme par le cœur comme une réponse : JSON
   * indenté, XML, ou tel quel ; le format se lit dans les en-têtes envoyés.
   */
  function renderSent(body: string, headers: [string, string][]): Promise<RenderedBody> {
    return ipc.responseRender(body, headers, null);
  }

  /**
   * « Exporter ▾ » (5.2-f, Q9) : le rapport du run, écrit là où l'utilisateur le choisit dans le
   * sélecteur natif ; le chemin écrit, `null` si l'utilisateur annule.
   */
  function exportReport(projectId: string, run: string, format: ReportFormat) {
    return ipc.runExport(projectId, run, format);
  }

  return { open, lineResult, renderSent, exportReport };
});
