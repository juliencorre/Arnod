<script setup lang="ts">
/**
 * Onglet d'un test (4.2-a, 4.3-a à 4.3-e, 4.3-g) : le test en liste ou en schéma, ses étapes de
 * natures variées et leur enchaînement, le panneau de l'étape choisie, « Si une étape échoue » et
 * le dernier résultat. Le cœur joue le schéma (R5 à R8) ; ce composant affiche et compte, et
 * enregistre seul le brouillon du schéma (`flow_save`).
 *
 * Étude des parcours (T5, T9, T10, E9, X3, X7, X8) : l'en-tête commun des vues d'un dossier
 * (`ViewHeader` : « TEST », dossier parent, titre modifiable sur place, étiquettes, pastille
 * d'environnement juste avant « ▶ Exécuter le test », ⋯) ; dessous, la dernière exécution en un
 * seul lien, qui ouvre le run, et l'état de l'enregistrement. Onglets Étapes et Propriétés, « Liste
 * · Schéma » au bout. Un seul « + Étape ▾ », sous les étapes ; « + » entre deux étapes de la liste.
 * « ▶ Exécuter le test » reste dans l'onglet : marques et durées sur les étapes.
 *
 * Créer en glissant (CG1 à CG3, CG7) : un endpoint ou une requête de la barre latérale se dépose
 * dans la liste, à la place montrée par un trait, dans le schéma ou dans un test encore vide ;
 * l'étape ajoutée est choisie, et Ctrl+Z la retire.
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  useTemplateRef,
  watch,
} from "vue";

import FlowDiagram from "@/components/flow/FlowDiagram.vue";
import CoversField from "@/components/recette/CoversField.vue";
import ReviewBanner from "@/components/review/ReviewBanner.vue";
import QualityPanel from "@/components/quality/QualityPanel.vue";
import FlowList from "@/components/flow/FlowList.vue";
import StepPanel from "@/components/flow/StepPanel.vue";
import StepPicker from "@/components/flow/StepPicker.vue";
import ManualAnswerCard from "@/components/manual/ManualAnswerCard.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import SaveState from "@/components/ui/SaveState.vue";
import FolderProperties from "@/components/zones/FolderProperties.vue";
import ViewHeader from "@/components/zones/ViewHeader.vue";
import { useAutosave } from "@/composables/useAutosave";
import { linksToNext, stepItem, stepKindLabel } from "@/lib/flow";
import { formatAgo } from "@/lib/format";
import { stepPosition } from "@/lib/manual";
import { scoreText } from "@/lib/quality";
import {
  droppedStep,
  isStepDrag,
  movedStep,
  stepDropMode,
  type StepSource,
} from "@/lib/requestDrag";
import { onTablistKeydown } from "@/lib/tablist";
import { findFolder, parentPath } from "@/lib/tree";
import { useFlowsStore, type FlowMode } from "@/stores/flows";
import { useQualityStore } from "@/stores/quality";
import { useRunsStore } from "@/stores/runs";
import { useToastStore } from "@/stores/toasts";
import { useTransferStore } from "@/stores/transfer";
import { useWorkbenchStore } from "@/stores/workbench";
import type { PaletteEntry } from "@/lib/flow";
import type { OnFailure, StepPlacement } from "@/types/ipc";

const props = defineProps<{ projectId: string; path: string }>();

const workbench = useWorkbenchStore();
const flows = useFlowsStore();
const runs = useRunsStore();
const toasts = useToastStore();
const transfer = useTransferStore();
const titleId = useId();
const key = computed(() => flows.key(props.projectId, props.path));
const view = computed(() => workbench.tests[key.value] ?? null);
const flow = computed(() => flows.drafts[key.value] ?? null);
/** Message d'un test illisible ou disparu. */
const error = ref<string | null>(null);
const selected = computed(() => flows.selected[key.value] ?? null);
const selectedStep = computed(() => flow.value?.steps.find((s) => s.id === selected.value) ?? null);
const mode = computed<FlowMode>(() => flows.mode(props.projectId, props.path));

