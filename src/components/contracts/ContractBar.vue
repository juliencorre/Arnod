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
import { computed } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import BarEnvironment from "@/components/workbench/BarEnvironment.vue";
import { useGuard } from "@/composables/useGuard";
import { specLabel } from "@/lib/endpoints";
import { formatAgo } from "@/lib/format";
import { runCounts, runVerdict, type RunVerdict } from "@/lib/status";
import { useAgentStore } from "@/stores/agent";
import { contractKey, useContractsStore } from "@/stores/contracts";
import { useMocksStore } from "@/stores/mocks";
import { useRunsStore } from "@/stores/runs";
import { useSecurityStore } from "@/stores/security";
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
const guard = useGuard();

const key = computed(() => contractKey(props.projectId, props.path));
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
const last = computed<(RunVerdict & { ago: string }) | null>(() => {
  const current = run.value;
  if (current === null) return null;
  const counts = runCounts(current.items);
  const ago = current.finishedAt === null ? "" : formatAgo(current.finishedAt);
  if (current.finished && current.cancelled) return { text: "Annulé", ago, tone: "muted" };
  if (current.finished && counts.bad === 0) return { text: "✓ Réussi", ago, tone: "ok" };
  return { ...runVerdict(current, counts), ago };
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
  <!-- S2 : le chemin du fichier et sa version d'OpenAPI, en infobulle du nom. -->
  <PageBar
    class="contract-bar"
    :title-id="titleId"
    :title="view.name"
    :hint="fileTitle"
    :crumbs="[{ label: 'Contrats' }]"
    :menu="menu"
    :menu-label="menuLabel"
    @menu="onMenu"
  >
    <template #facts="{ reduced, narrow }">
      <BarFact v-if="version && !narrow" class="contract-bar__version" :text="version" />
      <BarFact
        v-if="last"
        class="contract-bar__last"
        :text="last.text"
        :tone="last.tone"
        :ago="last.ago"
        :short="reduced"
        action="Voir le run"
        @open="guard(() => runs.open(projectId))"
      />
      <BarFact
        v-if="sourceWaits"
        class="contract-bar__last"
        text="● Source modifiée"
        tone="running"
        action="Ouvrir la source pour l'enregistrer"
        @open="contracts.setPage(key, 'source')"
      />
    </template>
    <template #actions><BarEnvironment :project-id="projectId" /></template>
    <template #main>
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
    </template>
  </PageBar>
</template>
