<script setup lang="ts">
/**
 * Rapport d'import (2.3-f, docs/plan-mvp-c-import-bruno.md), sous la barre commune : ce qui a été
 * repris (comptes), ce qui est signalé avec son fichier d'origine (« À reprendre »), des exemples
 * convertis sans code, et le détail de l'élément choisi : avant (Bruno), après (dans Arnod). Le
 * rapport est calculé par le cœur et gardé sur le poste. La barre n'a pas d'action principale :
 * celle de l'élément choisi est la seule pleine.
 *
 * AM42 : un script non repris se remplace par une assertion (retiré du fichier, la requête
 * s'ouvre sur une assertion ajoutée) ou s'accepte sans lui (retiré, marqué « repris ») ;
 * « Annuler » dans la notification.
 *
 * Postman (2.3-d, V4-P) : « À vérifier · N » ; un script gardé s'exécute déjà, « Marquer comme
 * vérifié » retire le repère sans toucher au fichier.
 *
 * SoapUI (2.3-e, V5 lot C) : « À réécrire · N » liste les étapes Groovy (les autres points
 * suivent), les correspondances SoapUI → Arnod, et pour l'étape choisie le script d'origine et
 * la proposition sans code d'Arnod : « Accepter la proposition » ou « Réécrire en JavaScript ».
 */
import { computed, nextTick, onMounted, ref, useId, useTemplateRef, watch } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import PageBar from "@/components/ui/PageBar.vue";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { countLabel, formatDayTime } from "@/lib/format";
import {
  FORMAT_LABELS,
  KIND_TAGS,
  SOAPUI_MAPPINGS,
  STATUS_HEADLINES,
  STATUS_LABELS,
  TOOL_NAMES,
  isScript,
  originLabel,
  originalBlock,
  reportHelp,
  rewriteLabel,
} from "@/lib/imports";
import { vTitleIfCut } from "@/lib/truncate";
import { useImportStore } from "@/stores/imports";
import { useSidebarStore } from "@/stores/sidebar";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ImportReportItem } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

/** Lignes montrées avant « … N autres ». */
const SHOWN = 5;

const imports = useImportStore();
const workbench = useWorkbenchStore();
const toasts = useToastStore();
const sidebar = useSidebarStore();
const guard = useGuard();
const pageCrumbs = usePageCrumbs();
const project = computed(() => pageCrumbs.ofProject(props.projectId));
const titleId = useId();
const root = useTemplateRef<HTMLElement>("root");
const narrow = useNarrow(() => root.value, 44);
const list = useTemplateRef<HTMLElement>("list");

const report = computed(() => imports.reports[props.projectId] ?? null);
const loaded = ref(false);
const selected = ref(0);
const expanded = ref(false);

async function load(): Promise<void> {
  loaded.value = false;
  try {
    if (imports.reports[props.projectId] === undefined) await imports.load(props.projectId);
  } catch (error) {
    toasts.showError(error);
  } finally {
    loaded.value = true;
  }
}

onMounted(load);
watch(() => props.projectId, load);

const items = computed(() => report.value?.items ?? []);
const soapui = computed(() => report.value?.format === "soapui");
/** Ordre des lignes (indices dans le rapport) : pour SoapUI, les étapes Groovy d'abord. */
const order = computed(() => {
  const all = items.value.map((_, index) => index);
  if (!soapui.value) return all;
  const groovy = (i: number): boolean => items.value[i]?.kind === "groovy";
  return [...all.filter(groovy), ...all.filter((i) => !groovy(i))];
});
const visible = computed(() =>
  (expanded.value ? order.value : order.value.slice(0, SHOWN)).map((index) => ({
    index,
    item: items.value[index] as ImportReportItem,
  })),
);
const current = computed(() => items.value[selected.value] ?? null);
// La première ligne montrée est choisie à la lecture d'un rapport (SoapUI : une étape Groovy).
watch(
  () => report.value?.importedAt,
  () => {
    selected.value = order.value[0] ?? 0;
  },
  { immediate: true },
);

/** « collection Bruno · 12 fichiers .bru · dossier « Boutique API » · 13 nov., 14:02 ». */
const origin = computed(() => {
  const r = report.value;
  if (!r) return "";
  const parts = [FORMAT_LABELS[r.format]];
  if (r.format === "bruno") parts.push(countLabel(r.sourceFiles, "fichier .bru", "fichiers .bru"));
  if (r.folder) parts.push(`dossier « ${r.folder} »`);
  parts.push(formatDayTime(r.importedAt));
  return parts.join(" · ");
});

