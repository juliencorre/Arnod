<script setup lang="ts">
/**
 * Vue d'un dossier du référentiel (5.2-d, 4.1-a bis ; docs/plan-meme-barre.md, MB10). Sa barre : le
 * dossier parent, le nom modifiable sur place (la même commande que « Renommer »), la dernière
 * exécution, ce qu'il range et ses étiquettes ; à droite « + Test », « ⋯ », « ▶ Exécuter le
 * dossier ». Dessous, les onglets Contenu, Propriétés, Avant / Après et Qualité, et au bout ce qui
 * règle l'onglet montré : « Filtrer ▾ » ou l'ordre des notes.
 *
 * Contenu dans l'ordre d'exécution (4.1-a bis, AM37 ; décisions Q3 et Q4 du plan d'alignement) : #,
 * Type, Nom, Contenu, Résultat. Un test ou un sous-dossier se nomme sur place (« Entrée pour
 * créer »). Les nombres sont des comptages d'affichage sur l'arborescence fournie par le cœur.
 * Ctrl+clic et Maj+clic (Ctrl+Espace, Maj+Espace) sur les lignes alimentent la sélection multiple de
 * l'arborescence et sa barre d'actions (4.1-a quater).
 *
 * AM38 (4.1-a ter) : ⋮⋮ réordonne les lignes (glisser, ou ↑ ↓ sur la poignée) ; déposer un
 * élément sur le milieu d'un sous-dossier l'y range. Le cœur écrit les rangs (`tree_reorder`).
 *
 * V2, lot B (4.9-b, `docs/plan-v2.md`, ET1 à ET3) : les étiquettes du dossier valent pour tout ce
 * qu'il contient (R4) ; chaque ligne montre les siennes (effectives, fournies par le cœur), et un
 * filtre estompe celles qui ne les portent pas : « 6 tests sur 28 · les autres sont estompés ».
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import FolderQualityView from "@/components/quality/FolderQualityView.vue";
import CreateTemplateDialog from "@/components/templates/CreateTemplateDialog.vue";
import InstanceTab from "@/components/templates/InstanceTab.vue";
import TemplateTab from "@/components/templates/TemplateTab.vue";
import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import MenuButton from "@/components/ui/MenuButton.vue";
import PageBar from "@/components/ui/PageBar.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import TabRow from "@/components/ui/TabRow.vue";
import type { RowTab } from "@/components/ui/tabs";
import BarEnvironment from "@/components/workbench/BarEnvironment.vue";
import TagsEditor from "@/components/workbench/TagsEditor.vue";
import FolderHooks from "@/components/zones/FolderHooks.vue";
import FolderProperties from "@/components/zones/FolderProperties.vue";
import { useFolderTags } from "@/composables/useFolderTags";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { countLabel, formatAgo } from "@/lib/format";
import { isToggleClick } from "@/lib/platform";
import { folderSummary } from "@/lib/quality";
import { countNode, countTitle, hasVerdict, lastPlayed, runCounts, runVerdict } from "@/lib/status";
import { initial } from "@/lib/sync";
import { foldTag, hasTags, tagCounts, taggedTests } from "@/lib/tags";
import { findFolder, folderCounts, testCount, type FolderNode } from "@/lib/tree";
import { useFlowsStore } from "@/stores/flows";
import { useQualityStore } from "@/stores/quality";
import { useRunsStore } from "@/stores/runs";
import { useSelectionStore } from "@/stores/selection";
import { useSyncStore } from "@/stores/sync";
import { isTemplatePath } from "@/stores/templates";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { TreeNode } from "@/types/ipc";

const props = defineProps<{ projectId: string; path: string }>();
const sync = useSyncStore();
const flows = useFlowsStore();
const quality = useQualityStore();
const runs = useRunsStore();
const selection = useSelectionStore();
const toasts = useToastStore();
const workbench = useWorkbenchStore();
const pageCrumbs = usePageCrumbs();
const guard = useGuard();

// --- V4 (docs/plan-v4.md) : Avant / Après, propriétés, template ----------------------------

/** Onglet de la vue : contenu, propriétés (4.8-a), Avant / Après (4.7-c) ou qualité (4.11-b). */
type View = "content" | "properties" | "hooks" | "quality";
const view = ref<View>("content");
const propertyCount = computed(
  () =>
    (flows.properties[flows.folderKey(props.projectId, props.path)] ?? []).filter(
      (p) => p.origin.kind === "here",
    ).length,
);
/** Notes du dossier, lues à l'ouverture de « Qualité ». */
const notes = computed(() => quality.folderOf(props.projectId, props.path));
const tabs = computed<RowTab<View>[]>(() => [
  { id: "content", label: "Contenu" },
  { id: "properties", label: "Propriétés", count: propertyCount.value },
  { id: "hooks", label: "Avant / Après" },
  { id: "quality", label: "Qualité", count: notes.value?.grade },
]);
const panelId = useId();
const tabId = (id: View): string => `${panelId}-${id}`;

