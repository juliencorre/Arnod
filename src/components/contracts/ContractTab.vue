<script setup lang="ts">
/**
 * Page d'un contrat (docs/plan-contrat-une-page.md ; 3.1-e, 3.1-g, 6.6-c) : une barre, ses endpoints à
 * gauche, et à droite l'endpoint choisi tout entier, sa requête et sa réponse (`RequestPane`). Un
 * endpoint garde aussi son onglet (R2) : le brouillon et la réponse sont les mêmes. « Source » prend la
 * place des endpoints (CO8).
 *
 * L'exécution du contrat s'affiche ici (CO5) : la barre dit où elle en est, chaque ligne porte son
 * résultat, le détail montre la réponse jouée.
 */
import { computed, nextTick, useId, useTemplateRef, watch } from "vue";

import ContractBar from "@/components/contracts/ContractBar.vue";
import ContractChanges from "@/components/contracts/ContractChanges.vue";
import ContractSource from "@/components/contracts/ContractSource.vue";
import EndpointList from "@/components/contracts/EndpointList.vue";
import OperationPanel from "@/components/contracts/OperationPanel.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import RequestPane from "@/components/zones/RequestPane.vue";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { useShownItem } from "@/composables/useShownItem";
import {
  creatable,
  defaultEndpoint,
  endpointRef,
  endpointRows,
  findEndpoint,
  type EndpointRow,
} from "@/lib/endpoints";
import { stepMark, type StepMark } from "@/lib/flow";
import { contractKey, useContractsStore } from "@/stores/contracts";
import { useReviewStore } from "@/stores/review";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";
import type { Placement, ShownStep } from "@/types/ipc";

const props = defineProps<{
  tabId: string;
  zoneId: string;
  projectId: string;
  path: string;
  /** Place de la réponse d'un endpoint. */
  placement: Placement;
  /** Endpoint que le cœur retient pour l'onglet. */
  step: ShownStep | null;
}>();

/** Largeur sous laquelle les endpoints passent au-dessus de l'endpoint choisi. */
const NARROW_REM = 40;

const contracts = useContractsStore();
const review = useReviewStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const titleId = useId();
const root = useTemplateRef<HTMLElement>("root");
const list = useTemplateRef<InstanceType<typeof EndpointList>>("list");
const narrow = useNarrow(() => root.value, NARROW_REM);

const key = computed(() => contractKey(props.projectId, props.path));
const entry = computed(() => contracts.open[key.value] ?? null);
const view = computed(() => entry.value?.view ?? null);

watch(
  key,
  () => {
    void contracts.openTab(props.projectId, props.path);
    review.ensure(props.projectId);
    // Où s'exécutera le contrat, même projet replié dans la barre latérale.
    void workbench.peekEnvironments(props.projectId);
  },
  { immediate: true },
);

/** V8 lot C (6.6-c) : la dernière comparaison du contrat, quand sa version a changé. */
const cause = computed(() => review.comparisonOf(props.projectId, props.path));

// --- Endpoints (CO2, CO5) ----------------------------------------------------------------------

const run = computed(() => contracts.runOf(props.projectId, props.path));

/** Pendant l'exécution du contrat, sa ligne du run ; sinon la dernière exécution de la requête. */
function markOf(path: string): StepMark | null {
  const item = run.value?.finished === false && run.value.items.find((i) => i.path === path);
  return stepMark(item || null, workbench.statuses[props.projectId]?.[path]);
}

/** Endpoints supprimés hors d'Arnod dont le brouillon attend une décision (CO12). */
const removed = computed(() =>
  workbench
    .contractEditors(props.projectId, props.path)
    .filter((editor) => editor.removedOnDisk)
    .map(({ path, draft }) => ({ path, name: draft?.name ?? path })),
);

const rows = computed(() =>
  view.value === null
    ? null
    : endpointRows(view.value, {
        nameOf: (path) => workbench.editors[requestKey(props.projectId, path)]?.draft?.name ?? null,
        markOf,
        removed: removed.value,
      }),
);
const missing = computed(() => creatable(rows.value ?? []));

// --- Endpoint montré (R1, R5) ------------------------------------------------------------------

const chosen = computed(() => {
  const wanted = entry.value?.chosen ?? null;
  return wanted && rows.value ? findEndpoint(rows.value, wanted) : null;
});

function choose(row: EndpointRow): void {
  contracts.choose(key.value, endpointRef(row));
}

const { shown, isChosen, settle } = useShownItem<EndpointRow>(
  () => ({
    tabId: props.tabId,
    given: props.step,
    items: rows.value,
    chosen: chosen.value,
  }),
  {
    refOf: endpointRef,
    find: findEndpoint,
    fallback: defaultEndpoint,
    // Demandé ailleurs (recherche, « Voir l'opération », endpoint et son contrat) : on y va. À
    // l'ouverture de l'onglet, la page gardée reste : un contrat à corriger montre sa source.
    choose: (row, opening) => {
      choose(row);
      if (opening) return;
      contracts.setPage(key.value, "endpoints");
      void list.value?.reveal(row.id);
    },
  },
);

// Contrat relu : un endpoint demandé qui n'y est pas n'existe plus.
watch(
  view,
  (now) => {
    if (now) settle();
  },
  { immediate: true, flush: "post" },
);

