<script setup lang="ts">
/**
 * Corps de la réponse (`docs/plan-mvp-a-reponse.md`, écran 5.1-b bis) : format (détecté,
 * modifiable), mise en forme numérotée et colorée par le cœur, aperçu d'un HTML, copier,
 * enregistrer, effacer, et filtre JSONPath dont les valeurs trouvées sont surlignées. Le filtre
 * s'ouvre par l'entonnoir de la barre ou Ctrl+F (étude des parcours, E3, X3).
 *
 * AM32, E4 (4.2-b bis) : un clic sur une valeur propose « + Assertion » (égalité tirée par le
 * cœur) et « Extraire dans une variable », sous un nom proposé et modifiable ; une valeur lue par
 * une extraction de la requête est marquée « → nom ».
 */
import { computed, nextTick, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import ToggleSwitch from "@/components/ui/ToggleSwitch.vue";
import HtmlPreview from "@/components/workbench/HtmlPreview.vue";
import ResponseFilter from "@/components/workbench/ResponseFilter.vue";
import { bodyPathOf } from "@/lib/sent";
import { useInterfaceStore } from "@/stores/interface";
import { useResponseStore } from "@/stores/response";
import { useWorkbenchStore } from "@/stores/workbench";
import type { BodyToken, FilterMatch, ResponseFormat } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();

const store = useResponseStore();
const shortcuts = useInterfaceStore();
const workbench = useWorkbenchStore();
const received = computed(() => workbench.editors[props.editorKey]?.outcome?.response ?? null);
const view = computed(() => store.views[props.editorKey] ?? null);
const rendered = computed(() => view.value?.rendered ?? null);
const format = computed(() => rendered.value?.format ?? "text");
const filter = ref<{ focus: () => void } | null>(null);
const code = ref<HTMLElement | null>(null);
const root = ref<HTMLElement | null>(null);

const FORMATS: { id: ResponseFormat; label: string }[] = [
  { id: "json", label: "JSON" },
  { id: "xml", label: "XML" },
  { id: "html", label: "HTML" },
  { id: "text", label: "Texte brut" },
];
const detectedLabel = computed(
  () => FORMATS.find((f) => f.id === rendered.value?.detected)?.label ?? "",
);

// Nouvelle réponse (ou autre requête) : mise en forme, et filtre relancé sur le nouveau corps.
watch(
  [() => props.editorKey, received],
  ([key]) => {
    store.view(key);
    void store.render(key);
    if (store.views[key]?.expression) void store.runFilter(key);
  },
  { immediate: true },
);

/** Filtre JSONPath ouvert : par l'entonnoir, Ctrl+F, ou parce qu'une expression est saisie. */
const filterOpen = computed(
  () => (view.value?.filterOpen ?? false) || (view.value?.expression ?? "") !== "",
);
/** Le filtre ne lit qu'un corps JSON (ou une expression déjà saisie). */
const filterable = computed(() => format.value === "json" || (view.value?.expression ?? "") !== "");
const funnel = ref<HTMLButtonElement | null>(null);

async function openFilter(): Promise<void> {
  store.view(props.editorKey).filterOpen = true;
  await nextTick();
  filter.value?.focus();
}

function toggleFilter(): void {
  if (filterOpen.value) store.setFilterOpen(props.editorKey, false);
  else void openFilter();
}

function onFilterClosed(): void {
  funnel.value?.focus();
}

const preview = computed({
  get: () => view.value?.preview ?? false,
  set: (on: boolean) => void store.setPreview(props.editorKey, on),
});

function onFormat(event: Event): void {
  void store.setFormat(
    props.editorKey,
    (event.target as HTMLSelectElement).value as ResponseFormat,
  );
}

// --- Surlignage des correspondances (affichage seulement) ------------------------------------

const matched = computed(
  () => new Set(view.value?.result?.matches.map((m) => m.path) ?? ([] as string[])),
);
const currentPath = computed(() => store.currentMatch(props.editorKey)?.path ?? null);

/** Le chemin et ses ancêtres (`$.a[0].b` → `$`, `$.a`, `$.a[0]`, `$.a[0].b`), hors guillemets. */
function* lineage(path: string): Generator<string> {
  let quoted = false;
  for (let i = 1; i < path.length; i++) {
    const c = path[i];
    if (c === "'" && path[i - 1] !== "\\") quoted = !quoted;
    if (!quoted && (c === "." || c === "[")) yield path.slice(0, i);
  }
  yield path;
}

function markOf(token: BodyToken): "" | "tok--match" | "tok--match tok--current" {
  if (token.path === undefined || matched.value.size === 0) return "";
  let found = false;
  for (const path of lineage(token.path)) {
    if (path === currentPath.value) return "tok--match tok--current";
    if (matched.value.has(path)) found = true;
  }
  return found ? "tok--match" : "";
}

watch(currentPath, async (path) => {
  if (path === null) return;
  await nextTick();
  code.value?.querySelector(".tok--current")?.scrollIntoView({ block: "nearest" });
});

// --- Assertion ou extraction depuis une valeur (AM32, E4) ------------------------------

const pickIds = { name: useId() };
const VALUE_KINDS = new Set(["string", "number", "literal"]);

/** Valeur qui peut être extraite : une valeur JSON (pas une clé ni une ponctuation). */
const extractable = (token: BodyToken): boolean =>
  token.path !== undefined && VALUE_KINDS.has(token.kind);

/** Nom de la variable qui lit chaque valeur du corps, par chemin canonique. */
const extractedAt = computed(() => {
  const names = new Map<string, string>();
  for (const extraction of workbench.editors[props.editorKey]?.draft?.extractions ?? []) {
    const path = bodyPathOf(extraction.source);
    if (path !== null && extraction.enabled) names.set(path, extraction.name);
  }
  return names;
});

/** Variable qui lit la valeur `token`, s'il y en a une. */
function extractedName(token: BodyToken): string | null {
  return extractable(token) && token.path !== undefined
    ? (extractedAt.value.get(token.path) ?? null)
    : null;
}

/**
 * Valeur cliquée et place de la proposition, dans le repère du corps ; la correspondance lue par
 * le cœur (son assertion d'égalité) et le nom proposé pour l'extraire.
 */
const picked = ref<{
  path: string;
  left: number;
  top: number;
  match: FilterMatch | null;
  name: string;
} | null>(null);
const pickAction = ref<HTMLButtonElement | null>(null);
const pickBox = ref<HTMLElement | null>(null);

/** Opérateurs que le cœur tire d'une valeur (R6 du lot A). */
const PICK_LABELS: Partial<Record<string, string>> = {
  equals: "égal à",
  isNull: "est null",
  length: "a pour longueur",
  exists: "existe",
};

/** « égal à « cus_31 » » : l'assertion que « + Assertion » ajoutera. */
const pickedAssertion = computed(() => {
  const assertion = picked.value?.match?.assertion;
  if (!assertion) return null;
  const value =
    assertion.value === null || assertion.value === undefined
      ? ""
      : ` « ${String(assertion.value)} »`;
  return `${PICK_LABELS[assertion.operator] ?? assertion.operator}${value}`;
});

async function onCodeClick(event: MouseEvent): Promise<void> {
  const target =
    event.target instanceof Element ? event.target.closest<HTMLElement>("[data-path]") : null;
  const frame = root.value?.getBoundingClientRect();
  if (!target || !frame) {
    picked.value = null;
    return;
  }
  const box = target.getBoundingClientRect();
  const path = target.dataset.path ?? "";
  picked.value = {
    path,
    left: box.left - frame.left,
    top: box.bottom - frame.top,
    match: null,
    name: "",
  };
  const match = await store.matchAt(props.editorKey, path).catch(() => null);
  if (picked.value.path !== path) return;
  const source = match?.assertion?.target;
  picked.value = {
    ...picked.value,
    match,
    name: source === undefined ? "" : (workbench.extractionName(props.editorKey, source) ?? ""),
  };
  await nextTick();
  // La proposition reste dans le corps : décalée vers la gauche si elle déborde à droite.
  const width = pickBox.value?.offsetWidth ?? 0;
  const room = (root.value?.clientWidth ?? 0) - width - 8;
  if (picked.value.left > room) picked.value.left = Math.max(room, 0);
  pickAction.value?.focus();
}

/** « + Assertion » : l'égalité sur la valeur cliquée rejoint les assertions de la requête. */
function assertPicked(): void {
  const match = picked.value?.match;
  picked.value = null;
  if (match) store.addAssertion(props.editorKey, match);
  code.value?.focus();
}

function extractPicked(): void {
  const current = picked.value;
  picked.value = null;
  if (current?.match) store.addExtraction(props.editorKey, current.match, current.name);
  code.value?.focus();
}

function closePick(): void {
  picked.value = null;
  code.value?.focus();
}

/** La proposition se ferme quand le focus la quitte. */
function onPickFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget;
  const menu = event.currentTarget;
  if (menu instanceof HTMLElement && next instanceof Node && menu.contains(next)) return;
  picked.value = null;
}

