/**
 * « Ajouter à une campagne ▸ » (docs/plan-glisser-partout.md, GP8, R8 ; 4.1-a quinquies) : l'équivalent,
 * sans glisser, de tests et de dossiers déposés sur une campagne ou sur un plan de test, dans un projet
 * qui montre ses campagnes. Celles d'une version livrée n'y sont pas : leur page permet encore d'y
 * choisir un test. Ce qui n'y gagnerait rien est grisé, avec sa raison, donnée par le cœur.
 */
import { computed, ref, shallowRef, type ComputedRef } from "vue";

import type { MenuItem } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import { selectionRefusal, targetKey } from "@/lib/recetteTargets";
import { findNode, testsIn } from "@/lib/tree";
import { useCampaignsStore } from "@/stores/campaigns";
import { useCatalogStore } from "@/stores/catalog";
import { useRecetteTargetsStore } from "@/stores/recetteTargets";
import { useTemplatesStore } from "@/stores/templates";
import { useWorkbenchStore } from "@/stores/workbench";
import type { DropRefusals, SelectionRefusal, SelectionTarget } from "@/types/ipc";

const ID = "add-to-campaign";
const NEW = `${ID}:new`;
const TARGET = `${ID}:target:`;

const REFUSED: Record<SelectionRefusal, string> = {
  played: "déjà joué",
  closed: "clôturée",
  noTest: "aucun test",
};

interface Choice {
  target: SelectionTarget;
  name: string;
  /** Ce qui distingue deux campagnes du même nom : « Boutique v3 ». */
  of?: string;
}

export function useAddToCampaign(
  projectId: () => string,
  /** Tests et dossiers à ajouter. */
  paths: () => string[],
): {
  /** Le projet montre ses campagnes, et chaque élément est un test ou un dossier qui en contient. */
  offered: ComputedRef<boolean>;
  /** Campagnes, plans de test, puis « Nouvelle campagne… ». */
  children: ComputedRef<MenuItem[]>;
  /** L'entrée d'un menu et son sous-menu, calculé une fois le menu ouvert ; `null` si rien à montrer. */
  entry: ComputedRef<MenuItem | null>;
  /** Le menu s'ouvre : relit ce que chaque campagne joue déjà. */
  opened: () => void;
  /** Fait ce que demande l'entrée `id` ; `false` si elle n'est pas d'ici. */
  select: (id: string) => boolean;
} {
  const campaigns = useCampaignsStore();
  const catalog = useCatalogStore();
  const targets = useRecetteTargetsStore();
  const templates = useTemplatesStore();
  const workbench = useWorkbenchStore();
  const guard = useGuard();

  const isOpen = ref(false);
  /** Ce qui refuse ces éléments ; nul tant que le cœur n'a pas répondu. */
  const refusals = shallowRef<DropRefusals | null>(null);
  let asked = 0;

  const shown = computed(
    () => !catalog.isInbox(projectId()) && templates.sectionShown(projectId(), "campaigns"),
  );
  const playable = computed(() =>
    paths().every((path) => {
      const node = findNode(workbench.trees[projectId()]?.nodes ?? [], path);
      return node !== null && testsIn([node]).length > 0;
    }),
  );
  const offered = computed(() => shown.value && playable.value);

  const view = computed(() => campaigns.lists[projectId()]);
  const campaignChoices = computed<Choice[]>(() =>
    (view.value?.validations ?? [])
      .filter((validation) => validation.state !== "delivered")
      .flatMap(({ version, productName, versionNumber, campaigns: list }) =>
        list.map(({ id, name }) => ({
          target: { kind: "campaign", version, id },
          name,
          of: `${productName} ${versionNumber}`,
        })),
      ),
  );
  const planChoices = computed<Choice[]>(() =>
    (view.value?.plans ?? []).map(({ id, name }) => ({ target: { kind: "plan", id }, name })),
  );

  function itemsOf(choices: Choice[], group: string): MenuItem[] {
    return choices.map(({ target, name, of }, index) => {
      const refusal = refusals.value && selectionRefusal(refusals.value, target);
      return {
        id: `${TARGET}${targetKey(target)}`,
        label: name,
        ...(index === 0 ? { group } : {}),
        note: refusal ? REFUSED[refusal] : of,
        disabled: refusal !== null,
      };
    });
  }

  const children = computed<MenuItem[]>(() => {
    const known = [
      ...itemsOf(campaignChoices.value, "Campagnes"),
      ...itemsOf(planChoices.value, "Plans de test"),
    ];
    return [...known, { id: NEW, label: "Nouvelle campagne…", separatorBefore: known.length > 0 }];
  });

  const entry = computed<MenuItem | null>(() => {
    if (!shown.value) return null;
    const label = "Ajouter à une campagne";
    if (!isOpen.value) return { id: ID, label };
    return playable.value
      ? { id: ID, label, children: children.value }
      : { id: ID, label, note: REFUSED.noTest, disabled: true };
  });

  function opened(): void {
    if (!shown.value) return;
    isOpen.value = true;
    refusals.value = null;
    // Une fenêtre détachée n'a pas la barre latérale, qui lit les campagnes d'ordinaire.
    if (!(projectId() in campaigns.lists)) guard(() => campaigns.load(projectId()));
    const rank = ++asked;
    targets.read(projectId(), paths()).then(
      (found) => {
        if (rank === asked) refusals.value = found;
      },
      // Sans réponse, rien n'est grisé : le cœur refuse au choix, et dit pourquoi.
      () => undefined,
    );
  }

  function select(id: string): boolean {
    if (id === NEW) {
      const chosen = paths();
      guard(() => campaigns.startCampaign(projectId(), { paths: chosen }));
      return true;
    }
    if (!id.startsWith(TARGET)) return false;
    const key = id.slice(TARGET.length);
    const choice = [...campaignChoices.value, ...planChoices.value].find(
      ({ target }) => targetKey(target) === key,
    );
    if (choice) guard(() => campaigns.addTests(projectId(), choice.target, paths()));
    return true;
  }

  return { offered, children, entry, opened, select };
}
