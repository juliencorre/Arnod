<script setup lang="ts">
/**
 * Rapport d'import (2.3-f, docs/plan-mvp-c-import-bruno.md) : ce qui a été repris (comptes),
 * ce qui est signalé avec son fichier d'origine (« À reprendre »), des exemples convertis sans
 * code, et le détail de l'élément choisi : avant (Bruno), après (dans Arnod). Le rapport est
 * calculé par le cœur et gardé sur le poste.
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
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { countLabel, formatDayTime } from "@/lib/format";
import {
  FORMAT_LABELS,
  KIND_TAGS,
  SOAPUI_MAPPINGS,
  STATUS_HEADLINES,
  STATUS_LABELS,
  isCollection,
  isScript,
  originalBlock,
  rewriteLabel,
} from "@/lib/imports";
import { useCatalogStore } from "@/stores/catalog";
import { useImportStore } from "@/stores/imports";
import { useSidebarStore } from "@/stores/sidebar";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import type { ImportReportItem } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

/** Lignes montrées avant « … N autres ». */
const SHOWN = 5;

const imports = useImportStore();
const catalog = useCatalogStore();
const windows = useWindowsStore();
const toasts = useToastStore();
const sidebar = useSidebarStore();
const guard = useGuard();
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

const projectName = computed(
  () => catalog.projectById(props.projectId)?.name ?? report.value?.projectName ?? "projet",
);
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

