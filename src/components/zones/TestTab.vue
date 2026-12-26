<script setup lang="ts">
/**
 * Page d'un test (docs/plan-test-une-page.md ; 4.2-a, 4.3-a à 4.3-e) : une barre, ses étapes à
 * gauche, en liste ou en schéma, et à droite l'étape choisie tout entière, modifiable sur place.
 * C'est la seule page d'une étape (R2) : une requête y a son éditeur et sa réponse (`RequestPane`),
 * une autre nature son exécution et sa définition (`StepPanel`). « Propriétés » et « Qualité »
 * prennent la place des étapes.
 *
 * Le cœur joue le schéma (R5 à R8 du plan V4) ; ce composant affiche, et enregistre seul le
 * brouillon du schéma (`flow_save`).
 *
 * Créer en glissant (CG1 à CG3, CG7) : un endpoint ou une requête de la barre latérale se dépose
 * dans la liste, à la place montrée par un trait, dans le schéma ou dans un test encore vide ;
 * l'étape ajoutée est choisie, et Ctrl+Z la retire. Une valeur de la réponse d'une étape se dépose
 * dans une étape qui suit (`useValueDrop`, PT8).
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  useTemplateRef,
  watch,
} from "vue";

import FlowDiagram from "@/components/flow/FlowDiagram.vue";
import StepAdd from "@/components/flow/StepAdd.vue";
import StepList from "@/components/flow/StepList.vue";
import StepPanel from "@/components/flow/StepPanel.vue";
import TestBar from "@/components/flow/TestBar.vue";
import QualityPanel from "@/components/quality/QualityPanel.vue";
import FolderProperties from "@/components/zones/FolderProperties.vue";
import RequestPane from "@/components/zones/RequestPane.vue";
import { useAutosave } from "@/composables/useAutosave";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { useShownStep } from "@/composables/useShownStep";
import { useValueDrop } from "@/composables/useValueDrop";
import {
  linksToNext,
  stepItem,
  stepMark,
  stepRequest,
  withDraft,
  type PaletteEntry,
  type StepMark,
} from "@/lib/flow";
import {
  droppedStep,
  isStepDrag,
  movedStep,
  stepDropMode,
  type StepSource,
} from "@/lib/requestDrag";
import { toResume } from "@/lib/quality";
import { findFolder } from "@/lib/tree";
import { useContractsStore } from "@/stores/contracts";
import { useFlowsStore } from "@/stores/flows";
import { useQualityStore } from "@/stores/quality";
import { useTransferStore } from "@/stores/transfer";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";
import type { FlowStep, Placement, ShownStep, StepPlacement, TestView } from "@/types/ipc";

const props = defineProps<{
  tabId: string;
  zoneId: string;
  projectId: string;
  path: string;
  /** Place de la réponse d'une étape requête. */
  placement: Placement;
  /** Étape que le cœur retient pour l'onglet. */
  step: ShownStep | null;
}>();

/** Largeur sous laquelle les étapes passent au-dessus de l'étape choisie. */
const NARROW_REM = 40;

const workbench = useWorkbenchStore();
const contracts = useContractsStore();
const flows = useFlowsStore();
const quality = useQualityStore();
const transfer = useTransferStore();
const guard = useGuard();
const titleId = useId();
const root = useTemplateRef<HTMLElement>("root");
const narrow = useNarrow(() => root.value, NARROW_REM);

const key = computed(() => flows.key(props.projectId, props.path));
const flow = computed(() => flows.drafts[key.value] ?? null);
/** Le test, ses requêtes telles que les écrivent leurs éditeurs ouverts. */
const view = computed<TestView | null>(() => {
  const saved = workbench.tests[key.value];
  if (!saved) return null;
  const steps = saved.steps.map((request) =>
    withDraft(request, workbench.editors[requestKey(props.projectId, request.path)]?.draft),
  );
  return { ...saved, steps };
});
const mode = computed(() => flows.mode(props.projectId, props.path));
const page = computed(() => flows.page(props.projectId, props.path));
/** Note de qualité (4.11-a), écrite en tête de sa page. */
const note = computed(() => quality.testOf(props.projectId, props.path));
/** Nom de chaque contrat du projet d'après son chemin (service d'une étape SOAP, 4.3-f). */
const services = computed<Record<string, string>>(() =>
  Object.fromEntries((contracts.lists[props.projectId] ?? []).map((c) => [c.path, c.name])),
);
watch(
  () => view.value?.steps.some((s) => s.protocol === "soap"),
  (soap) => {
    if (soap && !contracts.lists[props.projectId])
      void contracts.loadList(props.projectId).catch(() => undefined);
  },
  { immediate: true },
);
/** Un test, ou un dossier encore vide, qui en devient un à sa première étape (CG3). */
const isTest = computed(() => {
  const node = findFolder(workbench.trees[props.projectId]?.tests ?? [], props.path);
  return view.value?.test === true || !node?.children.some((child) => child.kind === "folder");
});