const autosave = useAutosave(
  () => flows.drafts[key.value] ?? null,
  () => flows.save(props.projectId, props.path),
);

async function load(): Promise<void> {
  try {
    // Ce qui attend d'être enregistré passe d'abord (la relecture remplacerait le brouillon) ; un
    // enregistrement refusé garde le brouillon et son erreur, sans relire.
    if (!(await autosave.flush())) return;
    // Une frappe faite pendant la lecture reste à enregistrer (arborescence relue après un
    // enregistrement du schéma, 4.2-a).
    if (await flows.load(props.projectId, props.path)) autosave.reset();
    error.value = null;
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  }
}

// Relu à l'ouverture et à chaque changement de l'arborescence (étape ajoutée, renommée…).
watch(
  () => [props.path, workbench.trees[props.projectId]] as const,
  () => void load(),
  { immediate: true },
);

const run = computed(() => workbench.runs[props.projectId] ?? null);
const items = computed(() => run.value?.items.filter((i) => i.test === props.path));
/** Étapes manuelles de ce test qui attendent leur réponse (4.6-b). */
const waiting = computed(() => {
  const r = run.value;
  if (!r || r.finished) return [];
  return r.items.flatMap((item, index) =>
    item.test === props.path && item.manual?.waiting
      ? [{ index, item, manual: item.manual, position: stepPosition(r, item) }]
      : [],
  );
});
const end = computed(() => run.value?.ends.find((e) => e.test === props.path) ?? null);
const statuses = computed(() => workbench.statuses[props.projectId] ?? {});

/** Verdict du test dans le run montré (R4) : le run a joué ce test. */
const verdict = computed(() => run.value?.tests.find((t) => t.path === props.path) ?? null);

const running = computed(() => run.value !== null && !run.value.finished && verdict.value !== null);

// --- En-tête (T5, T9, X8) ------------------------------------------------------------------

/** Le dossier du test dans l'arborescence : ses étiquettes, ses sous-dossiers. */
const node = computed(() => findFolder(workbench.trees[props.projectId]?.tests ?? [], props.path));
/** Un test, ou un dossier encore vide, qui en devient un à sa première étape (CG3). */
const isTest = computed(
  () => view.value?.test === true || !node.value?.children.some((c) => c.kind === "folder"),
);
const name = computed(() => view.value?.name ?? props.path.split("/").at(-1) ?? props.path);
/** Fil court (T5) : le dossier parent, ou le référentiel pour un test de premier niveau. */
const parent = computed(() => {
  const above = parentPath(props.path);
  return above === "" ? "Référentiel de tests" : (above.split("/").at(-1) ?? above);
});

const header = useTemplateRef<InstanceType<typeof ViewHeader>>("header");

/** Titre validé (Entrée ou sortie du champ) : la même commande que « Renommer ». */
async function rename(next: string): Promise<void> {
  try {
    await autosave.flush();
    await workbench.rename(props.projectId, props.path, next);
  } catch (caught) {
    header.value?.reset();
    toasts.showError(caught);
  }
}

/** Étiquettes du test (T9) : celles de son dossier, écrites dans `folder.yml`. */
const tags = ref<string[]>([]);
watch(
  () => node.value?.tags,
  (saved) => {
    tags.value = [...(saved ?? [])];
  },
  { immediate: true },
);
watch(
  tags,
  (next) => {
    const saved = node.value?.tags ?? [];
    if (next.join("\u0000") === saved.join("\u0000")) return;
    void guard(() => workbench.setFolderTags(props.projectId, props.path, [...next]));
  },
  { deep: true },
);

/** ⋯ : « Dernier run » quand le run du projet a joué ce test (E9), « Copier la commande » (E10). */
const menu = computed<MenuItem[]>(() => [
  ...(verdict.value ? [{ id: "run", label: "Dernier run" }] : []),
  { id: "command", label: "Copier la commande" },
]);

