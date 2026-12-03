<script setup lang="ts">
/**
 * Un projet dans la barre latérale (docs/plan-barre-laterale-projet.md, B1 à B6) : une ligne
 * pour le projet, sa pastille d'environnement réduite et ses actions (▶ exécuter, + ajouter,
 * ⋯ autres), visibles sur le projet ouvert, au survol comme au focus ; puis ses contrats, avec
 * leurs requêtes, et son référentiel de tests (docs/plan-requetes-dans-contrats.md, RC6).
 *
 * Étude des parcours (1.2-a, 3.3-0 : O9, O10, O11, X8) : la pastille d'environnement est sur la
 * ligne du projet, déplié ou replié (plus de ligne à part) ; un projet replié garde son ⋯ ; le
 * champ « Filtrer » du référentiel n'est montré que pour le projet ouvert (`filterable`). Menu
 * « + » selon 1.2-a ter (S1, D9) : « Ajouter un contrat… » ouvre la fenêtre d'ajout,
 * « Importer… » l'import unique.
 *
 * Grille commune (`--tree-*`, défini par `AppSidebar`) : le chevron du projet, puis sa pastille
 * au retrait d'un niveau, le nom après la colonne de tête ; les lignes du projet s'alignent sur
 * sa pastille.
 */
import { computed, nextTick, useTemplateRef, watch } from "vue";

import ContractsSection from "@/components/contracts/ContractsSection.vue";
import MoreSections from "@/components/templates/MoreSections.vue";
import TemplatesSection from "@/components/templates/TemplatesSection.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import TrayIcon from "@/components/ui/TrayIcon.vue";
import type { MenuItem } from "@/components/ui/menu";
import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import TreePanel from "@/components/workbench/TreePanel.vue";
import { ALL_PROJECTS, useProjectActions } from "@/composables/useProjectActions";
import { vTitleIfCut } from "@/lib/truncate";
import { startProjectDrag } from "@/lib/dnd";
import { countLabel } from "@/lib/format";
import { useCatalogStore } from "@/stores/catalog";
import { useImportStore } from "@/stores/imports";
import { useNavigationStore } from "@/stores/navigation";
import { useNetworkStore } from "@/stores/network";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import { useTemplatesStore } from "@/stores/templates";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ProjectView, TreeNode } from "@/types/ipc";

const props = withDefaults(
  defineProps<{
    project: ProjectView;
    workspaceId: string | null;
    current: boolean;
    /** Le référentiel montre son champ « Filtrer » (projet ouvert, O11). */
    filterable?: boolean;
  }>(),
  { filterable: true },
);

const catalog = useCatalogStore();
const navigation = useNavigationStore();
const workbench = useWorkbenchStore();
const templates = useTemplatesStore();
const windows = useWindowsStore();
const toasts = useToastStore();
const actions = useProjectActions();
const network = useNetworkStore();
const imports = useImportStore();

const tree = useTemplateRef<InstanceType<typeof TreePanel>>("tree");
const contracts = useTemplateRef<InstanceType<typeof ContractsSection>>("contracts");
const environment = useTemplateRef<InstanceType<typeof EnvironmentChip>>("environment");

const id = computed(() => props.project.id);
const name = computed(() => props.project.name);
const expanded = computed(() => workbench.isExpanded(id.value));

/** Rapport du dernier import, lu une fois quand le projet se déplie : le menu ⋯ le rouvre. */
watch(
  [expanded, id],
  ([open, projectId]) => {
    if (open && imports.reports[projectId] === undefined) {
      imports.load(projectId).catch(() => undefined);
    }
  },
  { immediate: true },
);
const missing = computed(() => props.project.status === "missing");
/** « Non classés » : icône de bac, jamais glissé vers un workspace (N3, R5). */
const inbox = computed(() => catalog.isInbox(id.value));

/** Nombre de requêtes du projet, une fois son arborescence lue. */
const requestCount = computed(() => {
  const count = (nodes: TreeNode[]): number =>
    nodes.reduce((sum, node) => sum + (node.kind === "folder" ? count(node.children) : 1), 0);
  const nodes = workbench.trees[id.value]?.nodes;
  return nodes ? count(nodes) : null;
});

