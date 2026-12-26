<script setup lang="ts">
/**
 * Compte rendu d'une campagne sur un environnement (6.3-d), généré depuis ses exécutions : ce qui
 * reste en échec, ce qui a été corrigé, et la conclusion de l'équipe, enregistrée en quittant le
 * champ. À côté, où en est la validation sur les autres environnements.
 */
import { onBeforeUnmount, ref, useId, watch } from "vue";

import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import {
  VERDICT_LABELS,
  VERDICT_TONES,
  dayLabel,
  resultLabel,
  resultPassed,
  stampLabel,
} from "@/lib/campaigns";
import { countLabel } from "@/lib/format";
import { useCampaignsStore } from "@/stores/campaigns";
import type { CampaignReport } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  version: string;
  campaignId: string;
  report: CampaignReport;
}>();

const campaigns = useCampaignsStore();
const guard = useGuard();
const ids = { conclusion: useId(), remaining: useId(), results: useId() };

const conclusion = ref("");
watch(
  () => props.report.conclusion,
  (text) => {
    conclusion.value = text;
  },
  { immediate: true },
);

function saveConclusion(): void {
  if (conclusion.value.trim() === props.report.conclusion) return;
  guard(() =>
    campaigns.saveConclusion(props.projectId, props.version, props.campaignId, conclusion.value),
  );
}

// Un champ qui disparaît ne dit pas qu'on le quitte : ce qu'il contient est enregistré (R7).
onBeforeUnmount(saveConclusion);
</script>

<template>
  <div class="page__body report">
    <article class="page__card report__sheet" aria-label="Compte rendu de la campagne">
      <header class="report__head">
        <h3 class="report__title">
          {{ report.productName }} {{ report.versionNumber }} · {{ report.campaign }} —
          {{ report.environment }}
        </h3>
        <StateTag :label="VERDICT_LABELS[report.verdict]" :tone="VERDICT_TONES[report.verdict]" />
      </header>
      <p class="report__quiet">
        {{ report.contracts.join(" · ") || "Sans contrat" }} ·
        {{ countLabel(report.tests, "test", "tests") }}
        <template v-if="report.from && report.to">
          · du {{ dayLabel(report.from) }} au {{ dayLabel(report.to) }}
        </template>
        · {{ countLabel(report.executions, "exécution", "exécutions") }}
      </p>
      <ul class="report__figures">
        <li>
          <strong>{{ report.tests }}</strong> test{{ report.tests > 1 ? "s" : "" }} de la campagne
        </li>
        <li>
          <strong>{{ report.passed }}</strong> réussi{{ report.passed > 1 ? "s" : "" }} à la
          dernière exécution
        </li>
        <li :class="{ 'report__figure--ko': report.remaining.length > 0 }">
          <strong>{{ report.remaining.length }}</strong> en échec
        </li>
        <li>
          <strong>{{ report.fixed.length }}</strong> corrigé{{ report.fixed.length > 1 ? "s" : "" }}
          pendant la campagne
        </li>
      </ul>
      <template v-if="report.remaining.length > 0">
        <h4 :id="ids.remaining" class="page__part">Tests en échec</h4>
        <div class="page__card">
          <table class="page__table" :aria-labelledby="ids.remaining">
            <thead>
              <tr>
                <th scope="col">Test</th>
                <th scope="col">Métier</th>
                <th scope="col">Depuis</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in report.remaining" :key="r.path">
                <th scope="row">{{ r.name }}</th>
                <td>
                  <span v-if="r.version" class="page__chip">{{ r.version }}</span>
                  <template v-else>—</template>
                </td>
                <td class="report__ko">{{ r.since }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <template v-if="report.fixed.length > 0">
        <h4 class="page__part">Corrigés pendant la campagne</h4>
        <p class="report__fixed">
          <span v-for="f in report.fixed" :key="f.path">✓ {{ f.name }} (E{{ f.since }})</span>
        </p>
      </template>
      <label :for="ids.conclusion" class="page__part">Conclusion</label>
      <textarea
        :id="ids.conclusion"
        v-model="conclusion"
        class="report__conclusion"
        rows="3"
        placeholder="Ce que l'équipe retient de cette campagne"
        @blur="saveConclusion"
      />
      <p class="report__quiet">
        Généré par Arnod le {{ stampLabel(report.generated) }} · chiffres issus des exécutions
        enregistrées
      </p>
    </article>

    <aside class="report__aside" :aria-labelledby="ids.results">
      <h3 :id="ids.results" class="page__part">
        Validation de {{ report.productName }} {{ report.versionNumber }}
      </h3>
      <ul class="page__card report__envs">
        <li v-for="r in report.results" :key="r.environment">
          <span>{{ r.environment }}</span>
          <span
            class="report__ratio"
            :class="{
              report__ok: resultPassed(r),
              report__ko: r.last !== null && !resultPassed(r),
            }"
            >{{ resultLabel(r, false) }}</span
          >
        </li>
      </ul>
    </aside>
  </div>
</template>

<style scoped>
/* La feuille, puis la validation à côté ; à l'étroit, dessous. */
.report {
  flex-flow: row wrap;
  align-items: flex-start;
  align-content: flex-start;
  gap: 1rem 1.5rem;
}

.report__sheet {
  display: flex;
  flex: 1 1 28rem;
  flex-direction: column;
  gap: 0.75rem;
  max-width: 48rem;
  padding: 1.25rem 1.5rem;
}

.report__sheet > * {
  flex: none;
}

.report__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.75rem;
}

.report__title {
  flex: 1 1 16rem;
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.report__quiet {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.report__figures {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.report__figures li {
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  background-color: var(--color-bg);
}

.report__figures strong {
  display: block;
  font-size: var(--text-title);
  font-weight: 600;
  color: var(--color-text);
}

.report__figure--ko strong,
.report__ko {
  color: var(--color-danger);
}

.report__ok,
.report__fixed {
  color: var(--color-success);
}

.report__fixed {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  margin: 0;
}

.report__conclusion {
  box-sizing: border-box;
  width: 100%;
  resize: vertical;
}

.report__aside {
  display: flex;
  flex: 0 1 16rem;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 14rem;
}

.report__envs {
  margin: 0;
  padding: 0;
  list-style: none;
}

.report__envs li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  min-height: var(--control-md);
  padding: 0 1rem;
}

.report__envs li + li {
  border-top: 1px solid var(--color-border);
}

.report__ratio {
  font-family: var(--font-mono);
}

.report__ratio:not(.report__ok, .report__ko) {
  color: var(--color-muted);
}
</style>
