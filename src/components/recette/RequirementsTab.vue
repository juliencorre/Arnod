<script setup lang="ts">
/**
 * Référentiel d'exigences (V7 lot B1, `docs/plan-v7.md`, EX1) :
 * - 6.2-a, à la racine : toutes les exigences d'un produit, filtrées (texte, type, terminées),
 *   avec leur dossier, leur criticité, leurs versions (création → fin), leurs tests et leur état ;
 *   « + Dossier », « + Exigence » ;
 * - 6.2-a bis, un dossier : ses sous-dossiers et ses exigences ; « + Sous-dossier »,
 *   « + Exigence » ; menu ⋯ (renommer F2, déplacer, nouveau sous-dossier, nouvelle exigence ici,
 *   supprimer). Glisser une exigence sur un sous-dossier l'y range.
 * Le cœur calcule l'état et le nombre de tests ; ici on ne fait que filtrer et compter.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import RequirementsCoverage from "@/components/recette/RequirementsCoverage.vue";
import { useGuard } from "@/composables/useGuard";
import { onTablistKeydown } from "@/lib/tablist";
import {
  CRITICALITY_LABELS,
  KINDS,
  KIND_LABELS,
  STATUS_LABELS,
  childFolders,
  filterRows,
  folderLabel,
  folderName,
  folderSummary,
  summary,
  versionRange,
  within,
} from "@/lib/requirements";
import { useRecetteStore } from "@/stores/recette";
import { useRequirementsStore } from "@/stores/requirements";
import type { RequirementKind, RequirementRow } from "@/types/ipc";

const props = defineProps<{ projectId: string; folder: string }>();

const requirements = useRequirementsStore();
const recette = useRecetteStore();
const guard = useGuard();
const ids = { product: useId(), search: useId(), ended: useId(), name: useId() };

watch(
  () => props.projectId,
  (projectId) => {
    if (!(projectId in requirements.lists)) guard(() => requirements.load(projectId));
    if (!(projectId in recette.lists)) guard(() => recette.load(projectId));
  },
  { immediate: true },
);

const view = computed(() => requirements.lists[props.projectId] ?? null);
const isRoot = computed(() => props.folder === "");
const missing = computed(
  () => view.value !== null && !isRoot.value && !view.value.folders.includes(props.folder),
);
const products = computed(() => recette.products(props.projectId));
const productOf = (id: string) => products.value.find((p) => p.id === id) ?? null;

// --- Filtres (6.2-a) ---------------------------------------------------------------------

const product = ref<string | null>(null);
const text = ref("");
const type = ref<RequirementKind | null>(null);
const showEnded = ref(false);

watch(
  products,
  (list) => {
    if (product.value === null && list.length > 0) product.value = list[0]?.id ?? null;
  },
  { immediate: true },
);

const all = computed(() => view.value?.requirements ?? []);
/** Liste du référentiel par identifiant (le cœur range par dossier). */
const byId = computed(() => [...all.value].sort((a, b) => a.id.localeCompare(b.id)));
const ofProduct = computed(() =>
  product.value === null ? all.value : all.value.filter((r) => r.product === product.value),
);
const listed = computed(() =>
  filterRows(byId.value, {
    product: product.value,
    text: text.value,
    type: type.value,
    showEnded: showEnded.value,
  }),
);
const productName = computed(() =>
  product.value === null ? "Tous les produits" : (productOf(product.value)?.name ?? product.value),
);

// --- Liste ou couverture (6.2-d), import (CSV) -------------------------------------------

const MODES = [
  { id: "list", label: "Liste" },
  { id: "coverage", label: "Couverture" },
] as const;
const mode = ref<"list" | "coverage">("list");

/** « Importer (CSV) » : produit affiché (sinon le premier), version en cours (sinon la dernière). */
function importCsv(): void {
  const p = productOf(product.value ?? "") ?? products.value[0] ?? null;
  if (p === null) {
    guard(() => Promise.reject(new Error("Ajoutez d'abord un produit et ses versions.")));
    return;
  }
  const since = p.versions.find((v) => v.state === "inProgress")?.id ?? p.versions.at(-1)?.id ?? "";
  guard(() => requirements.pickImport(props.projectId, p.id, since, props.folder));
}

// --- Un dossier (6.2-a bis) ------------------------------------------------------------

const subfolders = computed(() => childFolders(view.value?.folders ?? [], props.folder));
const direct = computed(() => all.value.filter((r) => r.folder === props.folder));
const inside = (folder: string): RequirementRow[] =>
  all.value.filter((r) => within(r.folder, folder));

function subfolderLine(folder: string): string {
  const rows = inside(folder);
  const live = rows.filter((r) => r.status !== "ended");
  const covered = live.filter((r) => r.status === "covered").length;
  return `${String(rows.length)} exigence${rows.length > 1 ? "s" : ""} · ${String(covered)}/${String(live.length)} couvertes`;
}

