<script setup lang="ts">
/**
 * Corps de la réponse (`docs/plan-mvp-a-reponse.md`, `docs/plan-requete-allegee.md`, RA7 ; écran
 * 5.1-b bis) : mise en forme numérotée et colorée par le cœur, sans cadre, aperçu d'un HTML, et
 * filtre JSONPath dont les valeurs trouvées sont surlignées. La barre au-dessus (copier, format…)
 * est dans `ReceivedResponse`, qui ouvre et ferme le filtre (`filtering`).
 *
 * AM32, E4 (4.2-b bis) : un clic sur une valeur propose « + Assertion » (égalité tirée par le
 * cœur) et « Extraire dans une variable », sous un nom proposé et modifiable ; une valeur lue par
 * une extraction de la requête est marquée « → nom ».
 */
import { computed, nextTick, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import HtmlPreview from "@/components/workbench/HtmlPreview.vue";
import ResponseFilter from "@/components/workbench/ResponseFilter.vue";
import { operatorLabel } from "@/lib/assertions";
import { bodyPathOf } from "@/lib/sent";
import { useResponseStore } from "@/stores/response";
import { useWorkbenchStore } from "@/stores/workbench";
import type { BodyToken, FilterMatch } from "@/types/ipc";

const props = defineProps<{
  editorKey: string;
  /** Le filtre JSONPath est ouvert, au-dessus du corps. */
  filtering: boolean;
}>();
/** `filterClosed` : fermé depuis son champ ; le focus revient à l'entonnoir. */
const emit = defineEmits<{ filterClosed: [] }>();

const store = useResponseStore();
const workbench = useWorkbenchStore();
const received = computed(() => workbench.editors[props.editorKey]?.outcome?.response ?? null);
const view = computed(() => store.views[props.editorKey] ?? null);
const rendered = computed(() => view.value?.rendered ?? null);
const preview = computed(() => view.value?.part === "preview");
const filter = ref<{ focus: () => void } | null>(null);
const code = ref<HTMLElement | null>(null);
const root = ref<HTMLElement | null>(null);

defineExpose({
  /** Place le focus dans le champ du filtre, une fois ouvert. */
  focusFilter: () => {
    filter.value?.focus();
  },
});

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

/** « égal à « cus_31 » » : l'assertion que « + Assertion » ajoutera. */
const pickedAssertion = computed(() => {
  const assertion = picked.value?.match?.assertion;
  if (!assertion) return null;
  const value =
    assertion.value === null || assertion.value === undefined
      ? ""
      : ` « ${String(assertion.value)} »`;
  return `${operatorLabel(assertion.operator)}${value}`;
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
  placePick(box, frame);
  pickAction.value?.focus();
}

/**
 * La proposition reste dans le corps : décalée vers la gauche si elle déborde à droite, au-dessus
 * de la valeur quand la place manque dessous et qu'il y en a plus dessus.
 */
function placePick(value: DOMRect, frame: DOMRect): void {
  const current = picked.value;
  const size = pickBox.value;
  if (!current || !size) return;
  current.left = Math.max(Math.min(current.left, frame.width - size.offsetWidth - 8), 0);
  const below = frame.bottom - value.bottom;
  const above = value.top - frame.top;
  if (size.offsetHeight > below && above > below) {
    current.top = Math.max(value.top - frame.top - size.offsetHeight, 0);
  }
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
</script>

<template>
  <div ref="root" class="body">
    <ResponseFilter
      v-if="filtering"
      ref="filter"
      :editor-key="editorKey"
      @close="emit('filterClosed')"
    />
    <p v-if="received?.truncated" class="body__notice">
      Le corps dépasse 5 Mo : seul le début est affiché, copié ou enregistré.
    </p>
    <p v-if="rendered?.notice" class="body__notice">{{ rendered.notice }}</p>
    <p v-if="rendered && rendered.lines.length === 0" class="body__empty">Réponse sans corps.</p>
    <HtmlPreview v-else-if="preview && view?.nodes" :nodes="view.nodes" class="body__view" />
    <!-- Focalisable pour défiler au clavier. -->
    <div
      v-else
      ref="code"
      class="body__view code"
      :class="{ 'code--wrap': view?.wrap }"
      :style="{ '--line-number-width': String(rendered?.lines.length ?? 0).length + 'ch' }"
      role="region"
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
        <span v-if="pickedAssertion" class="body__pick-hint">{{ pickedAssertion }}</span>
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
/* Sans cadre (RA7) : le corps prend la place qui reste et défile lui-même. */
.body {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 0.625rem;
  min-width: 0;
  min-height: 0;
}

.body > * {
  flex: none;
}

.code:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.body__notice {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.body > .body__view {
  flex: 1 1 auto;
  min-height: 8rem;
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
  overflow: auto;
  font: var(--editor-font-size) / 1.55 var(--editor-font);
  color: var(--color-text);
}

.body__empty {
  margin: 0;
  color: var(--color-muted);
}

.code__line {
  display: flex;
  min-width: max-content;
}

.code__number {
  flex: none;
  min-width: max(1.25rem, var(--line-number-width));
  padding-right: 0.75rem;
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
