<script setup lang="ts">
/**
 * Référentiel de tests d'un projet (A1 à A8, RC6 de docs/plan-requetes-dans-contrats.md), sous
 * ses contrats dans la barre latérale : dossiers, requêtes sans contrat et actions ; les requêtes
 * liées à un contrat sont rangées sous ce contrat (R1, R5). Une requête choisie s'ouvre en
 * onglet, dans la fenêtre qui suit la sélection (Z5). Les créations partent du « + » de la ligne
 * du projet ou de l'en-tête de la section (`newRequest`, `newFolder`) ; un référentiel vide montre
 * la ligne « Nouvelle requête » (plan de la barre latérale du projet, B4).
 *
 * Lot D (docs/plan-mvp-d-barre-laterale.md) : la section se replie, vide elle l'est par défaut
 * (D1, R6) ; un champ en tête filtre l'arborescence par nom, adresse, `#étiquette` ou méthode,
 * dossiers des résultats dépliés et compte affiché (F1 à F5, `lib/treeFilter.ts`).
 *
 * Lot H (AC1) : l'arbre est un seul arrêt de tabulation (la dernière ligne qui a eu le focus,
 * sinon celle de l'onglet actif, sinon la première), parcouru aux flèches (`lib/treeKeyboard.ts`).
 *
 * Étude des parcours (X6, T1, T4, T5, T14) : une création (test, dossier, requête libre,
 * utilisation d'un template) ajoute sa ligne en saisie, nom proposé et sélectionné ; Entrée
 * valide par le renommage et ouvre l'élément, Échap garde le nom proposé. « Renommer » passe par
 * la même saisie ; plus de fenêtre de nom. Ctrl+N crée dans le dossier de la ligne focalisée ou
 * de l'onglet actif, et ajoute une étape sur un test. « Créer un template… » ouvre sa fenêtre.
 */
import { computed, nextTick, provide, ref, useTemplateRef } from "vue";

import CreateTemplateDialog from "@/components/templates/CreateTemplateDialog.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import SectionHeading from "@/components/ui/SectionHeading.vue";
import TreeFilter from "@/components/workbench/TreeFilter.vue";
import TreeRow from "@/components/workbench/TreeRow.vue";
import { useFolderDrop } from "@/composables/useFolderDrop";
import {
  ancestors,
  creationPlace,
  findFolder,
  findNode,
  folderCounts,
  parentPath,
  visiblePaths,
} from "@/lib/tree";
import { filterTree, parseFilter } from "@/lib/treeFilter";
import { onTreeKeydown, STEP_KEY, TREE_OPEN_ROW, TREE_TAB_STOP } from "@/lib/treeKeyboard";
import { namingTexts, TREE_NAMING, type NamingEnd, type NamingKind } from "@/lib/treeNaming";
import { useCatalogStore } from "@/stores/catalog";
import { useFlowsStore } from "@/stores/flows";
import { useReviewStore } from "@/stores/review";
import { useSelectionStore } from "@/stores/selection";
import { useSidebarStore } from "@/stores/sidebar";
import { useTemplatesStore } from "@/stores/templates";
import { useToastStore } from "@/stores/toasts";
import { useLoadStore } from "@/stores/load";
import { useTransferStore } from "@/stores/transfer";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { TreeNode } from "@/types/ipc";

const props = withDefaults(
  defineProps<{
    projectId: string;
    /**
     * Champ « Filtrer » montré : seulement pour le projet ouvert (O11). Ailleurs, il paraît le
     * temps d'un Ctrl+F et reste tant qu'un filtre est saisi.
     */
    filterable?: boolean;
  }>(),
  { filterable: true },
);

const workbench = useWorkbenchStore();
const loads = useLoadStore();
/** Arborescence sans les requêtes liées à un contrat, calculée par le cœur (R5). */
const nodes = computed(() => workbench.trees[props.projectId]?.tests ?? []);
const projectName = computed(() => useCatalogStore().projectById(props.projectId)?.name ?? "");
/** Un dossier, un test ou un template déposé sur l'en-tête va à la racine du référentiel. */
const rootDrop = useFolderDrop(() => props.projectId, false);
const rootDropping = rootDrop.dropping;
const toasts = useToastStore();
const sidebar = useSidebarStore();
const transfer = useTransferStore();
const selection = useSelectionStore();

