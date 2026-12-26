<script setup lang="ts">
/**
 * Une exigence (V7 lot B1, `docs/plan-v7.md`, EX1, EX2), sous la barre commune
 * (`docs/plan-meme-barre.md`, MB1) :
 * - 6.2-a ter, sans identifiant : « Nouvelle exigence » dans le dossier ouvert ; son intitulé se
 *   saisit dans la barre (identifiant proposé par le cœur, produit, version métier de création) ;
 * - 6.2-b : ses critères et leurs tests, son cycle de vie (dossier, produit, création, fin,
 *   remplace), les tests qui la couvrent, ses liens ; « ⋯ » (6.2-b bis), dont « Générer des tests » ;
 * - 6.2-b ter, « Modifier » : tout se modifie sur place ; si un critère, le type ou la criticité
 *   change, Arnod demande si le sens change : correction, ou fin et remplaçante.
 * Supprimer une exigence couverte passe par 6.2-b quater (`RequirementDialogs`).
 */
import { computed, nextTick, onMounted, ref, useId, useTemplateRef, watch } from "vue";

import RequirementForm from "@/components/recette/RequirementForm.vue";
import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import ChoiceGroup from "@/components/ui/ChoiceGroup.vue";
import type { MenuItem } from "@/components/ui/menu";
import type { PageCrumb } from "@/components/ui/pageBar";
import PageBar from "@/components/ui/PageBar.vue";
import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { SEVERITY_LABELS, STATUS_LABELS as ANOMALY_STATUS_LABELS } from "@/lib/anomalies";
import { IpcError } from "@/lib/ipc";
import { currentVersion } from "@/lib/recette";
import {
  CRITICALITY_LABELS,
  KIND_LABELS,
  STATUS_LABELS,
  draftOf,
  folderLabel,
  folderName,
  versionNumber,
  versionRange,
} from "@/lib/requirements";
import { whenInSentence } from "@/lib/review";
import { useAgentStore } from "@/stores/agent";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useRecetteStore } from "@/stores/recette";
import { useRequirementsStore } from "@/stores/requirements";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import type { RequirementCheck, RequirementDraft } from "@/types/ipc";

const props = defineProps<{ projectId: string; requirementId: string | null; folder: string }>();

const requirements = useRequirementsStore();
const recette = useRecetteStore();
const windows = useWindowsStore();
const toasts = useToastStore();
const guard = useGuard();
const agent = useAgentStore();
const pages = usePageCrumbs();

/** AG2 (4.10-c) : propositions de l'agent pour les critères de l'exigence. */
function generateTests(): void {
  const id = props.requirementId;
  if (id !== null) guard(() => agent.generateRequirement(props.projectId, id));
}
const ids = {
  title: useId(),
  description: useId(),
  criteria: useId(),
  life: useId(),
  tests: useId(),
  anomalies: useId(),
  links: useId(),
  id: useId(),
  product: useId(),
  since: useId(),
  until: useId(),
  replacement: useId(),
};

const detail = computed(() =>
  props.requirementId === null ? null : requirements.detail(props.projectId, props.requirementId),
);
const requirement = computed(() => detail.value?.requirement ?? null);
const loadError = ref<string | null>(null);
const folders = computed(() => requirements.folders(props.projectId));
const products = computed(() => recette.products(props.projectId));
const product = computed(
  () => products.value.find((p) => p.id === requirement.value?.product) ?? null,
);

/** D'où vient la page : le dossier de l'exigence, sinon le référentiel. */
const from = computed<PageCrumb[]>(() => {
  const folder = detail.value?.folder ?? props.folder;
  const content = { kind: "requirements", projectId: props.projectId, folder } as const;
  return folder === ""
    ? [pages.ofPage("Exigences", content, "Toutes les exigences")]
    : [pages.ofPage(folderName(folder), content, folderLabel(folder))];
});

watch(
  () => [props.projectId, props.requirementId] as const,
  ([projectId, id]) => {
    if (!(projectId in requirements.lists)) guard(() => requirements.load(projectId));
    if (!(projectId in recette.lists)) guard(() => recette.load(projectId));
    if (id !== null) {
      requirements.loadDetail(projectId, id).catch((error: unknown) => {
        loadError.value = error instanceof Error ? error.message : String(error);
      });
    }
  },
  { immediate: true },
);

