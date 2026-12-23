<script setup lang="ts">
/**
 * Fenêtre de contenu détachée (F8, F10) : en-tête avec le chemin de l'onglet
 * actif, « Suit la sélection » ou « Épinglée », « Rattacher » ; puis ses zones.
 */
import { computed, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import SharedDialogs from "@/components/layout/SharedDialogs.vue";
import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import ZoneArea from "@/components/zones/ZoneArea.vue";
import { useDrafts } from "@/composables/useDrafts";
import { ipc } from "@/lib/ipc";
import { useCatalogStore } from "@/stores/catalog";
import { contractKey, useContractsStore } from "@/stores/contracts";
import { useRecetteStore } from "@/stores/recette";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useDecisionsStore } from "@/stores/decisions";
import { useCampaignsStore } from "@/stores/campaigns";
import { useRequirementsStore } from "@/stores/requirements";
import { useSecurityStore } from "@/stores/security";
import { useWindowsStore } from "@/stores/windows";
import { findRequest, requestKey, useWorkbenchStore } from "@/stores/workbench";

const catalog = useCatalogStore();
const windows = useWindowsStore();
const drafts = useDrafts();
const workbench = useWorkbenchStore();
const contracts = useContractsStore();
const recette = useRecetteStore();
const requirements = useRequirementsStore();
const campaigns = useCampaignsStore();
const anomalies = useAnomaliesStore();
const decisions = useDecisionsStore();
const security = useSecurityStore();

/** Projet, dossiers et nom de l'onglet actif. */
const crumbs = computed<string[]>(() => {
  const content = windows.activeTab?.content;
  if (!content) return [];
  if (content.kind === "result") return ["Réponse"];
  const project = catalog.projectById(content.projectId)?.name ?? "projet";
  if (content.kind === "run") return [project, "Run"];
  if (content.kind === "importReport") return [project, "Rapport d'import"];
  if (content.kind === "environments") return [project, "Environnements"];
  if (content.kind === "home") return [project, "Accueil"];
  if (content.kind === "mock") return [project, "Mocks", content.name];
  if (content.kind === "product")
    return [project, "Produits et versions", recette.tabName(content)];
  if (content.kind === "requirements" || content.kind === "requirement")
    return [project, ...requirements.crumbs(content)];
  if (content.kind === "validation" || content.kind === "campaign" || content.kind === "testPlan")
    return [project, ...campaigns.crumbs(content)];
  if (content.kind === "anomalies" || content.kind === "anomaly")
    return [project, ...anomalies.crumbs(content)];
  if (content.kind === "dashboard") return [project, "Tableau de bord"];
  if (content.kind === "review") return [project, "Référentiel de tests", "À revoir"];
  if (content.kind === "agent") return [project, "Agent", content.title];
  if (content.kind === "security")
    return [project, "Contrats de service", security.titleOf(content), "Sécurité"];
  if (content.kind === "load") return [project, ...content.test.split("/"), "Charge"];
  if (content.kind === "pv") return [project, "Campagnes", decisions.tabName(content)];
  if (content.kind === "contract") {
    const name =
      contracts.open[contractKey(content.projectId, content.path)]?.view?.name ??
      content.path.split("/").at(-1) ??
      "";
    return [project, "Contrats", name];
  }
  const draft = workbench.editors[requestKey(content.projectId, content.path)]?.draft;
  const node = findRequest(workbench.trees[content.projectId]?.nodes ?? [], content.path);
  const folders = content.path.split("/").slice(0, -1);
  const name = draft?.name ?? node?.name ?? content.path.split("/").at(-1) ?? "";
  return [project, ...folders, name];
});

const follow = computed(() => windows.me?.follow ?? true);
/** Projet du contenu actif : sa pastille d'environnement précède « Rattacher » (1.4-h). */
const projectId = computed(() => {
  const content = windows.activeTab?.content;
  return content && "projectId" in content ? content.projectId : null;
});

watch(
  crumbs,
  (path) => {
    ipc.windowSetTitle(path.at(-1) ?? null).catch(() => undefined);
  },
  { immediate: true },
);
</script>

<template>
  <div class="content-window">
    <header class="content-window__bar">
      <nav class="content-window__crumbs" aria-label="Emplacement">
        <template v-for="(crumb, index) in crumbs" :key="index">
          <span v-if="index > 0" class="content-window__sep" aria-hidden="true">›</span>
          <span :class="{ 'content-window__current': index === crumbs.length - 1 }">{{
            crumb
          }}</span>
        </template>
      </nav>
      <span
        v-if="windows.resultOnly"
        class="content-window__follow content-window__follow--static"
        title="Montre la réponse de la requête active, dans la dernière fenêtre utilisée."
      >
        ⇆ Suit la requête active
      </span>
      <button
        v-else
        type="button"
        class="content-window__follow"
        :aria-pressed="follow"
        :title="
          follow
            ? 'Les requêtes choisies dans la barre latérale s\'ouvrent ici. Cliquer pour épingler.'
            : 'Épinglée : la sélection s\'ouvre ailleurs. Cliquer pour suivre la sélection.'
        "
        @click="windows.setFollow(!follow)"
      >
        <template v-if="follow">⇆ Suit la sélection</template>
        <template v-else><span aria-hidden="true">●</span> Épinglée</template>
      </button>
      <EnvironmentChip v-if="projectId" :project-id="projectId" compact />
      <BaseButton @click="drafts.reattach()">Rattacher</BaseButton>
    </header>
    <main class="content-window__main">
      <ZoneArea />
    </main>
    <SharedDialogs />
  </div>
</template>

<style scoped>
.content-window {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

.content-window__bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.75rem;
  height: 2.75rem;
  padding: 0 0.75rem;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-sidebar);
}

.content-window__crumbs {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.375rem;
  min-width: 0;
  overflow: hidden;
  font-size: var(--text-body);
  white-space: nowrap;
  color: var(--color-muted);
}

.content-window__current {
  font-weight: 600;
  color: var(--color-text);
}

.content-window__sep {
  color: var(--color-subtle);
}

.content-window__follow {
  padding: 0.25rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-text);
  background: var(--color-surface);
  cursor: pointer;
}

/* « Épinglée » : pastille accent doux avec ● (1.4-g, 1.4-h). */
.content-window__follow[aria-pressed="false"] {
  border-color: var(--color-accent);
  color: var(--color-text);
  background: var(--color-accent-soft);
}

.content-window__follow[aria-pressed="true"] {
  border-color: var(--color-toast-bg);
  color: var(--color-toast-text);
  background: var(--color-toast-bg);
}

.content-window__follow--static {
  border-color: var(--color-toast-bg);
  color: var(--color-toast-text);
  background: var(--color-toast-bg);
  cursor: default;
}

.content-window__follow:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.content-window__main {
  display: flex;
  flex: 1;
  min-height: 0;
  background: var(--color-bg);
}
</style>
