<script setup lang="ts">
/**
 * Onglet d'un produit (V7 lot A, `docs/plan-v7.md`) :
 * - 6.1-a, sans version : ses versions métier dans l'ordre de la liste (numéro ou libellé, état,
 *   dates, contrats) ; ⋮⋮ réordonne (glisser, ou ↑ ↓ sur la poignée, R2), « Renommer »,
 *   « + Version » (6.1-c) ;
 * - 6.1-b, une version : position, échéance, contrats, état (« Marquer livrée ») et « Ce qui
 *   s'applique » : la version retenue de chaque test, calculée par le cœur.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import {
  STATE_LABELS,
  contractLabel,
  productSummary,
  shortDate,
  versionDates,
  versionPosition,
} from "@/lib/recette";
import { useRecetteStore } from "@/stores/recette";
import { useWindowsStore } from "@/stores/windows";
import type { ProductVersion } from "@/types/ipc";

const props = defineProps<{ projectId: string; product: string; version: string | null }>();

const recette = useRecetteStore();
const windows = useWindowsStore();
const guard = useGuard();
const handleHint = useId();
const renameId = useId();

const current = computed(() => recette.product(props.projectId, props.product));
const selected = computed(() =>
  props.version === null ? null : recette.version(props.projectId, props.product, props.version),
);
const applied = computed(() =>
  props.version === null ? null : recette.appliedOf(props.projectId, props.product, props.version),
);
const missing = computed(
  () => current.value === null || (props.version !== null && selected.value === null),
);

watch(
  () => [props.projectId, props.product, props.version] as const,
  ([projectId, product, version]) => {
    if (!(projectId in recette.lists)) guard(() => recette.load(projectId));
    if (version !== null) guard(() => recette.loadApplied(projectId, product, version));
  },
  { immediate: true },
);

// --- Renommer (6.1-a) -----------------------------------------------------------------

const renaming = ref(false);
const newName = ref("");
const renameInput = useTemplateRef<HTMLInputElement>("renameInput");

async function startRename(): Promise<void> {
  newName.value = current.value?.name ?? "";
  renaming.value = true;
  await nextTick();
  renameInput.value?.select();
}

/** Entrée, ou sortie du champ ; le `blur` d'un champ déjà retiré (Entrée, Échap) ne compte pas. */
function commitRename(): void {
  if (!renaming.value) return;
  const name = newName.value.trim();
  renaming.value = false;
  if (name === "" || name === current.value?.name) return;
  guard(() => recette.renameProduct(props.projectId, props.product, name));
}

// --- Réordonner (⋮⋮, R2) ---------------------------------------------------------------

const ROW_DRAG = "application/x-arnod-version";
const table = useTemplateRef<HTMLElement>("table");
const dropping = ref<{ id: string; where: "before" | "after" } | null>(null);
let dragged: string | null = null;

function moved(id: string, index: number): string[] {
  const order = (current.value?.versions ?? []).map((v) => v.id).filter((v) => v !== id);
  order.splice(Math.max(0, Math.min(index, order.length)), 0, id);
  return order;
}

async function focusHandle(id: string): Promise<void> {
  await nextTick();
  table.value?.querySelector<HTMLElement>(`.product__handle[data-id="${CSS.escape(id)}"]`)?.focus();
}

function onHandleKey(event: KeyboardEvent, version: ProductVersion, index: number): void {
  const delta = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
  if (delta === 0) return;
  event.preventDefault();
  const target = index + delta;
  if (target < 0 || target >= (current.value?.versions.length ?? 0)) return;
  guard(async () => {
    await recette.reorder(props.projectId, props.product, moved(version.id, target));
    await focusHandle(version.id);
  });
}

