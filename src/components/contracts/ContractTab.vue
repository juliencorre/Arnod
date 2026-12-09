<script setup lang="ts">
/**
 * Onglet d'un contrat (C5 à C10, C12) : en-tête, puis deux vues.
 * « Opérations » : opérations groupées par tag, cases à cocher pour créer les
 * requêtes manquantes, lien vers les requêtes liées et requêtes hors contrat.
 * « Source » : texte du contrat, enregistré s'il reste lisible (Ctrl+S), ou
 * remplacé par un fichier.
 *
 * Étude des parcours (S2, S3, S4, X8 ; écran 3.1-e) : le chemin du fichier en infobulle du nom ;
 * « ▶ Exécuter (N) » dans l'en-tête, secondaire, précédé de la pastille d'environnement ;
 * « Créer les requêtes (N) » masqué une fois toutes les requêtes créées (le bouton plein ne
 * devient pas « Exécuter » au même endroit) ; un filtre des opérations au-delà d'une quinzaine.
 * « Voir l'opération » d'un run (3.1-g) ouvre l'onglet sur l'opération, mise en évidence.
 */
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import SearchInput from "@/components/ui/SearchInput.vue";
import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import { CHANGE_LABELS, comparisonSummary, endpointTests } from "@/lib/review";
import { onTablistKeydown } from "@/lib/tablist";
import { fold, parseFilter } from "@/lib/treeFilter";
import { contractKey, useContractsStore } from "@/stores/contracts";
import { useInterfaceStore } from "@/stores/interface";
import { useMocksStore } from "@/stores/mocks";
import { useSecurityStore } from "@/stores/security";
import { useAgentStore } from "@/stores/agent";
import { useReviewStore } from "@/stores/review";
import { useWorkbenchStore } from "@/stores/workbench";
import type { OperationView } from "@/types/ipc";

const props = defineProps<{ projectId: string; path: string }>();

// V8 lot C (6.6-c) : la dernière comparaison du contrat, quand sa version a changé.
const review = useReviewStore();
review.ensure(props.projectId);
const comparison = computed(() => review.comparisonOf(props.projectId, props.path));
const mocks = useMocksStore();
const security = useSecurityStore();
const agent = useAgentStore();

/** Au-delà de ce nombre d'opérations, un filtre les précède (S2). */
const OPERATION_FILTER_MIN = 15;

const contracts = useContractsStore();
const shortcuts = useInterfaceStore();
const workbench = useWorkbenchStore();
const key = computed(() => contractKey(props.projectId, props.path));
const entry = computed(() => contracts.open[key.value] ?? null);
const view = computed(() => entry.value?.view ?? null);

onMounted(() => {
  void contracts.openTab(props.projectId, props.path);
  // La pastille d'environnement de l'en-tête, même projet replié (X8).
  void workbench.peekEnvironments(props.projectId);
});
watch(key, () => {
  void contracts.openTab(props.projectId, props.path);
});

const tab = computed({
  get: () => entry.value?.tab ?? "operations",
  set: (value) => {
    if (entry.value) entry.value.tab = value;
  },
});

const kindLabel = computed(() => {
  const current = view.value;
  if (!current?.kind) return "";
  return current.kind === "swagger2"
    ? `Swagger ${current.specVersion}`
    : `OpenAPI ${current.specVersion}`;
});

/** Texte du filtre des opérations (S2), propre à l'onglet. */
const filterText = ref("");

/**
 * L'opération correspond-elle au filtre ? Mêmes termes que le filtre du référentiel : une méthode
 * en capitales, `#tag` pour le début d'un tag, sinon le chemin, le résumé ou l'identifiant, sans
 * casse ni accents.
 */
function shownByFilter(operation: OperationView): boolean {
  const filter = parseFilter(filterText.value);
  if (filter === null) return true;
  if (filter.methods.some((method) => method !== operation.method)) return false;
  const tag = fold(operation.tag ?? "");
  if (!filter.tags.every((t) => tag.startsWith(t))) return false;
  const text = fold(
    [
      operation.path,
      operation.summary ?? "",
      operation.operationId ?? "",
      operation.tag ?? "",
    ].join(" "),
  );
  return filter.words.every((word) => text.includes(word));
}

const filtered = computed(() => (view.value?.operations ?? []).filter(shownByFilter));

