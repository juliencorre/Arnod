<script setup lang="ts">
/**
 * Réponse reçue (docs/plan-requete-allegee.md, R6, RA7 ; écrans 5.1-b, 5.1-b bis, 4.5-c), de haut
 * en bas :
 *
 * - l'environnement de l'envoi, seulement s'il n'est plus l'environnement actif ;
 * - les assertions en échec, une bande chacune : ce qui était attendu, ce qui a été reçu ; un clic
 *   ouvre l'onglet « Assertions » ;
 * - « Corps » ou « En-têtes » (« Aperçu » pour du HTML, « Messages » pour une connexion WebSocket) ;
 *   à droite, filtrer et copier, puis « ⋯ » : format, retour à la ligne, enregistrer, effacer.
 *
 * Une valeur du corps ou d'un en-tête se clique et se glisse là où elle sert
 * (docs/plan-test-une-page.md, PT8 à PT10).
 */
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import BaseMenu from "@/components/ui/BaseMenu.vue";
import FactsList from "@/components/ui/FactsList.vue";
import type { Box, MenuItem } from "@/components/ui/menu";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import ResponseBody from "@/components/workbench/ResponseBody.vue";
import ValueMenu from "@/components/workbench/ValueMenu.vue";
import WebsocketMessages from "@/components/workbench/WebsocketMessages.vue";
import { useGuard } from "@/composables/useGuard";
import { checkText, headerMatch, receivedText } from "@/lib/assertions";
import { countLabel } from "@/lib/format";
import { formatCombo } from "@/lib/shortcuts";
import { startValueDrag } from "@/lib/valueDrag";
import { useInterfaceStore } from "@/stores/interface";
import { useResponseStore, type ResponsePart } from "@/stores/response";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ResponseFormat } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();
const emit = defineEmits<{ assertions: [] }>();

const workbench = useWorkbenchStore();
const response = useResponseStore();
const shortcuts = useInterfaceStore();
const guard = useGuard();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const outcome = computed(() => editor.value?.outcome ?? null);
const headers = computed(() => outcome.value?.response.headers ?? []);
const transcript = computed(() => outcome.value?.response.websocket ?? null);
const view = computed(() => response.views[props.editorKey] ?? null);

// Nouvelle réponse (ou autre requête) : mise en forme, et filtre relancé sur le nouveau corps,
// quelle que soit la partie montrée ; le fil d'une connexion WebSocket n'a pas de corps.
watch(
  [() => props.editorKey, () => outcome.value?.response ?? null],
  ([key, received]) => {
    if (received === null || received.websocket) return;
    const { expression } = response.view(key);
    void response.render(key);
    if (expression !== "") void response.runFilter(key);
  },
  { immediate: true },
);

/** Environnement de l'envoi, écrit seulement s'il n'est pas l'environnement actif (X2). */
const sentEnvironment = computed(() => {
  const sentIn = outcome.value?.sent?.environment ?? null;
  if (!editor.value || sentIn === null) return null;
  return sentIn === workbench.activeEnvironment(editor.value.projectId) ? null : sentIn;
});

// --- Assertions en échec (R6) ----------------------------------------------------------

/** Au-delà, une ligne dit combien il en reste : la réponse garde sa place. */
const MAX_BANDS = 3;

const failures = computed(() => {
  const request = workbench.sentRequest(props.editorKey);
  return (outcome.value?.assertions ?? [])
    .filter((check) => !check.passed && !check.ignored)
    .map((check) => {
      const text = checkText(check, request);
      return { id: check.id, text, received: receivedText(check, text) };
    });
});
const bands = computed(() => failures.value.slice(0, MAX_BANDS));
const others = computed(() => failures.value.length - bands.value.length);

// --- Corps, en-têtes, aperçu -----------------------------------------------------------

const format = computed(() => view.value?.rendered?.format ?? "text");
const hasBody = computed(() => (view.value?.rendered?.lines.length ?? 0) > 0);

const parts = computed<{ id: ResponsePart; label: string; count?: number }[]>(() => [
  transcript.value
    ? { id: "body", label: "Messages", count: transcript.value.messages.length }
    : { id: "body", label: "Corps" },
  { id: "headers", label: "En-têtes", count: headers.value.length },
  ...(format.value === "html" && !transcript.value
    ? [{ id: "preview" as const, label: "Aperçu" }]
    : []),
]);
const part = computed<ResponsePart>({
  get: () => view.value?.part ?? "body",
  set: (next) => {
    guard(() => response.setPart(props.editorKey, next));
  },
});

/** Lot H (3.4-g) : la réponse pose un cookie, gardé pour l'environnement. */
const setsCookie = computed(() => headers.value.some(([n]) => n.toLowerCase() === "set-cookie"));

/** Le cœur lit le premier en-tête de ce nom (`headers.Nom`) : lui seul se clique et se glisse. */
function isFirst(index: number): boolean {
  const names = headers.value.map(([name]) => name.toLowerCase());
  return names.indexOf(names[index] ?? "") === index;
}

