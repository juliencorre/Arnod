<script setup lang="ts">
/**
 * Référentiel d'exigences (V7 lot B1, `docs/plan-v7.md`, EX1 ; docs/plan-recette-courte.md, RE8 à RE10,
 * RE12) : une barre, une liste, un détail.
 * - 6.2-a, à la racine : toutes les exigences, sous leur dossier ; 6.2-d, l'onglet « Couverture » d'une
 *   version ; « ⋯ » (nouveau dossier, importer, exporter la couverture).
 * - 6.2-a bis, un dossier : tout ce qu'il range ; il se renomme dans la barre (F2) ; « ⋯ » (déplacer,
 *   nouveau sous-dossier, importer, supprimer).
 *
 * À gauche, `RequirementList` sous son filtre (6.2-a quater) ; à droite, l'exigence choisie
 * (`RequirementTab`), où l'on écrit aussi celle que commence « + Exigence » (6.2-a ter). Le cœur
 * calcule l'état d'une exigence ; ici on ne fait que filtrer et compter.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import RequirementList from "@/components/recette/RequirementList.vue";
import RequirementsCoverage from "@/components/recette/RequirementsCoverage.vue";
import RequirementTab from "@/components/recette/RequirementTab.vue";
import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import ListFilter from "@/components/ui/ListFilter.vue";
import type { MenuItem } from "@/components/ui/menu";
import type { PageCrumb } from "@/components/ui/pageBar";
import PageBar from "@/components/ui/PageBar.vue";
import TabRow from "@/components/ui/TabRow.vue";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { useShownRow } from "@/composables/useShownRow";
import { useShownSheet } from "@/composables/useShownSheet";
import { useTestResults } from "@/composables/useTestResults";
import { currentVersion } from "@/lib/recette";
import { draftRows, entryFolder, isNewKey } from "@/lib/requirementEntry";
import {
  emptyLine,
  filterChange,
  filterCriteria,
  filterMenu,
  filterShowing,
  requirementGroups,
  withoutCriterion,
} from "@/lib/requirementList";
import {
  childFolders,
  criticalUncovered,
  filterRows,
  folderLabel,
  folderName,
  folderSummary,
  parentFolder,
  summary,
  within,
  type RequirementFilter,
} from "@/lib/requirements";
import { useRecetteStore } from "@/stores/recette";
import { useRequirementsStore } from "@/stores/requirements";
import type { ShownStep } from "@/types/ipc";

const props = defineProps<{
  tabId: string;
  projectId: string;
  folder: string;
  /** Ce que le cœur retient de la liste pour l'onglet. */
  step: ShownStep | null;
}>();

/** Largeur sous laquelle la liste passe au-dessus du détail. */
const NARROW_REM = 40;

const requirements = useRequirementsStore();
const recette = useRecetteStore();
const guard = useGuard();
const pages = usePageCrumbs();
const ids = { title: useId(), panel: useId(), name: useId() };
const root = useTemplateRef<HTMLElement>("root");
const bar = useTemplateRef<InstanceType<typeof PageBar>>("bar");
const list = useTemplateRef<InstanceType<typeof RequirementList>>("list");
const narrow = useNarrow(() => root.value, NARROW_REM);

watch(
  () => props.projectId,
  (projectId) => {
    guard(() => requirements.refresh(projectId));
    if (!(projectId in recette.lists)) guard(() => recette.load(projectId));
  },
  { immediate: true },
);
// Un test rejoué change l'état de ce qu'il couvre.
useTestResults(
  () => props.projectId,
  () => {
    guard(() => requirements.refresh(props.projectId));
  },
);

const view = computed(() => requirements.lists[props.projectId] ?? null);
const isRoot = computed(() => props.folder === "");
const missing = computed(
  () => view.value !== null && !isRoot.value && !view.value.folders.includes(props.folder),
);
const products = computed(() => recette.products(props.projectId));
const productOf = (id: string | null) => products.value.find((p) => p.id === id) ?? null;
const subfolders = computed(() => childFolders(view.value?.folders ?? [], props.folder));
/** Tout ce que range le dossier de la page, sous-dossiers compris. */
const rows = computed(() =>
  (view.value?.requirements ?? []).filter((r) => within(r.folder, props.folder)),
);

/** D'où vient la page : le projet, ou le référentiel puis le dossier parent. */
const from = computed<PageCrumb[]>(() => {
  const { projectId, folder } = props;
  if (folder === "") return [pages.ofProject(projectId)];
  const list = { kind: "requirements", projectId } as const;
  const parent = parentFolder(folder);
  const top = pages.ofPage("Exigences", { ...list, folder: "" }, "Toutes les exigences");
  return parent === ""
    ? [top]
    : [top, pages.ofPage(folderName(parent), { ...list, folder: parent }, folderLabel(parent))];
});

