<script setup lang="ts">
/**
 * Référentiel d'exigences (V7 lot B1, `docs/plan-v7.md`, EX1), sous la barre commune
 * (`docs/plan-meme-barre.md`, MB1) :
 * - 6.2-a, à la racine : toutes les exigences d'un produit, filtrées (texte, type, terminées),
 *   avec leur dossier, leur criticité, leurs versions (création → fin), leurs tests et leur état ;
 *   6.2-d, l'onglet « Couverture » d'une version ; « ⋯ » (nouveau dossier, importer, exporter la
 *   couverture) ;
 * - 6.2-a bis, un dossier : ses sous-dossiers et ses exigences ; il se renomme dans la barre (F2) ;
 *   « ⋯ » (déplacer, nouveau sous-dossier, importer, supprimer). Glisser une exigence sur un
 *   sous-dossier l'y range.
 * « + Exigence » en ouvre une nouvelle dans le dossier montré. Le cœur calcule l'état et le nombre
 * de tests ; ici on ne fait que filtrer et compter.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import RequirementsCoverage from "@/components/recette/RequirementsCoverage.vue";
import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import type { PageCrumb } from "@/components/ui/pageBar";
import PageBar from "@/components/ui/PageBar.vue";
import SearchInput from "@/components/ui/SearchInput.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import TabRow from "@/components/ui/TabRow.vue";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { currentVersion } from "@/lib/recette";
import {
  CRITICALITY_LABELS,
  KINDS,
  KIND_LABELS,
  STATUS_LABELS,
  childFolders,
  criticalUncovered,
  filterRows,
  folderLabel,
  folderName,
  folderSummary,
  parentFolder,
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
const pages = usePageCrumbs();
const ids = { title: useId(), panel: useId(), ended: useId(), name: useId() };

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

/** D'où vient la page : le projet, ou le référentiel puis le dossier parent. */
const from = computed<PageCrumb[]>(() => {
  const { projectId, folder } = props;
  if (folder === "") return [pages.ofProject(projectId)];
  const list = { kind: "requirements", projectId } as const;
  const parent = parentFolder(folder);
  const root = pages.ofPage("Exigences", { ...list, folder: "" }, "Toutes les exigences");
  return parent === ""
    ? [root]
    : [root, pages.ofPage(folderName(parent), { ...list, folder: parent }, folderLabel(parent))];
});

// --- Filtres (6.2-a) ---------------------------------------------------------------------

const product = ref<string | null>(null);
const text = ref("");
const TYPES = [
  { id: "all", label: "Tous" },
  ...KINDS.map((id) => ({ id, label: KIND_LABELS[id] })),
] as const;
const type = ref<RequirementKind | "all">("all");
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
    type: type.value === "all" ? null : type.value,
    showEnded: showEnded.value,
  }),
);
/** Le produit ne se choisit que s'il y en a plusieurs, ou si une exigence a perdu le sien. */
const severalProducts = computed(
  () =>
    props.projectId in recette.lists &&
    (products.value.length > 1 || all.value.some((r) => productOf(r.product) === null)),
);

// --- Liste ou couverture d'une version (6.2-d) -------------------------------------------

const MODES = [
  { id: "list", label: "Liste" },
  { id: "coverage", label: "Couverture" },
] as const;
const mode = ref<"list" | "coverage">("list");

/** Produit de la couverture et de l'import : celui du filtre, sinon le premier. */
const measured = computed(() => productOf(product.value ?? "") ?? products.value[0] ?? null);
const chosenVersion = ref<string | null>(null);
/** Version mesurée : celle qu'on a choisie, sinon la version en cours du produit. */
const version = computed({
  get: () =>
    measured.value?.versions.find((v) => v.id === chosenVersion.value)?.id ??
    currentVersion(measured.value)?.id ??
    null,
  set: (id) => {
    chosenVersion.value = id;
    product.value = products.value.find((p) => p.versions.some((v) => v.id === id))?.id ?? null;
  },
});
const versions = computed(() =>
  products.value.flatMap((p) =>
    p.versions.map((v) => ({ id: v.id, label: `${p.name} ${v.number}`, number: v.number })),
  ),
);
const measuredVersion = computed(() => versions.value.find((v) => v.id === version.value) ?? null);
/** Exigences écartées de la couverture montrée, citées par son aide. */
const excluded = computed(() => {
  const coverage = requirements.coverage(props.projectId);
  return coverage?.version === version.value ? coverage.excluded : [];
});

function exportCoverage(): void {
  const [p, v] = [measured.value, version.value];
  if (p && v) guard(() => requirements.exportCoverage(props.projectId, p.id, v));
}