/** Ctrl+F par défaut (Cmd+F) dans le corps : ouvre le filtre (1.6-f bis). */
function onKeydown(event: KeyboardEvent): void {
  if (shortcuts.matches(event, "filterResponse") && filterable.value) {
    event.preventDefault();
    void openFilter();
  }
}
</script>

<template>
  <div ref="root" class="body" @keydown="onKeydown">
    <div class="body__bar">
      <select
        class="body__format"
        aria-label="Format du corps"
        :title="detectedLabel ? `Détecté : ${detectedLabel}` : undefined"
        :value="format"
        :disabled="!received"
        @change="onFormat"
      >
        <option v-for="f in FORMATS" :key="f.id" :value="f.id">{{ f.label }}</option>
      </select>
      <ToggleSwitch
        v-model="preview"
        :disabled="format !== 'html'"
        :title="format === 'html' ? undefined : 'L\'aperçu rend un corps HTML'"
      >
        Aperçu
      </ToggleSwitch>
      <span class="body__spacer" />
      <button
        v-if="view && !preview"
        type="button"
        class="body__tool"
        :class="{ 'body__tool--on': view.wrap }"
        aria-label="Retour à la ligne automatique"
        title="Retour à la ligne automatique"
        :aria-pressed="view.wrap"
        @click="view.wrap = !view.wrap"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 3.5h12M2 7.5h9.5a2.5 2.5 0 1 1 0 5H8m2-2-2 2 2 2M2 12.5h2.5" />
        </svg>
      </button>
      <button
        ref="funnel"
        type="button"
        class="body__tool"
        :class="{ 'body__tool--on': filterOpen }"
        aria-label="Filtrer en JSONPath"
        :title="
          filterable ? 'Filtrer en JSONPath (Ctrl+F)' : 'Le filtre JSONPath lit un corps JSON'
        "
        :aria-pressed="filterOpen"
        aria-keyshortcuts="Control+F"
        :disabled="!received || !filterable"
        @click="toggleFilter"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2.5 3h11l-4.3 5.2v4.3l-2.4 1V8.2L2.5 3Z" />
        </svg>
      </button>
      <button
        type="button"
        class="body__tool"
        aria-label="Copier le corps"
        title="Copier le corps"
        :disabled="!received"
        @click="store.copy(editorKey)"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M5.5 5.5h7v8h-7z" />
          <path d="M3.5 10.5v-8h7" />
        </svg>
      </button>
      <button
        type="button"
        class="body__tool"
        aria-label="Enregistrer le corps dans un fichier…"
        title="Enregistrer le corps dans un fichier…"
        :disabled="!received"
        @click="store.save(editorKey)"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 2.5v8M4.8 7.5 8 10.7l3.2-3.2" />
          <path d="M2.8 11.5v2h10.4v-2" />
        </svg>
      </button>
      <button
        type="button"
        class="body__tool"
        aria-label="Effacer la réponse"
        title="Effacer la réponse"
        :disabled="!received"
        @click="store.clear(editorKey)"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 4.5h10M6.3 4.5V2.8h3.4v1.7" />
          <path d="M4.3 4.5l.6 8.7h6.2l.6-8.7" />
        </svg>
      </button>
    </div>
    <ResponseFilter
      v-if="filterOpen && filterable"
      ref="filter"
      :editor-key="editorKey"
      @close="onFilterClosed"
    />
    <p v-if="received?.truncated" class="body__notice">
      Le corps dépasse 5 Mo : seul le début est affiché, copié ou enregistré.
    </p>
    <p v-if="rendered?.notice" class="body__notice">{{ rendered.notice }}</p>
    <p v-if="rendered && rendered.lines.length === 0" class="body__empty">Réponse sans corps.</p>
    <HtmlPreview v-else-if="preview && view?.nodes" :nodes="view.nodes" class="body__view" />
    <!-- Contenu de l'onglet « Corps » (ResponsePanel), focalisable pour défiler au clavier. -->
    <div
      v-else
      ref="code"
      class="body__view code"
      :class="{ 'code--wrap': view?.wrap }"
      :style="{ '--line-number-width': String(rendered?.lines.length ?? 0).length + 'ch' }"
      role="tabpanel"
      aria-label="Corps de la réponse"
      tabindex="0"
      @click="onCodeClick"
      @scroll="picked = null"
    >
      <div v-for="(line, index) in rendered?.lines ?? []" :key="index" class="code__line">
        <span class="code__number" aria-hidden="true">{{ index + 1 }}</span>
        <span class="code__text"
          ><template v-for="(token, t) in line" :key="t"
            ><span
              :class="[
                'tok--' + token.kind,
                markOf(token),
                {
                  'tok--pickable': extractable(token),
                  'tok--picked':
                    picked !== null && extractable(token) && token.path === picked.path,
                },
              ]"
              :data-path="extractable(token) ? token.path : undefined"
              >{{ token.text }}</span
            ><span v-if="extractedName(token)" class="tok__extracted"
              >→ {{ extractedName(token) }}</span
            ></template
          ></span
        >
      </div>
    </div>
    <div
      v-if="picked"
      ref="pickBox"
      class="body__pick"
      role="dialog"
      aria-label="Valeur du corps"
      :style="{ left: `${picked.left}px`, top: `${picked.top}px` }"
      @keydown.esc.stop="closePick"
      @focusout="onPickFocusOut"
    >
      <button
        ref="pickAction"
        type="button"
        class="body__pick-item"
        :disabled="!picked.match?.assertion"
        :title="
          picked.match && !picked.match.assertion
            ? 'Ce chemin ne s\'écrit pas en notation pointée : il ne peut pas devenir une assertion.'
            : undefined
        "
        @click="assertPicked"
      >
        + Assertion
        <span v-if="pickedAssertion" class="body__pick-hint">· {{ pickedAssertion }}</span>
      </button>
      <form class="body__pick-extract" @submit.prevent="extractPicked">
        <label :for="pickIds.name" class="body__pick-label">Extraire dans une variable</label>
        <span class="body__pick-row">
          <input
            :id="pickIds.name"
            v-model="picked.name"
            class="body__pick-name"
            autocomplete="off"
            spellcheck="false"
            :disabled="!picked.match?.assertion"
          />
          <BaseButton
            type="submit"
            :disabled="!picked.match?.assertion || picked.name.trim() === ''"
          >
            Extraire
          </BaseButton>
        </span>
      </form>
    </div>
  </div>