/** Opérations groupées par tag, dans l'ordre du contrat. */
const groups = computed(() => {
  const list: { tag: string | null; operations: OperationView[] }[] = [];
  for (const operation of filtered.value) {
    let group = list.find((g) => g.tag === operation.tag);
    if (!group) {
      group = { tag: operation.tag, operations: [] };
      list.push(group);
    }
    group.operations.push(operation);
  }
  return list;
});

const total = computed(() => view.value?.operations.length ?? 0);
const linked = computed(() => view.value?.operations.filter((o) => o.request !== null).length ?? 0);
const selected = computed(() => entry.value?.selected ?? []);
const dirty = computed(() => contracts.isDirty(key.value));

function creatable(operation: OperationView): boolean {
  return operation.supported && operation.request === null;
}

/** Il reste des requêtes à créer : sinon « Créer les requêtes » disparaît (S3). */
const anyCreatable = computed(() => (view.value?.operations ?? []).some(creatable));

/** « ▶ Exécuter (N) » : son infobulle dit l'environnement du run (S4, X8). */
const runTitle = computed(() => {
  const environment = workbench.activeEnvironment(props.projectId);
  const what = `Exécuter les requêtes du contrat`;
  return environment ? `${what} sur ${environment}` : what;
});

/** Opération mise en évidence par « Voir l'opération » (3.1-g). */
const focused = ref<string | null>(null);
const root = useTemplateRef<HTMLElement>("root");

watch(
  () => [contracts.operationFocus, view.value] as const,
  async ([focus, current]) => {
    if (focus?.key !== key.value || current === null) return;
    contracts.operationFocus = null;
    tab.value = "operations";
    filterText.value = "";
    focused.value = focus.operation;
    await nextTick();
    const row = root.value?.querySelector<HTMLElement>(
      `[data-operation="${CSS.escape(focus.operation)}"]`,
    );
    row?.scrollIntoView({ block: "nearest" });
    row?.focus();
  },
  { immediate: true },
);

function groupCreatable(operations: OperationView[]): string[] {
  return operations.filter(creatable).map((o) => o.key);
}

function groupChecked(operations: OperationView[]): boolean {
  const keys = groupCreatable(operations);
  return keys.length > 0 && keys.every((k) => selected.value.includes(k));
}

function toggleGroup(operations: OperationView[]): void {
  const keys = groupCreatable(operations);
  const next = groupChecked(operations)
    ? selected.value.filter((k) => !keys.includes(k))
    : [...new Set([...selected.value, ...keys])];
  contracts.setSelection(key.value, next);
}

function methodClass(method: string): string {
  return `op__method--${method.toLowerCase()}`;
}

function openRequest(path: string): void {
  void workbench.openRequest(props.projectId, path);
}

function onSourceKeydown(event: KeyboardEvent): void {
  if (shortcuts.matches(event, "saveContract")) {
    event.preventDefault();
    void contracts.save(key.value);
  }
}
</script>

