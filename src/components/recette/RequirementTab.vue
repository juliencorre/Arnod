<script setup lang="ts">
/**
 * Une exigence (V7 lot B1, `docs/plan-v7.md`, EX1, EX2), sous la barre commune : dans son onglet
 * (6.2-b), ou à droite de la liste (`inList` ; docs/plan-recette-courte.md, RE8 ; 6.2-a).
 * - Ses critères et leurs tests, les tests qui la couvrent, ses anomalies ouvertes, son cycle de vie,
 *   ses liens ; « ⋯ » (6.2-b bis), dont « Générer des tests ».
 * - « Modifier », ou une nouvelle exigence : sa fiche prend la place (`RequirementEntry`).
 * - Un test déposé sur la page couvre l'exigence, ou le critère sous le pointeur
 *   (docs/plan-glisser-partout.md, GP3).
 *
 * Supprimer une exigence couverte passe par 6.2-b quater (`RequirementDialogs`).
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import RequirementCriteria from "@/components/recette/RequirementCriteria.vue";
import RequirementEntry from "@/components/recette/RequirementEntry.vue";
import RequirementLife from "@/components/recette/RequirementLife.vue";
import RequirementTests from "@/components/recette/RequirementTests.vue";
import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import DropFrame from "@/components/ui/DropFrame.vue";
import type { MenuItem } from "@/components/ui/menu";
import type { PageCrumb } from "@/components/ui/pageBar";
import PageBar from "@/components/ui/PageBar.vue";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { useRecetteDrop } from "@/composables/useRecetteDrop";
import { useTestResults } from "@/composables/useTestResults";
import { SEVERITY_LABELS, STATUS_LABELS as ANOMALY_STATUS_LABELS } from "@/lib/anomalies";
import type { RecetteTarget } from "@/lib/recetteTargets";
import { entryKey } from "@/lib/requirementEntry";
import { requirementMark } from "@/lib/requirementList";
import {
  CRITICALITY_LABELS,
  folderLabel,
  folderName,
  KIND_LABELS,
  STATUS_LABELS,
  versionRange,
} from "@/lib/requirements";
import { whenInSentence } from "@/lib/review";
import { useAgentStore } from "@/stores/agent";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useRecetteStore } from "@/stores/recette";
import { useRequirementsStore } from "@/stores/requirements";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{
  projectId: string;
  /** `null` : une nouvelle exigence, commencée dans `folder`. */
  requirementId: string | null;
  folder: string;
  /** À droite de la liste, qui dit déjà d'où vient l'exigence. */
  inList?: boolean;
}>();
const emit = defineEmits<{
  /** `inList` : l'exigence à montrer à son tour (créée, copiée, ou celle qui la remplace). */
  show: [id: string];
  /** `inList` : la nouvelle exigence n'est pas créée. */
  cancelled: [];
}>();

const requirements = useRequirementsStore();
const recette = useRecetteStore();
const anomalies = useAnomaliesStore();
const workbench = useWorkbenchStore();
const agent = useAgentStore();
const toasts = useToastStore();
const guard = useGuard();
const pages = usePageCrumbs();
const ids = { title: useId(), description: useId(), anomalies: useId(), links: useId() };
const level = computed(() => (props.inList ? "h4" : "h3"));

const detail = computed(() =>
  props.requirementId === null ? null : requirements.detail(props.projectId, props.requirementId),
);
const requirement = computed(() => detail.value?.requirement ?? null);
const product = computed(
  () => recette.products(props.projectId).find((p) => p.id === requirement.value?.product) ?? null,
);
const loadError = ref<string | null>(null);
/** « Voir l'ancienne version » (V8 lot C, 6.6-a). */
const showPrevious = ref(false);

/** Saisie en cours : la fiche prend la place de l'exigence. */
const key = computed(() => entryKey(props.requirementId, props.folder));
const entry = computed(() => requirements.entry(props.projectId, key.value));

watch(
  () => [props.projectId, props.requirementId] as const,
  ([projectId, id], _before, onCleanup) => {
    if (!(projectId in requirements.lists)) guard(() => requirements.load(projectId));
    if (!(projectId in recette.lists)) guard(() => recette.load(projectId));
    loadError.value = null;
    showPrevious.value = false;
    if (id === null) {
      if (entry.value === null) requirements.startNew(projectId, props.folder);
      return;
    }
    onCleanup(requirements.hold(projectId, id));
    // La liste ne montre une exigence qu'une fois lue, sauf si elle n'a pas pu l'être.
    if (props.inList && detail.value) return;
    requirements.loadDetail(projectId, id).catch((error: unknown) => {
      loadError.value = error instanceof Error ? error.message : String(error);
    });
  },
  { immediate: true },
);