/** Ordre des notes : celui du dossier, ou la plus basse d'abord. */
const order = ref<"folder" | "score">("folder");
const ORDERS = [
  { id: "folder", label: "Ordre du dossier" },
  { id: "score", label: "Par note" },
] as const;
watch(
  () => [props.projectId, props.path] as const,
  () => {
    void flows.loadProperties(props.projectId, props.path).catch(() => undefined);
  },
  { immediate: true },
);
/** Tests directs du dossier : ses tests, ses requêtes libres et ses utilisations (R13). */
const directTests = computed(
  () =>
    (folder.value?.children ?? []).filter(
      (c) => c.kind === "request" || c.test || c.template !== null,
    ).length,
);
const creatingTemplate = ref(false);

const titleId = useId();
const handleHintId = useId();

const folder = computed<FolderNode | null>(() =>
  findFolder(workbench.trees[props.projectId]?.tests ?? [], props.path),
);
const name = computed(() => props.path.split("/").at(-1) ?? props.path);
const crumbs = computed(() => pageCrumbs.ofFolder(props.projectId, props.path));

/** « 4 tests · 2 sous-dossiers » (sans les zéros, sauf les tests). */
const summary = computed(() => (folder.value ? folderCounts(folder.value).join(" · ") : ""));

/** Run du projet, s'il joue ou vient de jouer ce dossier. */
const run = computed(() => {
  const current = workbench.runs[props.projectId];
  return current?.contract === null && current.folder === props.path ? current : null;
});
const running = computed(() => run.value !== null && !run.value.finished);

/**
 * « ✕ 24/28 », « il y a 5 min » : tout ce que range le dossier (ST2) ; « ◐ 17/28 » pendant son
 * exécution.
 */
const last = computed(() => {
  const current = run.value;
  if (current && !current.finished) {
    return { ...runVerdict(current, runCounts(current.items)), ago: "" };
  }
  const node = folder.value;
  const played = node && lastPlayed(node, workbench.statuses[props.projectId]);
  if (!played) return null;
  const count = countNode(node, workbench.statuses[props.projectId]);
  return {
    text: `${played.passed ? "✓" : "✕"} ${String(count.passed)}/${String(count.executed)}`,
    spoken: `${played.passed ? "Réussi" : "En échec"}, ${countTitle(count)}`,
    ago: formatAgo(played.at),
    tone: played.passed ? ("ok" as const) : ("ko" as const),
  };
});

// --- Barre (T5, T14, MB10) ---------------------------------------------------------------

const bar = useTemplateRef<InstanceType<typeof PageBar>>("bar");
const tagsEditor = useTemplateRef<InstanceType<typeof TagsEditor>>("tagsEditor");

/** Titre validé (Entrée ou sortie du champ) : la même commande que « Renommer ». */
async function renameFolder(next: string): Promise<void> {
  try {
    await workbench.rename(props.projectId, props.path, next);
  } catch (caught) {
    bar.value?.reset();
    toasts.showError(caught);
  }
}

/** Quand la barre est étroite, « + Test » rejoint « Nouveau sous-dossier ». */
const menu = computed<MenuItem[]>(() => [
  ...(bar.value?.narrow ? [{ id: "test", label: "Nouveau test" }] : []),
  { id: "folder", label: "Nouveau sous-dossier" },
  { id: "tags", label: "Étiquettes…" },
  { id: "template", label: "Créer un template de ce dossier", separatorBefore: true },
  { id: "command", label: "Copier la commande", detail: "arnod run" },
]);

function onMenu(id: string): void {
  if (id === "test" || id === "folder") void startCreate(id);
  else if (id === "tags") void nextTick(() => tagsEditor.value?.start());
  else if (id === "template") creatingTemplate.value = true;
  else guard(() => workbench.copyCommand(props.projectId, props.path));
}

