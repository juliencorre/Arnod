<script setup lang="ts">
/**
 * Pastille d'environnement d'un projet (docs/plan-barre-laterale-projet.md, B2, B3) : un
 * bouton qui ouvre le menu des environnements (couleur, nom, adresse, protégé), puis
 * « Gérer les environnements… » et « + Nouvel environnement ». `compact` : la version réduite,
 * en texte estompé (fenêtre de contenu).
 *
 * Étude des parcours (X8, Q13) : `variant="title"`, la pastille de la ligne de titre de l'éditeur,
 * bordée, de largeur limitée (nom complet en infobulle) ; `reduced` la ramène au carré de couleur
 * quand l'éditeur est étroit (le nom reste dans l'infobulle et dans son nom accessible).
 * `variant="block"` (1.2-h) : le sélecteur sous le projet ouvert, de toute la largeur de la barre,
 * bordé comme « Rechercher… », menu ouvert sous lui. `variant="project"` (1.2-h) : la pastille
 * d'un projet replié, à droite de son nom, carré de couleur et nom estompé, sans ▾.
 */
import { computed, ref } from "vue";

import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import LockIcon from "@/components/ui/LockIcon.vue";
import NewEnvironmentDialog from "@/components/workbench/NewEnvironmentDialog.vue";
import { envHost, envSwatch } from "@/lib/environments";
import { useCatalogStore } from "@/stores/catalog";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { EnvironmentView } from "@/types/ipc";

const props = withDefaults(
  defineProps<{
    projectId: string;
    compact?: boolean;
    /**
     * `title` : dans la ligne de titre de l'éditeur (X8) ; `block` : sous le projet ouvert ;
     * `project` : sur la ligne d'un projet replié (1.2-h).
     */
    variant?: "sidebar" | "title" | "block" | "project";
    /** Avec `variant="title"` : le carré de couleur seul (Q13). */
    reduced?: boolean;
  }>(),
  { compact: false, variant: "sidebar", reduced: false },
);

const workbench = useWorkbenchStore();
const toasts = useToastStore();
const view = computed(() => workbench.environments[props.projectId] ?? null);
const projectName = computed(() => useCatalogStore().projectById(props.projectId)?.name ?? "");
const active = computed(
  () => view.value?.environments.find((e) => e.name === view.value?.active) ?? null,
);

/** Fenêtre « Nouvel environnement » ouverte depuis le menu (AM34). */
const creating = ref(false);

const MANAGE = "::gerer";
const CREATE = "::nouveau";

/** Couleur d'un environnement, en jeton du thème. */
function swatch(env: EnvironmentView | null): string {
  return envSwatch(env?.color);
}

const host = envHost;

const items = computed<MenuItem[]>(() => [
  ...(view.value?.environments ?? []).map((env) => ({
    id: env.name,
    label: env.name,
    checked: env.name === view.value?.active,
    radio: true,
    swatch: swatch(env),
    tag: env.protected ? "protégé" : undefined,
    detail: host(env),
  })),
  { id: MANAGE, label: "Gérer les environnements…", shortcut: "Ctrl+Maj+E", separatorBefore: true },
  { id: CREATE, label: "+ Nouvel environnement", tone: "link" },
]);

/**
 * Ouvre la page des environnements (3.3-a, AM43, Q7), ou la fenêtre de création ; l'environnement
 * créé s'ouvre ensuite dans la page.
 */
function manage(create = false): void {
  if (create) creating.value = true;
  else void workbench.openEnvironments(props.projectId).catch(toasts.showError);
}

function onCreated(name: string): void {
  creating.value = false;
  void workbench.openEnvironments(props.projectId, name).catch(toasts.showError);
}

async function onSelect(id: string): Promise<void> {
  if (id === MANAGE || id === CREATE) {
    manage(id === CREATE);
    return;
  }
  try {
    await workbench.selectEnvironment(props.projectId, id);
  } catch (caught) {
    toasts.showError(caught);
  }
}

defineExpose({ manage });
</script>