// Un test rejoué change son état ; dans la liste, la page relit tout ce qu'elle montre.
useTestResults(
  () => props.projectId,
  () => {
    const { projectId, requirementId: id, inList } = props;
    if (!inList && id !== null) guard(() => requirements.loadDetail(projectId, id));
  },
);

/** D'où vient la page : le dossier de l'exigence, sinon le référentiel. */
const from = computed<PageCrumb[]>(() => {
  if (props.inList) return [];
  const folder = detail.value?.folder ?? props.folder;
  const content = { kind: "requirements", projectId: props.projectId, folder } as const;
  return folder === ""
    ? [pages.ofPage("Exigences", content, "Toutes les exigences")]
    : [pages.ofPage(folderName(folder), content, folderLabel(folder))];
});

/** Un test en échec passe avant la couverture. */
const mark = computed(() => {
  if (!detail.value) return null;
  const tones = { success: "ok", danger: "ko", link: "running", muted: "muted" } as const;
  const found = requirementMark(detail.value);
  return found
    ? { text: `${found.mark} ${found.text}`, spoken: found.text, tone: tones[found.tone] }
    : { text: STATUS_LABELS.ended.text, spoken: undefined, tone: "muted" as const };
});

// --- Écrire (6.2-a ter, 6.2-b ter) ----------------------------------------------------------

const page = useTemplateRef<HTMLElement>("page");

/** Montre une autre exigence : dans la liste une fois lue, sinon dans son onglet. */
async function show(id: string): Promise<void> {
  const { projectId } = props;
  if (!props.inList) {
    await requirements.openRequirement(projectId, id);
    return;
  }
  if (!requirements.detail(projectId, id)) await requirements.loadDetail(projectId, id);
  emit("show", id);
}

function closeNew(then?: string): void {
  const { projectId, folder } = props;
  const closed = key.value;
  guard(async () => {
    if (then !== undefined) await show(then);
    await requirements.closeNew(projectId, folder);
    requirements.dropEntry(projectId, closed);
  });
}

/** La fiche se referme ; le focus, qu'elle avait, revient sur « Modifier ». */
async function closeEdit(): Promise<void> {
  requirements.dropEntry(props.projectId, key.value);
  await nextTick();
  page.value?.querySelector<HTMLElement>(".req__edit")?.focus();
}

function onSaved(id: string): void {
  guard(async () => {
    if (id !== props.requirementId) await show(id);
    await closeEdit();
  });
}

function onCancelled(): void {
  if (props.requirementId !== null) void closeEdit();
  else if (props.inList) {
    requirements.dropEntry(props.projectId, key.value);
    emit("cancelled");
  } else closeNew();
}

// --- Menu ⋯ (6.2-b bis) ---------------------------------------------------------------------

const menu = computed<MenuItem[]>(() => [
  ...(props.inList ? [{ id: "tab", label: "Ouvrir dans un onglet" }] : []),
  { id: "duplicate", label: "Dupliquer" },
  { id: "move", label: "Déplacer vers…" },
  // V9 lot A (4.10-c) : l'agent propose des tests par critère d'acceptation.
  ...((requirement.value?.criteria.length ?? 0) > 0 && detail.value?.status !== "ended"
    ? [{ id: "generate", label: "Générer des tests", disabled: agent.generating }]
    : []),
  { id: "copy", label: "Copier l'identifiant" },
  requirement.value?.until
    ? { id: "reopen", label: "Remettre en vigueur", separatorBefore: true }
    : {
        id: "terminate",
        label: "Terminer…",
        hint: "à partir d'une version",
        separatorBefore: true,
      },
  { id: "delete", label: "Supprimer", tone: "danger" },
]);

function onMenu(item: string): void {
  const { projectId, requirementId: id } = props;
  if (id === null) return;
  if (item === "tab") guard(() => requirements.openRequirement(projectId, id));
  else if (item === "generate") guard(() => agent.generateRequirement(projectId, id));
  else if (item === "duplicate")
    guard(async () => {
      await show(await requirements.duplicate(projectId, id));
    });
  else if (item === "move") requirements.dialog = { kind: "moveRequirement", projectId, id };
  else if (item === "copy")
    guard(async () => {
      await navigator.clipboard.writeText(id);
      toasts.show(`${id} copié.`);
    });
  else if (item === "terminate") requirements.dialog = { kind: "terminate", projectId, id };
  else if (item === "reopen") guard(() => requirements.terminate(projectId, id, null));
  else if (item === "delete") remove(id);
}

