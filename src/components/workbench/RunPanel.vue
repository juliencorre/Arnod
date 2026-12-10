<script setup lang="ts">
/**
 * Run d'un dossier, d'un test ou d'un contrat (maquette 1f, `docs/plan-fin-premier-usage.md`, RU1
 * à RU6) : verdict, barre, onglets « Échecs », « Tous », « Lents », détail des assertions en
 * échec (ignorables pour ce run). Le cœur calcule tout (statuts, verdicts) ; ce composant ne fait
 * que filtrer et compter pour l'affichage.
 *
 * AM30 (5.2-e, 5.2-f) : fil d'Ariane du dossier exécuté, puis « Exécution en cours » ou « Dernière
 * exécution » ; date de fin ; « Relancer les échecs » en bouton plein.
 *
 * Étude des parcours (E9, E10, X3, X8 ; écran 5.2-f) : le titre dit « 3 en échec sur 28 », la
 * ligne dessous l'environnement du run, écrit, sans pastille (le run est passé). Une ligne porte
 * au plus sept éléments (marque, numéro d'étape, méthode, nom, code, durée, « lente ») et la cible
 * en échec une fois, dessous. La ligne choisie montre à droite la dernière exécution de sa
 * requête, celle du run (`ResultBook`, alimenté par le cœur), sans la renvoyer. « Exporter ▾ »
 * (JUnit, Allure, HTML) et « Copier la commande » dans l'en-tête.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import AgentAnalysis from "@/components/agent/AgentAnalysis.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import { KIND_LABELS } from "@/lib/flow";
import { formatBytes, formatDuration, formatFinished } from "@/lib/format";
import { envSwatch } from "@/lib/environments";
import { bodyPathOf } from "@/lib/sent";
import { onTablistKeydown } from "@/lib/tablist";
import { useContractsStore } from "@/stores/contracts";
import { useRunsStore, type LineResult } from "@/stores/runs";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type {
  AssertionResult,
  BodyToken,
  CaseResult,
  HookPhase,
  ReportFormat,
  RunItem,
  RunItemStatus,
} from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

const workbench = useWorkbenchStore();
const runs = useRunsStore();
const contracts = useContractsStore();
const toasts = useToastStore();
const guard = useGuard();
const sideTitleId = useId();
const helpId = useId();
const run = computed(() => workbench.runs[props.projectId] ?? null);

/** Fil d'Ariane (AM30) : la section, le contrat ou les dossiers, puis l'état de l'exécution. */
const crumbs = computed<string[]>(() => {
  const current = run.value;
  if (!current) return [];
  const place = current.contract
    ? ["Contrats de service", current.contract]
    : ["Référentiel de tests", ...current.folder.split("/").filter((s) => s !== "")];
  return [...place, current.finished ? "Dernière exécution" : "Exécution en cours"];
});

/** État d'une ligne, en mots : la marque ne le dit pas seule (jamais la couleur seule). */
const LABELS: Record<RunItemStatus, string> = {
  pending: "En attente",
  running: "En cours",
  passed: "Réussie",
  failed: "Échec",
  error: "Erreur",
  cancelled: "Annulée",
  skipped: "Non jouée",
};

const MARKS: Record<RunItemStatus, string> = {
  pending: "·",
  running: "…",
  passed: "✓",
  failed: "✕",
  error: "✕",
  cancelled: "–",
  skipped: "–",
};

/** Identifiant du résultat de conformité au contrat lié (`CONTRACT_CHECK`). */
const CONTRACT_CHECK = "contrat";

const isBad = (item: RunItem): boolean => item.status === "failed" || item.status === "error";

const counts = computed(() => {
  const items = run.value?.items ?? [];
  return {
    total: items.length,
    done: items.filter((i) => !["pending", "running"].includes(i.status)).length,
    passed: items.filter((i) => i.status === "passed").length,
    bad: items.filter(isBad).length,
    skipped: items.filter((i) => i.status === "skipped").length,
    slow: items.filter((i) => i.slow).length,
  };
});

