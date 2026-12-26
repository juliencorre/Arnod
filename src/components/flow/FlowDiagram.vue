<script setup lang="ts">
/**
 * Un test en schéma (4.3-b à 4.3-d), à la place de la liste de ses étapes : palette des natures,
 * nœuds, liens « oui » / « non », Départ et fins. Au survol ou au focus d'un lien, un « + » ouvre le
 * choix de la nature (4.3-b bis) ; glisser une nature de la palette sur un lien l'insère à cet
 * endroit, dans le vide elle crée une étape libre (4.3-b ter) ; un endpoint, une requête, un test ou un
 * template de la barre latérale se dépose de même (plan « Créer en glissant », CG2 ; plan « Glisser
 * partout », GP5). Après exécution, le chemin suivi est en vert, la branche non empruntée en
 * pointillé, les valeurs passées sur les liens (4.3-d). Le cœur insère et reconnecte (R3).
 */
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";

import StepPicker from "@/components/flow/StepPicker.vue";
import StepSummary from "@/components/flow/StepSummary.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { useStepDrop, type StepDrop } from "@/composables/useStepDrop";
import {
  familyColor,
  KIND_FAMILY,
  markWords,
  PALETTE,
  paletteFamily,
  paletteLabel,
  stepItem,
  stepMark,
  stepName,
  stepNature,
  type PaletteEntry,
} from "@/lib/flow";
import {
  edgePath,
  layoutFlow,
  zoomFromWheel,
  ZOOM_MAX,
  ZOOM_MIN,
  type LayoutEdge,
  type LayoutNode,
} from "@/lib/flowLayout";
import { movedStep } from "@/lib/requestDrag";
import { vTitleIfCut } from "@/lib/truncate";
import { useFlowsStore } from "@/stores/flows";
import { useNavigationStore } from "@/stores/navigation";
import { useStepsStore } from "@/stores/steps";
import type { Flow, RunItem, StepPlacement, TestEnd, TestView } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  path: string;
  view: TestView;
  flow: Flow;
  items: RunItem[] | undefined;
  /** Nom de chaque contrat d'après son chemin (service d'une étape SOAP, 4.3-f). */
  services: Record<string, string>;
  end: TestEnd | null;
  selected: string | null;
  /** Étape qui recevra la valeur glissée (docs/plan-test-une-page.md, PT8). */
  aimed?: string | null;
}>();
const emit = defineEmits<{
  select: [id: string];
  /** Déposé sur un lien ou dans le vide, à ajouter comme étape. */
  receive: [source: StepDrop, placement: StepPlacement];
}>();

const flows = useFlowsStore();
const navigation = useNavigationStore();
const steps = useStepsStore();
const guard = useGuard();

// --- Palette ---------------------------------------------------------------------------------

/** Natures proposées : celles d'Arnod, puis celles du catalogue que le projet a prises. */
const palette = computed<{ entry: PaletteEntry; label: string; family: string }[]>(() => [
  ...PALETTE.flatMap((group) => group.kinds).map((entry) => ({
    entry,
    label: paletteLabel(entry),
    family: paletteFamily(entry),
  })),
  ...(steps.viewOf(props.projectId)?.natures ?? [])
    .filter((nature) => nature.origin === "catalog" && nature.inProject && nature.runnable)
    .map((nature) => ({
      entry: `nature:${nature.id}` as const,
      label: nature.name,
      family: nature.family,
    })),
]);
onMounted(() => {
  steps.loadFor(props.projectId).catch(() => undefined);
});

// --- Zoom ------------------------------------------------------------------------------------

const layout = computed(() => layoutFlow(props.flow));
const zoom = ref(1);
const canvas = useTemplateRef<HTMLElement>("canvas");
/** Le schéma suit la largeur de son volet tant que son zoom n'a pas été choisi. */
const fitted = ref(true);

function setZoom(value: number): void {
  fitted.value = false;
  zoom.value = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 10) / 10));
}

/**
 * Ctrl+molette ou pincement sur le schéma : il zoome le schéma autour du pointeur, et non toute
 * la fenêtre (gestes Apple, G2). Sans Ctrl, la molette fait défiler.
 */
function onWheel(event: WheelEvent): void {
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  const element = canvas.value;
  const before = zoom.value;
  const after = zoomFromWheel(before, event.deltaY, event.deltaMode);
  if (after === before) return;
  fitted.value = false;
  zoom.value = after;
  if (!element) return;
  const rect = element.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const left = ((element.scrollLeft + x) / before) * after - x;
  const top = ((element.scrollTop + y) / before) * after - y;
  void nextTick(() => {
    element.scrollLeft = left;
    element.scrollTop = top;
  });
}