/** Agir dans l'endpoint montré le choisit : une exécution ne le remplace plus (R5). */
function keepShown(): void {
  if (shown.value && !isChosen.value) choose(shown.value);
}

/** Supprimé hors d'Arnod, son brouillon est abandonné : son opération reste montrée. */
function closeRequest(abandoned: boolean): void {
  const path = shown.value?.path;
  if (!abandoned || !path) return;
  const editor = requestKey(props.projectId, path);
  const operation = workbench.editors[editor]?.draft?.contract?.operation;
  if (operation) contracts.choose(key.value, { kind: "other", id: operation });
  workbench.discardRemoved(editor);
}

// --- Requêtes à créer (CO4) --------------------------------------------------------------------

/** Le bouton utilisé a disparu avec ce qu'il a créé : le focus va à l'endpoint montré. */
async function focusShown(): Promise<void> {
  await nextTick();
  if (shown.value && document.activeElement === document.body) list.value?.focusRow(shown.value.id);
}

function create(operation: string): void {
  guard(async () => {
    await contracts.createShown(key.value, operation);
    await focusShown();
  });
}

function generate(operations: string[]): void {
  guard(async () => {
    await contracts.generate(key.value, operations);
    await focusShown();
  });
}

/** « ‹ Endpoints » : la source leur rend la place. */
function showEndpoints(): void {
  contracts.setPage(key.value, "endpoints");
  void focusShown();
}
</script>

<template>
  <section ref="root" class="contract" :aria-labelledby="titleId">
    <p v-if="entry?.loadError" class="contract__error" role="alert">{{ entry.loadError }}</p>
    <template v-else-if="entry && view && rows">
      <ContractBar :project-id="projectId" :path="path" :view="view" :title-id="titleId" />
      <ContractSource
        v-if="entry.page === 'source'"
        :project-id="projectId"
        :path="path"
        :view="view"
        @back="showEndpoints"
      />
      <template v-else>
        <p v-if="view.error" class="contract__alert" role="alert">
          Contrat illisible : {{ view.error }}
          <button type="button" class="contract__link" @click="contracts.setPage(key, 'source')">
            Corriger la source
          </button>
        </p>
        <ContractChanges
          v-if="cause?.comparison"
          :project-id="projectId"
          :cause="cause"
          :comparison="cause.comparison"
        />
        <div
          v-if="rows.length > 0"
          class="contract__body"
          :class="{ 'contract__body--stacked': narrow }"
        >
          <EndpointList
            ref="list"
            class="contract__endpoints"
            :project-id="projectId"
            :path="path"
            :rows="rows"
            :shown="shown?.id ?? null"
            :changes="cause?.comparison?.endpoints ?? []"
            @choose="choose"
            @create="create"
            @generate="generate"
          />
          <div class="contract__detail" @pointerdown.capture="keepShown" @focusin="keepShown">
            <RequestPane
              v-if="shown && shown.path !== null"
              :zone-id="zoneId"
              :project-id="projectId"
              :path="shown.path"
              :placement="placement"
              in-contract
              @close="closeRequest"
            />
            <OperationPanel
              v-else-if="shown?.operation"
              :key="shown.id"
              :project-id="projectId"
              :contract="path"
              :name="shown.name"
              :operation="shown.operation"
              :busy="entry.busy"
              @create="create(shown.id)"
            />
            <div v-else class="contract__start">
              <p class="contract__hint">Ce contrat n'a pas encore de requête.</p>
              <BaseButton variant="primary" :disabled="entry.busy" @click="generate(missing)">{{
                missing.length > 1 ? `Créer les requêtes (${missing.length})` : "Créer la requête"
              }}</BaseButton>
            </div>
          </div>
        </div>
        <div v-else-if="!view.error" class="contract__start">
          <p class="contract__hint">Ce contrat ne décrit aucune opération.</p>
          <BaseButton @click="contracts.setPage(key, 'source')">Compléter la source</BaseButton>
        </div>
      </template>
    </template>
    <p v-else class="contract__loading">Lecture du contrat…</p>
  </section>
</template>

<style scoped>
.contract {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--color-surface);
}

.contract__body {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

/* Les endpoints et l'endpoint choisi défilent chacun de leur côté. */
.contract__endpoints {
  box-sizing: border-box;
  flex: none;
  width: clamp(13rem, 26%, 20rem);
  overflow: auto;
  padding: 0.5rem;
  border-right: 1px solid var(--color-border);
}

.contract__detail {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: auto;
}

/* Étroite : les endpoints au-dessus, l'endpoint choisi dessous. */
.contract__body--stacked {
  flex-direction: column;
}

.contract__body--stacked > .contract__endpoints {
  width: auto;
  max-height: 40%;
  border-right: 0;
  border-bottom: 1px solid var(--color-border);
}

.contract__start {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 1.25rem;
}

.contract__hint {
  margin: 0;
  color: var(--color-muted);
}

.contract__alert {
  flex: none;
  margin: 0;
  padding: 0.625rem 1.25rem;
  border-bottom: 1px solid var(--color-border);
  color: var(--color-danger);
}

.contract__link {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.contract__link:hover {
  text-decoration: underline;
}

.contract__link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

.contract__loading {
  margin: 1.25rem;
  color: var(--color-muted);
}

.contract__error {
  margin: 1.25rem;
  color: var(--color-danger);
}
</style>
