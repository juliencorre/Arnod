<script setup lang="ts">
/**
 * Encadré « Critères de sortie » d'une validation (6.5-b, V8 lot A, CS2) : calculés par le cœur
 * sur la dernière exécution de l'environnement de décision ; « Ajuster pour cette validation »
 * change un seuil pour elle seule. Après une décision dont le PV signé est rattaché, la
 * décision, le PV et les réserves suivies (6.5-e).
 */
import { computed, ref } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import {
  atLeast,
  CRITERION_LABELS,
  day,
  DECISION_LABELS,
  exitSummary,
  fileName,
  latestDecision,
  missedText,
  thresholdText,
  valueText,
} from "@/lib/decision";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useDecisionsStore } from "@/stores/decisions";
import { STATUS_LABELS } from "@/lib/anomalies";
import type { ExitCriterion } from "@/types/ipc";

const props = defineProps<{ projectId: string; version: string; versionNumber: string }>();

const decisions = useDecisionsStore();
const anomalies = useAnomaliesStore();
const guard = useGuard();
const view = computed(() => decisions.exitOf(props.projectId, props.version));
const latest = computed(() => latestDecision(view.value));
const signed = computed(() => latest.value?.signed ?? null);

/** Seuils en cours d'ajustement (« Ajuster pour cette validation »). */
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

function decide(): void {
  decisions.dialog = { projectId: props.projectId, version: props.version };
}
</script>