/** « Ajuster » : le schéma tient dans la largeur visible, sans être agrandi. */
function fit(): void {
  fitted.value = true;
  const width = canvas.value?.clientWidth ?? 0;
  if (width === 0) return;
  const share = Math.floor((width / layout.value.width) * 100) / 100;
  zoom.value = Math.min(1, Math.max(ZOOM_MIN, share));
}
onMounted(fit);
watch(
  () => layout.value.width,
  () => {
    if (fitted.value) fit();
  },
);

// --- Dernière exécution ----------------------------------------------------------------------

function nodeItem(id: string): RunItem | null {
  return stepItem(props.items, props.path, id);
}

const played = computed(() =>
  (props.items ?? []).some((i) => i.test === props.path && i.status !== "pending"),
);

/** Un nœud a-t-il été joué ? Le départ toujours, une fin selon la fin du test. */
function reached(id: string): boolean {
  if (id === "start") return played.value;
  if (id === "end") return props.end !== null && props.end.reason === null;
  if (id === "fail") return props.end !== null && props.end.reason === "Fin en échec";
  const item = nodeItem(id);
  return item !== null && item.status !== "pending" && item.status !== "skipped";
}

/** Lien emprunté (vert), non emprunté (pointillé) ou sans exécution. */
function edgeState(edge: LayoutEdge): "taken" | "skipped" | "idle" {
  if (!played.value) return "idle";
  if (!reached(edge.from) || !reached(edge.to)) return "skipped";
  const source = nodeItem(edge.from);
  if (source?.kind === "condition" && edge.label !== null && edge.label !== "répète") {
    return (edge.label === "oui") === (source.branch === true) ? "taken" : "skipped";
  }
  return "taken";
}

/** Valeurs passées sur un lien : celles que l'étape de départ a extraites (4.3-d). */
function edgeValues(edge: LayoutEdge): string[] {
  if (edge.back || edgeState(edge) !== "taken") return [];
  const item = nodeItem(edge.from);
  if (!item || item.kind === "condition") return [];
  return item.extracted
    .filter((e) => e.value !== null)
    .slice(0, 2)
    .map((e) => `${e.name} = ${e.value ?? ""}`);
}

/** Noms de variables extraites (avant exécution), sur le lien qui part de l'étape. */
function edgeNames(edge: LayoutEdge): string[] {
  if (edge.back || played.value || edge.label === "non") return [];
  return props.view.info.find((i) => i.id === edge.from)?.extracts.slice(0, 2) ?? [];
}

/** Étape où le test s'est arrêté, et pourquoi (4.3-d). */
const stopped = computed(() => {
  if (!props.end || props.end.passed) return null;
  const id = props.end.failedStep;
  const item = id === null ? null : nodeItem(id);
  const failed = item?.assertions.find((a) => !a.passed && !a.ignored);
  return {
    id,
    step: id === null ? null : label(id),
    detail:
      item?.error ??
      (failed ? `${failed.target} : ${failed.message ?? "en échec"}` : props.end.reason),
  };
});

// --- Nœuds -----------------------------------------------------------------------------------

function label(id: string): string {
  if (id === "start") return "Départ";
  if (id === "end") return "Fin ✓";
  if (id === "fail") return "Fin en échec";
  const step = props.flow.steps.find((s) => s.id === id);
  return step ? stepName(step, props.view.steps) : id;
}

const CAPS = { start: "▶ Départ", end: "✓ Fin", fail: "✕ Fin en échec" };
/** Départ et fins. */
const caps = computed(() =>
  layout.value.nodes.flatMap((node) =>
    node.kind === "step"
      ? []
      : [
          {
            node,
            kind: node.kind,
            text: CAPS[node.kind],
            skipped: played.value && !reached(node.id),
          },
        ],
  ),
);