type Kind = "request" | "test" | "folder";
const kindOf = (node: TreeNode): Kind =>
  node.kind === "request" ? "request" : node.test ? "test" : "folder";

/**
 * Colonne « Contenu » : étapes d'un test, tests d'un dossier (« 12 tests · 4 smoke » pendant un
 * filtre) ; rien pour une requête.
 */
function content(node: TreeNode): string {
  if (node.kind === "request") return "—";
  if (node.test) return countLabel(node.children.length, "étape", "étapes");
  const tests = countLabel(testCount(node), "test", "tests");
  if (filter.value.length === 0) return tests;
  return `${tests} · ${String(taggedTests(node, filter.value).matching)} ${filter.value.join(" ")}`;
}

/** Colonne « Résultat » : dernière exécution, « réussies/exécutées » pour un dossier. */
function result(node: TreeNode): { text: string; tone: "ok" | "ko" | "none" } {
  const { passed, executed } = countNode(node, workbench.statuses[props.projectId]);
  if (executed === 0) return { text: "—", tone: "none" };
  const tone = passed === executed ? "ok" : "ko";
  if (node.kind === "folder" && !hasVerdict(node))
    return { text: `${String(passed)}/${String(executed)}`, tone };
  return { text: tone === "ok" ? "✓ Réussi" : "✕ Échec", tone };
}

function open(node: TreeNode): void {
  if (node.kind === "request") void workbench.openRequest(props.projectId, node.path);
  else if (node.test) void workbench.openTest(props.projectId, node.path);
  else void workbench.openFolder(props.projectId, node.path);
}

// --- Sélection multiple (4.1-a quater, T8) ------------------------------------------------

const paths = computed(() => (folder.value?.children ?? []).map((child) => child.path));

/** Ctrl+clic ajoute ou retire la ligne, Maj+clic prend la plage ; `true` si la touche est prise. */
function pick(event: MouseEvent | KeyboardEvent, node: TreeNode): boolean {
  if (isToggleClick(event)) {
    selection.toggle(props.projectId, node.path);
    return true;
  }
  if (event.shiftKey) {
    selection.range(props.projectId, node.path, paths.value);
    return true;
  }
  return false;
}

/** Un clic sur le nom ouvre l'élément ; avec Ctrl ou Maj, il le choisit (géré par la ligne). */
function onNameClick(event: MouseEvent, node: TreeNode): void {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (selection.count > 0) selection.clear();
  open(node);
}

/** Au clavier, sur le nom : Ctrl+Espace ajoute ou retire, Maj+Espace prend la plage. */
function onNameSpace(event: KeyboardEvent, node: TreeNode): void {
  if (pick(event, node)) event.preventDefault();
}

// --- Étiquettes (V2, lot B, 4.9-b) ------------------------------------------------------

const folderTags = useFolderTags(() => props);

/** Étiquettes du filtre de la vue (ET3) ; les lignes qui ne les portent pas sont estompées. */
const filter = ref<string[]>([]);
/** « Filtrer ▾ » (T9) : les étiquettes de ce que contient le dossier, à cocher ; aucune, pas de filtre. */
const filterItems = computed<MenuItem[]>(() => {
  const chosen = new Set(filter.value.map(foldTag));
  return tagCounts(folder.value?.children ?? []).map(({ tag }) => ({
    id: `tag:${tag}`,
    label: tag,
    checked: chosen.has(foldTag(tag)),
  }));
});

function onFilter(id: string): void {
  const tag = id.slice(4);
  if (filter.value.some((t) => foldTag(t) === foldTag(tag))) removeFilter(tag);
  else filter.value = [...filter.value, tag];
}

function removeFilter(tag: string): void {
  filter.value = filter.value.filter((t) => foldTag(t) !== foldTag(tag));
}

/** « 6 tests sur 28 · les autres sont estompés » ; à l'étroit, « 6 tests sur 28 ». */
const filterSummary = computed(() => {
  const current = folder.value;
  if (!current || filter.value.length === 0) return "";
  const { matching, total } = taggedTests(current, filter.value);
  const count = `${countLabel(matching, "test", "tests")} sur ${String(total)}`;
  return bar.value?.reduced ? count : `${count} · les autres sont estompés`;
});

/** Étiquettes montrées sur une ligne : effectives pour une requête, du dossier sinon. */
function rowTags(node: TreeNode): string[] {
  return node.tags;
}

