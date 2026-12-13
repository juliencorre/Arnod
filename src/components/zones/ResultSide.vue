<script setup lang="ts">
/**
 * Résultat d'une requête (étude des parcours, X2 révisé au § 12 ; écrans 5.1-a, 5.1-b, 5.1-i,
 * 3.2-a). Partagé par l'onglet de la requête et par l'onglet de résultat de sa fenêtre
 * (docs/plan-resultat-detachable.md). Le créneau `tools` reçoit les commandes de l'onglet (place
 * du résultat, fenêtre), au bout de la rangée d'onglets.
 *
 * - Ligne d'état sur une ligne : statut, durée, taille, verdict (lien vers l'onglet Assertions) ;
 *   l'environnement de l'envoi seulement s'il diffère de l'environnement actif ; « Garder comme
 *   réponse attendue » pour une requête liée à un contrat (ailleurs, dans « Plus ▾ »). Pendant
 *   l'envoi, le temps écoulé, compté ici ; la Chronologie montre les phases franchies, que le
 *   cœur diffuse par `arnod://envoi` (5.1-a, E1).
 * - Une seule rangée d'onglets (`lib/resultTabs`), « Réponses attendues (n) » pour une requête
 *   liée ou qui en a déjà, puis « Plus ▾ » (Chronologie). Un échec réseau garde Erreur, Envoyé,
 *   Chronologie (E7).
 * - L'onglet choisi est gardé pour la requête (X9, store `editorView`) ; l'onglet Assertions
 *   s'ouvre de lui-même sur une réponse en échec (E6), Erreur sur un échec réseau.
 */
import { computed, onBeforeUnmount, ref, useId, watch } from "vue";

import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import CasesBar from "@/components/workbench/CasesBar.vue";
import ExpectedResponses from "@/components/workbench/ExpectedResponses.vue";
import ResponsePanel from "@/components/workbench/ResponsePanel.vue";
import { useGuard } from "@/composables/useGuard";
import { countLabel, formatBytes, formatDuration, formatElapsed } from "@/lib/format";
import {
  RESULT_TAB_LABELS,
  openResultTab,
  resultTabs,
  type ResultState,
  type ResultTab,
} from "@/lib/resultTabs";
import { onTablistKeydown } from "@/lib/tablist";
import { useCatalogStore } from "@/stores/catalog";
import { useEditorViewStore } from "@/stores/editorView";
import { useResponseStore } from "@/stores/response";
import { useHistoryStore } from "@/stores/history";
import { useSidebarStore } from "@/stores/sidebar";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { FailureCause } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();
defineSlots<{ tools?(): unknown }>();

const workbench = useWorkbenchStore();
const editorView = useEditorViewStore();
const catalog = useCatalogStore();
const sidebar = useSidebarStore();
const toasts = useToastStore();
const guard = useGuard();
const uid = useId();

const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const outcome = computed(() => editor.value?.outcome ?? null);
const failure = computed(() => editor.value?.sendFailure ?? null);
const sending = computed(() => editor.value?.sending === true);

/** Échec réseau, erreur d'envoi, ou réponse (reçue, attendue ou en cours d'envoi). */
const state = computed<ResultState>(() => {
  if (sending.value) return "response";
  if (failure.value) return "failure";
  if (editor.value?.sendError) return "error";
  return "response";
});

const linked = computed(() => editor.value?.draft?.contract !== undefined);
const expectedCount = computed(() => editor.value?.draft?.examples.length ?? 0);
/** « Réponses attendues » : pour une requête liée à un contrat ou qui en a déjà (X2). */
const expected = computed(() => linked.value || expectedCount.value > 0);

/** Assertions en échec qui comptent : ni réussies, ni ignorées (R7). */
const failures = computed(
  () => outcome.value?.assertions.filter((a) => !a.passed && !a.ignored) ?? [],
);

/** V3 lot C (4.5-c) : connexion WebSocket, son fil dans « Messages ». */
const websocket = computed(() => editor.value?.draft?.protocol === "websocket");
const transcript = computed(() => outcome.value?.response.websocket ?? null);
const tabSet = computed(() => resultTabs(state.value, expected.value, websocket.value));
const tab = computed<ResultTab>({
  get: () =>
    openResultTab(editorView.resultOf(props.editorKey), state.value, {
      expected: expected.value,
      linked: linked.value,
      received: outcome.value !== null,
      failing: failures.value.length > 0,
      websocket: websocket.value,
    }),
  set: (value) => {
    editorView.setResult(props.editorKey, value);
  },
});
/** L'onglet ouvert est dans « Plus ▾ » (Chronologie) : « Plus » est marqué choisi (5.1-a). */
const moreSelected = computed(() => tabSet.value.more.includes(tab.value));