/** Étapes : ce que montre leur nœud. */
const nodes = computed(() =>
  layout.value.nodes.flatMap((node) => {
    const step = node.index === null ? undefined : props.flow.steps[node.index];
    if (node.index === null || !step) return [];
    const item = nodeItem(node.id);
    const mark = stepMark(item, null);
    return [
      {
        node,
        step,
        number: node.index + 1,
        name: label(node.id),
        nature: stepNature(step, props.view.steps),
        // La méthode d'une requête REST porte déjà sa couleur.
        color:
          stepNature(step, props.view.steps) === "REST"
            ? undefined
            : familyColor(KIND_FAMILY[step.kind]),
        mark,
        state: {
          "node--selected": props.selected === node.id,
          "node--skipped": played.value && !reached(node.id),
          "node--ok": mark?.tone === "ok",
          "node--ko": mark?.tone === "ko",
        },
      },
    ];
  }),
);

function placeOf(node: LayoutNode): Record<string, string> {
  return {
    left: `${node.x}px`,
    top: `${node.y}px`,
    width: `${node.w}px`,
    height: `${node.h}px`,
  };
}

// --- Insérer une étape -----------------------------------------------------------------------

function placementOf(edge: LayoutEdge): StepPlacement {
  return edge.after === null
    ? { kind: "start" }
    : { kind: "link", after: edge.after, otherwise: edge.otherwise };
}

function insertLabel(edge: LayoutEdge): string {
  return `Insérer une étape entre « ${label(edge.from)} » et « ${label(edge.to)} »`;
}

/** Lien dont le « + » a ouvert le choix de la nature. */
const inserting = ref<LayoutEdge | null>(null);

/** Refermé sans choix, il rend le focus au « + ». */
async function closePicker(): Promise<void> {
  const key = inserting.value?.key;
  inserting.value = null;
  await nextTick();
  if (key !== undefined && document.activeElement === document.body)
    canvas.value?.querySelector<HTMLElement>(`[data-edge="${CSS.escape(key)}"]`)?.focus();
}

function add(kind: PaletteEntry, placement: StepPlacement): void {
  inserting.value = null;
  // Le store choisit l'étape insérée (« à configurer ») : la choisir encore la quitterait.
  guard(() => flows.add(props.projectId, props.path, kind, placement));
}

const dragKind = ref<PaletteEntry | null>(null);
const stepDrop = useStepDrop(() => props);
/** Ce qui vient de la barre latérale et peut devenir une étape survole le schéma (CG2, GP5). */
const incoming = ref(false);
/** Chaque lien montre « Insérer ici ». */
const dropping = computed(() => dragKind.value !== null || incoming.value);
/** Lien sous le pointeur pendant le glisser, mis en avant : l'étape ira là (4.3-b ter). */
const over = ref<string | null>(null);

function onDragStart(event: DragEvent, kind: PaletteEntry): void {
  dragKind.value = kind;
  event.dataTransfer?.setData("text/plain", kind);
}

/** L'étape glissée est déjà au bout de ce lien : l'y déposer ne changerait rien (R7). */
function isOwn(event: DragEvent, edge: LayoutEdge | null): boolean {
  if (edge === null) return false;
  const step = props.flow.steps[movedStep(event, props.projectId, props.path, props.flow.steps)];
  return step !== undefined && (edge.from === step.id || edge.to === step.id);
}

/** Lien dont le « + » est sous le pointeur ; `null` dans le vide. */
function edgeAt(event: DragEvent): LayoutEdge | null {
  const plus = event.target instanceof Element ? event.target.closest("[data-edge]") : null;
  const key = plus?.getAttribute("data-edge");
  return layout.value.edges.find((edge) => edge.key === key) ?? null;
}

/**
 * Survol d'un lien, ou du vide : une nature de la palette ou ce qui peut devenir une étape s'y
 * dépose ; tout autre glisser est refusé, ou laissé à la fenêtre (un fichier).
 */
function onDragOver(event: DragEvent): void {
  const edge = edgeAt(event);
  over.value = null;
  if (dragKind.value === null) {
    if (!stepDrop.accepts(event)) return;
    incoming.value = true;
    if (isOwn(event, edge)) return;
    if (event.dataTransfer) event.dataTransfer.dropEffect = stepDrop.effect(event);
  }
  event.preventDefault();
  over.value = edge?.key ?? null;
}

function onDragLeave(event: DragEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && canvas.value?.contains(next)) return;
  incoming.value = false;
  over.value = null;
}

function onDrop(event: DragEvent): void {
  const edge = edgeAt(event);
  const placement: StepPlacement = edge === null ? { kind: "free" } : placementOf(edge);
  const kind = dragKind.value;
  dragKind.value = null;
  incoming.value = false;
  over.value = null;
  if (kind) {
    add(kind, placement);
    return;
  }
  const source = isOwn(event, edge) || !stepDrop.accepts(event) ? null : stepDrop.dropped(event);
  if (source) emit("receive", source, placement);
}
</script>

