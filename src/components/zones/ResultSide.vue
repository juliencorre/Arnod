<script setup lang="ts">
/**
 * Réponse d'une requête (docs/plan-requete-allegee.md, RA6 à RA8, RA12 ; écrans 5.1-a, 5.1-b, 5.1-i,
 * 3.2-a) : le volet de l'onglet de la requête, à droite ou dessous (`placement`), ou la fenêtre de la
 * réponse (docs/plan-resultat-detachable.md), sans `placement`.
 *
 * - Une rangée, la même dans tous les états (`lib/resultTabs`) : Réponse, Assertions, Variables, puis
 *   « ⋯ » (envoyé, chronologie, historique, réponses attendues, place de la réponse) ; une vue
 *   choisie dans « ⋯ » rejoint la rangée. Au bout, les faits de l'envoi : code, durée, taille ;
 *   pendant l'envoi, le temps écoulé, compté ici.
 * - L'onglet choisi est gardé pour la requête (X9, store `editorView`) et une réponse ne le change
 *   pas (R6) : un échec d'assertion se lit sur l'onglet « Assertions » et en bandes dans
 *   « Réponse », une erreur d'envoi passe devant jusqu'au prochain envoi.
 * - Une valeur de cette réponse, glissée sur « Assertions » ou « Variables », y devient une assertion
 *   d'égalité ou une variable (docs/plan-test-une-page.md, PT9).
 */
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from "vue";

import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import AssertionsEditor from "@/components/workbench/AssertionsEditor.vue";
import CasesBar from "@/components/workbench/CasesBar.vue";
import ExpectedResponses from "@/components/workbench/ExpectedResponses.vue";
import HistoryPanel from "@/components/workbench/HistoryPanel.vue";
import ResponsePanel from "@/components/workbench/ResponsePanel.vue";
import ResultAssertions from "@/components/workbench/ResultAssertions.vue";
import VariablesEditor from "@/components/workbench/VariablesEditor.vue";
import { useGuard } from "@/composables/useGuard";
import { countLabel, formatBytes, formatDuration, formatElapsed } from "@/lib/format";
import {
  DETACH,
  openResultTab,
  PLACE,
  placementItems,
  RESULT_TAB_LABELS,
  resultTabLabel,
  resultTabs,
  type ResultTab,
} from "@/lib/resultTabs";
import { formatCombo } from "@/lib/shortcuts";
import { onTablistKeydown } from "@/lib/tablist";
import { draggedValue, type DraggedValue } from "@/lib/valueDrag";
import { useCatalogStore } from "@/stores/catalog";
import { useEditorViewStore } from "@/stores/editorView";
import { useHistoryStore } from "@/stores/history";
import { useInterfaceStore } from "@/stores/interface";
import { useResponseStore } from "@/stores/response";
import { useSidebarStore } from "@/stores/sidebar";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { FailureCause } from "@/types/ipc";

const props = defineProps<{
  editorKey: string;
  /** Place de la réponse dans l'onglet de la requête ; absente dans sa propre fenêtre. */
  placement?: "right" | "below";
}>();
/** `place` : passer dessous ou à côté (Ctrl+J) ; `detach` : l'ouvrir dans sa fenêtre. */
const emit = defineEmits<{ place: []; detach: [] }>();

const workbench = useWorkbenchStore();
const editorView = useEditorViewStore();
const catalog = useCatalogStore();
const shortcuts = useInterfaceStore();
const sidebar = useSidebarStore();
const toasts = useToastStore();
const guard = useGuard();
const uid = useId();

const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const draft = computed(() => editor.value?.draft ?? null);
const outcome = computed(() => editor.value?.outcome ?? null);
const sending = computed(() => editor.value?.sending === true);
const failure = computed(() => (sending.value ? null : (editor.value?.sendFailure ?? null)));
const sendError = computed(() => (sending.value ? null : (editor.value?.sendError ?? null)));

// --- Onglets (R3, R6) ------------------------------------------------------------------

