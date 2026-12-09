<script setup lang="ts">
/**
 * Une campagne (6.3-c, V7 lot C1) vue depuis l'environnement du projet : ses exécutions E1…En
 * sur cet environnement et l'évolution test par test (les tests qui ont changé d'abord, les
 * stables repliés). « ▶ Lancer sur … » joue la campagne par l'établi et suit le run ici, chaque
 * test comparé à l'exécution précédente (6.3-f) ; « Compte rendu » le génère depuis les
 * exécutions (6.3-d).
 */
import { computed, onMounted, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import {
  VERDICT_LABELS,
  campaignState,
  dayLabel,
  evolutionLabel,
  evolutionTone,
  outcomeMark,
  resultLabel,
  resultPassed,
  sourceLabel,
  stampLabel,
} from "@/lib/campaigns";
import { useCampaignsStore } from "@/stores/campaigns";
import { useManualStore } from "@/stores/manual";
import { useWorkbenchStore } from "@/stores/workbench";
import type { TestOutcome } from "@/types/ipc";

const props = defineProps<{ projectId: string; version: string; campaignId: string }>();

const campaigns = useCampaignsStore();
const manual = useManualStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const conclusionId = useId();
const view = computed(() => campaigns.campaignOf(props.projectId, props.version, props.campaignId));
const report = computed(() => campaigns.reportOf(props.projectId, props.version, props.campaignId));
const projectEnv = computed(() => workbench.activeEnvironment(props.projectId));
const showStable = ref(false);
const editing = ref(false);

onMounted(() => {
  guard(() => campaigns.loadCampaign(props.projectId, props.version, props.campaignId));
});

const changedRows = computed(() =>
  (view.value?.rows ?? []).filter(
    (r) => r.evolution.kind !== "stable" && r.evolution.kind !== "notRun",
  ),
);
const stableRows = computed(() =>
  (view.value?.rows ?? []).filter(
    (r) => r.evolution.kind === "stable" || r.evolution.kind === "notRun",
  ),
);
const excludedHere = computed(
  () => view.value?.tests.filter((t) => t.excluded.includes(view.value?.environment ?? "")) ?? [],
);
const testsLine = computed(() => {
  const v = view.value;
  if (!v) return "";
  const parts = [String(v.tests.length)];
  for (const env of v.environments) {
    const n = v.tests.filter((t) => t.excluded.includes(env)).length;
    if (n > 0) parts.push(`${String(n)} exclu${n > 1 ? "s" : ""} en ${env}`);
  }
  const source = sourceLabel(v.source);
  if (source) parts.push(source);
  return parts.join(" · ");
});
const state = computed(() =>
  view.value
    ? campaignState({
        closed: view.value.closed,
        launched: view.value.results.some((r) => r.last !== null),
      })
    : "",
);

// --- Run en cours (6.3-f) ------------------------------------------------------------------

const live = computed(() => {
  const l = campaigns.liveOf(props.projectId, props.version, props.campaignId);
  const run = workbench.runs[props.projectId];
  if (!l || !run || run.id !== l.runId || run.finished) return null;
  return { ...l, run };
});

type LiveStatus = TestOutcome | "running" | "pending" | "waiting";

const liveRows = computed(() => {
  const l = live.value;
  const v = view.value;
  if (!l || !v) return [];
  const played = v.tests.filter((t) => !t.excluded.includes(l.environment));
  return played.map((t) => {
    const row = v.rows.find((r) => r.path === t.path);
    const previous = row?.results.at(-1) ?? null;
    const verdict = l.run.tests.find((x) => x.path === t.path)?.status;
    const now: LiveStatus =
      verdict === "passed"
        ? "passed"
        : verdict === "failed" || verdict === "error"
          ? "failed"
          : verdict === "running"
            ? "running"
            : verdict === "cancelled" || verdict === "skipped"
              ? "notRun"
              : "pending";
    // 4.6-c : un test arrêté sur une étape manuelle attend son intervention, les autres continuent.
    const waitingIndex = l.run.items.findIndex(
      (i) => i.test === t.path && i.manual?.waiting === true,
    );
    const waiting = waitingIndex >= 0 ? waitingIndex : null;
    let evolution = "";
    if (waiting !== null) {
      const item = l.run.items[waiting];
      evolution = `étape ${String(item?.step ?? "")} · ${item?.manual?.name ?? ""}`;
    } else if (now === "running") evolution = "en cours…";
    else if (now === "passed" || now === "failed") {
      if (previous === "failed" && now === "passed") evolution = "Corrigé";
      else if (previous === "passed" && now === "failed") evolution = "Régression";
      else if (now === "passed") evolution = "Stable";
      else evolution = previous === "failed" ? "Toujours en échec" : "En échec";
    }
    return {
      ...t,
      previous,
      now: waiting === null ? now : ("waiting" as const),
      evolution,
      waiting,
    };
  });
});
const liveDone = computed(
  () => liveRows.value.filter((r) => r.now === "passed" || r.now === "failed").length,
);
const liveFailed = computed(() => liveRows.value.filter((r) => r.now === "failed").length);
const liveWaiting = computed(() => liveRows.value.filter((r) => r.waiting !== null).length);
const liveNumber = computed(() => (live.value?.previous ?? 0) + 1);

function liveMark(status: LiveStatus): { mark: string; text: string } {
  if (status === "running") return { mark: "◐", text: "en cours" };
  if (status === "waiting") return { mark: "◐", text: "en attente d'intervention" };
  if (status === "pending") return { mark: "○", text: "en attente" };
  return outcomeMark(status);
}

// --- Compte rendu (6.3-d) ------------------------------------------------------------------

const conclusion = ref("");
watch(
  () => report.value?.conclusion,
  (text) => {
    conclusion.value = text ?? "";
  },
  { immediate: true },
);

function saveConclusion(): void {
  if (!report.value || conclusion.value.trim() === report.value.conclusion) return;
  guard(() =>
    campaigns.saveConclusion(props.projectId, props.version, props.campaignId, conclusion.value),
  );
}

function openReport(): void {
  guard(() => campaigns.loadReport(props.projectId, props.version, props.campaignId));
}

// --- Modifier les tests --------------------------------------------------------------------

function toggleExcluded(path: string, played: boolean): void {
  const v = view.value;
  if (!v) return;
  const env = v.environment;
  const current = v.tests.filter((t) => t.excluded.includes(env)).map((t) => t.path);
  const next = played ? current.filter((p) => p !== path) : [...current, path];
  guard(() =>
    campaigns.edit(props.projectId, props.version, props.campaignId, {
      excluded: { environment: env, tests: next },
    }),
  );
}

function dropMissing(path: string): void {
  const v = view.value;
  if (!v) return;
  guard(async () => {
    const current = await campaigns.loadCampaign(props.projectId, props.version, props.campaignId);
    const hand = current.tests.map((t) => t.path).filter((p) => p !== path);
    await campaigns.edit(props.projectId, props.version, props.campaignId, {
      tests: [...hand, ...current.missing.filter((m) => m !== path)],
    });
  });
}

function setClosed(closed: boolean): void {
  guard(() => campaigns.edit(props.projectId, props.version, props.campaignId, { closed }));
}

function showEnv(environment: string): void {
  guard(() =>
    campaigns.showEnvironment(props.projectId, props.version, props.campaignId, environment),
  );
}
</script>

<template>
  <div class="camp">
    <p class="camp__crumbs">
      Campagnes / {{ view ? `${view.productName} ${view.versionNumber}` : "" }} /
      {{ view?.name ?? campaignId
      }}<template v-if="report"> / {{ report.environment }} / Compte rendu</template>
    </p>
    <template v-if="view && report">
      <!-- 6.3-d : compte rendu généré depuis les exécutions. -->
      <div class="camp__report-layout">
        <article class="camp__report" aria-label="Compte rendu de la campagne">
          <p class="camp__eyebrow">Compte rendu de campagne</p>
          <h2 class="camp__title">
            {{ report.productName }} {{ report.versionNumber }} · {{ report.campaign }} —
            {{ report.environment }}
          </h2>
          <p class="camp__muted">
            {{ report.contracts.join(" · ") || "Sans contrat" }} · {{ report.tests }} tests
            <template v-if="report.from && report.to">
              · du {{ dayLabel(report.from) }} au {{ dayLabel(report.to) }}
            </template>
            · {{ report.executions }} exécution{{ report.executions > 1 ? "s" : "" }}
          </p>
          <p class="camp__verdict" :class="`camp__verdict--${report.verdict}`">
            {{ VERDICT_LABELS[report.verdict] }}
          </p>
          <ul class="camp__figures">
            <li>
              <strong>{{ report.tests }}</strong> tests de la campagne
            </li>
            <li>
              <strong>{{ report.passed }}</strong> réussis à la dernière exécution
            </li>
            <li>
              <strong>{{ report.remaining.length }}</strong> en échec
            </li>
            <li>
              <strong>{{ report.fixed.length }}</strong> corrigés pendant la campagne
            </li>
          </ul>
          <template v-if="report.remaining.length > 0">
            <h3 class="camp__subtitle">Tests en échec</h3>
            <table class="camp__table" aria-label="Tests en échec">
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
                  <td>{{ r.version ?? "—" }}</td>
                  <td class="camp__ko">{{ r.since }}</td>
                </tr>
              </tbody>
            </table>
          </template>
          <template v-if="report.fixed.length > 0">
            <h3 class="camp__subtitle">Corrigés pendant la campagne</h3>
            <p class="camp__fixed">
              <span v-for="f in report.fixed" :key="f.path">✓ {{ f.name }} (E{{ f.since }})</span>
            </p>
          </template>
          <label :for="conclusionId" class="camp__subtitle">Conclusion</label>
          <textarea
            :id="conclusionId"
            v-model="conclusion"
            class="camp__conclusion"
            rows="3"
            placeholder="Ce que l'équipe retient de cette campagne"
            @blur="saveConclusion"
          />
          <p class="camp__muted">
            Généré par Arnod le {{ stampLabel(report.generated) }} · chiffres issus des exécutions
            enregistrées
          </p>
          <div class="camp__actions">
            <BaseButton @click="campaigns.closeReport(projectId, version, campaignId)">
              ← Campagne
            </BaseButton>
            <BaseButton
              @click="guard(() => campaigns.exportReport(projectId, version, campaignId))"
            >
              Exporter en Markdown
            </BaseButton>
          </div>
        </article>
        <aside
          class="camp__aside"
          :aria-label="`Validation ${report.productName} ${report.versionNumber}`"
        >
          <p class="camp__subtitle">
            Validation {{ report.productName }} {{ report.versionNumber }}
          </p>
          <ul class="camp__envs">
            <li v-for="r in report.results" :key="r.environment">
              <span>{{ r.environment }}</span>
              <span
                class="camp__ratio"
                :class="{
                  camp__ok: resultPassed(r),
                  camp__ko: r.last !== null && !resultPassed(r),
                }"
              >
                {{ resultLabel(r, false) }}
              </span>
            </li>
          </ul>
        </aside>
      </div>
    </template>

    <template v-else-if="view">
      <header class="camp__head">
        <span class="camp__mark" aria-hidden="true">▶</span>
        <h2 class="camp__title">Campagne {{ view.name }}</h2>
        <span class="camp__state">{{ state }}</span>
        <span class="camp__spacer" />
        <BaseButton :disabled="view.executions.length === 0" @click="openReport">
          Compte rendu
        </BaseButton>
        <BaseButton @click="setClosed(!view.closed)">
          {{ view.closed ? "Rouvrir" : "Clôturer" }}
        </BaseButton>
        <BaseButton
          v-if="!live"
          variant="primary"
          :disabled="view.closed || projectEnv === null"
          @click="guard(() => campaigns.launch(projectId, version, campaignId))"
        >
          ▶ Lancer sur {{ projectEnv ?? "…" }}
        </BaseButton>
        <BaseButton
          variant="link"
          @click="campaigns.dialog = { kind: 'deleteCampaign', projectId, version, id: campaignId }"
        >
          Supprimer
        </BaseButton>
      </header>
      <p
        v-if="
          campaigns.confirm &&
          campaigns.confirm.projectId === projectId &&
          campaigns.confirm.id === campaignId
        "
        class="camp__confirm"
        role="alert"
      >
        {{ projectEnv }} est protégé : la campagne peut modifier ses données.
        <BaseButton variant="danger" @click="guard(() => campaigns.confirmLaunch())">
          Lancer quand même
        </BaseButton>
        <BaseButton variant="link" @click="campaigns.confirm = null">Annuler</BaseButton>
      </p>

      <dl class="camp__facts">
        <div>
          <dt>Validation</dt>
          <dd>
            <button
              type="button"
              class="camp__link"
              @click="guard(() => campaigns.openValidation(projectId, version))"
            >
              {{ view.versionNumber }}
            </button>
            <span class="camp__muted">{{ view.productName }}</span>
          </dd>
        </div>
        <div>
          <dt>Tests</dt>
          <dd>
            {{ testsLine }}
            <button type="button" class="camp__link" @click="editing = !editing">
              {{ editing ? "Fermer" : "Modifier" }}
            </button>
          </dd>
        </div>
        <div>
          <dt>Contrats</dt>
          <dd>{{ view.contracts.join(" · ") || "—" }}</dd>
        </div>
        <div class="camp__facts-wide">
          <dt>Résultats par environnement</dt>
          <dd>
            <button
              v-for="r in view.results"
              :key="r.environment"
              type="button"
              class="camp__env"
              :aria-pressed="r.environment === view.environment"
              @click="showEnv(r.environment)"
            >
              {{ r.environment }}
              <span
                class="camp__ratio"
                :class="{
                  camp__ok: resultPassed(r),
                  camp__ko: r.last !== null && !resultPassed(r),
                }"
              >
                {{ resultLabel(r, false) }}
              </span>
            </button>
          </dd>
        </div>
      </dl>

      <section
        v-if="editing"
        class="camp__edit"
        :aria-label="`Tests joués sur ${view.environment}`"
      >
        <p class="camp__muted">
          Décochez un test pour l'exclure de {{ view.environment }} ({{
            excludedHere.length
          }}
          exclu{{ excludedHere.length > 1 ? "s" : "" }}) ; il reste joué ailleurs.
        </p>
        <ul class="camp__checks">
          <li v-for="t in view.tests" :key="t.path">
            <label>
              <input
                type="checkbox"
                :checked="!t.excluded.includes(view.environment)"
                @change="toggleExcluded(t.path, ($event.target as HTMLInputElement).checked)"
              />
              {{ t.name }}
              <span class="camp__muted">{{ t.path }}</span>
            </label>
          </li>
          <li v-for="m in view.missing" :key="m" class="camp__missing">
            {{ m }} n'existe plus dans le référentiel.
            <BaseButton variant="link" @click="dropMissing(m)">Retirer</BaseButton>
          </li>
        </ul>
      </section>

      <!-- 6.3-f : exécution en cours, chaque test comparé à la précédente. -->
      <section v-if="live" class="camp__live" aria-live="polite">
        <p class="camp__muted">
          Campagne {{ view.name }} · {{ live.environment }} · {{ view.versionNumber }} · exécution
          E{{ liveNumber }}, numéro définitif à l'envoi
        </p>
        <div class="camp__live-head">
          <strong>{{ liveDone }} / {{ liveRows.length }}</strong>
          <span class="camp__muted">· {{ liveFailed }} en échec pour l'instant</span>
          <span v-if="liveWaiting > 0" class="camp__muted">
            · {{ liveWaiting }} en attente d'intervention · les autres continuent
          </span>
          <span class="camp__spacer" />
          <BaseButton @click="guard(() => workbench.cancelRun(projectId))">Arrêter</BaseButton>
        </div>
        <table class="camp__table" :aria-label="`Exécution E${liveNumber} en cours`">
          <thead>
            <tr>
              <th scope="col">Test</th>
              <th scope="col">Métier</th>
              <th v-if="live.previous !== null" scope="col">E{{ live.previous }}</th>
              <th scope="col">E{{ liveNumber }}</th>
              <th scope="col">Évolution</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in liveRows" :key="r.path">
              <th scope="row">{{ r.name }}</th>
              <td>{{ r.version ?? "—" }}</td>
              <td
                v-if="live.previous !== null"
                class="camp__cell"
                :class="`camp__cell--${r.previous}`"
              >
                <span aria-hidden="true">{{ outcomeMark(r.previous).mark }}</span>
                <span class="visually-hidden">{{ outcomeMark(r.previous).text }}</span>
              </td>
              <td class="camp__cell" :class="`camp__cell--${r.now}`">
                <span aria-hidden="true">{{ liveMark(r.now).mark }}</span>
                <span class="visually-hidden">{{ liveMark(r.now).text }}</span>
              </td>
              <td class="camp__muted">
                {{ r.evolution }}
                <template v-if="r.waiting !== null">
                  · en attente d'intervention
                  <BaseButton variant="link" @click="manual.open(live.run.id, r.waiting)">
                    Répondre
                  </BaseButton>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <template v-else>
        <h3 class="camp__subtitle">
          {{ view.executions.length }} exécution{{ view.executions.length > 1 ? "s" : "" }} sur
          {{ view.environment }}
        </h3>
        <p v-if="view.executions.length === 0" class="camp__muted">
          Jamais lancée sur {{ view.environment }}.
        </p>
        <ol v-else class="camp__execs">
          <li v-for="e in view.executions" :key="e.number">
            <span class="camp__bar" aria-hidden="true">
              <span :style="{ width: `${e.total === 0 ? 0 : (e.passed / e.total) * 100}%` }" />
            </span>
            <strong>Exécution {{ e.number }}</strong>
            <span class="camp__muted">{{ stampLabel(e.started) }}</span>
            <span class="camp__ratio" :class="e.passed === e.total ? 'camp__ok' : 'camp__ko'">
              {{ e.passed }}/{{ e.total }}
            </span>
            <span v-if="e.cancelled" class="camp__muted">arrêtée</span>
          </li>
        </ol>

        <template v-if="view.rows.length > 0 && view.executions.length > 0">
          <h3 class="camp__subtitle">
            Résultats par test
            <span class="camp__muted">tests ayant changé au moins une fois, puis stables</span>
          </h3>
          <table class="camp__table" aria-label="Résultats par test">
            <thead>
              <tr>
                <th scope="col">Test</th>
                <th scope="col">Métier</th>
                <th v-for="e in view.executions" :key="e.number" scope="col">E{{ e.number }}</th>
                <th scope="col">Évolution</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in showStable ? view.rows : changedRows" :key="r.path">
                <th scope="row">{{ r.name }}</th>
                <td>{{ r.version ?? "—" }}</td>
                <td
                  v-for="(o, i) in r.results"
                  :key="i"
                  class="camp__cell"
                  :class="`camp__cell--${o}`"
                >
                  <span aria-hidden="true">{{ outcomeMark(o).mark }}</span>
                  <span class="visually-hidden">{{ outcomeMark(o).text }}</span>
                </td>
                <td :class="`camp__tone--${evolutionTone(r.evolution)}`">
                  {{ evolutionLabel(r.evolution) }}
                </td>
              </tr>
            </tbody>
          </table>
          <button
            v-if="stableRows.length > 0"
            type="button"
            class="camp__link"
            :aria-expanded="showStable"
            @click="showStable = !showStable"
          >
            {{
              showStable
                ? "Masquer les tests stables"
                : `+ ${stableRows.length} test${stableRows.length > 1 ? "s" : ""} stable${stableRows.length > 1 ? "s" : ""}, toujours réussi${stableRows.length > 1 ? "s" : ""}`
            }}
          </button>
        </template>
        <p class="camp__muted">
          Chaque exécution est conservée dans le projet et partagée avec l'équipe.
        </p>
      </template>
    </template>
  </div>