<template>
  <div class="diagram">
    <div class="palette" role="group" aria-label="Palette des natures d'étape">
      <button
        v-for="{ entry, label: name, family } in palette"
        :key="entry"
        type="button"
        class="palette__item"
        draggable="true"
        :aria-label="`Ajouter une étape ${name} à la fin`"
        title="Cliquez pour l'ajouter à la fin, glissez-la sur un lien pour l'insérer, dans le vide pour une étape libre."
        @dragstart="onDragStart($event, entry)"
        @dragend="dragKind = null"
        @click="add(entry, { kind: 'end' })"
      >
        <span
          class="palette__dot"
          aria-hidden="true"
          :style="{ background: familyColor(family) }"
        />{{ name }}
      </button>
      <BaseButton variant="link" @click="navigation.showSteps(projectId)">Catalogue…</BaseButton>
    </div>

    <p v-if="stopped" class="diagram__stopped" role="status">
      <b>✕ Arrêtée{{ stopped.step === null ? "" : ` à « ${stopped.step} »` }}</b>
      <span v-if="stopped.detail" class="diagram__cause">{{ stopped.detail }}</span>
      <BaseButton
        v-if="stopped.id !== null && stopped.id !== selected"
        variant="link"
        @click="emit('select', stopped.id)"
        >Voir l'étape</BaseButton
      >
    </p>

    <div class="diagram__view">
      <div
        ref="canvas"
        class="canvas"
        @wheel="onWheel"
        @dragover="onDragOver"
        @dragleave="onDragLeave"
        @drop.prevent="onDrop"
      >
        <!-- Sa taille à l'écran, zoom compris : ce qui défile n'est ni plus grand, ni plus petit. -->
        <div
          class="canvas__space"
          :style="{ width: `${layout.width * zoom}px`, height: `${layout.height * zoom}px` }"
        >
          <div
            class="board"
            :style="{
              width: `${layout.width}px`,
              height: `${layout.height}px`,
              transform: `scale(${zoom})`,
            }"
          >
            <svg
              class="links"
              :width="layout.width"
              :height="layout.height"
              aria-hidden="true"
              focusable="false"
            >
              <g
                v-for="edge in layout.edges"
                :key="edge.key"
                class="links__path"
                :class="[
                  `links__path--${edgeState(edge)}`,
                  { 'links__path--over': over === edge.key || inserting?.key === edge.key },
                ]"
              >
                <path :d="edgePath(edge)" />
                <circle
                  :cx="edge.points.at(-1)?.[0]"
                  :cy="edge.points.at(-1)?.[1]"
                  r="3"
                  class="links__end"
                />
              </g>
            </svg>

            <div
              v-for="cap in caps"
              :key="cap.node.id"
              class="cap"
              :class="[`cap--${cap.kind}`, { 'cap--skipped': cap.skipped }]"
              :style="placeOf(cap.node)"
            >
              {{ cap.text }}
            </div>

            <button
              v-for="{ node, step, number, name, nature, color, mark, state } in nodes"
              :key="node.id"
              type="button"
              class="node"
              :class="[state, { 'node--aimed': aimed === node.id }]"
              :style="placeOf(node)"
              :data-step="node.id"
              :aria-current="selected === node.id ? 'true' : undefined"
              @click="emit('select', node.id)"
            >
              <!-- Lu avant sa nature et son résultat, montrés au-dessus. -->
              <span class="visually-hidden">Étape {{ number }} : </span>
              <span v-title-if-cut class="node__name">{{ name }}</span>
              {{ " " }}
              <span class="node__head">
                <span class="node__kind" :style="{ color }">{{ nature }}</span>
                {{ " " }}
                <span v-if="mark" class="node__mark" :class="`node__mark--${mark.tone}`"
                  >{{ mark.text
                  }}<span v-if="markWords(mark)" class="visually-hidden"
                    >, {{ markWords(mark) }}</span
                  ></span
                >
              </span>
              {{ " " }}
              <StepSummary :step="step" :requests="view.steps" :services="services" />
            </button>

            <template v-for="edge in layout.edges" :key="`plus-${edge.key}`">
              <span
                v-if="edge.label !== null"
                class="edge__label"
                :style="{ left: `${edge.tag[0]}px`, top: `${edge.tag[1]}px` }"
                >{{ edge.label }}</span
              >
              <span
                class="edge__values"
                :style="{ left: `${edge.mid[0] + 16}px`, top: `${edge.mid[1]}px` }"
              >
                <span
                  v-for="value in [...edgeValues(edge), ...edgeNames(edge)]"
                  :key="value"
                  v-title-if-cut
                  class="edge__value"
                  :class="{ 'edge__value--played': played }"
                  >{{ value }}</span
                >
              </span>
              <button
                v-if="!edge.back"
                type="button"
                class="edge__plus"
                :class="{
                  'edge__plus--drop': dropping,
                  'edge__plus--over': over === edge.key || inserting?.key === edge.key,
                }"
                :style="{ left: `${edge.mid[0]}px`, top: `${edge.mid[1]}px` }"
                :data-edge="edge.key"
                :aria-label="insertLabel(edge)"
                :title="insertLabel(edge)"
                aria-haspopup="dialog"
                :aria-expanded="inserting?.key === edge.key"
                @mousedown.prevent
                @click.stop="inserting = inserting?.key === edge.key ? null : edge"
              >
                {{ dropping ? "Insérer ici" : "+" }}
              </button>
            </template>
          </div>

          <!-- Hors du schéma réduit : un élément transformé déplacerait ce qui s'ouvre en position
          fixe. -->
          <div
            v-if="inserting"
            class="canvas__anchor"
            :style="{
              left: `${inserting.mid[0] * zoom}px`,
              top: `${inserting.mid[1] * zoom}px`,
            }"
          >
            <StepPicker
              :key="inserting.key"
              :label="insertLabel(inserting)"
              :project="projectId"
              @pick="(kind) => inserting && add(kind, placementOf(inserting))"
              @close="closePicker"
            />
          </div>
        </div>
      </div>

      <div
        class="zoom"
        role="group"
        aria-label="Zoom du schéma"
        title="Ctrl+molette ou pincement sur le schéma"
      >
        <span class="zoom__steps">
          <button
            type="button"
            class="zoom__button"
            aria-label="Réduire"
            @click="setZoom(zoom - 0.1)"
          >
            −
          </button>
          <span class="zoom__value">{{ Math.round(zoom * 100) }} %</span>
          <button
            type="button"
            class="zoom__button"
            aria-label="Agrandir"
            @click="setZoom(zoom + 0.1)"
          >
            +
          </button>
        </span>
        <button type="button" class="zoom__button zoom__fit" @click="fit">Ajuster</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.diagram {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.palette {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 0.3125rem;
  align-items: center;
  padding: 0.5rem 0.625rem;
  border-bottom: 1px solid var(--color-border);
}

.palette__item {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  min-height: var(--control-xs);
  padding: 0 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-small);
  color: var(--color-text);
  background: var(--color-surface);
  cursor: grab;
}

