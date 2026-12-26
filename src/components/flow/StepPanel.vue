<script setup lang="ts">
/**
 * Étape choisie qui n'est pas une requête (docs/plan-test-une-page.md, PT5 ; 4.3-a, 4.3-g à 4.3-i,
 * 4.6-a, 4.6-b), à la même forme qu'elle : son numéro, son nom modifiable sur place, sa nature, son
 * dernier résultat et « ⋯ », puis ce que son exécution a donné et sa définition. Des onglets
 * seulement quand l'exécution se lit à part : une page web, une attente, une nature du catalogue.
 * Une étape manuelle qui attend montre la réponse à donner (PT12). Tout va au brouillon du schéma,
 * qui s'enregistre seul.
 */
import { computed, nextTick, useId, useTemplateRef } from "vue";

import StepDefinition from "@/components/flow/StepDefinition.vue";
import StepExecution from "@/components/flow/StepExecution.vue";
import StepLinks from "@/components/flow/StepLinks.vue";
import UiExecution from "@/components/flow/UiExecution.vue";
import ManualAnswerCard from "@/components/manual/ManualAnswerCard.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import EditableTitle from "@/components/ui/EditableTitle.vue";
import type { MenuItem } from "@/components/ui/menu";
import { useStepMenu } from "@/composables/useStepMenu";
import { firstLine, formatMs, KIND_FAMILY, stepKindLabel, stepName } from "@/lib/flow";
import { onTablistKeydown } from "@/lib/tablist";
import { type StepPanelTab, useFlowsStore } from "@/stores/flows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { Flow, FlowStep, RunItem, TestView } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  path: string;
  view: TestView;
  flow: Flow;
  step: FlowStep;
  /** Numéro de l'étape, à partir de 1. */
  number: number;
  /** Ligne du dernier run qui a joué l'étape, `null` sans exécution. */
  item: RunItem | null;
  /** Fin et révision de ce run. */
  finishedAt: number | null;
  revision: number;
}>();

const flows = useFlowsStore();
const workbench = useWorkbenchStore();
const uid = useId();

const name = computed(() => stepName(props.step, props.view.steps));

function rename(to: string): void {
  flows.setStep(props.projectId, props.path, { ...props.step, name: to });
}

// --- Menu ------------------------------------------------------------------------------------

const title = useTemplateRef<InstanceType<typeof EditableTitle>>("title");
const actionsLabel = computed(() => `Actions de l'étape ${name.value}`);
const stepMenu = useStepMenu(() => ({
  projectId: props.projectId,
  test: props.path,
  id: props.step.id,
}));
const RENAME = "rename";
const menuItems = computed<MenuItem[]>(() => [
  { id: RENAME, label: "Renommer" },
  ...stepMenu.moves.value.map((item, index) => ({ ...item, separatorBefore: index === 0 })),
  ...stepMenu.removal.value,
]);

function onMenu(id: string): void {
  if (id === RENAME) void nextTick(() => title.value?.focus());
  else stepMenu.select(id);
}

// --- Dernière exécution ----------------------------------------------------------------------

/** Réponse attendue d'une personne (4.6-b) : la ligne du run qui la demande. */
const asked = computed(() => {
  const run = workbench.runs[props.projectId];
  const manual = props.item?.manual;
  if (!run || run.finished || !manual?.waiting) return null;
  const index = run.items.findIndex((i) => i.test === props.path && i.stepId === props.step.id);
  return index < 0 ? null : { runId: run.id, index, manual };
});

const VERDICTS: Record<RunItem["status"], { mark: string; label: string; tone: string }> = {
  passed: { mark: "✓", label: "Réussie", tone: "ok" },
  failed: { mark: "✕", label: "En échec", tone: "ko" },
  error: { mark: "✕", label: "En erreur", tone: "ko" },
  skipped: { mark: "–", label: "Non jouée", tone: "muted" },
  running: { mark: "◐", label: "En cours…", tone: "muted" },
  pending: { mark: "…", label: "À venir", tone: "muted" },
  cancelled: { mark: "–", label: "Annulée", tone: "muted" },
};
/** « Non jouée » s'explique au survol. */
const SKIPPED = "Le test s'est arrêté avant cette étape, ou elle n'est pas sur le chemin suivi.";

/** « ✓ Réussie · 2,3 s · 4/4 actions » : le verdict de la ligne du run, à côté du nom. */
const verdict = computed(() => {
  const item = props.item;
  if (item === null) return null;
  const { mark, label, tone } = VERDICTS[item.status];
  const played = item.status === "passed" || item.status === "failed" || item.status === "error";
  const facts = !played
    ? []
    : [
        item.httpStatus === null ? null : String(item.httpStatus),
        // Le résumé d'une nature du catalogue donne déjà sa durée.
        item.durationMs === null || item.kind === "nature" ? null : formatMs(item.durationMs),
        // Le verdict d'une étape manuelle est déjà dit : ce qu'elle ajoute, c'est le commentaire.
        item.manual ? (item.error ? null : item.manual.comment) : firstLine(item.detail ?? ""),
      ].filter((fact) => fact !== null && fact !== "");
  return { mark, label, tone, facts, hint: item.status === "skipped" ? SKIPPED : undefined };
});

