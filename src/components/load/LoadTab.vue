<script setup lang="ts">
/**
 * Onglet « Charge » d'un test (docs/plan-v9.md, lot D : CH1, CH2 ; R5, R7 ; écrans 5.4-a,
 * 5.4-b) : profil et seuils, « Lancer la charge » dans l'environnement du projet ; puis les
 * chiffres, les courbes par seconde, le verdict des seuils et le détail par étape, en direct
 * jusqu'à la fin ou « Arrêter ». Le cœur joue, mesure et juge ; l'onglet affiche.
 */
import { computed, onMounted, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import { chart, durationText, headline, numberText, secondsText, verdictOf } from "@/lib/load";
import { useLoadStore } from "@/stores/load";
import { useWorkbenchStore } from "@/stores/workbench";
import type { DashboardFormat, LoadProfile, LoadThresholds } from "@/types/ipc";

const props = defineProps<{ projectId: string; test: string }>();

const load = useLoadStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const titleId = useId();
const k = computed(() => `${props.projectId}::${props.test}`);

const plan = computed(() => load.planOf(props.projectId, props.test));
const draft = computed(() => load.draftOf(props.projectId, props.test));
const report = computed(() => load.reportOf(props.projectId, props.test));
const view = computed(() => load.viewOf(props.projectId, props.test));
const running = computed(() => report.value?.state === "running");
const starting = computed(() => load.starting[k.value] === true);
const confirming = computed(() => load.confirming[k.value] === true);
const error = computed(() => load.errors[k.value] || null);
const title = computed(() => plan.value?.title ?? props.test.split("/").at(-1) ?? props.test);

const W = 600;
const H = 140;
const drawn = computed(() => (report.value ? chart(report.value, W, H) : null));

const exportItems: MenuItem[] = [
  { id: "html", label: "HTML" },
  { id: "pdf", label: "PDF" },
];

const stepsText = computed(() => {
  const n = plan.value?.steps.length ?? 0;
  return `${String(n)} étape${n > 1 ? "s" : ""} jouée${n > 1 ? "s" : ""} en boucle`;
});

function reload(): void {
  guard(() => load.load(props.projectId, props.test));
}

onMounted(reload);
watch(() => workbench.activeEnvironment(props.projectId), reload);

function launch(confirmed = false): void {
  guard(() => load.launch(props.projectId, props.test, confirmed));
}

function setProfile(field: keyof LoadProfile, event: Event): void {
  const d = draft.value;
  if (!d) return;
  const value = Number((event.target as HTMLInputElement).value);
  d.profile[field] = Number.isFinite(value) && value >= 0 ? Math.round(value) : 0;
}

/** Seconde saisie pour la pause (affichée en secondes, gardée en millisecondes). */
function setPause(event: Event): void {
  const d = draft.value;
  if (!d) return;
  const value = Number((event.target as HTMLInputElement).value.replace(",", "."));
  d.profile.pauseMs = Number.isFinite(value) && value >= 0 ? Math.round(value * 1000) : 0;
}

/** Durée saisie en minutes, gardée en secondes. */
function setMinutes(event: Event): void {
  const d = draft.value;
  if (!d) return;
  const value = Number((event.target as HTMLInputElement).value.replace(",", "."));
  d.profile.durationSecs = Number.isFinite(value) && value > 0 ? Math.round(value * 60) : 0;
}

function setThreshold(field: keyof LoadThresholds, event: Event): void {
  const d = draft.value;
  if (!d) return;
  const text = (event.target as HTMLInputElement).value.trim().replace(",", ".");
  const value = Number(text);
  d.thresholds[field] = text === "" || !Number.isFinite(value) ? null : value;
}

function exportAs(id: string): void {
  guard(() => load.exportReport(props.projectId, props.test, id as DashboardFormat));
}

function mark(passed: boolean | null): string {
  if (passed === null) return "";
  return passed ? "✓" : "✕";
}
</script>

<template>
  <section class="chg" :aria-labelledby="titleId">
    <header class="chg__head">
      <h2 :id="titleId" class="chg__title">Charge · {{ title }}</h2>
      <span v-if="view === 'report' && report" class="chg__muted">{{ headline(report) }}</span>
      <span v-else-if="plan && !plan.refused" class="chg__muted">{{ stepsText }}</span>
      <span class="chg__spacer" />
      <template v-if="view === 'report' && report">
        <BaseButton v-if="running" @click="guard(() => load.stop(projectId, test))"
          >Arrêter</BaseButton
        >
        <template v-else>
          <BaseButton @click="load.showPlan(projectId, test)">Régler</BaseButton>
          <BaseButton :disabled="starting" @click="guard(() => load.relaunch(projectId, test))"
            >Relancer</BaseButton
          >
          <BaseMenu :items="exportItems" label="Exporter la charge" align="end" @select="exportAs">
            <template #trigger="{ attrs }">
              <button type="button" class="chg__export" v-bind="attrs">
                Exporter <span aria-hidden="true">▾</span>
              </button>
            </template>
          </BaseMenu>
        </template>
      </template>
      <BaseButton
        v-else-if="plan && !plan.refused"
        variant="primary"
        :disabled="starting || plan.running !== undefined"
        @click="launch()"
      >
        {{ starting ? "Lancement…" : "Lancer la charge" }}
      </BaseButton>
    </header>

    <p v-if="error" class="chg__error" role="alert">{{ error }}</p>
    <p v-else-if="plan?.refused" class="chg__muted">{{ plan.refused }}</p>

    <div v-if="confirming" class="chg__confirm" role="alertdialog" aria-label="Confirmer">
      <span>
        L'environnement <strong>{{ plan?.environment }}</strong> est protégé : une charge y envoie
        beaucoup de requêtes, écritures comprises.
      </span>
      <span class="chg__spacer" />
      <BaseButton @click="load.cancelConfirm(projectId, test)">Annuler</BaseButton>
      <BaseButton variant="danger" @click="launch(true)">Lancer quand même</BaseButton>
    </div>

    <!-- 5.4-a : profil et seuils. -->
    <template v-if="plan && !plan.refused && draft && view === 'plan'">
      <p class="chg__muted">
        Chaque utilisateur virtuel joue le test en boucle, avec ses variables. Les assertions
        comptent comme des erreurs.
      </p>
      <div class="chg__card">
        <p class="chg__label">Profil</p>
        <div class="chg__fields">
          <label class="chg__field">
            <span>Utilisateurs virtuels</span>
            <input
              type="number"
              min="1"
              max="500"
              :value="draft.profile.users"
              @input="setProfile('users', $event)"
            />
          </label>
          <label class="chg__field">
            <span>Montée</span>
            <span class="chg__unit">
              <input
                type="number"
                min="0"
                :value="draft.profile.rampSecs"
                @input="setProfile('rampSecs', $event)"
              />
              s
            </span>
          </label>
          <label class="chg__field">
            <span>Durée</span>
            <span class="chg__unit">
              <input
                type="number"
                min="0"
                step="0.5"
                :value="draft.profile.durationSecs / 60"
                @input="setMinutes"
              />
              min
            </span>
          </label>
          <label class="chg__field">
            <span>Pause entre deux tours</span>
            <span class="chg__unit">
              <input
                type="number"
                min="0"
                step="0.1"
                :value="draft.profile.pauseMs / 1000"
                @input="setPause"
              />
              s
            </span>
          </label>
        </div>
      </div>
      <div class="chg__card">
        <p class="chg__label">Seuils <span class="chg__plain">le verdict de la charge</span></p>
        <ul class="chg__thresholds">
          <li>
            <label class="chg__threshold">
              <span>Durée au 95e centile</span>
              <span class="chg__unit">
                au plus
                <input
                  type="number"
                  min="0"
                  :value="draft.thresholds.p95Ms ?? ''"
                  @input="setThreshold('p95Ms', $event)"
                />
                ms
              </span>
            </label>
          </li>
          <li>
            <label class="chg__threshold">
              <span>Erreurs</span>
              <span class="chg__unit">
                au plus
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  :value="draft.thresholds.errorsPct ?? ''"
                  @input="setThreshold('errorsPct', $event)"
                />
                %
              </span>
            </label>
          </li>
          <li>
            <label class="chg__threshold">
              <span>Débit</span>
              <span class="chg__unit">
                au moins
                <input
                  type="number"
                  min="0"
                  :value="draft.thresholds.throughput ?? ''"
                  @input="setThreshold('throughput', $event)"
                />
                req/s
              </span>
            </label>
          </li>
        </ul>
      </div>
      <p class="chg__env">
        <strong>{{ plan.environment }}</strong>
        <span
          >La charge s'exécute sur l'environnement du projet.<template v-if="plan.protected">
            Il est protégé : Arnod demande confirmation avant de lancer.</template
          ></span
        >
      </p>
    </template>

    <!-- 5.4-b : chiffres, courbes, étapes. -->
    <template v-if="view === 'report' && report">
      <p v-if="report.breach && !running" class="chg__breach" role="status">
        <span aria-hidden="true">✕</span> Seuil dépassé — {{ report.breach }}
      </p>
      <p v-else-if="!running && report.passed" class="chg__ok" role="status">
        <span aria-hidden="true">✓</span> Tous les seuils sont tenus.
      </p>
      <dl class="chg__figures">
        <div class="chg__figure">
          <dt>débit moyen</dt>
          <dd>
            {{ numberText(report.throughput) }} req/s
            <span class="chg__verdict">{{ mark(verdictOf(report, "throughput")) }}</span>
          </dd>
        </div>
        <div class="chg__figure">
          <dt>médiane</dt>
          <dd>{{ durationText(report.medianMs) }}</dd>
        </div>
        <div class="chg__figure">
          <dt>95e centile</dt>
          <dd :class="{ chg__bad: verdictOf(report, 'p95') === false }">
            {{ durationText(report.p95Ms) }}
            <span class="chg__verdict">{{ mark(verdictOf(report, "p95")) }}</span>
          </dd>
        </div>
        <div class="chg__figure">
          <dt>99e centile</dt>
          <dd>{{ durationText(report.p99Ms) }}</dd>
        </div>
        <div class="chg__figure">
          <dt>erreurs</dt>
          <dd :class="{ chg__bad: verdictOf(report, 'errors') === false }">
            {{ numberText(report.errorsPct) }} %
            <span class="chg__verdict">{{ mark(verdictOf(report, "errors")) }}</span>
          </dd>
        </div>
      </dl>

      <section class="chg__card" aria-label="Pendant la charge">
        <p class="chg__label chg__label--row">
          <span>Pendant la charge</span>
          <span class="chg__spacer" />
          <span class="chg__legend"
            ><span class="chg__swatch chg__swatch--p95" aria-hidden="true">━</span> p95 (ms)</span
          >
          <span class="chg__legend"
            ><span class="chg__swatch chg__swatch--rate" aria-hidden="true">━</span> débit
            (req/s)</span
          >
          <span v-if="drawn?.threshold !== null" class="chg__legend"
            ><span class="chg__swatch chg__swatch--limit" aria-hidden="true">┅</span> seuil
            {{ report.settings.thresholds.p95Ms }} ms</span
          >
        </p>
        <svg
          v-if="drawn"
          class="chg__chart"
          :viewBox="`0 0 ${W} ${H}`"
          preserveAspectRatio="none"
          role="img"
          :aria-label="`95e centile et débit, seconde par seconde, sur ${String(report.series.length)} secondes`"
        >
          <line
            v-if="drawn.threshold !== null"
            class="chg__limit"
            x1="0"
            :x2="W"
            :y1="drawn.threshold"
            :y2="drawn.threshold"
          />
          <polyline class="chg__line chg__line--rate" :points="drawn.throughput" />
          <polyline class="chg__line chg__line--p95" :points="drawn.p95" />
        </svg>
        <p class="chg__axis">
          <span>0</span><span>{{ secondsText(Math.round(report.elapsedMs / 1000)) }}</span>
        </p>
      </section>

      <section class="chg__card" aria-label="Par étape">
        <p class="chg__label">Par étape</p>
        <table class="chg__table">
          <thead class="visually-hidden">
            <tr>
              <th scope="col">Étape</th>
              <th scope="col">Médiane</th>
              <th scope="col">95e centile</th>
              <th scope="col">Erreurs</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(s, i) in report.steps" :key="i" class="chg__row">
              <th scope="row" class="chg__step">{{ i + 1 }} · {{ s.name }}</th>
              <td>médiane {{ durationText(s.medianMs) }}</td>
              <td
                :class="{
                  chg__bad:
                    report.settings.thresholds.p95Ms !== null &&
                    s.p95Ms > report.settings.thresholds.p95Ms,
                }"
              >
                p95 {{ durationText(s.p95Ms) }}
              </td>
              <td>{{ numberText(s.errorsPct) }} % d'erreurs</td>
            </tr>
          </tbody>
        </table>
      </section>
    </template>
  </section>