<template>
  <section v-if="view" class="exit" aria-labelledby="exit-title">
    <!-- 6.5-e : la décision rattachée, son PV signé et les réserves suivies. -->
    <template v-if="latest && signed">
      <div class="exit__pv">
        <span class="exit__badge" aria-hidden="true">PDF</span>
        <div class="exit__pv-text">
          <strong>PV de recette signé</strong>
          <span class="exit__muted">
            {{ signed.original || fileName(signed.file) }} · rattaché le {{ day(signed.date) }} par
            {{ signed.author }} · réf. {{ latest.reference }}
          </span>
        </div>
        <BaseButton
          variant="link"
          @click="guard(() => decisions.openFile(projectId, version, latest!.number, true))"
        >
          Ouvrir
        </BaseButton>
        <BaseButton
          variant="link"
          @click="guard(() => decisions.openPv(projectId, version, latest!.number))"
        >
          Voir le PV produit
        </BaseButton>
      </div>
      <template v-if="view.reserves.length > 0">
        <h3 class="exit__title">
          Réserves · {{ view.reserves.length }}
          <span class="exit__muted"
            >elles suivent leurs anomalies et les prochaines exécutions</span
          >
        </h3>
        <ul class="exit__reserves">
          <li v-for="(r, i) in view.reserves" :key="i">
            <template v-if="r.anomaly">
              <button
                type="button"
                class="exit__link"
                @click="guard(() => anomalies.openAnomaly(projectId, r.anomaly!))"
              >
                {{ r.anomaly }}
              </button>
              <span>{{ r.text.split(" · ").slice(2).join(" · ") || r.text }}</span>
              <span class="exit__spacer" />
              <span class="exit__status">{{ r.status ? STATUS_LABELS[r.status] : "—" }}</span>
            </template>
            <template v-else>
              <span>{{ r.text }}</span>
              <span class="exit__spacer" />
              <span class="exit__muted">
                à revoir sur l'exécution E{{ (view.execution?.number ?? 0) + 1 }}
              </span>
            </template>
          </li>
        </ul>
      </template>
    </template>

    <p v-else-if="latest" class="exit__waiting" role="status">
      <strong>{{ DECISION_LABELS[latest.decision] }}</strong> · PV {{ latest.reference }} en attente
      de signature
      <BaseButton
        variant="link"
        @click="guard(() => decisions.openPv(projectId, version, latest!.number))"
      >
        Voir le PV
      </BaseButton>
    </p>

    <div class="exit__box">
      <h3 id="exit-title" class="exit__title">
        Critères de sortie
        <span class="exit__muted">
          sur {{ view.environment ?? "—" }} · {{ exitSummary(view) }}
        </span>
      </h3>
      <ul v-if="editing === null" class="exit__list">
        <li
          v-for="r in view.results"
          :key="r.kind"
          class="exit__row"
          :class="r.met ? 'exit__row--ok' : 'exit__row--ko'"
        >
          <span class="exit__mark" aria-hidden="true">{{ r.met ? "✓" : "✗" }}</span>
          <span class="visually-hidden">{{ r.met ? "Atteint :" : "Non atteint :" }}</span>
          <span class="exit__label">{{ CRITERION_LABELS[r.kind] }}</span>
          <span class="exit__muted">{{ thresholdText(r.kind, r.threshold) }}</span>
          <span v-if="r.adjusted" class="exit__adjusted">ajusté pour {{ versionNumber }}</span>
          <span class="exit__spacer" />
          <span class="exit__value">
            {{ valueText(r) }}
            <template v-if="r.anomalies.length > 0">
              ·
              <button
                v-for="a in r.anomalies"
                :key="a"
                type="button"
                class="exit__link"
                @click="guard(() => anomalies.openAnomaly(projectId, a))"
              >
                {{ a }}
              </button>
            </template>
          </span>
        </li>
      </ul>
      <ul v-else class="exit__list" aria-label="Seuils de cette validation">
        <li v-for="(c, i) in editing" :key="c.kind" class="exit__row">
          <span class="exit__label">{{ CRITERION_LABELS[c.kind] }}</span>
          <span class="exit__muted">{{ atLeast(c.kind) ? "au moins" : "au plus" }}</span>
          <input
            class="exit__number"
            type="number"
            min="0"
            :max="atLeast(c.kind) ? 100 : undefined"
            :value="c.threshold"
            :aria-label="`Seuil pour ${versionNumber} : ${CRITERION_LABELS[c.kind]}`"
            @input="setThreshold(i, $event)"
          />
          <span v-if="atLeast(c.kind)" class="exit__muted">%</span>
        </li>
      </ul>
      <div class="exit__foot">
        <template v-if="editing === null">
          <BaseButton variant="link" @click="startAdjust">Ajuster pour cette validation</BaseButton>
          <span class="exit__spacer" />
          <span v-if="!view.allowed.includes('validated')" class="exit__muted">
            « Validée » n'est pas possible : {{ missedText(view) }}.
          </span>
          <BaseButton variant="primary" :disabled="view.environment === null" @click="decide">
            Prononcer la décision…
          </BaseButton>
        </template>
        <template v-else>
          <BaseButton v-if="view.adjusted" variant="link" @click="backToModel">
            Revenir au modèle du projet
          </BaseButton>
          <span class="exit__spacer" />
          <BaseButton @click="editing = null">Annuler</BaseButton>
          <BaseButton variant="primary" @click="saveAdjust">Ajuster</BaseButton>
        </template>
      </div>
    </div>
    <p v-for="p in view.problems" :key="p" class="exit__problem" role="alert">{{ p }}</p>
  </section>
</template>

<style scoped>
.exit {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}

.exit__box {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.exit__title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.75rem;
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.exit__muted {
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.exit__list,
.exit__reserves {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.exit__row,
.exit__reserves li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--control-sm);
}

.exit__mark {
  width: 1rem;
  font-weight: 600;
  text-align: center;
}

.exit__row--ok .exit__mark {
  color: var(--color-success);
}

.exit__row--ko .exit__mark,
.exit__row--ko .exit__value {
  color: var(--color-danger);
}

.exit__adjusted {
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.exit__spacer {
  flex: 1;
}

.exit__value {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.exit__number {
  width: 4.5rem;
  min-height: var(--control-sm);
}

.exit__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding-top: 0.375rem;
  border-top: 1px solid var(--color-border);
}

.exit__link {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-family: var(--font-mono);
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.exit__value .exit__link {
  margin-left: 0.375rem;
}

.exit__link:hover {
  text-decoration: underline;
}

.exit__link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.exit__pv {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.exit__pv-text {
  display: flex;
  flex: 1;
  flex-direction: column;
}

.exit__badge {
  padding: 0.125rem 0.375rem;
  border-radius: var(--radius-sm);
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.exit__status {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.exit__waiting {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  background-color: var(--color-accent-soft);
}

.exit__problem {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-danger);
}
</style>