const menuLabel = computed(() =>
  isTest.value ? "Plus d'actions sur le test" : `Actions pour ${name.value}`,
);

function onMenu(id: string): void {
  if (id === "run") void guard(() => runs.open(props.projectId));
  else void guard(() => workbench.copyCommand(props.projectId, props.path));
}

/**
 * La dernière exécution, en un seul lien vers le run (4.2-a, T10) : « ✓ Réussi il y a 5 min ».
 * Sans run qui ait joué le test, celle de ses requêtes, sans lien.
 */
const last = computed<{ text: string; tone: "ok" | "ko" | "muted"; link: boolean } | null>(() => {
  const current = run.value;
  const test = verdict.value;
  if (current && test) {
    if (!current.finished) {
      const done = (items.value ?? []).filter(
        (i) => !["pending", "running"].includes(i.status),
      ).length;
      return {
        text: `En cours · ${String(done)}/${String(test.steps)}`,
        tone: "muted",
        link: true,
      };
    }
    const ago = current.finishedAt === null ? "" : ` ${formatAgo(current.finishedAt)}`;
    if (current.cancelled) return { text: `Annulé${ago}`, tone: "muted", link: true };
    const passed = end.value ? end.value.passed : test.status === "passed";
    if (passed) return { text: `✓ Réussi${ago}`, tone: "ok", link: true };
    const where = test.failedStep === null ? "" : ` à l'étape ${String(test.failedStep)}`;
    return { text: `✕ En échec${where}${ago}`, tone: "ko", link: true };
  }
  const known = (view.value?.steps ?? []).flatMap((s) => {
    const status = statuses.value[s.path];
    return status ? [status] : [];
  });
  if (known.length === 0) return null;
  const ok = known.every((s) => s.passed);
  const ago = formatAgo(Math.max(...known.map((s) => s.at)));
  return ok
    ? { text: `✓ Réussi ${ago}`, tone: "ok", link: false }
    : { text: `✕ En échec ${ago}`, tone: "ko", link: false };
});

async function guard(work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (caught) {
    toasts.show(caught instanceof Error ? caught.message : String(caught), { tone: "error" });
  }
}

/** « ▶ Exécuter le test » : le run s'affiche dans l'onglet du test (T10, E9). */
const runTest = (): Promise<void> =>
  guard(async () => {
    await autosave.flush();
    await workbench.runFolder(props.projectId, props.path, false, true);
  });

// --- Onglets (O9) ----------------------------------------------------------------------------

type Tab = "steps" | "properties" | "quality";
const tab = ref<Tab>("steps");
const TABS: { id: Tab; label: string }[] = [
  { id: "steps", label: "Étapes" },
  { id: "properties", label: "Propriétés" },
  { id: "quality", label: "Qualité" },
];

// --- V9 lot B (4.11-a) : note de qualité, calculée par le cœur sans exécuter -----------------

const quality = useQualityStore();
const grade = computed(() => quality.testOf(props.projectId, props.path));
watch(
  () => [props.path, workbench.trees[props.projectId]] as const,
  () => {
    quality.loadTest(props.projectId, props.path).catch(() => undefined);
  },
  { immediate: true },
);

// --- Étapes ----------------------------------------------------------------------------------

/** « + Étape ▾ » ouvert (4.3-e). */
const picking = ref(false);
const addMenu = ref<HTMLElement | null>(null);

/** Échap : le choix se ferme, le focus revient sur « + Étape ▾ ». */
async function closePicker(): Promise<void> {
  picking.value = false;
  await nextTick();
  addMenu.value?.querySelector("button")?.focus();
}

/** Une requête reprend « + Étape » : nouvelle requête ouverte, curseur dans l'adresse (NT2). */
async function addKind(kind: PaletteEntry): Promise<void> {
  picking.value = false;
  await guard(async () => {
    await autosave.flush();
    if (kind === "request") {
      await workbench.addStep(props.projectId, props.path);
      return;
    }
    await flows.add(props.projectId, props.path, kind, { kind: "end" });
    autosave.reset();
  });
}