const plural = (count: number, word: string): string =>
  `${String(count)} ${word}${count > 1 ? "s" : ""}`;

/**
 * Verdict en titre (5.2-f, § 12.3) : « 3 en échec sur 28 » ; tout réussi, « 28 réussies sur 28 » ;
 * en cours, l'avancement. `bad` : la part en échec, en rouge.
 */
const verdict = computed<{ bad: string | null; rest: string }>(() => {
  const current = run.value;
  const { done, total, passed, bad, skipped } = counts.value;
  if (!current) return { bad: null, rest: "" };
  if (!current.finished) return { bad: null, rest: `En cours · ${String(done)}/${String(total)}` };
  if (current.cancelled) return { bad: null, rest: `Annulé · ${String(done)}/${String(total)}` };
  if (bad > 0) return { bad: `${String(bad)} en échec`, rest: ` sur ${String(total)}` };
  const skippedText = skipped > 0 ? ` · ${plural(skipped, "non jouée")}` : "";
  return { bad: null, rest: `${plural(passed, "réussie")} sur ${String(total)}${skippedText}` };
});

/** Environnement du run, écrit (X8), avec sa couleur s'il existe encore. */
const environment = computed(() => {
  const name = run.value?.environment ?? "";
  const env = workbench.environments[props.projectId]?.environments.find((e) => e.name === name);
  return { name, color: env?.color ?? null };
});

/** Ligne `run #3 · 8 en même temps · 4,1 s · aujourd'hui 10:42` (RU1), après l'environnement. */
const meta = computed(() => {
  const current = run.value;
  if (!current) return "";
  const parts = [
    current.number > 0 ? `run #${String(current.number)}` : "run",
    `${String(current.concurrency)} en même temps`,
  ];
  if (current.finishedAt !== null) {
    parts.push(formatDuration(Math.max(0, current.finishedAt - current.startedAt)));
    parts.push(formatFinished(current.finishedAt));
  }
  return parts.join(" · ");
});

/** Parts de la barre, en pourcentage du total. */
const bar = computed(() => {
  const { total, passed, bad } = counts.value;
  if (total === 0) return { passed: 0, bad: 0 };
  return { passed: (passed / total) * 100, bad: (bad / total) * 100 };
});

// --- En-tête : « Copier la commande », « Exporter ▾ » (E9, E10) ------------------------------

/** La commande `arnod run` d'un dossier ou d'un test ; un contrat n'en a pas. */
const command = computed(() => run.value !== null && run.value.contract === null);

const EXPORTS: { id: ReportFormat; label: string }[] = [
  { id: "junit", label: "JUnit (XML)" },
  { id: "allure", label: "Allure (dossier allure-results)" },
  { id: "html", label: "HTML" },
];
const exportItems: MenuItem[] = EXPORTS.map((e) => ({ id: e.id, label: e.label }));

function copyCommand(): void {
  const current = run.value;
  if (!current) return;
  guard(() => workbench.copyCommand(props.projectId, current.folder, current.environment));
}

function exportReport(id: string): void {
  const current = run.value;
  const format = EXPORTS.find((e) => e.id === id);
  if (!current || !format) return;
  guard(async () => {
    const written = await runs.exportReport(props.projectId, current.id, format.id);
    if (written !== null) toasts.show(`✓ Rapport ${format.label} enregistré : ${written}`);
  });
}

// --- Onglets et filtres (RU2) --------------------------------------------------------------

type View = "failures" | "all" | "slow";
const chosen = ref<View | null>(null);

// Un autre run remet les filtres et la ligne choisie à zéro.
watch(
  () => run.value?.id,
  () => {
    chosen.value = null;
    picked.value = null;
  },
);

/** Onglet affiché : « Échecs » par défaut quand le run terminé en a, sinon « Tous ». */
const view = computed<View>(
  () => chosen.value ?? (run.value?.finished && counts.value.bad > 0 ? "failures" : "all"),
);

