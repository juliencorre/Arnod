<script setup lang="ts">
/**
 * Validation d'une version métier (6.3-a, V7 lot C1), sous la barre commune : le produit et sa
 * version identifient la validation ; ses campagnes, leur résultat sur chaque environnement du
 * projet, ses critères de sortie, et « Tests réalisés » : la dernière exécution de chaque test sur
 * chaque environnement, toutes campagnes.
 *
 * L'action principale suit l'avancement : « + Campagne », puis « Prononcer la décision… » (6.5-b)
 * dès qu'une exécution est terminée. La décision prise, la commande reste sous « ⋯ ».
 */
import { computed, onMounted, useId, useTemplateRef } from "vue";

import DecisionSummary from "@/components/campaigns/DecisionSummary.vue";
import ExitCriteriaPanel from "@/components/campaigns/ExitCriteriaPanel.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import {
  campaignLine,
  campaignState,
  cellMark,
  dueLabel,
  resultLabel,
  resultPassed,
} from "@/lib/campaigns";
import { DECISION_LABELS, DECISION_TONES, day, latestDecision } from "@/lib/decision";
import { STATE_LABELS, STATE_TONES } from "@/lib/recette";
import { useCampaignsStore } from "@/stores/campaigns";
import { useDecisionsStore } from "@/stores/decisions";

const props = defineProps<{ projectId: string; version: string }>();

const campaigns = useCampaignsStore();
const decisions = useDecisionsStore();
const guard = useGuard();
const ids = { title: useId(), environment: useId(), campaigns: useId(), matrix: useId() };

const view = computed(() => campaigns.validationOf(props.projectId, props.version));
const exit = computed(() => decisions.exitOf(props.projectId, props.version));
const title = computed(() =>
  view.value ? `${view.value.productName} ${view.value.versionNumber}` : "",
);

onMounted(() => {
  guard(() => campaigns.loadValidation(props.projectId, props.version));
  guard(() => decisions.loadExit(props.projectId, props.version));
});

// --- Avancement et actions ----------------------------------------------------------------------

/** Décision rattachée (PV signé) : la validation passe à cette décision (6.5-e). */
const decided = computed(() => {
  const latest = latestDecision(exit.value);
  return latest?.signed ? { decision: latest.decision, date: latest.signed.date } : null;
});

/** Une exécution terminée attend sa décision (6.5-b). */
const toDecide = computed(
  () =>
    exit.value !== null &&
    exit.value.environment !== null &&
    exit.value.execution !== null &&
    latestDecision(exit.value) === null,
);

const bar = useTemplateRef<InstanceType<typeof PageBar>>("bar");
const menu = computed<MenuItem[]>(() => {
  const others: MenuItem[] = toDecide.value
    ? // À l'étroit, la barre ne garde que l'action principale.
      bar.value?.narrow
      ? [{ id: "campaign", label: "+ Campagne" }]
      : []
    : [{ id: "decide", label: "Prononcer la décision…", disabled: !exit.value?.environment }];
  return [
    ...others,
    { id: "remove", label: "Supprimer", tone: "danger", separatorBefore: others.length > 0 },
  ];
});

function onMenu(id: string): void {
  if (id === "campaign") newCampaign();
  else if (id === "decide") decide();
  else
    campaigns.dialog = {
      kind: "deleteValidation",
      projectId: props.projectId,
      version: props.version,
    };
}

function newCampaign(): void {
  campaigns.dialog = {
    kind: "newCampaign",
    projectId: props.projectId,
    version: props.version,
    plan: null,
  };
}

function decide(): void {
  decisions.dialog = { projectId: props.projectId, version: props.version };
}

function chooseEnvironment(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  guard(() =>
    decisions.setExit(
      props.projectId,
      props.version,
      value,
      exit.value?.adjusted
        ? exit.value.results.map((r) => ({ kind: r.kind, threshold: r.threshold }))
        : null,
    ),
  );
}
</script>