/** « + » entre deux étapes (T10) : la nature choisie s'insère après `after`, liens reconnectés. */
async function insert(kind: PaletteEntry, after: string): Promise<void> {
  await guard(async () => {
    await autosave.flush();
    // Le store choisit l'étape insérée (« à configurer ») et garde de quoi l'annuler.
    await flows.add(props.projectId, props.path, kind, { kind: "link", after, otherwise: false });
    autosave.reset();
  });
}

// --- Requête glissée dans l'onglet (CG1 à CG3) -------------------------------------------------

const list = useTemplateRef<InstanceType<typeof FlowList>>("list");
/** Place montrée pendant le survol : 0 avant la première étape ; aucune : `null`. */
const incoming = ref<number | null>(null);

/** Place sous le pointeur ; `null` si ce glisser n'a rien à faire ici (R7). */
function placeOf(event: DragEvent): number | null {
  if (!flow.value || mode.value !== "list" || !isStepDrag(event)) return null;
  const at = list.value?.placeAt(event.clientY) ?? 0;
  const own = movedStep(event, props.projectId, props.path, flow.value.steps);
  // Une étape de ce test, déjà à cette place dans l'enchaînement.
  const still =
    own >= 0 && (at === own + 1 || (at === own && (own === 0 || linksToNext(flow.value, own - 1))));
  return still ? null : at;
}

function onDragOver(event: DragEvent): void {
  incoming.value = placeOf(event);
  if (incoming.value === null) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = stepDropMode(event);
}

function onDragLeave(event: DragEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && (event.currentTarget as Node | null)?.contains(next)) return;
  incoming.value = null;
}

function onDrop(event: DragEvent): void {
  const at = placeOf(event);
  incoming.value = null;
  const source = at === null ? null : droppedStep(event);
  if (at === null || source === null) return;
  event.preventDefault();
  const before = flow.value?.steps[at - 1];
  void receive(
    source,
    before ? { kind: "link", after: before.id, otherwise: false } : { kind: "start" },
  );
}

/** La requête déposée devient une étape à cette place ; son nom prend le focus (CG7). */
async function receive(source: StepSource, placement: StepPlacement): Promise<void> {
  await guard(async () => {
    await autosave.flush();
    await transfer.drop(source, props.projectId, { kind: "place", test: props.path, placement });
    autosave.reset();
    await nextTick();
    root.value?.querySelector<HTMLElement>(".step--selected .step__name, .node--selected")?.focus();
  });
}

function select(id: string): void {
  flows.select(props.projectId, props.path, selected.value === id ? null : id);
}

function setMode(value: FlowMode): void {
  flows.setMode(props.projectId, props.path, value);
}

const onFailure = computed({
  get: () => flow.value?.onFailure ?? "stop",
  set: (value: OnFailure) => {
    if (value === flow.value?.onFailure) return;
    flows.edit(props.projectId, props.path, (f) => {
      f.onFailure = value;
    });
  },
});

/** « Si une étape échoue » en choix segmenté (4.2-a) : deux boutons radio. */
const failureId = useId();
const FAILURES: { id: OnFailure; label: string; title: string }[] = [
  { id: "stop", label: "Arrêter le test", title: "Les étapes suivantes ne sont pas jouées" },
  {
    id: "continue",
    label: "Continuer",
    title: "Les étapes suivantes sont jouées ; le test reste en échec",
  },
];

/** Motif « radio group » : les flèches, Début et Fin choisissent et déplacent le focus. */
function onFailureKeydown(event: KeyboardEvent): void {
  const index = FAILURES.findIndex((f) => f.id === onFailure.value);
  const moves: Record<string, number> = {
    ArrowRight: index + 1,
    ArrowDown: index + 1,
    ArrowLeft: index - 1,
    ArrowUp: index - 1,
    Home: 0,
    End: FAILURES.length - 1,
  };
  const target = moves[event.key];
  if (target === undefined) return;
  const option = FAILURES[(target + FAILURES.length) % FAILURES.length];
  if (!option) return;
  event.preventDefault();
  onFailure.value = option.id;
  const group = event.currentTarget;
  void nextTick(() => {
    if (group instanceof HTMLElement)
      group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  });
}

