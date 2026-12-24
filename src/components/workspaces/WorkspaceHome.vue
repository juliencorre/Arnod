<script setup lang="ts">
/**
 * Page d'un workspace (docs/plan-accueil-du-projet.md, PA9 ; 1.1-a à a ter) : sa couleur, son nom,
 * modifiable sur place comme celui de toute page (W7), et le nombre de ses projets, puis « ⋯ » et le
 * seul bouton plein, « + Nouveau projet » (R5) ; les cartes de ses projets dessous.
 */
import { computed, nextTick, useId, useTemplateRef } from "vue";

import ProjectCard from "@/components/projects/ProjectCard.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import ColorDot from "@/components/ui/ColorDot.vue";
import EditableTitle from "@/components/ui/EditableTitle.vue";
import type { MenuItem } from "@/components/ui/menu";
import MoreMenu from "@/components/ui/MoreMenu.vue";
import { useGuard } from "@/composables/useGuard";
import { useProjectActions } from "@/composables/useProjectActions";
import { countLabel } from "@/lib/format";
import { colorItems, itemColor } from "@/lib/workspaceColors";
import { useCatalogStore } from "@/stores/catalog";
import { useDialogStore } from "@/stores/dialogs";
import { useImportStore } from "@/stores/imports";

const props = defineProps<{ workspaceId: string }>();

const catalog = useCatalogStore();
const dialogs = useDialogStore();
const imports = useImportStore();
const guard = useGuard();
const { addExistingProject } = useProjectActions();
const titleId = useId();
const name = useTemplateRef<InstanceType<typeof EditableTitle>>("name");

const workspace = computed(() => catalog.workspaceById(props.workspaceId));
const projects = computed(() => catalog.projectsOf(props.workspaceId));
const menuLabel = computed(() => `Actions du workspace ${workspace.value?.name ?? ""}`);

/** Le workspace lui-même, puis les autres façons d'y ajouter un projet. */
const menu = computed<MenuItem[]>(() => [
  { id: "rename", label: "Renommer", shortcut: "F2" },
  { id: "color", label: "Changer la couleur", children: colorItems(workspace.value?.color) },
  { id: "existing", label: "Ajouter un projet existant…", separatorBefore: true },
  { id: "open", label: "Ouvrir un dossier…" },
  { id: "import", label: "Importer…" },
]);

function onMenu(id: string): void {
  const color = itemColor(id);
  if (color) guard(() => catalog.setWorkspaceColor(props.workspaceId, color));
  else if (id === "rename") void startRename();
  else if (id === "existing") dialogs.openAddProjects(props.workspaceId);
  else if (id === "open") void addExistingProject(props.workspaceId);
  else if (id === "import") imports.open(null, props.workspaceId);
}

// --- Renommer (« ⋯ », F2 ou un clic sur le nom) ------------------------------------------------

async function startRename(): Promise<void> {
  // Le menu rend d'abord le focus à « ⋯ ».
  await nextTick();
  name.value?.focus();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "F2") return;
  event.preventDefault();
  void startRename();
}

function rename(to: string): void {
  guard(async () => {
    try {
      await catalog.renameWorkspace(props.workspaceId, to);
    } catch (error) {
      name.value?.reset();
      throw error;
    }
  });
}
</script>

<template>
  <section v-if="workspace" class="workspace-home" :aria-labelledby="titleId" @keydown="onKeydown">
    <header class="workspace-home__header">
      <div class="workspace-home__heading">
        <h1 :id="titleId" class="workspace-home__title">
          <ColorDot :color="workspace.color" />
          <EditableTitle
            ref="name"
            class="workspace-home__name"
            :name="workspace.name"
            label="Nom du workspace"
            @commit="rename"
          />
        </h1>
        <p v-if="projects.length > 0" class="workspace-home__summary">
          {{ countLabel(projects.length, "projet", "projets") }}
        </p>
      </div>
      <div class="workspace-home__actions">
        <MoreMenu class="workspace-home__more" :items="menu" :label="menuLabel" @select="onMenu" />
        <BaseButton variant="primary" @click="dialogs.openNewProject(workspace.id)">
          + Nouveau projet
        </BaseButton>
      </div>
    </header>

    <div v-if="projects.length > 0" class="workspace-home__grid">
      <ProjectCard
        v-for="project in projects"
        :key="project.id"
        :project="project"
        :workspace-id="workspace.id"
      />
    </div>
    <div v-else class="workspace-home__empty">
      <p class="workspace-home__summary">
        Aucun projet pour l'instant : ajoutez-en un, ou glissez-en depuis « Tous les projets ».
      </p>
      <BaseButton @click="dialogs.openAddProjects(workspace.id)"
        >Ajouter un projet existant…</BaseButton
      >
    </div>
  </section>
</template>

<style scoped>
.workspace-home {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  padding: 1.75rem clamp(1.25rem, 3vw, 2.25rem);
}

/* Zone étroite : les actions passent sous le nom, comme sur l'accueil d'un projet. */
.workspace-home__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  min-height: var(--control-md);
}

.workspace-home__heading {
  display: flex;
  flex: 1 1 12rem;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 0.625rem;
  min-width: 0;
}

.workspace-home__title {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  min-width: 0;
  margin: 0;
  font-size: var(--text-display);
  font-weight: 600;
  line-height: 1.25;
}

.workspace-home__title .workspace-home__name {
  font-size: inherit;
}

.workspace-home__summary {
  margin: 0;
  color: var(--color-muted);
}

.workspace-home__actions {
  display: flex;
  flex: none;
  align-items: center;
  align-self: flex-start;
  gap: 0.5rem;
  margin-left: auto;
}

.workspace-home__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
  gap: 1rem;
}

.workspace-home__empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.75rem;
}
</style>
