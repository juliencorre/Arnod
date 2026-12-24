<script setup lang="ts">
/**
 * Page d'une campagne (6.3-c, V7 lot C1), sous la barre commune : ses exécutions E1…En sur
 * l'environnement choisi et l'évolution test par test (les tests qui ont changé d'abord, les
 * stables repliés). « ▶ Lancer sur … » joue la campagne par l'établi ; l'exécution se suit dans la
 * même page (6.3-f, `CampaignLive`), « Arrêter » à la place de « Lancer ». « Compte rendu », sous
 * « ⋯ », le montre à la place des exécutions (6.3-d, `CampaignReport`).
 */
import { computed, onMounted, ref, useId, useTemplateRef } from "vue";

import CampaignLive from "@/components/campaigns/CampaignLive.vue";
import CampaignReport from "@/components/campaigns/CampaignReport.vue";
import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import OutcomeBar from "@/components/ui/OutcomeBar.vue";
import PageBar from "@/components/ui/PageBar.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import {
  VERDICT_LABELS,
  VERDICT_TONES,
  campaignState,
  campaignTone,
  evolutionLabel,
  evolutionTone,
  liveRows,
  outcomeMark,
  resultLabel,
  sourceLabel,
  stampLabel,
} from "@/lib/campaigns";
import { runningText } from "@/lib/status";
import { useCampaignsStore } from "@/stores/campaigns";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{ projectId: string; version: string; campaignId: string }>();

const campaigns = useCampaignsStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const pageCrumbs = usePageCrumbs();
const ids = { title: useId(), tests: useId(), executions: useId(), results: useId() };
const bar = useTemplateRef<InstanceType<typeof PageBar>>("bar");

const view = computed(() => campaigns.campaignOf(props.projectId, props.version, props.campaignId));
const report = computed(() => campaigns.reportOf(props.projectId, props.version, props.campaignId));
const projectEnv = computed(() => workbench.activeEnvironment(props.projectId));
const launchLabel = computed(() => `▶ Lancer sur ${projectEnv.value ?? "…"}`);

onMounted(() => {
  guard(() => campaigns.loadCampaign(props.projectId, props.version, props.campaignId));
});

// --- Exécution en cours (6.3-f) -----------------------------------------------------------------

const live = computed(() => {
  const launched = campaigns.liveOf(props.projectId, props.version, props.campaignId);
  const run = workbench.runs[props.projectId];
  if (!launched || !view.value || !run || run.id !== launched.runId || run.finished) return null;
  const rows = liveRows(view.value, run, launched.environment);
  const failed = rows.filter((r) => r.now === "failed").length;
  return {
    runId: run.id,
    environment: launched.environment,
    previous: launched.previous,
    number: (launched.previous ?? 0) + 1,
    rows,
    failed,
    passed: rows.filter((r) => r.now === "passed").length,
    done: rows.filter((r) => r.now === "passed").length + failed,
    waiting: rows.filter((r) => r.waiting !== null).length,
  };
});

// --- Barre --------------------------------------------------------------------------------------

/** Ce que montre la page, et donc sa barre. */
const mode = computed(() => (report.value ? "report" : live.value ? "live" : "campaign"));
const name = computed(() => view.value?.name ?? props.campaignId);
const title = computed(() => {
  if (mode.value === "report") return "Compte rendu";
  if (live.value) return `Exécution ${String(live.value.number)}`;
  return `Campagne ${name.value}`;
});
const crumbs = computed(() => {
  if (mode.value === "report")
    return [
      {
        label: `Campagne ${name.value}`,
        title: `Revenir à la campagne ${name.value}`,
        open: () => {
          campaigns.closeReport(props.projectId, props.version, props.campaignId);
        },
      },
    ];
  if (mode.value === "live") return [{ label: `Campagne ${name.value}` }];
  return [
    pageCrumbs.ofPage(
      `Validation de ${campaigns.validationTitle(props.projectId, props.version)}`,
      { kind: "validation", projectId: props.projectId, version: props.version },
    ),
  ];
});

const status = computed(() => ({
  closed: view.value?.closed ?? false,
  launched: view.value?.results.some((r) => r.last !== null) ?? false,
}));
const reportable = computed(() => (view.value?.executions.length ?? 0) > 0);