<template>
  <BaseMenu
    v-if="view && active"
    :items="items"
    :label="`Environnements de ${projectName}`"
    :heading="`Environnements · ${projectName}`"
    :align="compact || (variant !== 'sidebar' && variant !== 'block') ? 'end' : 'start'"
    @select="onSelect"
  >
    <template #trigger="{ open, attrs }">
      <!-- Pas d'infobulle menu ouvert : elle recouvrirait l'en-tête du menu. -->
      <button
        v-bind="attrs"
        type="button"
        class="chip"
        :class="{
          'chip--compact': compact,
          'chip--title': variant === 'title',
          'chip--reduced': variant === 'title' && reduced,
          'chip--block': variant === 'block',
          'chip--project': variant === 'project',
        }"
        :aria-label="`Environnement de ${projectName} : ${active.name}${active.protected ? ' (protégé)' : ''}`"
        :title="open ? undefined : `Environnement du projet : ${active.name}`"
      >
        <span class="chip__swatch" :style="{ background: swatch(active) }" aria-hidden="true" />
        <span v-if="!(variant === 'title' && reduced)" class="chip__name">{{ active.name }}</span>
        <!-- AM31 : un environnement protégé porte son cadenas sur la pastille. -->
        <LockIcon v-if="active.protected" class="chip__lock" />
        <span v-if="variant !== 'project'" class="chip__caret" aria-hidden="true">▾</span>
      </button>
    </template>
  </BaseMenu>
  <NewEnvironmentDialog
    v-if="creating"
    :open="creating"
    :project-id="projectId"
    @close="creating = false"
    @created="onCreated"
  />
</template>

<style scoped>
.chip {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  max-width: 100%;
  min-width: 0;
  padding: 0.1875rem 0.5rem;
  border: none;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-text);
  background: var(--color-chip);
  cursor: pointer;
}

.chip:hover,
.chip[aria-expanded="true"] {
  background: var(--color-surface);
  box-shadow: inset 0 0 0 1px var(--color-border-strong);
}

.chip:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.chip--compact {
  padding: 0.125rem 0.375rem;
  font-size: var(--text-caption);
  font-weight: 400;
  color: var(--color-muted);
}

/* Ligne de titre de l'éditeur (X8) : bordée comme un contrôle, largeur limitée. */
.chip--title {
  max-width: 10rem;
  min-height: var(--control-sm);
  padding: 0 0.5rem;
  border: 1px solid var(--color-border-strong);
  font-size: var(--text-body);
  font-weight: 400;
  background-color: var(--color-surface);
}

.chip--title:hover,
.chip--title[aria-expanded="true"] {
  box-shadow: none;
  border-color: var(--color-border-control);
}

/* 1.2-h : sous le projet ouvert, à la largeur et à la hauteur de « Rechercher… », ▾ au bord. */
.chip--block {
  width: 100%;
  min-height: var(--control-sm);
  padding: 0 0.5rem;
  border: 1px solid var(--color-border);
  font-size: var(--text-body);
  font-weight: 400;
  background-color: var(--color-surface);
}

.chip--block:hover,
.chip--block[aria-expanded="true"] {
  box-shadow: none;
  border-color: var(--color-border-strong);
}

.chip--block .chip__name {
  flex: 1;
  text-align: left;
}

/* 1.2-h : projet replié, 20 px de haut, nom estompé ; la cible garde 24 px par son pseudo-élément. */
.chip--project {
  position: relative;
  height: 1.25rem;
  padding: 0 0.375rem;
  gap: 0.3125rem;
  font-size: var(--text-caption);
  font-weight: 400;
  color: var(--color-muted);
}

.chip--project::after {
  content: "";
  position: absolute;
  inset: -0.125rem 0;
}

/* Q13 : éditeur étroit, le carré de couleur seul (24 px de large au moins). */
.chip--reduced {
  min-width: 1.5rem;
  gap: 0.25rem;
  padding: 0 0.375rem;
}

.chip__swatch {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--radius-sm);
}

.chip__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chip__caret {
  flex: none;
  font-size: 0.625rem; /* impeccable-disable-line design-system-font-size: glyphe ▾ du menu (exception R1 à R8) */
  color: var(--color-muted);
}

.chip__lock {
  color: var(--color-muted);
}
</style>
