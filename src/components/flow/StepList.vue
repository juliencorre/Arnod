<script setup lang="ts">
/**
 * Étapes d'un test, à gauche de sa page (docs/plan-test-une-page.md, PT2, PT3, PT12 ; 4.2-a, 4.3-a) :
 * numéro, nom et dernier résultat ; dessous la requête, ou la nature et ce qu'elle porte ; puis les
 * valeurs que l'étape donne aux suivantes et son enchaînement quand il ne va pas à la ligne d'après.
 *
 * Une ligne se choisit d'un clic ou par ↑ ↓, et se déplace en la glissant ou par Alt+↑ ↓ ; les
 * renvois suivent l'étape, pas son numéro (R3 du plan V4). Entre deux étapes qui se suivent, « + »
 * (au survol et au focus) insère une étape. Une requête glissée dans la page (`incoming`) y montre sa
 * place par le même trait (plan « Créer en glissant », CG1). Affichage seulement : le cœur insère et
 * reconnecte.
 */
import { computed, nextTick, onBeforeUnmount, ref, useId, useTemplateRef } from "vue";

import StepPicker from "@/components/flow/StepPicker.vue";
import StepSummary from "@/components/flow/StepSummary.vue";
import {
  chainLinks,
  linksToNext,
  markWords,
  stepItem,
  stepMark,
  stepName,
  stepRequest,
  stepStatus,
  type ChainLink,
  type PaletteEntry,
  type StepMark,
} from "@/lib/flow";
import { vTitleIfCut } from "@/lib/truncate";
import { useFlowsStore } from "@/stores/flows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { Flow, FlowStep, RunItem, TestView } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  path: string;
  view: TestView;
  flow: Flow;
  items: RunItem[] | undefined;
  /** Nom de chaque contrat d'après son chemin (service d'une étape SOAP, 4.3-f). */
  services: Record<string, string>;
  /** Étape montrée à droite. */
  shown: string | null;
  /** Place d'une requête glissée dans la page : 0 avant la première étape ; aucune : `null`. */
  incoming: number | null;
  /** Étape qui recevra la valeur glissée (PT8). */
  aimed?: string | null;
  /** Étapes supprimées hors d'Arnod dont le brouillon attend une décision. */
  removed?: { id: string; name: string }[];
}>();
const emit = defineEmits<{ choose: [id: string]; insert: [kind: PaletteEntry, after: string] }>();

const flows = useFlowsStore();
const workbench = useWorkbenchStore();
const uid = useId();

/** Ce qu'une ligne montre d'une étape. */
interface Row {
  id: string;
  name: string;
  mark: StepMark | null;
  step: FlowStep;
  /** Valeurs données aux étapes suivantes. */
  gives: string[];
  links: ChainLink[];
  /** « + » après l'étape : la suivante est la ligne d'après. */
  linked: boolean;
}

function rowOf(step: FlowStep, index: number): Row {
  const { steps, info } = props.view;
  const request = step.kind === "request" ? stepRequest(step, steps) : null;
  const statuses = workbench.statuses[props.projectId];
  return {
    id: step.id,
    name: stepName(step, steps),
    mark: stepMark(
      stepItem(props.items, props.path, step.id),
      stepStatus(step, steps, props.path, statuses),
    ),
    step,
    gives: request?.extractions ?? info.find((i) => i.id === step.id)?.extracts ?? [],
    links: chainLinks(props.flow, index),
    linked: linksToNext(props.flow, index),
  };
}

const rows = computed(() => props.flow.steps.map(rowOf));

// --- Choisir au clavier -------------------------------------------------------------------

const list = useTemplateRef<HTMLElement>("list");

function focusRow(id: string): void {
  list.value?.querySelector<HTMLElement>(`[data-step="${CSS.escape(id)}"]`)?.focus();
}

/** Seul arrêt de tabulation de la liste : l'étape montrée. */
const stop = computed(() => {
  const ids = [...rows.value, ...(props.removed ?? [])].map((row) => row.id);
  return props.shown !== null && ids.includes(props.shown) ? props.shown : (ids[0] ?? null);
});

