<script setup lang="ts">
/**
 * Page d'une campagne (docs/plan-recette-courte.md, RE4 à RE7 ; 6.3-c à 6.3-c ter, 6.3-f, 4.6-c) : une
 * barre, ses tests à gauche, et à droite ce que l'on a choisi : un test et pourquoi il échoue, la suite
 * des exécutions, ou les tests joués (« Modifier »).
 *
 * « ▶ Lancer sur … » joue la campagne par l'établi, et l'exécution s'affiche ici : la barre dit où elle
 * en est, chaque ligne porte son résultat, une étape manuelle se répond dans le détail. « Compte
 * rendu », sous « ⋯ », prend la place des tests (6.3-d, `CampaignReport`).
 *
 * Un test ou un dossier déposé n'importe où sur la page rejoint la campagne ; la prochaine exécution
 * le joue (docs/plan-glisser-partout.md, GP4 ; 6.3-e bis).
 */
import { computed, ref, useId, useTemplateRef, watch } from "vue";

import CampaignPlayed from "@/components/campaigns/CampaignPlayed.vue";
import CampaignReport from "@/components/campaigns/CampaignReport.vue";
import CampaignRuns from "@/components/campaigns/CampaignRuns.vue";
import CampaignTestPane from "@/components/campaigns/CampaignTestPane.vue";
import CampaignTests from "@/components/campaigns/CampaignTests.vue";
import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import DropFrame from "@/components/ui/DropFrame.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { useRecetteDrop } from "@/composables/useRecetteDrop";
import { useShownId } from "@/composables/useShownId";
import {
  campaignRows,
  EXECUTIONS,
  executionsHead,
  firstFailing,
  liveCampaign,
  liveCounts,
  liveHead,
  PLAYED,
  playedLine,
  testPane,
  type LiveCampaign,
} from "@/lib/campaignPage";
import {
  campaignState,
  campaignTone,
  resultLabel,
  sourceLabel,
  VERDICT_LABELS,
  VERDICT_TONES,
} from "@/lib/campaigns";
import { useCampaignsStore } from "@/stores/campaigns";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { SelectionTarget, ShownStep } from "@/types/ipc";

const props = defineProps<{
  tabId: string;
  projectId: string;
  version: string;
  campaignId: string;
  /** Ce que le cœur retient de la liste pour l'onglet. */
  step: ShownStep | null;
}>();

/** Largeur sous laquelle les tests passent au-dessus du détail. */
const NARROW_REM = 40;

const campaigns = useCampaignsStore();
const toasts = useToastStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const pageCrumbs = usePageCrumbs();
const titleId = useId();
const root = useTemplateRef<HTMLElement>("root");
const bar = useTemplateRef<InstanceType<typeof PageBar>>("bar");
const list = useTemplateRef<InstanceType<typeof CampaignTests>>("list");
const narrow = useNarrow(() => root.value, NARROW_REM);

const view = computed(() => campaigns.campaignOf(props.projectId, props.version, props.campaignId));
const report = computed(() => campaigns.reportOf(props.projectId, props.version, props.campaignId));
const projectEnv = computed(() => workbench.activeEnvironment(props.projectId));
const launchLabel = computed(() => `▶ Lancer sur ${projectEnv.value ?? "…"}`);

function load(): void {
  guard(() => campaigns.loadCampaign(props.projectId, props.version, props.campaignId));
}
load();

// --- Exécution en cours (RE7) ------------------------------------------------------------------

/** L'exécution lancée d'ici, jusqu'à ce que la campagne relue la contienne. */
const live = computed<LiveCampaign | null>(() => {
  const launched = campaigns.liveOf(props.projectId, props.version, props.campaignId);
  const run = workbench.runs[props.projectId];
  if (!launched || !view.value || run?.id !== launched.runId) return null;
  const now = liveCampaign(view.value, run, launched);
  const written =
    view.value.environment !== launched.environment ||
    view.value.executions.some((execution) => execution.number === now.number);
  return now.finished && written ? null : now;
});
/** La même, si c'est l'environnement montré. */
const liveHere = computed(() =>
  live.value?.environment === view.value?.environment ? live.value : null,
);
const progress = computed(() => (live.value ? liveCounts(live.value) : null));

