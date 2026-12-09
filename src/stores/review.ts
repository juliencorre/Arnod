/**
 * Analyse d'impact (docs/plan-v8.md, lot C, 6.6-a à 6.6-e) : tests à revoir de chaque projet. Le
 * cœur marque (exigence modifiée, contrat comparé) et lève le repère (« Toujours valable », ou
 * modification enregistrée du test, R7) ; ce store garde la vue lue par projet, sert les repères
 * ⟲ de la barre latérale et les bandeaux, et suit `arnod://projet` en portée `recette`,
 * `contracts` et `tree`.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { events, ipc } from "@/lib/ipc";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import type { ProjectChange, ReviewCause, ReviewTest, ReviewView } from "@/types/ipc";

/** Le repère d'un test, et la cause qui l'a posé. */
export interface ReviewMark {
  test: ReviewTest;
  cause: ReviewCause;
}

/** Le chemin `path` (le test ou une de ses étapes) est-il dans le test `test` ? */
export function within(test: string, path: string): boolean {
  return path === test || path.startsWith(`${test}/`);
}

export const useReviewStore = defineStore("review", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  const views = ref<Record<string, ReviewView>>({});
  let subscribed = false;

  async function load(projectId: string): Promise<ReviewView> {
    const view = await ipc.recetteReview(projectId);
    views.value[projectId] = view;
    return view;
  }

  /** Charge la vue une fois (barre latérale) ; un projet sans recette lisible reste vide. */
  function ensure(projectId: string): void {
    if (projectId in views.value) return;
    views.value[projectId] = { causes: [], tests: [], contracts: [] };
    void load(projectId).catch(() => undefined);
  }

  function viewOf(projectId: string): ReviewView | null {
    return views.value[projectId] ?? null;
  }

  function count(projectId: string): number {
    return views.value[projectId]?.tests.length ?? 0;
  }

  /** Le test `path` est-il à revoir ? */
  function isMarked(projectId: string, path: string): boolean {
    return views.value[projectId]?.tests.includes(path) ?? false;
  }

  /** Repères qui couvrent `path` (le test, ou une de ses étapes), le plus récent d'abord. */
  function marksOf(projectId: string, path: string): ReviewMark[] {
    const view = views.value[projectId];
    if (!view) return [];
    const out: ReviewMark[] = [];
    for (const cause of view.causes)
      for (const test of cause.tests) if (within(test.path, path)) out.push({ test, cause });
    return out;
  }

  /** Dernière comparaison du contrat `path` (6.6-c). */
  function comparisonOf(projectId: string, path: string): ReviewCause | null {
    return views.value[projectId]?.contracts.find((c) => c.subject === path) ?? null;
  }

  async function open(projectId: string, preview = false): Promise<void> {
    await windows.openSelection({ kind: "review", projectId }, preview);
  }

  /** IM3 : « Toujours valable » d'un test ou de la sélection, avec « Annuler ». */
  async function stillValid(projectId: string, tests: string[]): Promise<void> {
    if (tests.length === 0) return;
    const change = await ipc.recetteReviewValid(projectId, tests);
    views.value[projectId] = change.view;
    const token = change.undo;
    const n = change.lifted;
    toasts.show(
      n === 1 ? "1 test toujours valable." : `${String(n)} tests toujours valables.`,
      token === null
        ? {}
        : {
            action: {
              label: "Annuler",
              run: async () => {
                views.value[projectId] = await ipc.recetteReviewUndo(projectId, token);
              },
            },
          },
    );
  }

  async function onProjectChange(change: ProjectChange): Promise<void> {
    if (change.scope !== "recette" && change.scope !== "contracts" && change.scope !== "tree")
      return;
    if (!(change.projectId in views.value)) return;
    await load(change.projectId);
  }

  async function subscribe(): Promise<void> {
    if (subscribed) return;
    subscribed = true;
    await events.onProject((change) => {
      void onProjectChange(change).catch(() => undefined);
    });
  }

  return {
    views,
    load,
    ensure,
    viewOf,
    count,
    isMarked,
    marksOf,
    comparisonOf,
    open,
    stillValid,
    onProjectChange,
    subscribe,
  };
});
