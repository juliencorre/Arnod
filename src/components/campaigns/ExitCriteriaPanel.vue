<script setup lang="ts">
/**
 * « Critères de sortie » d'une validation (6.5-b, V8 lot A, CS2), calculés par le cœur sur la
 * dernière exécution de l'environnement de décision : ce qui est attendu, ce qui est obtenu.
 * « Ajuster pour cette validation » change un seuil pour elle seule. La décision se prend dans la
 * barre de la page.
 */
import { computed, ref, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import {
  atLeast,
  CRITERION_LABELS,
  exitSummary,
  missedText,
  thresholdText,
  valueText,
} from "@/lib/decision";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useDecisionsStore } from "@/stores/decisions";
import type { ExitCriterion } from "@/types/ipc";

const props = defineProps<{ projectId: string; version: string; versionNumber: string }>();

const decisions = useDecisionsStore();
const anomalies = useAnomaliesStore();
const guard = useGuard();
const titleId = useId();
const view = computed(() => decisions.exitOf(props.projectId, props.version));

/** Seuils en cours d'ajustement, dans l'ordre des critères. */
const editing = ref<ExitCriterion[] | null>(null);

function startAdjust(): void {
  if (!view.value) return;
  editing.value = view.value.results.map((r) => ({ kind: r.kind, threshold: r.threshold }));
}

function setThreshold(index: number, event: Event): void {
  const c = editing.value?.[index];
  if (!c) return;
  const n = Number.parseInt((event.target as HTMLInputElement).value, 10);
  c.threshold = Number.isNaN(n) ? 0 : Math.max(0, atLeast(c.kind) ? Math.min(100, n) : n);
}

function saveAdjust(): void {
  const criteria = editing.value;
  if (!criteria) return;
  guard(async () => {
    const same =
      view.value !== null &&
      JSON.stringify(criteria) === JSON.stringify(view.value.model.map((c) => ({ ...c })));
    await decisions.setExit(props.projectId, props.version, null, same ? null : criteria);
    editing.value = null;
  });
}

function backToModel(): void {
  guard(async () => {
    await decisions.setExit(props.projectId, props.version, null, null);
    editing.value = null;
  });
}
</script>

<template>
  <section v-if="view" class="exit" :aria-labelledby="titleId">
    <h3 :id="titleId" class="page__part">
      Critères de sortie
      <span class="page__count">{{ view.environment ?? "—" }} · {{ exitSummary(view) }}</span>
    </h3>
    <div class="page__card">
      <table class="page__table" :aria-labelledby="titleId">
        <thead class="visually-hidden">
          <tr>
            <th scope="col">Critère</th>
            <th scope="col">Attendu</th>
            <th scope="col">Obtenu</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, index) in view.results" :key="r.kind" :class="{ 'exit__row--ko': !r.met }">
            <th scope="row">
              <span class="exit__mark" aria-hidden="true">{{ r.met ? "✓" : "✕" }}</span>
              <span class="visually-hidden">{{ r.met ? "Atteint :" : "Non atteint :" }}</span>
              {{ CRITERION_LABELS[r.kind] }}
            </th>
            <td class="exit__expected">
              <label v-if="editing" class="exit__threshold">
                {{ atLeast(r.kind) ? "au moins" : "au plus" }}
                <input
                  class="exit__number"
                  type="number"
                  min="0"
                  :max="atLeast(r.kind) ? 100 : undefined"
                  :value="editing[index]?.threshold"
                  :aria-label="`Seuil pour ${versionNumber} : ${CRITERION_LABELS[r.kind]}`"
                  @input="setThreshold(index, $event)"
                />
                <template v-if="atLeast(r.kind)">%</template>
              </label>
              <template v-else>
                {{ thresholdText(r.kind, r.threshold) }}
                <span v-if="r.adjusted" class="exit__adjusted"
                  >ajusté pour {{ versionNumber }}</span
                >
              </template>
            </td>
            <td class="exit__value">
              {{ valueText(r) }}
              <template v-if="r.anomalies.length > 0">
                ·
                <button
                  v-for="a in r.anomalies"
                  :key="a"
                  type="button"
                  class="link exit__anomaly"
                  @click="guard(() => anomalies.openAnomaly(projectId, a))"
                >
                  {{ a }}
                </button>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
      <div class="exit__foot">
        <template v-if="editing === null">
          <button type="button" class="link" @click="startAdjust">
            Ajuster pour cette validation
          </button>
          <span v-if="!view.allowed.includes('validated')" class="exit__quiet">
            « Validée » n'est pas possible : {{ missedText(view) }}.
          </span>
        </template>
        <template v-else>
          <button v-if="view.adjusted" type="button" class="link" @click="backToModel">
            Revenir au modèle du projet
          </button>
          <span class="page__end exit__actions">
            <BaseButton @click="editing = null">Annuler</BaseButton>
            <BaseButton @click="saveAdjust">Ajuster</BaseButton>
          </span>
        </template>
      </div>
    </div>
    <p v-for="p in view.problems" :key="p" class="page__error" role="alert">{{ p }}</p>
  </section>
</template>

<style scoped>
.exit {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.exit__mark {
  display: inline-block;
  width: 1.25rem;
  font-weight: 600;
  color: var(--color-success);
}

.exit__row--ko .exit__mark,
.exit__row--ko .exit__value {
  color: var(--color-danger);
}

.exit__expected,
.exit__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.exit__threshold {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}

.exit__number {
  width: 4.5rem;
  min-height: var(--control-sm);
}

.exit__adjusted {
  display: inline-block;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.exit__value,
.exit__anomaly {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.exit__anomaly + .exit__anomaly {
  margin-left: 0.5rem;
}

.exit__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.75rem;
  min-height: var(--control-lg);
  padding: 0.25rem 1rem;
  border-top: 1px solid var(--color-border);
}

.exit__actions {
  display: flex;
  gap: 0.5rem;
}
</style>