/** La ligne répond au filtre ; sans filtre, toutes. */
function matches(node: TreeNode): boolean {
  if (filter.value.length === 0) return true;
  if (node.kind === "request") return hasTags(node.tags, filter.value);
  return taggedTests(node, filter.value).matching > 0;
}

// --- Réordonner et ranger (AM38) --------------------------------------------------------

const ROW_DRAG = "application/x-arnod-ligne";
const table = useTemplateRef<HTMLElement>("table");
/** Ligne survolée pendant un glisser, et où irait l'élément. */
const dropping = ref<{ path: string; where: "before" | "after" | "into" } | null>(null);
let dragged: string | null = null;

/** Nouvel ordre : `path` retiré, puis remis à la place `index` (dans la liste sans lui). */
function moved(path: string, index: number): string[] {
  const order = (folder.value?.children ?? []).map((child) => child.path).filter((p) => p !== path);
  order.splice(Math.max(0, Math.min(index, order.length)), 0, path);
  return order;
}

async function focusHandle(path: string): Promise<void> {
  await nextTick();
  table.value
    ?.querySelector<HTMLElement>(`.folder__handle[data-path="${CSS.escape(path)}"]`)
    ?.focus();
}

/** ↑ ↓ sur la poignée : la ligne monte ou descend d'un rang (R12, équivalent du glisser). */
function onHandleKey(event: KeyboardEvent, node: TreeNode, index: number): void {
  const delta = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
  if (delta === 0) return;
  event.preventDefault();
  const count = folder.value?.children.length ?? 0;
  const target = index + delta;
  if (target < 0 || target >= count) return;
  guard(async () => {
    await workbench.reorder(props.projectId, props.path, moved(node.path, target));
    await focusHandle(node.path);
  });
}