const tabs = computed<{ id: View; label: string; count: number }[]>(() => [
  { id: "failures", label: "Échecs", count: counts.value.bad },
  { id: "all", label: "Tous", count: counts.value.total },
  { id: "slow", label: "Lents", count: counts.value.slow },
]);

const shown = computed(() =>
  (run.value?.items ?? []).filter((item) => {
    if (view.value === "failures" && !isBad(item)) return false;
    return view.value !== "slow" || item.slow;
  }),
);

// --- Détail des échecs (RU3, VT2) ----------------------------------------------------------

const label = (check: AssertionResult): string =>
  check.target === CONTRACT_CHECK ? "conformité au contrat" : check.target || check.id;

const isContractCheck = (check: AssertionResult): boolean =>
  check.id === CONTRACT_CHECK || check.target === CONTRACT_CHECK;

const isContractRun = computed(() => (run.value?.contract ?? null) !== null);

/**
 * Cible écrite sur une ligne en échec : dans le run d'un contrat, la conformité ne se répète pas
 * ligne à ligne (S4) ; elle est écrite une fois, à droite, pour la ligne choisie.
 */
const lineLabel = (check: AssertionResult): string | null =>
  isContractRun.value && isContractCheck(check) ? null : label(check);

const failures = (item: RunItem): AssertionResult[] =>
  item.assertions.filter((a) => !a.passed && !a.ignored);

const ignored = (item: RunItem): AssertionResult[] =>
  item.assertions.filter((a) => !a.passed && a.ignored);

/** Phases d'un Avant / Après (4.7-c). */
const HOOK_LABELS: Record<HookPhase, string> = {
  beforeAll: "Avant le dossier",
  beforeEach: "Avant chaque test",
  afterEach: "Après chaque test",
  afterAll: "Après le dossier",
};

/** Cas dépliés (4.7-b bis). */
const openCases = ref<string[]>([]);

function toggleCases(path: string): void {
  openCases.value = openCases.value.includes(path)
    ? openCases.value.filter((p) => p !== path)
    : [...openCases.value, path];
}

function firstBadCase(item: RunItem): CaseResult | null {
  return item.cases.find((c) => c.status !== "passed") ?? null;
}

function casesPassed(item: RunItem): number {
  return item.cases.filter((c) => c.status === "passed").length;
}

/** Raison de l'échec d'un cas : sa première assertion en échec, ou son erreur. */
function caseReason(found: CaseResult | null): string {
  if (!found) return "";
  if (found.error !== null) return found.error;
  const check = found.assertions.find((a) => !a.passed && !a.ignored);
  if (!check) return "en échec";
  return `${check.target} ${check.message ?? ""}`.trim();
}

const EMPTY: Record<View, string> = {
  failures: "Aucun échec.",
  all: "Aucune requête.",
  slow: "Aucune requête lente.",
};

// --- Ligne choisie et sa dernière exécution (E9) -------------------------------------------

/** Ligne choisie (par son chemin) ; sans choix, le premier échec montré, sinon la première. */
const picked = ref<string | null>(null);
const line = computed<RunItem | null>(() => {
  const list = shown.value;
  return list.find((item) => item.path === picked.value) ?? list.find(isBad) ?? list[0] ?? null;
});

/** Conformité au contrat de la ligne choisie, écrite une fois à droite dans le run d'un contrat (S4). */
const conformity = computed<AssertionResult | null>(() =>
  isContractRun.value ? (line.value?.assertions.find(isContractCheck) ?? null) : null,
);

/** Une ligne qui joue une requête du projet (pas une étape d'une autre nature : `#`). */
const playsRequest = (item: RunItem): boolean =>
  !item.path.includes("#") && (item.kind === "request" || item.kind === "wait");

const lastExecution = ref<LineResult | null>(null);
/** Lecture en cours : une réponse arrivée après une lecture plus récente est ignorée. */
let reading = 0;

