<script setup lang="ts">
/**
 * Onglet d'un mock (3.5-b, 3.5-c) : adresse, Démarrer / Redémarrer / Arrêter, endpoints avec leur
 * réponse, délai et nombre d'appels, règles de l'endpoint choisi ; « Journal » : le dernier run du
 * projet à gauche, le journal du mock en direct à droite. Les réglages s'enregistrent seuls.
 */
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from "vue";

import MockJournal from "@/components/mocks/MockJournal.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { useGuard } from "@/composables/useGuard";
import { OPERATORS } from "@/lib/assertions";
import {
  callExplanation,
  callOf,
  delayText,
  endpointAnswer,
  failureOf,
  ruleAnswer,
  rulesCount,
} from "@/lib/mocks";
import { onTablistKeydown } from "@/lib/tablist";
import { callTime, useMocksStore } from "@/stores/mocks";
import { useWorkbenchStore } from "@/stores/workbench";
import type { FlowCheck, MockRule, MockSpec, RunItem, Scalar } from "@/types/ipc";

const props = defineProps<{ projectId: string; name: string }>();

/** Enregistrement après la dernière modification, comme une requête (`AUTOSAVE_MS`). */
const SAVE_MS = 500;

const mocks = useMocksStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const ids = { port: useId(), env: useId() };

const view = computed(() => mocks.find(props.projectId, props.name));
const tab = ref<"endpoints" | "journal">("endpoints");
const chosen = ref<string | null>(null);
const draft = ref<MockSpec | null>(null);
const selectedCall = ref<number | null>(null);
const chosenItem = ref<string | null>(null);
let timer: ReturnType<typeof setTimeout> | null = null;

/** Copie sans les mandataires de Vue (`structuredClone` les refuse). */
function copy(spec: MockSpec): MockSpec {
  return JSON.parse(JSON.stringify(spec)) as MockSpec;
}

onMounted(() => {
  if (!view.value) guard(() => mocks.load(props.projectId));
});

watch(
  () => view.value?.spec,
  (spec) => {
    if (spec && timer === null) draft.value = copy(spec);
  },
  { immediate: true, deep: true },
);

const endpoint = computed(() => {
  const list = view.value?.endpoints ?? [];
  return list.find((e) => e.key === chosen.value) ?? list[0] ?? null;
});
const rules = computed<MockRule[]>(() => {
  const key = endpoint.value?.key;
  if (!key || !draft.value) return [];
  return draft.value.endpoints[key]?.rules ?? [];
});

const sinceText = computed(() =>
  view.value?.since === undefined ? "" : callTime(view.value.since).slice(0, 5),
);

function flush(): void {
  if (timer === null) return;
  clearTimeout(timer);
  timer = null;
  const spec = draft.value;
  if (spec) guard(() => mocks.save(props.projectId, props.name, copy(spec)));
}

onBeforeUnmount(flush);

function edit(change: (spec: MockSpec) => void): void {
  const spec = draft.value;
  if (!spec) return;
  change(spec);
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(flush, SAVE_MS);
}

function editEndpoint(
  key: string,
  change: (e: { delay: number; rules: MockRule[] }) => void,
): void {
  edit((spec) => {
    const current = spec.endpoints[key] ?? { delay: 0, rules: [] };
    change(current);
    spec.endpoints[key] = current;
  });
}

function setDelay(key: string, text: string): void {
  const value = Math.max(0, Math.round(Number(text) || 0));
  editEndpoint(key, (e) => (e.delay = value));
}

function addRule(): void {
  const key = endpoint.value?.key;
  if (!key) return;
  editEndpoint(key, (e) =>
    e.rules.push({
      when: { target: "body.", operator: "equals", value: "" },
      status: 400,
      body: "",
      note: "",
    }),
  );
}

function editRule(index: number, change: (rule: MockRule) => void): void {
  const key = endpoint.value?.key;
  if (!key) return;
  editEndpoint(key, (e) => {
    const rule = e.rules[index];
    if (rule) change(rule);
  });
}

function removeRule(index: number): void {
  const key = endpoint.value?.key;
  if (!key) return;
  editEndpoint(key, (e) => e.rules.splice(index, 1));
}

/** Valeur saisie d'une condition : un nombre, un booléen, sinon un texte. */
function scalarOf(text: string): Scalar {
  const trimmed = text.trim();
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if (trimmed === "true" || trimmed === "false") return trimmed === "true";
  return text;
}