// --- Section repliable et filtre (lot D) ---------------------------------------

// V8 lot C (6.6-e) : « ⟲ N À revoir » en tête du référentiel, tant qu'un test est marqué.
const review = useReviewStore();
review.ensure(props.projectId);
const reviewCount = computed(() => review.count(props.projectId));

const open = computed(() =>
  sidebar.isSectionOpen(props.projectId, "tests", nodes.value.length === 0),
);
const filterText = computed({
  get: () => sidebar.filterOf(props.projectId),
  set: (text: string) => {
    sidebar.setFilter(props.projectId, text);
  },
});
const filter = computed(() => parseFilter(filterText.value));
const filtered = computed(() => (filter.value ? filterTree(nodes.value, filter.value) : null));
const shown = computed(() => filtered.value?.nodes ?? nodes.value);
const filterCount = computed(() =>
  filtered.value ? `${String(filtered.value.matched)} sur ${String(filtered.value.total)}` : null,
);
const filterFocused = ref(false);
/** Le champ est montré : projet ouvert, filtre saisi, ou Ctrl+F sur un autre projet. */
const summoned = ref(false);
const filterShown = computed(
  () =>
    requestCount.value > 0 &&
    (props.filterable || filterText.value !== "" || filterFocused.value || summoned.value),
);

// --- Clavier de l'arbre (AC1) -------------------------------------------------

const windows = useWindowsStore();
const flows = useFlowsStore();
/** Dernière ligne qui a eu le focus. */
const current = ref<string | null>(null);
const visible = computed(() =>
  visiblePaths(
    shown.value,
    (folder) =>
      filter.value !== null ||
      !(workbench.trees[props.projectId]?.collapsed ?? []).includes(folder.path),
  ),
);
/**
 * Étape d'un test qui n'est pas une requête (4.2-a) : sa clé `<test>#<étape>` vaut tant que son
 * test est déplié, hors filtre (les étapes n'y sont pas montrées).
 */
function isStepShown(key: string): boolean {
  const test = key.slice(0, key.indexOf(STEP_KEY));
  const id = key.slice(key.indexOf(STEP_KEY) + STEP_KEY.length);
  return (
    filter.value === null &&
    visible.value.includes(test) &&
    !(workbench.trees[props.projectId]?.collapsed ?? []).includes(test) &&
    // Une étape supprimée depuis ne garde pas l'arrêt : il revient à une ligne montrée.
    (findFolder(shown.value, test)?.flowSteps.some((step) => step.id === id) ?? false)
  );
}
/** La ligne `key` (chemin, ou clé d'une étape) est affichée. */
function isShown(key: string): boolean {
  return key.includes(STEP_KEY) ? isStepShown(key) : visible.value.includes(key);
}
/**
 * Ligne de l'onglet actif, si elle est dans ce projet : sa requête, son dossier ou son test. L'étape
 * choisie dans la page d'un test prend la place de son test quand sa ligne est affichée
 * (docs/plan-test-une-page.md, PT17).
 */
const openRow = computed<string | null>(() => {
  const content = windows.activeTab?.content;
  if (content?.kind !== "request" && content?.kind !== "test" && content?.kind !== "folder")
    return null;
  if (content.projectId !== props.projectId) return null;
  const step = content.kind === "test" ? flows.chosen(props.projectId, content.path) : null;
  if (step === null) return content.path;
  const row =
    step.kind === "request"
      ? `${content.path}/${step.file}`
      : `${content.path}${STEP_KEY}${step.id}`;
  return isShown(row) ? row : content.path;
});
provide(TREE_OPEN_ROW, openRow);
const tabStop = computed<string | null>(() => {
  if (current.value !== null && isShown(current.value)) return current.value;
  if (openRow.value !== null && isShown(openRow.value)) return openRow.value;
  return visible.value[0] ?? null;
});
provide(TREE_TAB_STOP, tabStop);

function onTreeFocus(event: FocusEvent): void {
  const item =
    event.target instanceof Element ? event.target.closest<HTMLElement>('[role="treeitem"]') : null;
  const key = item?.dataset.treeKey ?? item?.dataset.path;
  if (key !== undefined) current.value = key;
}
const filterField = useTemplateRef<InstanceType<typeof TreeFilter>>("filterField");

function toggleSection(): void {
  sidebar.setSectionOpen(props.projectId, "tests", !open.value);
}