/** ↑ ↓, Début et Fin choisissent une étape ; Alt+↑ ↓ déplace celle qui a le focus (PT12). */
function onKeydown(event: KeyboardEvent, id: string): void {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  const ids = [...rows.value, ...(props.removed ?? [])].map((row) => row.id);
  const index = ids.indexOf(id);
  const targets: Record<string, number> = {
    ArrowUp: index - 1,
    ArrowDown: index + 1,
    Home: 0,
    End: ids.length - 1,
  };
  const to = targets[event.key];
  if (to === undefined) return;
  event.preventDefault();
  if (event.altKey) {
    if (to < 0 || to >= rows.value.length || index >= rows.value.length) return;
    flows.move(props.projectId, props.path, id, to);
    void nextTick(() => {
      focusRow(id);
    });
    return;
  }
  const target = ids[to];
  if (target === undefined) return;
  emit("choose", target);
  focusRow(target);
}

// --- Déplacer en glissant -----------------------------------------------------------------

/**
 * Étape glissée dans la liste : un type propre à Arnod, sans texte, pour qu'aucun champ ni aucune
 * autre fenêtre ne l'accepte.
 */
const STEP_DRAG = "application/x-arnod-flow-step";
const dragging = ref<string | null>(null);
/** Étape survolée par un glisser, et le bord où l'étape glissée viendra (gestes Apple, G9). */
const over = ref<{ index: number; side: "before" | "after" } | null>(null);

function onDragStart(event: DragEvent, id: string): void {
  if (!event.dataTransfer) return;
  event.dataTransfer.setData(STEP_DRAG, id);
  event.dataTransfer.effectAllowed = "move";
  dragging.value = id;
}

/** Seule une étape de cette liste se dépose ici ; tout autre glisser est à la page (G4). */
function onDragOver(event: DragEvent, index: number): void {
  const id = dragging.value;
  if (id === null) return;
  const from = props.flow.steps.findIndex((step) => step.id === id);
  if (from === index) {
    over.value = null;
    return;
  }
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  // Déplacée vers le bas, l'étape se range après la cible ; vers le haut, avant elle.
  over.value = { index, side: from < index ? "after" : "before" };
}

function onDragLeave(event: DragEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && (event.currentTarget as Node | null)?.contains(next)) return;
  over.value = null;
}

function onDrop(index: number): void {
  if (dragging.value !== null) flows.move(props.projectId, props.path, dragging.value, index);
  onDragEnd();
}

function onDragEnd(): void {
  dragging.value = null;
  over.value = null;
}

/** Trait d'accent de la place : celle d'une étape de la liste, ou d'une requête qui arrive. */
const line = computed(() => {
  if (over.value) return over.value;
  const at = props.incoming;
  const count = props.flow.steps.length;
  if (at === null || count === 0) return null;
  return at < count
    ? { index: at, side: "before" as const }
    : { index: count - 1, side: "after" as const };
});

defineExpose({
  focusRow,
  /** Place sous le pointeur, au milieu près de chaque ligne : 0 avant la première étape. */
  placeAt(clientY: number): number {
    const all = Array.from(list.value?.querySelectorAll(":scope > .step--flow") ?? []);
    const next = all.findIndex((row) => {
      const { top, height } = row.getBoundingClientRect();
      return clientY < top + height / 2;
    });
    return next < 0 ? all.length : next;
  },
});

// --- « + » entre deux étapes (T10) ---------------------------------------------------------

/** Étape après laquelle insérer, choix de la nature ouvert. */
const inserting = ref<string | null>(null);

function insertLabel(index: number): string {
  return `Insérer une étape entre l'étape ${String(index + 1)} et l'étape ${String(index + 2)}`;
}

function pick(kind: PaletteEntry): void {
  const after = inserting.value;
  inserting.value = null;
  if (after !== null) emit("insert", kind, after);
}

/** Échap : le choix se ferme, le focus revient sur son « + ». */
async function closePicker(): Promise<void> {
  const after = inserting.value;
  if (after === null) return;
  inserting.value = null;
  await nextTick();
  if (document.activeElement === document.body)
    list.value?.querySelector<HTMLElement>(`[data-insert-after="${CSS.escape(after)}"]`)?.focus();
}
onBeforeUnmount(onDragEnd);
</script>