const stats = computed(() => {
  const c = report.value?.counts;
  if (!c) return [];
  if (soapui.value) {
    return [
      { value: c.contracts, label: c.contracts > 1 ? "contrats WSDL" : "contrat WSDL" },
      { value: c.folders, label: "dossiers et tests" },
      { value: c.requests, label: c.requests > 1 ? "étapes SOAP" : "étape SOAP" },
      {
        value: c.assertions,
        label: c.assertions > 1 ? "assertions sans code" : "assertion sans code",
      },
      { value: c.rewrites, label: c.rewrites > 1 ? "étapes à réécrire" : "étape à réécrire" },
      {
        value: c.proposals,
        label: c.proposals > 1 ? "réécritures proposées" : "réécriture proposée",
      },
    ];
  }
  return [
    { value: c.folders, label: c.folders > 1 ? "dossiers" : "dossier" },
    { value: c.requests, label: c.requests > 1 ? "requêtes" : "requête" },
    { value: c.environments, label: c.environments > 1 ? "environnements" : "environnement" },
    {
      value: c.assertions,
      label: c.assertions > 1 ? "assertions sans code" : "assertion sans code",
    },
    { value: c.extractions, label: c.extractions > 1 ? "extractions" : "extraction" },
    {
      value: c.secrets,
      label: c.secrets > 1 ? "secrets en variables locales" : "secret en variable locale",
    },
  ];
});

function select(index: number): void {
  selected.value = index;
}

async function focusRow(index: number): Promise<void> {
  await nextTick();
  list.value?.querySelectorAll<HTMLElement>("[data-row]")[index]?.focus();
}

/** Flèches haut et bas, Début et Fin : la ligne suivante est choisie et prend le focus. */
function onKeydown(event: KeyboardEvent, position: number): void {
  const index = position;
  const last = visible.value.length - 1;
  const target =
    event.key === "ArrowDown"
      ? Math.min(index + 1, last)
      : event.key === "ArrowUp"
        ? Math.max(index - 1, 0)
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? last
            : null;
  if (target === null) return;
  event.preventDefault();
  select(visible.value[target]?.index ?? 0);
  void focusRow(target);
}

async function openRequest(path: string): Promise<void> {
  await workbench.openRequest(props.projectId, path);
}

const postman = computed(() => report.value?.format === "postman");

/** Étape Groovy choisie (2.3-e) et sa proposition. */
const rewrite = computed(() => (current.value?.kind === "groovy" ? current.value : null));
const proposal = computed(() => rewrite.value?.proposal ?? null);
const proposed = computed(
  () =>
    proposal.value !== null &&
    proposal.value.total > 0 &&
    proposal.value.covered === proposal.value.total &&
    proposal.value.rows.length > 0,
);
/** Nom du test de l'étape (dernier segment de son chemin), pour la note. */
const testName = computed(() => {
  const step = rewrite.value?.step;
  if (!step || step.phase !== undefined) return null;
  return step.path.split("/").pop() ?? step.path;
});
/** Titre de la liste, et combien elle signale d'éléments. */
const heading = computed(() => {
  const counts = report.value?.counts;
  if (soapui.value) {
    const proposals = countLabel(
      counts?.proposals ?? 0,
      "proposition sans code",
      "propositions sans code",
    );
    return { name: "À réécrire", count: `${String(counts?.rewrites ?? 0)} · ${proposals}` };
  }
  if (postman.value) return { name: "À vérifier", count: String(toCheckCount.value) };
  return { name: "À reprendre", count: String(items.value.length) };
});
/** « 1 instruction sur 3 a un équivalent » : pourquoi rien n'est proposé. */
const uncovered = computed(() => {
  const covered = proposal.value?.covered ?? 0;
  const count = countLabel(covered, "instruction", "instructions");
  return `${count} sur ${String(proposal.value?.total ?? 0)} ${covered > 1 ? "ont" : "a"} un équivalent`;
});

function rewriteStep(choice: "proposal" | "javascript"): void {
  const index = selected.value;
  guard(() => imports.resolveScript(props.projectId, index, choice));
}

