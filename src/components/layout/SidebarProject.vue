<script setup lang="ts">
/**
 * Un projet dans la barre latérale (docs/plan-barre-laterale-projet.md, B1 à B6 ; maquette 1.2-h,
 * variante en bandes) : une ligne pour le projet, son nom en titre (15 px) et ses actions
 * (+ ajouter, ⋯ autres), visibles sur le projet ouvert, au survol comme au focus ; déplié, le
 * sélecteur d'environnement dessous, puis ses contrats, avec leurs requêtes, et son référentiel
 * de tests (docs/plan-requetes-dans-contrats.md, RC6), chacun en bande quand il est déplié. Pas
 * de ▶ : un run du projet mêlerait contrats et tests ; un contrat, un dossier ou un test
 * s'exécute depuis sa ligne (1.2-h).
 *
 * Un projet replié garde son ⋯ (O9) et sa pastille d'environnement, à droite de son nom (1.2-h) ;
 * le champ « Filtrer » du référentiel n'est montré que pour le projet ouvert (`filterable`, O11).
 * Menu « + » selon 1.2-a ter (S1, D9) : « Ajouter un contrat… » ouvre la fenêtre d'ajout,
 * « Importer… » l'import unique.
 *
 * Grille commune (`--tree-*`, défini par `AppSidebar`) : le chevron du projet dans la colonne de
 * tête, le nom après ; les icônes des sections s'alignent sur le nom du projet. Pas de pastille
 * devant le nom (1.2-h), sauf le bac de « Non classés ».
 */
import { computed, nextTick, useTemplateRef, watch } from "vue";

import AnomaliesSection from "@/components/anomalies/AnomaliesSection.vue";
import CampaignsSection from "@/components/campaigns/CampaignsSection.vue";
import ContractsSection from "@/components/contracts/ContractsSection.vue";
import DashboardEntry from "@/components/dashboard/DashboardEntry.vue";
import MocksSection from "@/components/mocks/MocksSection.vue";
import ProductsSection from "@/components/recette/ProductsSection.vue";
import RequirementsSection from "@/components/recette/RequirementsSection.vue";
import MoreSections from "@/components/templates/MoreSections.vue";
import TemplatesSection from "@/components/templates/TemplatesSection.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import TrayIcon from "@/components/ui/TrayIcon.vue";
import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import TreePanel from "@/components/workbench/TreePanel.vue";
import { ALL_PROJECTS, useProjectActions } from "@/composables/useProjectActions";
import { vSpring } from "@/composables/useSpringOpen";
import { openContextMenu } from "@/lib/contextMenu";
import { startProjectDrag } from "@/lib/dnd";
import { vTitleIfCut } from "@/lib/truncate";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useCampaignsStore } from "@/stores/campaigns";
import { useCatalogStore } from "@/stores/catalog";
import { useImportStore } from "@/stores/imports";
import { useMocksStore } from "@/stores/mocks";
import { useNavigationStore } from "@/stores/navigation";
import { useNetworkStore } from "@/stores/network";
import { useRecetteStore } from "@/stores/recette";
import { useRequirementsStore } from "@/stores/requirements";
import { useSyncStore } from "@/stores/sync";
import { useTemplatesStore } from "@/stores/templates";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ProjectView } from "@/types/ipc";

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
const sync = useSyncStore();
const toasts = useToastStore();
const actions = useProjectActions();
const network = useNetworkStore();
const imports = useImportStore();
const mocks = useMocksStore();
const recette = useRecetteStore();
const requirements = useRequirementsStore();
const campaigns = useCampaignsStore();
const anomalies = useAnomaliesStore();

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
    // V5 lot D : la section « Mocks » s'affiche dès le premier mock (R21).
    if (open && !(projectId in mocks.lists)) mocks.load(projectId).catch(() => undefined);
    // V7 lot A : la section « Produits et versions » s'affiche dès le premier produit.
    if (open && !(projectId in recette.lists)) recette.load(projectId).catch(() => undefined);
    // V7 lot B : « Exigences » dès la première exigence ou le premier dossier.
    if (open && !(projectId in requirements.lists))
      requirements.load(projectId).catch(() => undefined);
    // V7 lot C1 : « Campagnes » dès la première validation ou le premier plan de test.
    if (open && !(projectId in campaigns.lists)) campaigns.load(projectId).catch(() => undefined);
    // V7 lot E1 : « Anomalies » dès la première anomalie.
    if (open && !(projectId in anomalies.lists)) anomalies.load(projectId).catch(() => undefined);
  },
  { immediate: true },
);
const missing = computed(() => props.project.status === "missing");
/** « Non classés » : icône de bac, jamais glissé vers un workspace (N3, R5). */
const inbox = computed(() => catalog.isInbox(id.value));