watch(
  () => [line.value?.path, line.value?.status, run.value?.revision] as const,
  async () => {
    const current = line.value;
    const ticket = ++reading;
    if (!current || !playsRequest(current) || current.status === "skipped") {
      lastExecution.value = null;
      return;
    }
    try {
      const found = await runs.lineResult(props.projectId, current.path);
      if (ticket === reading) lastExecution.value = found;
    } catch {
      if (ticket === reading) lastExecution.value = null;
    }
  },
  { immediate: true },
);

const response = computed(() => lastExecution.value?.result?.outcome?.response ?? null);

/** Valeurs lues par les assertions en échec de la ligne, surlignées dans le corps. */
const readPaths = computed(
  () =>
    new Set(
      (line.value ? failures(line.value) : [])
        .map((check) => bodyPathOf(check.target))
        .filter((path) => path !== null),
    ),
);

const READ_TITLE = "Valeur lue par l'assertion en échec";

function readByFailure(token: BodyToken): boolean {
  return token.path !== undefined && token.kind !== "key" && readPaths.value.has(token.path);
}

const helpOpen = ref(false);

function openLine(item: RunItem): void {
  if (item.kind === "template") void workbench.openFolder(props.projectId, item.path);
  else if (playsRequest(item)) void workbench.openRequest(props.projectId, item.path);
  else if (item.test !== null) void workbench.openTest(props.projectId, item.test);
}
</script>