const runLabel = computed(() => {
  const env = workbench.activeEnvironment(id.value);
  const what =
    requestCount.value === null
      ? `le projet ${name.value}`
      : countLabel(requestCount.value, "requête", "requêtes");
  return env === null ? `Exécuter ${what}` : `Exécuter ${what} sur ${env}`;
});

/**
 * Menu « + » du projet (1.2-a ter, M1) : ce que le projet sait créer, avec ses raccourcis. Un
 * contrat s'ajoute par une seule fenêtre (coller, fichier, contrat vide : S1) ; « Importer… »
 * ouvre l'import unique, aussi dans un projet qui a déjà du contenu (D9).
 */
const ADD_ITEMS: MenuItem[] = [
  // Lot K (1.2-a ter) : un test d'abord (Ctrl+N), puis une requête libre, hors de tout test.
  { id: "test", label: "Nouveau test", shortcut: "Ctrl+N" },
  { id: "request", label: "Requête libre" },
  { id: "folder", label: "Nouveau dossier", shortcut: "Ctrl+Maj+N" },
  { id: "contract", label: "Ajouter un contrat…", separatorBefore: true },
  { id: "import", label: "Importer…" },
  { id: "environment", label: "Nouvel environnement…" },
];

const moreItems = computed<MenuItem[]>(() => {
  const items: MenuItem[] = [
    { id: "open", label: "Ouvrir le projet" },
    { id: "environments", label: "Gérer les environnements…", shortcut: "Ctrl+Maj+E" },
    // Lot H : réglages du projet, authentification (3.4-a).
    { id: "settings", label: "Réglages du projet…" },
  ];
  // 2.3-f : le rapport du dernier import se rouvre d'ici, même son onglet fermé.
  if (imports.reports[id.value]) items.push({ id: "importReport", label: "Rapport d'import" });
  const workspace = props.workspaceId === null ? null : catalog.workspaceById(props.workspaceId);
  if (workspace) {
    items.push(
      { id: "reveal", label: `Afficher dans « ${ALL_PROJECTS} »`, separatorBefore: true },
      {
        id: "remove",
        label: `Retirer de « ${workspace.name} »`,
        hint: `Le projet reste dans « ${ALL_PROJECTS} ».`,
        tone: "danger",
      },
    );
  }
  return items;
});

/** Déplie le projet (ses environnements et son arborescence sont lus) ; `false` si impossible. */
async function ensureExpanded(): Promise<boolean> {
  if (!expanded.value) {
    try {
      await workbench.expand(id.value);
    } catch (error) {
      workbench.collapse(id.value);
      toasts.showError(error);
      return false;
    }
  }
  await nextTick();
  return true;
}

async function toggle(): Promise<void> {
  if (expanded.value) workbench.collapse(id.value);
  else await ensureExpanded();
}

/** Détachée, la barre n'a pas de vue projet : le projet se déplie (F9). */
async function choose(): Promise<void> {
  if (windows.kind === "sidebar") {
    await ensureExpanded();
    return;
  }
  await actions.openProject(id.value, props.workspaceId);
}

async function run(): Promise<void> {
  if (!(await ensureExpanded())) return;
  try {
    await workbench.runFolder(id.value, "");
  } catch (error) {
    toasts.showError(error);
  }
}

async function onAdd(item: string): Promise<void> {
  if (!(await ensureExpanded())) return;
  // Ctrl+N, Ctrl+Maj+N (« …-here ») : à la place de la ligne ou de l'onglet actif (T1, X6).
  if (item === "test" || item === "test-here") await tree.value?.newTest(item === "test-here");
  else if (item === "request") await tree.value?.newRequest();
  else if (item === "folder" || item === "folder-here")
    await tree.value?.newFolder(item === "folder-here");
  else if (item === "environment") environment.value?.manage(true);
  else if (item === "contract") contracts.value?.add("text");
  else if (item === "import") imports.open(id.value, navigation.currentWorkspaceId);
}