/** Une attente rejoue une requête du projet : son échange est gardé par le cœur (E9). */
const exchanged = computed(() => props.item?.kind === "wait" && !props.item.path.includes("#"));

/** Ce que l'exécution dit de plus que le verdict, au-dessus d'une définition sans onglets. */
const told = computed(() => {
  const item = props.item;
  return (
    item !== null &&
    (item.error !== null ||
      item.passes > 1 ||
      item.assertions.length > 0 ||
      item.extracted.length > 0)
  );
});

const TAB_LABELS: Record<StepPanelTab, string> = {
  result: "Résultat",
  sent: "Envoyé",
  response: "Réponse",
  actions: "Actions",
  console: "Console",
  network: "Réseau",
  definition: "Définition",
};

/** Onglets d'une exécution qui se lit à part ; aucun sans exécution, ou pendant la réponse. */
const tabs = computed<StepPanelTab[]>(() => {
  const item = props.item;
  if (item === null || ["pending", "running", "skipped"].includes(item.status)) return [];
  if (item.ui) return ["result", "actions", "console", "network", "definition"];
  if (exchanged.value) return ["result", "sent", "response", "definition"];
  return props.step.kind === "nature" ? ["result", "definition"] : [];
});

/** Nombre au bout d'un onglet : les messages de la page, ses requêtes (4.3-i). */
function tabCount(tab: StepPanelTab): number {
  const ui = props.item?.ui;
  return tab === "console"
    ? (ui?.console.length ?? 0)
    : tab === "network"
      ? (ui?.network.length ?? 0)
      : 0;
}

/** Onglet montré : celui choisi, gardé d'une étape à l'autre, sinon le premier. */
const tab = computed<StepPanelTab>(() =>
  tabs.value.includes(flows.panelTab) ? flows.panelTab : (tabs.value[0] ?? "definition"),
);
/** Partie de l'exécution que montre l'onglet : d'une page web, ou d'une autre étape. */
const uiPart = computed(() =>
  tab.value === "result" ||
  tab.value === "actions" ||
  tab.value === "console" ||
  tab.value === "network"
    ? tab.value
    : null,
);
const part = computed(() =>
  tab.value === "result" || tab.value === "sent" || tab.value === "response" ? tab.value : null,
);
</script>

<template>
  <section class="panel" aria-label="Étape">
    <h2 class="visually-hidden">Étape {{ number }} : {{ name }}</h2>
    <header class="panel__head">
      <span class="panel__number" aria-hidden="true">{{ number }}</span>
      <EditableTitle
        ref="title"
        class="panel__name"
        :name="name"
        label="Nom de l'étape"
        @commit="rename"
      />
      <span class="panel__kind" :class="`panel__kind--${KIND_FAMILY[step.kind]}`">{{
        stepKindLabel(step)
      }}</span>
      <p v-if="asked" class="panel__verdict panel__verdict--wait">En attente de votre réponse</p>
      <p
        v-else-if="verdict"
        class="panel__verdict"
        :class="`panel__verdict--${verdict.tone}`"
        :title="verdict.hint"
      >
        <span aria-hidden="true">{{ verdict.mark }}</span> <b>{{ verdict.label }}</b><span
          v-if="verdict.facts.length > 0"
          class="panel__facts"
        >
          · {{ verdict.facts.join(" · ") }}</span
        >
      </p>
      <span class="panel__spacer" />
      <BaseMenu :items="menuItems" :label="actionsLabel" align="end" @select="onMenu">
        <template #trigger="{ attrs }">
          <button
            v-bind="attrs"
            type="button"
            class="panel__menu"
            :aria-label="actionsLabel"
            :title="actionsLabel"
          >
            ⋯
          </button>
        </template>
      </BaseMenu>
    </header>

    <!-- Une personne répond (4.6-b) : la question passe devant la définition. -->
    <div v-if="asked" class="panel__body">
      <ManualAnswerCard :run-id="asked.runId" :index="asked.index" :manual="asked.manual" />
      <p class="panel__help">Le test attend ; les autres tests du run continuent.</p>
    </div>

    <template v-else>
      <div
        v-if="tabs.length > 0"
        class="panel__tabs"
        role="tablist"
        aria-label="Exécution et définition de l'étape"
        @keydown="onTablistKeydown"
      >
        <button
          v-for="t in tabs"
          :id="`${uid}-${t}`"
          :key="t"
          type="button"
          role="tab"
          class="panel__tab"
          :aria-selected="tab === t"
          :aria-controls="`${uid}-panel`"
          :tabindex="tab === t ? 0 : -1"
          @click="flows.panelTab = t"
        >
          {{ TAB_LABELS[t] }}
          <span v-if="tabCount(t) > 0" class="panel__count">{{ tabCount(t) }}</span>
        </button>
      </div>
      <div
        v-if="item && tab !== 'definition'"
        :id="`${uid}-panel`"
        class="panel__body panel__body--read"
        role="tabpanel"
        tabindex="0"
        :aria-labelledby="`${uid}-${tab}`"
      >
        <UiExecution
          v-if="step.kind === 'ui' && item.ui && uiPart"
          :project-id="projectId"
          :item="item"
          :actions="step.actions"
          :tab="uiPart"
        />
        <StepExecution
          v-else-if="part"
          :project-id="projectId"
          :item="item"
          :tab="part"
          :finished-at="finishedAt"
          :revision="revision"
        />
      </div>
      <div
        v-else
        :id="tabs.length > 0 ? `${uid}-panel` : undefined"
        class="panel__body"
        :role="tabs.length > 0 ? 'tabpanel' : undefined"
        :aria-labelledby="tabs.length > 0 ? `${uid}-definition` : undefined"
      >
        <StepExecution
          v-if="item && told && tabs.length === 0"
          :project-id="projectId"
          :item="item"
          tab="result"
          brief
          :finished-at="finishedAt"
          :revision="revision"
        />
        <StepDefinition
          :project-id="projectId"
          :path="path"
          :view="view"
          :flow="flow"
          :step="step"
          :played="item?.ui !== undefined"
        />
        <StepLinks :project-id="projectId" :path="path" :step="step.id" />
      </div>
    </template>
  </section>
