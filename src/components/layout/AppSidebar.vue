<script setup lang="ts">
/**
 * Barre latérale. Au premier lancement (1a) : « Aucun projet pour l'instant. ».
 * Ensuite (2a) : les projets du workspace ouvert (ou tous ; « Projets · N » pour les lecteurs
 * d'écran seulement, 1.2-h), chacun
 * avec ses actions, son environnement et son arborescence (`SidebarProject`,
 * docs/plan-barre-laterale-projet.md) ; un dossier introuvable est signalé (P10).
 * Sur « Tous les projets » (2e, 2f), un rappel dit comment en sortir. Ctrl+N crée une
 * requête, Ctrl+Maj+N un dossier et Ctrl+Maj+E ouvre les environnements du projet sélectionné
 * (B6, M2 du lot D) ; Ctrl+F, quand la barre latérale a le focus, met le focus dans le filtre de
 * son référentiel (F5).
 *
 * Étude des parcours (1.2-a : O1, O11, X10) : en tête, le champ-bouton « Rechercher… Ctrl+K »
 * ouvre la palette ; seul le projet ouvert montre « Filtrer » ; en pied, une seule entrée
 * « + Projet ▾ » (Nouveau projet…, Ouvrir un dossier…, Importer…, et dans un workspace
 * « Ajouter un projet existant… »).
 */
import { computed, onBeforeUnmount, onMounted, useId, useTemplateRef, watch } from "vue";

import SidebarProject from "@/components/layout/SidebarProject.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import SectionIcon from "@/components/ui/SectionIcon.vue";
import type { MenuItem } from "@/components/ui/menu";
import { useProjectActions } from "@/composables/useProjectActions";
import { formatCombo } from "@/lib/shortcuts";
import { useCatalogStore } from "@/stores/catalog";
import { useDialogStore } from "@/stores/dialogs";
import { useImportStore } from "@/stores/imports";
import { useInterfaceStore } from "@/stores/interface";
import { useNavigationStore } from "@/stores/navigation";
import { useSearchStore } from "@/stores/search";
import { contentProject, useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";

const catalog = useCatalogStore();
const dialogs = useDialogStore();
const navigation = useNavigationStore();
const workbench = useWorkbenchStore();
const shortcuts = useInterfaceStore();
const windows = useWindowsStore();
const imports = useImportStore();
const search = useSearchStore();
const { addExistingProject } = useProjectActions();
const projectsLabelId = useId();

const workspaceId = computed(() => navigation.currentWorkspaceId);
const projects = computed(() =>
  workspaceId.value === null ? catalog.projects : catalog.projectsOf(workspaceId.value),
);
const openProjectId = computed(() =>
  navigation.view.kind === "project" ? navigation.view.projectId : null,
);

// Un projet replié montre son environnement : il est lu sans déplier le projet.
watch(
  () => projects.value.filter((p) => p.status !== "missing").map((p) => p.id),
  (ids) => {
    for (const id of ids) void workbench.peekEnvironments(id);
  },
  { immediate: true },
);

/**
 * Sur « Tous les projets » de la fenêtre principale : on en sort en ouvrant un projet
 * de la liste ou en choisissant un workspace (la barre détachée n'ouvre pas de projet).
 */
const showHint = computed(() => navigation.view.kind === "all" && windows.kind !== "sidebar");

/**
 * Projet à qui revient le champ « Filtrer » (O11) : le projet ouvert, sinon celui de l'onglet
 * actif, sinon le premier déplié (barre détachée, qui n'ouvre pas de projet).
 */
const filterProjectId = computed(() => {
  const content = windows.activeTab?.content;
  return (
    openProjectId.value ??
    (content ? contentProject(content) : null) ??
    projects.value.find((p) => workbench.isExpanded(p.id))?.id ??
    null
  );
});

/** « Rechercher… » : la palette n'existe que dans la fenêtre principale (X10). */
const searchable = computed(() => windows.kind !== "sidebar");
const searchKeys = computed(() => shortcuts.keysOf("search").map(formatCombo)[0] ?? null);
const searchLabel = computed(() =>
  searchKeys.value === null ? "Rechercher" : `Rechercher (${searchKeys.value})`,
);

/** « + Projet ▾ » (O1) : créer, ouvrir un dossier, importer ; dans un workspace, en reprendre un. */
const projectItems = computed<MenuItem[]>(() => [
  { id: "new", label: "Nouveau projet…" },
  { id: "open", label: "Ouvrir un dossier…" },
  { id: "import", label: "Importer…" },
  ...(workspaceId.value === null
    ? []
    : [{ id: "existing", label: "Ajouter un projet existant…", separatorBefore: true }]),
]);

function onProject(id: string): void {
  const workspace = workspaceId.value;
  if (id === "new") dialogs.openNewProject(workspace);
  else if (id === "open") void addExistingProject(workspace);
  else if (id === "import") imports.open(null, workspace);
  else if (id === "existing" && workspace !== null) dialogs.openAddProjects(workspace);
}

type ProjectBlock = InstanceType<typeof SidebarProject>;
const blocks = new Map<string, ProjectBlock>();

function register(projectId: string, block: unknown): void {
  if (block) blocks.set(projectId, block as ProjectBlock);
  else blocks.delete(projectId);
}

/** Projet sélectionné : celui de l'onglet actif, sinon le projet ouvert, sinon le premier déplié. */
function selectedProject(): string | null {
  const content = windows.activeTab?.content;
  const candidates = [
    content ? contentProject(content) : null,
    openProjectId.value,
    projects.value.find((p) => workbench.isExpanded(p.id))?.id,
  ];
  return candidates.find((id) => id !== undefined && id !== null && blocks.has(id)) ?? null;
}

const aside = useTemplateRef<HTMLElement>("aside");

type Shortcut = "test" | "folder" | "env" | "filter";

/** Raccourci voulu, d'après les préférences du poste (1.6-f bis). */
function shortcutOf(event: KeyboardEvent): Shortcut | null {
  if (shortcuts.matches(event, "newTest")) return "test";
  if (shortcuts.matches(event, "newFolder")) return "folder";
  if (shortcuts.matches(event, "environments")) return "env";
  // Le filtre ne vaut que dans la barre latérale : ailleurs, la touche reste au navigateur ou à
  // l'éditeur (portée « sidebar »).
  if (shortcuts.matches(event, "filterTree") && aside.value?.contains(document.activeElement))
    return "filter";
  return null;
}

function onKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented) return;
  const wanted = shortcutOf(event);
  if (wanted === null) return;
  const projectId = selectedProject();
  const block = projectId === null ? undefined : blocks.get(projectId);
  if (!block) return;
  event.preventDefault();
  if (wanted === "test") void block.newTest();
  else if (wanted === "folder") void block.newFolder();
  else if (wanted === "filter") void block.focusFilter();
  else void block.manageEnvironments();
}