const detached = computed(() => props.placement === undefined);
const linked = computed(() => draft.value?.contract !== undefined);
const expectedCount = computed(() => draft.value?.examples.length ?? 0);
/** « Réponses attendues » : pour une requête liée à un contrat ou qui en a déjà (X2). */
const expected = computed(() => linked.value || expectedCount.value > 0);
const tabSet = computed(() => resultTabs({ expected: expected.value, detached: detached.value }));

/** Échec réseau ou erreur d'envoi, lu dans « Réponse » tant qu'on ne l'a pas quitté. */
const trouble = computed(() => failure.value ?? sendError.value);
const tab = computed<ResultTab>({
  get: () =>
    openResultTab(editorView.resultOf(props.editorKey), {
      expected: expected.value,
      detached: detached.value,
      documented: linked.value && expectedCount.value > 0,
      played: sending.value || outcome.value !== null,
      trouble: editorView.isAhead(props.editorKey, trouble.value),
    }),
  set: (value) => {
    editorView.setResult(props.editorKey, value, trouble.value);
  },
});
/** Onglets de la rangée : les fixes, puis la vue de « ⋯ » choisie. */
const rowTabs = computed<ResultTab[]>(() =>
  tabSet.value.more.includes(tab.value) ? [...tabSet.value.shown, tab.value] : tabSet.value.shown,
);

// Un envoi part, ou sa réponse arrive (d'où qu'elle vienne).
watch(
  () => [props.editorKey, sending.value, editor.value?.receivedAt?.getTime() ?? null] as const,
  ([key, on, at], [previousKey, wasOn, before]) => {
    if (previousKey !== key) return;
    if ((on && !wasOn) || (at !== null && at !== before)) editorView.followSend(key);
  },
);

// Réponse attendue choisie dans la barre latérale (docs/plan-mvp-d-barre-laterale.md, E3), ou
// « Remplacer par une assertion… » du rapport d'import (AM42) : leur onglet s'ouvre,
// `ExpectedResponses` et `AssertionsEditor` font le reste.
watch(
  () => sidebar.exampleFocus,
  (focus) => {
    if (focus?.key === props.editorKey) tab.value = "expected";
  },
  { immediate: true },
);
watch(
  () => sidebar.assertionFocus,
  (focus) => {
    if (!detached.value && focus === props.editorKey) tab.value = "assertions";
  },
  { immediate: true },
);

// Version 1 (5.1-c bis) : historique des envois de la requête, relu à chaque réponse reçue.
const histories = useHistoryStore();
watch(
  () => [editor.value?.projectId, editor.value?.path, editor.value?.receivedAt?.getTime()] as const,
  ([projectId, path]) => {
    if (projectId !== undefined && path !== undefined) {
      histories.load(projectId, path).catch(() => undefined);
    }
  },
  { immediate: true },
);
const historyCount = computed(() =>
  editor.value
    ? (histories.viewOf(editor.value.projectId, editor.value.path)?.items.length ?? 0)
    : 0,
);

/** Assertions que l'envoi vérifiera : actives, conformité au contrat, message attendu. */
const planned = computed(() => {
  const request = draft.value;
  if (!request) return 0;
  const waits = request.protocol === "websocket" && request.websocket.wait !== undefined;
  return (
    request.assertions.filter((a) => a.enabled).length + (linked.value ? 1 : 0) + (waits ? 1 : 0)
  );
});

/** Compteur d'« Assertions » : « ✓ 5 », « ✕ 4/5 », ou leur nombre avant l'envoi (R6). */
const checks = computed<{ tone: "ok" | "ko" | "plain"; count: string; spoken: string } | null>(
  () => {
    const counted = (outcome.value?.assertions ?? []).filter((a) => !a.ignored);
    if (sending.value || counted.length === 0) {
      return planned.value > 0
        ? { tone: "plain", count: String(planned.value), spoken: String(planned.value) }
        : null;
    }
    const passed = counted.filter((a) => a.passed).length;
    if (passed === counted.length) {
      return {
        tone: "ok",
        count: String(passed),
        spoken: countLabel(passed, "réussie", "réussies"),
      };
    }
    return {
      tone: "ko",
      count: `${String(passed)}/${String(counted.length)}`,
      spoken: `${countLabel(counted.length - passed, "en échec", "en échec")} sur ${String(counted.length)}`,
    };
  },
);