// --- Nommer un dossier sur place (+ Dossier, + Sous-dossier, Renommer) -------------------

const naming = ref<"create" | "rename" | null>(null);
const name = ref("");
const nameInput = useTemplateRef<HTMLInputElement>("nameInput");

async function startNaming(mode: "create" | "rename"): Promise<void> {
  naming.value = mode;
  name.value = mode === "rename" ? folderName(props.folder) : "";
  await nextTick();
  nameInput.value?.select();
}

function commitName(): void {
  const mode = naming.value;
  const value = name.value.trim();
  naming.value = null;
  if (mode === null || value === "") return;
  if (mode === "create") {
    guard(() => requirements.createFolder(props.projectId, props.folder, value));
  } else if (value !== folderName(props.folder)) {
    guard(() => requirements.renameFolder(props.projectId, props.folder, value));
  }
}

const menuItems = computed<MenuItem[]>(() => [
  { id: "rename", label: "Renommer", shortcut: "F2" },
  { id: "move", label: "Déplacer vers…" },
  { id: "subfolder", label: "Nouveau sous-dossier" },
  { id: "new", label: "Nouvelle exigence ici" },
  { id: "delete", label: "Supprimer le dossier…", tone: "danger", separatorBefore: true },
]);

function onMenu(id: string): void {
  if (id === "rename") void startNaming("rename");
  else if (id === "move")
    requirements.dialog = { kind: "moveFolder", projectId: props.projectId, folder: props.folder };
  else if (id === "subfolder") void startNaming("create");
  else if (id === "new") guard(() => requirements.openNew(props.projectId, props.folder));
  else if (id === "delete") deleteFolder();
}

function deleteFolder(): void {
  // Un dossier vide se supprime aussitôt (« Annuler » le remet) ; sinon, Arnod demande où
  // ranger ses exigences (6.2-a bis).
  if (inside(props.folder).length === 0) {
    guard(() => requirements.removeFolder(props.projectId, props.folder, null));
  } else {
    requirements.dialog = {
      kind: "deleteFolder",
      projectId: props.projectId,
      folder: props.folder,
    };
  }
}

function onKey(event: KeyboardEvent): void {
  if (event.key === "F2" && !isRoot.value && naming.value === null) {
    event.preventDefault();
    void startNaming("rename");
  }
}

// --- Glisser une exigence sur un sous-dossier -------------------------------------------

const DRAG = "application/x-arnod-exigence";
const over = ref<string | null>(null);