const menu = computed<MenuItem[]>(() => {
  if (mode.value !== "campaign") return [];
  return [
    { id: "report", label: "Compte rendu", disabled: !reportable.value },
    status.value.closed ? { id: "reopen", label: "Rouvrir" } : { id: "close", label: "Clôturer" },
    { id: "remove", label: "Supprimer", tone: "danger", separatorBefore: true },
  ];
});

function onMenu(id: string): void {
  if (id === "report") openReport();
  else if (id === "close" || id === "reopen") setClosed(id === "close");
  else
    campaigns.dialog = {
      kind: "deleteCampaign",
      projectId: props.projectId,
      version: props.version,
      id: props.campaignId,
    };
}

function openReport(): void {
  guard(() => campaigns.loadReport(props.projectId, props.version, props.campaignId));
}

function setClosed(closed: boolean): void {
  guard(() => campaigns.edit(props.projectId, props.version, props.campaignId, { closed }));
}

/** Lancement à confirmer sur un environnement protégé, pour cette campagne. */
const confirming = computed(
  () =>
    campaigns.confirm?.projectId === props.projectId &&
    campaigns.confirm.version === props.version &&
    campaigns.confirm.id === props.campaignId,
);

// --- Environnement montré -----------------------------------------------------------------------

const environment = computed({
  get: () => view.value?.environment ?? "",
  set: (chosen: string) => {
    guard(() =>
      campaigns.showEnvironment(props.projectId, props.version, props.campaignId, chosen),
    );
  },
});
const environments = computed(() =>
  (view.value?.results ?? []).map((r) => ({
    id: r.environment,
    label: r.environment,
    count: resultLabel(r, false),
  })),
);

// --- Tests de la campagne -----------------------------------------------------------------------

const editing = ref(false);
const testsLine = computed(() => {
  const v = view.value;
  if (!v) return "";
  const parts = [String(v.tests.length)];
  for (const env of v.environments) {
    const n = v.tests.filter((t) => t.excluded.includes(env)).length;
    if (n > 0) parts.push(`${String(n)} exclu${n > 1 ? "s" : ""} en ${env}`);
  }
  const source = sourceLabel(v.source);
  if (source) parts.push(source);
  return parts.join(" · ");
});
const excludedHere = computed(
  () => view.value?.tests.filter((t) => t.excluded.includes(environment.value)).length ?? 0,
);

function toggleExcluded(path: string, event: Event): void {
  const v = view.value;
  if (!v) return;
  const played = (event.target as HTMLInputElement).checked;
  const current = v.tests.filter((t) => t.excluded.includes(v.environment)).map((t) => t.path);
  const next = played ? current.filter((p) => p !== path) : [...current, path];
  guard(() =>
    campaigns.edit(props.projectId, props.version, props.campaignId, {
      excluded: { environment: v.environment, tests: next },
    }),
  );
}

function dropMissing(path: string): void {
  guard(async () => {
    const current = await campaigns.loadCampaign(props.projectId, props.version, props.campaignId);
    const kept = current.tests.map((t) => t.path).filter((p) => p !== path);
    await campaigns.edit(props.projectId, props.version, props.campaignId, {
      tests: [...kept, ...current.missing.filter((m) => m !== path)],
    });
  });
}

// --- Exécutions et évolution --------------------------------------------------------------------

const showStable = ref(false);
const changed = computed(() =>
  (view.value?.rows ?? []).filter(
    (r) => r.evolution.kind !== "stable" && r.evolution.kind !== "notRun",
  ),
);
const rows = computed(() => (showStable.value ? (view.value?.rows ?? []) : changed.value));
const stableLine = computed(() => {
  const n = (view.value?.rows.length ?? 0) - changed.value.length;
  if (n === 0) return "";
  if (showStable.value) return "Masquer les tests stables";
  const s = n > 1 ? "s" : "";
  return `+ ${String(n)} test${s} stable${s}, toujours réussi${s}`;
});
</script>

