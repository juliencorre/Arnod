<script setup lang="ts">
/**
 * Onglet « Sécurité » d'un contrat (docs/plan-v9.md, lot C : SE1, SE2 ; écrans 3.6-a, 3.6-b) :
 * les contrôles tirés du contrat, cochés par nature, lancés dans l'environnement du projet ;
 * puis les résultats (✓ / ✕, gravité, ce qui a été lu), l'échange de chaque contrôle et
 * « Créer une anomalie » d'un constat. Le cœur joue et juge (R6) ; l'onglet affiche.
 */
import { computed, onMounted, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import { formatFinished } from "@/lib/format";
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
const title = computed(() => security.titleOf(props));

const exportItems: MenuItem[] = [
  { id: "html", label: "HTML" },
  { id: "pdf", label: "PDF" },
];

const summary = computed(() => {
  const r = report.value;
  if (!r) return "";
  const findings = r.failed === 1 ? "1 constat" : `${String(r.failed)} constats`;
  return `${findings} sur ${String(r.total)} contrôles · ${formatFinished(r.at)}`;
});

const duration = computed(() => {
  const r = report.value;
  return r ? `${(r.durationMs / 1000).toFixed(1).replace(".", ",")} s` : "";
});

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

function exportAs(id: string): void {
  guard(() => security.exportReport(props.projectId, props.contract, id as DashboardFormat));
}

function anomaly(r: SecurityResult): void {
  guard(() => security.createAnomaly(props.projectId, props.contract, r.kind));
}
</script>

<template>
  <section class="sec" :aria-labelledby="titleId">
    <header class="sec__head">
      <h2 :id="titleId" class="sec__title">Sécurité · {{ title }}</h2>
      <span v-if="view === 'report' && report" class="sec__muted">{{ summary }}</span>
      <span v-else-if="plan && !plan.refused" class="sec__muted"
        >{{ plan.total }} contrôles tirés du contrat</span
      >
      <span class="sec__spacer" />
      <template v-if="view === 'report' && report">
        <BaseButton @click="security.showPlan(projectId, contract)"
          >Choisir les contrôles</BaseButton
        >
        <BaseButton :disabled="busy || count === 0" @click="launch()">{{
          busy ? "Contrôles en cours…" : "Relancer"
        }}</BaseButton>
        <BaseMenu
          :items="exportItems"
          label="Exporter les contrôles de sécurité"
          align="end"
          @select="exportAs"
        >
          <template #trigger="{ attrs }">
            <button type="button" class="sec__export" v-bind="attrs">
              Exporter <span aria-hidden="true">▾</span>
            </button>
          </template>
        </BaseMenu>
      </template>
      <BaseButton
        v-else-if="plan && !plan.refused"
        variant="primary"
        :disabled="busy || count === 0"
        @click="launch()"
      >
        {{ busy ? "Contrôles en cours…" : `Lancer ${String(count)} contrôles` }}
      </BaseButton>
    </header>

    <p v-if="error" class="sec__error" role="alert">{{ error }}</p>
    <p v-else-if="plan?.refused" class="sec__muted">{{ plan.refused }}</p>

    <div v-if="confirming" class="sec__confirm" role="alertdialog" aria-label="Confirmer">
      <span>
        L'environnement <strong>{{ plan?.environment }}</strong> est protégé : des contrôles
        envoient des écritures (les données créées sont supprimées quand le contrat le permet).
      </span>
      <span class="sec__spacer" />
      <BaseButton @click="security.cancelConfirm(projectId, contract)">Annuler</BaseButton>
      <BaseButton variant="danger" @click="launch(true)">Lancer quand même</BaseButton>
    </div>

    <!-- 3.6-a : contrôles proposés, par nature. -->
    <template v-if="plan && !plan.refused && view === 'plan'">
      <p class="sec__muted">
        Contrôles de base, sans outil d'attaque : chacun envoie une requête et lit la réponse. Les
        données créées sont supprimées après.
      </p>
      <div class="sec__card">
        <p class="sec__label">Contrôles</p>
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
      </div>
      <p class="sec__env">
        <strong>{{ plan.environment }}</strong>
        <span
          >Les contrôles s'exécutent sur l'environnement du projet.<template v-if="plan.protected">
            Il est protégé : Arnod demande confirmation avant d'envoyer des écritures.</template
          ><template v-else>
            Sur un environnement protégé, Arnod demande confirmation.</template
          ></span
        >
      </p>
    </template>

    <!-- 3.6-b : résultats et échange. -->
    <template v-if="view === 'report' && report">
      <div class="sec__card">
        <div class="sec__label sec__label--row">
          <span>Résultats</span>
          <span class="sec__spacer" />
          <span class="sec__plain">{{ report.environment }} · {{ duration }}</span>
        </div>
        <table class="sec__table">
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
              <td class="sec__detail">{{ r.detail }}</td>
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
      </div>
      <p v-if="report.cleaned > 0" class="sec__muted">
        {{ report.cleaned }}
        {{
          report.cleaned > 1
            ? "ressources créées ont été supprimées"
            : "ressource créée a été supprimée"
        }}
        après les contrôles.
      </p>
      <section v-if="shown?.exchange" class="sec__card" aria-label="Échange">
        <p class="sec__label sec__label--row">
          <span>Échange</span>
          <span class="sec__plain">{{ shown.exchange.title }}</span>
        </p>
        <div class="sec__exchange">
          <pre class="sec__code">{{ shown.exchange.request }}</pre>
          <pre class="sec__code">{{ shown.exchange.response }}</pre>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.sec {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.sec__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
}

.sec__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.sec__spacer {
  flex: 1;
}

.sec__muted,
.sec__rule,
.sec__count,
.sec__plain {
  margin: 0;
  color: var(--color-muted);
}

.sec__error {
  margin: 0;
  color: var(--color-danger);
}

.sec__export {
  min-height: var(--control-md);
  padding: 0 0.75rem;
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-md);
  font: inherit;
  font-weight: 600;
  color: var(--color-text);
  background-color: var(--color-surface);
  cursor: pointer;
}

.sec__export:hover,
.sec__export[aria-expanded="true"] {
  background-color: var(--color-chip);
}

.sec__card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
  overflow: hidden;
}

.sec__label {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: var(--control-lg);
  margin: 0;
  padding: 0 1rem;
  border-bottom: 1px solid var(--color-border);
  background-color: var(--color-chip);
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.sec__label--row .sec__plain {
  font-size: var(--text-small);
  font-weight: 400;
  letter-spacing: 0;
  text-transform: none;
}

.sec__label--row > .sec__plain:last-child:not(:only-child) {
  color: var(--color-text);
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

.sec__env {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin: 0;
  padding: 0.625rem 1rem;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-lg);
  background-color: var(--color-accent-soft);
}

.sec__confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.625rem 1rem;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-lg);
  background-color: var(--color-accent-soft);
}

.sec__table {
  width: 100%;
  border-collapse: collapse;
}

.sec__row + .sec__row {
  border-top: 1px solid var(--color-border);
}

.sec__row > * {
  padding: 0.5rem 0.75rem;
  text-align: left;
  vertical-align: middle;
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

.sec__name {
  font-weight: 400;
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
