<script setup lang="ts">
/**
 * Page d'un workspace (docs/plan-accueil-du-projet.md, PA9 ; 1.1-a à a ter) : sa couleur, son nom et
 * le nombre de ses projets, puis « ⋯ » et le seul bouton plein, « + Nouveau projet » (R5) ; les
 * cartes de ses projets dessous. « Renommer » (« ⋯ » ou F2) se fait sur place (W7).
 */
import { computed, nextTick, ref, useId, useTemplateRef } from "vue";

import ProjectCard from "@/components/projects/ProjectCard.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import ColorDot from "@/components/ui/ColorDot.vue";
import type { MenuItem } from "@/components/ui/menu";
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
const renameId = useId();
const renameErrorId = useId();
const renameInput = useTemplateRef<HTMLInputElement>("renameInput");
const more = useTemplateRef<HTMLButtonElement>("more");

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

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "F2" || renaming.value) return;
  event.preventDefault();
  void startRename();
}

const renaming = ref(false);
const newName = ref("");
const renameError = ref<string | null>(null);

async function startRename(): Promise<void> {
  newName.value = workspace.value?.name ?? "";
  renameError.value = null;
  renaming.value = true;
  await nextTick();
  renameInput.value?.focus();
  renameInput.value?.select();
}

/** Le champ disparaît avec le focus, qui revient à « ⋯ », d'où il est venu. */
function endRename(): void {
  renaming.value = false;
  more.value?.focus();
}

async function saveRename(): Promise<void> {
  try {
    await catalog.renameWorkspace(props.workspaceId, newName.value);
    endRename();
  } catch (error) {
    renameError.value = error instanceof Error ? error.message : String(error);
    renameInput.value?.focus();
  }
}
</script>

<template>
  <section v-if="workspace" class="workspace-home" :aria-labelledby="titleId" @keydown="onKeydown">
    <header class="workspace-home__header">
      <form
        v-if="renaming"
        class="rename"
        novalidate
        @submit.prevent="saveRename"
        @keydown.esc.prevent="endRename"
      >
        <label :for="renameId" class="visually-hidden">Nouveau nom du workspace</label>
        <input
          :id="renameId"
          ref="renameInput"
          v-model="newName"
          class="rename__input"
          type="text"
          autocomplete="off"
          :aria-invalid="renameError !== null"
          :aria-describedby="renameError ? renameErrorId : undefined"
        />
        <BaseButton type="submit" variant="primary">Enregistrer</BaseButton>
        <BaseButton @click="endRename">Annuler</BaseButton>
        <p v-if="renameError" :id="renameErrorId" class="rename__error" role="alert">
          {{ renameError }}
        </p>
      </form>
      <div v-show="!renaming" class="workspace-home__heading">
        <h1 :id="titleId" class="workspace-home__title">
          <ColorDot :color="workspace.color" />
          {{ workspace.name }}
        </h1>
        <p v-if="projects.length > 0" class="workspace-home__summary">
          {{ countLabel(projects.length, "projet", "projets") }}
        </p>
      </div>
      <div class="workspace-home__actions">
        <BaseMenu :items="menu" :label="menuLabel" align="end" @select="onMenu">
          <template #trigger="{ attrs }">
            <button
              v-bind="attrs"
              ref="more"
              type="button"
              class="workspace-home__more"
              :aria-label="menuLabel"
              :title="menuLabel"
            >
              ⋯
            </button>
          </template>
        </BaseMenu>
        <BaseButton
          :variant="renaming ? 'secondary' : 'primary'"
          @click="dialogs.openNewProject(workspace.id)"
        >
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
  gap: 0.625rem;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
  font-size: var(--text-display);
  font-weight: 600;
  line-height: 1.25;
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

.workspace-home__more {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-width: var(--control-sm);
  min-height: var(--control-sm);
  padding: 0 0.25rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body-large);
  line-height: 1;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.workspace-home__more:is(:hover, [aria-expanded="true"]) {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.rename {
  display: flex;
  flex: 1 1 12rem;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.rename__input {
  min-width: 0;
  padding: 0.375rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-display);
  font-weight: 600;
  color: var(--color-text);
  background: var(--color-surface);
}

.rename__input[aria-invalid="true"] {
  border-color: var(--color-danger);
}

.rename__error {
  flex-basis: 100%;
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-danger);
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