<template>
  <section v-if="view" class="page val" :aria-labelledby="ids.title">
    <PageBar
      ref="bar"
      :title-id="ids.title"
      :title="`Validation de ${title}`"
      :crumbs="[{ label: 'Campagnes' }]"
      :menu="menu"
      :menu-label="`Actions sur la validation de ${title}`"
      @menu="onMenu"
    >
      <template #facts="{ narrow }">
        <StateTag
          v-if="decided && !narrow"
          :label="DECISION_LABELS[decided.decision].toLowerCase()"
          :tone="DECISION_TONES[decided.decision]"
        />
        <StateTag
          v-else-if="!narrow"
          :label="STATE_LABELS[view.state]"
          :tone="STATE_TONES[view.state]"
        />
      </template>
      <template #actions="{ narrow }">
        <BaseButton v-if="toDecide && !narrow" @click="newCampaign">+ Campagne</BaseButton>
      </template>
      <template #main>
        <BaseButton v-if="toDecide" variant="primary" @click="decide"
          >Prononcer la décision…</BaseButton
        >
        <BaseButton v-else variant="primary" @click="newCampaign">+ Campagne</BaseButton>
      </template>
    </PageBar>

    <div class="page__body">
      <dl class="page__facts">
        <div>
          <dt>Produit</dt>
          <dd>{{ view.productName }}</dd>
        </div>
        <div>
          <dt>Version métier</dt>
          <dd>
            <span class="page__chip">{{ view.versionNumber }}</span>{{ view.label }}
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
        <div>
          <dt>Échéance</dt>
          <dd>{{ dueLabel(view.due) }}</dd>
        </div>
        <div v-if="decided">
          <dt>Décision</dt>
          <dd>{{ DECISION_LABELS[decided.decision] }} · {{ day(decided.date) }}</dd>
        </div>
        <div v-else-if="exit">
          <dt><label :for="ids.environment">Décision sur</label></dt>
          <dd>
            <select
              :id="ids.environment"
              class="val__env"
              :value="exit.environment ?? ''"
              @change="chooseEnvironment"
            >
              <option v-for="env in exit.environments" :key="env" :value="env">{{ env }}</option>
            </select>
          </dd>
        </div>
      </dl>
      <p v-for="p in view.problems" :key="p" class="page__error" role="alert">{{ p }}</p>

      <DecisionSummary :project-id="projectId" :version="version" />

      <h3 :id="ids.campaigns" class="page__part">
        Campagnes <span class="page__count">{{ view.campaigns.length }}</span>
        <HelpButton label="Aide sur les campagnes">
          <p>Chaque campagne se lance sur l'environnement du projet.</p>
        </HelpButton>
      </h3>
      <p v-if="view.campaigns.length === 0" class="page__muted">Aucune campagne pour l'instant.</p>
      <ul v-else class="val__campaigns" :aria-labelledby="ids.campaigns">
        <li v-for="c in view.campaigns" :key="c.id" class="page__card val__campaign">
          <div class="val__campaign-head">
            <button
              type="button"
              class="val__play"
              :disabled="c.closed"
              :aria-label="`Lancer la campagne ${c.name}`"
              :title="`Lancer la campagne ${c.name} sur l'environnement du projet`"
              @click="guard(() => campaigns.launch(projectId, version, c.id))"
            >
              ▶
            </button>
            <button
              type="button"
              class="link val__name"
              @click="guard(() => campaigns.openCampaign(projectId, version, c.id))"
            >
              {{ c.name }}
            </button>
            <span class="val__quiet">{{ campaignLine(c) }}</span>
            <span class="page__end val__quiet">{{ campaignState(c) }}</span>
          </div>
          <dl class="val__results" :aria-label="`Résultats de ${c.name} par environnement`">
            <div v-for="r in c.results" :key="r.environment">
              <dt>{{ r.environment }}</dt>
              <dd
                class="val__ratio"
                :class="{
                  'val__ratio--ok': resultPassed(r),
                  'val__ratio--ko': r.last !== null && !resultPassed(r),
                }"
              >
                {{ resultLabel(r, r.passed !== r.total) }}
              </dd>
            </div>
          </dl>
        </li>
      </ul>

      <ExitCriteriaPanel
        :project-id="projectId"
        :version="version"
        :version-number="view.versionNumber"
      />

      <template v-if="view.matrix.length > 0">
        <h3 :id="ids.matrix" class="page__part">
          Tests réalisés pour {{ title }} <span class="page__count">{{ view.matrix.length }}</span>
          <HelpButton label="Aide sur les tests réalisés">
            <p>
              La dernière exécution de chaque test sur chaque environnement, toutes campagnes
              confondues.
            </p>
            <p>○ : prévu, pas encore exécuté ; hors : exclu de cet environnement.</p>
          </HelpButton>
        </h3>
        <div class="page__card">
          <table class="page__table val__table" :aria-labelledby="ids.matrix">
            <thead>
              <tr>
                <th scope="col">Test</th>
                <th v-for="env in view.environments" :key="env" scope="col" class="val__cell">
                  {{ env }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in view.matrix" :key="row.path">
                <th scope="row">{{ row.name }}</th>
                <td
                  v-for="(cell, i) in row.cells"
                  :key="i"
                  class="val__cell"
                  :class="`val__cell--${cell}`"
                >
                  <span aria-hidden="true">{{ cellMark(cell).mark }}</span>
                  <span class="visually-hidden">{{ cellMark(cell).text }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.val__env {
  min-height: var(--control-sm);
}

.val__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.val__campaigns {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.val__campaign {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
}

.val__campaign-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
}

.val__play {
  display: grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  font-size: var(--text-small);
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.val__play:hover:not(:disabled) {
  background-color: var(--color-chip);
}

.val__play:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.val__play:disabled {
  color: var(--color-subtle);
  cursor: default;
}

.val__name {
  font-weight: 600;
}

/* Une case par environnement, son nom au-dessus de son résultat. */
.val__results {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: 0.5rem;
  margin: 0;
}

.val__results > div {
  padding: 0.375rem 0.625rem;
  border-radius: var(--radius-md);
  background-color: var(--color-bg);
}

.val__results dt {
  overflow: hidden;
  font-size: var(--text-small);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
}

.val__ratio {
  margin: 0;
  font-family: var(--font-mono);
  color: var(--color-muted);
}

.val__ratio--ok {
  font-weight: 600;
  color: var(--color-success);
}

.val__ratio--ko {
  font-weight: 600;
  color: var(--color-danger);
}

.val__table .val__cell {
  text-align: center;
}

td.val__cell {
  color: var(--color-muted);
}

td.val__cell--passed {
  color: var(--color-success);
}

td.val__cell--failed {
  color: var(--color-danger);
}

td.val__cell--excluded {
  font-size: var(--text-small);
}
</style>
