<script setup lang="ts">
/**
 * Corps de la réponse (`docs/plan-mvp-a-reponse.md`, `docs/plan-requete-allegee.md`, RA7 ; écran
 * 5.1-b bis) : mise en forme numérotée et colorée par le cœur, sans cadre, aperçu d'un HTML, et
 * filtre JSONPath dont les valeurs trouvées sont surlignées. La barre au-dessus (copier, format…)
 * est dans `ReceivedResponse`, qui ouvre et ferme le filtre (`filtering`).
 *
 * AM32, E4 (4.2-b bis) : un clic sur une valeur propose ce qu'elle peut devenir (`ValueMenu`), et
 * elle se glisse là où elle sert (docs/plan-test-une-page.md, PT8, PT9) ; une valeur lue par une
 * extraction de la requête est marquée « → nom ».
 */
import { computed, nextTick, ref, watch } from "vue";

import type { Box } from "@/components/ui/menu";
import HtmlPreview from "@/components/workbench/HtmlPreview.vue";
import ResponseFilter from "@/components/workbench/ResponseFilter.vue";
import ValueMenu from "@/components/workbench/ValueMenu.vue";
import { bodyPathOf, bodySourceOf } from "@/lib/sent";
import { startValueDrag, type ReceivedValue } from "@/lib/valueDrag";
import { useResponseStore } from "@/stores/response";
import { useWorkbenchStore } from "@/stores/workbench";
import type { BodyToken } from "@/types/ipc";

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

// --- Valeur du corps, cliquée ou glissée (AM32, E4, PT8 à PT10) ---------------------------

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

/** Valeur qui se glisse : son chemin s'écrit dans une assertion ou une variable. */
const draggable = (token: BodyToken): boolean =>
  extractable(token) && token.path !== undefined && bodySourceOf(token.path) !== null;

/** Texte d'une valeur, sans les guillemets de son écriture en JSON. */
function textOf(literal: string): string {
  return literal.startsWith('"') ? (JSON.parse(literal) as string) : literal;
}

/** Valeur du corps sous le pointeur. */
function valueAt(
  target: EventTarget | null,
): { element: HTMLElement; value: ReceivedValue } | null {
  const element = target instanceof Element ? target.closest<HTMLElement>("[data-path]") : null;
  const path = element?.dataset.path;
  if (!element || path === undefined) return null;
  const editorKey = props.editorKey;
  return {
    element,
    value: {
      editorKey,
      source: bodySourceOf(path),
      text: textOf(element.textContent),
      match: () => store.matchAt(editorKey, path),
    },
  };
}

/** Valeur cliquée, et sa place à l'écran. */
const picked = ref<{ path: string; value: ReceivedValue; anchor: Box } | null>(null);

function onClick(event: MouseEvent): void {
  const found = valueAt(event.target);
  picked.value = found && {
    path: found.element.dataset.path ?? "",
    value: found.value,
    anchor: found.element.getBoundingClientRect(),
  };
}

function closePicked(back: boolean): void {
  picked.value = null;
  if (back) code.value?.focus();
}

/** Un texte sélectionné se glisse tel quel : ce glisser part d'un texte, pas d'un élément. */
function onDragStart(event: DragEvent): void {
  const found = event.target instanceof Element ? valueAt(event.target) : null;
  if (!found) return;
  picked.value = null;
  const { editorKey, source } = found.value;
  const name = source === null ? null : workbench.extractionName(editorKey, source);
  if (source !== null && name !== null) startValueDrag(event, { ...found.value, source, name });
}
</script>

<template>
  <div class="body">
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
      @click="onClick"
      @dragstart="onDragStart"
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
              :draggable="draggable(token) || undefined"
              >{{ token.text }}</span
            ><span v-if="extractedName(token)" class="tok__extracted"
              >→ {{ extractedName(token) }}</span
            ></template
          ></span
        >
      </div>
    </div>
    <ValueMenu
      v-if="picked"
      :key="picked.path"
      :value="picked.value"
      :anchor="picked.anchor"
      @close="closePicked"
    />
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

/* Une valeur se clique et se glisse (AM32, PT8) ; elle se sélectionne toujours comme du texte. */
.tok--pickable {
  -webkit-user-select: text;
  user-select: text;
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