.palette__item:hover {
  background: var(--color-bg);
}

.palette__dot {
  width: 0.4375rem;
  height: 0.4375rem;
  border-radius: var(--radius-sm);
}

.palette__item:focus-visible,
.node:focus-visible,
.edge__plus:focus-visible,
.zoom__button:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.diagram__stopped {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 0 0.75rem;
  align-items: baseline;
  margin: 0;
  padding: 0.375rem 0.75rem;
  border-bottom: 1px solid var(--color-border);
  font-size: var(--text-small);
  color: var(--color-danger);
  background: var(--color-danger-soft);
}

.diagram__cause {
  min-width: 0;
  font-family: var(--font-mono);
  overflow-wrap: anywhere;
}

.diagram__view {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
}

/* Toile pointillée, qui défile avec le schéma ; le bas laisse la dernière fin au-dessus du zoom. */
.canvas {
  flex: 1;
  min-width: 0;
  overflow: auto;
  padding-bottom: 2.5rem;
  background-color: var(--color-bg);
  background-image: radial-gradient(var(--color-border-strong) 1px, transparent 1px);
  background-size: 1.25rem 1.25rem;
  background-attachment: local;
}

.canvas__space {
  position: relative;
  margin: 0 auto;
}

/* La place du « + » : le choix de la nature s'ouvre dessous. */
.canvas__anchor {
  position: absolute;
  width: 1.5rem;
  height: 1.5rem;
  margin: -0.75rem 0 0 -0.75rem;
  pointer-events: none;
}

.canvas__anchor > * {
  pointer-events: auto;
}

