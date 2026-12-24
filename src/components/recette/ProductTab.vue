<script setup lang="ts">
/**
 * Page d'un produit (V7 lot A, `docs/plan-v7.md`), sous la barre commune :
 * - 6.1-a, sans version : ses versions métier dans l'ordre de la liste (numéro ou libellé, état,
 *   dates, contrats) ; ⋮⋮ réordonne (glisser, ou ↑ ↓ sur la poignée, R2), son nom se modifie dans la
 *   barre (F2), « + Version » (6.1-c) ;
 * - 6.1-b, une version : position, échéance, contrats, état (« Démarrer », puis « Marquer livrée »)
 *   et « Ce qui s'applique » : la version retenue de chaque test, calculée par le cœur.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import {
  STATE_LABELS,
  STATE_TONES,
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
const pageCrumbs = usePageCrumbs();
const ids = { title: useId(), handle: useId(), applied: useId() };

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

// --- Barre d'un produit (6.1-a) ---------------------------------------------------------

const bar = useTemplateRef<InstanceType<typeof PageBar>>("bar");
const productMenu: MenuItem[] = [
  { id: "rename", label: "Renommer", shortcut: "F2" },
  { id: "remove", label: "Supprimer", tone: "danger", separatorBefore: true },
];

function onProductMenu(id: string): void {
  if (id === "rename") bar.value?.rename();
  else guard(() => recette.removeProduct(props.projectId, props.product));
}

function rename(name: string): void {
  guard(async () => {
    try {
      await recette.renameProduct(props.projectId, props.product, name);
    } catch (error) {
      bar.value?.reset();
      throw error;
    }
  });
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

const versionMenu = computed<MenuItem[]>(() => [
  // La barre montre l'étape suivante ; livrer sans démarrer et revenir en arrière restent ici.
  ...(selected.value?.state === "planned" ? [{ id: "delivered", label: "Marquer livrée" }] : []),
  ...(selected.value?.state === "delivered"
    ? [{ id: "inProgress", label: "Remettre en cours" }]
    : []),
  {
    id: "remove",
    label: "Supprimer",
    tone: "danger",
    separatorBefore: selected.value?.state !== "inProgress",
  },
]);

function onVersionMenu(id: string): void {
  if (id === "delivered" || id === "inProgress") setState(id);
  else if (props.version) {
    const version = props.version;
    guard(() => recette.removeVersion(props.projectId, props.product, version));
  }
}

function setState(state: "inProgress" | "delivered"): void {
  if (!props.version) return;
  const version = props.version;
  guard(() => recette.setState(props.projectId, props.product, version, state));
}

function openTest(path: string): void {
  guard(() => windows.openSelection({ kind: "test", projectId: props.projectId, path }, false));
}
</script>

<template>
  <section v-if="missing" class="page product" aria-label="Produits et versions">
    <div class="page__body">
      <p class="page__muted">
        {{ version === null ? "Ce produit" : "Cette version" }} n'existe plus dans le projet.
      </p>
    </div>
  </section>

  <!-- 6.1-a : un produit et ses versions métier dans l'ordre de la liste. -->
  <section v-else-if="current && !selected" class="page product" :aria-labelledby="ids.title">
    <PageBar
      ref="bar"
      :title-id="ids.title"
      :title="current.name"
      editable="Nom du produit"
      :crumbs="[{ label: 'Produits et versions' }]"
      :menu="productMenu"
      :menu-label="`Actions sur le produit ${current.name}`"
      help-label="Aide sur les versions métier"
      @rename="rename"
      @menu="onProductMenu"
    >
      <template #facts><BarFact :text="productSummary(current)" /></template>
      <template #help>
        <p>
          L'ordre de la liste fait foi : glissez ⋮⋮ pour le changer. Une version peut porter un
          numéro (v3.1) ou un libellé (« Lot remboursement ») et se placer où vous voulez.
        </p>
      </template>
      <template #main>
        <BaseButton variant="primary" @click="recette.openDialog(projectId, product)"
          >+ Version</BaseButton
        >
      </template>
    </PageBar>
    <div class="page__body">
      <p :id="ids.handle" class="visually-hidden">
        Flèches haut et bas pour déplacer la version ; glisser pour réordonner.
      </p>
      <p v-if="current.versions.length === 0" class="page__muted">Aucune version métier.</p>
      <div v-else class="page__card">
        <table
          ref="table"
          class="page__table product__table"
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
                  :aria-describedby="ids.handle"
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
              <td><StateTag :label="STATE_LABELS[v.state]" :tone="STATE_TONES[v.state]" /></td>
              <td class="product__quiet">{{ versionDates(v) }}</td>
              <td>
                <template v-if="v.contracts.length > 0">
                  <span v-for="c in v.contracts" :key="c.file" class="page__chip">
                    {{ contractLabel(c) }}
                  </span>
                </template>
                <span v-else class="product__quiet">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <!-- 6.1-b : une version, sa position et ce qui s'y applique. -->
  <section v-else-if="current && selected" class="page product" :aria-labelledby="ids.title">
    <PageBar
      :title-id="ids.title"
      :title="selected.number"
      :crumbs="[
        pageCrumbs.ofPage(current.name, { kind: 'product', projectId, product, version: null }),
      ]"
      :menu="versionMenu"
      :menu-label="`Actions sur la version ${selected.number}`"
      @menu="onVersionMenu"
    >
      <template #facts="{ narrow }">
        <BarFact v-if="selected.label && !narrow" :text="selected.label" />
        <StateTag :label="STATE_LABELS[selected.state]" :tone="STATE_TONES[selected.state]" />
      </template>
      <template #main>
        <BaseButton
          v-if="selected.state === 'planned'"
          variant="primary"
          @click="setState('inProgress')"
          >Démarrer</BaseButton
        >
        <BaseButton
          v-else-if="selected.state === 'inProgress'"
          variant="primary"
          @click="setState('delivered')"
          >Marquer livrée</BaseButton
        >
      </template>
    </PageBar>
    <div class="page__body">
      <dl class="page__facts product__facts">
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
              <span v-for="c in selected.contracts" :key="c.file" class="page__chip">
                {{ contractLabel(c) }}
              </span>
            </template>
            <template v-else>—</template>
          </dd>
        </div>
      </dl>
      <h3 :id="ids.applied" class="page__part">
        Ce qui s'applique en {{ selected.number }}
        <span v-if="applied" class="page__count"
          >{{ applied.tests.length }} test{{ applied.tests.length > 1 ? "s" : "" }} en plusieurs
          versions</span
        >
        <HelpButton label="Aide sur ce qui s'applique">
          <p>
            Pour chaque test, Arnod prend sa dernière version antérieure ou égale à
            {{ selected.number }}, dans l'ordre de la liste des versions.
          </p>
          <p>
            « Version métier… », dans le « ⋯ » d'un test, pose sa version ou en crée une copie pour
            celle-ci.
          </p>
        </HelpButton>
      </h3>
      <div v-if="applied && applied.tests.length > 0" class="page__card">
        <table class="page__table product__applied" :aria-labelledby="ids.applied">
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
                  class="page__chip"
                  :class="{ 'product__chip--on': tv.path === t.retained }"
                >
                  {{ tv.version }}
                </span>
              </td>
              <td>
                <span v-if="t.retainedVersion" class="product__ok">
                  <span aria-hidden="true">✓</span> {{ t.retainedVersion }}
                </span>
                <span v-else class="product__quiet">— non retenu</span>
              </td>
              <td class="product__quiet">{{ t.reason }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else-if="applied" class="page__muted">Aucun test n'a encore de version métier.</p>
    </div>
  </section>
</template>

<style scoped>
.product__grip {
  width: 1.5rem;
}

.product__handle {
  display: inline-grid;
  place-items: center;
  min-width: var(--control-xs);
  min-height: var(--control-xs);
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
  min-width: var(--control-xs);
  min-height: var(--control-xs);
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

.product__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.product__chip--on {
  font-weight: 600;
  background-color: var(--color-accent-soft);
}

.product__ok {
  color: var(--color-success);
}
</style>
