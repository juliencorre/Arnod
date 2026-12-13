<script setup lang="ts">
/**
 * Carte d'un projet dans la vue d'un workspace (2a) ; signale un dossier introuvable (P10) et
 * dit le nombre de contrats de service du projet (1.1-a, docs/plan-mvp-d-barre-laterale.md, W1).
 */
import { computed, onMounted, useId } from "vue";

import ProjectMenu from "@/components/projects/ProjectMenu.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import SectionIcon from "@/components/ui/SectionIcon.vue";
import { useProjectActions } from "@/composables/useProjectActions";
import { useContractsStore } from "@/stores/contracts";
import { useSidebarStore } from "@/stores/sidebar";
import type { ProjectView } from "@/types/ipc";

const props = defineProps<{ project: ProjectView; workspaceId: string }>();

const { openProject } = useProjectActions();
const contracts = useContractsStore();
const sidebar = useSidebarStore();
const titleId = useId();
const missing = computed(() => props.project.status === "missing");

/** Contrats lus par la barre latérale s'ils le sont, sinon comptés par le cœur (R5). */
const contractCount = computed<number | null>(
  () =>
    contracts.lists[props.project.id]?.length ?? sidebar.contractCounts[props.project.id] ?? null,
);

onMounted(() => {
  if (missing.value) return;
  // Le nombre est une indication : une lecture impossible ne gêne pas la carte.
  sidebar.loadContractCount(props.project.id).catch(() => undefined);
});
</script>

<template>
  <article class="card" :class="{ 'card--missing': missing }" :aria-labelledby="titleId">
    <header class="card__header">
      <SectionIcon name="folder" />
      <h2 :id="titleId" class="card__name">{{ project.name }}</h2>
      <ProjectMenu :project="project" :workspace-id="workspaceId" />
    </header>
    <code class="card__path">{{ project.path }}</code>
    <div class="card__actions">
      <p v-if="missing" class="card__missing">
        Dossier introuvable : déplacé ou supprimé hors d'Arnod.
      </p>
      <p v-else-if="contractCount !== null" class="card__stats">
        <SectionIcon name="contracts" />
        <span v-if="contractCount === 0">aucun contrat de service</span>
        <span v-else>
          <strong>{{ contractCount }}</strong>
          {{ contractCount > 1 ? "contrats de service" : "contrat de service" }}
        </span>
      </p>
      <BaseButton :disabled="missing" @click="openProject(project.id, workspaceId)">
        Ouvrir
      </BaseButton>
    </div>
  </article>
</template>

<style scoped>
.card {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  padding: 1rem 1.25rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.card:focus-within,
.card:hover {
  border-color: var(--color-border-strong);
}

.card__header,
.card__stats,
.card__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.card__header .section-icon {
  width: 1.25rem;
  height: 1.25rem;
  color: var(--color-link);
}

.card__name {
  flex: 1;
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.card__path {
  flex: 1;
  overflow-wrap: anywhere;
  font: var(--text-small) / 1.5 var(--font-mono);
  color: var(--color-muted);
}

.card__actions {
  justify-content: space-between;
  flex-wrap: wrap;
  margin-top: 0.25rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--color-border);
}

.card__actions .button {
  margin-left: auto;
}

.card__stats,
.card__missing {
  margin: 0;
  color: var(--color-muted);
}

.card__missing {
  flex: 1 1 12rem;
  color: var(--color-danger);
}
</style>