// --- Nouvelle exigence (6.2-a ter) ------------------------------------------------------

const newId = ref("");
const newProduct = ref("");
const newSince = ref("");
const draft = ref<RequirementDraft>(draftOf(null, props.folder));
const error = ref<string | null>(null);
const busy = ref(false);

const chosenProduct = computed(() => products.value.find((p) => p.id === newProduct.value) ?? null);
const newVersions = computed(() => chosenProduct.value?.versions ?? []);

watch(
  () => props.requirementId === null,
  (isNew) => {
    if (!isNew) return;
    guard(async () => {
      newId.value = await requirements.propose(props.projectId, props.folder);
    });
  },
  { immediate: true },
);

watch(
  products,
  (list) => {
    if (newProduct.value === "" && list[0]) newProduct.value = list[0].id;
  },
  { immediate: true },
);

watch(
  newVersions,
  (versions) => {
    if (versions.some((v) => v.id === newSince.value)) return;
    newSince.value = currentVersion(chosenProduct.value)?.id ?? "";
  },
  { immediate: true },
);

watch(
  () => draft.value.folder,
  (folder, before) => {
    if (props.requirementId !== null || folder === before) return;
    guard(async () => {
      newId.value = await requirements.propose(props.projectId, folder);
    });
  },
);

// --- Intitulé, saisi dans la barre -------------------------------------------------------

const page = useTemplateRef<HTMLElement>("page");

async function focusIn(selector: string): Promise<void> {
  await nextTick();
  page.value?.querySelector<HTMLElement>(selector)?.focus();
}

onMounted(() => {
  if (props.requirementId === null) void focusIn(".req__entry");
});

function submit(): Promise<void> {
  return props.requirementId === null ? create() : save();
}

/** « Annuler » : la nouvelle exigence n'est pas créée, ou celle-ci reste comme elle était. */
function cancel(): void {
  if (props.requirementId === null) {
    guard(() => requirements.cancelNew(props.projectId, props.folder));
  } else {
    leaveEdit();
  }
}

function message(caught: unknown): string {
  return caught instanceof IpcError || caught instanceof Error ? caught.message : String(caught);
}

async function create(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    await requirements.create(props.projectId, {
      id: newId.value,
      product: newProduct.value,
      since: newSince.value,
      draft: draft.value,
    });
  } catch (caught) {
    error.value = message(caught);
  } finally {
    busy.value = false;
  }
}

// --- Modifier (6.2-b ter) ----------------------------------------------------------------

const editing = ref(false);
const check = ref<RequirementCheck | null>(null);
/** « Le sens de l'exigence change-t-il ? » : `null` tant que l'on n'a pas répondu. */
const meaning = ref<"correction" | "review" | "replace" | null>(null);
const until = ref("");
const replacement = ref("");
let checkTimer: ReturnType<typeof setTimeout> | undefined;

function startEdit(): void {
  if (!detail.value) return;
  draft.value = draftOf(detail.value.requirement, detail.value.folder);
  check.value = null;
  meaning.value = null;
  error.value = null;
  editing.value = true;
  void focusIn(".req__entry");
}

function leaveEdit(): void {
  editing.value = false;
  void focusIn(".req__edit");
}

watch(
  draft,
  (value) => {
    if (!editing.value || props.requirementId === null) return;
    const id = props.requirementId;
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => {
      requirements
        .check(props.projectId, id, value)
        .then((result) => {
          const first = check.value === null || check.value.changes.length === 0;
          check.value = result;
          if (first && result.changes.length > 0) {
            until.value = result.until ?? "";
            replacement.value = result.replacementId;
          }
        })
        .catch(() => undefined);
    }, 250);
  },
  { deep: true },
);

const changesMeaning = computed(() => (check.value?.changes.length ?? 0) > 0);

// --- Analyse d'impact (V8 lot C, 6.6-a) --------------------------------------------------

const anomaliesStore = useAnomaliesStore();
const showPrevious = ref(false);
const reviewCount = computed(() => detail.value?.tests.filter((t) => t.review).length ?? 0);