// --- Dernière exécution ----------------------------------------------------------------------

const run = computed(() => workbench.runs[props.projectId] ?? null);
const items = computed(() => run.value?.items.filter((i) => i.test === props.path));
const end = computed(() => run.value?.ends.find((e) => e.test === props.path) ?? null);

function markOf(step: FlowStep): StepMark | null {
  const request = step.kind === "request" ? stepRequest(step, view.value?.steps ?? []) : null;
  const status = request ? workbench.statuses[props.projectId]?.[request.path] : null;
  return stepMark(stepItem(items.value, props.path, step.id), status);
}

// --- Étape montrée (R1, R5) ------------------------------------------------------------------

const { shown, isChosen, choose, settle } = useShownStep(
  () => ({
    tabId: props.tabId,
    projectId: props.projectId,
    path: props.path,
    given: props.step,
  }),
  () => flow.value,
  markOf,
);
const number = computed(
  () => (flow.value?.steps.findIndex((s) => s.id === shown.value?.id) ?? -1) + 1,
);

/** Agir dans l'étape montrée la choisit : une exécution ne la remplace plus (R5). */
function keepShown(): void {
  if (shown.value && !isChosen.value && lost.value === null) choose(shown.value.id);
}

/**
 * Étapes supprimées hors d'Arnod dont le brouillon attend une décision (4.1-e, PT16) : elles ne
 * sont plus dans le schéma, la liste les garde à la fin.
 */
const removed = computed(() => {
  const files = new Set(
    flow.value?.steps.flatMap((s) => (s.kind === "request" ? [`${props.path}/${s.file}`] : [])),
  );
  return workbench
    .stepEditors(props.projectId, props.path)
    .filter((editor) => editor.removedOnDisk && !files.has(editor.path))
    .map(({ path, draft }) => ({ id: `removed:${path}`, path, name: draft?.name ?? path }));
});
/** L'une d'elles est montrée. */
const lostId = ref<string | null>(null);
const lost = computed(() => removed.value.find((r) => r.id === lostId.value) ?? null);

function show(id: string): void {
  lostId.value = removed.value.some((r) => r.id === id) ? id : null;
  if (lostId.value === null) choose(id);
}

watch([removed, shown], ([now], [before, was]) => {
  const file = was?.kind === "request" ? was.file : null;
  const gone = now.find(
    (r) => r.path === `${props.path}/${file ?? ""}` && !before.some((b) => b.id === r.id),
  );
  // Celle qu'on modifiait reste sous les yeux ; restaurée, elle redevient l'étape choisie.
  if (gone) lostId.value = gone.id;
  else if (lostId.value !== null && lost.value === null) {
    const path = lostId.value.slice("removed:".length);
    const step = flow.value?.steps.find(
      (s) => s.kind === "request" && `${props.path}/${s.file}` === path,
    );
    lostId.value = null;
    if (step) choose(step.id);
  }
});

/** Requête montrée à droite, et sa place dans le test. */
const request = computed(() => {
  if (lost.value) return { path: lost.value.path, id: "", number: 0 };
  const step = shown.value;
  return step?.kind === "request"
    ? { path: `${props.path}/${step.file}`, id: step.id, number: number.value }
    : null;
});

/** Supprimée hors d'Arnod, son brouillon est abandonné. */
function closeRequest(abandoned: boolean): void {
  if (abandoned && request.value)
    workbench.discardRemoved(requestKey(props.projectId, request.value.path));
}