/** Onglet sans contenu : estompé, jamais retiré (R3). */
function isEmpty(id: ResultTab): boolean {
  if (id === "assertions") return checks.value === null;
  return id === "variables" && (draft.value?.extractions.length ?? 0) === 0;
}

function tabElementId(id: ResultTab): string {
  return `${uid}-tab-${id}`;
}
const panelId = `${uid}-panel`;

// --- Valeur glissée sur un onglet (PT9) --------------------------------------------------

/** Onglet visé. */
const aimed = ref<ResultTab | null>(null);

/** La valeur glissée, si l'onglet `id` la prend : elle vient de cette réponse. */
function valueFor(id: ResultTab): DraggedValue | null {
  const value = draggedValue();
  const takes = id === "assertions" || id === "variables";
  return takes && value?.editorKey === props.editorKey ? value : null;
}

function onTabDragOver(event: DragEvent, id: ResultTab): void {
  if (valueFor(id) === null) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  aimed.value = id;
}

function onTabDragLeave(event: DragEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && (event.currentTarget as Node | null)?.contains(next)) return;
  aimed.value = null;
}

function onTabDrop(event: DragEvent, id: ResultTab): void {
  const value = valueFor(id);
  aimed.value = null;
  if (value === null) return;
  event.preventDefault();
  guard(async () => {
    if (id === "variables") {
      response.addExtraction(value.editorKey, value.source, value.name);
      return;
    }
    const match = await value.match();
    if (match) response.addAssertion(value.editorKey, match);
  });
}

// --- « ⋯ » (R4) ------------------------------------------------------------------------

/**
 * « Garder comme réponse attendue » (S6) : la dernière réponse reçue rejoint les réponses
 * attendues. Un essai de « Non classés » garde déjà la sienne (`trial_send`).
 */
const KEEP = "keep";
const canKeep = computed(
  () =>
    editor.value !== null &&
    outcome.value !== null &&
    !sending.value &&
    !catalog.isInbox(editor.value.projectId),
);

function countOf(id: ResultTab): string | undefined {
  const count = id === "history" ? historyCount.value : id === "expected" ? expectedCount.value : 0;
  return count > 0 ? String(count) : undefined;
}

const moreItems = computed<MenuItem[]>(() => {
  const items: MenuItem[] = tabSet.value.more.map((id) => ({
    id,
    label: RESULT_TAB_LABELS[id],
    detail: countOf(id),
  }));
  if (canKeep.value) {
    items.push({ id: KEEP, label: "Garder comme réponse attendue", separatorBefore: true });
  }
  const shortcut = shortcuts.keysOf("togglePlacement").map(formatCombo)[0];
  return [...items, ...placementItems(props.placement, shortcut)];
});

async function onMore(id: string): Promise<void> {
  if (id === KEEP) {
    guard(keepExample);
    return;
  }
  if (id === PLACE) {
    emit("place");
    return;
  }
  if (id === DETACH) {
    emit("detach");
    return;
  }
  const next = tabSet.value.more.find((t) => t === id);
  if (!next) return;
  tab.value = next;
  await nextTick();
  document.getElementById(tabElementId(next))?.focus();
}

async function keepExample(): Promise<void> {
  const current = editor.value;
  if (!current) return;
  const status = current.outcome?.response.status;
  const index = await workbench.addExampleFromResponse(props.editorKey);
  if (index === null) return;
  const { projectId, path } = current;
  toasts.show(`✓ Réponse ${String(status ?? "")} gardée comme réponse attendue.`, {
    action: { label: "Voir", run: () => sidebar.openExample(projectId, path, index) },
  });
}