function openStep(): void {
  const step = rewrite.value?.step;
  if (step) guard(() => imports.openStep(props.projectId, step));
}

const before = computed(() =>
  current.value && report.value ? originalBlock(current.value, report.value.format) : null,
);

/** Script à reprendre : remplacé par une assertion (s'il est d'une requête) ou accepté. */
const pendingScript = computed(
  () => current.value !== null && isScript(current.value) && current.value.status === "notRun",
);

/** Script Postman gardé, à vérifier (2.3-d). */
const toVerify = computed(
  () => current.value !== null && isScript(current.value) && current.value.status === "toCheck",
);

/** « À vérifier · N » d'un rapport Postman : les éléments marqués à vérifier. */
const toCheckCount = computed(() => items.value.filter((i) => i.status === "toCheck").length);

/** « Marquer comme vérifié » : le script reste et s'exécute, le repère disparaît. */
function verifyScript(): void {
  const index = selected.value;
  guard(() => imports.resolveScript(props.projectId, index, "verified"));
}

/** « Remplacer par une assertion… » : le script quitte le fichier, l'assertion s'ajoute. */
function replaceScript(): void {
  const item = current.value;
  const request = item?.request ?? null;
  if (!item || request === null) return;
  const index = selected.value;
  guard(async () => {
    await imports.resolveScript(props.projectId, index, "replace");
    await sidebar.openNewAssertion(props.projectId, request);
  });
}

/** « Accepter sans ce script » : retiré du fichier, l'élément est marqué repris. */
function acceptScript(): void {
  const index = selected.value;
  guard(() => imports.resolveScript(props.projectId, index, "accept"));
}
</script>

