<script setup lang="ts">
/**
 * Un test en liste (4.3-a, 4.2-a) : étapes numérotées, toutes natures comprises, nature, données
 * (« extrait », « utilise »), enchaînement quand il ne va pas à la ligne suivante (« si oui → 4 ·
 * sinon → 6 », « puis → Fin en échec ») et dernier résultat (code HTTP et durée d'une requête).
 * ⋮⋮ réordonne, au glisser ou par ↑ ↓ ; les renvois suivent l'étape, pas son numéro (R3). Entre
 * deux étapes qui se suivent, « + » (au survol et au focus) insère une étape choisie dans
 * `StepPicker` (T10). Une requête glissée dans l'onglet (`incoming`) y montre sa place par le même
 * trait (plan « Créer en glissant », CG1). Affichage seulement : le cœur insère et reconnecte.
 */
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import StepPicker from "@/components/flow/StepPicker.vue";
import {
  KIND_FAMILY,
  linksToNext,
  requestPath,
  runMark,
  shownChain,
  stepItem,
  stepName,
  stepRequest,
  soapDetail,
  soapNature,
  stepSummary,
  stepKindLabel,
} from "@/lib/flow";
import { useContractsStore } from "@/stores/contracts";
import { useFlowsStore } from "@/stores/flows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { PaletteEntry } from "@/lib/flow";
import type { Flow, FlowStep, RunItem, TestView } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  path: string;
  view: TestView;
  flow: Flow;
  items: RunItem[] | undefined;
  selected: string | null;
  /** Place d'une requête glissée dans l'onglet : 0 avant la première étape ; aucune : `null`. */
  incoming: number | null;
}>();
const emit = defineEmits<{ select: [id: string]; insert: [kind: PaletteEntry, after: string] }>();

const flows = useFlowsStore();
const contracts = useContractsStore();
const workbench = useWorkbenchStore();
const statuses = computed(() => workbench.statuses[props.projectId] ?? {});

function info(step: FlowStep) {
  return props.view.info.find((i) => i.id === step.id) ?? null;
}

/** Nom de chaque contrat du projet d'après son chemin (service d'une étape SOAP, 4.3-f). */
const services = computed<Record<string, string>>(() =>
  Object.fromEntries((contracts.lists[props.projectId] ?? []).map((c) => [c.path, c.name])),
);
watch(
  () => props.view.steps.some((s) => s.protocol === "soap"),
  (soap) => {
    if (soap && !contracts.lists[props.projectId])
      void contracts.loadList(props.projectId).catch(() => undefined);
  },
  { immediate: true },
);

/**
 * Données d'une étape : le chemin d'une requête (sa méthode est déjà en tête), le service et
 * l'opération d'une étape SOAP, sinon son résumé.
 */
function detail(step: FlowStep): string {
  const request = step.kind === "request" ? stepRequest(step, props.view.steps) : null;
  if (request?.protocol === "soap") return soapDetail(request, services.value);
  return request ? requestPath(request) : stepSummary(step, props.view.steps);
}

/**
 * Dernier résultat : ligne du run montré (code HTTP et durée), sinon statut et code de la
 * dernière exécution de sa requête.
 */
function mark(step: FlowStep): { text: string; tone: string } | null {
  const fromRun = runMark(stepItem(props.items, props.path, step.id));
  if (fromRun) return fromRun;
  const request = stepRequest(step, props.view.steps);
  if (step.kind !== "request" || !request) return null;
  const status = statuses.value[request.path];
  if (!status) return null;
  // Sans run, le code HTTP de sa dernière exécution, gardé avec son statut (4.2-a).
  const code = status.httpStatus === undefined ? "" : ` ${String(status.httpStatus)}`;
  return status.passed ? { text: `✓${code}`, tone: "ok" } : { text: `✕${code}`, tone: "ko" };
}

/** Le verdict en mots, pour une marque qui ne le dit que par ✓ ou ✕ (jamais la couleur seule). */
const VERDICTS: Record<string, string> = { ok: "réussie", ko: "en échec" };

const dragging = ref<string | null>(null);

function onKeydown(event: KeyboardEvent, index: number, id: string): void {
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
  event.preventDefault();
  const to = event.key === "ArrowUp" ? index - 1 : index + 1;
  flows.move(props.projectId, props.path, id, to);
  // Le focus suit l'étape déplacée.
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`[data-step-handle="${CSS.escape(id)}"]`)?.focus();
  });
}

/** Étape survolée par un glisser, et le bord où l'étape glissée viendra (gestes Apple, G9). */
const over = ref<{ index: number; side: "before" | "after" } | null>(null);

/** Seule une étape de cette liste se dépose ; tout autre glisser est refusé (G4). */
function onDragOver(event: DragEvent, index: number): void {
  const id = dragging.value;
  if (id === null) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  const from = props.flow.steps.findIndex((step) => step.id === id);
  // Déplacée vers le bas, l'étape se range après la cible ; vers le haut, avant elle.
  over.value = from === index ? null : { index, side: from < index ? "after" : "before" };
}