function onDragStart(event: DragEvent, node: TreeNode): void {
  dragged = node.path;
  event.dataTransfer?.setData(ROW_DRAG, node.path);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

/** Place du dépôt dans la ligne : avant, après, ou dans un sous-dossier (son milieu). */
function placeOf(event: DragEvent, node: TreeNode): "before" | "after" | "into" {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const ratio = box.height > 0 ? (event.clientY - box.top) / box.height : 0.5;
  if (kindOf(node) === "folder" && ratio > 0.25 && ratio < 0.75) return "into";
  return ratio < 0.5 ? "before" : "after";
}

function onDragOver(event: DragEvent, node: TreeNode): void {
  if (dragged === null || dragged === node.path) return;
  event.preventDefault();
  dropping.value = { path: node.path, where: placeOf(event, node) };
}

function onDrop(event: DragEvent, node: TreeNode, index: number): void {
  const source = dragged ?? event.dataTransfer?.getData(ROW_DRAG) ?? null;
  const where = dropping.value?.where ?? "before";
  dropping.value = null;
  dragged = null;
  if (source === null || source === "" || source === node.path) return;
  event.preventDefault();
  if (where === "into") {
    guard(() => workbench.move(props.projectId, source, node.path));
    return;
  }
  const from = folder.value?.children.findIndex((child) => child.path === source) ?? -1;
  // Index dans la liste sans l'élément glissé.
  const at = (where === "before" ? index : index + 1) - (from >= 0 && from < index ? 1 : 0);
  guard(() => workbench.reorder(props.projectId, props.path, moved(source, at)));
}

function onDragEnd(): void {
  dragged = null;
  dropping.value = null;
}

// --- Nom saisi sur place (« Entrée pour créer ») -----------------------------------------

const creating = ref<"test" | "folder" | null>(null);
const newName = ref("");
const error = ref<string | null>(null);
const field = useTemplateRef<HTMLInputElement>("field");

async function startCreate(kind: "test" | "folder"): Promise<void> {
  view.value = "content";
  creating.value = kind;
  newName.value = "";
  error.value = null;
  await nextTick();
  field.value?.focus();
}

async function submitCreate(): Promise<void> {
  const kind = creating.value;
  const wanted = newName.value.trim();
  if (kind === null) return;
  if (wanted === "") {
    error.value = kind === "test" ? "Donnez un nom au test." : "Donnez un nom au sous-dossier.";
    return;
  }
  try {
    if (kind === "test") await workbench.createTest(props.projectId, props.path, wanted);
    else await workbench.createFolder(props.projectId, props.path, wanted);
    creating.value = null;
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  }
}

function cancelCreate(): void {
  creating.value = null;
  error.value = null;
}
</script>

<template>
  <TemplateTab v-if="isTemplatePath(path)" :project-id="projectId" :path="path" />
  <InstanceTab v-else-if="folder?.template" :project-id="projectId" :path="path" />
  <section v-else-if="folder" class="page folder" :aria-labelledby="titleId">
    <PageBar
      ref="bar"
      :title-id="titleId"
      :title="name"
      editable="Nom du dossier"
      :crumbs="crumbs"
      :menu="menu"
      :menu-label="`Actions du dossier ${name}`"
      @rename="renameFolder"
      @menu="onMenu"
    >
      <template #facts="{ reduced }">
        <BarFact
          v-if="last"
          class="folder__last"
          v-bind="last"
          :short="reduced"
          :action="run ? 'Voir le run' : undefined"
          @open="guard(() => runs.open(projectId))"
        />
        <BarFact v-if="!reduced" class="folder__summary" :text="summary" />
        <TagsEditor
          ref="tagsEditor"
          v-model="folderTags"
          class="folder__tags"
          compact
          quiet
          :project-id="projectId"
          label="Étiquettes du dossier"
        />
      </template>
      <template #actions="{ narrow }">
        <BarEnvironment :project-id="projectId" />
        <BaseButton v-if="!narrow" @click="startCreate('test')">+ Test</BaseButton>
      </template>
      <template #main="{ narrow }">
        <BaseButton v-if="running" @click="guard(() => workbench.cancelRun(projectId))"
          >Arrêter</BaseButton
        >
        <BaseButton
          v-else
          variant="primary"
          :disabled="folder.children.length === 0"
          @click="guard(() => workbench.runFolder(projectId, path))"
        >
          <span
            >▶ Exécuter<span :class="{ 'visually-hidden': narrow }">{{ " le dossier" }}</span></span
          >
        </BaseButton>
      </template>
    </PageBar>
    <TabRow
      v-model="view"
      page
      label="Vue du dossier"
      :tabs="tabs"
      :panel="panelId"
      :tab-id="tabId"
      tab-class="folder__view"
    >
      <div
        v-if="view === 'content' && filterItems.length > 0"
        class="folder__tools"
        role="group"
        aria-label="Filtre par étiquettes"
      >
        <span role="status" class="folder__status"
          ><span v-if="filterSummary" class="folder__filter-summary">{{
            filterSummary
          }}</span></span
        >
        <span v-for="tag in filter" :key="tag" class="folder__chip">
          {{ tag }}
          <button
            type="button"
            class="folder__chip-remove"
            :aria-label="`Retirer ${tag} du filtre`"
            @click="removeFilter(tag)"
          >
            ×
          </button>
        </span>
        <MenuButton
          class="folder__filter-button"
          label="Filtrer"
          spoken="Filtrer par étiquettes"
          :items="filterItems"
          small
          @select="onFilter"
        />
      </div>
      <div v-else-if="view === 'quality' && notes" class="folder__tools">
        <BarFact class="folder__notes" :text="folderSummary(notes)" />
        <SegmentedControl
          v-if="notes.tests.length > 1"
          v-model="order"
          label="Ordre des tests"
          :options="ORDERS"
        />
      </div>
    </TabRow>

    <div :id="panelId" class="page__body" role="tabpanel" :aria-labelledby="tabId(view)">
      <FolderProperties v-if="view === 'properties'" :project-id="projectId" :path="path" />
      <!-- V9 lot B (4.11-b) : notes des tests du dossier. -->
      <FolderQualityView
        v-else-if="view === 'quality'"
        :project-id="projectId"
        :path="path"
        :by-score="order === 'score'"
      />
      <FolderHooks
        v-else-if="view === 'hooks'"
        :project-id="projectId"
        :path="path"
        :tests="directTests"
        :content="summary"
      />
      <template v-else>
        <p :id="handleHintId" class="visually-hidden">
          Flèches haut et bas pour déplacer la ligne ; glisser pour réordonner, ou déposer sur un
          sous-dossier pour l'y ranger. Ctrl+clic ou Ctrl+Espace sur le nom choisit la ligne, Maj la
          plage.
        </p>
        <div v-if="folder.children.length > 0 || creating" class="page__card folder__list">
          <table ref="table" class="page__table" :aria-label="`Contenu de ${name}`">
            <thead>
              <tr>
                <th scope="col" class="folder__grip"><span class="visually-hidden">Ordre</span></th>
                <th scope="col" class="folder__num">#</th>
                <th scope="col">Type</th>
                <th scope="col">Nom</th>
                <th scope="col" class="folder__contents">Contenu</th>
                <th scope="col">Résultat</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(node, index) in folder.children"
                :key="node.path"
                class="folder__row"
                :class="[
                  dropping?.path === node.path && `folder__row--${dropping.where}`,
                  !matches(node) && 'folder__row--faded',
                  selection.has(projectId, node.path) && 'folder__row--picked',
                ]"
                @click="pick($event, node)"
                @dragover="onDragOver($event, node)"
                @dragleave="dropping = null"
                @drop="onDrop($event, node, index)"
              >
                <td class="folder__grip">
                  <button
                    type="button"
                    class="folder__handle"
                    draggable="true"
                    :data-path="node.path"
                    :aria-label="`Déplacer ${node.name}`"
                    :aria-describedby="handleHintId"
                    @click.stop
                    @dragstart="onDragStart($event, node)"
                    @dragend="onDragEnd"
                    @keydown="onHandleKey($event, node, index)"
                  >
                    ⋮⋮
                  </button>
                </td>
                <td class="folder__num">{{ index + 1 }}</td>
                <td>
                  <span
                    v-if="node.kind === 'request'"
                    class="folder__method"
                    :class="node.method && `folder__method--${node.method.toLowerCase()}`"
                    >{{ node.method }}</span
                  >
                  <span v-else class="folder__kind">{{
                    kindOf(node) === "test" ? "test" : "dossier"
                  }}</span>
                </td>
                <td>
                  <div class="folder__cell">
                    <button
                      type="button"
                      class="folder__name"
                      :class="{ 'folder__name--folder': kindOf(node) === 'folder' }"
                      :aria-describedby="handleHintId"
                      @click="onNameClick($event, node)"
                      @keydown.space="onNameSpace($event, node)"
                    >
                      {{ node.name }}
                    </button>
                    <span v-if="node.kind === 'folder'" class="folder__inside folder__muted">{{
                      content(node)
                    }}</span>
                    <span v-if="selection.has(projectId, node.path)" class="visually-hidden">
                      sélectionné</span
                    >
                    <span v-for="tag in rowTags(node)" :key="tag" class="folder__row-tag">{{
                      tag
                    }}</span>
                    <span
                      v-if="node.kind === 'request' && sync.receivedBy(projectId, node.path)"
                      class="folder__author"
                      :title="`Modifiée par ${sync.receivedBy(projectId, node.path)} à la dernière récupération`"
                      ><span aria-hidden="true">{{
                        initial(sync.receivedBy(projectId, node.path) ?? "")
                      }}</span
                      ><span class="visually-hidden"
                        >modifiée par {{ sync.receivedBy(projectId, node.path) }}</span
                      ></span
                    >
                  </div>
                </td>
                <td class="folder__contents folder__muted">{{ content(node) }}</td>
                <td :class="`folder__result folder__result--${result(node).tone}`">
                  {{ result(node).text }}
                </td>
              </tr>
              <tr v-if="creating" class="folder__row folder__row--new">
                <td class="folder__grip" />
                <td class="folder__num">{{ folder.children.length + 1 }}</td>
                <td>
                  <span class="folder__kind">{{ creating === "test" ? "test" : "dossier" }}</span>
                </td>
                <td colspan="3">
                  <form class="folder__create" novalidate @submit.prevent="submitCreate">
                    <input
                      ref="field"
                      v-model="newName"
                      type="text"
                      autocomplete="off"
                      :aria-label="
                        creating === 'test' ? 'Nom du nouveau test' : 'Nom du nouveau sous-dossier'
                      "
                      :placeholder="creating === 'test' ? 'Nom du test' : 'Nom du sous-dossier'"
                      :aria-invalid="error !== null"
                      @keydown.esc.prevent="cancelCreate"
                    />
                    <span class="folder__hint">Entrée pour créer · Échap pour annuler</span>
                  </form>
                  <p v-if="error" class="folder__error" role="alert">{{ error }}</p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="folder__empty">Ce dossier est vide.</p>
      </template>
    </div>
    <CreateTemplateDialog
      :open="creatingTemplate"
      :project-id="projectId"
      :folder="path"
      :summary="summary"
      @close="creatingTemplate = false"
    />
  </section>
  <p v-else class="page__body folder__empty">Ce dossier n'existe plus.</p>
