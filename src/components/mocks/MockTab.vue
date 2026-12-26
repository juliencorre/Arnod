<script setup lang="ts">
/**
 * Page d'un mock (3.5-b, 3.5-c ; docs/plan-meme-barre.md, MB1). Sa barre : son contrat, son état,
 * « ▶ Démarrer » ou « Arrêter » ; redémarrer, ouvrir dans le navigateur, effacer le journal et
 * supprimer sont sous « ⋯ ». « Endpoints » : leur réponse, leur délai et leurs appels, les règles de
 * celui choisi, le port. « Journal » : le dernier run du projet à gauche, les appels reçus en direct
 * à droite. Les réglages s'enregistrent seuls.
 */
import { computed, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from "vue";

import MockJournal from "@/components/mocks/MockJournal.vue";
import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import IconButton from "@/components/ui/IconButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import TabRow from "@/components/ui/TabRow.vue";
import type { RowTab } from "@/components/ui/tabs";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { OPERATORS } from "@/lib/assertions";
import { formatDuration } from "@/lib/format";
import {
  callExplanation,
  callOf,
  delayText,
  endpointAnswer,
  failureOf,
  ruleAnswer,
  rulesCount,
} from "@/lib/mocks";
import { isBad, runCounts, runVerdict } from "@/lib/status";
import { vTitleIfCut } from "@/lib/truncate";
import { callTime, useMocksStore } from "@/stores/mocks";
import { useWorkbenchStore } from "@/stores/workbench";
import type { FlowCheck, MockRule, MockSpec, RunItem, Scalar } from "@/types/ipc";

const props = defineProps<{ projectId: string; name: string }>();

/** Enregistrement après la dernière modification, comme une requête (`AUTOSAVE_MS`). */
const SAVE_MS = 500;

const mocks = useMocksStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const ids = { title: useId(), panel: useId(), port: useId(), help: useId() };
const root = useTemplateRef<HTMLElement>("root");
/** Une règle tient sur une ligne, le run à côté du journal ; à l'étroit, l'un sous l'autre. */
const narrow = useNarrow(() => root.value, 44);

const view = computed(() => mocks.find(props.projectId, props.name));

type MockPart = "endpoints" | "journal";
const tab = ref<MockPart>("endpoints");
const tabs = computed<RowTab<MockPart>[]>(() => [
  { id: "endpoints", label: "Endpoints" },
  { id: "journal", label: "Journal", count: view.value?.calls ?? 0 },
]);
const tabId = (id: MockPart): string => `${ids.panel}-${id}`;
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

/** « ● En cours depuis 10:12 », ou « Arrêté ». */
const state = computed(() =>
  view.value?.since === undefined
    ? ({ text: "Arrêté", tone: "muted" } as const)
    : ({
        text: `● En cours depuis ${callTime(view.value.since).slice(0, 5)}`,
        tone: "ok",
      } as const),
);

const menu = computed<MenuItem[]>(() => [
  ...(view.value?.running
    ? [
        { id: "restart", label: "Redémarrer" },
        { id: "open", label: "Ouvrir dans le navigateur" },
      ]
    : []),
  ...(view.value && view.value.calls > 0 ? [{ id: "clear", label: "Effacer le journal" }] : []),
  { id: "delete", label: "Supprimer", tone: "danger", separatorBefore: true },
]);

function onMenu(id: string): void {
  const { projectId, name } = props;
  if (id === "restart") guard(() => mocks.restart(projectId, name));
  else if (id === "open") guard(() => mocks.openInBrowser(projectId, name));
  else if (id === "clear") guard(() => mocks.clearJournal(projectId, name));
  else guard(() => mocks.remove(projectId, name));
}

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
/** Le verdict du run entier, comme dans son onglet ; dessous, seules ses requêtes sont listées. */
const verdict = computed(() =>
  run.value ? runVerdict(run.value, runCounts(run.value.items)) : null,
);
/** « Local · 0,9 s » : l'environnement du run et sa durée. */
const runMeta = computed(() => {
  const r = run.value;
  if (!r) return "";
  const duration = r.finishedAt ? [formatDuration(r.finishedAt - r.startedAt)] : [];
  return [r.environment, ...duration].join(" · ");
});
const item = computed(
  () =>
    runItems.value.find((i) => `${i.path}#${String(i.stepId)}` === chosenItem.value) ??
    runItems.value.find(isBad) ??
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
  if (isBad(i)) return "✕";
  return "·";
}

function rerun(): void {
  const r = run.value;
  if (r) guard(() => workbench.runFolder(props.projectId, r.folder, false, true));
}
</script>

<template>
  <section
    ref="root"
    class="page mock"
    :class="{ 'mock--narrow': narrow }"
    :aria-labelledby="ids.title"
  >
    <p v-if="!view" class="mock__gone">Ce mock n'existe plus dans le projet.</p>
    <template v-else>
      <PageBar
        :title-id="ids.title"
        :title="view.name"
        :crumbs="[{ label: 'Mocks' }]"
        :menu="menu"
        :menu-label="`Actions sur le mock ${view.name}`"
        @menu="onMenu"
      >
        <template #facts="{ narrow: tight }">
          <BarFact
            v-if="!tight"
            class="mock__contract"
            :text="`${view.contractTitle}${view.contractVersion ? ` v${view.contractVersion}` : ''}`"
          />
          <BarFact
            class="mock__state"
            :class="{ 'mock__state--on': view.running }"
            role="status"
            v-bind="state"
          />
        </template>
        <template #main>
          <BaseButton v-if="view.running" @click="guard(() => mocks.stop(projectId, name))"
            >Arrêter</BaseButton
          >
          <BaseButton
            v-else
            variant="primary"
            :disabled="view.error !== undefined"
            @click="guard(() => mocks.start(projectId, name))"
            >▶ Démarrer</BaseButton
          >
        </template>
      </PageBar>
      <TabRow
        v-model="tab"
        page
        label="Vues du mock"
        :tabs="tabs"
        :panel="ids.panel"
        :tab-id="tabId"
        tab-class="mock__tab"
      >
        <span class="mock__url">
          <code v-title-if-cut>{{ view.url }}</code>
          <IconButton icon="copy" label="Copier l'adresse" @click="guard(copyUrl)" />
        </span>
      </TabRow>

      <div
        v-if="tab === 'endpoints'"
        :id="ids.panel"
        class="page__body mock__body"
        role="tabpanel"
        :aria-labelledby="tabId('endpoints')"
      >
        <p v-if="view.error" class="mock__error" role="alert">{{ view.error }}</p>
        <div class="page__card">
          <table class="page__table">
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
        </div>

        <section
          v-if="endpoint"
          class="mock__rules"
          :aria-label="`Règles de ${endpoint.method} ${endpoint.path}`"
        >
          <header class="page__part">
            <h3>
              Règles de {{ endpoint.method }} {{ endpoint.path }}
              <span class="page__count">{{ rules.length }}</span>
            </h3>
            <HelpButton label="À propos des règles">
              <p>
                Elles sont lues dans l'ordre : la première qui correspond à l'appel donne la
                réponse. Sinon, le mock renvoie l'exemple du contrat.
              </p>
            </HelpButton>
            <BaseButton variant="link" class="mock__add" @click="addRule">+ Règle</BaseButton>
          </header>
          <ol class="mock__rule-list">
            <li v-for="(rule, index) in rules" :key="index" class="mock__rule">
              <span class="mock__kw">Si</span>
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
              <details class="mock__answer">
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
              <span class="mock__kw">Sinon</span>
              <span class="mock__else">{{ endpointAnswer(endpoint) }}</span>
              <span class="mock__status">{{ endpoint.status }}</span>
            </li>
          </ol>
        </section>

        <div v-if="draft" class="mock__settings">
          <label :for="ids.port">Port</label>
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
          <p class="mock__use">
            <template v-for="use in view.usedBy" :key="use.environment + use.variable">
              Utilisé par l'environnement <strong>{{ use.environment }}</strong> (<code>{{
                use.variable
              }}</code
              >).
            </template>
            {{
              draft.environment
                ? `Démarré avec chaque run sur ${draft.environment}, arrêté à la fermeture d'Arnod.`
                : "Arrêté à la fermeture d'Arnod."
            }}
          </p>
        </div>
      </div>

      <div
        v-else
        :id="ids.panel"
        class="page__split"
        :class="{ 'page__split--stacked': narrow }"
        role="tabpanel"
        :aria-labelledby="tabId('journal')"
      >
        <section class="page__list mock__run" aria-label="Tests contre le mock">
          <template v-if="run && verdict">
            <header class="mock__run-head">
              <div class="mock__run-text">
                <h3 v-title-if-cut class="mock__run-title">
                  {{ run.folder ? `Dossier ${run.folder.split("/").at(-1)}` : "Run du projet" }}
                </h3>
                <p class="mock__score">
                  <BarFact v-bind="verdict" /> <span class="mock__muted">{{ runMeta }}</span>
                </p>
              </div>
              <BaseButton :disabled="!run.finished" @click="rerun">▶ Exécuter</BaseButton>
            </header>
            <p v-if="runItems.length === 0" class="mock__muted">
              Ce run n'a envoyé aucune requête.
            </p>
            <ul v-else class="mock__items">
              <li v-for="i in runItems" :key="`${i.path}#${i.stepId}`">
                <button
                  type="button"
                  class="mock__item"
                  :aria-pressed="item === i"
                  @click="chooseItem(i)"
                >
                  <span
                    class="mock__mark"
                    :class="{ 'mock__mark--bad': isBad(i) }"
                    aria-hidden="true"
                    >{{ mark(i) }}</span
                  >
                  <span class="mock__method">{{ i.method }}</span>
                  <span v-title-if-cut class="mock__item-name">{{ i.name }}</span>
                  <span class="mock__muted">{{
                    i.durationMs === null ? "" : `${i.durationMs} ms`
                  }}</span>
                </button>
              </li>
            </ul>
            <div v-if="item && isBad(item)" class="mock__failure">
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
        <MockJournal
          v-model:selected="selectedCall"
          class="page__detail"
          :project-id="projectId"
          :view="view"
        />
      </div>
    </template>
  </section>