onMounted(() => {
  window.addEventListener("keydown", onKeydown);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
});
</script>

<template>
  <aside ref="aside" class="sidebar" aria-label="Barre latérale">
    <button
      v-if="searchable && !catalog.isFirstRun"
      type="button"
      class="sidebar__search"
      :aria-label="searchLabel"
      title="Rechercher un élément, ou une commande après « > »"
      @click="search.show()"
    >
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="7" cy="7" r="5" />
        <path d="M11 11l3.5 3.5" />
      </svg>
      <span class="sidebar__search-text">Rechercher…</span>
      <kbd v-if="searchKeys" class="sidebar__search-keys">{{ searchKeys }}</kbd>
    </button>
    <!-- Barre latérale vide (2.1-a, D1) : rouvrir un projet reste à un clic. -->
    <div v-if="catalog.isFirstRun" class="sidebar__section sidebar__first">
      <SectionIcon name="folder" />
      <p class="sidebar__empty">Aucun projet pour l'instant.</p>
      <button
        type="button"
        class="sidebar__add sidebar__add--empty"
        @click="addExistingProject(null)"
      >
        <span class="sidebar__add-lead" aria-hidden="true">+</span>
        <span>Ouvrir un projet</span>
      </button>
    </div>
    <nav v-else class="sidebar__section" :aria-labelledby="projectsLabelId">
      <h2 :id="projectsLabelId" class="visually-hidden">
        Projets <span class="sidebar__count">· {{ projects.length }}</span>
      </h2>
      <ul class="sidebar__projects">
        <SidebarProject
          v-for="project in projects"
          :key="project.id"
          :ref="(block) => register(project.id, block)"
          :project="project"
          :workspace-id="workspaceId"
          :current="project.id === openProjectId"
          :filterable="project.id === filterProjectId"
        />
      </ul>
      <BaseMenu :items="projectItems" label="Ajouter un projet" @select="onProject">
        <template #trigger="{ attrs }">
          <button
            v-bind="attrs"
            type="button"
            class="sidebar__add"
            aria-label="Ajouter un projet"
            :title="projectItems.map((item) => item.label).join(', ')"
          >
            <span class="sidebar__add-lead" aria-hidden="true">+</span>
            <span>Projet</span>
            <span class="sidebar__add-caret" aria-hidden="true">▾</span>
          </button>
        </template>
      </BaseMenu>
      <p v-if="showHint" class="sidebar__hint">
        Ouvrez un projet ici, ou choisissez un workspace dans le sélecteur.
      </p>
    </nav>
    <slot name="footer" />
  </aside>
