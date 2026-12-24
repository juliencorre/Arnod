/**
 * Ce qui refuserait les tests et les dossiers que l'on glisse vers la recette
 * (docs/plan-glisser-partout.md, R2) : lu une fois par glissé, quand il survole une première cible.
 */
import { defineStore } from "pinia";
import { shallowRef } from "vue";

import { ipc } from "@/lib/ipc";
import type { DraggedSelection } from "@/lib/requestDrag";
import { isRefused, type RecetteTarget } from "@/lib/recetteTargets";
import type { DropRefusals } from "@/types/ipc";

export const useRecetteTargetsStore = defineStore("recetteTargets", () => {
  /** Ce que l'on glisse, et ce qui le refuse ; `refusals` nul : le cœur n'a pas encore répondu. */
  const asked = shallowRef<{ items: DraggedSelection; refusals: DropRefusals | null } | null>(null);

  function read(projectId: string, paths: string[]): Promise<DropRefusals> {
    return ipc.recetteDropRefusals(projectId, paths);
  }

  async function ask(items: DraggedSelection): Promise<void> {
    asked.value = { items, refusals: null };
    // Sans réponse, rien n'est refusé au survol : le dépôt dira pourquoi.
    const refusals = await read(items.projectId, items.paths).catch(() => ({
      requirements: [],
      campaigns: [],
      plans: [],
    }));
    if (asked.value.items === items) asked.value = { items, refusals };
  }

  /** `target` accepte-t-elle `items` ? Pas avant la réponse du cœur, lue une fois par glissé. */
  function accepts(items: DraggedSelection, target: RecetteTarget): boolean {
    if (asked.value?.items !== items) void ask(items);
    const refusals = asked.value?.refusals ?? null;
    return refusals !== null && !isRefused(refusals, target);
  }

  return { read, accepts };
});