// Fini sans que la campagne le sache encore : on la relit.
watch(
  () => live.value?.finished === true,
  (finished) => {
    if (finished) load();
  },
);

// --- Ce que montre le détail (R6) --------------------------------------------------------------

const rows = computed(
  () => liveHere.value?.rows ?? (view.value === null ? [] : campaignRows(view.value)),
);

const { shown, choose, keep } = useShownId(
  () => ({
    tabId: props.tabId,
    given: props.step,
    ids:
      view.value === null
        ? null
        : [EXECUTIONS, ...(live.value ? [] : [PLAYED]), ...rows.value.map((row) => row.id)],
  }),
  () =>
    liveHere.value
      ? (liveHere.value.rows.find((row) => row.waiting !== null)?.id ?? EXECUTIONS)
      : (firstFailing(rows.value) ?? EXECUTIONS),
);

/** Choisi en agissant dans le détail, pas dans la liste : la réponse à l'étape manuelle le libère. */
const kept = ref(false);

function show(id: string | null): void {
  kept.value = false;
  choose(id);
}

function keepShown(): void {
  if (keep()) kept.value = true;
}

const test = computed(() => {
  const row = rows.value.find(({ id }) => id === shown.value);
  return row && view.value ? testPane(view.value, liveHere.value, row.path) : null;
});

/** L'étape a sa réponse : la page suit de nouveau l'exécution. */
function onAnswered(): void {
  if (kept.value) show(null);
  void list.value?.focusShown();
}

/** « Terminé » : les tests reprennent leur place. */
function endPlayed(): void {
  show(null);
  void list.value?.focusShown();
}

/** « 1 en attente » de la barre : le test qui attend, sur son environnement. */
function showWaiting(): void {
  const now = live.value;
  const waiting = now?.rows.find((row) => row.waiting !== null);
  if (!now || !waiting) return;
  guard(async () => {
    if (now !== liveHere.value) await showEnvironment(now.environment);
    show(waiting.id);
  });
}

// --- Barre -------------------------------------------------------------------------------------

const crumbs = computed(() =>
  report.value
    ? [
        {
          label: `Campagne ${view.value?.name ?? props.campaignId}`,
          title: "Revenir à la campagne",
          open: () => {
            campaigns.closeReport(props.projectId, props.version, props.campaignId);
          },
        },
      ]
    : [
        pageCrumbs.ofPage(
          `Validation de ${campaigns.validationTitle(props.projectId, props.version)}`,
          { kind: "validation", projectId: props.projectId, version: props.version },
        ),
      ],
);

const status = computed(() => ({
  closed: view.value?.closed ?? false,
  launched: view.value?.results.some((result) => result.last !== null) ?? false,
}));
const reportable = computed(() => (view.value?.executions.length ?? 0) > 0);

const menu = computed<MenuItem[]>(() => {
  if (report.value) return [];
  const running = live.value !== null;
  return [
    { id: "report", label: "Compte rendu", disabled: running || !reportable.value },
    { id: "rename", label: "Renommer", shortcut: "F2" },
    status.value.closed
      ? { id: "reopen", label: "Rouvrir" }
      : { id: "close", label: "Clôturer", disabled: running },
    {
      id: "remove",
      label: "Supprimer",
      tone: "danger",
      separatorBefore: true,
      disabled: running,
    },
  ];
});

function onMenu(id: string): void {
  if (id === "report") openReport();
  else if (id === "rename") bar.value?.rename();
  else if (id === "remove")
    campaigns.dialog = {
      kind: "deleteCampaign",
      projectId: props.projectId,
      version: props.version,
      id: props.campaignId,
    };
  else setClosed(id === "close");
}

async function rename(name: string): Promise<void> {
  try {
    await campaigns.edit(props.projectId, props.version, props.campaignId, { name });
  } catch (caught) {
    bar.value?.reset();
    toasts.showError(caught);
  }
}