</template>

<style scoped>
.mock__gone {
  margin: 1.25rem;
  color: var(--color-muted);
}

.mock__body {
  background-color: var(--color-surface);
}

/* L'adresse du mock, au bout des onglets. */
.mock__url {
  display: flex;
  gap: 0.25rem;
  align-items: center;
  min-width: 0;
  margin-left: auto;
}

.mock__url code {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mock__row {
  cursor: pointer;
}

.mock__row[aria-selected="true"] {
  background-color: var(--color-accent-soft);
}

.mock__path {
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  font-family: var(--font-mono);
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.mock__add {
  margin-left: auto;
}

.mock__kw {
  min-width: 2.25rem;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

/* Ce que renvoie le mock quand aucune règle ne correspond. */
.mock__rule--else {
  display: flex;
  border-style: dashed;
}

.mock__else {
  flex: 1;
  color: var(--color-muted);
}

.mock__use {
  margin: 0;
  color: var(--color-muted);
}

/* Le dernier run du projet, à gauche des appels reçus. */
.mock__run {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: clamp(16rem, 38%, 24rem);
  padding: 0.75rem 1.25rem;
}

.mock__run > * {
  flex: none;
}

.mock__run-head {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.mock__run-text {
  flex: 1;
  min-width: 0;
}

.mock__run-title {
  overflow: hidden;
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mock__score {
  display: flex;
  gap: 0.375rem;
  align-items: baseline;
  margin: 0;
}

.mock__muted {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.mock__error {
  margin: 0;
  color: var(--color-danger);
}

.mock__item:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.mock__col-method {
  width: 4rem;
}

.mock__method {
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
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

/* Le corps de la réponse, sous la ligne de sa règle. */
.mock__answer {
  grid-column: 2 / -1;
  font-size: var(--text-small);
  color: var(--color-muted);
}

/* À l'étroit, une règle passe à la ligne. */
.mock--narrow .mock__rule {
  display: flex;
  flex-wrap: wrap;
}

.mock--narrow .mock__rule > :is(.mock__input:not(.mock__input--status), .mock__select) {
  flex: 1 1 7rem;
  min-width: 0;
}

.mock--narrow .mock__answer {
  flex: 1 1 100%;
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
