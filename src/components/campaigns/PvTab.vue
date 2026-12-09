<script setup lang="ts">
/**
 * Le PV produit (6.5-d, V8 lot A, CS4, CS5). La CSP n'affiche pas un PDF (Q3) : la page est
 * rendue ici depuis la décision enregistrée, qui garde tout ce que le PDF écrit. « Ouvrir dans le
 * lecteur PDF » ouvre le fichier ; « Rattacher le PV signé… » le copie à côté (6.5-e).
 */
import { computed, onMounted } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import {
  CRITERION_LABELS,
  DECISION_LABELS,
  day,
  fileName,
  fullStamp,
  thresholdText,
  versionTitle,
} from "@/lib/decision";
import { useDecisionsStore } from "@/stores/decisions";
import type { ExitCriterionResult } from "@/types/ipc";

const props = defineProps<{ projectId: string; version: string; number: number }>();

const decisions = useDecisionsStore();
const guard = useGuard();
const record = computed(() => decisions.recordOf(props.projectId, props.version, props.number));
/** Une décision plus récente a été prononcée : celle-ci ne se signe plus. */
const superseded = computed(() => {
  const all = decisions.exitOf(props.projectId, props.version)?.decisions ?? [];
  return all.some((d) => d.number > props.number);
});

onMounted(() => {
  if (!record.value) guard(() => decisions.loadExit(props.projectId, props.version));
});

function obtained(r: ExitCriterionResult): string {
  if (r.value === null) return "non exécuté";
  if (r.kind === "executed") return r.detail;
  return r.kind === "passRate" ? `${String(r.value)} %` : String(r.value);
}
</script>

<template>
  <div class="pv">
    <template v-if="record">
      <div class="pv__bar">
        <span class="pv__badge" aria-hidden="true">PDF</span>
        <span class="pv__file">{{ fileName(record.file) }}</span>
        <span class="pv__spacer" />
        <BaseButton
          variant="link"
          @click="guard(() => decisions.savePv(projectId, version, number))"
        >
          Enregistrer sous…
        </BaseButton>
        <BaseButton
          variant="link"
          @click="guard(() => decisions.openFile(projectId, version, number))"
        >
          Ouvrir dans le lecteur PDF
        </BaseButton>
      </div>
      <div class="pv__body">
        <article class="pv__page" :aria-label="`PV de recette ${record.reference}`">
          <p class="pv__kicker">Procès-verbal de recette</p>
          <h2 class="pv__title">{{ versionTitle(record) }}</h2>
          <dl class="pv__facts">
            <dt>Projet</dt>
            <dd>{{ record.project }}</dd>
            <dt>Environnement</dt>
            <dd>{{ record.environment }}</dd>
            <dt>Exécution</dt>
            <dd>
              {{
                record.execution
                  ? `E${record.execution.number} · ${fullStamp(record.execution.started)}`
                  : "aucune exécution terminée"
              }}
            </dd>
            <dt>Contrats</dt>
            <dd>{{ record.contracts.length > 0 ? record.contracts.join(", ") : "—" }}</dd>
            <dt>Résultats</dt>
            <dd v-if="record.execution">
              campagne {{ record.execution.campaign }} : {{ record.execution.played }} tests,
              {{ record.execution.passed }} réussis,
              {{ record.execution.played - record.execution.passed }} en échec
            </dd>
            <dd v-else>—</dd>
          </dl>

          <h3 class="pv__subtitle">Critères de sortie</h3>
          <table class="pv__table">
            <thead>
              <tr>
                <th scope="col">Critère</th>
                <th scope="col">Seuil</th>
                <th scope="col">Obtenu</th>
                <th scope="col"><span class="visually-hidden">Atteint</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in record.criteria" :key="c.kind">
                <th scope="row">{{ CRITERION_LABELS[c.kind] }}</th>
                <td>{{ thresholdText(c.kind, c.threshold) }}{{ c.adjusted ? " (ajusté)" : "" }}</td>
                <td class="pv__strong">{{ obtained(c) }}</td>
                <td :class="c.met ? 'pv__ok' : 'pv__ko'">
                  <span aria-hidden="true">{{ c.met ? "✓" : "✗" }}</span>
                  <span class="visually-hidden">{{ c.met ? "atteint" : "non atteint" }}</span>
                </td>
              </tr>
            </tbody>
          </table>

          <p class="pv__decision">
            Décision
            <strong class="pv__verdict" :class="`pv__verdict--${record.decision}`">
              {{ DECISION_LABELS[record.decision].toUpperCase() }}
            </strong>
          </p>
          <template v-if="record.reserves.length > 0">
            <h3 class="pv__subtitle">Réserves</h3>
            <ol class="pv__reserves">
              <li v-for="(r, i) in record.reserves" :key="i">{{ r.text }}</li>
            </ol>
          </template>
          <template v-if="record.comment">
            <h3 class="pv__subtitle">Commentaire</h3>
            <p class="pv__comment">{{ record.comment }}</p>
          </template>
          <div class="pv__signatures">
            <div v-for="who in ['Responsable de recette', 'Représentant métier']" :key="who">
              <strong>{{ who }}</strong>
              <span>Nom :</span>
              <span>Date et signature :</span>
            </div>
          </div>
          <p class="pv__footer">
            Produit par Arnod le {{ fullStamp(record.date).replace(" ", " à ") }} · réf.
            {{ record.reference }} · page 1 / 1
          </p>
        </article>

        <aside class="pv__side" aria-label="Signature du PV">
          <p class="pv__kicker">
            PV de recette · {{ record.productName }} {{ record.versionNumber }}
          </p>
          <p class="pv__state">
            {{ DECISION_LABELS[record.decision] }} ·
            {{
              record.signed
                ? `signé, rattaché le ${day(record.signed.date)}`
                : superseded
                  ? "remplacé par une décision plus récente"
                  : "en attente de signature"
            }}
          </p>
          <template v-if="!record.signed && !superseded">
            <ol class="pv__steps">
              <li>
                Faites signer le PV hors d'Arnod : imprimé, ou par votre outil de signature
                électronique.
              </li>
              <li>Rattachez le PV signé à la validation.</li>
            </ol>
            <BaseButton
              variant="primary"
              @click="guard(() => decisions.attach(projectId, version, number))"
            >
              Rattacher le PV signé…
            </BaseButton>
          </template>
          <BaseButton
            v-else-if="record.signed"
            @click="guard(() => decisions.openFile(projectId, version, number, true))"
          >
            Ouvrir le PV signé
          </BaseButton>
          <p class="pv__muted">
            Le PV produit est rangé dans le projet avec la validation. Une nouvelle décision produit
            un nouveau PV ; les précédents restent consultables.
          </p>
        </aside>
      </div>
    </template>
    <p v-else class="pv__muted">Ce PV n'existe plus.</p>
  </div>