// Une nouvelle réponse de la requête montrée : Assertions sur un échec (E6), sinon la réponse
// si l'onglet ouvert ne la montrait pas. Un échec réseau ouvre Erreur (E7).
watch(
  () => [props.editorKey, editor.value?.receivedAt?.getTime() ?? null] as const,
  ([key, at], previous) => {
    if (previous[0] !== key || at === null || at === previous[1]) return;
    const chosen = editorView.resultOf(key);
    if (failures.value.length > 0) editorView.setResult(key, "assertions");
    else if (chosen === "expected" || chosen === "error") editorView.setResult(key, "body");
  },
);
watch(
  () => [props.editorKey, failure.value] as const,
  ([key, current], previous) => {
    if (previous[0] === key && current && current !== previous[1]) {
      editorView.setResult(key, "error");
    }
  },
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

// Réponse attendue choisie dans la barre latérale : l'onglet « Réponses attendues »
// (docs/plan-mvp-d-barre-laterale.md, E3) ; `ExpectedResponses` ouvre la réponse.
watch(
  () => sidebar.exampleFocus,
  (focus) => {
    if (focus?.key === props.editorKey) editorView.setResult(props.editorKey, "expected");
  },
  { immediate: true },
);

// --- Envoi en cours : temps écoulé (5.1-a, E1) ------------------------------------------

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

// --- Ligne d'état (X2) -----------------------------------------------------------------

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

/** Verdict, lien vers l'onglet Assertions : « ✕ 1 assertion en échec », « ✓ 5 assertions ». */
const verdict = computed<{ ok: boolean; text: string } | null>(() => {
  const current = outcome.value;
  if (!current) return null;
  const failed = failures.value.length;
  if (failed > 0) {
    return { ok: false, text: countLabel(failed, "assertion en échec", "assertions en échec") };
  }
  if (current.assertions.length > 0) {
    return { ok: true, text: countLabel(current.assertions.length, "assertion", "assertions") };
  }
  return current.passed ? null : { ok: false, text: "Échec" };
});

/** Environnement de l'envoi, écrit seulement s'il n'est pas l'environnement actif (X2). */
const sentEnvironment = computed(() => {
  const current = editor.value;
  const sentIn = current?.outcome?.sent?.environment ?? null;
  if (!current || sentIn === null) return null;
  return sentIn === workbench.activeEnvironment(current.projectId) ? null : sentIn;
});

/**
 * « Garder comme réponse attendue » (S6) : la dernière réponse reçue rejoint les réponses
 * attendues. Un essai de « Non classés » garde déjà la sienne (`trial_send`).
 */
const canKeep = computed(() => {
  const current = editor.value;
  return (
    current !== null &&
    outcome.value !== null &&
    !sending.value &&
    !catalog.isInbox(current.projectId)
  );
});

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

// --- Rangée d'onglets et « Plus ▾ » ----------------------------------------------------

const KEEP = "keep";
const moreItems = computed<MenuItem[]>(() => {
  const items: MenuItem[] = tabSet.value.more.map((id) => ({
    id,
    label: RESULT_TAB_LABELS[id],
    checked: tab.value === id,
    radio: true,
  }));
  if (canKeep.value && !linked.value) {
    items.push({
      id: KEEP,
      label: "Garder comme réponse attendue",
      separatorBefore: items.length > 0,
    });
  }
  return items;
});

function onMore(id: string): void {
  if (id === KEEP) {
    guard(keepExample);
    return;
  }
  const next = tabSet.value.more.find((t) => t === id);
  if (next) tab.value = next;
}

/** Compteur d'un onglet, en pastille (DE7) ; « 4/5 » quand des assertions échouent (4.2-b bis). */
function badgeOf(id: ResultTab): string | null {
  if (id === "expected") return expectedCount.value > 0 ? String(expectedCount.value) : null;
  if (id !== "assertions" || !outcome.value) return null;
  const total = outcome.value.assertions.length;
  if (total === 0) return null;
  const failed = failures.value.length;
  return failed > 0 ? `${String(total - failed)}/${String(total)}` : String(total);
}

function tabElementId(id: ResultTab): string {
  return `${uid}-tab-${id}`;
}
const panelId = `${uid}-panel`;

/** Arrêt de tabulation de la rangée : l'onglet ouvert, ou le premier si « Plus » est choisi. */
function tabStop(id: ResultTab): 0 | -1 {
  if (tab.value === id) return 0;
  return moreSelected.value && tabSet.value.shown[0] === id ? 0 : -1;
}
</script>

<template>
  <div class="result">
    <!-- Titre pour les lecteurs d'écran : les sections du résultat (h3) ont un parent (DI5). -->
    <h2 class="visually-hidden">Résultat</h2>
    <!-- V4 (4.7-b) : une requête à jeu de données montre ses cas, puis la réponse du cas choisi. -->
    <CasesBar v-if="!sending" :editor-key="editorKey" />
    <div v-if="sending || failure || outcome" class="result__status">
      <template v-if="sending">
        <span class="result__pulse" aria-hidden="true" />
        <span class="result__sending" role="status">Envoi en cours…</span>
        <span class="result__elapsed" aria-hidden="true">{{ formatElapsed(elapsed) }}</span>
      </template>
      <template v-else-if="failure">
        <span class="result__code result__code--ko" role="status">
          <span aria-hidden="true">✕</span> Échec · {{ CAUSES[failure.cause] }}
        </span>
        <span>{{ formatDuration(failure.elapsedMs) }}</span>
        <span>0 o</span>
      </template>
      <!-- V3 lot C (4.5-c, WS3) : « Connecté depuis 4,2 s · 3 messages ». -->
      <template v-else-if="outcome && transcript">
        <span class="result__code result__code--ok" role="status">Connecté</span>
        <span
          >depuis {{ formatDuration(transcript.connectedMs) }} ·
          {{ countLabel(transcript.messages.length, "message", "messages") }}</span
        >
        <button
          v-if="verdict"
          type="button"
          class="result__verdict"
          :class="verdict.ok ? 'result__verdict--ok' : 'result__verdict--ko'"
          title="Voir les assertions"
          @click="tab = 'assertions'"
        >
          <span aria-hidden="true">{{ verdict.ok ? "✓" : "✕" }}</span> {{ verdict.text }}
        </button>
        <span v-if="sentEnvironment" class="result__env" title="Environnement de l'envoi">
          {{ sentEnvironment }}
        </span>
      </template>
      <template v-else-if="outcome">
        <span
          class="result__code"
          :class="outcome.response.status < 400 ? 'result__code--ok' : 'result__code--ko'"
          role="status"
        >
          {{ outcome.response.status }} {{ outcome.response.statusText }}
        </span>
        <span class="result__metric" title="Durée totale">
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="6" />
            <path d="M8 4.5V8l2.5 1.5" />
          </svg>
          {{ formatDuration(outcome.response.totalMs) }}
        </span>
        <span class="result__metric" title="Taille de la réponse">
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 2v8m-3-3 3 3 3-3M2 10v3h12v-3" />
          </svg>
          {{ formatBytes(outcome.response.sizeBytes) }}
        </span>
        <button
          v-if="verdict"
          type="button"
          class="result__verdict"
          :class="verdict.ok ? 'result__verdict--ok' : 'result__verdict--ko'"
          title="Voir les assertions"
          @click="tab = 'assertions'"
        >
          <span aria-hidden="true">{{ verdict.ok ? "✓" : "✕" }}</span> {{ verdict.text }}
        </button>
        <span v-if="outcome.slow" class="result__slow">Lente</span>
        <span v-if="sentEnvironment" class="result__env" title="Environnement de l'envoi">
          {{ sentEnvironment }}
        </span>
        <button
          v-if="canKeep && linked"
          type="button"
          class="result__keep"
          @click="guard(keepExample)"
        >
          Garder comme réponse attendue
        </button>
      </template>
    </div>
    <div class="result__bar">
      <div
        v-if="tabSet.shown.length > 0"
        role="tablist"
        aria-label="Résultat"
        class="result__tabs"
        @keydown="onTablistKeydown"
      >
        <button
          v-for="t in tabSet.shown"
          :id="tabElementId(t)"
          :key="t"
          type="button"
          role="tab"
          class="result__tab"
          :aria-selected="tab === t"
          :aria-controls="panelId"
          :tabindex="tabStop(t)"
          @click="tab = t"
        >
          {{ RESULT_TAB_LABELS[t] }}
          <span v-if="badgeOf(t)" class="result__badge">{{ badgeOf(t) }}</span>
        </button>
      </div>
      <BaseMenu
        v-if="moreItems.length > 0"
        :items="moreItems"
        label="Autres vues du résultat"
        align="end"
        @select="onMore"
      >
        <template #trigger="{ attrs }">
          <button
            v-bind="attrs"
            type="button"
            class="result__more"
            :class="{ 'result__more--on': moreSelected }"
            :aria-label="moreSelected ? `Plus : ${RESULT_TAB_LABELS[tab]}` : 'Plus de vues'"
          >
            Plus <span class="result__caret" aria-hidden="true">▾</span>
          </button>
        </template>
      </BaseMenu>
      <div class="result__tools">
        <slot name="tools" />
      </div>
    </div>
    <div
      :id="panelId"
      role="tabpanel"
      class="result__panel"
      :aria-labelledby="moreSelected || tabSet.shown.length === 0 ? undefined : tabElementId(tab)"
      :aria-label="moreSelected || tabSet.shown.length === 0 ? RESULT_TAB_LABELS[tab] : undefined"
    >
      <h3 v-if="moreSelected" class="result__panel-title">{{ RESULT_TAB_LABELS[tab] }}</h3>
      <ExpectedResponses v-if="tab === 'expected'" :editor-key="editorKey" />
      <ResponsePanel v-else :editor-key="editorKey" :tab="tab" :elapsed-ms="elapsed" />
    </div>
  </div>
</template>

<style scoped>
.result {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

/* Ligne d'état sur une ligne (X2) ; elle ne passe à la ligne que faute de place. */
.result__status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem 0.75rem;
  min-height: var(--control-md);
  font-size: var(--text-body);
  color: var(--color-muted);
}

.result__metric {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-variant-numeric: tabular-nums;
}

.result__metric svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.result__code {
  padding: 0.3125rem 0.625rem;
  border-radius: var(--radius-md);
  font: 600 var(--text-body) var(--font-mono);
}

.result__code--ok {
  color: var(--color-success);
  background: var(--color-success-soft);
}

.result__code--ko {
  color: var(--color-danger);
  background: var(--color-danger-soft);
}

.result__verdict {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.result__verdict:hover {
  text-decoration: underline;
}

.result__verdict--ok {
  color: var(--color-success);
}

.result__verdict--ko {
  color: var(--color-danger);
}

.result__slow {
  padding: 0 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-text);
  background: var(--color-chip);
}

.result__env {
  padding: 0 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-text);
  background: var(--color-chip);
}