</template>

<style scoped>
.camp {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.camp__crumbs,
.camp__muted {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.camp__head,
.camp__live-head,
.camp__actions,
.camp__confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.camp__confirm {
  margin: 0;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
}

.camp__mark {
  font-size: var(--text-small);
  color: var(--color-accent);
}

.camp__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.camp__state {
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.camp__spacer {
  flex: 1;
}

.camp__facts {
  display: grid;
  grid-template-columns: repeat(3, auto);
  justify-content: start;
  gap: 0.5rem 2rem;
  margin: 0;
}

.camp__facts-wide {
  grid-column: 1 / -1;
}

.camp__facts dt {
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.camp__facts dd {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
}

.camp__link {
  align-self: flex-start;
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.camp__link:hover {
  text-decoration: underline;
}

.camp__env {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: var(--control-sm);
  padding: 0 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-small);
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.camp__env[aria-pressed="true"] {
  border-color: var(--color-border-strong);
  background-color: var(--color-accent-soft);
}

.camp__link:focus-visible,
.camp__env:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.camp__ratio {
  font-family: var(--font-mono);
  color: var(--color-muted);
}

.camp__ok,
.camp__cell--passed,
.camp__tone--success {
  color: var(--color-success);
}

.camp__ko,
.camp__cell--failed,
.camp__tone--danger {
  color: var(--color-danger);
}

.camp__tone--muted,
.camp__cell--null,
.camp__cell--notRun,
.camp__cell--pending {
  color: var(--color-muted);
}

.camp__cell--running,
.camp__cell--waiting {
  color: var(--color-accent);
}

.camp__subtitle {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.75rem;
  margin: 0.5rem 0 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.camp__execs {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.camp__execs li {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.camp__bar {
  display: inline-block;
  width: 6rem;
  height: 0.375rem;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background-color: var(--color-danger-soft);
}

.camp__bar span {
  display: block;
  height: 100%;
  background-color: var(--color-success);
}

.camp__table {
  width: 100%;
  border-collapse: collapse;
}

.camp__table th[scope="col"] {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-align: left;
  text-transform: uppercase;
  color: var(--color-muted);
}

.camp__table th[scope="row"],
.camp__table td {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  font-weight: 400;
  text-align: left;
}

.camp__edit {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.camp__checks {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.camp__checks label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 1.5rem;
}

.camp__missing {
  font-size: var(--text-small);
  color: var(--color-danger);
}

.camp__live {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.camp__report-layout {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 1.5rem;
}

.camp__report {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 20rem;
  max-width: 48rem;
}

.camp__eyebrow {
  margin: 0;
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.camp__verdict {
  align-self: flex-start;
  margin: 0;
  padding: 0.125rem 0.625rem;
  border-radius: var(--radius-pill);
  font-weight: 600;
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.camp__verdict--validated {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.camp__verdict--withReserves {
  color: var(--color-accent-text);
  background-color: var(--color-accent-soft);
}

.camp__verdict--notValidated {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.camp__figures {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.camp__figures strong {
  display: block;
  font-size: var(--text-title);
  color: var(--color-text);
}

.camp__fixed {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  margin: 0;
  color: var(--color-success);
}

.camp__conclusion {
  box-sizing: border-box;
  width: 100%;
  padding: 0.375rem 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: var(--color-surface);
  resize: vertical;
}

.camp__conclusion:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.camp__aside {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 14rem;
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.camp__envs {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-small);
}

.camp__envs li {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}
</style>