<template>
  <section ref="root" class="contract" aria-label="Contrat">
    <p v-if="entry?.loadError" class="contract__error" role="alert">{{ entry.loadError }}</p>
    <template v-else-if="view && entry">
      <header class="contract__head">
        <div class="contract__title">
          <!-- S2 : le chemin du fichier en infobulle, plus dans l'en-tête. -->
          <h2 class="contract__name" :title="view.path">{{ view.name }}</h2>
          <span v-if="view.version && !view.deduced" class="contract__version"
            >Contrat v{{ view.version }}</span
          >
          <span v-if="kindLabel" class="contract__kind">{{ kindLabel }}</span>
          <span class="contract__spacer" />
          <!-- V9 lot A (4.10-a) : l'agent propose des tests pour les opérations cochées. -->
          <BaseButton
            v-if="!view.error && view.operations.length > 0"
            aria-haspopup="dialog"
            @click="agent.openGenerate(projectId, path, view.name)"
            >Générer des tests…</BaseButton
          >
          <!-- V5 lot D (3.5-a) : simuler le service d'après ce contrat. -->
          <BaseButton
            v-if="!view.error"
            aria-haspopup="dialog"
            @click="mocks.openDialog(projectId, path)"
            >Créer un mock</BaseButton
          >
          <!-- V9 lot C (3.6-a) : contrôles de sécurité tirés du contrat (OpenAPI seulement). -->
          <BaseButton
            v-if="!view.error && view.kind !== 'wsdl' && view.operations.length > 0"
            @click="security.open(projectId, path)"
            >Sécurité…</BaseButton
          >
          <!-- X8, S4 : la pastille juste avant « ▶ Exécuter », secondaire (S3). -->
          <EnvironmentChip :project-id="projectId" />
          <BaseButton
            class="contract__run"
            :disabled="linked === 0"
            :title="runTitle"
            @click="contracts.run(key)"
          >
            ▶ Exécuter ({{ linked }})
          </BaseButton>
        </div>
        <p v-if="view.description" class="contract__description">{{ view.description }}</p>
        <p v-if="view.servers.length > 0" class="contract__servers">
          {{ view.servers.length > 1 ? "Serveurs" : "Serveur" }} :
          <code v-for="server in view.servers" :key="server">{{ server }}</code>
        </p>
        <p v-if="view.error" class="contract__error" role="alert">
          Contrat illisible : {{ view.error }} Corrigez la source.
        </p>
      </header>

      <div
        role="tablist"
        aria-label="Vues du contrat"
        class="contract__tabs"
        @keydown="onTablistKeydown"
      >
        <button
          type="button"
          role="tab"
          class="contract__tab"
          :aria-selected="tab === 'operations'"
          :tabindex="tab === 'operations' ? 0 : -1"
          @click="tab = 'operations'"
        >
          Opérations <span class="contract__badge">{{ total }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="contract__tab"
          :aria-selected="tab === 'source'"
          :tabindex="tab === 'source' ? 0 : -1"
          @click="tab = 'source'"
        >
          Source <span v-if="dirty" class="contract__dirty">●</span>
        </button>
      </div>

      <div
        v-if="tab === 'operations'"
        role="tabpanel"
        aria-label="Opérations"
        class="contract__panel"
      >
        <div class="contract__actions">
          <p class="contract__coverage">
            {{ total }} opération{{ total > 1 ? "s" : "" }} · {{ linked }} avec requête
          </p>
          <BaseButton
            v-if="anyCreatable"
            variant="primary"
            :disabled="selected.length === 0 || entry.busy"
            @click="contracts.generate(key)"
          >
            Créer les requêtes ({{ selected.length }})
          </BaseButton>
        </div>
        <section
          v-if="comparison?.comparison"
          class="compare"
          :aria-label="`Comparaison à v${comparison.comparison.previous}`"
        >
          <p class="compare__summary">{{ comparisonSummary(comparison) }}</p>
          <table v-if="comparison.comparison.endpoints.length > 0" class="compare__table">
            <thead>
              <tr>
                <th scope="col">Méthode</th>
                <th scope="col">Chemin</th>
                <th scope="col">Description</th>
                <th scope="col">Changement</th>
                <th scope="col">Tests</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="e in comparison.comparison.endpoints" :key="e.key">
                <td>
                  <span class="op__method" :class="methodClass(e.method)">{{ e.method }}</span>
                </td>
                <td>
                  <code class="op__path">{{ e.path }}</code>
                </td>
                <td class="compare__muted">{{ e.summary ?? "" }}</td>
                <td>
                  <span class="compare__kind">{{ CHANGE_LABELS[e.kind] }}</span>
                  <span v-if="e.breaking" class="compare__breaking">cassant</span>
                  <span v-for="d in e.details" :key="d" class="compare__detail">{{ d }}</span>
                </td>
                <td>
                  <button
                    v-if="endpointTests(comparison, e.key) > 0"
                    type="button"
                    class="compare__review"
                    @click="review.open(projectId)"
                  >
                    ⟲ {{ endpointTests(comparison, e.key) }} à revoir
                  </button>
                  <span v-else class="compare__muted">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </section>
        <SearchInput
          v-if="total > OPERATION_FILTER_MIN"
          v-model="filterText"
          class="contract__filter"
          label="Filtrer les opérations"
          placeholder="Filtrer : chemin, résumé, GET, #tag"
        />
        <p v-if="total === 0 && !view.error" class="contract__hint">
          Ce contrat ne décrit aucune opération : complétez-le dans « Source ».
        </p>
        <p v-else-if="filtered.length === 0 && total > 0" class="contract__hint" role="status">
          Aucune opération ne correspond au filtre.
        </p>

        <section
          v-for="group in groups"
          :key="group.tag ?? ''"
          class="group"
          :aria-label="group.tag ?? 'Sans tag'"
        >
          <div class="group__head">
            <h3 class="group__title">{{ group.tag ?? "Sans tag" }}</h3>
            <label v-if="groupCreatable(group.operations).length > 0" class="group__all">
              <input
                type="checkbox"
                :checked="groupChecked(group.operations)"
                @change="toggleGroup(group.operations)"
              />
              Tout cocher
            </label>
          </div>
          <ul class="group__list">
            <li
              v-for="operation in group.operations"
              :key="operation.key"
              class="op"
              :class="{ 'op--focused': focused === operation.key }"
              :data-operation="operation.key"
              :aria-current="focused === operation.key ? 'true' : undefined"
              :tabindex="focused === operation.key ? -1 : undefined"
            >
              <input
                v-if="creatable(operation)"
                type="checkbox"
                class="op__check"
                :checked="selected.includes(operation.key)"
                :aria-label="`Créer la requête de ${operation.key}`"
                @change="contracts.toggle(key, operation.key)"
              />
              <span
                v-else
                class="op__check op__check--done"
                :title="operation.request ? 'Requête créée' : 'Méthode non envoyable'"
                aria-hidden="true"
                >{{ operation.request ? "✓" : "–" }}</span
              >
              <span class="op__method" :class="methodClass(operation.method)">{{
                operation.method
              }}</span>
              <code class="op__path">{{ operation.path }}</code>
              <span class="op__summary">{{
                operation.summary ?? operation.operationId ?? ""
              }}</span>
              <span v-if="operation.deprecated" class="op__flag">obsolète</span>
              <span
                v-if="operation.externalRefs"
                class="op__flag op__flag--warn"
                title="Référence vers un autre fichier : non résolue"
                >réf. externe</span
              >
              <span v-if="!operation.supported" class="op__flag">non envoyable</span>
              <button
                v-if="operation.request"
                type="button"
                class="op__open"
                :aria-label="`Ouvrir la requête de ${operation.key}`"
                @click="openRequest(operation.request)"
              >
                Requête ›
              </button>
            </li>
          </ul>
        </section>

        <section
          v-if="view.orphans.length > 0"
          class="group group--orphans"
          aria-label="Hors contrat"
        >
          <div class="group__head">
            <h3 class="group__title">Hors contrat</h3>
          </div>
          <p class="contract__hint">
            Ces requêtes sont liées à une opération qui n'est plus dans le contrat.
          </p>
          <ul class="group__list">
            <li v-for="orphan in view.orphans" :key="orphan.path" class="op">
              <span class="op__check op__check--warn" aria-hidden="true">⚠</span>
              <span class="op__summary">{{ orphan.name }}</span>
              <code class="op__path">{{ orphan.operation }}</code>
              <button
                type="button"
                class="op__open"
                :aria-label="`Ouvrir la requête ${orphan.name}`"
                @click="openRequest(orphan.path)"
              >
                Requête ›
              </button>
            </li>
          </ul>
        </section>
      </div>

      <div
        v-else
        role="tabpanel"
        aria-label="Source"
        class="contract__panel contract__panel--source"
      >
        <div class="contract__actions">
          <BaseButton variant="primary" :disabled="!dirty" @click="contracts.save(key)">
            Enregistrer
          </BaseButton>
          <BaseButton @click="contracts.replaceFromFile(key)">Remplacer par un fichier…</BaseButton>
          <span v-if="dirty" class="contract__state">● Modifiée</span>
        </div>
        <p v-if="entry.saveError" class="contract__error" role="alert">{{ entry.saveError }}</p>
        <textarea
          v-model="entry.draft"
          class="contract__source"
          spellcheck="false"
          aria-label="Source du contrat"
          @keydown="onSourceKeydown"
        />
      </div>
    </template>
    <p v-else class="contract__hint">Lecture du contrat…</p>
  </section>
</template>

<style scoped>
.contract {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  min-height: 100%;
  padding: 1rem 1.25rem;
}

.contract__head {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.contract__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem 0.75rem;
}

.contract__spacer {
  flex: 1;
}

.contract__name {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

/* Version en pastille, la même que dans l'éditeur d'une requête liée (3.1-e). */
.contract__version {
  padding: 0.0625rem 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  font: 600 var(--text-small) var(--font-mono);
  color: var(--color-text);
  background: var(--color-chip);
}

.contract__kind {
  font-size: var(--text-body);
  color: var(--color-muted);
}

.contract__description,
.contract__servers,
.contract__hint,
.contract__coverage {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.compare {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.compare__summary {
  margin: 0;
  font-weight: 600;
}

.compare__table {
  width: 100%;
  border-collapse: collapse;
}

.compare__table th {
  padding: 0.25rem 0.5rem;
  font-size: var(--text-caption);
  font-weight: 600;
  text-align: left;
  text-transform: uppercase;
  color: var(--color-muted);
}

.compare__table td {
  padding: 0.25rem 0.5rem;
  border-top: 1px solid var(--color-border);
  vertical-align: top;
}

.compare__muted {
  color: var(--color-muted);
}

.compare__kind {
  margin-right: 0.375rem;
}

.compare__breaking {
  margin-right: 0.375rem;
  font-weight: 600;
  color: var(--color-danger);
}

.compare__detail {
  display: block;
  font-family: var(--font-mono);
  font-size: var(--text-small);
  color: var(--color-muted);
}

.compare__review {
  min-height: var(--control-sm);
  padding: 0;
  border: 0;
  font: inherit;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.compare__review:hover {
  text-decoration: underline;
}

.contract__servers {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.5rem;
}

.contract__servers code {
  font: var(--text-small) var(--font-mono);
  color: var(--color-text);
  overflow-wrap: anywhere;
}

.contract__error {
  margin: 0;
  color: var(--color-danger);
  overflow-wrap: anywhere;
}

.contract__tabs {
  display: flex;
  gap: 0.25rem;
  border-bottom: 1px solid var(--color-border);
}

.contract__tab {
  flex: none;
  padding: 0.5rem 0.75rem;
  border: none;
  border-bottom: 2px solid transparent;
  font: inherit;
  font-size: var(--text-body);
  color: var(--color-muted);
  background: none;
  cursor: pointer;
  white-space: nowrap;
}

.contract__tab[aria-selected="true"] {
  font-weight: 600;
  color: var(--color-text);
  border-bottom-color: var(--color-accent);
}

.contract__tab:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
  border-radius: var(--radius-md);
}

.contract__badge {
  margin-left: 0.25rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.contract__dirty,
.contract__state {
  font-size: var(--text-small);
  color: var(--color-link);
}

.contract__panel {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

.contract__panel--source {
  flex: 1;
}

.contract__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.contract__coverage {
  margin-right: auto;
}

.contract__source {
  flex: 1;
  min-height: 20rem;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: var(--editor-font-size) / 1.5 var(--editor-font);
  color: var(--color-text);
  background: var(--color-surface);
  resize: vertical;
  tab-size: 2;
}

.contract__source:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.group__head {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
}

.group__title {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.group__all {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.group__list {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.op {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.625rem;
  padding: 0.4375rem 0.625rem;
  font-size: var(--text-body);
}

.op + .op {
  border-top: 1px solid var(--color-border);
}

/* « Voir l'opération » (3.1-g) : la ligne de l'opération, en sélection. */
.op--focused {
  background: var(--color-accent-soft);
}

.op--focused:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.contract__filter {
  max-width: 24rem;
}

.op__check {
  flex: none;
  width: 1rem;
  text-align: center;
}

.op__check--done {
  color: var(--color-success);
}

.op__check--warn {
  color: var(--color-danger);
}

.op__method {
  min-width: 3.5rem;
  font: 700 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.op__method--get {
  color: var(--color-success);
}

.op__method--post,
.op__method--put,
.op__method--patch {
  color: var(--color-link);
}

.op__method--delete {
  color: var(--color-danger);
}

.op__path {
  font: var(--text-body) var(--font-mono);
  overflow-wrap: anywhere;
}

.op__summary {
  color: var(--color-muted);
}

.op__flag {
  padding: 0 0.375rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  color: var(--color-muted);
}

.op__flag--warn {
  color: var(--color-danger);
}

.op__open {
  margin-left: auto;
  padding: 0.125rem 0.25rem;
  border: none;
  font: inherit;
  font-size: var(--text-body);
  font-weight: 600;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.op__open:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
  border-radius: var(--radius-sm);
}
</style>
