<script setup lang="ts">
/**
 * Validation d'une version métier (6.3-a, V7 lot C1) : le produit et sa version identifient la
 * validation ; ses campagnes, leur résultat sur chaque environnement du projet, et « Tests
 * réalisés » : la dernière exécution de chaque test sur chaque environnement, toutes campagnes.
 */
import { computed, onMounted } from "vue";

import ExitCriteriaPanel from "@/components/campaigns/ExitCriteriaPanel.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import {
  campaignLine,
  campaignState,
  cellMark,
  dueLabel,
  resultLabel,
  resultPassed,
} from "@/lib/campaigns";
import { DECISION_LABELS, day, latestDecision } from "@/lib/decision";
import { STATE_LABELS } from "@/lib/recette";
import { useCampaignsStore } from "@/stores/campaigns";
import { useDecisionsStore } from "@/stores/decisions";

const props = defineProps<{ projectId: string; version: string }>();

const campaigns = useCampaignsStore();
const decisions = useDecisionsStore();
const guard = useGuard();
const exit = computed(() => decisions.exitOf(props.projectId, props.version));
/** Décision rattachée (PV signé) : la validation passe à cette décision (6.5-e). */
const decided = computed(() => {
  const d = latestDecision(exit.value);
  return d?.signed ? d : null;
});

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
const view = computed(() => campaigns.validationOf(props.projectId, props.version));
const title = computed(() =>
  view.value ? `${view.value.productName} ${view.value.versionNumber}` : "",
);

onMounted(() => {
  guard(() => campaigns.loadValidation(props.projectId, props.version));
  guard(() => decisions.loadExit(props.projectId, props.version));
});

function newCampaign(): void {
  campaigns.dialog = {
    kind: "newCampaign",
    projectId: props.projectId,
    version: props.version,
    plan: null,
  };
}
</script>

