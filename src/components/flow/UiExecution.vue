<script setup lang="ts">
/**
 * Étape IHM exécutée (V6 lot C, 4.3-i) : la capture de la page après l'action choisie (la
 * dernière par défaut ; un clic sur une action la remplace, pas à pas), le résultat de chaque
 * action, ce qu'elle a extrait, puis la console et le réseau de la page. Les captures restent sur
 * le poste : le cœur les rend en adresse `data:` (`ui_capture`), la seule que la CSP accepte.
 */
import { computed, ref, watch } from "vue";

import { formatMs } from "@/lib/flow";
import { useStepsStore } from "@/stores/steps";
import type { RunItem, UiAction, UiActionKind } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  item: RunItem;
  actions: UiAction[];
  tab: "result" | "actions" | "console" | "network";
}>();

const steps = useStepsStore();
const run = computed(() => props.item.ui ?? null);

const LABELS: Record<UiActionKind, string> = {
  open: "Ouvrir",
  fill: "Saisir",
  click: "Cliquer",
  check: "Vérifier",
  read: "Lire",
  wait: "Attendre",
};

/** « bouton « Payer » », « champ « Carte » », « #card » ; la page pour une vérification seule. */
function target(action: UiAction): string {
  const text = action.target ?? "";
  if (text === "") return action.kind === "check" ? "" : "—";
  if (action.by === "text") return `« ${text} »`;
  if (action.by === "label") return `champ « ${text} »`;
  return text;
}

/** Ce que fait l'action, en clair : « #card ← 4242 », « « Paiement accepté » ». */
function describe(action: UiAction | undefined): string {
  if (!action) return "";
  switch (action.kind) {
    case "open":
      return action.value ?? "";
    case "fill":
      return `${target(action)} ← ${action.value ?? ""}`;
    case "check":
      return [target(action), `« ${action.value ?? ""} »`].filter((p) => p !== "").join(" ");
    case "read":
      return `${target(action)} → ${action.variable ?? ""}`;
    case "click":
    case "wait":
      return target(action);
  }
}

/** Action dont la capture est montrée : la dernière jouée, ou celle choisie. */
const chosen = ref<number | null>(null);
watch(
  () => props.item.ui,
  () => {
    chosen.value = null;
  },
);
const shown = computed(() => {
  const played = run.value?.actions.length ?? 0;
  if (played === 0) return null;
  const index = chosen.value ?? played - 1;
  return Math.min(index, played - 1);
});

const image = ref<string | null>(null);
const missing = ref<string | null>(null);
let reading = 0;
watch(
  () => (shown.value === null ? null : (run.value?.actions[shown.value]?.capture ?? null)),
  async (file) => {
    const ticket = ++reading;
    image.value = null;
    missing.value = null;
    if (file === null) return;
    try {
      const url = await steps.capture(props.projectId, file);
      if (ticket === reading) image.value = url;
    } catch (error) {
      if (ticket === reading)
        missing.value = error instanceof Error ? error.message : "Capture introuvable.";
    }
  },
  { immediate: true },
);

const caption = computed(() => {
  if (shown.value === null) return "";
  const failed = run.value?.actions[shown.value]?.ok === false;
  return `Capture après l'action ${String(shown.value + 1)}${failed ? " · en échec" : ""}`;
});
</script>