async function onMore(item: string): Promise<void> {
  if (item === "open") await actions.openProject(id.value, props.workspaceId);
  else if (item === "environments") {
    if (await ensureExpanded()) environment.value?.manage();
  } else if (item === "settings") await openSettings();
  else if (item === "importReport") await imports.openReport(id.value);
  else if (item === "reveal") await navigation.showAll(id.value);
  else if (item === "remove" && props.workspaceId !== null) {
    await actions.removeFromWorkspace(id.value, props.workspaceId);
  }
}

/** Lot H : réglages du projet sur son environnement actif (3.4-a). */
async function openSettings(): Promise<void> {
  if (!(await ensureExpanded())) return;
  const env = workbench.activeEnvironment(id.value);
  if (env === null) {
    toasts.show("Créez d'abord un environnement : les réglages s'appliquent à l'un d'eux.");
    return;
  }
  await network.openProjectSettings(id.value, env).catch(toasts.showError);
}

/** Ctrl+F : focus dans le filtre du référentiel (lot D, F5). */
async function focusFilter(): Promise<boolean> {
  if (!(await ensureExpanded())) return false;
  return (await tree.value?.focusFilter()) ?? false;
}

/** Raccourcis de la barre latérale : Ctrl+N, Ctrl+Maj+N, Ctrl+Maj+E (B6, M2) et Ctrl+F (F5). */
defineExpose({
  newTest: () => onAdd("test-here"),
  newRequest: () => onAdd("request"),
  newFolder: () => onAdd("folder-here"),
  manageEnvironments: () => onMore("environments"),
  focusFilter,
});
</script>

<template>
  <li class="project">
    <div class="project__row" :class="{ 'project__row--current': current }">
      <button
        type="button"
        class="project__chevron"
        :aria-expanded="expanded"
        :aria-label="`${expanded ? 'Replier' : 'Déplier'} ${name}`"
        :disabled="missing"
        @click="toggle"
      >
        <span aria-hidden="true">{{ expanded ? "▾" : "▸" }}</span>
      </button>
      <button
        type="button"
        class="project__main"
        :aria-current="current ? 'page' : undefined"
        :draggable="!inbox"
        @dragstart="startProjectDrag($event, id)"
        @click="choose"
      >
        <span class="project__initial" aria-hidden="true">
          <TrayIcon v-if="inbox" />
          <template v-else>{{ name.charAt(0).toUpperCase() }}</template>
        </span>
        <span v-title-if-cut class="project__name">{{ name }}</span>
        <span v-if="missing" class="project__missing" title="Dossier introuvable">
          <span aria-hidden="true">!</span>
          <span class="visually-hidden">(dossier introuvable)</span>
        </span>
      </button>
      <!-- X8, O10 : la pastille réduite, sur la ligne du projet, déplié ou replié. -->
      <span v-if="!missing" class="project__env">
        <EnvironmentChip
          ref="environment"
          :project-id="id"
          variant="project"
          :compact="!expanded"
        />
      </span>
      <span v-if="!missing" class="project__actions">
        <button
          v-if="expanded"
          type="button"
          class="project__tool"
          :aria-label="runLabel"
          :title="runLabel"
          @click="run"
        >
          <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
            <path class="project__fill" d="M4 2.8v6.4L9.2 6z" />
          </svg>
        </button>
        <BaseMenu
          v-if="expanded"
          :items="ADD_ITEMS"
          :label="`Ajouter au projet ${name}`"
          align="end"
          @select="onAdd"
        >
          <template #trigger="{ attrs }">
            <button
              v-bind="attrs"
              type="button"
              class="project__tool"
              :aria-label="`Ajouter au projet ${name}`"
              :title="`Ajouter au projet ${name}`"
            >
              <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
                <path class="project__stroke" d="M6 2.5v7M2.5 6h7" />
              </svg>
            </button>
          </template>
        </BaseMenu>
        <!-- O9 : ⋯ aussi sur un projet replié. -->
        <BaseMenu
          :items="moreItems"
          :label="`Plus d'actions sur ${name}`"
          align="end"
          @select="onMore"
        >
          <template #trigger="{ attrs }">
            <button
              v-bind="attrs"
              type="button"
              class="project__tool"
              :aria-label="`Plus d'actions sur ${name}`"
              :title="`Plus d'actions sur ${name}`"
            >
              <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
                <circle class="project__fill" cx="2.6" cy="6" r="1.1" />
                <circle class="project__fill" cx="6" cy="6" r="1.1" />
                <circle class="project__fill" cx="9.4" cy="6" r="1.1" />
              </svg>
            </button>
          </template>
        </BaseMenu>
      </span>
    </div>
    <div v-if="expanded" class="project__content">
      <ContractsSection ref="contracts" :project-id="id" />
      <!-- V4 (4.8, R21) : « Templates » dès le premier template, ou depuis « Plus ». -->
      <TemplatesSection v-if="templates.sectionShown(id, 'templates')" :project-id="id" />
      <TreePanel ref="tree" :project-id="id" :filterable="filterable" />
      <MoreSections :project-id="id" :name="name" />
    </div>
  </li>