// --- Faits de l'envoi, au bout de la rangée (RA6, RA8) -----------------------------------

const startedAt = ref<number | null>(null);
const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | undefined;
function stopTicker(): void {
  if (ticker !== undefined) clearInterval(ticker);
  ticker = undefined;
}
// Chronologie en direct (E1) : les phases diffusées par le cœur, oubliées à chaque nouvel envoi.
const response = useResponseStore();
response.followProgress();
watch(
  sending,
  (on, was) => {
    stopTicker();
    if (!on) {
      startedAt.value = null;
      return;
    }
    if (was === false) response.resetPhases(props.editorKey);
    startedAt.value = Date.now();
    now.value = startedAt.value;
    ticker = setInterval(() => {
      now.value = Date.now();
    }, 100);
  },
  { immediate: true },
);
onBeforeUnmount(stopTicker);
const elapsed = computed(() => (startedAt.value === null ? 0 : now.value - startedAt.value));

const CAUSES: Record<FailureCause, string> = {
  certificate: "certificat",
  proxy: "proxy",
  proxyAuth: "proxy",
  dns: "nom introuvable",
  unreachable: "serveur injoignable",
  timeout: "délai dépassé",
  tls: "connexion sécurisée",
  other: "réseau",
};

/** V3 lot C (4.5-c) : connexion WebSocket, son fil dans « Réponse ». */
const transcript = computed(() => outcome.value?.response.websocket ?? null);

/** Texte de statut court (« Created ») : montré dès qu'il y a un peu de place. */
const SHORT_REASON = 12;

/** Tous les faits, en infobulle : la rangée ne garde que ceux qui tiennent. */
const factsTitle = computed(() => {
  if (failure.value) {
    const { cause, elapsedMs } = failure.value;
    return `Échec · ${CAUSES[cause]} · ${formatDuration(elapsedMs)}`;
  }
  if (sendError.value !== null || !outcome.value) return undefined;
  if (transcript.value) {
    const { connectedMs, messages } = transcript.value;
    return `Connecté depuis ${formatDuration(connectedMs)} · ${countLabel(messages.length, "message", "messages")}`;
  }
  const { status, statusText, totalMs, sizeBytes } = outcome.value.response;
  const code = `${String(status)} ${statusText}`.trim();
  const time = `${formatDuration(totalMs)}${outcome.value.slow ? " (lente)" : ""}`;
  return `${code} · ${time} · ${formatBytes(sizeBytes)}`;
});
</script>

