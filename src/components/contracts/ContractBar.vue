<script setup lang="ts">
/**
 * Barre de la page d'un contrat (docs/plan-contrat-une-page.md, CO1, CO5, CO8 ; 3.1-e) :
 * « Contrats › », le nom et la version, la dernière exécution en un lien vers le run ; à droite « ⋯ »,
 * puis « ▶ Exécuter tout ». Pendant l'exécution : où elle en est, et « Arrêter ».
 *
 * « ▶ Exécuter tout » est en contour : « Envoyer », dans l'endpoint montré, est le seul bouton plein
 * de la page (R3). Le reste ne se montre que s'il sert (R8) : l'environnement quand la barre latérale
 * ne le montre pas, « Source modifiée » quand elle attend d'être enregistrée.
 */
import { computed, useTemplateRef } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { useSidebarVisible } from "@/composables/useSidebarVisible";
import { specLabel } from "@/lib/endpoints";
import { formatAgo } from "@/lib/format";
import { useAgentStore } from "@/stores/agent";
import { contractKey, useContractsStore } from "@/stores/contracts";
import { useMocksStore } from "@/stores/mocks";
import { useRunsStore } from "@/stores/runs";
import { useSecurityStore } from "@/stores/security";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ContractView } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  path: string;
  view: ContractView;
  /** Identifiant du titre, pour `aria-labelledby` de la page. */
  titleId: string;
}>();

const workbench = useWorkbenchStore();
const contracts = useContractsStore();
const agent = useAgentStore();
const mocks = useMocksStore();
const runs = useRunsStore();
const security = useSecurityStore();
const windows = useWindowsStore();
const { shows } = useSidebarVisible();
const guard = useGuard();

/** Zone étroite : « il y a 5 min » s'efface d'abord, puis « Contrats › » et la version. */
const bar = useTemplateRef<HTMLElement>("bar");
const reduced = useNarrow(() => bar.value, 46);
const narrow = useNarrow(() => bar.value, 34);

const key = computed(() => contractKey(props.projectId, props.path));
const showEnvironment = computed(() => windows.kind === "main" && !shows(props.projectId));
/** La version d'un contrat déduit des essais ne dit rien. */
const version = computed(() =>
  props.view.version && !props.view.deduced ? `v${props.view.version}` : "",
);
/** La source attend d'être enregistrée ; sa page le dit elle-même. */
const sourceWaits = computed(
  () => contracts.isDirty(key.value) && contracts.open[key.value]?.page === "endpoints",
);
const fileTitle = computed(() =>
  [props.view.path, specLabel(props.view)].filter((part) => part !== "").join(" · "),
);

// --- Dernière exécution et « ▶ Exécuter tout » (CO5) ------------------------------------------

const run = computed(() => contracts.runOf(props.projectId, props.path));
const running = computed(() => run.value !== null && !run.value.finished);

/** « ✓ Réussi », « il y a 5 min », ou « ◐ En cours · 3/7 » : le run du projet s'il est de ce contrat. */
const last = computed(() => {
  const current = run.value;
  if (current === null) return null;
  const total = String(current.items.length);
  if (!current.finished) {
    const done = current.items.filter((i) => !["pending", "running"].includes(i.status)).length;
    return { text: `◐ En cours · ${String(done)}/${total}`, ago: "", tone: "running" };
  }
  const ago = current.finishedAt === null ? "" : formatAgo(current.finishedAt);
  if (current.cancelled) return { text: "Annulé", ago, tone: "muted" };
  const failed = current.items.filter((i) => ["failed", "error"].includes(i.status)).length;
  return failed === 0
    ? { text: "✓ Réussi", ago, tone: "ok" }
    : { text: `✕ ${String(failed)} en échec sur ${total}`, ago, tone: "ko" };
});

/** À l'étroit, l'infobulle reprend ce qui est coupé ou masqué. */
const lastTitle = computed(() => {
  if (!last.value || !reduced.value) return "Voir le run";
  return [`${last.value.text} ${last.value.ago}`.trim(), "Voir le run"].join(" · ");
});

/** Requêtes que joue « ▶ Exécuter tout ». */
const count = computed(() => contracts.requestsOf(props.projectId, props.path).size);
const runTitle = computed(() => {
  if (count.value === 0) return "Créez d'abord une requête";
  const requests = count.value > 1 ? `les ${String(count.value)} requêtes` : "la requête";
  const environment = workbench.activeEnvironment(props.projectId);
  return `Exécuter ${requests} du contrat${environment ? ` sur ${environment}` : ""}`;
});

// --- « ⋯ » (CO8) ------------------------------------------------------------------------------