</template>

<style scoped>
.project__row {
  display: flex;
  align-items: center;
  gap: 0;
  min-height: 2rem;
  padding: 0 calc(var(--tree-pad) - 0.125rem) 0 var(--tree-pad);
  border-radius: var(--radius-md);
}

.project__row:hover,
.project__row--current {
  background: var(--color-surface);
}

.project__chevron {
  flex: none;
  width: var(--tree-indent);
  padding: 0.375rem 0.375rem 0.375rem 0;
  border: none;
  border-radius: var(--radius-sm);
  font: inherit;
  font-size: var(--text-small);
  text-align: center;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.project__chevron:disabled {
  cursor: default;
  color: var(--color-subtle);
}

/* Le nom passe avant la pastille (1.2-a) : la place manque, la pastille rétrécit d'abord. */
.project__main {
  box-sizing: border-box;
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: var(--tree-gap);
  min-width: 0;
  padding: 0.375rem 0;
  border: none;
  font: inherit;
  font-size: var(--text-body);
  font-weight: 600;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.project__initial {
  display: grid;
  flex: none;
  place-items: center;
  width: calc(var(--tree-lead) - var(--tree-indent));
  height: 1.25rem;
  border-radius: var(--radius-sm);
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
  background: var(--color-chip);
}

.project__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project__missing {
  font-weight: 700;
  color: var(--color-danger);
}

/* EnvironmentChip a deux racines (menu et dialogue) : l'espacement passe par ce conteneur. La
   pastille réduite garde un nom court (X8) : 90 px au plus, nom complet en infobulle ; à
   l'étroit, son carré de couleur seul (24 px). */
.project__env {
  display: flex;
  flex: 0 1000 auto;
  min-width: 1.5rem;
  max-width: 5.625rem;
  margin-left: 0.5rem;
}

.project__env :deep(.menu) {
  min-width: 0;
  max-width: 100%;
}

/* Actions : présentes dans l'ordre de tabulation, visibles au survol ou au focus. Cachées, elles
   ne prennent aucune largeur : le nom d'un projet n'est pas tronqué pour rien. Le repli porte
   sur les boutons, pas sur leur conteneur, qui couperait les menus ouverts. */
.project__actions {
  display: flex;
  flex: none;
  align-items: center;
}

.project__tool {
  display: grid;
  flex: none;
  place-items: center;
  width: 0;
  height: 1.5rem;
  overflow: hidden;
  opacity: 0;
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.project__row:hover .project__actions,
.project__row:focus-within .project__actions,
.project__row--current .project__actions {
  margin-left: 0.25rem;
}

.project__row:hover .project__tool,
.project__row:focus-within .project__tool,
.project__row--current .project__tool {
  width: 1.5rem;
  opacity: 1;
}

.project__tool:hover,
.project__tool[aria-expanded="true"] {
  background: var(--color-chip);
}

.project__fill {
  fill: var(--color-text);
}

.project__stroke {
  stroke: var(--color-text);
  stroke-width: 1.6;
  stroke-linecap: round;
}

.project__chevron:focus-visible,
.project__main:focus-visible,
.project__tool:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.project__content {
  display: flex;
  flex-direction: column;
  margin: 0.125rem 0 0.75rem;
}
</style>
