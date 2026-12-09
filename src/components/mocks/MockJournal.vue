<script setup lang="ts">
/**
 * Journal d'un mock en direct (3.5-c, 3.5-c bis) : chaque appel reçu, la réponse renvoyée, la
 * règle appliquée et la requête d'Arnod à l'origine ; filtres (Tous, Sans règle, Sans endpoint,
 * Erreurs) et chemin ; « Créer une règle depuis cet appel », « Ajouter cet endpoint au
 * contrat… », « Copier en cURL ».
 */
import { computed, onMounted, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { shortPath } from "@/lib/mocks";
import { onTablistKeydown } from "@/lib/tablist";
import {
  type JournalFilter,
  callNote,
  callTime,
  matchesFilter,
  useMocksStore,
} from "@/stores/mocks";
import type { MockCall, MockView } from "@/types/ipc";

const props = defineProps<{ projectId: string; view: MockView }>();
const selected = defineModel<number | null>("selected", { default: null });

const mocks = useMocksStore();
const guard = useGuard();
const ids = { path: useId(), summary: useId() };

const filter = ref<JournalFilter>("all");
const search = ref("");
const adding = ref<{ method: string; path: string; summary: string } | null>(null);

const FILTERS: { id: JournalFilter; label: string }[] = [
  { id: "all", label: "Tous" },
  { id: "noRule", label: "Sans règle" },
  { id: "noEndpoint", label: "Sans endpoint" },
  { id: "errors", label: "Erreurs" },
];

const calls = computed(() => mocks.journal(props.projectId, props.view.name));
const shown = computed(() => {
  const text = search.value.trim().toLowerCase();
  return calls.value.filter(
    (c) => matchesFilter(c, filter.value) && (text === "" || c.path.toLowerCase().includes(text)),
  );
});
const count = (id: JournalFilter): number => calls.value.filter((c) => matchesFilter(c, id)).length;
const current = computed<MockCall | null>(
  () => calls.value.find((c) => c.id === selected.value) ?? null,
);

onMounted(() => {
  guard(() => mocks.loadJournal(props.projectId, props.view.name));
});

// Le dernier appel reçu est choisi tant que rien d'autre ne l'est.
watch(
  () => calls.value.length,
  () => {
    if (current.value === null) selected.value = calls.value.at(-1)?.id ?? null;
  },
  { immediate: true },
);
watch(selected, () => {
  adding.value = null;
});

function statusClass(status: number): string {
  if (status >= 400) return "journal__status--error";
  return "journal__status--ok";
}

function headersText(call: MockCall, which: "request" | "response"): string {
  const list = which === "request" ? call.requestHeaders : call.responseHeaders;
  return list
    .filter(
      (h) => !["host", "content-length", "accept", "connection"].includes(h.name.toLowerCase()),
    )
    .map((h) => `${h.name}: ${h.value}`)
    .join("\n");
}

function pretty(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

function answerNote(call: MockCall): string {
  if (call.endpoint === undefined) return "réponse du mock, la liste suit le contrat";
  if (call.rule !== undefined) return `règle ${String(call.rule)}`;
  return "exemple du contrat";
}

async function startAdding(call: MockCall): Promise<void> {
  const path = await mocks.endpointPath(props.projectId, props.view.name, call.id);
  adding.value = { method: call.method, path, summary: "" };
}

async function addEndpoint(): Promise<void> {
  const value = adding.value;
  if (!value) return;
  await mocks.addEndpoint(
    props.projectId,
    props.view.name,
    value.method,
    value.path,
    value.summary,
  );
  adding.value = null;
}

function onRowKeydown(event: KeyboardEvent, index: number): void {
  const next = event.key === "ArrowDown" ? index + 1 : event.key === "ArrowUp" ? index - 1 : null;
  if (next === null) return;
  const call = shown.value[next];
  if (!call) return;
  event.preventDefault();
  selected.value = call.id;
  const row = (event.currentTarget as HTMLElement).parentElement?.children[next];
  if (row instanceof HTMLElement) row.focus();
}
</script>

<template>
  <section class="journal" :aria-label="`Journal du mock ${view.name}`">
    <header class="journal__head">
      <h3 class="journal__title">Mock {{ view.name }}</h3>
      <span v-if="view.running" class="journal__live">
        <span class="journal__dot" aria-hidden="true" />en direct · :{{ view.spec.port }}
      </span>
      <span v-else class="journal__muted">arrêté</span>
      <span class="journal__spacer" />
      <span class="journal__muted">{{ calls.length }} appel{{ calls.length > 1 ? "s" : "" }}</span>
      <BaseButton
        variant="link"
        :disabled="calls.length === 0"
        @click="guard(() => mocks.clearJournal(projectId, view.name))"
        >Effacer</BaseButton
      >
    </header>
    <div class="journal__filters">
      <div
        class="journal__chips"
        role="tablist"
        aria-label="Filtrer le journal"
        @keydown="onTablistKeydown"
      >
        <button
          v-for="f in FILTERS"
          :key="f.id"
          type="button"
          role="tab"
          class="journal__chip"
          :aria-selected="filter === f.id"
          :tabindex="filter === f.id ? 0 : -1"
          @click="filter = f.id"
        >
          {{ f.label }} <span class="journal__chip-count">{{ count(f.id) }}</span>
        </button>
      </div>
      <input
        v-model="search"
        class="journal__search"
        type="search"
        placeholder="Filtrer par chemin…"
        aria-label="Filtrer par chemin"
      />
    </div>
    <p v-if="calls.length === 0" class="journal__empty">
      {{
        view.running
          ? `Aucun appel reçu. Les requêtes vers ${view.url} arrivent ici en direct.`
          : "Démarrez le mock : les appels qu'il reçoit arrivent ici en direct."
      }}
    </p>
    <ul v-else class="journal__list" role="listbox" aria-label="Appels reçus">
      <li
        v-for="(call, index) in shown"
        :key="call.id"
        role="option"
        class="journal__row"
        :aria-selected="call.id === selected"
        :tabindex="call.id === selected || (selected === null && index === 0) ? 0 : -1"
        @click="selected = call.id"
        @keydown="onRowKeydown($event, index)"
      >
        <span class="journal__time">{{ callTime(call.at) }}</span>
        <span class="journal__method">{{ call.method }}</span>
        <span class="journal__path">
          <span class="journal__url">{{ shortPath(view, call.path) }}</span>
          <span v-if="callNote(call)" class="journal__note"> ← {{ callNote(call) }} </span>
        </span>
        <span class="journal__status" :class="statusClass(call.status)">{{ call.status }}</span>
        <span class="journal__duration">{{ call.duration }} ms</span>
      </li>
    </ul>
    <template v-if="current">
      <div class="journal__detail">
        <div class="journal__box">
          <p class="journal__label">Reçu</p>
          <pre class="journal__code">{{
            [
              `${current.method} ${shortPath(view, current.path)}`,
              headersText(current, "request"),
              pretty(current.requestBody),
            ]
              .filter((part) => part !== "")
              .join("\n")
          }}</pre>
        </div>
        <div class="journal__box">
          <p class="journal__label">Renvoyé</p>
          <pre class="journal__code">{{
            [`${current.statusText} · ${String(current.duration)} ms`, pretty(current.responseBody)]
              .filter((part) => part !== "")
              .join("\n")
          }}</pre>
          <p class="journal__answer">{{ answerNote(current) }}</p>
        </div>
      </div>
      <form
        v-if="adding"
        class="journal__add"
        aria-label="Ajouter cet endpoint au contrat"
        @submit.prevent="guard(addEndpoint)"
      >
        <span class="journal__method">{{ adding.method }}</span>
        <input
          :id="ids.path"
          v-model="adding.path"
          class="journal__input"
          aria-label="Chemin dans le contrat"
        />
        <input
          :id="ids.summary"
          v-model="adding.summary"
          class="journal__input"
          placeholder="Description (facultatif)"
          aria-label="Description de l'endpoint"
        />
        <BaseButton type="submit">Ajouter au contrat</BaseButton>
        <BaseButton variant="link" @click="adding = null">Annuler</BaseButton>
      </form>
      <div class="journal__actions">
        <BaseButton
          v-if="current.endpoint !== undefined"
          variant="link"
          @click="guard(() => mocks.ruleFromCall(projectId, view.name, current?.id ?? 0))"
          >Créer une règle depuis cet appel</BaseButton
        >
        <BaseButton
          v-else-if="!adding"
          variant="link"
          @click="guard(() => (current ? startAdding(current) : undefined))"
          >Ajouter cet endpoint au contrat…</BaseButton
        >
        <BaseButton
          variant="link"
          @click="guard(() => mocks.copyCurl(projectId, view.name, current?.id ?? 0))"
          >Copier en cURL</BaseButton
        >
      </div>
    </template>
  </section>
</template>

<style scoped>
.journal {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  min-width: 0;
}

.journal__head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.journal__title {
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.journal__live {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  font-size: var(--text-small);
  color: var(--color-success);
}

.journal__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--radius-pill);
  background-color: var(--color-success);
}

.journal__spacer {
  flex: 1;
}

.journal__muted,
.journal__empty {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.journal__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.journal__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}

.journal__chip {
  min-height: var(--control-sm);
  padding: 0 0.625rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  font: inherit;
  font-size: var(--text-small);
  color: var(--color-text);
  background-color: var(--color-surface);
  cursor: pointer;
}

.journal__chip[aria-selected="true"] {
  border-color: var(--color-text);
  color: var(--color-surface);
  background-color: var(--color-text);
}

.journal__chip-count {
  font-family: var(--font-mono);
}

.journal__search {
  flex: 1;
  min-width: 8rem;
  margin-left: auto;
}

.journal__list {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
}

.journal__row {
  display: grid;
  grid-template-columns: auto 3.5rem 1fr auto 4rem;
  gap: 0.75rem;
  align-items: center;
  min-height: var(--control-lg);
  padding: 0.25rem 0.75rem;
  cursor: pointer;
}

.journal__row + .journal__row {
  border-top: 1px solid var(--color-border);
}

.journal__row[aria-selected="true"] {
  background-color: var(--color-accent-soft);
}

.journal__row:focus-visible,
.journal__chip:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.journal__time,
.journal__duration {
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.journal__duration {
  text-align: right;
}

.journal__method {
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.journal__path {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.journal__url {
  overflow: hidden;
  font-family: var(--font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.journal__note {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.journal__status {
  font: 600 var(--text-small) var(--font-mono);
}

.journal__status--ok {
  color: var(--color-success);
}

.journal__status--error {
  color: var(--color-danger);
}

.journal__detail {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.625rem;
}

.journal__box {
  min-width: 0;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
}

.journal__label {
  margin: 0 0 0.375rem;
  font: 600 var(--text-caption) var(--font-mono);
  text-transform: uppercase;
  color: var(--color-muted);
}

.journal__code {
  overflow: auto;
  max-height: 16rem;
  margin: 0;
  font: var(--editor-font-size, var(--text-small)) var(--editor-font, var(--font-mono));
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.journal__answer {
  margin: 0.5rem 0 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.journal__actions,
.journal__add {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.journal__add {
  flex-wrap: nowrap;
}

.journal__input {
  flex: 1;
  min-width: 0;
}
</style>
