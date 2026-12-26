<script setup lang="ts">
/**
 * Décision d'une validation : son PV tant qu'il attend une signature, puis (6.5-e) le PV signé et
 * ses réserves, qui suivent leurs anomalies et les prochaines exécutions. Rien avant une décision.
 */
import { computed, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import { useGuard } from "@/composables/useGuard";
import { STATUS_LABELS } from "@/lib/anomalies";
import { day, DECISION_LABELS, fileName, latestDecision } from "@/lib/decision";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useDecisionsStore } from "@/stores/decisions";

const props = defineProps<{ projectId: string; version: string }>();

const decisions = useDecisionsStore();
const anomalies = useAnomaliesStore();
const guard = useGuard();
const reservesId = useId();

const view = computed(() => decisions.exitOf(props.projectId, props.version));
const latest = computed(() => latestDecision(view.value));
const signed = computed(() => latest.value?.signed ?? null);
const nextExecution = computed(() => (view.value?.execution?.number ?? 0) + 1);

function openProduced(): void {
  const number = latest.value?.number;
  if (number === undefined) return;
  guard(() => decisions.openPv(props.projectId, props.version, number));
}

function openSigned(): void {
  const number = latest.value?.number;
  if (number === undefined) return;
  guard(() => decisions.openFile(props.projectId, props.version, number, true));
}
</script>

<template>
  <template v-if="view && latest && signed">
    <div class="page__card decided">
      <span class="decided__badge" aria-hidden="true">PDF</span>
      <div class="decided__text">
        <strong>PV de recette signé</strong>
        <span class="decided__quiet">
          {{ signed.original || fileName(signed.file) }} · rattaché le {{ day(signed.date) }} par
          {{ signed.author }} · réf. {{ latest.reference }}
        </span>
      </div>
      <button type="button" class="link" @click="openSigned">Ouvrir</button>
      <button type="button" class="link" @click="openProduced">Voir le PV produit</button>
    </div>
    <template v-if="view.reserves.length > 0">
      <h3 :id="reservesId" class="page__part">
        Réserves <span class="page__count">{{ view.reserves.length }}</span>
        <HelpButton label="Aide sur les réserves">
          <p>Elles suivent leurs anomalies et les prochaines exécutions.</p>
        </HelpButton>
      </h3>
      <ul class="page__card decided__reserves" :aria-labelledby="reservesId">
        <li v-for="(r, i) in view.reserves" :key="i">
          <template v-if="r.anomaly">
            <button
              type="button"
              class="link decided__anomaly"
              @click="guard(() => anomalies.openAnomaly(projectId, r.anomaly ?? ''))"
            >
              {{ r.anomaly }}
            </button>
            <span>{{ r.text.split(" · ").slice(2).join(" · ") || r.text }}</span>
            <span class="page__end decided__quiet">{{
              r.status ? STATUS_LABELS[r.status] : "—"
            }}</span>
          </template>
          <template v-else>
            <span>{{ r.text }}</span>
            <span class="page__end decided__quiet"
              >à revoir sur l'exécution E{{ nextExecution }}</span
            >
          </template>
        </li>
      </ul>
    </template>
  </template>

  <div v-else-if="latest" class="page__notice" role="status">
    <span>
      <strong>{{ DECISION_LABELS[latest.decision] }}</strong> · PV {{ latest.reference }} en attente
      de signature
    </span>
    <BaseButton @click="openProduced">Voir le PV</BaseButton>
  </div>
</template>

<style scoped>
.decided {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.625rem 1rem;
}

.decided__text {
  display: flex;
  flex: 1 1 16rem;
  flex-direction: column;
}

.decided__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.decided__badge {
  padding: 0.125rem 0.375rem;
  border-radius: var(--radius-sm);
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.decided__reserves {
  margin: 0;
  padding: 0;
  list-style: none;
}

.decided__reserves li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
  min-height: var(--control-lg);
  padding: 0 1rem;
}

.decided__reserves li + li {
  border-top: 1px solid var(--color-border);
}

.decided__anomaly {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}
</style>
