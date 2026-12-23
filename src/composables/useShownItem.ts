/**
 * Élément montré par une page en liste et détail : une étape d'un test (docs/plan-test-une-page.md,
 * R1, R5), un endpoint d'un contrat (docs/plan-contrat-une-page.md, R1, R5).
 *
 * L'élément choisi le reste : ni un envoi ni une exécution n'en change. Tant qu'aucun ne l'est, la
 * page montre celui que donne `fallback`.
 *
 * Le cœur retient l'élément de l'onglet (`Tab.step`) : la requête active, que suit la fenêtre de la
 * réponse, en vient, et ce qui en ouvre un (barre latérale, recherche, run) le pose. La page lui dit
 * donc ce qu'elle montre, et prend pour un choix un élément qu'elle n'a pas demandé.
 */
import { computed, watch, type ComputedRef } from "vue";

import { sameShown } from "@/lib/flow";
import { useWindowsStore } from "@/stores/windows";
import type { ShownStep } from "@/types/ipc";

export interface ShownItemSource<T> {
  tabId: string;
  /** Élément que le cœur retient pour l'onglet. */
  given: ShownStep | null;
  /** Éléments de la page ; `null` tant qu'ils ne sont pas lus. */
  items: readonly T[] | null;
  /** Élément choisi. */
  chosen: T | null;
}

export interface ShownItemRules<T> {
  /** Ce que l'onglet retient pour montrer cet élément. */
  refOf: (item: T) => ShownStep;
  find: (items: readonly T[], shown: ShownStep) => T | null;
  /** Élément montré tant qu'aucun n'est choisi. */
  fallback: (items: readonly T[]) => T | null;
  /**
   * Un élément a été choisi hors de la page ; `opening` : c'est celui que l'onglet retenait quand sa
   * page s'est ouverte dans la fenêtre.
   */
  choose: (item: T, opening: boolean) => void;
}

export function useShownItem<T>(
  source: () => ShownItemSource<T>,
  rules: ShownItemRules<T>,
): {
  shown: ComputedRef<T | null>;
  isChosen: ComputedRef<boolean>;
  settle: () => void;
} {
  const windows = useWindowsStore();

  const shown = computed(() => {
    const { items, chosen } = source();
    return items === null ? null : (chosen ?? rules.fallback(items));
  });
  const refOfShown = (): ShownStep | null =>
    shown.value === null ? null : rules.refOf(shown.value);

  /** Demandes en cours : l'élément de l'onglet n'est pas encore celui qui a été demandé. */
  let running = 0;

  /**
   * Accorde l'onglet et la page. `settled` : les éléments viennent d'être relus, un élément demandé
   * qui n'y est pas n'existe plus ; sinon il peut encore y arriver (étape ajoutée, requête créée ou
   * renommée).
   */
  function sync(settled = false): void {
    const { tabId, given, items } = source();
    if (items === null || running > 0) return;
    const asked = windows.askedSteps[tabId];
    if (given !== null && (asked === undefined || !sameShown(given, asked))) {
      const item = rules.find(items, given);
      if (item === null && !settled) return;
      windows.askedSteps[tabId] = given;
      if (item) rules.choose(item, asked === undefined);
    }
    const wanted = refOfShown();
    if (sameShown(wanted, given)) {
      windows.askedSteps[tabId] = wanted;
      return;
    }
    const known = windows.askedSteps[tabId];
    if (!settled && known !== undefined && sameShown(wanted, known)) return;
    windows.askedSteps[tabId] = wanted;
    running += 1;
    void windows.showStep(tabId, wanted).then((done) => {
      running -= 1;
      if (done) sync();
    });
  }

  watch(
    () => {
      const { tabId, given, items } = source();
      return JSON.stringify([tabId, given, refOfShown(), items?.map(rules.refOf) ?? null]);
    },
    () => {
      sync();
    },
    { immediate: true },
  );

  return {
    shown,
    isChosen: computed(() => source().chosen !== null),
    settle: () => {
      sync(true);
    },
  };
}