.board {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: 0 0;
}

.links {
  position: absolute;
  inset: 0;
  overflow: visible;
}

.links__path {
  fill: none;
  stroke: var(--color-subtle);
  stroke-width: 1.5;
}

.links__end {
  fill: var(--color-subtle);
  stroke: none;
}

.links__path--taken {
  stroke: var(--color-success);
  stroke-width: 2;
}

.links__path--taken .links__end {
  fill: var(--color-success);
}

.links__path--skipped {
  stroke-dasharray: 5 4;
}

/* Lien visé par un glisser, ou dont le « + » est ouvert : le même accent que le trait de la liste. */
.links__path--over {
  stroke: var(--color-accent);
  stroke-width: 2;
  stroke-dasharray: 5 4;
}

.cap {
  position: absolute;
  display: grid;
  box-sizing: border-box;
  place-items: center;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-text);
  background: var(--color-surface);
}

.cap--end {
  color: var(--color-success);
}

.cap--fail {
  color: var(--color-danger);
}

.cap--skipped {
  border-style: dashed;
  color: var(--color-muted);
}

.node {
  position: absolute;
  display: flex;
  box-sizing: border-box;
  flex-direction: column;
  justify-content: center;
  padding: 0.25rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: var(--color-surface);
  cursor: pointer;
}

.node:hover {
  border-color: var(--color-muted);
}

.node--ok {
  border-color: var(--color-success);
}

.node--ko {
  border-color: var(--color-danger);
}

.node--skipped {
  border-style: dashed;
}

.node--skipped .node__name {
  color: var(--color-muted);
}

/* Une valeur glissée sera déposée sur cette étape. */
.node--aimed {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 1px var(--color-accent);
}

.node--selected {
  background: var(--color-accent-soft);
  box-shadow: 0 0 0 2px var(--color-accent);
}

.node__head {
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
  justify-content: space-between;
  font-size: var(--text-small);
  order: -1;
}

.node__kind {
  font-weight: 600;
  color: var(--color-muted);
}

.node__mark {
  overflow: hidden;
  font: 600 var(--text-small) var(--font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node__mark--ok {
  color: var(--color-success);
}

.node__mark--ko {
  color: var(--color-danger);
}

.node__mark--wait {
  font-family: inherit;
  color: var(--color-link);
}

.node__mark--muted {
  font-family: inherit;
  font-weight: 400;
  color: var(--color-muted);
}

.node__name {
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.edge__label {
  position: absolute;
  padding: 0 0.125rem;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
  background: var(--color-bg);
  transform: translate(-50%, -50%);
}

.edge__values {
  position: absolute;
  display: flex;
  gap: 0.25rem;
  transform: translateY(-50%);
}

.edge__value {
  max-width: 11rem;
  overflow: hidden;
  padding: 0 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  font: var(--text-caption) / 1.5 var(--font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
  background: var(--color-surface);
}

.edge__value--played {
  border-color: var(--color-success);
  color: var(--color-success);
}

.edge__plus {
  position: absolute;
  display: grid;
  place-items: center;
  min-width: 1.5rem;
  height: var(--control-xs);
  padding: 0 0.25rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  white-space: nowrap;
  color: var(--color-text);
  background: var(--color-surface);
  opacity: 0;
  transform: translate(-50%, -50%);
  cursor: pointer;
}

.edge__plus:hover,
.edge__plus:focus-visible,
.edge__plus--drop,
.edge__plus--over {
  opacity: 1;
}

.edge__plus--drop {
  padding: 0 0.5rem;
  border-style: dashed;
  color: var(--color-link);
}

.edge__plus--over {
  border-style: solid;
  border-color: var(--color-accent);
  color: var(--color-accent-text);
  background: var(--color-accent);
}

.zoom {
  position: absolute;
  right: 1.125rem;
  bottom: 0.75rem;
  display: flex;
  align-items: center;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

.zoom__button {
  min-width: var(--control-sm);
  min-height: var(--control-sm);
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.zoom__button:hover {
  color: var(--color-text);
  background: var(--color-bg);
}

.zoom__steps {
  display: flex;
  align-items: center;
  border-right: 1px solid var(--color-border);
}

.zoom__fit {
  padding: 0 0.625rem;
}

.zoom__value {
  min-width: 2.75rem;
  font-size: var(--text-small);
  font-variant-numeric: tabular-nums;
  text-align: center;
  color: var(--color-muted);
}
</style>