function onDragLeave(event: DragEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && (event.currentTarget as Node | null)?.contains(next)) return;
  over.value = null;
}

function onDrop(index: number): void {
  if (dragging.value !== null) flows.move(props.projectId, props.path, dragging.value, index);
  dragging.value = null;
  over.value = null;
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

const list = useTemplateRef<HTMLElement>("list");

defineExpose({
  /** Place sous le pointeur, au milieu près de chaque ligne : 0 avant la première étape. */
  placeAt(clientY: number): number {
    const rows = Array.from(list.value?.querySelectorAll(":scope > .step") ?? []);
    const next = rows.findIndex((row) => {
      const { top, height } = row.getBoundingClientRect();
      return clientY < top + height / 2;
    });
    return next < 0 ? rows.length : next;
  },
});

// --- « + » entre deux étapes (T10) ------------------------------------------------------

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
  inserting.value = null;
  await nextTick();
  if (after !== null)
    document.querySelector<HTMLElement>(`[data-insert-after="${CSS.escape(after)}"]`)?.focus();
}
</script>

<template>
  <ol ref="list" class="steps" aria-label="Étapes du test">
    <template v-for="(step, index) in flow.steps" :key="step.id">
      <li
        class="step"
        :class="{
          'step--selected': selected === step.id,
          'step--dragged': dragging === step.id,
          'step--drop-before': line?.index === index && line.side === 'before',
          'step--drop-after': line?.index === index && line.side === 'after',
        }"
        @dragover="onDragOver($event, index)"
        @dragleave="onDragLeave"
        @drop.prevent="onDrop(index)"
      >
        <button
          type="button"
          class="step__handle"
          draggable="true"
          :data-step-handle="step.id"
          :aria-label="`Déplacer l'étape ${index + 1} (↑ ↓)`"
          @dragstart="dragging = step.id"
          @dragend="onDragEnd"
          @keydown="onKeydown($event, index, step.id)"
        >
          ⋮⋮
        </button>
        <span class="step__number" aria-hidden="true">{{ index + 1 }}</span>
        <span
          v-if="step.kind === 'request' && soapNature(step, view.steps) === null"
          class="step__method"
          :class="`step__method--${(stepRequest(step, view.steps)?.method ?? 'get').toLowerCase()}`"
          >{{ stepRequest(step, view.steps)?.method ?? "?" }}</span
        >
        <span v-else class="step__kind" :class="`step__kind--${KIND_FAMILY[step.kind]}`">{{
          soapNature(step, view.steps) ?? stepKindLabel(step)
        }}</span>
        <button
          type="button"
          class="step__name"
          :aria-label="`Étape ${index + 1} : ${stepName(step, view.steps)}`"
          :aria-pressed="selected === step.id"
          @click="emit('select', step.id)"
        >
          {{ stepName(step, view.steps) }}
        </button>
        <code class="step__url">{{ detail(step) }}</code>
        <span class="step__spacer" />
        <span v-if="info(step)?.inputs.length" class="step__uses"
          >utilise
          {{
            info(step)
              ?.inputs.map((i) => i.name)
              .join(", ")
          }}</span
        >
        <span
          v-for="name in info(step)?.extracts ?? []"
          :key="name"
          class="step__extract"
          :title="`Valeur extraite : ${name}`"
          >→ {{ name }}</span
        >
        <span v-if="shownChain(flow, index).length > 0" class="step__chain">
          <span v-for="link in shownChain(flow, index)" :key="link.label" class="step__link"
            >{{ link.label }} <b>→ {{ link.target }}</b></span
          >
        </span>
        <span v-if="mark(step)" class="step__mark" :class="`step__mark--${mark(step)?.tone}`"
          >{{ mark(step)?.text
          }}<span v-if="VERDICTS[mark(step)?.tone ?? '']" class="visually-hidden"
            >, {{ VERDICTS[mark(step)?.tone ?? ""] }}</span
          ></span
        >
      </li>
      <li
        v-if="linksToNext(flow, index)"
        class="steps__gap"
        :class="{ 'steps__gap--open': inserting === step.id }"
        role="presentation"
      >
        <button
          type="button"
          class="steps__insert"
          :data-insert-after="step.id"
          :aria-label="insertLabel(index)"
          :title="insertLabel(index)"
          :aria-expanded="inserting === step.id"
          @click="inserting = inserting === step.id ? null : step.id"
        >
          +
        </button>
        <div v-if="inserting === step.id" class="steps__picker">
          <StepPicker
            :label="insertLabel(index)"
            :project="projectId"
            @pick="pick"
            @close="closePicker"
          />
        </div>
      </li>
    </template>
  </ol>
</template>