<template>
  <section v-if="view" class="page camp" :aria-labelledby="ids.title">
    <PageBar
      ref="bar"
      :title-id="ids.title"
      :title="title"
      :crumbs="crumbs"
      :menu="menu"
      :menu-label="`Actions sur la campagne ${name}`"
      help-label="Aide sur cette exécution"
      @menu="onMenu"
    >
      <template #facts="{ reduced, narrow }">
        <template v-if="report">
          <BarFact
            v-if="!narrow"
            :text="`${report.environment} · ${report.executions} exécution${report.executions > 1 ? 's' : ''}`"
          />
          <StateTag :label="VERDICT_LABELS[report.verdict]" :tone="VERDICT_TONES[report.verdict]" />
        </template>
        <template v-else-if="live">
          <BarFact role="status" tone="running" :text="runningText(live.done, live.rows.length)" />
          <BarFact v-if="live.failed > 0" tone="ko" :text="`${live.failed} en échec`" />
          <BarFact v-else-if="!narrow" text="aucun échec" />
          <BarFact
            v-if="live.waiting > 0"
            role="status"
            tone="running"
            :text="`${live.waiting} en attente d'intervention`"
          />
          <BarFact v-if="live.waiting > 0 && !reduced" text="les autres continuent" />
          <BarFact
            v-if="live.waiting === 0 && !reduced"
            :text="[live.environment, view.versionNumber, ...view.contracts].join(' · ')"
          />
        </template>
        <StateTag v-else :label="campaignState(status)" :tone="campaignTone(status)" />
      </template>
      <template v-if="mode === 'live'" #help>
        <p>
          Une exécution prend le numéro suivant de la campagne ; il devient définitif une fois
          envoyée à l'équipe.
        </p>
      </template>
      <template #main="{ narrow }">
        <BaseButton
          v-if="mode === 'report'"
          variant="primary"
          @click="guard(() => campaigns.exportReport(projectId, version, campaignId))"
          >Exporter en Markdown</BaseButton
        >
        <BaseButton v-else-if="mode === 'live'" @click="guard(() => workbench.cancelRun(projectId))"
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
          :aria-label="narrow ? launchLabel : undefined"
          @click="guard(() => campaigns.launch(projectId, version, campaignId))"
          >{{ narrow ? "▶ Lancer" : launchLabel }}</BaseButton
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

    <div v-else-if="live" class="page__body">
      <OutcomeBar :passed="live.passed" :failed="live.failed" :total="live.rows.length" />
      <CampaignLive
        :rows="live.rows"
        :run-id="live.runId"
        :number="live.number"
        :previous="live.previous"
      />
    </div>

    <div v-else class="page__body">
      <div v-if="confirming" class="page__notice camp__confirm" role="alert">
        <span>{{ projectEnv }} est protégé : la campagne peut modifier ses données.</span>
        <BaseButton @click="campaigns.confirm = null">Annuler</BaseButton>
        <BaseButton variant="danger" @click="guard(() => campaigns.confirmLaunch())">
          Lancer quand même
        </BaseButton>
      </div>

      <dl class="page__facts">
        <div>
          <dt>Tests</dt>
          <dd>
            {{ testsLine }}
            <button
              type="button"
              class="link camp__modify"
              :aria-expanded="editing"
              @click="editing = !editing"
            >
              {{ editing ? "Fermer" : "Modifier" }}
            </button>
          </dd>
        </div>
        <div>
          <dt>Contrats</dt>
          <dd>
            <template v-if="view.contracts.length > 0">
              <span v-for="c in view.contracts" :key="c" class="page__chip">{{ c }}</span>
            </template>
            <template v-else>—</template>
          </dd>
        </div>
      </dl>
      <SegmentedControl
        v-if="environments.length > 1"
        v-model="environment"
        class="camp__environments"
        label="Résultats par environnement"
        :options="environments"
      />

      <section v-if="editing" class="page__card camp__edit" :aria-labelledby="ids.tests">
        <h3 :id="ids.tests" class="page__part">
          Tests joués sur {{ environment }}
          <span v-if="excludedHere > 0" class="page__count"
            >{{ excludedHere }} exclu{{ excludedHere > 1 ? "s" : "" }}</span
          >
          <HelpButton label="Aide sur les tests joués">
            <p>Un test décoché n'est plus joué sur {{ environment }} ; il le reste ailleurs.</p>
          </HelpButton>
        </h3>
        <ul class="camp__checks">
          <li v-for="t in view.tests" :key="t.path">
            <label>
              <input
                type="checkbox"
                :checked="!t.excluded.includes(environment)"
                @change="toggleExcluded(t.path, $event)"
              />
              {{ t.name }}
              <span class="camp__quiet">{{ t.path }}</span>
            </label>
          </li>
          <li v-for="m in view.missing" :key="m" class="camp__missing">
            {{ m }} n'existe plus dans le référentiel.
            <button type="button" class="link" @click="dropMissing(m)">Retirer</button>
          </li>
        </ul>
      </section>

      <p v-if="view.executions.length === 0" class="page__muted">
        Jamais lancée sur {{ environment }}.
      </p>
      <div v-else class="camp__columns" :class="{ 'camp__columns--stacked': bar?.reduced }">
        <section class="camp__part" :aria-labelledby="ids.executions">
          <h3 :id="ids.executions" class="page__part">
            Exécutions <span class="page__count">{{ view.executions.length }}</span>
            <HelpButton label="Aide sur les exécutions">
              <p>
                Chaque exécution est conservée dans le projet et partagée avec l'équipe :
                l'évolution compare la dernière aux précédentes.
              </p>
            </HelpButton>
          </h3>
          <ol class="page__card camp__executions">
            <li v-for="e in view.executions" :key="e.number">
              <span class="camp__execution">
                <strong>Exécution {{ e.number }}</strong>
                <span class="camp__quiet"
                  >{{ stampLabel(e.started) }}{{ e.cancelled ? " · arrêtée" : "" }}</span
                >
                <span
                  class="page__end camp__ratio"
                  :class="e.passed === e.total ? 'camp__tone--success' : 'camp__tone--danger'"
                  >{{ e.passed }}/{{ e.total }}</span
                >
              </span>
              <OutcomeBar :passed="e.passed" :failed="e.total - e.passed" :total="e.total" />
            </li>
          </ol>
        </section>

        <section v-if="view.rows.length > 0" class="camp__part" :aria-labelledby="ids.results">
          <h3 :id="ids.results" class="page__part">
            Résultats par test
            <span class="page__count">ayant changé au moins une fois, puis stables</span>
          </h3>
          <div class="page__card">
            <table
              v-if="rows.length > 0"
              class="page__table camp__table"
              :aria-labelledby="ids.results"
            >
              <thead>
                <tr>
                  <th scope="col">Test</th>
                  <th scope="col">Métier</th>
                  <th v-for="e in view.executions" :key="e.number" scope="col" class="camp__cell">
                    E{{ e.number }}
                  </th>
                  <th scope="col">Évolution</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in rows" :key="r.path">
                  <th scope="row">{{ r.name }}</th>
                  <td>
                    <span v-if="r.version" class="page__chip">{{ r.version }}</span>
                    <template v-else>—</template>
                  </td>
                  <td
                    v-for="(o, i) in r.results"
                    :key="i"
                    class="camp__cell"
                    :class="`camp__cell--${o}`"
                  >
                    <span aria-hidden="true">{{ outcomeMark(o).mark }}</span>
                    <span class="visually-hidden">{{ outcomeMark(o).text }}</span>
                  </td>
                  <td :class="`camp__tone--${evolutionTone(r.evolution)}`">
                    {{ evolutionLabel(r.evolution) }}
                  </td>
                </tr>
              </tbody>
            </table>
            <p v-if="stableLine" class="camp__stable">
              <button
                type="button"
                class="link"
                :aria-expanded="showStable"
                @click="showStable = !showStable"
              >
                {{ stableLine }}
              </button>
            </p>
          </div>
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
.camp__environments {
  align-self: flex-start;
}