function valueText(check: FlowCheck): string {
  return check.value === undefined || check.value === null ? "" : String(check.value);
}

function needsValue(check: FlowCheck): boolean {
  return ![
    "exists",
    "isUndefined",
    "isNull",
    "isEmpty",
    "isNotEmpty",
    "isTruthy",
    "isFalsy",
  ].includes(check.operator);
}

async function copyUrl(): Promise<void> {
  if (view.value) await navigator.clipboard.writeText(view.value.url);
}

// --- Journal : le dernier run du projet à gauche (3.5-c) -----------------------------------

const run = computed(() => workbench.runs[props.projectId] ?? null);
const runItems = computed<RunItem[]>(() =>
  (run.value?.items ?? []).filter((i) => i.kind === "request"),
);
const passed = computed(() => runItems.value.filter((i) => i.status === "passed").length);
const failed = computed(
  () => runItems.value.filter((i) => i.status === "failed" || i.status === "error").length,
);
const duration = computed(() => {
  const r = run.value;
  if (!r?.finishedAt) return "";
  return `${((r.finishedAt - r.startedAt) / 1000).toFixed(1).replace(".", ",")} s`;
});
const item = computed(
  () =>
    runItems.value.find((i) => `${i.path}#${String(i.stepId)}` === chosenItem.value) ??
    runItems.value.find((i) => i.status === "failed" || i.status === "error") ??
    null,
);
const itemCall = computed(() =>
  item.value ? callOf(mocks.journal(props.projectId, props.name), item.value) : null,
);

function chooseItem(i: RunItem): void {
  chosenItem.value = `${i.path}#${String(i.stepId)}`;
  const call = callOf(mocks.journal(props.projectId, props.name), i);
  if (call) selectedCall.value = call.id;
}

function mark(i: RunItem): string {
  if (i.status === "passed") return "✓";
  if (i.status === "failed" || i.status === "error") return "✕";
  return "·";
}

function rerun(): void {
  const r = run.value;
  if (r) guard(() => workbench.runFolder(props.projectId, r.folder, false, true));
}
</script>