<template>
  <div class="result">
    <!-- Titre pour les lecteurs d'écran : les sections de la réponse (h3) ont un parent (DI5). -->
    <h2 class="visually-hidden">Réponse</h2>
    <div class="result__bar">
      <div role="tablist" aria-label="Réponse" class="result__tabs" @keydown="onTablistKeydown">
        <button
          v-for="t in rowTabs"
          :id="tabElementId(t)"
          :key="t"
          type="button"
          role="tab"
          class="result__tab"
          :class="{
            'result__tab--empty': tab !== t && isEmpty(t),
            'result__tab--aimed': aimed === t,
          }"
          :aria-selected="tab === t"
          :aria-controls="panelId"
          :tabindex="tab === t ? 0 : -1"
          @click="tab = t"
          @dragover="onTabDragOver($event, t)"
          @dragleave="onTabDragLeave"
          @drop="onTabDrop($event, t)"
        >
          {{ resultTabLabel(t) }}
          <template v-if="t === 'assertions' && checks">
            <span class="result__badge" :class="`result__badge--${checks.tone}`" aria-hidden="true"
              ><template v-if="checks.tone !== 'plain'">{{
                checks.tone === "ok" ? "✓ " : "✕ "
              }}</template
              >{{ checks.count }}</span
            >
            <span class="visually-hidden">{{ checks.spoken }}</span>
          </template>
          <!-- L'historique dit lui-même combien d'envois il garde. -->
          <span v-else-if="t !== 'history' && countOf(t)" class="result__badge">{{
            countOf(t)
          }}</span>
        </button>
      </div>
      <BaseMenu :items="moreItems" label="Autres vues de la réponse" align="end" @select="onMore">
        <template #trigger="{ attrs }">
          <button
            v-bind="attrs"
            type="button"
            class="result__more"
            aria-label="Plus de vues de la réponse"
            title="Plus de vues de la réponse"
          >
            ⋯
          </button>
        </template>
      </BaseMenu>
      <!-- Les faits se serrent à droite ; la place manque : la taille part, puis la durée. -->
      <div class="result__facts" role="status" :title="factsTitle">
        <p v-if="sending" class="result__line">
          <span class="result__pulse" aria-hidden="true" />
          <span class="result__sending">Envoi en cours…</span>
          <span class="result__elapsed" aria-hidden="true">{{ formatElapsed(elapsed) }}</span>
        </p>
        <p v-else-if="failure" class="result__line">
          <span class="result__code result__code--ko"
            ><span aria-hidden="true">✕</span> Échec · {{ CAUSES[failure.cause] }}</span
          >
        </p>
        <p v-else-if="sendError !== null" class="result__line">
          <span class="result__code result__code--ko"
            ><span aria-hidden="true">✕</span> Non envoyée</span
          >
        </p>
        <p v-else-if="transcript" class="result__line">
          <span class="result__live" aria-hidden="true" />
          <span class="result__sending"
            >Connecté · {{ formatDuration(transcript.connectedMs) }}</span
          >
        </p>
        <p v-else-if="outcome" class="result__line result__line--fold">
          <span
            class="result__code"
            :class="outcome.response.status < 400 ? 'result__code--ok' : 'result__code--ko'"
            >{{ outcome.response.status
            }}<span
              v-if="outcome.response.statusText"
              class="result__reason"
              :class="{
                'result__reason--long':
                  outcome.slow || outcome.response.statusText.length > SHORT_REASON,
              }"
              >{{ ` ${outcome.response.statusText}` }}</span
            ></span
          >
          <span class="result__time"
            >{{ formatDuration(outcome.response.totalMs)
            }}<template v-if="outcome.slow"> · lente</template></span
          >
          <span class="result__size">{{ formatBytes(outcome.response.sizeBytes) }}</span>
        </p>
      </div>
    </div>
    <div :id="panelId" role="tabpanel" class="result__panel" :aria-labelledby="tabElementId(tab)">
      <!-- V4 (4.7-b) : une requête à jeu de données montre ses cas, puis la réponse du cas choisi. -->
      <CasesBar
        v-if="!sending && tab !== 'history' && tab !== 'expected'"
        :editor-key="editorKey"
      />
      <ExpectedResponses v-if="tab === 'expected'" :editor-key="editorKey" />
      <template v-else-if="tab === 'assertions'">
        <ResultAssertions v-if="detached" :editor-key="editorKey" />
        <AssertionsEditor v-else :editor-key="editorKey" />
      </template>
      <VariablesEditor v-else-if="tab === 'variables'" :editor-key="editorKey" />
      <!-- 5.1-c bis : les envois gardés sur le poste restent consultables, même sans réponse. -->
      <HistoryPanel
        v-else-if="tab === 'history' && editor"
        :project-id="editor.projectId"
        :path="editor.path"
      />
      <ResponsePanel
        v-else-if="tab === 'response' || tab === 'sent' || tab === 'timeline'"
        :editor-key="editorKey"
        :tab="tab"
        :elapsed-ms="elapsed"
        @assertions="tab = 'assertions'"
      />
    </div>
  </div>
</template>

<style scoped>
.result {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

/* Une rangée : les onglets, « ⋯ », puis les faits de l'envoi au bout. */
.result__bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  border-bottom: 1px solid var(--color-border);
}

.result__tabs {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: nowrap;
  gap: 0.8125rem;
  min-width: 0;
  margin-inline: -0.25rem;
  padding-inline: 0.25rem;
  overflow-x: auto;
  scrollbar-width: none;
}

.result__tabs::-webkit-scrollbar {
  display: none;
}