function openReport(): void {
  guard(() => campaigns.loadReport(props.projectId, props.version, props.campaignId));
}

function setClosed(closed: boolean): void {
  guard(() => campaigns.edit(props.projectId, props.version, props.campaignId, { closed }));
}

/** Lancée, la page suit l'exécution : « Modifier » lui rend la place. */
function launch(): void {
  if (shown.value === PLAYED) show(null);
  guard(() => campaigns.launch(props.projectId, props.version, props.campaignId));
}

/** Lancement à confirmer sur un environnement protégé, pour cette campagne. */
const confirming = computed(
  () =>
    campaigns.confirm?.projectId === props.projectId &&
    campaigns.confirm.version === props.version &&
    campaigns.confirm.id === props.campaignId,
);

// --- Tests et dossiers déposés -----------------------------------------------------------------

const drop = useRecetteDrop(() => props.projectId);
const target = computed<SelectionTarget>(() => ({
  kind: "campaign",
  version: props.version,
  id: props.campaignId,
}));

// --- Environnement montré, tests et contrats ---------------------------------------------------

function showEnvironment(environment: string): Promise<void> {
  return campaigns.showEnvironment(props.projectId, props.version, props.campaignId, environment);
}

const environments = computed(() =>
  (view.value?.results ?? []).map((result) => ({
    id: result.environment,
    label: result.environment,
    count: resultLabel(result, false),
  })),
);
const tests = computed(() =>
  view.value === null
    ? ""
    : [playedLine(view.value), sourceLabel(view.value.source)].filter(Boolean).join(" · "),
);
</script>