<template>
  <div v-if="run" class="ui-run">
    <template v-if="tab === 'result'">
      <p class="ui-run__page">
        <span class="ui-run__url">{{ run.url }}</span>
        <span v-if="run.title" class="ui-run__title"> · {{ run.title }}</span>
      </p>
      <figure v-if="shown !== null" class="ui-run__shot">
        <img v-if="image" :src="image" :alt="caption" class="ui-run__image" />
        <p v-else-if="missing" class="ui-run__muted">{{ missing }}</p>
        <p v-else class="ui-run__muted">Capture en cours de lecture…</p>
        <figcaption class="ui-run__muted">{{ caption }}</figcaption>
      </figure>
      <ol class="ui-run__steps" aria-label="Actions jouées">
        <li v-for="(result, i) in run.actions" :key="i">
          <button
            type="button"
            class="ui-run__step"
            :class="{ 'ui-run__step--shown': shown === i }"
            :aria-pressed="shown === i"
            :title="result.capture ? 'Voir la capture après cette action' : undefined"
            @click="chosen = i"
          >
            <span class="ui-run__n">{{ i + 1 }}</span>
            <span :class="result.ok ? 'ui-run__ok' : 'ui-run__ko'">{{
              result.ok ? "✓" : "✕"
            }}</span>
            <b>{{ LABELS[actions[i]?.kind ?? "open"] }}</b>
            <span class="ui-run__what">{{ describe(actions[i]) }}</span>
            <span class="ui-run__muted">{{ formatMs(result.durationMs) }}</span>
          </button>
          <p v-if="result.message" class="ui-run__error">{{ result.message }}</p>
        </li>
        <li v-for="(action, i) in actions.slice(run.actions.length)" :key="`todo-${i}`">
          <span class="ui-run__step ui-run__step--todo">
            <span class="ui-run__n">{{ run.actions.length + i + 1 }}</span>
            <span>–</span>
            <b>{{ LABELS[action.kind] }}</b>
            <span class="ui-run__what">{{ describe(action) }}</span>
            <span class="ui-run__muted">non jouée</span>
          </span>
        </li>
      </ol>
      <template v-if="item.extracted.length > 0">
        <p class="ui-run__label">Extrait pour les étapes suivantes</p>
        <ul class="ui-run__list">
          <li v-for="value in item.extracted" :key="value.name">
            <code>{{ value.name }}</code> ← {{ value.value ?? "—" }}
          </li>
        </ul>
      </template>
      <p class="ui-run__muted">
        {{ run.browser }} · {{ run.headless ? "sans fenêtre" : "avec fenêtre" }} ·
        {{ run.actions.filter((a) => a.capture).length }} captures sur ce poste
      </p>
    </template>

    <ol v-else-if="tab === 'actions'" class="ui-run__list">
      <li v-for="(result, i) in run.actions" :key="i" class="ui-run__detail">
        <span :class="result.ok ? 'ui-run__ok' : 'ui-run__ko'">{{ result.ok ? "✓" : "✕" }}</span>
        {{ i + 1 }}. <b>{{ LABELS[actions[i]?.kind ?? "open"] }}</b> {{ describe(actions[i]) }}
        <span class="ui-run__muted">· {{ formatMs(result.durationMs) }}</span>
        <span v-if="result.value !== undefined" class="ui-run__muted">
          · lu « {{ result.value }} »</span
        >
        <p v-if="result.message" class="ui-run__error">{{ result.message }}</p>
      </li>
    </ol>

    <template v-else-if="tab === 'console'">
      <p v-if="run.console.length === 0" class="ui-run__muted">La page n'a rien écrit.</p>
      <ul v-else class="ui-run__list ui-run__mono">
        <li
          v-for="(line, i) in run.console"
          :key="i"
          :class="{ 'ui-run__ko': line.level === 'error' }"
        >
          <span class="ui-run__muted">{{ line.level }}</span> {{ line.text }}
        </li>
      </ul>
    </template>

    <template v-else>
      <p v-if="run.network.length === 0" class="ui-run__muted">Aucune requête.</p>
      <ul v-else class="ui-run__list ui-run__mono">
        <li
          v-for="(request, i) in run.network"
          :key="i"
          :class="{ 'ui-run__ko': request.status !== undefined && request.status >= 400 }"
        >
          {{ `${request.method} ${request.url} · ${String(request.status ?? "sans réponse")}` }}
        </li>
      </ul>
    </template>
  </div>
  <p v-else class="ui-run__muted">{{ item.error ?? "Pas d'exécution gardée." }}</p>
</template>

<style scoped>
.ui-run {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.ui-run__page {
  margin: 0;
  overflow: hidden;
  font-size: var(--text-small);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ui-run__url {
  font-family: var(--font-mono);
}

.ui-run__title {
  color: var(--color-muted);
}

.ui-run__shot {
  display: grid;
  gap: 4px;
  margin: 0;
}

.ui-run__image {
  width: 100%;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.ui-run__steps,
.ui-run__list {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ui-run__step {
  display: grid;
  grid-template-columns: 16px 16px auto 1fr auto;
  gap: 6px;
  align-items: baseline;
  width: 100%;
  min-height: 1.5rem;
  padding: 2px 4px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: inherit;
  color: var(--color-text);
  text-align: left;
  cursor: pointer;
}

.ui-run__step:hover {
  background-color: var(--color-chip);
}

.ui-run__step--shown {
  background-color: var(--color-accent-soft);
}

.ui-run__step--todo {
  color: var(--color-muted);
  cursor: default;
}

.ui-run__n {
  color: var(--color-muted);
  text-align: right;
}

.ui-run__what {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ui-run__label {
  margin: 4px 0 0;
  font: 600 var(--text-caption) var(--font-mono);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.ui-run__mono {
  font-family: var(--font-mono);
  font-size: var(--text-small);
  overflow-wrap: anywhere;
}

.ui-run__detail p {
  margin: 0;
}

.ui-run__ok {
  color: var(--color-success);
}

.ui-run__ko,
.ui-run__error {
  color: var(--color-danger);
}

.ui-run__error {
  margin: 0 0 0 44px;
  font-size: var(--text-small);
}

.ui-run__muted {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