/** 6.2-b quater : une exigence couverte se termine plutôt ; sinon « Annuler » suffit. */
function remove(id: string): void {
  const { projectId } = props;
  if ((detail.value?.tests.length ?? 0) > 0)
    requirements.dialog = { kind: "delete", projectId, id };
  else guard(() => requirements.remove(projectId, id));
}

// --- Tests et anomalies ----------------------------------------------------------------------

/** Des tests glissés sur la page, ou sur un critère. */
const drop = useRecetteDrop(() => props.projectId);
const whole = computed<RecetteTarget>(() => ({
  kind: "requirement",
  id: props.requirementId ?? "",
  criterion: null,
}));

/** « + Test », « + Créer un test » (6.2-b quinquies) ; `criterion` nul : l'exigence entière. */
function newTest(criterion: string | null = null): void {
  const { projectId, requirementId: id } = props;
  if (id !== null) guard(() => requirements.proposeTest(projectId, id, criterion));
}

function linkTest(): void {
  const { projectId, requirementId: id } = props;
  if (id !== null) requirements.dialog = { kind: "linkTest", projectId, id };
}

/** « retirer le lien » d'un test encore lié à une exigence terminée (6.2-b). */
function unlink(test: string, ended: string): void {
  guard(async () => {
    await requirements.unlink(props.projectId, test, ended);
    toasts.show(`Lien vers ${ended} retiré.`);
  });
}

const reviewLine = computed(() => {
  const n = detail.value?.tests.filter((t) => t.review).length ?? 0;
  return n > 1
    ? `Les ${String(n)} tests qui la couvrent sont à revoir`
    : "Le test qui la couvre est à revoir";
});
</script>