/** Trois réponses, et ce que devient l'exigence avec chacune (6.2-b). */
const meanings = computed(() => {
  const d = detail.value;
  const id = d?.requirement.id ?? "";
  return [
    {
      id: "correction" as const,
      label: "Non, c'est une correction",
      hint: `Faute, précision, reformulation : ${id} est mise à jour, ses tests et ses résultats restent liés.`,
    },
    {
      id: "review" as const,
      label: "Oui, ses tests sont à revoir",
      hint: `${id} est mise à jour ; ${testsLine(d?.tests.length ?? 0)} marqués ⟲ à revoir, et continuent de s'exécuter.`,
    },
    {
      id: "replace" as const,
      label: "Oui, la règle change",
      hint: `${id} prend fin ; une nouvelle exigence la remplace avec ces critères. Les résultats déjà obtenus restent sur ${id}.`,
    },
  ];
});

function testsLine(n: number): string {
  if (n === 0) return "aucun test ne la couvre, rien n'est";
  return n > 1 ? `les ${String(n)} tests qui la couvrent sont` : "le test qui la couvre est";
}

const reviewLine = computed(() => {
  const n = reviewCount.value;
  return n > 1
    ? `Les ${String(n)} tests qui la couvrent sont à revoir`
    : "Le test qui la couvre est à revoir";
});

/** Texte d'avant d'un critère changé, montré barré avec « Voir l'ancienne version ». */
function previousText(id: string): string | null {
  if (!showPrevious.value) return null;
  const before = detail.value?.review?.previous?.criteria.find((c) => c.id === id);
  const now = detail.value?.requirement.criteria.find((c) => c.id === id);
  return before && before.text !== now?.text ? before.text : null;
}

function openAnomaly(id: string): void {
  guard(() => anomaliesStore.openAnomaly(props.projectId, id));
}
const endVersions = computed(() => {
  const list = product.value?.versions ?? [];
  const since = list.findIndex((v) => v.id === requirement.value?.since);
  return since < 0 ? list : list.slice(since);
});
const fromVersion = computed(() => {
  const list = product.value?.versions ?? [];
  const at = list.findIndex((v) => v.id === until.value);
  return at < 0 ? null : (list[at + 1] ?? null);
});
/** Où en est la saisie : « Nouvelle », « 1 changement de sens ». */
const entryState = computed(() => {
  if (props.requirementId === null) return "Nouvelle";
  const n = check.value?.changes.length ?? 0;
  return n === 0 ? "" : `${String(n)} changement${n > 1 ? "s" : ""} de sens`;
});
const submitLabel = computed(() => {
  if (props.requirementId === null) return "Créer l'exigence";
  return changesMeaning.value && meaning.value === "replace"
    ? "Terminer et remplacer"
    : "Enregistrer";
});

async function save(): Promise<void> {
  if (busy.value || props.requirementId === null) return;
  if (changesMeaning.value && meaning.value === null) {
    error.value = "Dites d'abord si le sens de l'exigence change.";
    return;
  }
  busy.value = true;
  error.value = null;
  try {
    const replace = changesMeaning.value && meaning.value === "replace";
    await requirements.edit(
      props.projectId,
      props.requirementId,
      draft.value,
      replace ? until.value : null,
      replace ? replacement.value : null,
      changesMeaning.value && meaning.value === "review",
    );
    leaveEdit();
  } catch (caught) {
    error.value = message(caught);
  } finally {
    busy.value = false;
  }
}

// --- Menu ⋯ (6.2-b bis) ------------------------------------------------------------------