/**
 * Une étape manuelle qui attend une réponse est choisie une fois (PT12) : on peut en regarder une
 * autre, et une saisie en cours ne se dérobe pas.
 */
const waiting = computed(() => {
  const current = run.value;
  if (!current || current.finished) return null;
  const index = current.items.findIndex((i) => i.test === props.path && i.manual?.waiting);
  const id = current.items[index]?.stepId ?? null;
  return id === null ? null : { id, call: `${current.id}:${String(index)}` };
});
watch(
  () => waiting.value?.call,
  () => {
    const field = document.activeElement?.closest("input, textarea, select, [contenteditable]");
    if (waiting.value && !(field && root.value?.contains(field))) show(waiting.value.id);
  },
  { immediate: true },
);

// --- Lecture et enregistrement ---------------------------------------------------------------

/** Message d'un test illisible ou disparu. */
const error = ref<string | null>(null);

const autosave = useAutosave(
  () => flows.drafts[key.value] ?? null,
  () => flows.save(props.projectId, props.path),
);
const flush = (): Promise<boolean> => autosave.flush();

async function load(): Promise<void> {
  try {
    // Ce qui attend d'être enregistré passe d'abord (la relecture remplacerait le brouillon) ; un
    // enregistrement refusé garde le brouillon et son erreur, sans relire.
    if (!(await flush())) return;
    // Une frappe faite pendant la lecture reste à enregistrer (arborescence relue après un
    // enregistrement du schéma, 4.2-a).
    if (await flows.load(props.projectId, props.path)) autosave.reset();
    error.value = null;
    settle();
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  }
}

// Relu à l'ouverture et à chaque changement de l'arborescence (étape ajoutée, renommée…). La note
// de qualité aussi (4.11-a) : le cœur la calcule sans exécuter.
watch(
  () => [props.path, workbench.trees[props.projectId]] as const,
  () => {
    void load();
    quality.loadTest(props.projectId, props.path).catch(() => undefined);
  },
  { immediate: true },
);

// --- Ajouter une étape -----------------------------------------------------------------------

/** « + Étape » : une requête à la fin, le curseur dans son adresse (NT2), ou une autre nature. */
async function add(kind: PaletteEntry): Promise<void> {
  await flush();
  if (kind === "request") {
    await workbench.addStep(props.projectId, props.path);
    return;
  }
  await flows.add(props.projectId, props.path, kind, { kind: "end" });
  autosave.reset();
}

/** « + » entre deux étapes (T10) : la nature choisie s'insère après `after`, liens reconnectés. */
async function insert(kind: PaletteEntry, after: string): Promise<void> {
  await flush();
  // Le store choisit l'étape insérée (« à configurer ») et garde de quoi l'annuler.
  await flows.add(props.projectId, props.path, kind, { kind: "link", after, otherwise: false });
  autosave.reset();
}

// --- Requête glissée dans la page (CG1 à CG3) ------------------------------------------------

const list = useTemplateRef<InstanceType<typeof StepList>>("list");
/** Place montrée pendant le survol : 0 avant la première étape ; aucune : `null`. */
const incoming = ref<number | null>(null);

/** Place sous le pointeur ; `null` si ce glisser n'a rien à faire ici (R7). */
function placeOf(event: DragEvent): number | null {
  if (!flow.value || !isStepDrag(event)) return null;
  const at = list.value?.placeAt(event.clientY) ?? 0;
  const own = movedStep(event, props.projectId, props.path, flow.value.steps);
  // Une étape de ce test, déjà à cette place dans l'enchaînement.
  const still =
    own >= 0 && (at === own + 1 || (at === own && (own === 0 || linksToNext(flow.value, own - 1))));
  return still ? null : at;
}

function onDragOver(event: DragEvent): void {
  incoming.value = placeOf(event);
  if (incoming.value === null) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = stepDropMode(event);
}

function onDragLeave(event: DragEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && (event.currentTarget as Node | null)?.contains(next)) return;
  incoming.value = null;
}

function onDrop(event: DragEvent): void {
  const at = placeOf(event);
  incoming.value = null;
  const source = at === null ? null : droppedStep(event);
  if (at === null || source === null) return;
  event.preventDefault();
  const before = flow.value?.steps[at - 1];
  receive(
    source,
    before ? { kind: "link", after: before.id, otherwise: false } : { kind: "start" },
  );
}