/**
 * Menu « + » du projet (1.2-a ter, M1) : ce que le projet sait créer, avec ses raccourcis. Un
 * contrat s'ajoute par une seule fenêtre (coller, fichier, contrat vide : S1) ; « Importer… »
 * ouvre l'import unique, aussi dans un projet qui a déjà du contenu (D9).
 */
const ADD_ITEMS: MenuItem[] = [
  // Lot K (1.2-a ter) : un test d'abord (Ctrl+N), puis une requête libre, hors de tout test.
  { id: "test", label: "Nouveau test", shortcut: "Ctrl+N" },
  { id: "request", label: "Requête libre" },
  { id: "graphql", label: "Requête GraphQL" },
  { id: "websocket", label: "Connexion WebSocket" },
  { id: "soap", label: "Requête SOAP" },
  { id: "folder", label: "Nouveau dossier", shortcut: "Ctrl+Maj+N" },
  { id: "contract", label: "Ajouter un contrat…", separatorBefore: true },
  { id: "mock", label: "Nouveau mock…" },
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
  // Un projet partagé se synchronise dans la barre d'état (docs/plan-meme-barre.md, MB7).
  if (sync.shareable(id.value)) items.push({ id: "share", label: "Partager avec l'équipe…" });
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

/** Le menu « ⋯ » saura si le projet est déjà partagé : lu une fois, à l'approche de sa ligne. */
function learnSharing(): void {
  if (!missing.value && sync.shareable(id.value)) void sync.know(id.value);
}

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

/**
 * Un clic sur le nom du projet montre son accueil, en aperçu ; un double-clic l'y laisse
 * (docs/plan-accueil-du-projet.md, PA1). Détachée, la barre n'a pas de vue projet : le projet se
 * déplie aussi (F9).
 */
async function showHome(preview = true): Promise<void> {
  if (windows.kind !== "sidebar") await actions.showHome(id.value, props.workspaceId, preview);
  else if (await ensureExpanded()) await windows.openHome(id.value, preview);
}

async function onAdd(item: string): Promise<void> {
  if (!(await ensureExpanded())) return;
  // Ctrl+N, Ctrl+Maj+N (« …-here ») : à la place de la ligne ou de l'onglet actif (T1, X6).
  if (item === "test" || item === "test-here") await tree.value?.newTest(item === "test-here");
  else if (item === "request") await tree.value?.newRequest();
  else if (item === "graphql") await tree.value?.newGraphql();
  else if (item === "websocket") await tree.value?.newWebsocket();
  else if (item === "soap") await tree.value?.newSoap();
  else if (item === "folder" || item === "folder-here")
    await tree.value?.newFolder(item === "folder-here");
  else if (item === "environment") environment.value?.manage(true);
  else if (item === "contract") contracts.value?.add("text");
  else if (item === "mock") mocks.openDialog(id.value);
  else if (item === "import") imports.open(id.value, navigation.currentWorkspaceId);
}

async function onMore(item: string): Promise<void> {
  if (item === "open") await showHome(false);
  else if (item === "environments") {
    if (await ensureExpanded()) environment.value?.manage();
  } else if (item === "settings") await openSettings();
  else if (item === "share") await sync.share(id.value);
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
  <li class="project" :data-file-target="missing ? undefined : id">
    <div
      v-spring="expanded || missing ? null : toggle"
      class="project__row"
      :class="{ 'project__row--current': current }"
      data-context-row
      @contextmenu="openContextMenu"
      @pointerenter="learnSharing"
      @focusin="learnSharing"
    >
      <button
        type="button"
        class="project__chevron"
        :aria-expanded="expanded"
        :aria-label="`${expanded ? 'Replier' : 'Déplier'} ${name}`"
        :disabled="missing"
        @click="toggle"
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M4.5 2.5 8 6l-3.5 3.5" />
        </svg>
      </button>
      <button
        type="button"
        class="project__main"
        :aria-current="current ? 'page' : undefined"
        :draggable="!inbox"
        @dragstart="startProjectDrag($event, id)"
        @click="showHome()"
        @dblclick="showHome(false)"
      >
        <TrayIcon v-if="inbox" class="project__tray" />
        <span v-title-if-cut class="project__name">{{ name }}</span>
        <span v-if="missing" class="project__missing" title="Dossier introuvable">
          <span aria-hidden="true">!</span>
          <span class="visually-hidden">(dossier introuvable)</span>
        </span>
      </button>
      <!-- 1.2-h : un projet replié montre son environnement ; ouvert, le sélecteur est dessous. -->
      <span v-if="!missing && !expanded" class="project__badge">
        <EnvironmentChip ref="environment" :project-id="id" variant="project" />
      </span>
      <span v-if="!missing" class="project__actions">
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
              data-context-menu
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
      <!-- 1.2-h : le sélecteur d'environnement sous le projet ouvert, à la largeur de la recherche. -->
      <div v-if="!missing" class="project__env">
        <EnvironmentChip ref="environment" :project-id="id" variant="block" />
      </div>
      <!--
        V4 (4.8, R21) : « Templates » dès le premier template, ou depuis « Plus » ; 1.2-h : les
        pages avant les arbres.
      -->
      <!-- 6.7-a : le tableau de bord de la recette, dès qu'il y a des produits. -->
      <DashboardEntry v-if="templates.sectionShown(id, 'products')" :project-id="id" />
      <ProductsSection
        v-if="templates.sectionShown(id, 'products')"
        :project-id="id"
        :project-name="name"
      />
      <RequirementsSection
        v-if="templates.sectionShown(id, 'requirements')"
        :project-id="id"
        :project-name="name"
      />
      <TemplatesSection v-if="templates.sectionShown(id, 'templates')" :project-id="id" />
      <MocksSection
        v-if="templates.sectionShown(id, 'mocks')"
        :project-id="id"
        :project-name="name"
      />
      <ContractsSection ref="contracts" :project-id="id" />
      <TreePanel ref="tree" :project-id="id" :filterable="filterable" />
      <CampaignsSection
        v-if="templates.sectionShown(id, 'campaigns')"
        :project-id="id"
        :project-name="name"
      />
      <AnomaliesSection
        v-if="templates.sectionShown(id, 'anomalies')"
        :project-id="id"
        :project-name="name"
      />
      <MoreSections :project-id="id" :name="name" />
    </div>
  </li>
</template>

<style scoped>
/* 1.2-h : 32 px de haut, chevron dans la colonne de tête, nom en titre (15 px). */
.project__row {
  display: flex;
  align-items: center;
  gap: var(--tree-gap);
  min-height: 2rem;
  padding: 0 0 0 var(--tree-pad);
  border-radius: var(--radius-md);
}

.project__row:hover {
  background: var(--tree-hover);
}

/* Chevron de 14 px ; la cible garde 24 px de large par son pseudo-élément. */
.project__chevron {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: var(--tree-lead);
  height: var(--tree-lead);
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: none;
  cursor: pointer;
}

.project__chevron::after {
  content: "";
  position: absolute;
  inset: -0.3125rem;
}

.project__chevron path {
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.project__chevron:disabled {
  cursor: default;
}

.project__chevron:disabled path {
  stroke: var(--color-subtle);
}

/* Nom du projet en titre (1.2-h, 15 px), coupé avant la pastille et les actions. */
.project__main {
  box-sizing: border-box;
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: var(--tree-gap);
  min-width: 3rem;
  min-height: var(--control-md);
  padding: 0;
  border: none;
  font: inherit;
  font-size: var(--text-body-large);
  font-weight: 600;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.project__tray {
  flex: none;
  color: var(--color-muted);
}

.project__name {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project__missing {
  font-weight: 600;
  color: var(--color-danger);
}

/* Pastille d'un projet replié (1.2-h) : 120 px au plus, elle rétrécit avant le nom. */
.project__badge {
  display: flex;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 7.5rem;
  margin-left: auto;
}

.project__badge :deep(.menu) {
  min-width: 0;
  max-width: 100%;
}

/* EnvironmentChip a deux racines (menu et dialogue) : l'espacement passe par ce conteneur. */
.project__env {
  display: flex;
  margin: 0.125rem 0 0.5rem;
}

.project__env :deep(.menu) {
  flex: 1;
  min-width: 0;
}

/* Actions : présentes dans l'ordre de tabulation, visibles au survol, au focus ou sur le projet
   ouvert. Cachées, elles ne prennent aucune largeur : le nom d'un projet n'est pas tronqué pour
   rien. Le repli porte sur les boutons, pas sur leur conteneur, qui couperait les menus ouverts. */
.project__actions {
  display: flex;
  flex: none;
  align-items: center;
  margin-left: auto;
}

.project__badge + .project__actions {
  margin-left: 0;
}

.project__tool {
  display: grid;
  flex: none;
  place-items: center;
  width: 0;
  height: var(--control-xs);
  overflow: hidden;
  opacity: 0;
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.project__row:hover .project__tool,
.project__row:focus-within .project__tool,
.project__row--current .project__tool,
.project__tool[aria-expanded="true"] {
  width: 1.5rem;
  opacity: 1;
}

.project__tool:hover,
.project__tool[aria-expanded="true"] {
  background: var(--tree-hover);
}

.project__fill {
  fill: var(--color-muted);
}

.project__stroke {
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
}

.project__chevron:focus-visible,
.project__main:focus-visible,
.project__tool:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

/* 1.2-h : le même écart (2 px) entre toutes les sections, pages ou arbres, dépliés ou non. */
.project__content {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0 0 0.75rem;
}

.project__chevron[aria-expanded="true"] svg {
  transform: rotate(90deg);
}

@media (prefers-reduced-motion: no-preference) {
  .project__chevron svg {
    transition: transform 160ms var(--ease-settle);
  }
}
</style>