</template>

<style scoped>
.body {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

.body__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  padding: 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.body__format {
  /* Largeur du format choisi, là où le moteur le permet (Chromium). */
  field-sizing: content;
  min-height: var(--control-sm);
  font-family: var(--font-mono);
  font-weight: 600;
}

.body__bar .toggle {
  margin-left: 0.25rem;
  gap: 0.375rem;
}

.body__spacer {
  flex: 1;
}

.body__tool {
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

.body__tool svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* Le filtre et le retour à la ligne gardent un état visible. */
.body__tool--on {
  color: var(--color-link);
  background-color: var(--color-accent-soft);
}

.body__tool:hover:not(:disabled) {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.body__tool:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.body__tool:focus-visible,
.code:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.body__notice {
  margin: 0;
  padding: 0.375rem 0.75rem;
  border-bottom: 1px solid var(--color-border);
  font-size: var(--text-small);
  color: var(--color-muted);
}

.body__view {
  max-height: 28rem;
}

/* Une valeur se clique pour être extraite (AM32). */
.tok--pickable {
  cursor: pointer;
}

.tok--pickable:hover {
  text-decoration: underline dotted;
}

.tok__extracted {
  margin-left: 0.5rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-link);
  background: var(--color-accent-soft);
}

.body__pick {
  position: absolute;
  z-index: 3;
  padding: 0.25rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--popover-bg, var(--color-surface));
  backdrop-filter: var(--popover-filter, none);
  box-shadow: var(--shadow-popover);
}

.body__pick-item {
  display: block;
  width: 100%;
  min-height: var(--control-sm);
  padding: 0.375rem 0.625rem;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  font: inherit;
  text-align: left;
  color: var(--color-text);
  cursor: pointer;
}

.body__pick-item:hover:not(:disabled) {
  background-color: var(--color-accent-soft);
}

.body__pick-item:disabled {
  color: var(--color-subtle);
  cursor: not-allowed;
}

.body__pick-hint {
  font-family: var(--font-mono);
  font-size: var(--text-small);
  color: var(--color-muted);
}

/* « Extraire dans une variable » : un nom proposé, modifiable, sous un trait (4.2-b bis). */
.body__pick-extract {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin-top: 0.25rem;
  padding: 0.5rem 0.625rem 0.375rem;
  border-top: 1px solid var(--color-border);
}

.body__pick-label {
  font-size: var(--text-body);
}

.body__pick-row {
  display: flex;
  gap: 0.375rem;
}

.body__pick-name {
  min-width: 0;
  width: 11rem;
  min-height: var(--control-md);
  box-sizing: border-box;
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: var(--text-body) var(--font-mono);
  color: var(--color-text);
  background: var(--color-surface);
}

.body__pick-name:focus-visible {
  border-color: var(--color-accent);
  outline: 2px solid var(--color-focus);
  outline-offset: -1px;
}

.body__pick-item:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.code {
  padding: 0.75rem 0;
  overflow: auto;
  font: var(--editor-font-size) / 1.55 var(--editor-font);
  color: var(--color-text);
}

.body__empty {
  margin: 0;
  padding: 0.75rem;
  color: var(--color-muted);
}

.code__line {
  display: flex;
  min-width: max-content;
}

.code__number {
  flex: none;
  min-width: max(2ch, var(--line-number-width));
  padding: 0 0.75rem;
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--color-subtle);
  user-select: none;
}

.code__text {
  padding-right: 0.75rem;
  white-space: pre;
}

.code--wrap .code__line {
  min-width: 0;
}

.code--wrap .code__text {
  min-width: 0;
  padding-left: 4ch;
  text-indent: -4ch;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.tok--string,
.tok--attrValue {
  color: var(--color-code-string);
}

.tok--number {
  color: var(--color-code-number);
}

.tok--literal {
  color: var(--color-code-keyword);
}

.tok--tag {
  color: var(--color-code-tag);
}

.tok--attr {
  color: var(--color-code-attr);
}

.tok--punct,
.tok--comment {
  color: var(--color-muted);
}

.tok--comment {
  font-style: italic;
}

.tok--match {
  border-radius: var(--radius-sm);
  background-color: var(--color-match);
}

.tok--current {
  outline: 1px solid var(--color-accent);
}

/* Valeur dont la proposition est ouverte (4.2-b bis). */
.tok--picked {
  border-radius: var(--radius-sm);
  outline: 1px solid var(--color-accent);
  background-color: var(--color-match);
}
</style>