/** La requête déposée devient une étape à cette place ; sa ligne prend le focus (CG7). */
function receive(source: StepSource, placement: StepPlacement): void {
  guard(async () => {
    await flush();
    await transfer.drop(source, props.projectId, { kind: "place", test: props.path, placement });
    autosave.reset();
    await focusShown();
  });
}

// --- Valeur d'une réponse glissée vers une étape qui suit (PT8, PT10) -------------------------

const detail = useTemplateRef<HTMLElement>("detail");
const valueDrop = useValueDrop(() => ({
  projectId: props.projectId,
  path: props.path,
  steps: flow.value?.steps ?? [],
  requests: view.value?.steps ?? [],
  shown: lost.value ? null : (shown.value?.id ?? null),
  show,
  detail: detail.value,
}));

/** Met le focus sur l'étape montrée, dans la liste ou dans le schéma. */
async function focusShown(): Promise<void> {
  await nextTick();
  if (mode.value === "list" && shown.value) list.value?.focusRow(shown.value.id);
  else root.value?.querySelector<HTMLElement>(".node--selected")?.focus();
}

/** « ‹ Étapes » : les propriétés ou la qualité rendent la place aux étapes. */
function showSteps(): void {
  flows.setPage(props.projectId, props.path, "steps");
  void focusShown();
}

// --- Ctrl+Z, hors d'un champ -----------------------------------------------------------------

/** Annule la dernière insertion (4.3-b quater), sinon la dernière requête déposée ici (CG7). */
async function undo(): Promise<void> {
  const received = transfer.last?.test;
  if (await flows.undoInsert(props.projectId, props.path)) autosave.reset();
  else if (received?.projectId === props.projectId && received.path === props.path)
    await transfer.undo();
  // L'étape retirée avait le focus : il reste dans la page, où Ctrl+Z annule encore.
  await nextTick();
  if (document.activeElement === document.body) await focusShown();
}

function onKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null;
  if (target?.closest("input, textarea, select, [contenteditable]")) return;
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === "KeyZ") {
    guard(undo);
    event.preventDefault();
  }
}
onMounted(() => root.value?.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => {
  root.value?.removeEventListener("keydown", onKeydown);
  void flush();
});
</script>