/** Déplie la section, pour y montrer une création ou le filtre. */
function reveal(): void {
  if (!open.value) sidebar.setSectionOpen(props.projectId, "tests", true);
}

/** Ctrl+F : focus dans le filtre (F5) ; `false` si le référentiel n'a rien à filtrer. */
async function focusFilter(): Promise<boolean> {
  if (requestCount.value === 0) return false;
  reveal();
  summoned.value = true;
  await nextTick();
  filterField.value?.focus();
  summoned.value = false;
  return true;
}

// --- Nom saisi sur place (X6) ----------------------------------------------------

interface Naming {
  path: string;
  /** Nom de l'élément quand la saisie commence : proposé, ou actuel pour un renommage. */
  name: string;
  kind: NamingKind;
  /** Fin du chemin de l'étape 1 sous le test (« /etape-1.yml »), ouverte par Entrée. */
  step?: string;
  error: string | null;
}

const naming = ref<Naming | null>(null);
let namingBusy = false;
const list = useTemplateRef<HTMLElement>("list");

provide(TREE_NAMING, {
  path: computed(() => naming.value?.path ?? null),
  label: computed(() =>
    naming.value ? namingTexts(naming.value.kind, naming.value.name).label : "",
  ),
  keys: computed(() => {
    const texts = naming.value ? namingTexts(naming.value.kind, naming.value.name) : null;
    return { enter: texts?.enter ?? "", escape: texts?.escape ?? "" };
  }),
  error: computed(() => naming.value?.error ?? null),
  done: (name, end) => void finishNaming(name, end),
});

/** Met la ligne `path` en saisie, ses dossiers dépliés et la section ouverte. */
async function startNaming(entry: Omit<Naming, "error">): Promise<void> {
  reveal();
  if (filterText.value !== "") filterText.value = "";
  for (const folder of ancestors(entry.path)) {
    if (workbench.trees[props.projectId]?.collapsed.includes(folder))
      await workbench.toggleFolder(props.projectId, folder);
  }
  naming.value = { ...entry, error: null };
}