<template>
  <section
    v-if="view"
    ref="root"
    class="page camp"
    :aria-labelledby="titleId"
    @dragover="drop.onDragOver($event, target)"
    @dragleave="drop.onDragLeave"
    @drop="drop.onDrop($event, target)"
  >
    <DropFrame
      v-if="drop.isOver(target)"
      :text="`Déposez pour ajouter à la campagne « ${view.name} »`"
      detail="Joué à la prochaine exécution"
    />
    <PageBar
      ref="bar"
      :title-id="titleId"
      :title="report ? 'Compte rendu' : view.name"
      :prefix="report ? undefined : 'Campagne'"
      :editable="report ? undefined : 'Nom de la campagne'"
      :crumbs="crumbs"
      :menu="menu"
      :menu-label="`Actions sur la campagne ${view.name}`"
      @menu="onMenu"
      @rename="rename"
    >
      <template #facts="{ narrow: tight }">
        <template v-if="report">
          <BarFact
            v-if="!tight"
            :text="`${report.environment} · ${report.executions} exécution${report.executions > 1 ? 's' : ''}`"
          />
          <StateTag :label="VERDICT_LABELS[report.verdict]" :tone="VERDICT_TONES[report.verdict]" />
        </template>
        <template v-else-if="live && progress">
          <BarFact
            role="status"
            tone="running"
            :text="`◐ Exécution ${live.number}${liveHere ? '' : ` sur ${live.environment}`} · ${progress.done}/${live.rows.length}`"
          />
          <BarFact v-if="progress.failed > 0" tone="ko" :text="`${progress.failed} en échec`" />
          <BarFact
            v-if="progress.waiting > 0"
            tone="running"
            :text="`${progress.waiting} en attente`"
            action="Voir l'étape à jouer"
            @open="showWaiting"
          />
        </template>
        <StateTag v-else :label="campaignState(status)" :tone="campaignTone(status)" />
      </template>
      <template #main="{ narrow: tight }">
        <BaseButton
          v-if="report"
          variant="primary"
          @click="guard(() => campaigns.exportReport(projectId, version, campaignId))"
          >Exporter en Markdown</BaseButton
        >
        <BaseButton v-else-if="live" @click="guard(() => workbench.cancelRun(projectId))"
          >Arrêter</BaseButton
        >
        <!-- Une campagne clôturée ne se lance plus : on lit son compte rendu. -->
        <BaseButton v-else-if="status.closed && reportable" variant="primary" @click="openReport"
          >Compte rendu</BaseButton
        >
        <BaseButton v-else-if="status.closed" variant="primary" @click="setClosed(false)"
          >Rouvrir</BaseButton
        >
        <BaseButton
          v-else
          variant="primary"
          :disabled="projectEnv === null"
          :aria-label="tight ? launchLabel : undefined"
          @click="launch"
          >{{ tight ? "▶ Lancer" : launchLabel }}</BaseButton
        >
      </template>
    </PageBar>

    <CampaignReport
      v-if="report"
      :project-id="projectId"
      :version="version"
      :campaign-id="campaignId"
      :report="report"
    />

    <template v-else>
      <div class="camp__scope">
        <SegmentedControl
          v-if="environments.length > 1"
          :model-value="view.environment"
          label="Résultats par environnement"
          :options="environments"
          @update:model-value="(environment) => guard(() => showEnvironment(environment))"
        />
        <span v-else-if="environments[0]"
          >{{ environments[0].label }}
          <span class="page__muted">{{ environments[0].count }}</span></span
        >
        <div class="camp__tests">
          <span class="page__muted">{{ tests }}</span>
          <button
            v-if="!live"
            type="button"
            class="link"
            :aria-expanded="shown === PLAYED"
            @click="show(shown === PLAYED ? null : PLAYED)"
          >
            Modifier<span class="visually-hidden"> les tests joués</span>
          </button>
          <span v-for="contract in view.contracts" :key="contract" class="page__chip">{{
            contract
          }}</span>
        </div>
      </div>

      <div v-if="confirming" class="page__notice camp__confirm" role="alert">
        <span>{{ projectEnv }} est protégé : la campagne peut modifier ses données.</span>
        <BaseButton @click="campaigns.confirm = null">Annuler</BaseButton>
        <BaseButton variant="danger" @click="guard(() => campaigns.confirmLaunch())">
          Lancer quand même
        </BaseButton>
      </div>

      <div class="page__split camp__split" :class="{ 'page__split--stacked': narrow }">
        <CampaignTests
          ref="list"
          class="page__list"
          label="Tests de la campagne"
          :head="liveHere ? liveHead(liveHere) : executionsHead(view.executions)"
          :rows="rows"
          :shown="shown"
          :live="liveHere !== null"
          @choose="show"
        />
        <div class="page__detail" @pointerdown.capture="keepShown" @focusin="keepShown">
          <CampaignPlayed
            v-if="shown === PLAYED"
            :key="view.environment"
            :project-id="projectId"
            :version="version"
            :campaign-id="campaignId"
            :view="view"
            @done="endPlayed"
          />
          <CampaignTestPane
            v-else-if="test"
            :key="test.path"
            :project-id="projectId"
            :version="version"
            :campaign-id="campaignId"
            :environment="view.environment"
            :live="liveHere"
            :test="test"
            @answered="onAnswered"
          />
          <CampaignRuns
            v-else
            :view="view"
            :live="liveHere"
            :reportable="!status.closed"
            @report="openReport"
          />
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
/* Où l'on regarde, et ce qui y est joué. */
/* Porte le cadre d'un dépôt. */
.camp {
  position: relative;
}

.camp__scope {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 0.375rem 1rem;
  align-items: center;
  min-height: var(--control-md);
  padding: 0.375rem 1.25rem;
  border-bottom: 1px solid var(--color-border);
  background-color: var(--color-surface);
}

.camp__tests {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.625rem;
  align-items: center;
  margin-left: auto;
  font-size: var(--text-small);
}

.camp__tests .page__chip {
  margin-right: 0;
}

.camp__confirm {
  flex: none;
  margin: 0.75rem 1.25rem;
}

/* Un peu plus large qu'une autre liste : trois résultats tiennent à côté du nom d'un test. */
.camp__split:not(.page__split--stacked) > .page__list {
  width: clamp(15rem, 31%, 22rem);
}
</style>