<template>
  <section ref="root" class="test" :aria-labelledby="titleId">
    <p v-if="error" class="test__error" role="alert">{{ error }}</p>
    <template v-else-if="view && flow">
      <TestBar
        :project-id="projectId"
        :path="path"
        :title-id="titleId"
        :is-test="isTest"
        :save-state="autosave.state.value"
        :save-error="autosave.error.value"
        :flush="flush"
      />

      <p v-if="!isTest" class="test__note">Ce dossier range des dossiers : ce n'est pas un test.</p>

      <div v-else-if="page !== 'steps'" class="test__page">
        <div class="test__page-head">
          <button type="button" class="test__back" @click="showSteps">
            <span aria-hidden="true">‹ </span>Étapes
          </button>
          <h3 class="test__page-title">{{ page === "quality" ? "Qualité" : "Propriétés" }}</h3>
          <template v-if="page === 'quality' && note">
            <span class="test__grade">{{ note.grade }} · {{ note.score }}/100</span>
            <span class="test__resume">{{ toResume(note) }}</span>
          </template>
        </div>
        <QualityPanel v-if="page === 'quality'" :project-id="projectId" :path="path" />
        <FolderProperties v-else :project-id="projectId" :path="path" />
      </div>

      <!-- Test encore vide (4.2-a bis). -->
      <div
        v-else-if="mode === 'list' && flow.steps.length === 0 && removed.length === 0"
        class="test__start"
        @dragover="onDragOver"
        @dragleave="onDragLeave"
        @drop="onDrop"
      >
        <p class="test__empty" :class="{ 'test__empty--over': incoming !== null }">
          Glissez ici un endpoint d'un contrat, ou ajoutez une étape.
        </p>
        <StepAdd :project-id="projectId" @pick="(kind) => guard(() => add(kind))" />
      </div>

      <div
        v-else
        class="test__body"
        :class="[`test__body--${mode}`, { 'test__body--stacked': narrow }]"
        @dragover="valueDrop.onDragOver"
        @dragleave="valueDrop.onDragLeave"
        @drop="valueDrop.onDrop"
      >
        <div
          v-if="mode === 'list'"
          class="test__steps"
          @dragover="onDragOver"
          @dragleave="onDragLeave"
          @drop="onDrop"
        >
          <StepList
            ref="list"
            :project-id="projectId"
            :path="path"
            :view="view"
            :flow="flow"
            :items="items"
            :services="services"
            :shown="lost?.id ?? shown?.id ?? null"
            :incoming="incoming"
            :aimed="valueDrop.aimed.value"
            :removed="removed"
            @choose="show"
            @insert="(kind, after) => guard(() => insert(kind, after))"
          />
          <StepAdd
            class="test__add"
            :project-id="projectId"
            @pick="(kind) => guard(() => add(kind))"
          />
        </div>
        <FlowDiagram
          v-else
          class="test__diagram"
          :project-id="projectId"
          :path="path"
          :view="view"
          :flow="flow"
          :items="items"
          :services="services"
          :end="end"
          :selected="shown?.id ?? null"
          :aimed="valueDrop.aimed.value"
          @select="show"
          @receive="receive"
        />

        <div
          ref="detail"
          class="test__detail"
          @pointerdown.capture="keepShown"
          @focusin="keepShown"
        >
          <RequestPane
            v-if="request"
            :zone-id="zoneId"
            :project-id="projectId"
            :path="request.path"
            :placement="placement"
            :step="{ test: path, id: request.id, number: request.number }"
            @close="closeRequest"
          />
          <StepPanel
            v-else-if="shown"
            :key="shown.id"
            :project-id="projectId"
            :path="path"
            :view="view"
            :flow="flow"
            :step="shown"
            :item="stepItem(items, path, shown.id)"
            :number="number"
            :finished-at="run?.finishedAt ?? null"
            :revision="run?.revision ?? 0"
          />
        </div>
      </div>
    </template>
    <p v-else class="test__loading">Chargement…</p>
  </section>
</template>

<style scoped>
.test {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--color-surface);
}

.test__body {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

/* Les étapes et l'étape choisie défilent chacune de leur côté. */
.test__steps {
  box-sizing: border-box;
  flex: none;
  width: clamp(13rem, 26%, 20rem);
  overflow: auto;
  padding: 0.5rem;
  border-right: 1px solid var(--color-border);
}

.test__add {
  margin: 0.375rem 0 0.5rem 0.625rem;
}

.test__diagram {
  flex: 0 0 44%;
  min-width: 20rem;
  border-right: 1px solid var(--color-border);
}

.test__detail {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: auto;
}

/* Étroite : les étapes au-dessus, l'étape choisie dessous. */
.test__body--stacked {
  flex-direction: column;
}

.test__body--stacked > .test__steps {
  width: auto;
  max-height: 40%;
  border-right: 0;
  border-bottom: 1px solid var(--color-border);
}

.test__body--stacked > .test__diagram {
  flex-basis: 50%;
  min-width: 0;
  border-right: 0;
  border-bottom: 1px solid var(--color-border);
}

.test__start {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 1.25rem;
}

.test__empty {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  width: 100%;
  min-height: 11rem;
  margin: 0;
  padding: 1rem;
  border: 1px dashed var(--color-border-strong);
  border-radius: var(--radius-lg);
  text-align: center;
  color: var(--color-muted);
}

.test__empty--over {
  border-color: var(--color-accent);
  color: var(--color-text);
  background: var(--color-accent-soft);
}

.test__page {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 0.75rem 1.25rem 1.25rem;
}

.test__page-head {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  align-items: center;
  margin-bottom: 0.5rem;
}

.test__page-title {
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.test__grade {
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 600;
  background: var(--color-chip);
}

.test__resume {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.test__back {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  cursor: pointer;
}

.test__back:hover {
  text-decoration: underline;
}

.test__back:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

.test__note,
.test__loading {
  margin: 1.25rem;
  color: var(--color-muted);
}

.test__error {
  margin: 1.25rem;
  color: var(--color-danger);
}
</style>
