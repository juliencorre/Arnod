<script setup lang="ts">
/**
 * Pourquoi un test échoue, et ses passages (docs/plan-recette-courte.md, RE5) : l'étape fautive et sa
 * cause, la catégorie, qui se change sur place, l'endpoint, les exigences couvertes, l'anomalie qui le
 * signale. Le même dans la page d'une campagne (6.3-c) et dans les échecs du tableau de bord (6.7-d).
 */
import { computed, useId, watch } from "vue";

import type { MenuItem } from "@/components/ui/menu";
import MenuButton from "@/components/ui/MenuButton.vue";
import { useGuard } from "@/composables/useGuard";
import { STATUS_LABELS } from "@/lib/anomalies";
import { stepLabel, type HistoryLine } from "@/lib/campaignPage";
import { CATEGORIES, CATEGORY_LABELS } from "@/lib/dashboard";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useRequirementsStore } from "@/stores/requirements";
import type { FailureCategory, FailureRow, TestFailure } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  /** Étape fautive et sa cause ; `null` : le test n'est pas en échec. */
  cause: TestFailure | null;
  /** L'échec tel que le cœur l'explique, une fois l'exécution écrite. */
  failure: FailureRow | null;
  /** Exigences que couvre le test. */
  covers: readonly string[];
  /** Passages, le plus récent d'abord. */
  history: readonly HistoryLine[];
  historyTitle: string;
}>();
const emit = defineEmits<{ category: [category: FailureCategory] }>();

const anomalies = useAnomaliesStore();
const requirements = useRequirementsStore();
const guard = useGuard();
const historyId = useId();

const categories = computed<MenuItem[]>(() =>
  CATEGORIES.map((id) => ({
    id,
    label: CATEGORY_LABELS[id],
    radio: true,
    checked: props.failure?.category === id,
  })),
);

// Les titres des exigences viennent du référentiel : il se lit avec la première exigence montrée.
watch(
  () => props.covers.length > 0 && !(props.projectId in requirements.lists),
  (unread) => {
    if (unread) requirements.load(props.projectId).catch(() => undefined);
  },
  { immediate: true },
);
</script>

<template>
  <div class="why">
    <p v-if="cause" class="page__notice page__notice--ko why__cause">
      <strong v-if="cause.step">{{ stepLabel(cause.stepNumber, cause.step) }}</strong>
      {{ " " }}
      <span class="why__text">{{ cause.cause }}</span>
    </p>

    <dl v-if="failure || covers.length > 0" class="page__rows">
      <div v-if="failure">
        <dt>Catégorie</dt>
        <dd class="why__category">
          <MenuButton
            small
            align="start"
            :label="CATEGORY_LABELS[failure.category]"
            :spoken="`${CATEGORY_LABELS[failure.category]} : changer la catégorie`"
            :items="categories"
            @select="emit('category', $event as FailureCategory)"
          />
          {{ " " }}
          <span v-if="failure.recategorized" class="why__quiet">changée</span>
        </dd>
      </div>
      <div v-if="failure?.endpoint">
        <dt>Endpoint</dt>
        <dd class="why__mono">{{ failure.endpoint }}</dd>
      </div>
      <div v-if="covers.length > 0">
        <dt>{{ covers.length > 1 ? "Exigences" : "Exigence" }}</dt>
        <dd class="why__covers">
          <span v-for="id in covers" :key="id">
            <button
              type="button"
              class="link why__mono"
              :title="`Ouvrir ${id}`"
              @click="guard(() => requirements.openRequirement(projectId, id))"
            >
              {{ id }}
            </button>
            {{ requirements.row(projectId, id)?.title }}
          </span>
        </dd>
      </div>
      <div v-if="failure?.anomaly">
        <dt>Anomalie</dt>
        <dd>
          <button
            type="button"
            class="link why__mono"
            :title="`Ouvrir ${failure.anomaly}`"
            @click="guard(() => anomalies.openAnomaly(projectId, failure?.anomaly ?? ''))"
          >
            {{ failure.anomaly }}
          </button>
          {{ failure.anomalyStatus ? ` · ${STATUS_LABELS[failure.anomalyStatus]}` : "" }}
        </dd>
      </div>
    </dl>

    <div v-if="history.length > 0" class="why__passages">
      <h4 :id="historyId" class="page__part">{{ historyTitle }}</h4>
      <ol class="page__card why__history" :aria-labelledby="historyId">
        <li v-for="passage in history" :key="passage.number" class="why__passage">
          <strong class="why__number">E{{ passage.number }}</strong>
          {{ " " }}
          <span class="why__mark" :class="`why__tone--${passage.tone}`">
            <span aria-hidden="true">{{ passage.mark }}</span>
            <span class="visually-hidden">{{ passage.text }}</span>
          </span>
          {{ " " }}
          <span class="why__date">{{ passage.date }}</span>
          {{ " " }}
          <span class="why__reason">{{ passage.cause }}</span>
          {{ " " }}
          <span class="why__duration">{{ passage.duration }}</span>
        </li>
      </ol>
    </div>
  </div>
</template>

<style scoped>
.why {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

/* L'étape, puis ce qu'elle a reçu, l'une sous l'autre. */
.why__cause {
  display: block;
}

.why__cause > strong {
  display: block;
  font-weight: 600;
  color: var(--color-danger);
}

.why__text {
  overflow-wrap: anywhere;
}

.why__text,
.why__mono {
  font-family: var(--font-mono);
}

/* Le bouton est plus haut qu'une ligne de texte : la suivante garde son écart. */
.why__category {
  padding-bottom: 0.25rem;
}

.why__covers {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.why__quiet {
  margin-left: 0.5rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.why__passages {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.why__history {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* À l'étroit, la cause passe sous la date. */
.why__passage {
  display: flex;
  flex-wrap: wrap;
  gap: 0 0.5rem;
  align-items: baseline;
  padding: 0.375rem 0.75rem;
}

.why__passage + .why__passage {
  border-top: 1px solid var(--color-border);
}

.why__number {
  min-width: 2rem;
  font-weight: 600;
}

.why__mark {
  min-width: 1rem;
}

.why__date,
.why__duration {
  color: var(--color-muted);
}

.why__date {
  min-width: 6.5rem;
}

.why__duration {
  margin-left: auto;
}

.why__reason {
  flex: 1 1 10rem;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--color-danger);
}

.why__reason:empty {
  flex-basis: 0;
}

.why__tone--success {
  color: var(--color-success);
}

.why__tone--danger {
  color: var(--color-danger);
}

.why__tone--muted {
  color: var(--color-muted);
}

.why__tone--running {
  color: var(--color-link);
}
</style>