</template>

<style scoped>
/*
 * Grille des lignes de la barre latérale (plan de la barre latérale du projet, B1 ; maquette
 * 1.2-h) : chaque ligne commence à --tree-pad ; une colonne de tête de --tree-lead (le chevron,
 * le numéro d'une étape, « + ») ; le libellé commence --tree-gap plus loin ; chaque profondeur
 * décale de --tree-indent, la largeur d'un chevron et de son espace. Le projet est au niveau 0,
 * l'icône d'une section au niveau 1, les lignes de premier niveau d'un arbre au niveau 2.
 * --tree-line : trait de rattachement des enfants d'une ligne ouverte.
 */
.sidebar {
  --tree-pad: 0.375rem;
  --tree-indent: 1.25rem;
  --tree-lead: 0.875rem;
  --tree-gap: 0.375rem;
  --tree-line: var(--color-border-strong);
  /* 1.2-h : survol en voile (texte à 8 %), lisible sur la barre comme sur une bande. */
  --tree-hover: color-mix(in srgb, var(--color-text) 8%, transparent);

  box-sizing: border-box;
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 0.625rem;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 0.625rem;
  background: var(--color-sidebar);
}

/*
 * 1.2-h (variante en bandes) : une section dépliée (contrats, référentiel, templates) s'ouvre en
 * bande sur le fond de la zone principale, 4 px plus large que la recherche de chaque côté (6 px
 * des bords de la barre) ; ses lignes gardent leur place, sa tête est son en-tête
 * (SectionHeading), le même écart de 2 px entre ses lignes. Le survol est un voile, valable sur la
 * barre comme sur la bande.
 */
.sidebar :deep(.band--open) {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0 -0.25rem;
  padding: 0 0.25rem;
  border-radius: var(--radius-md);
  background-color: var(--color-bg);
}

/* La liste qui défile déborde de 4 px de chaque côté : les bandes (1.2-h) n'y sont pas coupées. */
.sidebar__section {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.125rem;
  min-height: 0;
  margin: 0 -0.25rem;
  padding: 0 0.25rem;
  overflow-y: auto;
}

.sidebar__first {
  align-items: center;
  padding-top: 2rem;
  gap: 0.625rem;
  text-align: center;
}

.sidebar__first .section-icon {
  width: 1.75rem;
  height: 1.75rem;
  color: var(--color-muted);
  stroke-width: 1;
}

.sidebar__empty {
  margin: 0;
  padding: 0 var(--tree-pad);
  font-size: var(--text-body);
  color: var(--color-muted);
}

.sidebar__projects {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* « + Projet ▾ » (O1) : une ligne d'ajout, « + » dans la colonne de tête. */
.sidebar__add {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: var(--tree-gap);
  width: 100%;
  min-height: var(--control-sm);
  margin-top: 0.375rem;
  padding: 0 var(--tree-pad);
  border: none;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body);
  font-weight: 600;
  text-align: left;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.sidebar__add:hover,
.sidebar__add[aria-expanded="true"] {
  background-color: var(--tree-hover);
}

.sidebar__add-lead {
  flex: none;
  width: var(--tree-lead);
  text-align: center;
}

.sidebar__add--empty {
  margin: 0;
  width: auto;
  padding-inline: 0.75rem;
  min-height: var(--control-md);
  border: 1px solid var(--color-border);
  background: var(--color-surface);
}

.sidebar__add--empty .sidebar__add-lead {
  width: auto;
}

.sidebar__add-caret {
  font-size: 0.625rem; /* impeccable-disable-line design-system-font-size: glyphe ▾ du menu (exception R1 à R8) */
  color: var(--color-muted);
}

/* « Rechercher… Ctrl+K » (X10) : un champ-bouton qui ouvre la palette. */
.sidebar__search {
  box-sizing: border-box;
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  min-height: var(--control-md);
  padding: 0 0.375rem 0 0.5625rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body);
  text-align: left;
  color: var(--color-muted);
  background-color: var(--color-surface);
  cursor: pointer;
}

.sidebar__search:hover {
  border-color: var(--color-border-strong);
}

.sidebar__search svg {
  flex: none;
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
}

.sidebar__search-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sidebar__search-keys {
  flex: none;
  padding: 0.0625rem 0.3125rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: var(--text-caption) var(--font-mono);
  color: var(--color-muted);
  background-color: var(--color-bg);
}

.sidebar__hint {
  margin: 0;
  padding: 0 var(--tree-pad);
  font-size: var(--text-body);
  line-height: 1.4;
  color: var(--color-muted);
}

.sidebar__add:focus-visible,
.sidebar__search:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}
</style>