<template>
  <section v-if="run" class="run" aria-label="Run">
    <h2 class="run__title">
      <template v-for="(crumb, index) in crumbs" :key="index"
        ><span v-if="index > 0" class="run__sep" aria-hidden="true"> / </span
        ><span :class="{ 'run__crumb--current': index === crumbs.length - 1 }">{{
          crumb
        }}</span></template
      >
    </h2>
    <header class="run__head">
      <div class="run__intro">
        <p class="run__progress" role="status">
          <span v-if="verdict.bad" class="run__bad">{{ verdict.bad }}</span>{{ verdict.rest }}
        </p>
        <p class="run__meta">
          sur
          <span class="run__env"
            ><span
              v-if="environment.color"
              class="run__dot"
              :style="{ background: envSwatch(environment.color) }"
              aria-hidden="true"
            />{{ environment.name }}</span
          >
          · {{ meta }}
        </p>
      </div>
      <span class="run__spacer" />
      <BaseButton v-if="command" variant="link" @click="copyCommand">Copier la commande</BaseButton>
      <BaseMenu
        v-if="run.finished && counts.total > 0"
        :items="exportItems"
        label="Exporter le rapport du run"
        align="end"
        @select="exportReport"
      >
        <template #trigger="{ attrs }">
          <button type="button" class="run__export" v-bind="attrs">
            Exporter <span aria-hidden="true">▾</span>
          </button>
        </template>
      </BaseMenu>
      <BaseButton v-if="!run.finished" @click="guard(() => workbench.cancelRun(projectId))"
        >Annuler</BaseButton
      >
      <BaseButton
        v-else-if="counts.bad > 0"
        variant="primary"
        @click="guard(() => workbench.retryFailures(projectId))"
      >
        Relancer les échecs
      </BaseButton>
    </header>

    <div v-if="counts.total > 0" class="run__bar" aria-hidden="true">
      <span class="run__bar-passed" :style="{ width: `${bar.passed}%` }" />
      <span class="run__bar-bad" :style="{ width: `${bar.bad}%` }" />
    </div>

    <p v-if="counts.total === 0" class="run__empty">Aucune requête à exécuter dans ce dossier.</p>

    <template v-else>
      <div
        role="tablist"
        aria-label="Requêtes du run"
        class="run__tabs"
        @keydown="onTablistKeydown"
      >
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          role="tab"
          class="run__tab"
          :aria-selected="view === tab.id"
          :tabindex="view === tab.id ? 0 : -1"
          @click="chosen = tab.id"
        >
          {{ tab.label }} <span class="run__tab-count">{{ tab.count }}</span>
        </button>
      </div>

      <div class="run__body">
        <div role="tabpanel" class="run__card" :aria-label="tabs.find((t) => t.id === view)?.label">
          <p v-if="shown.length === 0" class="run__none">{{ EMPTY[view] }}</p>
          <ul v-else class="run__items">
            <li
              v-for="item in shown"
              :key="item.path"
              class="run__item"
              :class="[`run__item--${item.status}`, { 'run__item--chosen': line === item }]"
            >
              <span class="run__mark" :title="LABELS[item.status]" aria-hidden="true">{{
                MARKS[item.status]
              }}</span>
              <span
                class="run__step"
                :title="item.step === null ? undefined : `Étape ${item.step}`"
                :aria-label="item.step === null ? undefined : `Étape ${item.step}`"
                >{{ item.step ?? "" }}</span
              >
              <span
                v-if="item.kind === 'request'"
                class="run__method"
                :class="`run__method--${item.method.toLowerCase()}`"
                >{{ item.method }}</span
              >
              <span v-else class="run__kind">{{ KIND_LABELS[item.kind] }}</span>
              <span class="run__label">
                <span
                  v-if="item.hook !== null"
                  class="run__hook"
                  :title="`${HOOK_LABELS[item.hook]} de ${item.folder ?? ''}`"
                  >{{ HOOK_LABELS[item.hook] }}</span
                >
                <button
                  type="button"
                  class="run__name"
                  :aria-current="line === item ? 'true' : undefined"
                  @click="picked = item.path"
                  @dblclick="openLine(item)"
                >
                  {{ item.name }}
                </button>
                <span class="run__status visually-hidden">{{ LABELS[item.status] }}</span>
              </span>
              <span class="run__info" :title="item.kind === 'request' ? 'Code HTTP' : undefined">{{
                item.kind === "request" ? (item.httpStatus ?? "") : (item.detail ?? "")
              }}</span>
              <span class="run__info">{{
                item.durationMs === null ? "" : formatDuration(item.durationMs)
              }}</span>
              <span class="run__tag"><span v-if="item.slow" class="run__slow">lente</span></span>

              <div
                v-if="
                  item.error ||
                  item.cases.length > 0 ||
                  failures(item).length + ignored(item).length > 0
                "
                class="run__details"
              >
                <p v-if="item.error" class="run__error">{{ item.error }}</p>
                <!-- V4 (4.7-b bis) : le test compte une fois ; son détail par cas s'ouvre ici. -->
                <template v-if="item.cases.length > 0">
                  <p v-if="firstBadCase(item)" class="run__error">
                    ✕ cas {{ firstBadCase(item)?.number }} ·
                    {{
                      firstBadCase(item)
                        ?.values.map(([k, v]) => `${k} ${v}`)
                        .join(" · ")
                    }}
                    —
                    {{ caseReason(firstBadCase(item)) }}
                  </p>
                  <p class="run__cases-line">
                    {{ casesPassed(item) }} cas réussis sur {{ item.cases.length }} ·
                    <button
                      type="button"
                      class="run__link"
                      :aria-expanded="openCases.includes(item.path)"
                      @click="toggleCases(item.path)"
                    >
                      Voir les {{ item.cases.length }} cas
                    </button>
                  </p>
                  <ul v-if="openCases.includes(item.path)" class="run__cases">
                    <li v-for="c in item.cases" :key="c.number" class="run__case">
                      <span :class="c.status === 'passed' ? 'run__case--ok' : 'run__case--ko'">{{
                        c.status === "passed" ? "✓" : "✕"
                      }}</span>
                      cas {{ c.number }} · {{ c.values.map(([k, v]) => `${k} ${v}`).join(" · ") }}
                      <span v-if="c.httpStatus !== null" class="run__info">{{ c.httpStatus }}</span>
                      <span v-if="c.status !== 'passed'" class="run__error"
                        >— {{ caseReason(c) }}</span
                      >
                    </li>
                  </ul>
                </template>
                <ul v-if="failures(item).length + ignored(item).length > 0" class="run__checks">
                  <li v-for="check in failures(item)" :key="check.id" class="run__failure">
                    <span class="run__error"
                      ><template v-if="lineLabel(check) !== null"
                        ><span class="run__target">{{ lineLabel(check) }}</span> — </template
                      >{{ check.message ?? "en échec" }}</span
                    >
                    <button
                      type="button"
                      class="run__link"
                      :aria-label="`Ignorer ${label(check)} pour ce run`"
                      @click="guard(() => workbench.ignoreInRun(projectId, item.path, check.id))"
                    >
                      Ignorer pour ce run
                    </button>
                  </li>
                  <li v-for="check in ignored(item)" :key="check.id" class="run__ignored">
                    {{ label(check) }} : ignorée pour ce run
                  </li>
                </ul>
              </div>
            </li>
          </ul>
        </div>

        <aside class="run__side" :aria-labelledby="sideTitleId">
          <div class="run__side-head">
            <h3 :id="sideTitleId" class="run__side-title">Dernière exécution · ce run</h3>
            <!-- X3 : l'aide derrière un « ? », à droite du titre, ouverte au clavier. -->
            <button
              type="button"
              class="run__help"
              aria-label="Aide : la ligne du run devient la dernière exécution de la requête"
              :aria-expanded="helpOpen"
              :aria-controls="helpId"
              @click="helpOpen = !helpOpen"
            >
              ?
            </button>
          </div>
          <p v-show="helpOpen" :id="helpId" class="run__side-help">
            La ligne choisie devient la dernière exécution de sa requête : l'ouvrir montre cette
            réponse, sans la renvoyer.
          </p>
          <div v-if="line" class="run__side-body">
            <p class="run__side-name">
              <span
                v-if="line.kind === 'request'"
                class="run__method"
                :class="`run__method--${line.method.toLowerCase()}`"
                >{{ line.method }}</span
              >
              <span v-else class="run__kind">{{ KIND_LABELS[line.kind] }}</span>
              <b>{{ line.name }}</b>
            </p>
            <template v-if="response">
              <p class="run__side-status">
                <span
                  class="run__code"
                  :class="response.status < 400 ? 'run__code--ok' : 'run__code--ko'"
                  >{{ response.status }} {{ response.statusText }}</span
                >
                <span>{{ formatDuration(response.totalMs) }}</span>
                <span>{{ formatBytes(response.sizeBytes) }}</span>
              </p>
              <p class="run__side-label">Corps</p>
              <div
                v-if="lastExecution?.body"
                class="run__code-body"
                role="region"
                tabindex="0"
                aria-label="Corps de la réponse"
              >
                <div
                  v-for="(tokens, n) in lastExecution.body.lines"
                  :key="n"
                  class="run__code-line"
                >
                  <span
                    v-for="(token, t) in tokens"
                    :key="t"
                    :class="['tok--' + token.kind, { 'tok--read': readByFailure(token) }]"
                    :title="readByFailure(token) ? READ_TITLE : undefined"
                    >{{ token.text }}</span
                  >
                </div>
              </div>
            </template>
            <p v-else-if="lastExecution?.result?.error" class="run__error">
              {{ lastExecution.result.error }}
            </p>
            <p v-else-if="line.status === 'skipped'" class="run__side-help">
              Non jouée : une étape précédente du test a échoué.
            </p>
            <div v-if="isContractRun && playsRequest(line)" class="run__conformity">
              <p class="run__side-label">Conformité au contrat</p>
              <p v-if="conformity" class="run__conformity-line">
                <span
                  class="run__mark"
                  :class="conformity.passed ? 'run__mark--ok' : 'run__mark--ko'"
                  aria-hidden="true"
                  >{{ conformity.passed ? "✓" : "✕" }}</span
                >
                {{ conformity.passed ? "Conforme" : (conformity.message ?? "Écart au contrat") }}
              </p>
              <BaseButton
                variant="link"
                class="run__operation"
                @click="contracts.showOperation(projectId, line.path)"
                >Voir l'opération</BaseButton
              >
            </div>
            <!-- V9 lot A (4.10-d) : l'agent analyse l'échec de la ligne. -->
            <AgentAnalysis
              v-if="playsRequest(line) && isBad(line) && lastExecution?.result"
              :key="line.path"
              :project-id="projectId"
              :path="line.path"
            />
            <div class="run__side-actions">
              <BaseButton v-if="playsRequest(line)" @click="openLine(line)"
                >Ouvrir la requête</BaseButton
              >
              <BaseButton
                v-if="line.test !== null && (!playsRequest(line) || isBad(line))"
                class="run__open-test"
                @click="workbench.openTest(projectId, line.test)"
                >Ouvrir le test</BaseButton
              >
            </div>
          </div>
        </aside>
      </div>
    </template>
  </section>
  <p v-else class="run-none">
    Aucun run pour l'instant : ▶ sur la ligne du projet ou « Exécuter le dossier » dans la barre
    latérale.
  </p>
