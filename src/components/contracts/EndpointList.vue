<script setup lang="ts">
/**
 * Endpoints d'un contrat, à gauche de sa page (docs/plan-contrat-une-page.md, CO2, CO4, CO6, CO9, CO10 ;
 * 3.1-e, 3.1-g, 6.6-c) : nom et dernier résultat, puis méthode et chemin ; dessous, ce que la nouvelle
 * version du contrat y change. Une opération sans requête est estompée et porte « Créer ».
 *
 * Un clic choisit la ligne, ou crée la requête qui manque : la ligne le dit (R6). ↑ ↓, Début et Fin
 * passent de l'une à l'autre sans rien écrire. Une ligne se glisse dans un test, où elle est copiée
 * (R7). Affichage seulement : `lib/endpoints` donne les lignes et les groupes.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import SearchInput from "@/components/ui/SearchInput.vue";
import {
  creatable,
  endpointFlags,
  endpointGroups,
  FILTER_MIN,
  isCreatable,
  type EndpointRow,
} from "@/lib/endpoints";
import { markWords } from "@/lib/flow";
import { startOperationDrag, startRequestDrag } from "@/lib/requestDrag";
import { vTitleIfCut } from "@/lib/truncate";
import type { EndpointChange } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  /** Chemin du contrat. */
  path: string;
  rows: EndpointRow[];
  /** Ligne montrée à droite ; `null` : le contrat n'a pas encore de requête. */
  shown: string | null;
  /** Ce qui a changé depuis la version d'avant du contrat. */
  changes: readonly EndpointChange[];
}>();
const emit = defineEmits<{
  choose: [row: EndpointRow];
  /** Crée la requête de cette opération et la montre. */
  create: [operation: string];
  /** Crée les requêtes de ces opérations. */
  generate: [operations: string[]];
}>();

const uid = useId();

// --- Lignes, groupes et filtre (CO2, CO10) -----------------------------------------------------

const text = ref("");
const filterable = computed(() => props.rows.length > FILTER_MIN);

/** Opérations dont les requêtes se créent d'un coup : à partir de deux, une seule a sa ligne. */
function several(rows: readonly EndpointRow[]): string[] {
  const keys = creatable(rows);
  return keys.length > 1 ? keys : [];
}

const groups = computed(() => {
  const changed = new Map(props.changes.map((change) => [change.key, change]));
  return endpointGroups(props.rows, filterable.value ? text.value : "").map((group) => ({
    ...group,
    missing: several(group.rows),
    rows: group.rows.map((row) => ({
      ...row,
      flags: endpointFlags(row, changed.get(row.operation?.key ?? "")),
    })),
  }));
});
/** Lignes affichées, dans leur ordre. */
const visible = computed(() => groups.value.flatMap((group) => group.rows));
const missing = computed(() => several(visible.value));

function open(row: EndpointRow): void {
  if (isCreatable(row)) emit("create", row.id);
  else emit("choose", row);
}

// --- Clavier -----------------------------------------------------------------------------------

const list = useTemplateRef<HTMLElement>("list");

function rowElement(id: string): HTMLElement | null {
  return list.value?.querySelector(`[data-endpoint="${CSS.escape(id)}"]`) ?? null;
}

/** Seul arrêt de tabulation de la liste : la ligne montrée, sinon la première. */
const stop = computed(() => {
  const ids = visible.value.map((row) => row.id);
  return props.shown !== null && ids.includes(props.shown) ? props.shown : (ids[0] ?? null);
});

function onKeydown(event: KeyboardEvent, id: string): void {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const index = visible.value.findIndex((row) => row.id === id);
  const targets: Record<string, number> = {
    ArrowUp: index - 1,
    ArrowDown: index + 1,
    Home: 0,
    End: visible.value.length - 1,
  };
  const to = targets[event.key];
  if (to === undefined) return;
  event.preventDefault();
  const target = visible.value[to];
  if (!target) return;
  emit("choose", target);
  rowElement(target.id)?.focus();
}