.camp__modify {
  margin-left: 0.25rem;
}

.camp__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.camp__edit {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
}

.camp__checks,
.camp__executions {
  margin: 0;
  padding: 0;
  list-style: none;
}

.camp__checks label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--control-sm);
}

.camp__missing {
  color: var(--color-danger);
}

/* Les exécutions, puis leur détail ; à l'étroit, l'un sous l'autre. */
.camp__columns {
  display: grid;
  grid-template-columns: minmax(15rem, 1fr) minmax(0, 3fr);
  gap: 1rem;
  align-items: start;
}

.camp__columns--stacked {
  grid-template-columns: minmax(0, 1fr);
}

.camp__part {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.camp__executions li {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding: 0.625rem 1rem;
}

.camp__executions li + li {
  border-top: 1px solid var(--color-border);
}

.camp__execution {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 0.5rem;
}

.camp__ratio {
  font-family: var(--font-mono);
}

.camp__table .camp__cell {
  width: 3rem;
  text-align: center;
}

td.camp__cell,
.camp__tone--muted {
  color: var(--color-muted);
}

td.camp__cell--passed,
.camp__tone--success {
  color: var(--color-success);
}

td.camp__cell--failed,
.camp__tone--danger {
  color: var(--color-danger);
}

.camp__stable {
  margin: 0;
  padding: 0.375rem 1rem;
}

.camp__table + .camp__stable {
  border-top: 1px solid var(--color-border);
}
</style>