/** « Importer (CSV) » : dans la version en cours du produit montré. */
function importCsv(): void {
  const p = measured.value;
  if (p === null) {
    guard(() => Promise.reject(new Error("Ajoutez d'abord un produit et ses versions.")));
    return;
  }
  const since = currentVersion(p)?.id ?? "";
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

// --- Renommer dans la barre, nommer un nouveau dossier sur place, « ⋯ » --------------------

const bar = useTemplateRef<InstanceType<typeof PageBar>>("bar");
/** À l'étroit, le tableau laisse le type, qui se choisit au-dessus de lui. */
const reduced = computed(() => bar.value?.reduced ?? false);
const naming = ref(false);
const name = ref("");
const nameInput = useTemplateRef<HTMLInputElement>("nameInput");

function rename(value: string): void {
  guard(async () => {
    try {
      await requirements.renameFolder(props.projectId, props.folder, value);
    } catch (error) {
      bar.value?.reset();
      throw error;
    }
  });
}

async function startNaming(): Promise<void> {
  mode.value = "list";
  naming.value = true;
  name.value = "";
  await nextTick();
  nameInput.value?.focus();
}

function commitName(): void {
  if (!naming.value) return;
  naming.value = false;
  const value = name.value.trim();
  if (value !== "") guard(() => requirements.createFolder(props.projectId, props.folder, value));
}

const menu = computed<MenuItem[]>(() =>
  isRoot.value
    ? [
        { id: "subfolder", label: "Nouveau dossier" },
        { id: "import", label: "Importer (CSV)" },
        ...(measuredVersion.value
          ? [
              {
                id: "export",
                label: "Exporter la couverture",
                hint: measuredVersion.value.label,
              },
            ]
          : []),
      ]
    : [
        { id: "rename", label: "Renommer", shortcut: "F2" },
        { id: "move", label: "Déplacer vers…" },
        { id: "subfolder", label: "Nouveau sous-dossier" },
        { id: "import", label: "Importer (CSV)" },
        { id: "delete", label: "Supprimer", tone: "danger", separatorBefore: true },
      ],
);

function onMenu(id: string): void {
  if (id === "rename") bar.value?.rename();
  else if (id === "move")
    requirements.dialog = { kind: "moveFolder", projectId: props.projectId, folder: props.folder };
  else if (id === "subfolder") void startNaming();
  else if (id === "import") importCsv();
  else if (id === "export") exportCoverage();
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
  <section v-if="missing" class="page reqtab" aria-label="Exigences">
    <div class="page__body">
      <p class="page__muted">Ce dossier n'existe plus dans le projet.</p>
    </div>
  </section>

  <section v-else class="page reqtab" :aria-labelledby="ids.title">
    <PageBar
      ref="bar"
      :title-id="ids.title"
      :title="isRoot ? 'Exigences' : folderName(folder)"
      :editable="isRoot ? undefined : 'Nom du dossier'"
      :crumbs="from"
      :menu="menu"
      :menu-label="
        isRoot ? 'Actions sur les exigences' : `Actions du dossier ${folderName(folder)}`
      "
      help-label="Aide sur les dossiers d'exigences"
      @rename="rename"
      @menu="onMenu"
    >
      <template #facts="{ narrow }">
        <template v-if="view && isRoot">
          <BarFact v-if="!narrow" :text="summary(ofProduct)" />
          <BarFact
            v-if="criticalUncovered(ofProduct)"
            :text="criticalUncovered(ofProduct)"
            tone="ko"
          />
        </template>
        <BarFact v-else-if="view" :text="folderSummary(subfolders.length, direct)" />
      </template>
      <template v-if="!isRoot" #help>
        <p>Glisser une exigence sur un dossier l'y range.</p>
        <p>Supprimer un dossier ne supprime jamais d'exigence.</p>
      </template>
      <template #main>
        <BaseButton variant="primary" @click="guard(() => requirements.openNew(projectId, folder))">
          + Exigence
        </BaseButton>
      </template>
    </PageBar>

    <!-- 6.2-a / 6.2-d : liste ou couverture d'une version. -->
    <TabRow
      v-if="isRoot"
      v-model="mode"
      page
      label="Vue du référentiel"
      :tabs="MODES"
      :panel="ids.panel"
      tab-class="reqtab__mode"
    >
      <template v-if="mode === 'coverage' && measuredVersion">
        <select v-model="version" class="reqtab__version" aria-label="Version métier">
          <option v-for="v in versions" :key="v.id" :value="v.id">{{ v.label }}</option>
        </select>
        <HelpButton label="Aide sur la couverture">
          <p>
            Comptées : les exigences de {{ measured?.name }} créées en
            {{ measuredVersion.number }} ou avant, et sans fin avant {{ measuredVersion.number }}.
            <template v-if="excluded.length > 0">
              {{ excluded.join(", ") }} {{ excluded.length > 1 ? "sont exclues" : "est exclue" }}.
            </template>
          </p>
          <p>Par environnement : ✓ réussie, ✕ en échec, ○ pas jouée, — sans test.</p>
        </HelpButton>
      </template>
    </TabRow>

    <div :id="ids.panel" class="page__body" :role="isRoot ? 'tabpanel' : undefined">
      <p
        v-for="problem in view?.problems ?? []"
        :key="problem.path"
        class="page__error"
        role="alert"
      >
        {{ problem.path }} : {{ problem.message }}
      </p>

      <RequirementsCoverage
        v-if="isRoot && mode === 'coverage'"
        :project-id="projectId"
        :product="measured?.id ?? null"
        :version="version"
      />
      <template v-else>
        <p v-if="naming" class="reqtab__new">
          <label :for="ids.name" class="visually-hidden">Nom du dossier</label>
          <input
            :id="ids.name"
            ref="nameInput"
            v-model="name"
            type="text"
            autocomplete="off"
            placeholder="Nom du dossier, Entrée pour créer"
            @keydown.enter.prevent="commitName"
            @keydown.esc.prevent="naming = false"
            @blur="commitName"
          />
        </p>

        <!-- 6.2-a : filtres de la liste. -->
        <div v-if="isRoot && all.length > 0" class="reqtab__filters">
          <select v-if="severalProducts" v-model="product" aria-label="Produit">
            <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}</option>
            <option :value="null">Tous les produits</option>
          </select>
          <SearchInput
            v-model="text"
            class="reqtab__search"
            label="Rechercher une exigence"
            placeholder="Rechercher…"
          />
          <SegmentedControl v-model="type" label="Type" :options="TYPES" class="reqtab__types" />
          <label class="reqtab__check">
            <input :id="ids.ended" v-model="showEnded" type="checkbox" />
            Afficher les terminées
          </label>
        </div>

        <div
          v-if="(isRoot ? listed.length : subfolders.length + direct.length) > 0"
          class="page__card"
        >
          <table
            class="page__table"
            :aria-label="isRoot ? 'Exigences' : `Contenu du dossier ${folderName(folder)}`"
          >
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">{{ isRoot ? "Exigence · dossier" : "Nom" }}</th>
                <th v-if="!reduced" scope="col">Type</th>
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
                  <td class="reqtab__quiet">dossier</td>
                  <td :colspan="reduced ? 5 : 6">
                    <button
                      type="button"
                      class="link reqtab__link--folder"
                      @click="guard(() => requirements.openList(projectId, sub))"
                    >
                      {{ folderName(sub) }}
                    </button>
                    <span class="reqtab__quiet reqtab__after">{{ subfolderLine(sub) }}</span>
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
                  <button type="button" class="link reqtab__id" @click="open(r.id)">
                    {{ r.id }}
                  </button>
                </td>
                <td>
                  <span class="reqtab__name">{{ r.title }}</span>
                  <span v-if="isRoot && r.folder" class="reqtab__quiet">
                    {{ folderLabel(r.folder) }}
                  </span>
                </td>
                <td v-if="!reduced">{{ KIND_LABELS[r.type] }}</td>
                <td>
                  <span :class="`reqtab__crit--${r.criticality}`">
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
        </div>
        <p v-else-if="view" class="page__muted">
          <template v-if="isRoot && all.length > 0"
            >Aucune exigence ne correspond au filtre.</template
          >
          <template v-else>
            Aucune exigence{{ isRoot ? "" : " dans ce dossier" }} : « + Exigence » crée la première.
          </template>
        </p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.reqtab__new {
  margin: 0;
}

.reqtab__new input {
  width: min(100%, 20rem);
}

.reqtab__version {
  margin-left: auto;
  min-height: var(--control-sm);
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

.reqtab__check {
  display: flex;
  margin-left: auto;
  align-items: center;
  gap: 0.375rem;
  font-size: var(--text-small);
}

.reqtab__row--ended :is(td, .link) {
  color: var(--color-subtle);
}

.reqtab__folder--over td {
  background-color: var(--color-accent-soft);
}

.reqtab__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.reqtab__after {
  margin-left: 0.5rem;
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

.reqtab__id {
  white-space: nowrap;
}

.reqtab__name {
  display: block;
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
