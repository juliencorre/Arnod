<script setup lang="ts">
/**
 * « Gérer les workspaces » (1.1-d, O11), ouvert depuis le sélecteur : sous la barre commune, les
 * workspaces à gauche, celui qui est choisi à droite (nom modifiable sur place, « ⋯ », projets). Le
 * fil de la barre ramène d'où l'on vient. Supprimer un workspace ne touche pas à ses projets : la
 * notification le dit, avec « Annuler » (R5, R6).
 */
import { computed, nextTick, useId, useTemplateRef } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import ColorDot from "@/components/ui/ColorDot.vue";
import EditableTitle from "@/components/ui/EditableTitle.vue";
import type { MenuItem } from "@/components/ui/menu";
import MoreMenu from "@/components/ui/MoreMenu.vue";
import PageBar from "@/components/ui/PageBar.vue";
import type { PageCrumb } from "@/components/ui/pageBar";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { ALL_PROJECTS, useProjectActions } from "@/composables/useProjectActions";
import { countLabel } from "@/lib/format";
import { vTitleIfCut } from "@/lib/truncate";
import { colorItems, itemColor } from "@/lib/workspaceColors";
import { useCatalogStore } from "@/stores/catalog";
import { useDialogStore } from "@/stores/dialogs";
import { useNavigationStore } from "@/stores/navigation";

const props = defineProps<{ workspaceId: string | null }>();

const catalog = useCatalogStore();
const dialogs = useDialogStore();
const navigation = useNavigationStore();
const guard = useGuard();
const { removeFromWorkspace, deleteWorkspace } = useProjectActions();
const ids = { title: useId(), projects: useId() };

const root = useTemplateRef<HTMLElement>("root");
const narrow = useNarrow(() => root.value, 40);

/** La vue d'où l'on vient, que son maillon rouvre. */
const from = computed<PageCrumb[]>(() => {
  const id = navigation.currentWorkspaceId;
  return [
    {
      label: (id === null ? null : catalog.workspaceById(id)?.name) ?? ALL_PROJECTS,
      open: () => {
        guard(() => navigation.closeManage());
      },
    },
  ];
});

const workspace = computed(() =>
  props.workspaceId === null ? null : catalog.workspaceById(props.workspaceId),
);
const projects = computed(() => (workspace.value ? catalog.projectsOf(workspace.value.id) : []));

function create(): void {
  dialogs.openNewWorkspace({ open: false });
}

// --- Workspace choisi --------------------------------------------------------------------------

const name = useTemplateRef<InstanceType<typeof EditableTitle>>("name");
const menu = computed<MenuItem[]>(() => [
  { id: "rename", label: "Renommer", shortcut: "F2" },
  { id: "color", label: "Changer la couleur", children: colorItems(workspace.value?.color) },
  { id: "delete", label: "Supprimer", tone: "danger", separatorBefore: true },
]);

async function startRename(): Promise<void> {
  // Le menu rend d'abord le focus à « ⋯ ».
  await nextTick();
  name.value?.focus();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "F2" || !workspace.value) return;
  event.preventDefault();
  void startRename();
}

function rename(to: string): void {
  const id = workspace.value?.id;
  if (id === undefined) return;
  guard(async () => {
    try {
      await catalog.renameWorkspace(id, to);
    } catch (error) {
      name.value?.reset();
      throw error;
    }
  });
}

function onMenu(id: string): void {
  const current = workspace.value;
  if (!current) return;
  const color = itemColor(id);
  if (color) guard(() => catalog.setWorkspaceColor(current.id, color));
  else if (id === "rename") void startRename();
  else if (id === "delete") void deleteWorkspace(current.id);
}
</script>

<template>
  <section ref="root" class="page" :aria-labelledby="ids.title" @keydown="onKeydown">
    <PageBar :title-id="ids.title" title="Workspaces" heading="h1" :crumbs="from">
      <template #main>
        <BaseButton
          v-if="workspace"
          variant="primary"
          @click="dialogs.openAddProjects(workspace.id)"
          >+ Ajouter un projet</BaseButton
        >
        <BaseButton v-else variant="primary" @click="create">+ Nouveau workspace</BaseButton>
      </template>
    </PageBar>

    <div v-if="workspace" class="page__split" :class="{ 'page__split--stacked': narrow }">
      <nav class="page__list" aria-label="Workspaces">
        <ul class="manage__list">
          <li v-for="item in catalog.workspaces" :key="item.id">
            <button
              type="button"
              class="page__item"
              :aria-current="item.id === workspaceId ? 'true' : undefined"
              @click="navigation.selectManagedWorkspace(item.id)"
            >
              <ColorDot :color="item.color" size="sm" />
              <span v-title-if-cut class="manage__name">{{ item.name }}</span>
              <span class="page__count">{{
                countLabel(item.projectIds.length, "projet", "projets")
              }}</span>
            </button>
          </li>
        </ul>
        <BaseButton variant="link" class="manage__new" @click="create"
          >+ Nouveau workspace</BaseButton
        >
      </nav>

      <div class="page__detail manage__detail">
        <div class="manage__head">
          <ColorDot :color="workspace.color" />
          <h2 class="manage__title">
            <EditableTitle
              ref="name"
              :name="workspace.name"
              label="Nom du workspace"
              @commit="rename"
            />
          </h2>
          <MoreMenu
            class="manage__more"
            edge
            :items="menu"
            :label="`Actions du workspace ${workspace.name}`"
            @select="onMenu"
          />
        </div>

        <h3 :id="ids.projects" class="page__part">
          Projets <span class="page__count">{{ projects.length }}</span>
        </h3>
        <ul
          v-if="projects.length > 0"
          class="page__card manage__projects"
          :aria-labelledby="ids.projects"
        >
          <li v-for="project in projects" :key="project.id" class="manage__project">
            <span class="manage__texts">
              <span class="manage__project-name">{{ project.name }}</span>
              <code class="manage__path">{{ project.path }}</code>
            </span>
            <BaseButton
              variant="link"
              :aria-label="`Retirer ${project.name} de ${workspace.name}`"
              @click="removeFromWorkspace(project.id, workspace.id)"
              >Retirer</BaseButton
            >
          </li>
        </ul>
        <p v-else class="page__muted">Aucun projet pour l'instant.</p>
      </div>
    </div>
    <p v-else class="page__body page__muted">Aucun workspace.</p>
  </section>
</template>

<style scoped>
.manage__list {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.manage__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.manage__new {
  margin: 0.375rem 0 0 0.5rem;
}

.manage__detail {
  gap: 0.75rem;
  padding: 0.75rem 1.25rem 1.25rem;
}

.manage__detail > * {
  flex: none;
}

.manage__head {
  display: flex;
  gap: 0.375rem;
  align-items: center;
  min-width: 0;
}

.manage__title {
  min-width: 0;
  margin: 0;
}

/* « ⋯ » du workspace, au bord droit de sa ligne. */
.manage__head > :last-child {
  margin-left: auto;
}

.manage__projects {
  margin: 0;
  padding: 0;
  list-style: none;
}

.manage__project {
  display: flex;
  gap: 1rem;
  align-items: center;
  padding: 0.5rem 1rem;
}

.manage__project + .manage__project {
  border-top: 1px solid var(--color-border);
}

.manage__texts {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.manage__project-name {
  font-weight: 600;
}

.manage__path {
  overflow-wrap: anywhere;
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}
</style>