<template>
  <section ref="root" class="page report" :aria-labelledby="titleId">
    <PageBar
      :title-id="titleId"
      title="Rapport d'import"
      :crumbs="[project]"
      help-label="Aide sur le rapport d'import"
    >
      <template v-if="report" #facts>
        <strong
          v-if="report.collection !== project.label"
          v-title-if-cut
          class="report__collection"
          >{{ report.collection }}</strong
        >
        <BarFact :text="origin" />
      </template>
      <template v-if="report" #help>
        <p v-for="line in reportHelp(report.format)" :key="line">{{ line }}</p>
      </template>
    </PageBar>

    <p v-if="loaded && !report" class="page__body page__muted report__empty">
      Aucun rapport d'import pour ce projet sur ce poste.
    </p>

    <div v-if="report" class="page__body">
      <ul class="report__stats" aria-label="Repris">
        <li v-for="stat in stats" :key="stat.label" class="report__stat">
          <strong class="report__stat-value">{{ stat.value }}</strong>
          <span class="report__stat-label">{{ stat.label }}</span>
        </li>
      </ul>

      <div class="report__columns" :class="{ 'report__columns--stacked': narrow }">
        <div class="report__main">
          <h3 class="page__part">
            {{ heading.name }} <span class="page__count">{{ heading.count }}</span>
          </h3>
          <p v-if="items.length === 0" class="page__muted">
            Rien à reprendre : tout a été converti sans code.
          </p>
          <div v-else class="page__card report__list">
            <ul ref="list" class="report__items">
              <li v-for="({ item, index }, position) in visible" :key="index">
                <button
                  type="button"
                  data-row
                  class="report__item"
                  :aria-pressed="index === selected"
                  :tabindex="index === selected ? 0 : -1"
                  @click="select(index)"
                  @keydown="onKeydown($event, position)"
                >
                  <span class="report__tag">{{ KIND_TAGS[item.kind] }}</span>
                  <span class="report__item-text">
                    <span v-title-if-cut class="report__item-name">{{ item.name }}</span>
                    <span v-title-if-cut class="report__item-place">{{
                      item.place || item.file
                    }}</span>
                  </span>
                  <span class="report__status" :class="`report__status--${item.status}`">{{
                    item.kind === "groovy" ? rewriteLabel(item) : STATUS_LABELS[item.status]
                  }}</span>
                </button>
              </li>
            </ul>
            <button
              v-if="items.length > SHOWN"
              type="button"
              class="report__more"
              :aria-expanded="expanded"
              @click="expanded = !expanded"
            >
              {{
                expanded
                  ? "Montrer moins"
                  : `… ${countLabel(items.length - SHOWN, "autre", "autres")}`
              }}
            </button>
          </div>

          <template v-if="soapui">
            <h3 class="page__part">Correspondances</h3>
            <div class="page__card">
              <table class="page__table report__mappings">
                <thead class="visually-hidden">
                  <tr>
                    <th scope="col">SoapUI</th>
                    <th scope="col">Arnod</th>
                    <th scope="col">Nombre</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in SOAPUI_MAPPINGS" :key="row.from">
                    <th scope="row">{{ row.from }}</th>
                    <td>{{ row.to }}</td>
                    <td class="report__mapping-count">{{ report.counts[row.count] }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>

          <template v-if="report.examples.length > 0">
            <h3 class="page__part">Converti sans code <span class="page__count">exemples</span></h3>
            <ul class="page__card report__examples">
              <li v-for="example in report.examples" :key="example.before" class="report__example">
                <code class="report__before">{{ example.before }}</code>
                <code class="report__after">→ {{ example.after }}</code>
              </li>
            </ul>
          </template>
        </div>

        <aside v-if="current" class="report__detail" aria-label="Élément choisi">
          <div class="page__part">
            <h3>{{ current.place ? `${current.place} · ${current.name}` : current.name }}</h3>
            <span v-if="originLabel(current, report.format)" class="page__count">{{
              originLabel(current, report.format)
            }}</span>
            <button
              v-if="current.request"
              type="button"
              class="link report__open"
              @click="openRequest(current.request)"
            >
              Ouvrir la requête
            </button>
            <button
              v-else-if="rewrite?.step"
              type="button"
              class="link report__open"
              @click="openStep"
            >
              Ouvrir l'étape
            </button>
          </div>

          <h4 class="caption report__label">
            Avant · {{ rewrite ? "Groovy" : TOOL_NAMES[report.format] }}
            <code v-title-if-cut class="report__file">{{ current.file }}</code>
          </h4>
          <pre v-if="rewrite" class="report__code">{{ rewrite.code }}</pre>
          <pre v-else-if="before" class="report__code">{{ before }}</pre>

          <template v-if="rewrite">
            <h4 class="caption report__label">
              {{ proposed ? "Proposition d'Arnod · sans code" : "Proposition d'Arnod" }}
            </h4>
            <div class="page__card report__after-box">
              <p v-if="rewrite.status !== 'toRewrite'" class="report__text">
                <strong>{{ STATUS_HEADLINES[rewrite.status] }}</strong> {{ rewrite.detail }}
              </p>
              <template v-else-if="proposed && proposal">
                <ul class="report__proposal">
                  <li v-for="(row, i) in proposal.rows" :key="i" class="report__proposal-row">
                    <span class="report__tag">{{ row.kind }}</span>
                    <span class="report__proposal-cells">
                      <span v-for="(cell, j) in row.cells" :key="j" class="report__cell">{{
                        cell
                      }}</span>
                    </span>
                    <span v-if="row.note" class="report__note">{{ row.note }}</span>
                  </li>
                </ul>
                <p class="report__note">
                  Tout le script est couvert :
                  {{ countLabel(proposal.covered, "instruction", "instructions") }} sur
                  {{ proposal.total }}.
                </p>
              </template>
              <p v-else class="report__text">
                Pas de proposition sans code : {{ uncovered }}. Réécrivez l'étape en JavaScript.
              </p>
            </div>
            <div v-if="rewrite.status === 'toRewrite'" class="report__actions">
              <BaseButton v-if="proposed" variant="primary" @click="rewriteStep('proposal')">
                Accepter la proposition
              </BaseButton>
              <BaseButton @click="rewriteStep('javascript')">Réécrire en JavaScript</BaseButton>
            </div>
            <p v-if="rewrite.status === 'toRewrite'" class="page__notice">
              <span v-if="testName">
                Le test « {{ testName }} » ne s'exécute pas tant qu'il reste une étape à réécrire.
              </span>
              <span v-else>
                Le dossier ne s'exécute pas tant que son étape « {{ rewrite.name }} » reste à
                réécrire.
              </span>
            </p>
          </template>

          <template v-else>
            <h4 class="caption report__label">Après · dans Arnod</h4>
            <div class="page__card report__after-box">
              <p class="report__text">
                <strong>{{ STATUS_HEADLINES[current.status] }}</strong> {{ current.detail }}
              </p>
            </div>
            <div v-if="toVerify" class="report__actions">
              <BaseButton @click="verifyScript">Marquer comme vérifié</BaseButton>
            </div>
            <div v-if="pendingScript" class="report__actions">
              <BaseButton v-if="current.request" @click="replaceScript">
                Remplacer par une assertion…
              </BaseButton>
              <BaseButton @click="acceptScript">Accepter sans ce script</BaseButton>
            </div>
          </template>
        </aside>
      </div>
    </div>
  </section>
</template>

<style scoped>
.report__collection {
  flex: 0 1 auto;
  min-width: 1.5rem;
  overflow: hidden;
  font-size: var(--text-small);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Les comptes, sur une ligne : chacun suivi de ce qu'il compte. */
.report__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem 1.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.report__stat {
  display: flex;
  gap: 0.375rem;
  align-items: baseline;
}

.report__stat-value {
  font-size: var(--text-body-large);
  font-weight: 600;
}

.report__stat-label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.report__columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.55fr);
  gap: 1.25rem;
  align-items: start;
}