function onDragStart(event: DragEvent, id: string): void {
  event.dataTransfer?.setData(DRAG, id);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

function onDragOver(event: DragEvent, folder: string): void {
  if (!event.dataTransfer?.types.includes(DRAG)) return;
  event.preventDefault();
  over.value = folder;
}

function onDrop(event: DragEvent, folder: string): void {
  over.value = null;
  const id = event.dataTransfer?.getData(DRAG) ?? "";
  if (id === "" || id.startsWith("dossier:")) return;
  event.preventDefault();
  guard(() => requirements.move(props.projectId, id, folder));
}

function open(id: string): void {
  guard(() => requirements.openRequirement(props.projectId, id));
}
</script>

<template>
  <div class="reqtab" @keydown="onKey">
    <p class="reqtab__crumbs">{{ isRoot ? "Exigences" : `Exigences / ${folderLabel(folder)}` }}</p>
    <p v-if="missing" class="reqtab__muted">Ce dossier n'existe plus dans le projet.</p>
    <template v-else>
      <header class="reqtab__head">
        <label v-if="naming === 'rename'" :for="ids.name" class="visually-hidden">
          Nom du dossier
        </label>
        <input
          v-if="naming === 'rename'"
          :id="ids.name"
          ref="nameInput"
          v-model="name"
          class="reqtab__rename"
          type="text"
          autocomplete="off"
          @keydown.enter.prevent="commitName"
          @keydown.esc.prevent="naming = null"
          @blur="commitName"
        />
        <h2 v-else class="reqtab__title">{{ isRoot ? "Exigences" : folderName(folder) }}</h2>
        <span class="reqtab__summary">
          <template v-if="isRoot">{{ productName }} · {{ summary(ofProduct) }}</template>
          <template v-else>{{ folderSummary(subfolders.length, direct) }}</template>
        </span>
        <span class="reqtab__spacer" />
        <BaseButton @click="importCsv">Importer (CSV)</BaseButton>
        <BaseButton @click="startNaming('create')">
          {{ isRoot ? "+ Dossier" : "+ Sous-dossier" }}
        </BaseButton>
        <BaseButton variant="primary" @click="guard(() => requirements.openNew(projectId, folder))">
          + Exigence
        </BaseButton>
        <BaseMenu
          v-if="!isRoot"
          :items="menuItems"
          :label="`Actions du dossier ${folderName(folder)}`"
          align="end"
          @select="onMenu"
        >
          <template #trigger="{ attrs }">
            <BaseButton v-bind="attrs" :aria-label="`Actions du dossier ${folderName(folder)}`">
              ⋯
            </BaseButton>
          </template>
        </BaseMenu>
      </header>

      <p v-if="naming === 'create'" class="reqtab__new">
        <label :for="ids.name" class="visually-hidden">Nom du dossier</label>
        <input
          :id="ids.name"
          ref="nameInput"
          v-model="name"
          type="text"
          autocomplete="off"
          placeholder="Nom du dossier, Entrée pour créer"
          @keydown.enter.prevent="commitName"
          @keydown.esc.prevent="naming = null"
          @blur="commitName"
        />
      </p>

      <p
        v-for="problem in view?.problems ?? []"
        :key="problem.path"
        class="reqtab__error"
        role="alert"
      >
        {{ problem.path }} : {{ problem.message }}
      </p>

      <!-- 6.2-a / 6.2-d : liste ou couverture d'une version. -->
      <div
        v-if="isRoot"
        class="reqtab__modes"
        role="tablist"
        aria-label="Vue du référentiel"
        @keydown="onTablistKeydown"
      >
        <button
          v-for="m in MODES"
          :key="m.id"
          type="button"
          role="tab"
          class="reqtab__mode"
          :aria-selected="mode === m.id"
          :tabindex="mode === m.id ? 0 : -1"
          @click="mode = m.id"
        >
          {{ m.label }}
        </button>
      </div>
      <RequirementsCoverage
        v-if="isRoot && mode === 'coverage'"
        :project-id="projectId"
        :product="product"
        @update:product="product = $event"
      />
      <template v-else>
        <!-- 6.2-a : filtres de la liste. -->
        <div v-if="isRoot" class="reqtab__filters">
          <label :for="ids.product" class="visually-hidden">Produit</label>
          <select :id="ids.product" v-model="product">
            <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}</option>
            <option :value="null">Tous les produits</option>
          </select>
          <label :for="ids.search" class="visually-hidden">Rechercher une exigence</label>
          <input
            :id="ids.search"
            v-model="text"
            class="reqtab__search"
            type="search"
            placeholder="Rechercher…"
            autocomplete="off"
          />
          <div class="reqtab__types" role="group" aria-label="Type">
            <button
              type="button"
              class="reqtab__type"
              :aria-pressed="type === null"
              @click="type = null"
            >
              Tous
            </button>
            <button
              v-for="k in KINDS"
              :key="k"
              type="button"
              class="reqtab__type"
              :aria-pressed="type === k"
              @click="type = type === k ? null : k"
            >
              {{ KIND_LABELS[k] }}
            </button>
          </div>
          <label :for="ids.ended" class="reqtab__check">
            <input :id="ids.ended" v-model="showEnded" type="checkbox" />
            Afficher les terminées
          </label>
        </div>

        <table
          v-if="(isRoot ? listed.length : subfolders.length + direct.length) > 0"
          class="reqtab__table"
          :aria-label="isRoot ? 'Exigences' : `Contenu du dossier ${folderName(folder)}`"
        >
          <thead>
            <tr>
              <th scope="col">ID</th>
              <th scope="col">{{ isRoot ? "Exigence · dossier" : "Nom" }}</th>
              <th scope="col">Type</th>
              <th scope="col">Criticité</th>
              <th scope="col">Versions</th>
              <th scope="col">Tests</th>
              <th scope="col">État</th>
            </tr>
          </thead>
          <tbody>
            <template v-if="!isRoot">
              <tr
                v-for="sub in subfolders"
                :key="sub"
                class="reqtab__folder"
                :class="{ 'reqtab__folder--over': over === sub }"
                @dragover="onDragOver($event, sub)"
                @dragleave="over = null"
                @drop="onDrop($event, sub)"
              >
                <td class="reqtab__muted-cell">dossier</td>
                <td colspan="6">
                  <button
                    type="button"
                    class="reqtab__link reqtab__link--folder"
                    @click="guard(() => requirements.openList(projectId, sub))"
                  >
                    {{ folderName(sub) }}
                  </button>
                  <span class="reqtab__muted-cell reqtab__after">{{ subfolderLine(sub) }}</span>
                </td>
              </tr>
            </template>
            <tr
              v-for="r in isRoot ? listed : direct"
              :key="r.id"
              class="reqtab__row"
              :class="{ 'reqtab__row--ended': r.status === 'ended' }"
              draggable="true"
              @dragstart="onDragStart($event, r.id)"
            >
              <td>
                <button type="button" class="reqtab__link reqtab__id" @click="open(r.id)">
                  {{ r.id }}
                </button>
              </td>
              <td>
                <span class="reqtab__name">{{ r.title }}</span>
                <span v-if="isRoot && r.folder" class="reqtab__folder-path">
                  {{ folderLabel(r.folder) }}
                </span>
              </td>
              <td>{{ KIND_LABELS[r.type] }}</td>
              <td>
                <span class="reqtab__crit" :class="`reqtab__crit--${r.criticality}`">
                  {{ CRITICALITY_LABELS[r.criticality] }}
                </span>
              </td>
              <td class="reqtab__mono">{{ versionRange(productOf(r.product), r) }}</td>
              <td class="reqtab__mono">{{ r.tests > 0 ? r.tests : "—" }}</td>
              <td>
                <span class="reqtab__status" :class="`reqtab__status--${r.status}`">
                  <span v-if="STATUS_LABELS[r.status].mark" aria-hidden="true">
                    {{ STATUS_LABELS[r.status].mark }}
                  </span>
                  {{ STATUS_LABELS[r.status].text }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else-if="view" class="reqtab__muted">
          <template v-if="isRoot && all.length > 0"
            >Aucune exigence ne correspond au filtre.</template
          >
          <template v-else>
            Aucune exigence {{ isRoot ? "" : "dans ce dossier " }}: « + Exigence » crée la première.
          </template>
        </p>
      </template>
      <p v-if="!isRoot" class="reqtab__note">
        Glisser une exigence sur un dossier l'y range. Supprimer un dossier ne supprime jamais
        d'exigence.
      </p>
    </template>
  </div>
</template>

<style scoped>
.reqtab {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.reqtab__crumbs,
.reqtab__muted,
.reqtab__note {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.reqtab__error {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-danger);
}

.reqtab__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.reqtab__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.reqtab__summary {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.reqtab__spacer {
  flex: 1;
}

.reqtab__rename,
.reqtab__new input,
.reqtab__search {
  box-sizing: border-box;
  min-height: var(--control-md);
  padding: 0.1875rem 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: var(--color-surface);
}

.reqtab__rename {
  font-size: var(--text-title);
  font-weight: 600;
}

.reqtab__new {
  margin: 0;
}

.reqtab__new input {
  width: 20rem;
}

.reqtab__rename:focus-visible,
.reqtab__new input:focus-visible,
.reqtab__search:focus-visible,
.reqtab__type:focus-visible,
.reqtab__link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.reqtab__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.reqtab__search {
  width: 14rem;
}

.reqtab__types {
  display: flex;
  gap: 0.25rem;
}

.reqtab__modes {
  display: flex;
  gap: 1rem;
  border-bottom: 1px solid var(--color-border);
}

.reqtab__mode {
  min-height: var(--control-md);
  margin-bottom: -1px;
  padding: 0 0.125rem;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  font: inherit;
  color: var(--color-muted);
  cursor: pointer;
}

.reqtab__mode[aria-selected="true"] {
  border-bottom-color: var(--color-accent);
  font-weight: 600;
  color: var(--color-text);
}

.reqtab__mode:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.reqtab__type {
  min-height: var(--control-sm);
  padding: 0 0.625rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  font: inherit;
  font-size: var(--text-small);
  color: var(--color-text);
  background: var(--color-surface);
  cursor: pointer;
}

.reqtab__type[aria-pressed="true"] {
  border-color: var(--color-accent);
  color: var(--color-accent-text);
  background-color: var(--color-accent-soft);
}

.reqtab__check {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  font-size: var(--text-small);
}

.reqtab__table {
  width: 100%;
  border-collapse: collapse;
}

.reqtab__table th {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-align: left;
  text-transform: uppercase;
  color: var(--color-muted);
}

.reqtab__table td {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.reqtab__row--ended td,
.reqtab__row--ended .reqtab__link {
  color: var(--color-subtle);
}

.reqtab__folder--over td {
  background-color: var(--color-accent-soft);
}

.reqtab__link {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  text-align: left;
  color: var(--color-link);
  cursor: pointer;
}

.reqtab__after {
  margin-left: 0.5rem;
}

.reqtab__link:hover {
  text-decoration: underline;
}

.reqtab__link--folder {
  font-weight: 600;
  color: var(--color-text);
}

.reqtab__id,
.reqtab__mono {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.reqtab__name {
  display: block;
}

.reqtab__folder-path,
.reqtab__muted-cell {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.reqtab__crit--critical {
  font-weight: 600;
  color: var(--color-danger);
}

.reqtab__status {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.reqtab__status--covered {
  color: var(--color-success);
}
</style>