</template>

<style scoped>
.chg {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.chg__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
}

.chg__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.chg__spacer {
  flex: 1;
}

.chg__muted,
.chg__plain {
  margin: 0;
  color: var(--color-muted);
}

.chg__error {
  margin: 0;
  color: var(--color-danger);
}

.chg__export {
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

.chg__export:hover,
.chg__export[aria-expanded="true"] {
  background-color: var(--color-chip);
}

.chg__card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
  overflow: hidden;
}

.chg__label {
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

.chg__label .chg__plain,
.chg__legend {
  font-size: var(--text-small);
  font-weight: 400;
  letter-spacing: 0;
  text-transform: none;
}

.chg__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  gap: 0.75rem 1rem;
  padding: 0.75rem 1rem;
}

.chg__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.chg__unit {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  color: var(--color-muted);
}

.chg__field input,
.chg__threshold input {
  width: 6rem;
  min-height: var(--control-md);
  padding: 0 0.5rem;
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background-color: var(--color-surface);
}

.chg__thresholds {
  margin: 0;
  padding: 0;
  list-style: none;
}

.chg__thresholds li + li {
  border-top: 1px solid var(--color-border);
}

.chg__threshold {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 1rem;
}

.chg__env,
.chg__confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  margin: 0;
  padding: 0.625rem 1rem;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-lg);
  background-color: var(--color-accent-soft);
}