// La ligne montrée reste visible quand la page en change.
watch(
  () => props.shown,
  (id) => {
    if (id !== null) rowElement(id)?.scrollIntoView({ block: "nearest" });
  },
  { immediate: true, flush: "post" },
);

defineExpose({
  focusRow(id: string): void {
    rowElement(id)?.focus();
  },
  /** Montre la ligne `id`, choisie hors de la liste, même si le filtre la cachait. */
  async reveal(id: string): Promise<void> {
    if (!visible.value.some((row) => row.id === id)) text.value = "";
    await nextTick();
    rowElement(id)?.scrollIntoView({ block: "nearest" });
  },
});

// --- Glisser dans un test (CO6, R7) ------------------------------------------------------------

function isDraggable(row: EndpointRow): boolean {
  return isCreatable(row) || (row.path !== null && row.kind !== "removed");
}

function onDragStart(event: DragEvent, row: EndpointRow): void {
  const { projectId, path: contract } = props;
  if (row.path !== null)
    startRequestDrag(event, { projectId, path: row.path, name: row.name }, true);
  else startOperationDrag(event, { projectId, contract, operation: row.id, name: row.name });
}
</script>

<template>
  <div class="endpoints">
    <SearchInput
      v-if="filterable"
      v-model="text"
      class="endpoints__filter"
      label="Filtrer les opérations"
      placeholder="Filtrer : chemin, résumé, GET, #tag"
    />
    <p v-if="visible.length === 0" class="endpoints__empty" role="status">
      Aucune opération ne correspond au filtre.
    </p>
    <div ref="list" class="endpoints__groups">
      <section v-for="(group, at) in groups" :key="group.id" class="endpoints__group">
        <div v-if="group.title" class="endpoints__head">
          <h3 :id="`${uid}-${at}`" class="endpoints__title" :title="group.hint">
            {{ group.title }}
          </h3>
          <button
            v-if="group.missing.length > 0"
            type="button"
            class="endpoints__create"
            :title="`Créer les requêtes qui manquent dans « ${group.title} »`"
            @click="emit('generate', group.missing)"
          >
            Créer ({{ group.missing.length }})
          </button>
        </div>
        <ol
          class="endpoints__rows"
          :aria-labelledby="group.title ? `${uid}-${at}` : undefined"
          :aria-label="group.title ? undefined : 'Endpoints'"
        >
          <li
            v-for="row in group.rows"
            :key="row.id"
            class="endpoint"
            :class="{ 'endpoint--shown': shown === row.id, 'endpoint--missing': row.path === null }"
          >
            <button
              type="button"
              class="endpoint__row"
              :data-endpoint="row.id"
              :draggable="isDraggable(row)"
              :tabindex="stop === row.id ? 0 : -1"
              :aria-current="shown === row.id ? 'true' : undefined"
              :title="isCreatable(row) ? 'Créer la requête de cette opération' : undefined"
              @click="open(row)"
              @keydown="onKeydown($event, row.id)"
              @dragstart="onDragStart($event, row)"
            >
              <span class="endpoint__line">
                <span v-title-if-cut class="endpoint__name">{{ row.name }}</span>
                {{ " " }}
                <span v-if="isCreatable(row)" class="endpoint__create"
                  >Créer<span class="visually-hidden"> sa requête</span></span
                >
                <span
                  v-else-if="row.mark"
                  class="endpoint__mark"
                  :class="`endpoint__mark--${row.mark.tone}`"
                  >{{ row.mark.text
                  }}<span v-if="markWords(row.mark)" class="visually-hidden"
                    >, {{ markWords(row.mark) }}</span
                  ></span
                >
              </span>
              {{ " " }}
              <span class="endpoint__line endpoint__line--route">
                <span
                  v-if="row.method"
                  class="endpoint__method"
                  :class="`endpoint__method--${row.method.toLowerCase()}`"
                  >{{ row.method }}</span
                >
                {{ " " }}
                <span
                  v-title-if-cut
                  class="endpoint__route"
                  :class="{ 'endpoint__route--words': row.kind === 'removed' }"
                  >{{ row.route }}</span
                >
              </span>
              <span v-if="row.flags.length > 0" class="endpoint__flags">
                <span
                  v-for="flag in row.flags"
                  :key="flag.label"
                  class="endpoint__flag"
                  :class="`endpoint__flag--${flag.tone}`"
                  :title="flag.title"
                  >{{ ` ${flag.label}` }}</span
                >
              </span>
            </button>
          </li>
        </ol>
      </section>
    </div>
    <!-- Sans aucune requête, le détail le propose en grand (CO4). -->
    <BaseButton
      v-if="missing.length > 0 && shown !== null"
      small
      class="endpoints__generate"
      @click="emit('generate', missing)"
      >+ Créer les requêtes ({{ missing.length }})</BaseButton
    >
  </div>