const menu = computed<MenuItem[]>(() => [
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
  const id = props.requirementId;
  if (id === null) return;
  if (item === "generate") generateTests();
  else if (item === "duplicate") guard(() => requirements.duplicate(props.projectId, id));
  else if (item === "move")
    requirements.dialog = { kind: "moveRequirement", projectId: props.projectId, id };
  else if (item === "copy")
    guard(async () => {
      await navigator.clipboard.writeText(id);
      toasts.show(`${id} copié.`);
    });
  else if (item === "terminate")
    requirements.dialog = { kind: "terminate", projectId: props.projectId, id };
  else if (item === "reopen") guard(() => requirements.terminate(props.projectId, id, null));
  else if (item === "delete") remove();
}

/** 6.2-b quater : une exigence couverte se termine plutôt ; sinon « Annuler » suffit. */
function remove(): void {
  const id = props.requirementId;
  if (id === null) return;
  if ((detail.value?.tests.length ?? 0) > 0) {
    requirements.dialog = { kind: "delete", projectId: props.projectId, id };
  } else {
    guard(() => requirements.remove(props.projectId, id));
  }
}

/** État dans la barre : un test en échec passe avant la couverture. */
const state = computed<{ mark: string; text: string; tone: "ok" | "ko" | "muted" } | null>(() => {
  if (!detail.value) return null;
  const { status, failed } = detail.value;
  if (failed && status !== "ended") return { mark: "✕ ", text: "En échec", tone: "ko" };
  const { mark, text } = STATUS_LABELS[status];
  return { mark: mark && `${mark} `, text, tone: status === "covered" ? "ok" : "muted" };
});

const coveredCriteria = computed(
  () => detail.value?.criteria.filter((c) => c.tests > 0).length ?? 0,
);

function openTest(path: string): void {
  guard(() => windows.openSelection({ kind: "test", projectId: props.projectId, path }, false));
}

/** « + Test », « + Créer un test » (6.2-b quinquies) ; `criterion` nul : l'exigence entière. */
function newTest(criterion: string | null = null): void {
  const id = props.requirementId;
  if (id !== null) guard(() => requirements.proposeTest(props.projectId, id, criterion));
}

function linkTest(): void {
  const id = props.requirementId;
  if (id !== null) requirements.dialog = { kind: "linkTest", projectId: props.projectId, id };
}

/** « retirer le lien » d'un test encore lié à une exigence terminée (6.2-b). */
function unlinkEnded(test: string, ended: string): void {
  guard(async () => {
    await requirements.unlink(props.projectId, test, ended);
    toasts.show(`Lien vers ${ended} retiré.`);
  });
}

const staleTests = computed(() => detail.value?.tests.filter((t) => t.endedLinks.length > 0) ?? []);

function openOther(id: string): void {
  guard(() => requirements.openRequirement(props.projectId, id));
}
</script>

<template>
  <!-- 6.2-a ter, nouvelle exigence ; 6.2-b ter, modifier. -->
  <form
    v-if="requirementId === null || (editing && detail)"
    ref="page"
    class="page req req__form"
    novalidate
    :aria-label="requirementId === null ? 'Nouvelle exigence' : `Modifier ${requirementId}`"
    @submit.prevent="submit"
  >
    <PageBar
      :title-id="ids.title"
      :title="draft.title"
      :code="requirementId ?? newId"
      :crumbs="from"
      :help-label="requirementId === null ? 'Aide sur une exigence' : 'Aide sur les modifications'"
    >
      <template #title>
        <input
          v-model="draft.title"
          class="req__entry"
          type="text"
          autocomplete="off"
          aria-label="Intitulé"
          placeholder="Intitulé de l'exigence"
        />
      </template>
      <template #facts="{ narrow }">
        <StateTag v-if="entryState && !narrow" :label="entryState" tone="current" />
      </template>
      <template #actions><BaseButton @click="cancel">Annuler</BaseButton></template>
      <template #help>
        <p v-if="requirementId === null">
          L'identifiant est proposé d'après ses voisins ; l'exigence s'applique à partir de sa
          version métier de création.
        </p>
        <p v-else>
          Arnod demande si le sens change dès qu'un critère, le type ou la criticité change ;
          l'intitulé, la description et le dossier se modifient sans question.
        </p>
        <p>Chaque critère garde son identifiant ; un identifiant retiré n'est pas réutilisé.</p>
      </template>
      <template #main>
        <BaseButton variant="primary" type="submit" :disabled="busy">{{ submitLabel }}</BaseButton>
      </template>
    </PageBar>
    <div class="page__body">
      <p v-if="requirementId === null && products.length === 0" class="page__error" role="alert">
        Créez d'abord un produit et ses versions métier : une exigence est créée dans une version.
      </p>
      <p v-if="error" class="page__error" role="alert">{{ error }}</p>
      <RequirementForm v-model="draft" :requirement="requirement" :folders="folders">
        <template v-if="detail && changesMeaning" #side>
          <div class="req__meaning">
            <ChoiceGroup
              v-model="meaning"
              title
              label="Le sens de l'exigence change-t-il ?"
              :options="meanings"
            >
              <template #more="{ option }">
                <div v-if="option.id === 'replace'" class="req__replace">
                  <div class="req__field">
                    <label :for="ids.until">Fin de {{ detail.requirement.id }}</label>
                    <select :id="ids.until" v-model="until">
                      <option v-for="v in endVersions" :key="v.id" :value="v.id">
                        {{ v.number }}
                      </option>
                    </select>
                    <p class="req__quiet">dernière version où elle s'applique</p>
                  </div>
                  <div class="req__field">
                    <label :for="ids.replacement">Remplaçante</label>
                    <input
                      :id="ids.replacement"
                      v-model="replacement"
                      class="req__mono"
                      type="text"
                      autocomplete="off"
                    />
                    <p class="req__quiet">
                      <template v-if="fromVersion">à partir de {{ fromVersion.number }}</template>
                      <template v-else>aucune version ne suit : ajoutez-la d'abord</template>
                    </p>
                  </div>
                </div>
              </template>
            </ChoiceGroup>
            <div class="req__changes">
              <p class="field-label">Ce qui change</p>
              <p v-for="c in check?.changes ?? []" :key="c.what" class="req__change">
                <span class="req__mono">{{ c.what }}</span>
                <del v-if="c.before">{{ c.before }}</del>
                <ins v-if="c.after">{{ c.after }}</ins>
              </p>
            </div>
          </div>
        </template>
        <template #aside>
          <template v-if="requirementId === null">
            <div class="req__field">
              <label :for="ids.id">Identifiant</label>
              <input
                :id="ids.id"
                v-model="newId"
                class="req__mono"
                type="text"
                autocomplete="off"
              />
            </div>
            <div class="req__field">
              <label :for="ids.product">Produit</label>
              <select :id="ids.product" v-model="newProduct">
                <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}</option>
              </select>
            </div>
            <div class="req__field">
              <label :for="ids.since">Version métier de création</label>
              <select :id="ids.since" v-model="newSince">
                <option v-for="v in newVersions" :key="v.id" :value="v.id">{{ v.number }}</option>
              </select>
            </div>
          </template>
          <div v-else-if="detail" class="req__field">
            <span class="field-label">Produit et création</span>
            <span>
              {{ product?.name ?? detail.requirement.product }} ·
              {{ versionNumber(product, detail.requirement.since) }}
              <span class="req__quiet">· fixés à la création</span>
            </span>
          </div>
        </template>
      </RequirementForm>
    </div>
  </form>

  <section v-else-if="!detail" class="page req" aria-label="Exigence">
    <div class="page__body">
      <p v-if="loadError" class="page__error" role="alert">{{ loadError }}</p>
      <p v-else class="page__muted">Lecture de l'exigence…</p>
    </div>
  </section>

  <!-- 6.2-b : une exigence. -->
  <section v-else ref="page" class="page req" :aria-labelledby="ids.title">
    <PageBar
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
        <BarFact v-if="!narrow" :text="versionRange(product, detail.requirement)" />
        <BarFact
          v-if="!reduced"
          :text="`${KIND_LABELS[detail.requirement.type]} · Criticité ${CRITICALITY_LABELS[detail.requirement.criticality].toLowerCase()}`"
        />
        <BarFact
          v-if="state"
          :text="`${state.mark}${state.text}`"
          :spoken="state.text"
          :tone="state.tone"
        />
        <BarFact v-if="agent.generating" text="Génération des tests…" tone="running" />
      </template>
      <template #main>
        <BaseButton class="req__edit" @click="startEdit">Modifier</BaseButton>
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
          <section class="req__section" :aria-labelledby="ids.description">
            <h3 :id="ids.description" class="page__part">Description</h3>
            <p class="req__text">{{ detail.requirement.description || "—" }}</p>
          </section>

          <section class="req__section" :aria-labelledby="ids.criteria">
            <h3 :id="ids.criteria" class="page__part">
              Critères d'acceptation
              <span v-if="detail.criteria.length > 0" class="page__count">
                {{ coveredCriteria }} sur {{ detail.criteria.length }} couverts
              </span>
            </h3>
            <ul v-if="detail.criteria.length > 0" class="page__card req__criteria">
              <li v-for="c in detail.criteria" :key="c.id">
                <span class="req__mono req__cid">{{ c.id }}</span>
                <span class="req__ctext">
                  <del v-if="previousText(c.id) !== null" class="req__old">{{
                    previousText(c.id)
                  }}</del>
                  {{ c.text }}
                </span>
                <span class="req__quiet">
                  {{ c.tests === 0 ? "Aucun test" : `${c.tests} test${c.tests > 1 ? "s" : ""}` }}
                </span>
                <button
                  type="button"
                  class="link req__add"
                  :aria-label="
                    c.tests === 0 ? `Créer un test pour ${c.id}` : `Ajouter un test pour ${c.id}`
                  "
                  @click="newTest(c.id)"
                >
                  {{ c.tests === 0 ? "+ Créer un test" : "+ Test" }}
                </button>
              </li>
            </ul>
            <p v-else class="page__muted">
              Aucun critère : un test couvre alors l'exigence entière.
            </p>
          </section>

          <section class="req__section" :aria-labelledby="ids.life">
            <h3 :id="ids.life" class="page__part">Cycle de vie</h3>
            <dl class="req__facts">
              <div>
                <dt>Dossier</dt>
                <dd>
                  <button
                    type="button"
                    class="link"
                    @click="guard(() => requirements.openList(projectId, detail?.folder ?? ''))"
                  >
                    {{ folderLabel(detail.folder) }}
                  </button>
                </dd>
              </div>
              <div>
                <dt>Produit</dt>
                <dd>{{ product?.name ?? detail.requirement.product }}</dd>
              </div>
              <div>
                <dt>Créée en</dt>
                <dd>{{ versionNumber(product, detail.requirement.since) }}</dd>
              </div>
              <div>
                <dt>Fin</dt>
                <dd>
                  <template v-if="detail.requirement.until">
                    {{ versionNumber(product, detail.requirement.until) }}
                    <span class="req__quiet">· dernière version où elle s'applique</span>
                  </template>
                  <template v-else
                    >aucune <span class="req__quiet">· toujours en vigueur</span></template
                  >
                </dd>
              </div>
              <div v-if="detail.replaces">
                <dt>Remplace</dt>
                <dd>
                  <button
                    type="button"
                    class="link req__mono"
                    @click="openOther(detail.replaces.id)"
                  >
                    {{ detail.replaces.id }}
                  </button>
                  {{ detail.replaces.title }}
                  <span class="req__quiet">· {{ versionRange(product, detail.replaces) }}</span>
                </dd>
              </div>
              <div v-if="detail.replacedBy">
                <dt>Remplacée par</dt>
                <dd>
                  <button
                    type="button"
                    class="link req__mono"
                    @click="openOther(detail.replacedBy.id)"
                  >
                    {{ detail.replacedBy.id }}
                  </button>
                  {{ detail.replacedBy.title }}
                </dd>
              </div>
            </dl>
          </section>
        </div>

        <div class="req__column">
          <section class="req__section" :aria-labelledby="ids.tests">
            <div class="page__part">
              <h3 :id="ids.tests">Tests qui la couvrent</h3>
              <span class="page__count">
                <template v-if="detail.tests.some((t) => t.result !== null)">
                  {{ detail.passed }}/{{ detail.tests.length }} réussis
                </template>
                <template v-else>{{ detail.tests.length }}</template>
                <template v-if="reviewCount > 0"> · {{ reviewCount }} à revoir</template>
              </span>
              <span class="page__end req__adds">
                <button type="button" class="link req__add" @click="newTest(null)">
                  + Créer un test
                </button>
                <button type="button" class="link req__add" @click="linkTest">
                  + Lier un test
                </button>
              </span>
            </div>
            <div v-if="detail.tests.length > 0" class="page__card">
              <table
                class="page__table req__table"
                :aria-label="`Tests de ${detail.requirement.id}`"
              >
                <thead>
                  <tr>
                    <th scope="col">Test</th>
                    <th scope="col">Critère</th>
                    <th scope="col">Métier</th>
                    <th scope="col">Dernier</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="t in detail.tests" :key="t.path">
                    <td>
                      <button type="button" class="link" @click="openTest(t.path)">
                        {{ t.name }}
                      </button>
                      <span v-if="t.review" class="req__revoir">⟲ à revoir</span>
                      <span class="req__quiet req__path">
                        {{ t.path.split("/").slice(0, -1).join(" / ")
                        }}<template v-if="t.endedLinks.length > 0">
                          · lié aussi à {{ t.endedLinks.join(", ") }}, terminée</template
                        >
                      </span>
                    </td>
                    <td class="req__mono">
                      {{ t.criteria.length > 0 ? t.criteria.join(", ") : "toute" }}
                    </td>
                    <td class="req__mono">
                      {{
                        t.version
                          ? versionNumber(product, t.version)
                          : (product?.versions[0]?.number ?? "—")
                      }}
                    </td>
                    <td class="req__result">
                      <span v-if="t.result === true" class="req__ok">✓ Réussi</span>
                      <span v-else-if="t.result === false" class="req__ko">✕ Échec</span>
                      <span v-else class="req__quiet">jamais joué</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="page__muted">Aucun test ne la couvre encore.</p>
            <p v-for="t in staleTests" :key="t.path" class="page__notice" role="note">
              <span>
                « {{ t.name }} » couvre encore {{ t.endedLinks.join(", ") }}, terminée. Mettre à
                jour le test ou
                <template v-for="(e, index) in t.endedLinks" :key="e"
                  ><template v-if="index > 0">, </template
                  ><button type="button" class="link" @click="unlinkEnded(t.path, e)">
                    retirer le lien vers {{ e }}
                  </button></template
                >.
              </span>
            </p>
          </section>

          <section
            v-if="detail.anomalies.length > 0"
            class="req__section"
            :aria-labelledby="ids.anomalies"
          >
            <h3 :id="ids.anomalies" class="page__part">
              Anomalies ouvertes <span class="page__count">{{ detail.anomalies.length }}</span>
            </h3>
            <ul class="req__anomalies">
              <li v-for="a in detail.anomalies" :key="a.id">
                <button type="button" class="link req__mono" @click="openAnomaly(a.id)">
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

          <section
            v-if="detail.requirement.source || detail.requirement.endpoints.length > 0"
            class="req__section"
            :aria-labelledby="ids.links"
          >
            <h3 :id="ids.links" class="page__part">Liens</h3>
            <p v-if="detail.requirement.source" class="req__text">
              Source : {{ detail.requirement.source }}
            </p>
            <p v-if="detail.requirement.endpoints.length > 0" class="req__text">
              Endpoints concernés :
              <span
                v-for="e in detail.requirement.endpoints"
                :key="e"
                class="req__chip req__mono"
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
.req__entry {
  box-sizing: border-box;
  width: 100%;
  font-weight: 600;
}