<template>
  <RequirementEntry
    v-if="entry"
    :key="key"
    :entry="entry"
    :project-id="projectId"
    :entry-key="key"
    :detail="detail"
    :crumbs="from"
    :in-list="inList"
    @created="closeNew"
    @saved="onSaved"
    @cancelled="onCancelled"
  />

  <section v-else-if="!detail" class="page req" aria-label="Exigence">
    <div v-if="requirementId !== null" class="page__body">
      <p v-if="loadError" class="page__error" role="alert">{{ loadError }}</p>
      <p v-else class="page__muted">Lecture de l'exigence…</p>
    </div>
  </section>

  <section
    v-else
    ref="page"
    class="page req"
    :aria-labelledby="ids.title"
    @dragover="drop.onDragOver($event, whole)"
    @dragleave="drop.onDragLeave"
    @drop="drop.onDrop($event, whole)"
  >
    <DropFrame
      v-if="drop.isOver(whole)"
      :text="`Déposez pour couvrir ${detail.requirement.id}`"
      :detail="
        detail.criteria.length > 0 ? 'Ou sur un critère, pour ne couvrir que lui' : undefined
      "
    />
    <PageBar
      :heading="inList ? 'h3' : 'h2'"
      :title-id="ids.title"
      :title="detail.requirement.title"
      :hint="`${detail.requirement.title} · ${detail.file}`"
      :code="detail.requirement.id"
      :crumbs="from"
      :menu="menu"
      :menu-label="`Actions de ${detail.requirement.id}`"
      @menu="onMenu"
    >
      <template #facts="{ reduced, narrow }">
        <span v-if="inList || !narrow" class="page__chip">{{
          versionRange(product, detail.requirement)
        }}</span>
        <BarFact
          v-if="!inList && !reduced"
          :text="`${KIND_LABELS[detail.requirement.type]} · Criticité ${CRITICALITY_LABELS[detail.requirement.criticality].toLowerCase()}`"
        />
        <BarFact v-if="mark" :text="mark.text" :spoken="mark.spoken" :tone="mark.tone" />
        <BarFact v-if="agent.generating" text="Génération des tests…" tone="running" />
      </template>
      <!-- Dans un détail, « ⋯ » est au bord ; dans une page, c'est « Modifier ». -->
      <template v-if="inList" #actions>
        <BaseButton
          class="req__edit"
          @click="requirements.startEdit(projectId, detail.requirement.id)"
          >Modifier</BaseButton
        >
      </template>
      <template v-else #main>
        <BaseButton
          class="req__edit"
          @click="requirements.startEdit(projectId, detail.requirement.id)"
          >Modifier</BaseButton
        >
      </template>
    </PageBar>

    <div class="page__body">
      <div v-if="detail.review" class="page__notice req__review" role="note">
        <span>
          <span aria-hidden="true">⟲</span>
          Modifiée {{ whenInSentence(detail.review.at) }} par {{ detail.review.by }} :
          {{ detail.review.summary }}. {{ reviewLine }} ; ils continuent de s'exécuter.
        </span>
        <BaseButton
          v-if="detail.review.previous"
          :aria-pressed="showPrevious"
          @click="showPrevious = !showPrevious"
        >
          {{ showPrevious ? "Masquer l'ancienne version" : "Voir l'ancienne version" }}
        </BaseButton>
      </div>

      <div class="req__columns">
        <div class="req__column">
          <p v-if="inList && detail.requirement.description" class="req__text">
            {{ detail.requirement.description }}
          </p>
          <section v-else-if="!inList" class="req__section" :aria-labelledby="ids.description">
            <h3 :id="ids.description" class="page__part">Description</h3>
            <p class="req__text">{{ detail.requirement.description || "—" }}</p>
          </section>
          <RequirementCriteria
            :requirement-id="detail.requirement.id"
            :criteria="detail.criteria"
            :drop="drop"
            :previous="showPrevious ? (detail.review?.previous ?? null) : null"
            :level="level"
            @new-test="newTest"
          />
          <RequirementLife
            v-if="!inList"
            :detail="detail"
            :product="product"
            :kind="false"
            :level="level"
            @open-folder="guard(() => requirements.openList(projectId, detail?.folder ?? ''))"
            @open="guard(() => show($event))"
          />
        </div>

        <div class="req__column">
          <RequirementTests
            :detail="detail"
            :product="product"
            :level="level"
            @open="guard(() => workbench.openTest(projectId, $event))"
            @create="newTest(null)"
            @link="linkTest"
            @unlink="unlink"
          />

          <section
            v-if="detail.anomalies.length > 0"
            class="req__section"
            :aria-labelledby="ids.anomalies"
          >
            <component :is="level" :id="ids.anomalies" class="page__part">
              Anomalies ouvertes <span class="page__count">{{ detail.anomalies.length }}</span>
            </component>
            <ul class="req__anomalies">
              <li v-for="a in detail.anomalies" :key="a.id">
                <button
                  type="button"
                  class="link req__mono"
                  @click="guard(() => anomalies.openAnomaly(projectId, a.id))"
                >
                  {{ a.id }}
                </button>
                {{ a.title }}
                <span class="req__quiet">
                  · {{ SEVERITY_LABELS[a.severity] }} · {{ ANOMALY_STATUS_LABELS[a.status] }}
                  <template v-if="a.test"> · liée à « {{ a.test }} »</template>
                </span>
              </li>
            </ul>
          </section>

          <RequirementLife
            v-if="inList"
            :detail="detail"
            :product="product"
            kind
            :level="level"
            @open-folder="guard(() => requirements.openList(projectId, detail?.folder ?? ''))"
            @open="guard(() => show($event))"
          />

          <section
            v-if="detail.requirement.source || detail.requirement.endpoints.length > 0"
            class="req__section"
            :aria-labelledby="ids.links"
          >
            <component :is="level" :id="ids.links" class="page__part">Liens</component>
            <p v-if="detail.requirement.source" class="req__text">
              Source : {{ detail.requirement.source }}
            </p>
            <p v-if="detail.requirement.endpoints.length > 0" class="req__text">
              Endpoints concernés :
              <span
                v-for="e in detail.requirement.endpoints"
                :key="e"
                class="page__chip req__endpoint"
                >{{ e }}</span
              >
            </p>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Porte le cadre d'un dépôt. */
.req {
  position: relative;
}

/* Deux colonnes dès que la place le permet, dans un onglet comme dans un détail. */
.req__columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr));
  gap: 1.25rem 2rem;
  align-items: start;
}

.req__column {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  min-width: 0;
}

.req__section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.req__text {
  margin: 0;
}

.req__endpoint {
  margin: 0 0.25rem 0 0;
}

.req__anomalies {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.req__mono {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.req__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