<template>
  <ol ref="list" class="steps" aria-label="Étapes du test">
    <li
      v-for="(row, index) in rows"
      :key="row.id"
      class="step step--flow"
      :class="{
        'step--shown': shown === row.id,
        'step--aimed': aimed === row.id,
        'step--dragged': dragging === row.id,
        'step--drop-before': line?.index === index && line.side === 'before',
        'step--drop-after': line?.index === index && line.side === 'after',
      }"
      @dragover="onDragOver($event, index)"
      @dragleave="onDragLeave"
      @drop.prevent="onDrop(index)"
    >
      <button
        type="button"
        class="step__row"
        draggable="true"
        :data-step="row.id"
        :tabindex="stop === row.id ? 0 : -1"
        :aria-label="`Étape ${index + 1} : ${row.name}`"
        :aria-current="shown === row.id ? 'true' : undefined"
        :aria-describedby="`${uid}-${index}-mark ${uid}-${index}-detail`"
        @click="emit('choose', row.id)"
        @keydown="onKeydown($event, row.id)"
        @dragstart="onDragStart($event, row.id)"
        @dragend="onDragEnd"
      >
        <span class="step__number">{{ index + 1 }}</span>
        <span class="step__line">
          <span v-title-if-cut class="step__name">{{ row.name }}</span>
          <span :id="`${uid}-${index}-mark`" class="step__result">
            <span v-if="row.mark" class="step__mark" :class="`step__mark--${row.mark.tone}`"
              >{{ row.mark.text
              }}<span v-if="markWords(row.mark)" class="visually-hidden"
                >, {{ markWords(row.mark) }}</span
              ></span
            >
          </span>
        </span>
        <span :id="`${uid}-${index}-detail`" class="step__more">
          <StepSummary :step="row.step" :requests="view.steps" :services="services" nature />
          <span v-if="row.gives.length > 0 || row.links.length > 0" class="step__pills">
            <span
              v-for="name in row.gives"
              :key="name"
              class="step__pill step__pill--gives"
              :title="`Valeur extraite : ${name}`"
              >{{ ` → ${name}` }}</span
            >
            <span
              v-for="link in row.links"
              :key="link.label"
              class="step__pill"
              :class="`step__pill--${link.tone}`"
              >{{ ` ${link.label} → ${link.target}` }}</span
            >
          </span>
        </span>
      </button>
      <div
        v-if="row.linked"
        class="steps__gap"
        :class="{ 'steps__gap--open': inserting === row.id }"
      >
        <button
          type="button"
          class="steps__insert"
          :data-insert-after="row.id"
          :tabindex="stop === row.id || inserting === row.id ? 0 : -1"
          :aria-label="insertLabel(index)"
          :title="insertLabel(index)"
          aria-haspopup="dialog"
          :aria-expanded="inserting === row.id"
          @mousedown.prevent
          @click="inserting = inserting === row.id ? null : row.id"
        >
          <span aria-hidden="true">+</span>
        </button>
        <StepPicker
          v-if="inserting === row.id"
          :label="insertLabel(index)"
          :project="projectId"
          @pick="pick"
          @close="closePicker"
        />
      </div>
    </li>
    <!-- Supprimée hors d'Arnod pendant une modification (4.1-e) : elle attend une décision. -->
    <li
      v-for="row in removed ?? []"
      :key="row.id"
      class="step"
      :class="{ 'step--shown': shown === row.id }"
    >
      <button
        type="button"
        class="step__row"
        :data-step="row.id"
        :tabindex="stop === row.id ? 0 : -1"
        :aria-current="shown === row.id ? 'true' : undefined"
        @click="emit('choose', row.id)"
        @keydown="onKeydown($event, row.id)"
      >
        <span class="step__number" />
        <span class="step__line">
          <span v-title-if-cut class="step__name">{{ row.name }}</span>
        </span>
        <span class="step__more step__more--removed">Supprimée hors d'Arnod</span>
      </button>
    </li>
  </ol>