function onDragStart(event: DragEvent, version: ProductVersion): void {
  dragged = version.id;
  event.dataTransfer?.setData(ROW_DRAG, version.id);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

function onDragOver(event: DragEvent, version: ProductVersion): void {
  if (dragged === null || dragged === version.id) return;
  event.preventDefault();
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const ratio = box.height > 0 ? (event.clientY - box.top) / box.height : 0.5;
  dropping.value = { id: version.id, where: ratio < 0.5 ? "before" : "after" };
}

function onDrop(event: DragEvent, version: ProductVersion, index: number): void {
  const source = dragged ?? event.dataTransfer?.getData(ROW_DRAG) ?? null;
  const where = dropping.value?.where ?? "before";
  dropping.value = null;
  dragged = null;
  if (source === null || source === "" || source === version.id) return;
  event.preventDefault();
  const from = current.value?.versions.findIndex((v) => v.id === source) ?? -1;
  const at = (where === "before" ? index : index + 1) - (from >= 0 && from < index ? 1 : 0);
  guard(() => recette.reorder(props.projectId, props.product, moved(source, at)));
}

function onDragEnd(): void {
  dragged = null;
  dropping.value = null;
}

function openVersion(id: string): void {
  guard(() => recette.open(props.projectId, props.product, id));
}

// --- Une version (6.1-b) -----------------------------------------------------------------

const position = computed(() =>
  current.value && props.version ? versionPosition(current.value, props.version) : "",
);

function deliver(): void {
  if (!props.version) return;
  const version = props.version;
  guard(() => recette.setState(props.projectId, props.product, version, "delivered"));
}

function reopen(): void {
  if (!props.version) return;
  const version = props.version;
  guard(() => recette.setState(props.projectId, props.product, version, "inProgress"));
}

function start(): void {
  reopen();
}

function removeVersion(): void {
  if (!props.version) return;
  const version = props.version;
  guard(() => recette.removeVersion(props.projectId, props.product, version));
}

function openTest(path: string): void {
  guard(() => windows.openSelection({ kind: "test", projectId: props.projectId, path }, false));
}
</script>

<template>
  <div class="product">
    <p class="product__crumbs">
      Produits et versions / {{ current?.name ?? product
      }}<template v-if="selected"> / {{ selected.number }}</template>
    </p>
    <p v-if="missing" class="product__muted">
      {{ version === null ? "Ce produit" : "Cette version" }} n'existe plus dans le projet.
    </p>

    <!-- 6.1-a : un produit et ses versions métier dans l'ordre de la liste. -->
    <template v-else-if="current && !selected">
      <header class="product__head">
        <label v-if="renaming" :for="renameId" class="visually-hidden">Nom du produit</label>
        <input
          v-if="renaming"
          :id="renameId"
          ref="renameInput"
          v-model="newName"
          class="product__rename"
          type="text"
          autocomplete="off"
          @keydown.enter.prevent="commitRename"
          @keydown.esc.prevent="renaming = false"
          @blur="commitRename"
        />
        <h2 v-else class="product__title">{{ current.name }}</h2>
        <span class="product__summary">{{ productSummary(current) }}</span>
        <span class="product__spacer" />
        <BaseButton @click="startRename">Renommer</BaseButton>
        <BaseButton variant="primary" @click="recette.openDialog(projectId, product)">
          + Version
        </BaseButton>
        <BaseButton variant="link" @click="guard(() => recette.removeProduct(projectId, product))">
          Supprimer
        </BaseButton>
      </header>
      <p :id="handleHint" class="visually-hidden">
        Flèches haut et bas pour déplacer la version ; glisser pour réordonner.
      </p>
      <table
        v-if="current.versions.length > 0"
        ref="table"
        class="product__table"
        :aria-label="`Versions métier de ${current.name}`"
      >
        <thead>
          <tr>
            <th scope="col" class="product__grip"><span class="visually-hidden">Ordre</span></th>
            <th scope="col">Version</th>
            <th scope="col">Libellé</th>
            <th scope="col">État</th>
            <th scope="col">Dates</th>
            <th scope="col">Contrats</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(v, index) in current.versions"
            :key="v.id"
            class="product__row"
            :class="dropping?.id === v.id && `product__row--${dropping.where}`"
            @dragover="onDragOver($event, v)"
            @dragleave="dropping = null"
            @drop="onDrop($event, v, index)"
          >
            <td class="product__grip">
              <button
                type="button"
                class="product__handle"
                draggable="true"
                :data-id="v.id"
                :aria-label="`Déplacer ${v.number}`"
                :aria-describedby="handleHint"
                @dragstart="onDragStart($event, v)"
                @dragend="onDragEnd"
                @keydown="onHandleKey($event, v, index)"
              >
                ⋮⋮
              </button>
            </td>
            <td>
              <button type="button" class="product__number" @click="openVersion(v.id)">
                {{ v.number }}
              </button>
            </td>
            <td>{{ v.label }}</td>
            <td>
              <span class="product__state" :class="`product__state--${v.state}`">
                {{ STATE_LABELS[v.state] }}
              </span>
            </td>
            <td class="product__muted-cell">{{ versionDates(v) }}</td>
            <td class="product__contracts">
              <template v-if="v.contracts.length > 0">
                <span v-for="c in v.contracts" :key="c.file" class="product__contract">
                  {{ contractLabel(c) }}
                </span>
              </template>
              <span v-else class="product__muted-cell">—</span>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="product__muted">Aucune version métier : « + Version » ajoute la première.</p>
      <p class="product__note">
        L'ordre de la liste fait foi : glissez ⋮⋮ pour le changer. Une version peut porter un numéro
        (v3.1) ou un libellé (« Lot remboursement ») et se placer où vous voulez.
      </p>
    </template>

    <!-- 6.1-b : une version, sa position et ce qui s'y applique. -->
    <template v-else-if="current && selected">
      <header class="product__head">
        <h2 class="product__title">{{ current.name }} {{ selected.number }}</h2>
        <span v-if="selected.label" class="product__summary">{{ selected.label }}</span>
        <span class="product__state" :class="`product__state--${selected.state}`">
          {{ STATE_LABELS[selected.state] }}
        </span>
        <span class="product__spacer" />
        <BaseButton v-if="selected.state === 'planned'" @click="start">Démarrer</BaseButton>
        <BaseButton v-if="selected.state !== 'delivered'" variant="primary" @click="deliver">
          Marquer livrée
        </BaseButton>
        <BaseButton v-else @click="reopen">Remettre en cours</BaseButton>
        <BaseButton variant="link" @click="removeVersion">Supprimer</BaseButton>
      </header>
      <dl class="product__facts">
        <div>
          <dt>Position</dt>
          <dd>{{ position }}</dd>
        </div>
        <div>
          <dt>Échéance</dt>
          <dd>{{ selected.due ? shortDate(selected.due) : "—" }}</dd>
        </div>
        <div v-if="selected.delivered">
          <dt>Livrée</dt>
          <dd>{{ shortDate(selected.delivered) }}</dd>
        </div>
        <div>
          <dt>Contrats</dt>
          <dd>
            <template v-if="selected.contracts.length > 0">
              <span v-for="c in selected.contracts" :key="c.file" class="product__contract">
                {{ contractLabel(c) }}
              </span>
            </template>
            <template v-else>—</template>
          </dd>
        </div>
      </dl>
      <section class="product__applied" aria-labelledby="applied-title">
        <h3 id="applied-title" class="product__subtitle">
          Ce qui s'applique en {{ selected.number }}
          <span v-if="applied" class="product__summary">
            {{ applied.tests.length }} test{{ applied.tests.length > 1 ? "s" : "" }} en plusieurs
            versions
          </span>
        </h3>
        <p class="product__note">
          Pour chaque test, Arnod prend sa dernière version antérieure ou égale à
          {{ selected.number }}, dans l'ordre de la liste des versions.
        </p>
        <table
          v-if="applied && applied.tests.length > 0"
          class="product__table"
          :aria-label="`Version retenue de chaque test en ${selected.number}`"
        >
          <thead>
            <tr>
              <th scope="col">Test</th>
              <th scope="col">Versions du test</th>
              <th scope="col">Retenue en {{ selected.number }}</th>
              <th scope="col">Pourquoi</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in applied.tests" :key="t.versions[0]?.path ?? t.name">
              <td>
                <button
                  v-if="t.retained"
                  type="button"
                  class="product__number"
                  @click="openTest(t.retained)"
                >
                  {{ t.name }}
                </button>
                <span v-else>{{ t.name }}</span>
              </td>
              <td>
                <span
                  v-for="tv in t.versions"
                  :key="tv.path"
                  class="product__chip"
                  :class="{ 'product__chip--on': tv.path === t.retained }"
                >
                  {{ tv.version }}
                </span>
              </td>
              <td>
                <span v-if="t.retainedVersion" class="product__ok">
                  <span aria-hidden="true">✓</span> {{ t.retainedVersion }}
                </span>
                <span v-else class="product__muted-cell">— non retenu</span>
              </td>
              <td class="product__muted-cell">{{ t.reason }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else-if="applied" class="product__muted">
          Aucun test n'a encore de version métier : « Version métier… » dans le menu ⋯ d'un test la
          pose, ou en crée une copie pour cette version.
        </p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.product {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.product__crumbs,
.product__muted,
.product__note {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.product__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.product__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.product__rename {
  box-sizing: border-box;
  min-height: var(--control-md);
  padding: 0.1875rem 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-title);
  font-weight: 600;
  color: var(--color-text);
  background: var(--color-surface);
}

.product__summary {
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.product__spacer {
  flex: 1;
}

.product__subtitle {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.product__table {
  width: 100%;
  border-collapse: collapse;
}

.product__table th {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  text-align: left;
  color: var(--color-muted);
}

.product__table td {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.product__grip {
  width: 1.5rem;
}

.product__handle {
  display: inline-grid;
  place-items: center;
  min-width: 1.5rem;
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: inherit;
  color: var(--color-muted);
  cursor: grab;
}

.product__handle:focus-visible,
.product__number:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.product__row--before td {
  box-shadow: inset 0 2px 0 var(--color-accent);
}

.product__row--after td {
  box-shadow: inset 0 -2px 0 var(--color-accent);
}

.product__number {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  text-align: left;
  color: var(--color-link);
  cursor: pointer;
}

.product__number:hover {
  text-decoration: underline;
}

.product__state {
  display: inline-block;
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
  white-space: nowrap;
}

.product__state--inProgress {
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.product__state--delivered {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.product__muted-cell {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.product__contract,
.product__chip {
  display: inline-block;
  margin-right: 0.375rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-sm);
  font: var(--text-caption) var(--font-mono);
  color: var(--color-text);
  background-color: var(--color-chip);
}

.product__chip--on {
  font-weight: 600;
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.product__ok {
  color: var(--color-success);
}

.product__facts {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem;
  margin: 0;
}

.product__facts dt {
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.product__facts dd {
  margin: 0.125rem 0 0;
}

.product__applied {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
</style>
