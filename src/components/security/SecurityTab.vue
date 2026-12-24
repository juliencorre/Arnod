<script setup lang="ts">
/**
 * Page « Sécurité » d'un contrat (docs/plan-v9.md, lot C : SE1, SE2 ; écrans 3.6-a, 3.6-b) :
 * les contrôles tirés du contrat, cochés par nature, lancés dans l'environnement du projet ;
 * puis les résultats (✓ / ✕, gravité, ce qui a été lu), l'échange de chaque contrôle et
 * « Créer une anomalie » d'un constat. Le cœur joue et juge (R6) ; la page affiche. « Exporter » est
 * sous le « ⋯ » de sa barre (docs/plan-meme-barre.md, MB1).
 */
import { computed, onMounted, useId, useTemplateRef, watch } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import BarEnvironment from "@/components/workbench/BarEnvironment.vue";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { formatDuration, formatFinished } from "@/lib/format";
import { MARKS, SEVERITIES } from "@/lib/security";
import { useSecurityStore } from "@/stores/security";
import { useWorkbenchStore } from "@/stores/workbench";
import type { DashboardFormat, SecurityResult } from "@/types/ipc";

const props = defineProps<{ projectId: string; contract: string }>();

const security = useSecurityStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const titleId = useId();

const plan = computed(() => security.planOf(props.projectId, props.contract));
const report = computed(() => security.reportOf(props.projectId, props.contract));
const view = computed(() => security.viewOf(props.projectId, props.contract));
const chosen = computed(() => security.chosenOf(props.projectId, props.contract));
const count = computed(() => security.chosenCount(props.projectId, props.contract));
const busy = computed(() => security.running[`${props.projectId}::${props.contract}`] === true);
const confirming = computed(
  () => security.confirming[`${props.projectId}::${props.contract}`] === true,
);
const error = computed(() => security.errors[`${props.projectId}::${props.contract}`] || null);
const shown = computed(() => security.exchangeOf(props.projectId, props.contract));
/** Les résultats du dernier passage, à la place du choix des contrôles. */
const reported = computed(() => view.value === "report" && report.value !== null);

const bar = useTemplateRef<InstanceType<typeof PageBar>>("bar");
/** À l'étroit, « Choisir les contrôles » passe sous « ⋯ ». */
const narrow = computed(() => bar.value?.narrow ?? false);
const crumbs = usePageCrumbs();
const from = computed(() => [
  crumbs.ofPage(
    security.titleOf(props),
    { kind: "contract", projectId: props.projectId, path: props.contract },
    `Ouvrir le contrat « ${security.titleOf(props)} »`,
  ),
]);

/** « 20 contrôles tirés du contrat », puis « ✕ 2 constats sur 20 contrôles ». */
const fact = computed(() => {
  const r = report.value;
  if (reported.value && r) {
    const findings =
      r.failed === 0
        ? "✓ Aucun constat"
        : `✕ ${String(r.failed)} constat${r.failed > 1 ? "s" : ""}`;
    return {
      text: `${findings} sur ${String(r.total)} contrôles`,
      tone: r.failed === 0 ? ("ok" as const) : ("ko" as const),
      ago: formatFinished(r.at),
    };
  }
  if (!plan.value || plan.value.refused) return null;
  return { text: `${String(plan.value.total)} contrôles tirés du contrat` };
});

const mainLabel = computed(() => {
  if (busy.value) return "Contrôles en cours…";
  if (reported.value) return "Relancer";
  return `Lancer ${String(count.value)} contrôle${count.value > 1 ? "s" : ""}`;
});

const menu = computed<MenuItem[]>(() =>
  reported.value
    ? [
        ...(narrow.value ? [{ id: "choose", label: "Choisir les contrôles" }] : []),
        {
          id: "export",
          label: "Exporter",
          children: [
            { id: "html", label: "HTML" },
            { id: "pdf", label: "PDF" },
          ],
        },
      ]
    : [],
);