/* Material : un onglet se souligne quand il est choisi, sans fond (comme ceux de l'envoi). */
.result__tab {
  flex: none;
  min-height: 2.25rem;
  margin-inline: -0.25rem;
  padding: 0 0.25rem;
  white-space: nowrap;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  font: inherit;
  font-size: var(--text-body);
  color: var(--color-muted);
  cursor: pointer;
}

.result__tab:hover {
  color: var(--color-text);
}

.result__tab--empty {
  color: var(--color-subtle);
}

/* La valeur glissée y deviendra une assertion ou une variable. */
.result__tab--aimed {
  color: var(--color-text);
  box-shadow: inset 0 0 0 1px var(--color-accent);
}

.result__tab[aria-selected="true"] {
  font-weight: 600;
  color: var(--color-text);
  background: linear-gradient(var(--color-accent), var(--color-accent)) content-box no-repeat
    bottom / 100% 2px;
}

.result__badge {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  font-variant-numeric: tabular-nums;
  background: var(--color-chip);
}

.result__badge--ok,
.result__badge--ko {
  font-weight: 600;
}

.result__badge--ok {
  color: var(--color-success);
  background: var(--color-success-soft);
}

.result__badge--ko {
  color: var(--color-danger);
  background: var(--color-danger-soft);
}

.result__more {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-width: var(--control-sm);
  min-height: var(--control-sm);
  padding: 0 0.25rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body-large);
  line-height: 1;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.result__more:is(:hover, [aria-expanded="true"]) {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.result__tab:focus-visible,
.result__more:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

/*
 * Les faits prennent ce que laissent les onglets. Le conteneur est ici, jamais plus haut : il
 * servirait de repère au menu « ⋯ » (`position: fixed`) et le décalerait.
 */
.result__facts {
  flex: 1 1 0;
  min-width: 3.25rem;
  container: facts / inline-size;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.result__line {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.5rem;
  height: 1.5rem;
  margin: 0;
  overflow: hidden;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* Le code au bord ; ce qui ne tient pas passe sur une ligne cachée : la taille, puis la durée. */
.result__line--fold {
  flex-flow: row-reverse wrap;
  justify-content: flex-start;
  gap: 0 0.75rem;
}

.result__line--fold > * {
  height: 1.5rem;
  line-height: 1.5rem;
}

.result__code {
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
  padding: 0 0.5rem;
  overflow: hidden;
  border-radius: var(--radius-md);
  font: 600 var(--text-small) / 1.5rem var(--font-mono);
  text-overflow: ellipsis;
}

.result__code--ok {
  color: var(--color-success);
  background: var(--color-success-soft);
}

.result__code--ko {
  color: var(--color-danger);
  background: var(--color-danger-soft);
}

.result__reason {
  display: none;
  white-space: pre;
}

@container facts (min-width: 9rem) {
  .result__reason:not(.result__reason--long) {
    display: inline;
  }
}

@container facts (min-width: 20rem) {
  .result__reason--long {
    display: inline;
  }
}

/* 5.1-a : envoi en cours, le temps écoulé à côté ; 4.5-c : la connexion. */
.result__pulse,
.result__live {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--radius-pill);
  background: var(--color-accent);
}

.result__live {
  background: var(--color-success);
}

.result__sending {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.result__pulse + .result__sending {
  font-weight: 600;
  color: var(--color-text);
}

.result__elapsed {
  flex: none;
  font-family: var(--font-mono);
}

@media (prefers-reduced-motion: no-preference) {
  .result__pulse {
    animation: result-pulse 1.2s ease-in-out infinite;
  }
}

@keyframes result-pulse {
  50% {
    opacity: 0.35;
  }
}

/* Le contenu défile jusqu'aux bords du volet, qui laisse la place des contours de focus. */
.result__panel {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 0.625rem;
  min-height: 0;
  margin-inline: -1.25rem;
  padding: 0.75rem 1.25rem 0.875rem;
  overflow: auto;
}
</style>