// --- Filtre (6.2-a quater) : il appartient à l'onglet --------------------------------------------

/** Le produit ne se choisit que s'il y en a plusieurs, ou si une exigence a perdu le sien. */
const choices = computed(() =>
  props.projectId in recette.lists &&
  (products.value.length > 1 || rows.value.some((r) => productOf(r.product) === null))
    ? products.value
    : [],
);
const filter = computed<RequirementFilter>(
  () =>
    requirements.filters[props.tabId] ?? {
      // Le référentiel montre d'abord un produit ; un dossier, tout ce qu'il range.
      product: isRoot.value ? (choices.value[0]?.id ?? null) : null,
      text: "",
      type: null,
      showEnded: false,
    },
);
const filterProduct = computed(() =>
  choices.value.length === 0 ? null : (productOf(filter.value.product)?.name ?? null),
);

function setFilter(change: Partial<RequirementFilter>): void {
  requirements.filters[props.tabId] = { ...filter.value, ...change };
}

const ofProduct = computed(() =>
  filter.value.product === null
    ? rows.value
    : rows.value.filter((r) => r.product === filter.value.product),
);
const listed = computed(() => filterRows(rows.value, filter.value));

// --- Liste ---------------------------------------------------------------------------------------

/** Ce que l'on écrit dans cette page : les nouvelles exigences, et celles que l'on modifie. */
const drafts = computed(() =>
  draftRows(
    requirements
      .entriesOf(props.projectId)
      .filter(({ entry }) => entry.id !== null || within(entry.folder, props.folder)),
  ),
);
const newKeys = computed(() => drafts.value.filter((d) => d.id === null).map((d) => d.key));
const groups = computed(() =>
  requirementGroups({
    page: props.folder,
    rows: listed.value,
    drafts: drafts.value,
    empty:
      filter.value.text.trim() === "" && filter.value.type === null
        ? subfolders.value.filter((folder) => !rows.value.some((r) => within(r.folder, folder)))
        : [],
  }),
);
const listedIds = computed(() => groups.value.flatMap((g) => g.items.map((item) => item.id)));

// --- Ce que montre le détail (R6) ----------------------------------------------------------------

const { shown, choose, keep } = useShownRow(() => ({
  tabId: props.tabId,
  given: props.step,
  ids: view.value === null ? null : [...newKeys.value, ...rows.value.map((r) => r.id)],
  listed: listedIds.value,
}));
const sheet = useShownSheet({
  shown: () => shown.value,
  read: (id) =>
    isNewKey(id) || requirements.detail(props.projectId, id)
      ? null
      : requirements.loadDetail(props.projectId, id),
  replaced: () => list.value?.focusShown(),
});

/** Créée, copiée, ou suivie d'un lien : la liste la montre, même si un critère la cachait. */
function show(id: string): void {
  const row = rows.value.find((r) => r.id === id);
  // Rangée hors de ce dossier : elle a son onglet.
  if (!row) {
    guard(() => requirements.openRequirement(props.projectId, id));
    return;
  }
  if (!listed.value.includes(row)) setFilter(filterShowing(row, filter.value));
  choose(id);
}

// --- « + Exigence » (6.2-a ter) -------------------------------------------------------------------

/** Ligne montrée avant « + Exigence » : « Annuler » y revient. */
let before: string | null = null;

/** Le détail a son propre bouton plein : « Créer l'exigence », ou « Enregistrer ». */
const writing = computed(
  () =>
    mode.value === "list" &&
    shown.value !== null &&
    requirements.entry(props.projectId, shown.value) !== null,
);

function startNew(): void {
  if (shown.value !== null && !isNewKey(shown.value)) before = shown.value;
  mode.value = "list";
  choose(requirements.startNew(props.projectId, props.folder, filter.value.product ?? ""));
}

// --- Liste ou couverture d'une version (6.2-d) ----------------------------------------------------

const MODES = [
  { id: "list", label: "Liste" },
  { id: "coverage", label: "Couverture" },
] as const;
const mode = ref<"list" | "coverage">("list");