/* « Garder comme réponse attendue » : une action de la ligne d'état, à droite (3.2-a, S6). */
.result__keep {
  min-height: 1.5rem;
  margin-left: auto;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  cursor: pointer;
}

.result__keep:hover {
  text-decoration: underline;
}

.result__verdict:focus-visible,
.result__keep:focus-visible,
.result__tab:focus-visible,
.result__more:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

/* 5.1-a : envoi en cours, le temps écoulé à côté. */
.result__pulse {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--radius-pill);
  background: var(--color-accent);
}

.result__sending {
  font-weight: 600;
  color: var(--color-text);
}

.result__elapsed {
  font: var(--text-body) var(--font-mono);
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

/* Une rangée : les onglets, « Plus ▾ », puis les commandes de l'onglet au bout (X2). */
.result__bar {
  display: flex;
  align-items: stretch;
  gap: 0.25rem;
  min-width: 0;
  border-bottom: 1px solid var(--color-border);
}

.result__tabs {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: nowrap;
  gap: 0;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.result__tabs::-webkit-scrollbar {
  display: none;
}

.result__tab,
.result__more {
  flex: none;
  padding: 0.4375rem 0.25rem;
  white-space: nowrap;
  border: 0;
  border-radius: var(--radius-md) var(--radius-md) 0 0;
  border-bottom: 2px solid transparent;
  background: none;
  font: inherit;
  font-size: var(--text-body);
  color: var(--color-muted);
  cursor: pointer;
}

.result__tab:hover {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.result__tab[aria-selected="true"],
.result__more--on {
  border-bottom-color: var(--color-focus);
  background-color: var(--color-accent-soft);
  font-weight: 600;
  color: var(--color-text);
}

.result__more {
  display: inline-flex;
  align-items: center;
  gap: 0.1875rem;
}

.result__more:hover,
.result__more[aria-expanded="true"] {
  color: var(--color-text);
}

.result__caret {
  font-size: 0.625rem; /* impeccable-disable-line design-system-font-size: glyphe ▾ du menu (exception R1 à R8) */
}

/* Compteur en pastille, comme dans l'éditeur (DE7). */
.result__badge {
  margin-left: 0.1875rem;
  padding: 0 0.3125rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  font-weight: 400;
  background: var(--color-chip);
}

.result__tools {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.125rem;
  margin-left: auto;
  padding-bottom: 0.25rem;
}

.result__panel {
  min-width: 0;
  padding-top: 0.25rem;
}

.result__panel-title {
  margin: 0 0 0.5rem;
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}
</style>