</template>

<style scoped>
.steps {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.step {
  position: relative;
}

/* Grille d'une ligne : le numéro, puis le nom ; ce qui suit s'aligne sous le nom. */
.step__row {
  display: grid;
  grid-template-columns: 1.125rem minmax(0, 1fr);
  gap: 0.125rem 0.625rem;
  align-items: baseline;
  width: 100%;
  padding: 0.5rem 0.625rem 0.5rem 0.5rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.step__row:hover {
  background-color: var(--color-bg);
}

.step--shown > .step__row {
  background-color: var(--color-accent-soft);
}

/* Une valeur glissée sera déposée sur cette étape. */
.step--aimed > .step__row {
  box-shadow: inset 0 0 0 1px var(--color-accent);
}

.step__row:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

/* Glisser (G3, G9) : l'étape saisie s'estompe, un trait d'accent marque sa place. */
.step--dragged .step__name {
  color: var(--color-subtle);
}

.step--drop-before::before,
.step--drop-after::after {
  position: absolute;
  z-index: 1;
  right: 0.625rem;
  left: 0.625rem;
  height: 2px;
  background: var(--color-accent);
  content: "";
  pointer-events: none;
}

.step--drop-before::before {
  top: -2px;
}

.step--drop-after::after {
  bottom: -2px;
}

.step__number {
  font-size: var(--text-small);
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--color-muted);
}

.step__line {
  display: flex;
  gap: 0.375rem;
  align-items: baseline;
  min-width: 0;
}

.step__name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.step__result {
  flex: none;
}

.step__mark {
  font: 600 var(--text-small) var(--font-mono);
}

.step__mark--ok {
  color: var(--color-success);
}

.step__mark--ko {
  color: var(--color-danger);
}

.step__mark--wait {
  font-family: inherit;
  color: var(--color-link);
}

.step__mark--muted {
  font-family: inherit;
  font-weight: 400;
  color: var(--color-muted);
}

.step__more {
  display: flex;
  flex-direction: column;
  grid-column: 2;
  gap: 0.25rem;
  min-width: 0;
}

.step__more--removed {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.step__pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.step__pill {
  max-width: 100%;
  overflow: hidden;
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
  background: var(--color-chip);
}

.step__pill--gives {
  color: var(--color-link);
  background: var(--color-accent-soft);
}

.step--shown .step__pill--gives {
  background: var(--color-surface);
}

.step__pill--ok {
  color: var(--color-success);
  background: var(--color-success-soft);
}

.step__pill--ko {
  color: var(--color-danger);
  background: var(--color-danger-soft);
}

/* « + » entre deux étapes : une bande sur l'espace qui les sépare, visible au survol, au focus. */
.steps__gap {
  position: absolute;
  z-index: 2;
  right: 0.625rem;
  bottom: -0.375rem;
  left: 0.625rem;
  height: 0.625rem;
}

.steps__gap::before {
  position: absolute;
  top: 50%;
  right: 0;
  left: 0;
  height: 2px;
  margin-top: -1px;
  background: var(--color-accent);
  content: "";
  opacity: 0;
}

.steps__insert {
  position: absolute;
  top: 50%;
  left: 0.75rem;
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  margin-top: -0.75rem;
  padding: 0;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-pill);
  font: inherit;
  font-weight: 600;
  color: var(--color-text);
  background-color: var(--color-surface);
  cursor: pointer;
  opacity: 0;
  pointer-events: none;
}

.steps__gap--open {
  z-index: 20;
}

.steps__gap:hover::before,
.steps__gap:focus-within::before,
.steps__gap--open::before,
.steps__gap:hover .steps__insert,
.steps__gap:focus-within .steps__insert,
.steps__gap--open .steps__insert {
  opacity: 1;
  pointer-events: auto;
}

/* Le pointeur qui descend la liste traverse ces bandes : elles attendent qu'il s'y arrête. */
.steps__gap:hover::before,
.steps__gap:hover .steps__insert {
  transition: opacity 80ms ease-out 120ms;
}

.steps__insert:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}
</style>