/** Produit de la couverture et de l'import : celui du filtre, sinon le premier. */
const measured = computed(() => productOf(filter.value.product) ?? products.value[0] ?? null);
const chosenVersion = ref<string | null>(null);
/** Version mesurée : celle qu'on a choisie, sinon la version en cours du produit. */
const version = computed({
  get: () =>
    measured.value?.versions.find((v) => v.id === chosenVersion.value)?.id ??
    currentVersion(measured.value)?.id ??
    null,
  set: (id) => {
    chosenVersion.value = id;
    const product = products.value.find((p) => p.versions.some((v) => v.id === id)) ?? null;
    if (product !== measured.value) setFilter({ product: product?.id ?? null });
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

// --- Renommer dans la barre, nommer un nouveau dossier sur place, « ⋯ » ----------------------------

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
  const { projectId, folder } = props;
  // Un dossier vide se supprime aussitôt (« Annuler » le remet) ; sinon, Arnod demande où
  // ranger ses exigences (6.2-a bis).
  if (rows.value.length === 0) guard(() => requirements.removeFolder(projectId, folder, null));
  else requirements.dialog = { kind: "deleteFolder", projectId, folder };
}

/** Ni liste ni détail : il n'y a rien à montrer, ni dossier à ouvrir. */
const isEmpty = computed(
  () => groups.value.length === 0 && rows.value.length === 0 && !naming.value,
);
</script>

<template>
  <section v-if="missing" class="page reqtab" aria-label="Exigences">
    <div class="page__body">
      <p class="page__muted">Ce dossier n'existe plus dans le projet.</p>
    </div>
  </section>

  <section v-else ref="root" class="page reqtab" :aria-labelledby="ids.title">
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
      <template #facts="{ narrow: tight }">
        <template v-if="view && isRoot">
          <BarFact v-if="!tight" :text="summary(ofProduct)" />
          <BarFact
            v-if="criticalUncovered(ofProduct)"
            :text="criticalUncovered(ofProduct)"
            tone="ko"
          />
        </template>
        <BarFact v-else-if="view" :text="folderSummary(subfolders.length, rows)" />
      </template>
      <template v-if="!isRoot" #help>
        <p>Glisser une exigence sur le titre d'un dossier l'y range.</p>
        <p>Supprimer un dossier ne supprime jamais d'exigence.</p>
      </template>
      <template #main>
        <BaseButton :variant="writing ? 'secondary' : 'primary'" @click="startNew">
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

    <div
      v-if="mode === 'coverage' || isEmpty"
      :id="ids.panel"
      class="page__body"
      :role="isRoot ? 'tabpanel' : undefined"
    >
      <p
        v-for="problem in view?.problems ?? []"
        :key="problem.path"
        class="page__error"
        role="alert"
      >
        {{ problem.path }} : {{ problem.message }}
      </p>
      <RequirementsCoverage
        v-if="mode === 'coverage'"
        :project-id="projectId"
        :product="measured?.id ?? null"
        :version="version"
      />
      <p v-else-if="view" class="page__muted">
        Aucune exigence{{ isRoot ? "" : " dans ce dossier" }} : « + Exigence » crée la première.
      </p>
    </div>

    <div
      v-else
      :id="ids.panel"
      class="page__split"
      :class="{ 'page__split--stacked': narrow }"
      :role="isRoot ? 'tabpanel' : undefined"
    >
      <div class="page__list">
        <ListFilter
          v-if="rows.length > 0"
          :text="filter.text"
          label="Filtrer les exigences"
          search="Rechercher une exigence"
          :items="filterMenu(rows, filter, choices)"
          :criteria="filterCriteria(filter, filterProduct)"
          @update:text="setFilter({ text: $event })"
          @select="setFilter(filterChange($event, filter))"
          @remove="setFilter(withoutCriterion($event))"
        />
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
        <p
          v-for="problem in view?.problems ?? []"
          :key="problem.path"
          class="page__error"
          role="alert"
        >
          {{ problem.path }} : {{ problem.message }}
        </p>
        <p v-if="rows.length > 0 && listed.length === 0" class="page__muted" role="status">
          {{ emptyLine(rows, filter, filterProduct) }}
        </p>
        <RequirementList
          ref="list"
          :project-id="projectId"
          :groups="groups"
          :shown="shown"
          @choose="choose"
          @open-folder="guard(() => requirements.openList(projectId, $event))"
        />
      </div>
      <div class="page__detail" @pointerdown.capture="keep" @focusin="keep">
        <RequirementTab
          v-if="sheet !== null"
          :key="sheet"
          in-list
          :project-id="projectId"
          :requirement-id="isNewKey(sheet) ? null : sheet"
          :folder="isNewKey(sheet) ? entryFolder(sheet) : ''"
          @show="show"
          @cancelled="choose(before)"
        />
        <div v-else-if="shown === null" class="page__body">
          <p class="page__muted">
            {{
              rows.length === 0
                ? "Aucune exigence : « + Exigence » crée la première."
                : "Aucune exigence sélectionnée."
            }}
          </p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.reqtab__version {
  margin-left: auto;
  min-height: var(--control-sm);
}

.reqtab__new {
  margin: 0 0 0.5rem;
  padding: 0 0.25rem;
}

.reqtab__new input {
  box-sizing: border-box;
  width: 100%;
}
</style>