.chg__breach,
.chg__ok {
  margin: 0;
  padding: 0.625rem 1rem;
  border-radius: var(--radius-lg);
}

.chg__breach {
  border: 1px solid var(--color-danger);
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.chg__ok {
  border: 1px solid var(--color-success);
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.chg__figures {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
  gap: 0.75rem;
  margin: 0;
}

.chg__figure {
  display: flex;
  flex-direction: column-reverse;
  gap: 0.125rem;
  padding: 0.625rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
}

.chg__figure dt {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.chg__figure dd {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.chg__verdict {
  font-size: var(--text-body);
}

.chg__bad {
  color: var(--color-danger);
}

.chg__legend {
  color: var(--color-text);
}

.chg__swatch--p95 {
  color: var(--color-accent);
}

.chg__swatch--rate {
  color: var(--color-muted);
}

.chg__swatch--limit {
  color: var(--color-danger);
}

.chg__chart {
  display: block;
  width: 100%;
  height: 10rem;
  padding: 0.75rem 1rem 0;
}

.chg__line {
  fill: none;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.chg__line--p95 {
  stroke: var(--color-accent);
}

.chg__line--rate {
  stroke: var(--color-muted);
}

.chg__limit {
  stroke: var(--color-danger);
  stroke-dasharray: 4 4;
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.chg__axis {
  display: flex;
  justify-content: space-between;
  margin: 0;
  padding: 0.25rem 1rem 0.5rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.chg__table {
  width: 100%;
  border-collapse: collapse;
}

.chg__row + .chg__row {
  border-top: 1px solid var(--color-border);
}

.chg__row > * {
  padding: 0.5rem 1rem;
  text-align: left;
  color: var(--color-muted);
}

.chg__step {
  font-weight: 400;
  color: var(--color-text);
}
</style>