/** Rend le focus à la ligne `path` (Échap, ou un renommage validé). */
async function focusRow(path: string): Promise<void> {
  await nextTick();
  current.value = path;
  list.value?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`)?.focus();
}

/** Ouvre l'élément nommé : l'étape 1 d'un test, le dossier, la requête ou l'utilisation. */
async function openNamed(entry: Naming, path: string): Promise<void> {
  if (entry.kind === "test")
    await workbench.openAtUrl(props.projectId, `${path}${entry.step ?? ""}`);
  else if (entry.kind === "request") await workbench.openAtUrl(props.projectId, path);
  else if (entry.kind === "folder" || entry.kind === "instance")
    await workbench.openFolder(props.projectId, path);
  else await focusRow(path);
}

/**
 * Fin de la saisie : un nom changé passe par le renommage (le cœur vérifie qu'il est libre) ;
 * Entrée ouvre ensuite l'élément, Échap garde le nom proposé. Un refus reste sous le champ, sauf
 * quand on a quitté le champ : le nom proposé reste, et la notification dit pourquoi.
 */
async function finishNaming(name: string, end: NamingEnd): Promise<void> {
  const entry = naming.value;
  if (entry === null || namingBusy) return;
  const wanted = name.trim();
  let path = entry.path;
  if (end !== "escape" && wanted !== "" && wanted !== entry.name) {
    namingBusy = true;
    try {
      path = await workbench.rename(props.projectId, entry.path, wanted);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      if (end === "blur") {
        naming.value = null;
        toasts.show(message, { tone: "error" });
      } else naming.value = { ...entry, error: message };
      return;
    } finally {
      namingBusy = false;
    }
  }
  naming.value = null;
  try {
    if (end === "enter") await openNamed(entry, path);
    else if (end === "escape") await focusRow(path);
  } catch (caught) {
    toasts.showError(caught);
  }
}

/** Crée dans `folder` ce que `kind` désigne, puis met sa ligne en saisie (X6). */
async function create(
  kind: "test" | "folder" | "request" | "graphql" | "websocket" | "soap",
  folder: string,
): Promise<void> {
  reveal();
  try {
    if (kind === "test") {
      const step = await workbench.createTest(props.projectId, folder, null, false);
      const path = parentPath(step);
      await startNaming({ path, name: nameAt(path), kind, step: step.slice(path.length) });
    } else if (
      kind === "request" ||
      kind === "graphql" ||
      kind === "websocket" ||
      kind === "soap"
    ) {
      const protocol = kind === "request" ? "http" : kind;
      const path = await workbench.createRequest(props.projectId, folder, null, false, protocol);
      await startNaming({ path, name: nameAt(path), kind: "request" });
    } else {
      const path = await workbench.createFolder(props.projectId, folder, null);
      await startNaming({ path, name: nameAt(path), kind });
    }
  } catch (caught) {
    toasts.showError(caught);
  }
}

/** « Depuis un template ▸ » (T14) : l'utilisation prend le nom du template, à nommer sur place. */
async function useTemplate(template: string, folder: string): Promise<void> {
  try {
    if (workbench.trees[props.projectId]?.collapsed.includes(folder))
      await workbench.toggleFolder(props.projectId, folder);
    const path = await templates.use(props.projectId, template, folder, null, false);
    await startNaming({ path, name: nameAt(path), kind: "instance" });
  } catch (caught) {
    toasts.showError(caught);
  }
}

/** Nom affiché de l'élément `path` dans l'arborescence relue. */
function nameAt(path: string): string {
  return findNode(nodes.value, path)?.name ?? path.split("/").at(-1) ?? path;
}

// --- Ctrl+N à la place de la ligne ou de l'onglet (T1) --------------------------------

/** Ligne focalisée de cet arbre, sinon l'élément de l'onglet actif. */
function contextPath(): string | null {
  const focused = document.activeElement?.closest<HTMLElement>('[role="treeitem"]');
  if (focused && list.value?.contains(focused)) {
    // Une étape qui n'est pas une requête : son test (Ctrl+N y ajoute une étape).
    const key = focused.dataset.treeKey;
    if (key !== undefined) return key.slice(0, key.indexOf(STEP_KEY));
    return focused.dataset.path ?? null;
  }
  const content = windows.activeTab?.content;
  return (content?.kind === "request" || content?.kind === "test" || content?.kind === "folder") &&
    content.projectId === props.projectId
    ? content.path
    : null;
}

// --- « Créer un template… » (T14) ----------------------------------------------------

const templates = useTemplatesStore();
const templateFolder = ref<string | null>(null);
const templateSummary = computed(() => {
  const folder =
    templateFolder.value === null ? null : findFolder(nodes.value, templateFolder.value);
  return folder ? folderCounts(folder).join(" · ") : "";
});

/** Nombre de requêtes du référentiel, pour l'en-tête de la section (I1). */
const requestCount = computed(() => {
  const count = (list: TreeNode[]): number =>
    list.reduce((sum, node) => sum + (node.kind === "folder" ? count(node.children) : 1), 0);
  return count(nodes.value);
});

const ADD_ITEMS: MenuItem[] = [
  // Lot E (4.1-b) : le dossier du test et son étape 1 ; lot K (1.2-a ter) : en premier, Ctrl+N.
  { id: "test", label: "Nouveau test", shortcut: "Ctrl+N" },
  { id: "request", label: "Requête libre" },
  // V3 lot A (GQ1) : une requête GraphQL, à la racine.
  { id: "graphql", label: "Requête GraphQL" },
  // V3 lot C (WS1) : une connexion WebSocket, à la racine.
  { id: "websocket", label: "Connexion WebSocket" },
  // V5 lot A (4.3-f) : une requête SOAP, à la racine.
  { id: "soap", label: "Requête SOAP" },
  { id: "folder", label: "Nouveau dossier", shortcut: "Ctrl+Maj+N" },
];

function onAdd(id: string): void {
  if (id === "request") void newRequest();
  else if (id === "graphql") void newGraphql();
  else if (id === "websocket") void newWebsocket();
  else if (id === "soap") void newSoap();
  else if (id === "test") void newTest();
  else void newFolder();
}

/** Tous les dossiers, pour « Déplacer vers ». */
const folders = computed(() => {
  const found: { path: string; name: string }[] = [];
  const walk = (nodes: TreeNode[]): void => {
    for (const node of nodes) {
      if (node.kind === "folder") {
        found.push({ path: node.path, name: node.name });
        walk(node.children);
      }
    }
  };
  walk(nodes.value);
  return found;
});

async function guard(work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (caught) {
    toasts.show(caught instanceof Error ? caught.message : String(caught), { tone: "error" });
  }
}

async function onAction(id: string, node: TreeNode, target?: string): Promise<void> {
  switch (id) {
    case "new-request":
      await create("request", node.path);
      break;
    case "new-folder":
      await create("folder", node.path);
      break;
    case "rename":
      await startNaming({ path: node.path, name: node.name, kind: "rename" });
      break;
    case "use-template":
      if (target) await useTemplate(target, node.path);
      break;
    case "create-template":
      templateFolder.value = node.path;
      break;
    case "duplicate":
      await guard(() => workbench.duplicate(props.projectId, node.path));
      break;
    case "copy-move":
      transfer.openDialog({ projectId: props.projectId, path: node.path, name: node.name });
      break;
    case "move":
      await guard(() => workbench.move(props.projectId, node.path, target ?? ""));
      break;
    case "run":
      await guard(() => workbench.runFolder(props.projectId, node.path));
      break;
    case "copy-command":
      await guard(() => workbench.copyCommand(props.projectId, node.path));
      break;
    case "load":
      // V9 lot D (CH1) : la charge du test, dans un onglet.
      await guard(() => loads.open(props.projectId, node.path));
      break;
    case "new-test":
      await create("test", node.path);
      break;
    case "add-step":
      await guard(() => workbench.addStep(props.projectId, node.path));
      break;
    case "delete":
      await guard(() => workbench.remove(props.projectId, node.path, node.name));
      break;
    // AM36 : « Dupliquer un test… » d'un dossier, et « Déplacer vers… » par la fenêtre de la
    // sélection (un élément choisi).
    case "duplicate-test":
      if (target) await guard(() => workbench.duplicateFolder(props.projectId, target));
      break;
    case "copy-move-folder":
      transfer.openFolderDialog({
        projectId: props.projectId,
        path: node.path,
        name: node.name,
        template: false,
      });
      break;
    case "move-to":
      selection.clear();
      selection.toggle(props.projectId, node.path);
      selection.moving = true;
      break;
  }
}

/** Requête libre à la racine du projet (menu « + » du projet), nommée sur place (X6). */
async function newRequest(): Promise<void> {
  await create("request", "");
}

/** V3 lot A (GQ1) : requête GraphQL à la racine du projet, nommée sur place. */
async function newGraphql(): Promise<void> {
  await create("graphql", "");
}

/** V3 lot C (WS1) : connexion WebSocket à la racine du projet, nommée sur place. */
async function newWebsocket(): Promise<void> {
  await create("websocket", "");
}

/** V5 lot A (4.3-f) : requête SOAP à la racine du projet, nommée sur place. */
async function newSoap(): Promise<void> {
  await create("soap", "");
}

/**
 * Nouveau dossier (X6, T4) : à la racine depuis un menu du projet ; `here` (Ctrl+Maj+N) : dans le
 * dossier de la ligne focalisée ou de l'onglet actif (à côté d'un test, jamais dedans).
 */
async function newFolder(here = false): Promise<void> {
  const place = here ? creationPlace(nodes.value, contextPath()) : null;
  await create("folder", place?.folder ?? "");
}

/**
 * Lot K (1.2-a ter) et X6 : « Nouveau test », nommé sur place, à la racine depuis un menu du
 * projet ; `here` (Ctrl+N, T1) : dans le dossier de la ligne focalisée ou de l'onglet actif, ou
 * une étape de plus sur un test.
 */
async function newTest(here = false): Promise<void> {
  const place = here ? creationPlace(nodes.value, contextPath()) : null;
  if (place?.test) {
    const test = place.test;
    reveal();
    await guard(() => workbench.addStep(props.projectId, test));
    return;
  }
  await create("test", place?.folder ?? "");
}

defineExpose({ newTest, newRequest, newGraphql, newWebsocket, newSoap, newFolder, focusFilter });
</script>

<template>
  <div class="tree" :class="{ 'band--open': open }">
    <SectionHeading
      icon="tests"
      title="Référentiel de tests"
      :count="requestCount"
      :expanded="open"
      :class="{ 'tree__head--drop': rootDropping }"
      @toggle="toggleSection"
      @dragover="rootDrop.onDragOver"
      @dragleave="rootDrop.onDragLeave"
      @drop="rootDrop.onDrop"
    >
      <BaseMenu
        :items="ADD_ITEMS"
        :label="`Ajouter au référentiel de tests de ${projectName}`"
        align="end"
        @select="onAdd"
      >
        <template #trigger="{ attrs }">
          <button
            type="button"
            class="tree__tool"
            v-bind="attrs"
            :aria-label="`Ajouter au référentiel de tests de ${projectName}`"
            :title="`Ajouter au référentiel de tests de ${projectName}`"
          >
            <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 2.5v7M2.5 6h7" />
            </svg>
          </button>
        </template>
      </BaseMenu>
    </SectionHeading>
    <!-- 1.2-h : le contenu de la bande, rattaché à l'icône de la section par un trait. -->
    <div v-if="open" class="tree__body">
      <button
        v-if="reviewCount > 0"
        type="button"
        class="tree__ghost tree__review"
        @click="review.open(projectId, true)"
        @dblclick="review.open(projectId)"
      >
        <span class="tree__lead tree__mark" aria-hidden="true">⟲</span>
        <span class="tree__review-count">{{ reviewCount }}</span>
        À revoir
      </button>
      <TreeFilter
        v-if="filterShown"
        ref="filterField"
        v-model="filterText"
        :label="`Filtrer le référentiel de tests de ${projectName}`"
        :count="filterCount"
        @focus="filterFocused = true"
        @blur="filterFocused = false"
      />
      <ul
        v-if="shown.length > 0"
        ref="list"
        role="tree"
        class="tree__list"
        :aria-label="`Référentiel de tests de ${projectName}`"
        @keydown="onTreeKeydown"
        @focusin="onTreeFocus"
      >
        <TreeRow
          v-for="node in shown"
          :key="node.path"
          :node="node"
          :depth="0"
          :folders="folders"
          :project-id="projectId"
          :filter="filter"
          @action="onAction"
        />
      </ul>
      <p v-else-if="filter" class="tree__none">Aucune requête ne correspond.</p>
      <button v-else type="button" class="tree__ghost" @click="newTest()">
        <span class="tree__lead" aria-hidden="true">+</span>
        Nouveau test
      </button>
      <p v-if="requestCount > 0 && (filterFocused || filter)" class="tree__help">
        Nom, adresse, #étiquette, méthode · Échap efface
      </p>
    </div>
    <CreateTemplateDialog
      v-if="templateFolder !== null"
      open
      :project-id="projectId"
      :folder="templateFolder"
      :summary="templateSummary"
      @close="templateFolder = null"
    />
  </div>
</template>

<style scoped>
.tree__head--drop {
  box-shadow: inset 0 0 0 1px var(--color-accent);
}

.tree {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.tree__tool {
  display: grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.tree__tool path {
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
}

.tree__tool:hover,
.tree__tool[aria-expanded="true"] {
  background: var(--tree-hover);
}

.tree__tool:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

/* 1.2-h : trait sous l'icône de la section, le long de son contenu. */
.tree__body {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.tree__body::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: calc(var(--tree-pad) + var(--tree-indent) + 0.5rem);
  width: 1px;
  background-color: var(--tree-line);
  pointer-events: none;
}

.tree__list {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Ligne d'ajout, sur la grille des lignes de l'arborescence. */
.tree__ghost {
  display: flex;
  align-items: center;
  gap: var(--tree-gap);
  width: 100%;
  min-height: var(--control-sm);
  padding: 0 var(--tree-pad) 0 calc(var(--tree-pad) + var(--tree-indent) * 2);
  border: none;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body);
  font-weight: 400;
  text-align: left;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.tree__review {
  color: var(--color-text);
}

.tree__mark {
  color: var(--color-text);
}

.tree__review-count {
  font-weight: 600;
}

.tree__ghost:hover {
  background: var(--tree-hover);
}

.tree__ghost:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.tree__none,
.tree__help {
  margin: 0;
  padding: 0.25rem var(--tree-pad) 0.25rem
    calc(var(--tree-pad) + var(--tree-indent) * 2 + var(--tree-lead) + var(--tree-gap));
  font-size: var(--text-small);
  color: var(--color-muted);
}

.tree__help {
  padding-left: calc(var(--tree-pad) + var(--tree-indent) * 2);
  color: var(--color-muted);
}

.tree__lead {
  flex: none;
  width: var(--tree-lead);
  text-align: center;
}
</style>