function headerValue(name: string, text: string) {
  return {
    editorKey: props.editorKey,
    source: `headers.${name}`,
    text,
    match: () => Promise.resolve(headerMatch(name, text)),
  };
}

/** Valeur d'en-tête cliquée ; `button` reprend le focus. */
const picked = ref<{
  value: ReturnType<typeof headerValue>;
  anchor: Box;
  button: HTMLElement;
} | null>(null);

function onHeaderClick(event: MouseEvent, name: string, text: string): void {
  const button = event.currentTarget as HTMLElement;
  picked.value = {
    value: headerValue(name, text),
    anchor: button.getBoundingClientRect(),
    button,
  };
}

function closePicked(back: boolean): void {
  const button = picked.value?.button;
  picked.value = null;
  if (back) button?.focus();
}

function onHeaderDragStart(event: DragEvent, header: string, text: string): void {
  picked.value = null;
  const value = headerValue(header, text);
  const name = workbench.extractionName(value.editorKey, value.source);
  if (name !== null) startValueDrag(event, { ...value, name });
}

// --- Filtre JSONPath (E3, X3) ------------------------------------------------------------

/** Le filtre ne lit qu'un corps JSON (ou une expression déjà saisie). */
const filterable = computed(
  () =>
    !transcript.value && (format.value === "json" || (view.value?.expression ?? "").trim() !== ""),
);
/** Ouvert par l'entonnoir, par Ctrl+F, ou parce qu'une expression est saisie. */
const filterOpen = computed(
  () => (view.value?.filterOpen ?? false) || (view.value?.expression ?? "") !== "",
);
const filterKeys = computed(() => shortcuts.keysOf("filterResponse").map(formatCombo)[0]);
const body = useTemplateRef<InstanceType<typeof ResponseBody>>("body");
const funnel = ref<HTMLButtonElement | null>(null);

async function openFilter(): Promise<void> {
  if (part.value !== "body") await response.setPart(props.editorKey, "body");
  response.view(props.editorKey).filterOpen = true;
  await nextTick();
  body.value?.focusFilter();
}

function toggleFilter(): void {
  if (filterOpen.value) response.setFilterOpen(props.editorKey, false);
  else guard(openFilter);
}

/** Ctrl+F par défaut (Cmd+F) dans la réponse : ouvre le filtre (1.6-f bis). */
function onKeydown(event: KeyboardEvent): void {
  if (!shortcuts.matches(event, "filterResponse") || !filterable.value) return;
  event.preventDefault();
  guard(openFilter);
}

// --- « ⋯ » -------------------------------------------------------------------------------

const FORMATS: { id: ResponseFormat; label: string }[] = [
  { id: "json", label: "JSON" },
  { id: "xml", label: "XML" },
  { id: "html", label: "HTML" },
  { id: "text", label: "Texte brut" },
];

const items = computed<MenuItem[]>(() => [
  ...(part.value === "headers"
    ? []
    : [
        ...FORMATS.map((f) => ({
          id: f.id,
          label: f.label,
          detail: f.id === view.value?.rendered?.detected ? "détecté" : undefined,
          checked: f.id === format.value,
          radio: true,
        })),
        {
          id: "wrap",
          label: "Retour à la ligne",
          checked: view.value?.wrap ?? true,
          disabled: part.value === "preview",
          separatorBefore: true,
        },
      ]),
  {
    id: "save",
    label: "Enregistrer le corps dans un fichier…",
    disabled: !hasBody.value,
    separatorBefore: part.value !== "headers",
  },
  { id: "clear", label: "Effacer la réponse" },
]);

function onAction(id: string): void {
  const key = props.editorKey;
  const chosen = FORMATS.find((f) => f.id === id);
  if (chosen) guard(() => response.setFormat(key, chosen.id));
  else if (id === "wrap") response.view(key).wrap = !response.view(key).wrap;
  else if (id === "save") guard(() => response.save(key));
  else if (id === "clear") guard(() => response.clear(key));
}
</script>