<template>
  <div class="mock">
    <p class="mock__crumbs">Mocks / {{ name }}</p>
    <p v-if="!view" class="mock__muted">Ce mock n'existe plus dans le projet.</p>
    <template v-else>
      <header class="mock__head">
        <h2 class="mock__title">Mock {{ view.name }}</h2>
        <span class="mock__contract">
          {{ view.contractTitle
          }}<template v-if="view.contractVersion"> v{{ view.contractVersion }}</template>
        </span>
        <span v-if="view.running" class="mock__state mock__state--on">
          <span class="mock__dot" aria-hidden="true" />En cours depuis {{ sinceText }}
        </span>
        <span v-else class="mock__state">Arrêté</span>
        <span class="mock__spacer" />
        <template v-if="view.running">
          <BaseButton @click="guard(() => mocks.restart(projectId, name))">Redémarrer</BaseButton>
          <BaseButton variant="danger" @click="guard(() => mocks.stop(projectId, name))"
            >■ Arrêter</BaseButton
          >
        </template>
        <BaseButton
          v-else
          variant="primary"
          :disabled="view.error !== undefined"
          @click="guard(() => mocks.start(projectId, name))"
          >▶ Démarrer</BaseButton
        >
        <BaseButton variant="link" @click="guard(() => mocks.remove(projectId, name))"
          >Supprimer</BaseButton
        >
      </header>
      <p v-if="view.error" class="mock__error" role="alert">{{ view.error }}</p>
      <div class="mock__address">
        <span class="mock__url">
          <code>{{ view.url }}</code>
          <BaseButton variant="link" @click="guard(copyUrl)">Copier</BaseButton>
          <BaseButton
            variant="link"
            :disabled="!view.running"
            @click="guard(() => mocks.openInBrowser(projectId, name))"
            >Ouvrir ↗</BaseButton
          >
        </span>
        <span v-for="use in view.usedBy" :key="use.environment + use.variable" class="mock__use">
          Utilisé par l'environnement <strong>{{ use.environment }}</strong> :
          <code>{{ use.variable }}</code> pointe ici
        </span>
      </div>

      <div class="mock__tabs" role="tablist" aria-label="Vues du mock" @keydown="onTablistKeydown">
        <button
          type="button"
          role="tab"
          class="mock__tab"
          :aria-selected="tab === 'endpoints'"
          :tabindex="tab === 'endpoints' ? 0 : -1"
          @click="tab = 'endpoints'"
        >
          Endpoints
        </button>
        <button
          type="button"
          role="tab"
          class="mock__tab"
          :aria-selected="tab === 'journal'"
          :tabindex="tab === 'journal' ? 0 : -1"
          @click="tab = 'journal'"
        >
          Journal · {{ view.calls }}
        </button>
      </div>

      <div v-if="tab === 'endpoints'" class="mock__panel" role="tabpanel" aria-label="Endpoints">
        <table class="mock__table">
          <thead>
            <tr>
              <th scope="col" class="mock__col-method">
                <span class="visually-hidden">Méthode</span>
              </th>
              <th scope="col">Endpoint</th>
              <th scope="col">Réponse</th>
              <th scope="col">Délai</th>
              <th scope="col" class="mock__num">Appels</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="e in view.endpoints"
              :key="e.key"
              class="mock__row"
              :aria-selected="endpoint?.key === e.key"
              @click="chosen = e.key"
            >
              <td class="mock__method">{{ e.method }}</td>
              <td>
                <button type="button" class="mock__path" @click.stop="chosen = e.key">
                  {{ e.path }}
                </button>
                <span v-if="e.summary" class="mock__summary">{{ e.summary }}</span>
              </td>
              <td>
                <span class="mock__status">{{ e.status }}</span>
                {{ endpointAnswer(e) }}
                <span v-if="rulesCount(e)" class="mock__rules-count">{{ rulesCount(e) }}</span>
              </td>
              <td>
                <label class="mock__delay">
                  <input
                    type="number"
                    min="0"
                    step="10"
                    :value="draft?.endpoints[e.key]?.delay ?? 0"
                    :aria-label="`Délai de ${e.method} ${e.path}, en millisecondes`"
                    :title="delayText(e.delay)"
                    @click.stop
                    @input="setDelay(e.key, ($event.target as HTMLInputElement).value)"
                  />
                  ms
                </label>
              </td>
              <td class="mock__num">{{ e.calls }}</td>
            </tr>
          </tbody>
        </table>

        <section
          v-if="endpoint"
          class="mock__rules"
          :aria-label="`Règles de ${endpoint.method} ${endpoint.path}`"
        >
          <header class="mock__rules-head">
            <h3 class="mock__rules-title">Règles de {{ endpoint.method }} {{ endpoint.path }}</h3>
            <span class="mock__muted">évaluées dans l'ordre, sinon l'exemple du contrat</span>
            <span class="mock__spacer" />
            <BaseButton variant="link" @click="addRule">+ Règle</BaseButton>
          </header>
          <ol class="mock__rule-list">
            <li v-for="(rule, index) in rules" :key="index" class="mock__rule">
              <span class="mock__kw">SI</span>
              <input
                class="mock__input mock__input--target"
                :value="rule.when.target"
                :aria-label="`Règle ${index + 1} : cible (body.…, headers.… ou XPath)`"
                @input="
                  editRule(
                    index,
                    (r) => (r.when.target = ($event.target as HTMLInputElement).value),
                  )
                "
              />
              <select
                class="mock__select"
                :value="rule.when.operator"
                :aria-label="`Règle ${index + 1} : opérateur`"
                @change="
                  editRule(
                    index,
                    (r) =>
                      (r.when.operator = ($event.target as HTMLSelectElement)
                        .value as FlowCheck['operator']),
                  )
                "
              >
                <option v-for="o in OPERATORS" :key="o.id" :value="o.id">{{ o.label }}</option>
              </select>
              <input
                v-if="needsValue(rule.when)"
                class="mock__input"
                :value="valueText(rule.when)"
                :aria-label="`Règle ${index + 1} : valeur`"
                @input="
                  editRule(
                    index,
                    (r) => (r.when.value = scalarOf(($event.target as HTMLInputElement).value)),
                  )
                "
              />
              <span v-else aria-hidden="true" />
              <span class="mock__arrow" aria-hidden="true">→</span>
              <input
                class="mock__input mock__input--status"
                type="number"
                min="100"
                max="599"
                :value="rule.status"
                :aria-label="`Règle ${index + 1} : statut renvoyé`"
                @input="
                  editRule(
                    index,
                    (r) => (r.status = Number(($event.target as HTMLInputElement).value) || 200),
                  )
                "
              />
              <input
                class="mock__input"
                :value="rule.note"
                :placeholder="ruleAnswer(rule)"
                :aria-label="`Règle ${index + 1} : libellé de la réponse`"
                @input="
                  editRule(index, (r) => (r.note = ($event.target as HTMLInputElement).value))
                "
              />
              <RowRemoveButton
                :label="`Retirer la règle ${index + 1}`"
                @click="removeRule(index)"
              />
              <details class="mock__body">
                <summary>Corps de la réponse{{ rule.body ? "" : " (vide)" }}</summary>
                <textarea
                  class="mock__textarea"
                  :value="rule.body"
                  rows="4"
                  spellcheck="false"
                  :aria-label="`Règle ${index + 1} : corps de la réponse`"
                  @input="
                    editRule(index, (r) => (r.body = ($event.target as HTMLTextAreaElement).value))
                  "
                />
              </details>
            </li>
            <li class="mock__rule mock__rule--else">
              <span class="mock__kw">SINON</span>
              <span class="mock__else">{{ endpointAnswer(endpoint) }}</span>
              <span class="mock__spacer" />
              <span class="mock__status">{{ endpoint.status }}</span>
            </li>
          </ol>
        </section>

        <div v-if="draft" class="mock__settings">
          <label class="mock__setting" :for="ids.port">Port</label>
          <input
            :id="ids.port"
            class="mock__input mock__input--status"
            type="number"
            min="1"
            max="65535"
            :value="draft.port"
            @change="
              edit((s) => (s.port = Number(($event.target as HTMLInputElement).value) || s.port))
            "
          />
          <span v-if="draft.environment" class="mock__muted">
            Démarré avec chaque run sur <strong>{{ draft.environment }}</strong> ; s'arrête à la
            fermeture d'Arnod.
          </span>
          <span v-else class="mock__muted">S'arrête à la fermeture d'Arnod.</span>
        </div>
      </div>

      <div v-else class="mock__panel mock__panel--split" role="tabpanel" aria-label="Journal">
        <section class="mock__run" aria-label="Tests contre le mock">
          <template v-if="run">
            <header class="mock__run-head">
              <h3 class="mock__run-title">
                {{ run.folder ? `Dossier ${run.folder.split("/").at(-1)}` : "Run du projet" }}
              </h3>
              <span class="mock__muted">environnement {{ run.environment }}</span>
              <span class="mock__spacer" />
              <BaseButton :disabled="!run.finished" @click="rerun">▶ Exécuter</BaseButton>
            </header>
            <p class="mock__score">
              <strong>{{ passed }} / {{ runItems.length }}</strong>
              <span v-if="failed > 0" class="mock__failed"
                >{{ failed }} échec{{ failed > 1 ? "s" : "" }}</span
              >
              <span class="mock__muted">{{ duration }}</span>
            </p>
            <ul class="mock__items">
              <li v-for="i in runItems" :key="`${i.path}#${i.stepId}`">
                <button
                  type="button"
                  class="mock__item"
                  :aria-pressed="item === i"
                  @click="chooseItem(i)"
                >
                  <span
                    class="mock__mark"
                    :class="{ 'mock__mark--bad': i.status === 'failed' || i.status === 'error' }"
                    aria-hidden="true"
                    >{{ mark(i) }}</span
                  >
                  <span class="mock__method">{{ i.method }}</span>
                  <span class="mock__item-name">{{ i.name }}</span>
                  <span class="mock__muted">{{
                    i.durationMs === null ? "" : `${i.durationMs} ms`
                  }}</span>
                </button>
              </li>
            </ul>
            <div
              v-if="item && (item.status === 'failed' || item.status === 'error')"
              class="mock__failure"
            >
              <p class="mock__failure-title">✕ {{ failureOf(item) }}</p>
              <p v-if="itemCall" class="mock__failure-text">
                {{ callExplanation(itemCall, view) }}
              </p>
            </div>
          </template>
          <p v-else class="mock__muted">
            Lancez un test ou un dossier
            {{ view.spec.environment ? `sur ${view.spec.environment}` : "qui vise ce mock" }} : ses
            résultats s'affichent ici, ses appels dans le journal.
          </p>
        </section>
        <MockJournal v-model:selected="selectedCall" :project-id="projectId" :view="view" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.mock {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.mock__crumbs,
.mock__muted {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.mock__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.mock__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.mock__contract {
  padding: 0 0.375rem;
  border-radius: var(--radius-sm);
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-family-calls-text);
  background-color: var(--color-family-calls-bg);
}

.mock__state {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.125rem 0.625rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.mock__state--on {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.mock__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--radius-pill);
  background-color: var(--color-success);
}

.mock__spacer {
  flex: 1;
}

.mock__error {
  margin: 0;
  color: var(--color-danger);
}

.mock__address {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.mock__url {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0 0.625rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
}

.mock__use {
  font-size: var(--text-body);
}

.mock__tabs {
  display: flex;
  gap: 0.25rem;
  border-bottom: 1px solid var(--color-border);
}

.mock__tab {
  min-height: var(--control-md);
  padding: 0 0.75rem;
  border: 0;
  border-bottom: 2px solid transparent;
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.mock__tab[aria-selected="true"] {
  border-bottom-color: var(--color-accent);
  font-weight: 600;
  color: var(--color-text);
}

.mock__tab:focus-visible,
.mock__path:focus-visible,
.mock__item:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.mock__panel {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
}

.mock__panel--split {
  display: grid;
  grid-template-columns: minmax(16rem, 1fr) minmax(20rem, 1.3fr);
  align-items: start;
  gap: 1.25rem;
}

.mock__table {
  width: 100%;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  border-collapse: separate;
  border-spacing: 0;
  background-color: var(--color-surface);
}

.mock__table th {
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid var(--color-border);
  font: 600 var(--text-caption) var(--font-mono);
  text-align: left;
  text-transform: uppercase;
  color: var(--color-muted);
}

.mock__table td {
  padding: 0.375rem 0.75rem;
  vertical-align: middle;
}

.mock__row + .mock__row td {
  border-top: 1px solid var(--color-border);
}

.mock__row {
  cursor: pointer;
}

.mock__row[aria-selected="true"] td {
  background-color: var(--color-accent-soft);
}

.mock__col-method {
  width: 4rem;
}

.mock__method {
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.mock__path {
  padding: 0;
  border: 0;
  font: var(--text-body) var(--font-mono);
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.mock__summary {
  display: block;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.mock__status {
  font: 600 var(--text-small) var(--font-mono);
  color: var(--color-success);
}

.mock__rules-count {
  font-size: var(--text-small);
  color: var(--color-link);
}

.mock__delay {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.mock__delay input {
  width: 4.5rem;
}

.mock__num {
  text-align: right;
}

.mock__rules {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.mock__rules-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
}

.mock__rules-title {
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.mock__rule-list {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mock__rule {
  display: grid;
  grid-template-columns:
    auto minmax(7rem, 1.3fr) minmax(7rem, 1fr) minmax(4rem, 0.8fr) auto 4.5rem
    minmax(7rem, 1.3fr) auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.375rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
}

.mock__rule--else {
  display: flex;
  border-style: dashed;
  background-color: transparent;
}

.mock__kw {
  width: 3rem;
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.mock__else {
  color: var(--color-muted);
}

.mock__input {
  min-width: 0;
}

.mock__input--target {
  font-family: var(--font-mono);
}

.mock__input--status {
  width: 4.5rem;
}

.mock__arrow {
  color: var(--color-muted);
}

.mock__body {
  grid-column: 2 / -1;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.mock__textarea {
  box-sizing: border-box;
  width: 100%;
  margin-top: 0.25rem;
  font: var(--editor-font-size, var(--text-small)) var(--editor-font, var(--font-mono));
}

.mock__settings {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.mock__setting {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.mock__run {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.mock__run-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
}

.mock__run-title {
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.mock__score {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  margin: 0;
  font-size: var(--text-title);
}

.mock__failed {
  font-size: var(--text-body);
  color: var(--color-danger);
}

.mock__items {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
}

.mock__items li + li {
  border-top: 1px solid var(--color-border);
}

.mock__item {
  display: grid;
  grid-template-columns: 1rem 3.5rem 1fr auto;
  gap: 0.5rem;
  align-items: center;
  width: 100%;
  min-height: var(--control-lg);
  padding: 0 0.75rem;
  border: 0;
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.mock__item[aria-pressed="true"] {
  background-color: var(--color-accent-soft);
}

.mock__mark {
  color: var(--color-success);
}

.mock__mark--bad {
  color: var(--color-danger);
}

.mock__item-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mock__failure {
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-md);
  background-color: var(--color-danger-soft);
}

.mock__failure-title {
  margin: 0;
  font-weight: 600;
  color: var(--color-danger);
}

.mock__failure-text {
  margin: 0.25rem 0 0;
}
</style>