<template>
  <div class="val">
    <p class="val__crumbs">Campagnes / {{ title }}</p>
    <template v-if="view">
      <header class="val__head">
        <span class="val__mark" aria-hidden="true">◆</span>
        <h2 class="val__title">Validation de {{ view.productName }} {{ view.versionNumber }}</h2>
        <span v-if="decided" class="val__state" :class="`val__state--${decided.decision}`">
          {{ DECISION_LABELS[decided.decision].toLowerCase() }}
        </span>
        <span v-else class="val__state" :class="`val__state--${view.state}`">
          {{ STATE_LABELS[view.state] }}
        </span>
        <span class="val__spacer" />
        <BaseButton @click="newCampaign">+ Campagne</BaseButton>
        <BaseButton
          variant="link"
          @click="campaigns.dialog = { kind: 'deleteValidation', projectId, version }"
        >
          Supprimer
        </BaseButton>
      </header>

      <dl class="val__facts">
        <div>
          <dt>Produit</dt>
          <dd>{{ view.productName }}</dd>
        </div>
        <div>
          <dt>Version métier</dt>
          <dd>
            {{ view.versionNumber }}
            <span v-if="view.label" class="val__muted">{{ view.label }}</span>
          </dd>
        </div>
        <div>
          <dt>Contrats</dt>
          <dd>{{ view.contracts.length > 0 ? view.contracts.join(" · ") : "—" }}</dd>
        </div>
        <div>
          <dt>Échéance</dt>
          <dd>{{ dueLabel(view.due) }}</dd>
        </div>
        <div v-if="decided">
          <dt>Décision</dt>
          <dd>{{ DECISION_LABELS[decided.decision] }} · {{ day(decided.signed!.date) }}</dd>
        </div>
        <div v-else-if="exit">
          <dt><label :for="`decision-env-${version}`">Décision sur</label></dt>
          <dd>
            <select
              :id="`decision-env-${version}`"
              class="val__env"
              :value="exit.environment ?? ''"
              @change="chooseEnvironment"
            >
              <option v-for="env in exit.environments" :key="env" :value="env">{{ env }}</option>
            </select>
          </dd>
        </div>
      </dl>

      <h3 class="val__subtitle">
        Campagnes
        <span class="val__muted">chacune se lance sur l'environnement du projet</span>
      </h3>
      <p v-if="view.campaigns.length === 0" class="val__muted">
        Aucune campagne pour l'instant.
        <BaseButton variant="link" @click="newCampaign">+ Campagne</BaseButton>
      </p>
      <ul v-else class="val__campaigns">
        <li v-for="c in view.campaigns" :key="c.id" class="val__campaign">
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
              class="val__name"
              @click="guard(() => campaigns.openCampaign(projectId, version, c.id))"
            >
              {{ c.name }}
            </button>
            <span class="val__muted">{{ campaignLine(c) }}</span>
            <span class="val__spacer" />
            <span class="val__muted">{{ campaignState(c) }}</span>
          </div>
          <ul class="val__results" :aria-label="`Résultats de ${c.name} par environnement`">
            <li v-for="r in c.results" :key="r.environment">
              <span>{{ r.environment }}</span>
              <span
                class="val__ratio"
                :class="{
                  'val__ratio--ok': resultPassed(r),
                  'val__ratio--ko': r.last !== null && !resultPassed(r),
                }"
              >
                {{ resultLabel(r, r.passed !== r.total) }}
              </span>
            </li>
          </ul>
        </li>
      </ul>

      <ExitCriteriaPanel
        :project-id="projectId"
        :version="version"
        :version-number="view.versionNumber"
      />

      <template v-if="view.matrix.length > 0">
        <h3 class="val__subtitle">
          Tests réalisés pour {{ title }}
          <span class="val__muted">
            dernière exécution sur chaque environnement, toutes campagnes · ○ prévu, pas encore
            exécuté · hors = exclu de cet environnement
          </span>
        </h3>
        <table class="val__table" :aria-label="`Tests réalisés pour ${title}`">
          <thead>
            <tr>
              <th scope="col">Test</th>
              <th v-for="env in view.environments" :key="env" scope="col">{{ env }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in view.matrix" :key="row.path">
              <th scope="row" class="val__test">{{ row.name }}</th>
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
      </template>
      <p v-for="p in view.problems" :key="p" class="val__problem" role="alert">{{ p }}</p>
    </template>
  </div>
</template>

<style scoped>
.val {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.val__crumbs,
.val__muted {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.val__head,
.val__campaign-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.val__mark {
  color: var(--color-accent);
}

.val__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.val__state {
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.val__state--inProgress {
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.val__state--withReserves {
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.val__state--refused {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.val__state--validated,
.val__state--delivered {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.val__spacer {
  flex: 1;
}

.val__env {
  min-height: var(--control-sm);
}

.val__facts {
  display: grid;
  grid-template-columns: repeat(5, auto);
  justify-content: start;
  gap: 0.25rem 2rem;
  margin: 0;
}

.val__facts dt {
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.val__facts dd {
  display: flex;
  gap: 0.5rem;
  margin: 0;
}

.val__subtitle {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.75rem;
  margin: 0.5rem 0 0;
  font-size: var(--text-body);
  font-weight: 600;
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
  gap: 0.375rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.val__play {
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  font-size: var(--text-small);
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.val__play:hover:not(:disabled) {
  color: var(--color-text);
  background: var(--tree-hover);
}

.val__play:disabled {
  cursor: default;
}

.val__name {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.val__name:hover {
  text-decoration: underline;
}

.val__play:focus-visible,
.val__name:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.val__results {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1.5rem;
  margin: 0;
  padding: 0 0 0 2rem;
  list-style: none;
  font-size: var(--text-small);
}

.val__results li {
  display: flex;
  gap: 0.5rem;
}

.val__ratio {
  font-family: var(--font-mono);
  color: var(--color-muted);
}

.val__ratio--ok {
  color: var(--color-success);
}

.val__ratio--ko {
  color: var(--color-danger);
}

.val__table {
  width: 100%;
  border-collapse: collapse;
}

.val__table th[scope="col"] {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-align: left;
  text-transform: uppercase;
  color: var(--color-muted);
}

.val__test {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  font-weight: 400;
  text-align: left;
}

.val__cell {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  color: var(--color-muted);
}

.val__cell--passed {
  color: var(--color-success);
}

.val__cell--failed {
  color: var(--color-danger);
}

.val__cell--excluded {
  font-size: var(--text-small);
}

.val__problem {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-danger);
}
</style>