<template>
  <div class="received" @keydown="onKeydown">
    <p v-if="sentEnvironment" class="received__sent">
      Envoyée dans <strong class="received__env">{{ sentEnvironment }}</strong>
    </p>
    <ul v-if="bands.length > 0" class="received__failures" aria-label="Assertions en échec">
      <li v-for="failed in bands" :key="failed.id">
        <button
          type="button"
          class="received__failure"
          title="Voir les assertions"
          @click="emit('assertions')"
        >
          <span aria-hidden="true">✕</span>
          <span class="received__expected"
            ><code v-if="failed.text.kind !== 'contract'">{{ failed.text.label }}</code
            ><template v-else>{{ failed.text.label }}</template> {{ failed.text.operator }}
            {{ failed.text.value }}</span
          >
          <span class="received__got">{{ failed.received }}</span>
        </button>
      </li>
      <li v-if="others > 0">
        <button type="button" class="received__others" @click="emit('assertions')">
          Voir {{ countLabel(others, "autre échec", "autres échecs") }}
        </button>
      </li>
    </ul>
    <div class="received__bar">
      <SegmentedControl v-model="part" label="Partie de la réponse" :options="parts" />
      <span v-if="!transcript" class="received__tools">
        <button
          v-if="filterable && part === 'body'"
          ref="funnel"
          type="button"
          class="received__tool"
          :class="{ 'received__tool--on': filterOpen }"
          aria-label="Filtrer en JSONPath"
          :title="filterKeys ? `Filtrer en JSONPath (${filterKeys})` : 'Filtrer en JSONPath'"
          :aria-pressed="filterOpen"
          @click="toggleFilter"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2.5 3h11l-4.3 5.2v4.3l-2.4 1V8.2L2.5 3Z" />
          </svg>
        </button>
        <button
          v-if="hasBody && part !== 'headers'"
          type="button"
          class="received__tool"
          aria-label="Copier le corps"
          title="Copier le corps"
          @click="response.copy(editorKey)"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M5.5 5.5h7v8h-7z" />
            <path d="M3.5 10.5v-8h7" />
          </svg>
        </button>
        <BaseMenu :items="items" label="Actions sur la réponse" align="end" @select="onAction">
          <template #trigger="{ attrs }">
            <button
              v-bind="attrs"
              type="button"
              class="received__tool received__more"
              aria-label="Plus d'actions sur la réponse"
              title="Plus d'actions sur la réponse"
            >
              ⋯
            </button>
          </template>
        </BaseMenu>
      </span>
    </div>
    <template v-if="part === 'headers'">
      <FactsList class="received__headers" :facts="headers">
        <template #value="{ fact, index }">
          <button
            v-if="isFirst(index)"
            type="button"
            class="received__value"
            draggable="true"
            aria-haspopup="dialog"
            @click="onHeaderClick($event, fact.name, fact.value)"
            @dragstart="onHeaderDragStart($event, fact.name, fact.value)"
          >
            {{ fact.value }}
          </button>
          <template v-else>{{ fact.value }}</template>
        </template>
        <!-- Lot H (3.4-g) : le cookie reçu est gardé pour l'environnement. -->
        <template #default="{ fact }">
          <span v-if="fact.name.toLowerCase() === 'set-cookie'" class="received__kept">gardé</span>
        </template>
      </FactsList>
      <ValueMenu
        v-if="picked"
        :key="picked.value.source"
        :value="picked.value"
        :anchor="picked.anchor"
        @close="closePicked"
      />
      <p v-if="setsCookie" class="received__note">
        Les cookies reçus rejoignent ceux de l'environnement : ils seront renvoyés aux requêtes
        suivantes vers ce domaine.
      </p>
    </template>
    <WebsocketMessages v-else-if="transcript" :editor-key="editorKey" />
    <ResponseBody
      v-else
      ref="body"
      :editor-key="editorKey"
      :filtering="filterOpen && filterable && part === 'body'"
      @filter-closed="funnel?.focus()"
    />
  </div>
</template>

<style scoped>
.received {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 0.625rem;
  min-width: 0;
  min-height: 0;
}

.received > * {
  flex: none;
}

.received__sent,
.received__note {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.received__env {
  font-weight: 600;
  color: var(--color-text);
}

.received__failures {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* « ✕ headers.Location existe … en-tête absent de la réponse » (5.1-b). */
.received__failure {
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
  box-sizing: border-box;
  width: 100%;
  min-height: 2rem;
  padding: 0.375rem 0.625rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body);
  text-align: left;
  color: var(--color-danger);
  background: var(--color-danger-soft);
  cursor: pointer;
}

.received__expected {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  font-weight: 600;
}

.received__expected code {
  font-family: var(--font-mono);
}

.received__got {
  flex: 0 1 auto;
  max-width: 60%;
  overflow-wrap: anywhere;
  font-size: var(--text-small);
  text-align: right;
}

.received__failure:hover .received__expected {
  text-decoration: underline;
}

.received__others {
  min-height: 1.5rem;
  padding: 0 0.625rem;
  border: 0;
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.received__others:hover {
  text-decoration: underline;
}

.received__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  min-height: var(--control-sm);
}

.received__tools {
  display: flex;
  gap: 0.125rem;
}

.received__tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--control-sm);
  height: var(--control-sm);
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.received__tool svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.received__more {
  font: inherit;
  font-size: var(--text-body-large);
  line-height: 1;
}

/* Le filtre ouvert garde un état visible. */
.received__tool--on {
  color: var(--color-link);
  background-color: var(--color-accent-soft);
}

.received__tool:is(:hover, [aria-expanded="true"]) {
  color: var(--color-text);
  background-color: var(--color-chip);
}

/* Un texte qui se clique et se glisse : 24 px de haut, sans écarter les lignes. */
.received__value {
  min-height: 1.5rem;
  margin: -0.25rem 0;
  padding: 0;
  border: 0;
  overflow-wrap: anywhere;
  font: inherit;
  text-align: left;
  color: inherit;
  background: none;
  cursor: pointer;
}

.received__value:hover {
  text-decoration: underline dotted;
}

.received__kept {
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  color: var(--color-link);
  background: var(--color-accent-soft);
}

:is(.received__failure, .received__others, .received__tool, .received__value):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}
</style>