</template>

<style scoped>
.endpoints__filter {
  margin-bottom: 0.5rem;
}

.endpoints__empty {
  margin: 0.5rem 0.625rem;
  color: var(--color-muted);
}

.endpoints__group + .endpoints__group {
  margin-top: 0.5rem;
}

.endpoints__head {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  justify-content: space-between;
  min-height: 1.5rem;
  padding: 0 0.625rem;
  font-size: var(--text-small);
}

.endpoints__title {
  min-width: 0;
  overflow: hidden;
  margin: 0;
  font-size: inherit;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
}

.endpoints__create {
  flex: none;
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.endpoints__create:hover {
  text-decoration: underline;
}

.endpoints__rows {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.endpoint__row {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  width: 100%;
  padding: 0.5rem 0.625rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.endpoint__row:hover {
  background-color: var(--color-bg);
}

.endpoint--shown > .endpoint__row {
  background-color: var(--color-accent-soft);
}

.endpoint__row:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.endpoint__line {
  display: flex;
  gap: 0.375rem;
  align-items: baseline;
  min-width: 0;
}

.endpoint__line--route {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.endpoint__name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Une opération sans requête : là, mais rien à envoyer encore. */
.endpoint--missing .endpoint__name {
  font-weight: 400;
  color: var(--color-muted);
}

.endpoint__create {
  flex: none;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-link);
}

.endpoint__mark {
  flex: none;
  font: 600 var(--text-small) var(--font-mono);
}

.endpoint__mark--ok {
  color: var(--color-success);
}

.endpoint__mark--ko {
  color: var(--color-danger);
}

.endpoint__mark--wait,
.endpoint__mark--muted {
  font-family: inherit;
  font-weight: 400;
  color: var(--color-muted);
}

/* Les chemins s'alignent : la colonne tient « DELETE ». */
.endpoint__method {
  flex: none;
  min-width: 2.625rem;
  font: 700 var(--text-caption) var(--font-mono);
}

.endpoint__method--get {
  color: var(--color-success);
}

.endpoint__method--post,
.endpoint__method--put,
.endpoint__method--patch {
  color: var(--color-link);
}

.endpoint__method--delete {
  color: var(--color-danger);
}

.endpoint--missing .endpoint__method {
  color: inherit;
}

.endpoint__route {
  min-width: 0;
  overflow: hidden;
  font: var(--text-small) var(--font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.endpoint__route--words {
  font-family: inherit;
}

.endpoint__flags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  padding-top: 0.125rem;
}

.endpoint__flag {
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  white-space: nowrap;
  color: var(--color-muted);
  background: var(--color-chip);
}

.endpoint__flag--breaking {
  font-weight: 600;
  color: var(--color-link);
  background: var(--color-accent-soft);
}

.endpoint--shown .endpoint__flag--breaking {
  background: var(--color-surface);
}

.endpoint__flag--added {
  color: var(--color-family-calls-text);
  background: var(--color-family-calls-bg);
}

.endpoints__generate {
  margin: 0.5rem 0 0.5rem 0.625rem;
}

.endpoints__create:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
</style>
