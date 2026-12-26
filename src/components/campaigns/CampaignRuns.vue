<script setup lang="ts">
/**
 * La suite des exécutions d'une campagne sur un environnement (docs/plan-recette-courte.md, RE4, RE7) :
 * où en sont ses tests, puis une ligne par exécution, la dernière d'abord (6.3-c bis) ; pendant une
 * exécution, son avancement comparé à la précédente (6.3-f).
 */
import { computed, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import OutcomeBar from "@/components/ui/OutcomeBar.vue";
import PageBar from "@/components/ui/PageBar.vue";
import { liveCards, liveCounts, overviewCards, type LiveCampaign } from "@/lib/campaignPage";
import { stampLabel } from "@/lib/campaigns";
import type { CampaignView } from "@/types/ipc";

const props = defineProps<{
  view: CampaignView;
  /** L'exécution en cours sur cet environnement. */
  live: LiveCampaign | null;
  /** Le compte rendu se demande ici : il n'est pas déjà l'action principale de la page. */
  reportable: boolean;
}>();
const emit = defineEmits<{ report: [] }>();

const titleId = useId();
const title = computed(() =>
  props.live
    ? `Exécution ${String(props.live.number)} sur ${props.live.environment}`
    : `Exécutions sur ${props.view.environment}`,
);
const cards = computed(() => (props.live ? liveCards(props.live) : overviewCards(props.view.rows)));
const counts = computed(() => (props.live ? liveCounts(props.live) : null));
const latestFirst = computed(() => [...props.view.executions].reverse());
</script>

<template>
  <section class="page" :aria-labelledby="titleId">
    <PageBar
      heading="h3"
      :title-id="titleId"
      :title="title"
      :help-label="live ? 'Aide sur cette exécution' : 'Aide sur les exécutions'"
    >
      <template #facts>
        <span v-if="live && live.previous !== null" class="page__muted"
          >comparée à E{{ live.previous }}</span
        >
      </template>
      <template #actions>
        <BaseButton v-if="reportable && !live && latestFirst.length > 0" @click="emit('report')"
          >Compte rendu</BaseButton
        >
      </template>
      <template #help>
        <p v-if="live">
          Une exécution prend le numéro suivant de la campagne ; il devient définitif une fois
          envoyée à l'équipe.
        </p>
        <p v-else>
          Chaque exécution est conservée dans le projet et partagée avec l'équipe : l'évolution
          compare la dernière aux précédentes.
        </p>
      </template>
    </PageBar>

    <div class="page__body">
      <OutcomeBar
        v-if="live && counts"
        :passed="counts.passed"
        :failed="counts.failed"
        :total="live.rows.length"
      />
      <p v-else-if="latestFirst.length === 0" class="page__muted">
        Jamais lancée sur {{ view.environment }}.
      </p>
      <ul v-if="live || latestFirst.length > 0" class="runs__cards">
        <li v-for="card in cards" :key="card.title" class="runs__card">
          <strong class="runs__count" :class="`runs__tone--${card.tone}`">{{ card.title }}</strong>
          {{ " " }}
          <span class="runs__names">{{ card.text }}</span>
        </li>
      </ul>
      <ol
        v-if="!live && latestFirst.length > 0"
        class="page__card runs__list"
        aria-label="Exécutions"
      >
        <li v-for="execution in latestFirst" :key="execution.number" class="runs__execution">
          <strong class="runs__number">Exécution {{ execution.number }}</strong>
          {{ " " }}
          <span class="page__muted runs__date"
            >{{ stampLabel(execution.started) }}{{ execution.cancelled ? " · arrêtée" : "" }}</span
          >
          {{ " " }}
          <OutcomeBar
            class="runs__bar"
            :passed="execution.passed"
            :failed="execution.total - execution.passed"
            :total="execution.total"
          />
          <span
            class="runs__ratio"
            :class="
              execution.passed === execution.total ? 'runs__tone--success' : 'runs__tone--danger'
            "
            >{{ execution.passed }}/{{ execution.total }}</span
          >
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.runs__cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: 0.625rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.runs__card {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  padding: 0.75rem 0.875rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-bg);
}

.runs__count {
  font-size: var(--text-body-large);
  font-weight: 600;
}

.runs__names {
  font-size: var(--text-small);
  overflow-wrap: anywhere;
  color: var(--color-muted);
}

.runs__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.runs__execution {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  align-items: center;
  min-height: var(--control-lg);
  padding: 0.25rem 0.75rem;
}

.runs__execution + .runs__execution {
  border-top: 1px solid var(--color-border);
}

.runs__number {
  min-width: 5.25rem;
  font-weight: 600;
}

.runs__date {
  min-width: 5.5rem;
}

.runs__bar {
  flex: 1 1 6rem;
}

.runs__ratio {
  min-width: 2.5rem;
  font-weight: 600;
  text-align: right;
}

.runs__tone--success {
  color: var(--color-success);
}

.runs__tone--danger {
  color: var(--color-danger);
}

.runs__tone--muted {
  color: var(--color-muted);
}
</style>