.report__columns--stacked {
  grid-template-columns: minmax(0, 1fr);
}

.report__main,
.report__detail {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.report__items {
  margin: 0;
  padding: 0;
  list-style: none;
}

.report__items li + li,
.report__more {
  border-top: 1px solid var(--color-border);
}

.report__item {
  display: grid;
  grid-template-columns: 4.5rem minmax(0, 1fr) auto;
  gap: 0.625rem;
  align-items: center;
  width: 100%;
  min-height: var(--control-lg);
  padding: 0.25rem 0.75rem;
  border: 0;
  text-align: left;
  color: var(--color-text);
  background-color: transparent;
  cursor: pointer;
}

.report__item:hover,
.report__more:hover {
  background-color: var(--color-sidebar);
}

.report__item[aria-pressed="true"] {
  background-color: var(--color-accent-soft);
}

.report__item:focus-visible,
.report__more:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.report__tag {
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.report__item-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.report__item-name,
.report__item-place {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.report__item-place {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.report__status {
  color: var(--color-link);
}

.report__status--stored,
.report__status--accepted,
.report__status--replaced,
.report__status--verified {
  color: var(--color-success);
}

/* La suite de la liste, sur sa dernière ligne. */
.report__more {
  display: block;
  width: 100%;
  min-height: var(--control-md);
  padding: 0 0.75rem;
  border-width: 1px 0 0;
  text-align: left;
  color: var(--color-muted);
  background-color: transparent;
  cursor: pointer;
}

.report__examples {
  margin: 0;
  padding: 0;
  list-style: none;
}

.report__example {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  padding: 0.375rem 0.75rem;
  font: var(--text-small) var(--font-mono);
}

.report__example + .report__example {
  border-top: 1px solid var(--color-border);
}

.report__before,
.report__after {
  overflow-wrap: anywhere;
}

.report__before {
  color: var(--color-muted);
}

.report__mapping-count {
  font-weight: 600;
  text-align: right;
}

.report__open {
  margin-left: auto;
}

.report__label {
  display: flex;
  gap: 0.25rem 0.75rem;
  align-items: baseline;
  margin: 0.25rem 0 0;
}

/* Le fichier d'origine, au bord du bloc qu'il a donné. */
.report__file {
  min-width: 0;
  margin-left: auto;
  overflow: hidden;
  font: var(--text-caption) var(--font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.report__code {
  margin: 0;
  padding: 0.75rem 0.875rem;
  overflow-x: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  font: var(--text-small) / 1.5 var(--font-mono);
  background-color: var(--color-sidebar);
}

.report__after-box {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 0.875rem;
}

.report__text,
.report__note {
  margin: 0;
}

.report__text {
  max-width: 62ch; /* Lignes lisibles (DI6) : moins de 80 caractères. */
}

.report__note {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.report__proposal {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.report__proposal-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  align-items: center;
}

.report__proposal-row > .report__tag {
  min-width: 6.5rem;
}

.report__proposal-row > .report__note {
  margin-left: auto;
}

.report__proposal-cells {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}

.report__cell {
  padding: 0.125rem 0.5rem;
  border-radius: var(--radius-sm);
  font: var(--text-small) var(--font-mono);
  background-color: var(--color-chip);
}

.report__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>