const subtitle = computed(() => {
  const r = report.value;
  if (!r) return "";
  const parts = [FORMAT_LABELS[r.format]];
  if (r.format === "bruno") parts.push(countLabel(r.sourceFiles, "fichier .bru", "fichiers .bru"));
  if (r.format === "soapui") {
    parts.push(
      r.folder ? `dans ${projectName.value}, dossier « ${r.folder} »` : `dans ${projectName.value}`,
    );
    parts.push(formatDayTime(r.importedAt));
    return parts.join(" · ");
  }
  parts.push(
    r.folder ? `dans ${projectName.value}, dossier « ${r.folder} »` : `dans ${projectName.value}`,
  );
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
  await windows.openSelection({ kind: "request", projectId: props.projectId, path });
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
const proposalCount = computed(() => report.value?.counts.proposals ?? 0);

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
  <section class="report" aria-labelledby="report-title">
    <nav class="report__crumbs" aria-label="Emplacement">
      <span>{{ projectName }}</span>
      <span class="report__sep" aria-hidden="true">/</span>
      <span class="report__crumb-current">Rapport d'import</span>
    </nav>

    <p v-if="loaded && !report" class="report__empty">
      Aucun rapport d'import pour ce projet sur ce poste.
    </p>

    <template v-if="report">
      <header class="report__head">
        <h1 id="report-title" class="report__title">
          {{ report.collection }} {{ isCollection(report.format) ? "importée" : "importé" }}
          <span class="report__subtitle">{{ subtitle }}</span>
        </h1>
        <p v-if="soapui" class="report__note">
          Le fichier SoapUI d'origine n'est pas modifié : Arnod écrit le projet au format
          OpenCollection, les contrats WSDL dans contracts/.
        </p>
        <p v-else class="report__note">
          Les fichiers {{ postman ? "Postman" : ".bru" }} d'origine ne sont pas modifiés : Arnod
          écrit le projet au format OpenCollection.
        </p>
      </header>

      <ul class="report__stats" aria-label="Repris">
        <li v-for="stat in stats" :key="stat.label" class="report__stat">
          <strong class="report__stat-value">{{ stat.value }}</strong>
          <span class="report__stat-label">{{ stat.label }}</span>
        </li>
      </ul>

      <div class="report__columns">
        <div class="report__main">
          <h2 v-if="soapui" class="report__heading report__heading--split">
            <span>
              À réécrire <span class="report__count">· {{ report.counts.rewrites }}</span>
            </span>
            <span class="report__heading-note">{{
              countLabel(proposalCount, "proposition sans code", "propositions sans code")
            }}</span>
          </h2>
          <h2 v-else-if="postman" class="report__heading">
            À vérifier <span class="report__count">· {{ toCheckCount }}</span>
          </h2>
          <h2 v-else class="report__heading">
            À reprendre <span class="report__count">· {{ items.length }}</span>
          </h2>
          <p v-if="items.length === 0" class="report__text">
            Rien à reprendre : tout a été converti sans code.
          </p>
          <ul v-else ref="list" class="report__items">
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
                  <span class="report__item-name">{{ item.name }}</span>
                  <span class="report__item-place">{{ item.place || item.file }}</span>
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

          <template v-if="soapui">
            <p class="report__hint">
              Les scripts « Setup » et « TearDown » deviennent des étapes « Avant » et « Après » du
              dossier.
            </p>
            <h3 class="report__label">Correspondances</h3>
            <table class="report__mappings">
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
          </template>
          <p v-else-if="report.format === 'bruno'" class="report__text">
            bruno.json devient le projet, collection.bru ses réglages (authentification, en-têtes),
            folder.bru ceux de chaque dossier ; l'ordre seq est gardé. Les environnements Bruno
            deviennent ceux du projet ; vars:secret et .env vont en variables locales, au coffre du
            système, jamais dans Git.
          </p>
          <p v-else-if="postman" class="report__text">
            L'authentification de la collection est reprise par chaque requête qui n'en a pas. Les
            dossiers restent des dossiers, dans le même ordre ; les environnements trouvés à côté de
            la collection deviennent ceux du projet, leurs valeurs secrètes vont au coffre.
          </p>

          <template v-if="report.examples.length > 0">
            <h3 class="report__label">Converti sans code · exemples</h3>
            <ul class="report__examples">
              <li v-for="example in report.examples" :key="example.before" class="report__example">
                <code class="report__before">{{ example.before }}</code>
                <code class="report__after">→ {{ example.after }}</code>
              </li>
            </ul>
          </template>
        </div>

        <aside v-if="current" class="report__detail" aria-label="Élément choisi">
          <div class="report__detail-head">
            <h2 class="report__heading">
              {{ current.place ? `${current.place} · ${current.name}` : current.name }}
            </h2>
            <span v-if="current.block" class="report__block">bloc {{ current.block }}</span>
            <BaseButton
              v-if="current.request"
              variant="link"
              class="report__open"
              @click="openRequest(current.request)"
            >
              Ouvrir la requête
            </BaseButton>
          </div>
          <p v-if="rewrite" class="report__file">étape Groovy · {{ current.file }}</p>
          <p v-else class="report__file">{{ current.file }}</p>
          <template v-if="rewrite">
            <h3 class="report__label">Avant · Groovy</h3>
            <pre class="report__code">{{ rewrite.code }}</pre>
            <h3 class="report__label">
              {{ proposed ? "Proposition d'Arnod · sans code" : "Proposition d'Arnod" }}
            </h3>
            <div class="report__after-box">
              <template v-if="rewrite.status !== 'toRewrite'">
                <p class="report__text">
                  <strong>{{ STATUS_HEADLINES[rewrite.status] }}</strong> {{ rewrite.detail }}
                </p>
              </template>
              <template v-else-if="proposed && proposal">
                <ul class="report__proposal">
                  <li v-for="(row, i) in proposal.rows" :key="i" class="report__proposal-row">
                    <span class="report__proposal-kind">{{ row.kind }}</span>
                    <span class="report__proposal-cells">
                      <span v-for="(cell, j) in row.cells" :key="j" class="report__cell">{{
                        cell
                      }}</span>
                      <span v-if="row.note" class="report__hint">{{ row.note }}</span>
                    </span>
                  </li>
                </ul>
                <p class="report__hint">
                  Tout le script est couvert :
                  {{ countLabel(proposal.covered, "instruction", "instructions") }} sur
                  {{ proposal.total }}. Le script d'origine reste dans ce rapport.
                </p>
              </template>
              <p v-else class="report__text">
                Pas de proposition sans code :
                {{ proposal?.covered ?? 0 }} instruction(s) sur {{ proposal?.total ?? 0 }} ont un
                équivalent. Réécrivez l'étape en JavaScript.
              </p>
            </div>
            <div v-if="rewrite.status === 'toRewrite'" class="report__actions">
              <BaseButton v-if="proposed" variant="primary" @click="rewriteStep('proposal')">
                Accepter la proposition
              </BaseButton>
              <BaseButton @click="rewriteStep('javascript')">Réécrire en JavaScript</BaseButton>
            </div>
            <p class="report__hint">
              <template v-if="testName">
                Le test « {{ testName }} » ne s'exécute pas tant qu'il reste une étape à réécrire :
                il l'indique avant de partir, avec un lien vers l'étape.
              </template>
              <template v-else>
                Le dossier ne s'exécute pas tant que son étape « {{ rewrite.name }} » reste à
                réécrire.
              </template>
              <BaseButton v-if="rewrite.step" variant="link" @click="openStep">
                Ouvrir l'étape
              </BaseButton>
            </p>
          </template>
          <template v-else-if="before">
            <h3 class="report__label">Avant · {{ postman ? "Postman" : "Bruno" }}</h3>
            <pre class="report__code">{{ before }}</pre>
          </template>
          <h3 v-if="!rewrite" class="report__label">Après · dans Arnod</h3>
          <div v-if="!rewrite" class="report__after-box">
            <p class="report__text">
              <strong>{{ STATUS_HEADLINES[current.status] }}</strong> {{ current.detail }}
            </p>
            <p v-if="current.status === 'notRun'" class="report__hint">
              Les assertions et extractions de la requête sont reprises sans code ; le script
              s'exécute à chaque envoi, avant la requête ou après la réponse.
            </p>
          </div>
          <div v-if="toVerify" class="report__actions">
            <BaseButton @click="verifyScript">Marquer comme vérifié</BaseButton>
            <span class="report__hint">
              Le script s'exécute déjà ; le repère disparaît une fois vérifié.
            </span>
          </div>
          <div v-if="pendingScript" class="report__actions">
            <BaseButton v-if="current.request" @click="replaceScript">
              Remplacer par une assertion…
            </BaseButton>
            <BaseButton @click="acceptScript">Accepter sans ce script</BaseButton>
          </div>
        </aside>
      </div>
    </template>
  </section>
</template>

<style scoped>
.report {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
  min-height: 100%;
  padding: 1.25rem 2rem 2rem;
  overflow-y: auto;
}

.report__crumbs {
  display: flex;
  gap: 0.5rem;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.report__crumb-current {
  font-weight: 600;
  color: var(--color-text);
}

.report__empty {
  margin: 2rem auto;
  color: var(--color-muted);
}

.report__head {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.report__title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.75rem;
  margin: 0;
  font-size: var(--text-display);
  font-weight: 600;
}

.report__subtitle {
  font-size: var(--text-body);
  font-weight: 400;
  color: var(--color-muted);
}

.report__note {
  margin: 0;
  font-size: var(--text-body);
}

.report__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.625rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.report__stat {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  padding: 0.5rem 0.875rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.report__stat-value {
  font-size: var(--text-title);
  font-weight: 600;
}

.report__stat-label {
  font-size: var(--text-body);
  color: var(--color-muted);
}

.report__columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.55fr);
  gap: 1.25rem;
  align-items: start;
}

@media (width < 60rem) {
  .report__columns {
    grid-template-columns: minmax(0, 1fr);
  }
}

.report__main,
.report__detail {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  min-width: 0;
}

.report__heading {
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.report__count {
  font-weight: 600;
}

.report__items {
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  list-style: none;
  background: var(--color-surface);
}

.report__items li + li {
  border-top: 1px solid var(--color-border);
}

.report__item {
  display: grid;
  grid-template-columns: 4.75rem minmax(0, 1fr) auto;
  gap: 0.625rem;
  align-items: center;
  width: 100%;
  padding: 0.375rem 0.75rem;
  border: 0;
  border-left: 3px solid transparent;
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: transparent;
  cursor: pointer;
}

.report__item:hover {
  background-color: var(--color-sidebar);
}

.report__item[aria-pressed="true"] {
  border-left-color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.report__item:focus-visible {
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
  font-size: var(--text-body);
  color: var(--color-link);
}

.report__status--stored,
.report__status--accepted,
.report__status--replaced,
.report__status--verified {
  color: var(--color-success);
}

.report__more {
  align-self: flex-start;
  padding: 0;
  border: 0;
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.report__more:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.report__text {
  margin: 0;
  font-size: var(--text-body);
  line-height: 1.55;
}

.report__label {
  margin: 0.25rem 0 0;
  font: 600 var(--text-caption) var(--font-mono);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.report__examples {
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  list-style: none;
  background: var(--color-surface);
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

.report__before {
  color: var(--color-muted);
  overflow-wrap: anywhere;
}

.report__after {
  color: var(--color-text);
  overflow-wrap: anywhere;
}

.report__detail-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.75rem;
}

.report__block {
  font-size: var(--text-body);
  color: var(--color-muted);
}

.report__open {
  margin-left: auto;
}

.report__file {
  margin: -0.375rem 0 0;
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.report__code {
  margin: 0;
  padding: 0.75rem 0.875rem;
  overflow-x: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: var(--text-body) / 1.5 var(--font-mono);
  background: var(--color-sidebar);
}

.report__after-box {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 0.875rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

.report__hint {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.report__heading--split {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
}

.report__heading-note {
  font-size: var(--text-body);
  font-weight: 400;
  color: var(--color-muted);
}

.report__mappings {
  width: 100%;
  border-collapse: collapse;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: var(--text-body);
  background: var(--color-surface);
}

.report__mappings th,
.report__mappings td {
  padding: 0.375rem 0.75rem;
  border-top: 1px solid var(--color-border);
  text-align: left;
}

.report__mappings tbody tr:first-child th,
.report__mappings tbody tr:first-child td {
  border-top: 0;
}

.report__mappings th {
  font-weight: 400;
  color: var(--color-muted);
}

.report__mapping-count {
  font-weight: 600;
  text-align: right;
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
  flex-direction: column;
  gap: 0.25rem;
}

.report__proposal-kind {
  font: 600 var(--text-caption) var(--font-mono);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.report__proposal-cells {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
}

.report__cell {
  padding: 0.125rem 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: var(--text-body) var(--font-mono);
  background: var(--color-bg);
}

.report__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
</style>