<style scoped>
.steps {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* « + » entre deux étapes (T10) : un trait et un bouton, au survol et au focus. */
/* La bande couvre l'espace entre les deux étapes, sans l'agrandir (marges négatives). */
.steps__gap {
  position: relative;
  z-index: 1;
  height: 0.375rem;
  margin: -0.375rem 0;
}

.steps__gap::before {
  position: absolute;
  top: 50%;
  right: 0.75rem;
  left: 0.75rem;
  height: 2px;
  margin-top: -1px;
  background: var(--color-accent);
  content: "";
  opacity: 0;
}

.steps__insert {
  position: absolute;
  top: 50%;
  left: 2.25rem;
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
}

.steps__gap:hover::before,
.steps__gap:focus-within::before,
.steps__gap--open::before,
.steps__gap:hover .steps__insert,
.steps__gap:focus-within .steps__insert,
.steps__gap--open .steps__insert {
  opacity: 1;
}

.steps__insert:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.steps__picker {
  position: absolute;
  top: calc(100% + 0.25rem);
  left: 2.25rem;
  z-index: 3;
}

.step {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.625rem;
  min-height: var(--control-lg);
  padding: 0 0.75rem 0 0.25rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.step--selected {
  border-color: var(--color-border-strong);
  background: var(--color-accent-soft);
}

/* Glisser (G3, G9) : l'étape saisie s'estompe par son bord, un trait d'accent marque sa place. */
.step--dragged {
  border-style: dashed;
}

.step--drop-before::before,
.step--drop-after::after {
  position: absolute;
  right: 0;
  left: 0;
  height: 2px;
  border-radius: var(--radius-sm);
  background: var(--color-accent);
  content: "";
  pointer-events: none;
}

.step--drop-before::before {
  top: -5px;
}

.step--drop-after::after {
  bottom: -5px;
}

.step__handle {
  flex: none;
  display: grid;
  place-items: center;
  min-width: 1.5rem;
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: grab;
}

.step__handle:focus-visible,
.step__name:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.step__number {
  display: grid;
  flex: none;
  place-items: center;
  width: 1.25rem;
  height: 1.25rem;
  border-radius: var(--radius-pill);
  font: 600 var(--text-caption) var(--font-mono);
  background: var(--color-chip);
}

.step__method {
  flex: none;
  width: 4.5rem;
  font: 700 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.step__method--get {
  color: var(--color-success);
}

.step__method--post,
.step__method--put,
.step__method--patch {
  color: var(--color-link);
}

.step__method--delete {
  color: var(--color-danger);
}

.step__kind {
  flex: none;
  width: 4.5rem;
  overflow: hidden;
  padding: 0 0.25rem;
  border: 1px solid;
  border-radius: var(--radius-sm);
  font: 600 var(--text-caption) var(--font-mono);
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.step__kind--calls {
  border-color: var(--color-family-calls-border);
  color: var(--color-family-calls-text);
  background: var(--color-family-calls-bg);
}

.step__kind--jobs {
  border-color: var(--color-family-jobs-border);
  color: var(--color-family-jobs-text);
  background: var(--color-family-jobs-bg);
}

.step__kind--data {
  border-color: var(--color-family-data-border);
  color: var(--color-family-data-text);
  background: var(--color-family-data-bg);
}

.step__kind--code {
  border-color: var(--color-family-code-border);
  color: var(--color-family-code-text);
  background: var(--color-family-code-bg);
}

.step__kind--messages {
  border-color: var(--color-family-messages-border);
  color: var(--color-family-messages-text);
  background: var(--color-family-messages-bg);
}

.step__kind--interface {
  border-color: var(--color-family-interface-border);
  color: var(--color-family-interface-text);
  background: var(--color-family-interface-bg);
}

.step__kind--files {
  border-color: var(--color-family-files-border);
  color: var(--color-family-files-text);
  background: var(--color-family-files-bg);
}

.step__name {
  flex: none;
  min-width: 9rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  text-align: left;
  color: var(--color-text);
  cursor: pointer;
}

.step__name:hover {
  text-decoration: underline;
}

.step__url {
  overflow: hidden;
  min-width: 0;
  font: var(--text-small) var(--font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
}

.step__spacer {
  flex: 1;
}

.step__uses {
  flex: none;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.step__extract {
  flex: none;
  padding: 0 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-link);
  background: var(--color-accent-soft);
}

.step__chain {
  display: flex;
  flex: none;
  gap: 0.5rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.step__link b {
  font-weight: 600;
  color: var(--color-text);
}

.step__mark {
  flex: none;
  min-width: 5rem;
  font: 700 var(--text-small) var(--font-mono);
  text-align: right;
}

.step__mark--ok {
  color: var(--color-success);
}

.step__mark--ko {
  color: var(--color-danger);
}

.step__mark--muted {
  font-weight: 400;
  color: var(--color-muted);
}

@container (max-width: 720px) {
  .step__url,
  .step__uses {
    display: none;
  }
}
</style>