</template>

<style scoped>
/* Même tête et mêmes marges que l'éditeur d'une requête (`RequestEditor`). */
.panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.panel__head {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  min-width: 0;
  min-height: var(--control-md);
  padding: 0.625rem 1.25rem 0.5rem;
}

.panel__number {
  flex: none;
  min-width: 0.625rem;
  font-variant-numeric: tabular-nums;
  color: var(--color-muted);
}

.panel__name {
  flex: 0 1 auto;
  min-width: 4rem;
}

.panel__kind {
  flex: none;
  margin-inline: 0.25rem;
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 600;
  white-space: nowrap;
}

.panel__kind--calls {
  color: var(--color-family-calls-text);
  background: var(--color-family-calls-bg);
}

.panel__kind--jobs {
  color: var(--color-family-jobs-text);
  background: var(--color-family-jobs-bg);
}

.panel__kind--data {
  color: var(--color-family-data-text);
  background: var(--color-family-data-bg);
}

.panel__kind--code {
  color: var(--color-family-code-text);
  background: var(--color-family-code-bg);
}

.panel__kind--messages {
  color: var(--color-family-messages-text);
  background: var(--color-family-messages-bg);
}

.panel__kind--interface {
  color: var(--color-family-interface-text);
  background: var(--color-family-interface-bg);
}

.panel__kind--files {
  color: var(--color-family-files-text);
  background: var(--color-family-files-bg);
}

.panel__verdict {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  margin: 0;
  font-size: var(--text-small);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.panel__verdict--ok {
  color: var(--color-success);
}

.panel__verdict--ko {
  color: var(--color-danger);
}

.panel__verdict--muted,
.panel__facts {
  color: var(--color-muted);
}

.panel__verdict--wait {
  font-weight: 600;
  color: var(--color-link);
}

.panel__spacer {
  flex: 1 1 0;
}

.panel__menu {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-width: var(--control-sm);
  min-height: var(--control-sm);
  margin-right: -0.375rem;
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

.panel__menu:is(:hover, [aria-expanded="true"]) {
  color: var(--color-text);
  background-color: var(--color-chip);
}

/* Les onglets de l'éditeur : soulignés, sans fond. */
.panel__tabs {
  display: flex;
  gap: 0.8125rem;
  margin: 0 1.25rem;
  padding-inline: 0.25rem;
  overflow-x: auto;
  scrollbar-width: none;
  border-bottom: 1px solid var(--color-border);
}

.panel__tabs::-webkit-scrollbar {
  display: none;
}

.panel__tab {
  flex: none;
  min-height: 2.25rem;
  margin-inline: -0.25rem;
  padding: 0 0.25rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body);
  white-space: nowrap;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.panel__tab:hover {
  color: var(--color-text);
}

.panel__tab[aria-selected="true"] {
  font-weight: 600;
  color: var(--color-text);
  background: linear-gradient(var(--color-accent), var(--color-accent)) content-box no-repeat
    bottom / 100% 2px;
}

.panel__count {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  font-variant-numeric: tabular-nums;
  background: var(--color-chip);
}

.panel__tab:focus-visible,
.panel__menu:focus-visible,
.panel__body:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

/* Un formulaire se lit sur une largeur de ligne ; une capture ou un échange prend la place. */
.panel__body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  box-sizing: border-box;
  max-width: 41.25rem;
  min-width: 0;
  padding: 0.5rem 1.25rem 1.25rem;
}

.panel__tabs + .panel__body {
  padding-top: 0.75rem;
}

.panel__body--read {
  max-width: none;
}

.panel__help {
  margin: -0.25rem 0 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