</template>

<style scoped>
/* Les étiquettes se coupent les premières, avant le nom. */
.folder__tags {
  flex: 10 1 8rem;
  max-width: max-content;
  padding: 0.1875rem;
  overflow-x: auto;
  scrollbar-width: thin;
}

/* Au bout des onglets : ce qui règle l'onglet montré. */
.folder__tools {
  display: flex;
  flex: 1 1 14rem;
  align-items: center;
  justify-content: flex-end;
  gap: 0.5rem;
  min-width: 0;
  max-width: max-content;
  margin-left: auto;
}

.folder__status {
  min-width: 0;
  overflow: hidden;
  font-size: var(--text-small);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
}

/* Étiquette du filtre : active, donc en accent doux. */
.folder__chip,
.folder__row-tag {
  display: inline-flex;
  flex: none;
  align-items: center;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
}

.folder__chip {
  padding-left: 0.625rem;
  background-color: var(--color-accent-soft);
}

.folder__chip-remove {
  min-width: var(--control-xs);
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.folder__chip-remove:hover {
  color: var(--color-danger);
}

.folder__chip-remove:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

/* Le nom, puis ses étiquettes : à l'étroit, elles passent entières sous lui. */
.folder__cell {
  display: flex;
  flex-wrap: wrap;
  gap: 0.125rem 0.375rem;
  align-items: center;
}

.folder__row-tag {
  padding: 0 0.5rem;
  white-space: nowrap;
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.folder__empty {
  margin: 0;
  color: var(--color-muted);
}

/* Pastille de l'auteur d'un changement récupéré (7.1-d) : une initiale. */
.folder__author {
  display: inline-grid;
  place-items: center;
  min-width: 1rem;
  height: 1rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 600;
  background: var(--color-accent-soft);
}

/* Estompée par la couleur, jamais par l'opacité (Impeccable). */
.folder__row--faded,
.folder__row--faded :is(.folder__name, .folder__method, .folder__kind, .folder__result) {
  color: var(--color-subtle);
}

/* À l'étroit, ce que contient un test ou un dossier passe à côté de son nom. */
.folder__list {
  container-type: inline-size;
}

.folder__inside {
  display: none;
}

.folder__grip {
  width: 1.5rem;
}

@container (max-width: 28rem) {
  .folder__contents {
    display: none;
  }

  .folder__inside {
    display: inline;
  }

  .page__table .folder__grip {
    padding-inline: 0.25rem;
  }

  .page__table .folder__num {
    padding-left: 0;
  }
}

.folder__num {
  width: 1.5rem;
  color: var(--color-muted);
}

.folder__handle {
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

.folder__handle:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

/* Où irait la ligne glissée : un trait avant ou après, un cadre pour « ranger dans ». */
.folder__row--before td {
  box-shadow: inset 0 2px 0 var(--color-accent);
}

.folder__row--after td {
  box-shadow: inset 0 -2px 0 var(--color-accent);
}

.folder__row--into td {
  background-color: var(--color-accent-soft);
}

/* 4.1-a quater : ligne de la sélection multiple, en fond accent doux (DE7). */
.folder__row--picked td {
  background-color: var(--color-accent-soft);
}

.folder__method {
  font: 600 var(--text-caption) var(--font-mono);
}

.folder__method--get {
  color: var(--color-success);
}

.folder__method--post,
.folder__method--put,
.folder__method--patch {
  color: var(--color-link);
}

.folder__method--delete {
  color: var(--color-danger);
}

.folder__kind {
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

/* Comme dans la barre latérale : un dossier en 600, un test ou une requête en 400. */
.folder__name {
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  text-align: left;
  color: var(--color-text);
  cursor: pointer;
}

.folder__name:hover {
  text-decoration: underline;
}

.folder__name:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.folder__name--folder {
  font-weight: 600;
}

.folder__muted {
  color: var(--color-muted);
}

.folder__result {
  white-space: nowrap;
}

.folder__result--ok {
  color: var(--color-success);
}

.folder__result--ko {
  color: var(--color-danger);
}

.folder__result--none {
  color: var(--color-muted);
}

.folder__create {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
}

.folder__create input {
  flex: 1;
  min-width: 12rem;
}

.folder__hint {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.folder__error {
  margin: 0.25rem 0 0;
  color: var(--color-danger);
}
</style>
