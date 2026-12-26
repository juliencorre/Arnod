<script setup lang="ts">
/**
 * Barre de l'accueil d'un projet (docs/plan-accueil-du-projet.md, PA2 ; 1.2-d ter, d quater) : son
 * nom, le dossier en infobulle, puis « ⋯ » et le seul bouton plein, « + Nouveau test » (R5).
 */
import { computed, useTemplateRef } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import type { HomeStart } from "@/lib/home";
import { useCampaignsStore } from "@/stores/campaigns";
import { useCatalogStore } from "@/stores/catalog";
import { useRecetteStore } from "@/stores/recette";
import { useRunsStore } from "@/stores/runs";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{
  projectId: string;
  /** Dans un onglet, la fenêtre a déjà son titre principal. */
  tab: boolean;
  /** Faux pour un projet vide, dont les quatre départs suffisent (PA7), ou pas encore lu. */
  commands: boolean;
}>();
const emit = defineEmits<{ start: [id: HomeStart] }>();

const catalog = useCatalogStore();
const workbench = useWorkbenchStore();
const campaigns = useCampaignsStore();
const recette = useRecetteStore();
const runs = useRunsStore();
const guard = useGuard();
const title = useTemplateRef<HTMLElement>("title");

const project = computed(() => catalog.projectById(props.projectId));
const menuLabel = computed(() => `Actions du projet ${project.value?.name ?? ""}`);

/** Ce qui se lit et se joue, puis ce qui s'ajoute au projet. */
const menu = computed<MenuItem[]>(() => {
  const above: MenuItem[] = [];
  if (workbench.runs[props.projectId]) above.push({ id: "run", label: "Dernier run" });
  // Une campagne valide la version d'un produit : sans produit, il n'y a rien à valider.
  if (recette.products(props.projectId).length > 0)
    above.push({ id: "campaign", label: "Nouvelle campagne…" });
  return [
    ...above,
    { id: "contract", label: "Ajouter un contrat…", separatorBefore: above.length > 0 },
    { id: "import", label: "Importer…" },
    { id: "environment", label: "Nouvel environnement…" },
  ];
});

function onMenu(id: string): void {
  if (id === "run") guard(() => runs.open(props.projectId));
  else if (id === "campaign") guard(() => campaigns.startCampaign(props.projectId));
  else emit("start", id as HomeStart);
}

defineExpose({
  /** Reçoit le focus quand l'élément qui l'avait disparaît de la page. */
  focus: () => title.value?.focus(),
});
</script>

<template>
  <header class="home-bar">
    <component
      :is="tab ? 'h2' : 'h1'"
      ref="title"
      class="home-bar__title"
      tabindex="-1"
      :title="project?.path"
      >{{ project?.name }}</component
    >
    <div v-if="commands" class="home-bar__actions">
      <BaseMenu :items="menu" :label="menuLabel" align="end" @select="onMenu">
        <template #trigger="{ attrs }">
          <button
            v-bind="attrs"
            type="button"
            class="home-bar__more"
            :aria-label="menuLabel"
            :title="menuLabel"
          >
            ⋯
          </button>
        </template>
      </BaseMenu>
      <BaseButton variant="primary" @click="emit('start', 'test')">+ Nouveau test</BaseButton>
    </div>
  </header>
</template>

<style scoped>
/* Zone étroite : les actions passent sous le nom, qui garde ses mots entiers. */
.home-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  min-height: var(--control-md);
}

.home-bar__title {
  flex: 1 1 12rem;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
  font-size: var(--text-display);
  font-weight: 600;
  line-height: 1.25;
}

.home-bar__title:focus:not(:focus-visible) {
  outline: none;
}

.home-bar__actions {
  display: flex;
  flex: none;
  align-items: center;
  align-self: flex-start;
  gap: 0.5rem;
  margin-left: auto;
}

.home-bar__more {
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

.home-bar__more:is(:hover, [aria-expanded="true"]) {
  color: var(--color-text);
  background-color: var(--color-chip);
}
</style>