</template>

<style scoped>
.pv {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  overflow: auto;
}

.pv__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 0.375rem 1rem;
  border-bottom: 1px solid var(--color-border);
}

.pv__badge {
  padding: 0.125rem 0.375rem;
  border-radius: var(--radius-sm);
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.pv__file {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.pv__spacer {
  flex: 1;
}

.pv__body {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 1.25rem;
  padding: 1rem 1.25rem;
  background-color: var(--color-bg);
}

.pv__page {
  display: flex;
  flex: 1 1 32rem;
  flex-direction: column;
  gap: 0.625rem;
  max-width: 44rem;
  padding: 2rem 2.25rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  color: var(--color-text);
  background-color: var(--color-surface);
}

.pv__kicker {
  margin: 0;
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.pv__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.pv__facts {
  display: grid;
  grid-template-columns: 8rem 1fr;
  gap: 0.25rem 1rem;
  margin: 0;
}

.pv__facts dt {
  color: var(--color-muted);
}

.pv__facts dd {
  margin: 0;
  font-weight: 600;
}

.pv__subtitle {
  margin: 0.5rem 0 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.pv__table {
  width: 100%;
  border-collapse: collapse;
}

.pv__table th,
.pv__table td {
  padding: 0.25rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  font-weight: 400;
  text-align: left;
}

.pv__table th[scope="col"] {
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.pv__strong {
  font-weight: 600;
}

.pv__ok {
  color: var(--color-success);
}

.pv__ko {
  color: var(--color-danger);
}

.pv__decision {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  margin: 0.5rem 0 0;
  font-weight: 600;
}

.pv__verdict {
  padding: 0.125rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
}

.pv__verdict--withReserves {
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.pv__verdict--refused {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.pv__verdict--validated {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.pv__reserves,
.pv__steps {
  margin: 0;
  padding-left: 1.25rem;
}

.pv__comment {
  margin: 0;
}

.pv__signatures {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
  margin-top: 0.75rem;
}

.pv__signatures div {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-height: 5rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.pv__signatures span,
.pv__footer,
.pv__muted {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.pv__side {
  display: flex;
  flex: 0 1 18rem;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.625rem;
}

.pv__state {
  margin: 0;
  font-weight: 600;
}
</style>