const duration = computed(() => (report.value ? formatDuration(report.value.durationMs) : ""));

function load(): void {
  guard(() => security.load(props.projectId, props.contract));
}

onMounted(load);
watch(() => workbench.activeEnvironment(props.projectId), load);

function launch(confirmed = false): void {
  guard(() => security.launch(props.projectId, props.contract, confirmed));
}

function toggle(kind: SecurityResult["kind"], event: Event): void {
  security.toggle(
    props.projectId,
    props.contract,
    kind,
    (event.target as HTMLInputElement).checked,
  );
}

function onMenu(id: string): void {
  if (id === "choose") security.showPlan(props.projectId, props.contract);
  else guard(() => security.exportReport(props.projectId, props.contract, id as DashboardFormat));
}

function anomaly(r: SecurityResult): void {
  guard(() => security.createAnomaly(props.projectId, props.contract, r.kind));
}
</script>

<template>
  <section class="page sec" :aria-labelledby="titleId">
    <PageBar
      ref="bar"
      :title-id="titleId"
      title="Sécurité"
      :crumbs="from"
      :menu="menu"
      menu-label="Actions sur les contrôles de sécurité"
      help-label="Aide sur les contrôles de sécurité"
      @menu="onMenu"
    >
      <template #facts="{ reduced }">
        <BarFact v-if="fact" v-bind="fact" :short="reduced" />
      </template>
      <template #actions="{ reduced }">
        <BarEnvironment :project-id="projectId" :reduced="reduced" />
        <BaseButton v-if="reported && !narrow" @click="security.showPlan(projectId, contract)"
          >Choisir les contrôles</BaseButton
        >
      </template>
      <template #help>
        <p>
          Contrôles de base, sans outil d'attaque : chacun envoie une requête et lit la réponse. Les
          données créées sont supprimées après.
        </p>
        <p>
          Ils s'exécutent sur l'environnement du projet ; s'il est protégé, Arnod demande
          confirmation avant d'envoyer des écritures.
        </p>
      </template>
      <template #main>
        <BaseButton
          v-if="plan && !plan.refused"
          variant="primary"
          :disabled="busy || count === 0"
          @click="launch()"
          >{{ mainLabel }}</BaseButton
        >
      </template>
    </PageBar>

    <div class="page__body">
      <p v-if="error" class="page__error" role="alert">{{ error }}</p>
      <p v-else-if="plan?.refused" class="page__muted">{{ plan.refused }}</p>

      <div
        v-if="confirming"
        class="page__notice sec__confirm"
        role="alertdialog"
        aria-label="Confirmer"
      >
        <span>
          L'environnement <strong>{{ plan?.environment }}</strong> est protégé : des contrôles
          envoient des écritures (les données créées sont supprimées quand le contrat le permet).
        </span>
        <BaseButton @click="security.cancelConfirm(projectId, contract)">Annuler</BaseButton>
        <BaseButton variant="danger" @click="launch(true)">Lancer quand même</BaseButton>
      </div>

      <!-- 3.6-a : contrôles proposés, par nature. -->
      <template v-if="plan && !plan.refused && view === 'plan'">
        <p v-if="plan.protected && !confirming" class="page__notice">
          <span>
            <strong>{{ plan.environment }}</strong> est protégé : Arnod demande confirmation avant
            d'envoyer des écritures.
          </span>
        </p>
        <section class="page__card" aria-labelledby="sec-controles">
          <header class="page__head"><h3 id="sec-controles">Contrôles</h3></header>
          <ul class="sec__list">
            <li v-for="k in plan.kinds" :key="k.kind" class="sec__kind">
              <label class="sec__check">
                <input
                  type="checkbox"
                  :checked="chosen.includes(k.kind)"
                  @change="toggle(k.kind, $event)"
                />
                <span class="sec__kind-text">
                  <span>{{ k.label }}</span>
                  <span class="sec__rule">{{ k.rule }}</span>
                </span>
              </label>
              <span class="sec__count"
                >{{ k.count }} {{ k.count > 1 ? "contrôles" : "contrôle" }}</span
              >
            </li>
          </ul>
        </section>
      </template>

      <!-- 3.6-b : résultats et échange. -->
      <template v-if="reported && report">
        <section class="page__card" aria-labelledby="sec-resultats">
          <header class="page__head">
            <h3 id="sec-resultats">Résultats</h3>
            <span class="page__end">{{ report.environment }} · {{ duration }}</span>
          </header>
          <table class="page__table sec__table">
            <thead class="visually-hidden">
              <tr>
                <th scope="col">Issue</th>
                <th scope="col">Contrôle</th>
                <th scope="col">Cible</th>
                <th scope="col">Lu dans la réponse</th>
                <th scope="col">Gravité</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in report.results" :key="r.kind" class="sec__row">
                <td class="sec__mark" :class="`sec__mark--${r.mark}`">
                  <span aria-hidden="true">{{ MARKS[r.mark].glyph }}</span>
                  <span class="visually-hidden">{{ MARKS[r.mark].text }}</span>
                </td>
                <th scope="row" class="sec__name">{{ r.label }}</th>
                <td class="sec__target">{{ r.target }}</td>
                <td>{{ r.detail }}</td>
                <td class="sec__severity">{{ r.severity ? SEVERITIES[r.severity] : "" }}</td>
                <td class="sec__action">
                  <BaseButton v-if="r.mark === 'failed'" variant="link" @click="anomaly(r)"
                    >Créer une anomalie</BaseButton
                  >
                  <BaseButton
                    v-else-if="r.exchange"
                    variant="link"
                    @click="security.showExchange(projectId, contract, r.kind)"
                    >Voir l'échange</BaseButton
                  >
                </td>
              </tr>
            </tbody>
          </table>
        </section>
        <p v-if="report.cleaned > 0" class="page__muted">
          {{ report.cleaned }}
          {{
            report.cleaned > 1
              ? "ressources créées ont été supprimées"
              : "ressource créée a été supprimée"
          }}
          après les contrôles.
        </p>
        <section v-if="shown?.exchange" class="page__card" aria-label="Échange">
          <header class="page__head">
            <h3>Échange</h3>
            <span class="sec__exchange-title">{{ shown.exchange.title }}</span>
          </header>
          <div class="sec__exchange">
            <pre class="sec__code">{{ shown.exchange.request }}</pre>
            <pre class="sec__code">{{ shown.exchange.response }}</pre>
          </div>
        </section>
      </template>
    </div>
  </section>
</template>

<style scoped>
.sec__rule,
.sec__count {
  margin: 0;
  color: var(--color-muted);
}

.sec__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.sec__kind {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 1rem;
}

.sec__kind + .sec__kind {
  border-top: 1px solid var(--color-border);
}

.sec__check {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.75rem;
  cursor: pointer;
}

.sec__kind-text {
  display: flex;
  flex-direction: column;
}

.sec__rule,
.sec__count {
  font-size: var(--text-small);
}

.sec__mark {
  width: 1.5rem;
  padding-left: 1rem;
  text-align: center;
}

.sec__mark--passed {
  color: var(--color-success);
}

.sec__mark--failed {
  color: var(--color-danger);
}

.sec__mark--error {
  color: var(--color-muted);
}

.sec__target {
  font-family: var(--font-mono);
  font-size: var(--text-small);
  color: var(--color-muted);
  white-space: nowrap;
}

.sec__severity {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.sec__action {
  white-space: nowrap;
}

.sec__exchange-title {
  font-weight: 400;
  color: var(--color-text);
}

.sec__exchange {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
  padding: 0.75rem 1rem;
}

.sec__code {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--text-small);
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
