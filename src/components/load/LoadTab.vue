<script setup lang="ts">
/**
 * Page « Charge » d'un test (docs/plan-v9.md, lot D : CH1, CH2 ; R5, R7 ; écrans 5.4-a,
 * 5.4-b) : profil et seuils, « Lancer la charge » dans l'environnement du projet ; puis les
 * chiffres, les courbes par seconde, le verdict des seuils et le détail par étape, en direct
 * jusqu'à la fin ou « Arrêter ». Le cœur joue, mesure et juge ; la page affiche. « Exporter » est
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
/** Le résultat de la charge, à la place de ses réglages. */
const reported = computed(() => view.value === "report" && report.value !== null);

const bar = useTemplateRef<InstanceType<typeof PageBar>>("bar");
/** À l'étroit, « Régler » passe sous « ⋯ ». */
const narrow = computed(() => bar.value?.narrow ?? false);
const crumbs = usePageCrumbs();
const from = computed(() => [crumbs.ofItem(props.projectId, props.test)]);

const W = 600;
const H = 140;
const drawn = computed(() => (report.value ? chart(report.value, W, H) : null));

const menu = computed<MenuItem[]>(() =>
  reported.value && !running.value
    ? [
        ...(narrow.value ? [{ id: "plan", label: "Régler" }] : []),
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

/** « 2 étapes jouées en boucle », puis « terminée · 2 min · 50 utilisateurs · Recette ». */
const fact = computed(() => {
  if (reported.value && report.value)
    return {
      text: headline(report.value),
      tone: running.value ? ("running" as const) : ("muted" as const),
    };
  if (!plan.value || plan.value.refused) return null;
  const n = plan.value.steps.length;
  return { text: `${String(n)} étape${n > 1 ? "s" : ""} jouée${n > 1 ? "s" : ""} en boucle` };
});

/** Les cinq chiffres de la charge ; `passed` : le seuil qui les juge, s'il y en a un. */
const figures = computed(() => {
  const r = report.value;
  if (!r) return [];
  return [
    {
      label: "débit moyen",
      value: `${numberText(r.throughput)} req/s`,
      passed: verdictOf(r, "throughput"),
    },
    { label: "médiane", value: durationText(r.medianMs), passed: null },
    { label: "95e centile", value: durationText(r.p95Ms), passed: verdictOf(r, "p95") },
    { label: "99e centile", value: durationText(r.p99Ms), passed: null },
    { label: "erreurs", value: `${numberText(r.errorsPct)} %`, passed: verdictOf(r, "errors") },
  ];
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

function onMenu(id: string): void {
  if (id === "plan") load.showPlan(props.projectId, props.test);
  else guard(() => load.exportReport(props.projectId, props.test, id as DashboardFormat));
}
</script>

<template>
  <section class="page chg" :aria-labelledby="titleId">
    <PageBar
      ref="bar"
      :title-id="titleId"
      title="Charge"
      :crumbs="from"
      :menu="menu"
      menu-label="Actions sur la charge"
      help-label="Aide sur la charge"
      @menu="onMenu"
    >
      <template #facts>
        <BarFact v-if="fact" v-bind="fact" />
      </template>
      <template #actions="{ reduced }">
        <BarEnvironment :project-id="projectId" :reduced="reduced" />
        <BaseButton v-if="reported && !running && !narrow" @click="load.showPlan(projectId, test)"
          >Régler</BaseButton
        >
      </template>
      <template #help>
        <p>
          Chaque utilisateur virtuel joue le test en boucle, avec ses variables. Les assertions
          comptent comme des erreurs.
        </p>
        <p>
          La charge s'exécute sur l'environnement du projet ; s'il est protégé, Arnod demande
          confirmation avant de lancer.
        </p>
      </template>
      <template #main>
        <BaseButton v-if="reported && running" @click="guard(() => load.stop(projectId, test))"
          >Arrêter</BaseButton
        >
        <BaseButton
          v-else-if="reported"
          variant="primary"
          :disabled="starting"
          @click="guard(() => load.relaunch(projectId, test))"
          >Relancer</BaseButton
        >
        <BaseButton
          v-else-if="plan && !plan.refused"
          variant="primary"
          :disabled="starting || plan.running !== undefined"
          @click="launch()"
          >{{ starting ? "Lancement…" : "Lancer la charge" }}</BaseButton
        >
      </template>
    </PageBar>

    <div class="page__body">
      <p v-if="error" class="page__error" role="alert">{{ error }}</p>
      <p v-else-if="plan?.refused" class="page__muted">{{ plan.refused }}</p>

      <div
        v-if="confirming"
        class="page__notice chg__confirm"
        role="alertdialog"
        aria-label="Confirmer"
      >
        <span>
          L'environnement <strong>{{ plan?.environment }}</strong> est protégé : une charge y envoie
          beaucoup de requêtes, écritures comprises.
        </span>
        <BaseButton @click="load.cancelConfirm(projectId, test)">Annuler</BaseButton>
        <BaseButton variant="danger" @click="launch(true)">Lancer quand même</BaseButton>
      </div>

      <!-- 5.4-a : profil et seuils. -->
      <template v-if="plan && !plan.refused && draft && view === 'plan'">
        <p v-if="plan.protected && !confirming" class="page__notice">
          <span>
            <strong>{{ plan.environment }}</strong> est protégé : Arnod demande confirmation avant
            de lancer.
          </span>
        </p>
        <section class="page__card" aria-labelledby="chg-profil">
          <header class="page__head"><h3 id="chg-profil">Profil</h3></header>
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
        </section>
        <section class="page__card" aria-labelledby="chg-seuils">
          <header class="page__head">
            <h3 id="chg-seuils">Seuils</h3>
            <span class="page__count">le verdict de la charge</span>
          </header>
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
                  <span class="chg__symbol">ms</span>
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
                  <span class="chg__symbol">%</span>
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
                  <span class="chg__symbol">req/s</span>
                </span>
              </label>
            </li>
          </ul>
        </section>
      </template>

      <!-- 5.4-b : verdict, chiffres, courbes, étapes. -->
      <template v-if="reported && report">
        <p v-if="report.breach && !running" class="chg__breach" role="status">
          <strong class="chg__bad">✕ Seuil dépassé</strong> {{ report.breach }}
        </p>
        <p v-else-if="!running && report.passed" class="chg__ok" role="status">
          ✓ Tous les seuils sont tenus.
        </p>
        <dl class="chg__figures">
          <div v-for="f in figures" :key="f.label" class="chg__figure">
            <dt>
              {{ f.label
              }}<template v-if="f.passed !== null"
                ><span aria-hidden="true">{{ f.passed ? " ✓" : " ✕" }}</span
                ><span class="visually-hidden">{{
                  f.passed ? " (seuil tenu)" : " (seuil dépassé)"
                }}</span></template
              >
            </dt>
            <dd :class="{ chg__bad: f.passed === false }">{{ f.value }}</dd>
          </div>
        </dl>

        <section class="page__card" aria-labelledby="chg-courbes">
          <header class="page__head"><h3 id="chg-courbes">Pendant la charge</h3></header>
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
          <p class="chg__legend">
            <span
              ><span class="chg__swatch chg__swatch--p95" aria-hidden="true">━</span> p95 (ms)</span
            >
            <span
              ><span class="chg__swatch chg__swatch--rate" aria-hidden="true">━</span> débit
              (req/s)</span
            >
            <span v-if="drawn?.threshold !== null"
              ><span class="chg__swatch chg__swatch--limit" aria-hidden="true">┅</span> seuil
              {{ report.settings.thresholds.p95Ms }} ms</span
            >
            <span class="page__end"
              >0 → {{ secondsText(Math.round(report.elapsedMs / 1000)) }}</span
            >
          </p>
        </section>

        <section class="page__card" aria-labelledby="chg-etapes">
          <header class="page__head"><h3 id="chg-etapes">Par étape</h3></header>
          <table class="page__table">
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
                <th scope="row">{{ i + 1 }} · {{ s.name }}</th>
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
    </div>
  </section>
</template>

<style scoped>
/* Le verdict des seuils, en une ligne. */
.chg__breach,
.chg__ok {
  margin: 0;
}

.chg__ok {
  font-weight: 600;
  color: var(--color-success);
}

.chg__bad {
  color: var(--color-danger);
}

.chg__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  margin: 0;
  padding: 0.25rem 1rem 0.5rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.chg__row td {
  color: var(--color-muted);
}

.chg__row .chg__bad {
  color: var(--color-danger);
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
}

/* Les unités alignées sous la même colonne de champs. */
.chg__symbol {
  min-width: 2.25rem;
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
  box-sizing: border-box;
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
</style>