</template>

<style scoped>
.run-none {
  margin: 2rem 0;
  text-align: center;
  color: var(--color-muted);
}

.run {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.25rem 0;
  container-type: inline-size;
}

/* Fil d'Ariane, au-dessus du verdict (AM30). */
.run__title {
  margin: 0;
  font-size: var(--text-body);
  font-weight: 400;
  color: var(--color-muted);
}

.run__crumb--current {
  font-weight: 600;
  color: var(--color-text);
}

.run__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.75rem;
}

.run__intro {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

/* Verdict en titre (5.2-f) : « 3 en échec » en rouge, « sur 28 » en texte. */
.run__progress {
  margin: 0;
  font-size: var(--text-display);
  font-weight: 600;
  color: var(--color-text);
}

.run__bad {
  color: var(--color-danger);
}

.run__meta {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

/* L'environnement du run, écrit (X8) : sa couleur et son nom, sans pastille. */
.run__env {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  font-weight: 600;
  color: var(--color-text);
}

.run__dot {
  width: 0.625rem;
  height: 0.625rem;
  border-radius: var(--radius-sm);
}

.run__spacer {
  flex: 1;
}

.run__export {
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

.run__export:hover,
.run__export[aria-expanded="true"] {
  background-color: var(--color-chip);
}

.run__bar {
  display: flex;
  height: 0.5rem;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--color-border);
}

.run__bar-passed {
  background: var(--color-success);
}

.run__bar-bad {
  background: var(--color-danger);
}

.run__empty,
.run__none {
  margin: 0.5rem 0;
  color: var(--color-muted);
}

.run__none {
  padding: 0 0.75rem;
}

/* Onglets « Échecs · Tous · Lents », compteurs en pastille. */
.run__tabs {
  display: flex;
  gap: 0.25rem;
  border-bottom: 1px solid var(--color-border);
}

.run__tab {
  min-height: var(--control-md);
  padding: 0 0.5rem;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  font: inherit;
  color: var(--color-muted);
  cursor: pointer;
}

.run__tab[aria-selected="true"] {
  border-bottom-color: var(--color-accent);
  font-weight: 600;
  color: var(--color-text);
}

.run__tab-count {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.run__body {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(16rem, 2fr);
  gap: 0.75rem;
  align-items: start;
}

@container (max-width: 44rem) {
  .run__body {
    grid-template-columns: minmax(0, 1fr);
  }
}

.run__card,
.run__side {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.run__items,
.run__checks {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Une ligne, sept éléments au plus : marque, étape, méthode, nom, code, durée, « lente ». */
.run__item {
  display: grid;
  grid-template-columns: 1rem 1.25rem 4rem minmax(0, 1fr) 2.5rem 4rem auto;
  gap: 0.125rem 0.5rem;
  align-items: center;
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid var(--color-border);
}

.run__item:last-child {
  border-bottom: 0;
}

.run__item--chosen {
  background-color: var(--color-accent-soft);
}

.run__mark {
  font-weight: 600;
  text-align: center;
  color: var(--color-muted);
}

.run__item--passed .run__mark {
  color: var(--color-success);
}

.run__item--failed .run__mark,
.run__item--error .run__mark {
  color: var(--color-danger);
}

.run__step {
  font: var(--text-caption) var(--font-mono);
  text-align: right;
  color: var(--color-muted);
}

.run__method {
  font: 700 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.run__method--get {
  color: var(--color-success);
}

.run__method--post,
.run__method--put,
.run__method--patch {
  color: var(--color-link);
}

.run__method--delete {
  color: var(--color-danger);
}

.run__kind,
.run__hook {
  justify-self: start;
  padding: 0 0.375rem;
  border-radius: var(--radius-sm);
  font: 600 var(--text-caption) var(--font-mono);
  text-transform: uppercase;
  color: var(--color-family-jobs-text);
  background: var(--color-family-jobs-bg);
}

.run__hook {
  margin-right: 0.375rem;
  text-transform: none;
  color: var(--color-family-data-text);
  background: var(--color-family-data-bg);
}

.run__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.run__name {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  color: var(--color-text);
  text-align: left;
  cursor: pointer;
}

.run__name:hover {
  text-decoration: underline;
}

.run__info {
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.run__tag {
  min-width: 2.5rem;
}

.run__slow {
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.run__item--skipped .run__name {
  color: var(--color-muted);
}

/* La cible en échec, écrite une fois sous la ligne (5.2-f). */
.run__details {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  grid-column: 3 / -1;
}

.run__checks {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.run__failure {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.run__error {
  margin: 0;
  font: var(--text-small) var(--font-mono);
  color: var(--color-danger);
}

/* La cible en couleur de texte, le message en rouge (5.2-f). */
.run__target {
  color: var(--color-text);
}

.run__ignored {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.run__link {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-link);
  cursor: pointer;
}

.run__link:hover {
  text-decoration: underline;
}

.run__cases-line {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.run__cases {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-small);
}

.run__case--ok {
  color: var(--color-success);
}

.run__case--ko {
  color: var(--color-danger);
}

/* Côté droit : la dernière exécution de la ligne choisie, celle du run (E9). */
.run__side {
  display: flex;
  flex-direction: column;
}

.run__side-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid var(--color-border);
  background-color: var(--color-sidebar);
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
}

.run__side-title {
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.run__help {
  display: inline-grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
  background-color: var(--color-surface);
  cursor: pointer;
}

.run__help[aria-expanded="true"] {
  border-color: var(--color-border-control);
  color: var(--color-text);
}

.run__side-help {
  margin: 0;
  padding: 0.5rem 0.75rem 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.run__side-body {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem;
}

.run__side-name,
.run__side-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
}

.run__side-status {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.run__code {
  padding: 0 0.5rem;
  border-radius: var(--radius-pill);
  font: 600 var(--text-small) var(--font-mono);
}

.run__code--ok {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.run__code--ko {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.run__side-label {
  margin: 0;
  font: 600 var(--text-caption) var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.run__code-body {
  max-height: 22rem;
  margin: 0;
  overflow: auto;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-family: var(--editor-font);
  font-size: var(--editor-font-size);
  background-color: var(--color-bg);
}

.run__code-line {
  min-height: 1lh;
  white-space: pre;
}

.tok--string,
.tok--attrValue {
  color: var(--color-code-string);
}

.tok--number {
  color: var(--color-code-number);
}

.tok--literal {
  color: var(--color-code-keyword);
}

.tok--tag {
  color: var(--color-code-tag);
}

.tok--attr {
  color: var(--color-code-attr);
}

.tok--punct,
.tok--comment {
  color: var(--color-muted);
}

/* Valeur lue par l'assertion en échec (5.2-f). */
.tok--read {
  border-radius: var(--radius-sm);
  background-color: var(--color-match);
}

/* Conformité au contrat de la ligne choisie (3.1-g). */
.run__conformity {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.25rem;
}

.run__conformity-line {
  margin: 0;
}

.run__mark--ok {
  color: var(--color-success);
}

.run__mark--ko {
  color: var(--color-danger);
}

.run__side-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

:is(.run__tab, .run__name, .run__link, .run__export, .run__help, .run__code-body):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