.req__quiet {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.req__mono {
  font-family: var(--font-mono);
}

.link.req__mono {
  font-size: var(--text-small);
}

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

.req__criteria {
  margin: 0;
  padding: 0;
  list-style: none;
}

.req__criteria li {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  padding: 0.5rem 1rem;
}

.req__criteria li + li {
  border-top: 1px solid var(--color-border);
}

.req__cid {
  flex: none;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.req__ctext {
  flex: 1;
}

.req__old {
  margin-right: 0.375rem;
  color: var(--color-muted);
}

.req__add {
  flex: none;
  font-size: var(--text-small);
  font-weight: 400;
  white-space: nowrap;
}

.req__adds {
  display: flex;
  gap: 0.75rem;
}

.req__facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.25rem 1.5rem;
  align-items: baseline;
  margin: 0;
}

.req__facts div {
  display: contents;
}

.req__facts dt {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.req__facts dd {
  margin: 0;
}

.req__path {
  display: block;
}

.req__result {
  white-space: nowrap;
}

.req__ok {
  color: var(--color-success);
}

.req__ko {
  color: var(--color-danger);
}

.req__revoir {
  margin-left: 0.375rem;
  font-size: var(--text-small);
}

.req__anomalies {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.req__chip {
  display: inline-block;
  margin-right: 0.25rem;
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-md);
  font-size: var(--text-small);
  background-color: var(--color-chip);
}

.req__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.req__field :is(input, select) {
  box-sizing: border-box;
  width: 100%;
}

.req__meaning {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.req__replace {
  display: flex;
  gap: 1rem;
}

.req__changes {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.req__change {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
}

.req__change del {
  color: var(--color-danger);
}

.req__change ins {
  text-decoration: none;
  color: var(--color-success);
}
</style>