/** Annule la dernière insertion (4.3-b quater), sinon la dernière requête déposée ici (CG7). */
async function undo(): Promise<void> {
  const received = transfer.last?.test;
  if (await flows.undoInsert(props.projectId, props.path)) autosave.reset();
  else if (received?.projectId === props.projectId && received.path === props.path)
    await transfer.undo();
  // L'étape retirée avait le focus : il reste dans l'onglet, où Ctrl+Z annule encore.
  await nextTick();
  if (document.activeElement === document.body) addMenu.value?.querySelector("button")?.focus();
}

/** Ctrl+Z, hors d'un champ. */
function onKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null;
  if (target?.closest("input, textarea, select, [contenteditable]")) return;
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === "KeyZ") {
    void guard(undo);
    event.preventDefault();
  }
}
const root = ref<HTMLElement | null>(null);
onMounted(() => root.value?.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => {
  root.value?.removeEventListener("keydown", onKeydown);
  void autosave.flush();
});
</script>

<template>
  <section ref="root" class="test" :aria-labelledby="titleId">
    <p v-if="error" class="test__error" role="alert">{{ error }}</p>
    <template v-else-if="view && flow">
      <ViewHeader
        ref="header"
        v-model:tags="tags"
        block="test"
        :project-id="projectId"
        badge="TEST"
        :name="name"
        :title-label="isTest ? 'Nom du test' : 'Nom du dossier'"
        :title-id="titleId"
        :parent="parent"
        :tags-label="isTest ? 'Étiquettes du test' : 'Étiquettes du dossier'"
        :run-label="isTest ? '▶ Exécuter le test' : '▶ Exécuter le dossier'"
        :running="running"
        :empty="isTest && flow.steps.length === 0"
        :menu="menu"
        :menu-label="menuLabel"
        @rename="rename"
        @run="runTest"
        @menu="onMenu"
      >
        <template #summary>
          <div class="test__line">
            <p v-if="!isTest" class="test__summary">
              Ce dossier range des dossiers : ce n'est pas un test.
            </p>
            <template v-else-if="last">
              <button
                v-if="last.link"
                type="button"
                class="test__last"
                :class="`test__last--${last.tone}`"
                :aria-label="`${last.text}, voir le run`"
                @click="guard(() => runs.open(projectId))"
              >
                {{ last.text }}
              </button>
              <span v-else class="test__last" :class="`test__last--${last.tone}`">{{
                last.text
              }}</span>
            </template>
            <span class="test__spacer" />
            <button
              v-if="view.test && grade"
              type="button"
              class="test__grade"
              :aria-label="`Note de qualité ${grade.grade}, ${scoreText(grade.score)}, voir le détail`"
              @click="tab = 'quality'"
            >
              <b>{{ grade.grade }}</b> {{ scoreText(grade.score) }}
            </button>
            <SaveState
              v-if="isTest"
              :state="autosave.state.value"
              :error="autosave.error.value"
              @retry="autosave.flush()"
            />
          </div>
          <!-- V8 lot C (6.6-b) : un test à revoir. -->
          <ReviewBanner v-if="view.test" :project-id="projectId" :path="path" />
          <CoversField v-if="view.test" :project-id="projectId" :test="path" />
        </template>
      </ViewHeader>

      <div v-if="isTest" class="test__bar">
        <div class="test__tabs" role="tablist" aria-label="Test" @keydown="onTablistKeydown">
          <button
            v-for="t in TABS"
            :key="t.id"
            type="button"
            role="tab"
            class="test__tab"
            :aria-selected="tab === t.id"
            :tabindex="tab === t.id ? 0 : -1"
            @click="tab = t.id"
          >
            {{ t.label }}
          </button>
        </div>
        <div
          v-if="tab === 'steps'"
          class="test__modes"
          :class="{ 'test__choice--second': mode === 'diagram' }"
          role="tablist"
          aria-label="Affichage des étapes"
          @keydown="onTablistKeydown"
        >
          <button
            v-for="m in ['list', 'diagram'] as const"
            :key="m"
            type="button"
            role="tab"
            class="test__mode"
            :aria-selected="mode === m"
            :tabindex="mode === m ? 0 : -1"
            @click="setMode(m)"
          >
            {{ m === "list" ? "Liste" : "Schéma" }}
          </button>
        </div>
      </div>

      <QualityPanel v-if="isTest && tab === 'quality'" :project-id="projectId" :path="path" />
      <FolderProperties
        v-else-if="isTest && tab === 'properties'"
        :project-id="projectId"
        :path="path"
      />
      <div v-else-if="isTest" class="test__body" :class="{ 'test__body--panel': selectedStep }">
        <div class="test__main" @dragover="onDragOver" @dragleave="onDragLeave" @drop="onDrop">
          <p
            v-if="mode === 'list' && flow.steps.length === 0"
            class="test__empty"
            :class="{ 'test__empty--over': incoming !== null }"
          >
            Glissez ici un endpoint d'un contrat, ou ajoutez une étape.
          </p>
          <FlowList
            v-else-if="mode === 'list'"
            ref="list"
            :project-id="projectId"
            :path="path"
            :view="view"
            :flow="flow"
            :items="items"
            :selected="selected"
            :incoming="incoming"
            @select="select"
            @insert="insert"
          />
          <FlowDiagram
            v-else
            :project-id="projectId"
            :path="path"
            :view="view"
            :flow="flow"
            :items="items"
            :end="end"
            :selected="selected"
            @select="select"
            @receive="receive"
          />
          <ManualAnswerCard
            v-for="w in waiting"
            :key="`${run?.id ?? ''}-${String(w.index)}`"
            :run-id="run?.id ?? ''"
            :index="w.index"
            :manual="w.manual"
            :position="w.position"
          />
          <div ref="addMenu" class="test__add-menu">
            <BaseButton :aria-expanded="picking" @click="picking = !picking">+ Étape ▾</BaseButton>
            <div v-if="picking" class="test__picker">
              <StepPicker :project="projectId" @pick="addKind" @close="closePicker" />
            </div>
          </div>
          <div class="test__failure">
            <span :id="failureId">Si une étape échoue</span>
            <div
              class="test__segments"
              :class="{ 'test__choice--second': onFailure === 'continue' }"
              role="radiogroup"
              :aria-labelledby="failureId"
              @keydown="onFailureKeydown"
            >
              <button
                v-for="option in FAILURES"
                :key="option.id"
                type="button"
                role="radio"
                class="test__segment"
                :aria-checked="onFailure === option.id"
                :tabindex="onFailure === option.id ? 0 : -1"
                :title="option.title"
                @click="onFailure = option.id"
              >
                {{ option.label }}
              </button>
            </div>
          </div>
        </div>
        <StepPanel
          v-if="selectedStep"
          :key="selectedStep.id"
          :project-id="projectId"
          :path="path"
          :view="view"
          :flow="flow"
          :step="selectedStep"
          :item="stepItem(items, path, selectedStep.id)"
          :finished-at="run?.finishedAt ?? null"
          :revision="run?.revision ?? 0"
        />
      </div>
      <p v-if="selectedStep" class="test__sr" aria-live="polite">
        Étape choisie : {{ stepKindLabel(selectedStep) }}
      </p>
    </template>
    <p v-else class="test__loading">Chargement…</p>
  </section>