const menuLabel = computed(() => `Actions du contrat ${props.view.name}`);
const menu = computed<MenuItem[]>(() => {
  const { error, kind, operations } = props.view;
  const readable = error === null;
  const described = readable && operations.length > 0;
  const items: MenuItem[] = [];
  // V9 lot A (4.10-a) : l'agent propose des tests pour les opérations du contrat.
  if (described) items.push({ id: "generate", label: "Générer des tests…" });
  // V5 lot D (3.5-a) : simuler le service d'après ce contrat.
  if (readable) items.push({ id: "mock", label: "Créer un mock" });
  // V9 lot C (3.6-a) : contrôles de sécurité tirés du contrat (OpenAPI seulement).
  if (described && kind !== "wsdl") items.push({ id: "security", label: "Sécurité…" });
  return [
    ...items,
    {
      id: "source",
      label: "Source",
      detail: contracts.isDirty(key.value) ? "● Modifiée" : undefined,
      separatorBefore: items.length > 0,
    },
  ];
});

function onMenu(id: string): void {
  const { projectId, path, view } = props;
  if (id === "generate") agent.openGenerate(projectId, path, view.name);
  else if (id === "mock") mocks.openDialog(projectId, path);
  else if (id === "security") guard(() => security.open(projectId, path));
  else contracts.setPage(key.value, "source");
}
</script>

<template>
  <header ref="bar" class="contract-bar">
    <span v-if="!narrow" class="contract-bar__crumb"
      >Contrats<span aria-hidden="true"> ›</span></span
    >
    <!-- S2 : le chemin du fichier et sa version d'OpenAPI, en infobulle du nom. -->
    <h2 :id="titleId" class="contract-bar__name" :title="fileTitle">{{ view.name }}</h2>
    <span v-if="version && !narrow" class="contract-bar__version">{{ version }}</span>
    <button
      v-if="last"
      type="button"
      class="contract-bar__last"
      :class="`contract-bar__last--${last.tone}`"
      :title="lastTitle"
      @click="guard(() => runs.open(projectId))"
    >
      {{ last.text
      }}<span v-if="last.ago && !reduced" class="contract-bar__ago">{{ ` ${last.ago}` }}</span
      ><span class="visually-hidden">, voir le run</span>
    </button>
    <button
      v-if="sourceWaits"
      type="button"
      class="contract-bar__last contract-bar__last--running"
      title="Ouvrir la source pour l'enregistrer"
      @click="contracts.setPage(key, 'source')"
    >
      ● Source modifiée
    </button>
    <span class="contract-bar__spacer" />
    <EnvironmentChip v-if="showEnvironment" :project-id="projectId" variant="title" />
    <BaseMenu :items="menu" :label="menuLabel" align="end" @select="onMenu">
      <template #trigger="{ attrs }">
        <button
          v-bind="attrs"
          type="button"
          class="contract-bar__more"
          :aria-label="menuLabel"
          title="Actions du contrat"
        >
          ⋯
        </button>
      </template>
    </BaseMenu>
    <BaseButton
      v-if="running"
      class="contract-bar__run"
      @click="guard(() => workbench.cancelRun(projectId))"
      >Arrêter</BaseButton
    >
    <BaseButton
      v-else
      class="contract-bar__run"
      :disabled="count === 0"
      :title="runTitle"
      @click="contracts.runContract(projectId, path, true)"
      >▶ Exécuter tout</BaseButton
    >
  </header>
</template>

<style scoped>
/* Une seule rangée, à la hauteur de la barre d'un test : le nom se coupe le premier, puis le résultat. */
.contract-bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.5rem;
  min-height: 3.25rem;
  padding: 0 1.25rem;
  border-bottom: 1px solid var(--color-border);
}

.contract-bar__crumb,
.contract-bar__version {
  flex: none;
  font-size: var(--text-small);
  white-space: pre;
  color: var(--color-muted);
}

.contract-bar__name {
  flex: 0 1000 auto;
  min-width: 3rem;
  overflow: hidden;
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.contract-bar__last {
  flex: 0 1 auto;
  min-width: 1.5rem;
  min-height: 1.5rem;
  overflow: hidden;
  padding: 0;
  border: 0;
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: pre;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.contract-bar__last:hover {
  text-decoration: underline;
}

.contract-bar__last--ok {
  color: var(--color-success);
}

.contract-bar__last--ko {
  color: var(--color-danger);
}

.contract-bar__last--running {
  color: var(--color-link);
}

.contract-bar__ago {
  font-weight: 400;
  color: var(--color-muted);
}

.contract-bar__spacer {
  flex: 1 1 0;
}

.contract-bar__more {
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

.contract-bar__more:is(:hover, [aria-expanded="true"]) {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.contract-bar__run {
  flex: none;
  white-space: nowrap;
}

.contract-bar__last:focus-visible,
.contract-bar__more:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
</style>
