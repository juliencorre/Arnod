<script setup lang="ts">
/**
 * Le PV produit (6.5-d, V8 lot A, CS4, CS5), sous la barre commune. La CSP n'affiche pas un PDF
 * (Q3) : la page est rendue ici depuis la décision enregistrée, qui garde tout ce que le PDF écrit.
 * L'action principale est ce qui reste à faire : « Rattacher le PV signé… » (6.5-e), avec la marche
 * à suivre à droite. Le fichier s'enregistre ou s'ouvre par « ⋯ ».
 */
import { computed, onMounted, useId, useTemplateRef } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import {
  CRITERION_LABELS,
  DECISION_LABELS,
  DECISION_TONES,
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
const pageCrumbs = usePageCrumbs();
const ids = { title: useId(), signature: useId() };
const root = useTemplateRef<HTMLElement>("root");
const narrow = useNarrow(() => root.value, 44);
const record = computed(() => decisions.recordOf(props.projectId, props.version, props.number));
/** Une décision plus récente a été prononcée : celle-ci ne se signe plus. */
const superseded = computed(() => {
  const all = decisions.exitOf(props.projectId, props.version)?.decisions ?? [];
  return all.some((d) => d.number > props.number);
});

onMounted(() => {
  if (!record.value) guard(() => decisions.loadExit(props.projectId, props.version));
});

const crumbs = computed(() => {
  const r = record.value;
  const name = r ? `${r.productName} ${r.versionNumber}` : props.version;
  return [
    pageCrumbs.ofPage(`Validation de ${name}`, {
      kind: "validation",
      projectId: props.projectId,
      version: props.version,
    }),
  ];
});

/** Où en est la signature ; il reste à faire tant qu'il n'est ni signé, ni remplacé. */
const pending = computed(() => !!record.value && !record.value.signed && !superseded.value);
const signature = computed(() => {
  const signed = record.value?.signed;
  if (signed) return `signé, rattaché le ${day(signed.date)}`;
  return superseded.value ? "remplacé par une décision plus récente" : "en attente de signature";
});

const menu: MenuItem[] = [
  { id: "save", label: "Enregistrer sous…" },
  { id: "open", label: "Ouvrir dans le lecteur PDF" },
];

function onMenu(id: string): void {
  const { projectId, version, number } = props;
  guard(() =>
    id === "save"
      ? decisions.savePv(projectId, version, number)
      : decisions.openFile(projectId, version, number),
  );
}

function obtained(r: ExitCriterionResult): string {
  if (r.value === null) return "non exécuté";
  if (r.kind === "executed") return r.detail;
  return r.kind === "passRate" ? `${String(r.value)} %` : String(r.value);
}
</script>

<template>
  <section ref="root" class="page pv" :aria-labelledby="ids.title">
    <PageBar
      :title-id="ids.title"
      :title="record?.reference ?? 'PV de recette'"
      :hint="record ? fileName(record.file) : undefined"
      :crumbs="crumbs"
      :menu="record ? menu : []"
      menu-label="Actions sur le PV"
      help-label="Aide sur le PV"
      @menu="onMenu"
    >
      <template v-if="record" #facts>
        <StateTag
          :label="DECISION_LABELS[record.decision]"
          :tone="DECISION_TONES[record.decision]"
        />
        <BarFact :text="signature" />
      </template>
      <template #help>
        <p>
          Le PV produit est rangé dans le projet avec la validation. Une nouvelle décision produit
          un nouveau PV ; les précédents restent consultables.
        </p>
      </template>
      <template v-if="record" #main>
        <BaseButton
          v-if="pending"
          variant="primary"
          @click="guard(() => decisions.attach(projectId, version, number))"
          >Rattacher le PV signé…</BaseButton
        >
        <BaseButton
          v-else-if="record.signed"
          @click="guard(() => decisions.openFile(projectId, version, number, true))"
          >Ouvrir le PV signé</BaseButton
        >
      </template>
    </PageBar>

    <div v-if="record" class="page__split" :class="{ 'page__split--stacked': narrow }">
      <div
        class="page__body pv__ground"
        role="region"
        tabindex="0"
        :aria-label="`PV de recette ${record.reference}`"
      >
        <article class="pv__page">
          <p class="pv__kicker">Procès-verbal de recette</p>
          <h3 class="pv__title">{{ versionTitle(record) }}</h3>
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

          <h4 class="pv__subtitle">Critères de sortie</h4>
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
                  <span aria-hidden="true">{{ c.met ? "✓" : "✕" }}</span>
                  <span class="visually-hidden">{{ c.met ? "atteint" : "non atteint" }}</span>
                </td>
              </tr>
            </tbody>
          </table>

          <p class="pv__decision">
            Décision
            <StateTag
              :label="DECISION_LABELS[record.decision].toUpperCase()"
              :tone="DECISION_TONES[record.decision]"
            />
          </p>
          <template v-if="record.reserves.length > 0">
            <h4 class="pv__subtitle">Réserves</h4>
            <ol class="pv__reserves">
              <li v-for="(r, i) in record.reserves" :key="i">{{ r.text }}</li>
            </ol>
          </template>
          <template v-if="record.comment">
            <h4 class="pv__subtitle">Commentaire</h4>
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
      </div>
      <aside v-if="pending" class="page__side" :aria-labelledby="ids.signature">
        <h3 :id="ids.signature" class="page__part">Signature</h3>
        <ol class="pv__steps">
          <li>
            Faites signer le PV hors d'Arnod : imprimé, ou par votre outil de signature
            électronique.
          </li>
          <li>Rattachez le PV signé à la validation.</li>
        </ol>
      </aside>
    </div>
    <p v-else class="page__body page__muted">Ce PV n'existe plus.</p>
  </section>
</template>

<style scoped>
/* La feuille, posée sur un fond plus sombre qu'elle. */
.pv__ground {
  align-items: center;
  background-color: var(--color-chip);
}

.pv__page {
  display: flex;
  flex: 1 1 32rem;
  flex-direction: column;
  gap: 0.625rem;
  box-sizing: border-box;
  width: 100%;
  max-width: 48.5rem;
  padding: 2rem min(2.25rem, 6%);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  color: var(--color-text);
  background-color: var(--color-surface);
}

.pv__kicker {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.pv__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.pv__facts {
  display: grid;
  grid-template-columns: fit-content(8rem) minmax(0, 1fr);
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
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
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
  grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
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
.pv__footer {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