</template>

<style scoped>
.test {
  container-type: inline-size;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  font-size: var(--text-body);
}

/* Sous le titre : la dernière exécution, à gauche ; l'enregistrement, à droite. */
.test__line {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 1.5rem;
}

.test__spacer {
  flex: 1;
}

.test__summary {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.test__last {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.test__grade {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: var(--control-sm);
  padding: 0 0.625rem;
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
  color: var(--color-muted);
  font: inherit;
  cursor: pointer;
}

.test__grade b {
  font-weight: 600;
  color: var(--color-text);
}

.test__grade:hover {
  border-color: var(--color-border-strong);
}

button.test__last {
  min-height: 1.5rem;
  cursor: pointer;
}

button.test__last:hover {
  text-decoration: underline;
}

.test__last--ok {
  color: var(--color-success);
}

.test__last--ko {
  color: var(--color-danger);
}

/* Onglets Étapes et Propriétés, « Liste · Schéma » au bout (4.2-a). */
.test__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.test__tabs {
  display: flex;
  gap: 0.25rem;
}

.test__tab {
  min-height: var(--control-md);
  padding: 0 0.75rem;
  border: 0;
  border-radius: var(--radius-md) var(--radius-md) 0 0;
  border-bottom: 2px solid transparent;
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.test__tab:hover {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.test__tab[aria-selected="true"] {
  border-bottom-color: var(--color-focus);
  background-color: var(--color-accent-soft);
  font-weight: 600;
  color: var(--color-text);
}

.test__modes {
  margin-bottom: 0.375rem;
}

/* Deux colonnes de même largeur. Le curseur suit la sélection sans déplacer les libellés. */
.test__modes,
.test__segments {
  position: relative;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  padding: 2px;
  border-radius: var(--radius-md);
  background: var(--color-chip);
}

.test__modes::before,
.test__segments::before {
  position: absolute;
  inset: 2px auto 2px 2px;
  width: calc(50% - 2px);
  content: "";
  border-radius: calc(var(--radius-md) - 2px);
  background: var(--color-surface);
  box-shadow: inset 0 0 0 1px var(--color-border-strong);
}

.test__choice--second::before {
  transform: translateX(100%);
}

@media (prefers-reduced-motion: no-preference) {
  .test__modes::before,
  .test__segments::before {
    transition: transform 190ms var(--ease-settle);
  }
}

.test__mode,
.test__segment {
  position: relative;
  min-height: var(--control-sm);
  padding: 0 0.75rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.test__mode:hover,
.test__segment:hover {
  color: var(--color-text);
}

.test__mode[aria-selected="true"],
.test__segment[aria-checked="true"] {
  font-weight: 600;
  color: var(--color-text);
}

@media (forced-colors: active), (prefers-contrast: more) {
  .test__mode[aria-selected="true"],
  .test__segment[aria-checked="true"] {
    outline: 1px solid currentColor;
  }
}

.test__tab:focus-visible,
.test__mode:focus-visible,
.test__last:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.test__add-menu {
  position: relative;
  align-self: flex-start;
}

.test__picker {
  position: absolute;
  top: calc(100% + 0.25rem);
  left: 0;
  z-index: 3;
}

.test__error {
  margin: 0;
  color: var(--color-danger);
}

.test__loading {
  color: var(--color-muted);
}

.test__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem;
}

.test__body--panel {
  grid-template-columns: minmax(0, 1fr) minmax(18rem, 26rem);
}

.test__main {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

/* Test encore vide (CG3) : la zone entière reçoit l'endpoint glissé. */
.test__empty {
  display: grid;
  place-items: center;
  min-height: 6rem;
  margin: 0;
  padding: 1rem;
  border: 1px dashed var(--color-border-control);
  border-radius: var(--radius-lg);
  text-align: center;
  color: var(--color-muted);
}

.test__empty--over {
  border-color: var(--color-accent);
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

/* « Si une étape échoue », séparé des étapes par un trait (4.2-a). */
.test__failure {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-small);
  color: var(--color-muted);
}

.test__segment:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.test__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

@container (max-width: 900px) {
  .test__body--panel {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
