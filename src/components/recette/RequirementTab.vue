<script setup lang="ts">
/**
 * Une exigence (V7 lot B1, `docs/plan-v7.md`, EX1, EX2) :
 * - 6.2-a ter, sans identifiant : « Nouvelle exigence » dans le dossier ouvert (identifiant
 *   proposé par le cœur, produit, version métier de création obligatoire) ;
 * - 6.2-b : ses critères et leurs tests, son cycle de vie (dossier, produit, création, fin,
 *   remplace), les tests qui la couvrent, ses liens ; menu ⋯ (6.2-b bis) ;
 * - 6.2-b ter, « Modifier » : tout se modifie sur place ; si un critère, le type ou la criticité
 *   change, Arnod demande si le sens change : correction, ou fin et remplaçante.
 * Supprimer une exigence couverte passe par 6.2-b quater (`RequirementDialogs`).
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import RequirementForm from "@/components/recette/RequirementForm.vue";
import { useGuard } from "@/composables/useGuard";
import { IpcError } from "@/lib/ipc";
import {
  CRITICALITY_LABELS,
  KIND_LABELS,
  STATUS_LABELS,
  draftOf,
  folderLabel,
  versionNumber,
  versionRange,
} from "@/lib/requirements";
import { SEVERITY_LABELS, STATUS_LABELS as ANOMALY_STATUS_LABELS } from "@/lib/anomalies";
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

/** AG2 (4.10-c) : propositions de l'agent pour les critères de l'exigence. */
function generateTests(): void {
  const id = props.requirementId;
  if (id !== null) guard(() => agent.generateRequirement(props.projectId, id));
}
const ids = {
  id: useId(),
  idHint: useId(),
  product: useId(),
  since: useId(),
  sinceHint: useId(),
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

const newVersions = computed(
  () => products.value.find((p) => p.id === newProduct.value)?.versions ?? [],
);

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
    // La version en cours, sinon la dernière.
    newSince.value =
      versions.find((v) => v.state === "inProgress")?.id ?? versions.at(-1)?.id ?? "";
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
const summaryLine = computed(() => {
  const n = check.value?.changes.length ?? 0;
  if (n === 0) return "";
  return `${String(n)} changement${n > 1 ? "s" : ""} de sens`;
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
    editing.value = false;
  } catch (caught) {
    error.value = message(caught);
  } finally {
    busy.value = false;
  }
}

// --- Menu ⋯ (6.2-b bis) ------------------------------------------------------------------

const menuItems = computed<MenuItem[]>(() => [
  { id: "edit", label: "Modifier" },
  { id: "duplicate", label: "Dupliquer" },
  { id: "move", label: "Déplacer vers…" },
  { id: "copy", label: "Copier l'identifiant" },
  requirement.value?.until
    ? { id: "reopen", label: "Remettre en vigueur", separatorBefore: true }
    : {
        id: "terminate",
        label: "Terminer…",
        hint: "à partir d'une version",
        separatorBefore: true,
      },
  { id: "delete", label: "Supprimer…", tone: "danger" },
]);

function onMenu(item: string): void {
  const id = props.requirementId;
  if (id === null) return;
  if (item === "edit") startEdit();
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
  <div class="req">
    <p class="req__crumbs">
      {{
        requirements
          .crumbs({ kind: "requirement", projectId, id: requirementId, folder })
          .join(" / ")
      }}
    </p>

    <!-- 6.2-a ter : nouvelle exigence. -->
    <form v-if="requirementId === null" class="req__form" novalidate @submit.prevent="create">
      <header class="req__head">
        <h2 class="req__title">Nouvelle exigence</h2>
        <span class="req__spacer" />
        <BaseButton @click="guard(() => requirements.cancelNew(projectId, folder))">
          Annuler
        </BaseButton>
        <BaseButton variant="primary" type="submit" :disabled="busy">Créer l'exigence</BaseButton>
      </header>
      <p v-if="products.length === 0" class="req__error" role="alert">
        Créez d'abord un produit et ses versions métier : une exigence est créée dans une version.
      </p>
      <p v-if="error" class="req__error" role="alert">{{ error }}</p>
      <RequirementForm v-model="draft" :requirement="null" :folders="folders">
        <template #aside>
          <div class="req__field">
            <label :for="ids.id">Identifiant</label>
            <input
              :id="ids.id"
              v-model="newId"
              class="req__mono"
              type="text"
              autocomplete="off"
              :aria-describedby="ids.idHint"
            />
            <p :id="ids.idHint" class="req__hint">Proposé d'après les identifiants voisins.</p>
          </div>
          <div class="req__field">
            <label :for="ids.product">Produit</label>
            <select :id="ids.product" v-model="newProduct">
              <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
          </div>
          <div class="req__field">
            <label :for="ids.since">Version métier de création</label>
            <select :id="ids.since" v-model="newSince" :aria-describedby="ids.sinceHint">
              <option v-for="v in newVersions" :key="v.id" :value="v.id">{{ v.number }}</option>
            </select>
            <p :id="ids.sinceHint" class="req__hint">Obligatoire.</p>
          </div>
        </template>
      </RequirementForm>
    </form>

    <p v-else-if="loadError && !detail" class="req__error" role="alert">{{ loadError }}</p>
    <p v-else-if="!detail" class="req__hint">Lecture de l'exigence…</p>

    <!-- 6.2-b ter : modifier. -->
    <form v-else-if="editing" class="req__form" novalidate @submit.prevent="save">
      <header class="req__head">
        <h2 class="req__title">
          <span class="req__mono">{{ detail.requirement.id }}</span>
        </h2>
        <span v-if="summaryLine" class="req__summary">{{ summaryLine }}</span>
        <span class="req__spacer" />
        <BaseButton @click="editing = false">Annuler</BaseButton>
        <BaseButton variant="primary" type="submit" :disabled="busy">
          {{ changesMeaning && meaning === "replace" ? "Terminer et remplacer" : "Enregistrer" }}
        </BaseButton>
      </header>
      <p v-if="error" class="req__error" role="alert">{{ error }}</p>
      <RequirementForm v-model="draft" :requirement="detail.requirement" :folders="folders">
        <template #side>
          <fieldset v-if="changesMeaning" class="req__meaning">
            <legend>Le sens de l'exigence change-t-il ?</legend>
            <label class="req__option">
              <input v-model="meaning" type="radio" value="correction" />
              <span>
                <strong>Non, c'est une correction</strong>
                <span class="req__hint">
                  Faute, précision, reformulation : {{ detail.requirement.id }} est mise à jour, ses
                  tests et ses résultats restent liés.
                </span>
              </span>
            </label>
            <label class="req__option">
              <input v-model="meaning" type="radio" value="review" />
              <span>
                <strong>Oui, ses tests sont à revoir</strong>
                <span class="req__hint">
                  {{ detail.requirement.id }} est mise à jour ;
                  {{ testsLine(detail.tests.length) }} marqués ⟲ à revoir, et continuent de
                  s'exécuter.
                </span>
              </span>
            </label>
            <label class="req__option">
              <input v-model="meaning" type="radio" value="replace" />
              <span>
                <strong>Oui, la règle change</strong>
                <span class="req__hint">
                  {{ detail.requirement.id }} prend fin ; une nouvelle exigence la remplace avec ces
                  critères. Les résultats déjà obtenus restent sur {{ detail.requirement.id }}.
                </span>
              </span>
            </label>
            <div v-if="meaning === 'replace'" class="req__replace">
              <div class="req__field">
                <label :for="ids.until">Fin de {{ detail.requirement.id }}</label>
                <select :id="ids.until" v-model="until">
                  <option v-for="v in endVersions" :key="v.id" :value="v.id">
                    {{ v.number }}
                  </option>
                </select>
                <p class="req__hint">dernière version où elle s'applique</p>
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
                <p class="req__hint">
                  <template v-if="fromVersion">à partir de {{ fromVersion.number }}</template>
                  <template v-else>aucune version ne suit : ajoutez-la d'abord</template>
                </p>
              </div>
            </div>
            <div class="req__changes">
              <p class="req__caption">Ce qui change</p>
              <p v-for="c in check?.changes ?? []" :key="c.what" class="req__change">
                <span class="req__mono">{{ c.what }}</span>
                <del v-if="c.before">{{ c.before }}</del>
                <ins v-if="c.after">{{ c.after }}</ins>
              </p>
            </div>
          </fieldset>
          <p class="req__hint">
            Arnod demande si le sens change dès qu'un critère, le type ou la criticité change ;
            seuls l'intitulé, la description et le dossier se modifient sans question.
          </p>
        </template>
        <template #aside>
          <div class="req__field">
            <span class="req__caption">Produit et création</span>
            <span>
              {{ product?.name ?? detail.requirement.product }} ·
              {{ versionNumber(product, detail.requirement.since) }}
              <span class="req__hint">· fixés à la création</span>
            </span>
          </div>
        </template>
      </RequirementForm>
    </form>

    <!-- 6.2-b : une exigence. -->
    <template v-else>
      <header class="req__head">
        <h2 class="req__title">
          <span class="req__mono">{{ detail.requirement.id }}</span>
          {{ detail.requirement.title }}
        </h2>
        <span class="req__chip req__mono">{{ versionRange(product, detail.requirement) }}</span>
        <span class="req__chip">{{ KIND_LABELS[detail.requirement.type] }}</span>
        <span class="req__chip"
          >Criticité {{ CRITICALITY_LABELS[detail.requirement.criticality] }}</span
        >
        <span
          v-if="detail.failed && detail.status !== 'ended'"
          class="req__status req__status--failed"
        >
          <span aria-hidden="true">✕</span> En échec
        </span>
        <span v-else class="req__status" :class="`req__status--${detail.status}`">
          <span v-if="STATUS_LABELS[detail.status].mark" aria-hidden="true">
            {{ STATUS_LABELS[detail.status].mark }}
          </span>
          {{ STATUS_LABELS[detail.status].text }}
        </span>
        <span class="req__spacer" />
        <!-- V9 lot A (4.10-c) : l'agent propose des tests par critère d'acceptation. -->
        <BaseButton
          v-if="detail.requirement.criteria.length > 0 && detail.status !== 'ended'"
          :disabled="agent.generating"
          @click="generateTests"
        >
          {{ agent.generating ? "Génération…" : "Générer des tests" }}
        </BaseButton>
        <BaseButton @click="startEdit">Modifier</BaseButton>
        <BaseMenu
          :items="menuItems"
          :label="`Actions de ${detail.requirement.id}`"
          align="end"
          @select="onMenu"
        >
          <template #trigger="{ attrs }">
            <BaseButton v-bind="attrs" :aria-label="`Actions de ${detail.requirement.id}`">
              ⋯
            </BaseButton>
          </template>
        </BaseMenu>
      </header>

      <div v-if="detail.review" class="req__review" role="note">
        <p class="req__review-text">
          <span aria-hidden="true">⟲</span>
          Modifiée {{ whenInSentence(detail.review.at) }} par {{ detail.review.by }} :
          {{ detail.review.summary }}. {{ reviewLine }} ; ils continuent de s'exécuter.
        </p>
        <BaseButton
          v-if="detail.review.previous"
          :aria-pressed="showPrevious"
          @click="showPrevious = !showPrevious"
        >
          {{ showPrevious ? "Masquer l'ancienne version" : "Voir l'ancienne version" }}
        </BaseButton>
      </div>

      <section class="req__section" aria-labelledby="req-description">
        <h3 id="req-description" class="req__subtitle">Description</h3>
        <p class="req__text">{{ detail.requirement.description || "—" }}</p>
      </section>

      <section class="req__section" aria-labelledby="req-criteria">
        <h3 id="req-criteria" class="req__subtitle">
          Critères d'acceptation
          <span v-if="detail.criteria.length > 0" class="req__summary">
            {{ coveredCriteria }} sur {{ detail.criteria.length }} couverts
          </span>
        </h3>
        <ul v-if="detail.criteria.length > 0" class="req__criteria">
          <li v-for="c in detail.criteria" :key="c.id">
            <span class="req__mono req__cid">{{ c.id }}</span>
            <span class="req__ctext">
              <del v-if="previousText(c.id) !== null" class="req__old">{{
                previousText(c.id)
              }}</del>
              {{ c.text }}
            </span>
            <span class="req__hint">
              {{ c.tests === 0 ? "Aucun test" : `${c.tests} test${c.tests > 1 ? "s" : ""}` }}
            </span>
            <button
              type="button"
              class="req__add"
              :aria-label="
                c.tests === 0 ? `Créer un test pour ${c.id}` : `Ajouter un test pour ${c.id}`
              "
              @click="newTest(c.id)"
            >
              {{ c.tests === 0 ? "+ Créer un test" : "+ Test" }}
            </button>
          </li>
        </ul>
        <p v-else class="req__hint">Aucun critère : un test couvre alors l'exigence entière.</p>
      </section>

      <section class="req__section" aria-labelledby="req-life">
        <h3 id="req-life" class="req__subtitle">Cycle de vie</h3>
        <dl class="req__facts">
          <div>
            <dt>Dossier</dt>
            <dd>
              <button
                type="button"
                class="req__link"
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
                <span class="req__hint">· dernière version où elle s'applique</span>
              </template>
              <template v-else
                >aucune <span class="req__hint">· toujours en vigueur</span></template
              >
            </dd>
          </div>
          <div v-if="detail.replaces">
            <dt>Remplace</dt>
            <dd>
              <button
                type="button"
                class="req__link req__mono"
                @click="openOther(detail.replaces.id)"
              >
                {{ detail.replaces.id }}
              </button>
              {{ detail.replaces.title }}
              <span class="req__hint">· {{ versionRange(product, detail.replaces) }}</span>
            </dd>
          </div>
          <div v-if="detail.replacedBy">
            <dt>Remplacée par</dt>
            <dd>
              <button
                type="button"
                class="req__link req__mono"
                @click="openOther(detail.replacedBy.id)"
              >
                {{ detail.replacedBy.id }}
              </button>
              {{ detail.replacedBy.title }}
            </dd>
          </div>
        </dl>
      </section>

      <section class="req__section" aria-labelledby="req-tests">
        <h3 id="req-tests" class="req__subtitle">
          Tests qui la couvrent
          <span class="req__summary">
            <template v-if="detail.tests.some((t) => t.result !== null)">
              {{ detail.passed }}/{{ detail.tests.length }} réussis
            </template>
            <template v-else>{{ detail.tests.length }}</template>
            <template v-if="reviewCount > 0"> · {{ reviewCount }} à revoir</template>
          </span>
          <span class="req__spacer" />
          <button type="button" class="req__add" @click="newTest(null)">+ Créer un test</button>
          <button type="button" class="req__add" @click="linkTest">+ Lier un test</button>
        </h3>
        <table
          v-if="detail.tests.length > 0"
          class="req__table"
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
                <button type="button" class="req__link" @click="openTest(t.path)">
                  {{ t.name }}
                </button>
                <span v-if="t.review" class="req__revoir">⟲ à revoir</span>
                <span class="req__hint req__path">{{
                  t.path.split("/").slice(0, -1).join(" / ")
                }}</span>
                <span v-if="t.endedLinks.length > 0" class="req__hint req__path">
                  · lié aussi à {{ t.endedLinks.join(", ") }}, terminée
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
              <td>
                <span v-if="t.result === true" class="req__ok">✓ Réussi</span>
                <span v-else-if="t.result === false" class="req__ko">✕ Échec</span>
                <span v-else class="req__hint">jamais joué</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else class="req__hint">Aucun test ne la couvre encore.</p>
        <p v-for="t in staleTests" :key="t.path" class="req__notice" role="note">
          « {{ t.name }} » couvre encore {{ t.endedLinks.join(", ") }}, terminée. Mettre à jour le
          test ou
          <button
            v-for="e in t.endedLinks"
            :key="e"
            type="button"
            class="req__link"
            @click="unlinkEnded(t.path, e)"
          >
            retirer le lien vers {{ e }}
          </button>
          .
        </p>
      </section>

      <section
        v-if="detail.anomalies.length > 0"
        class="req__section"
        aria-labelledby="req-anomalies"
      >
        <h3 id="req-anomalies" class="req__subtitle">
          Anomalies ouvertes
          <span class="req__summary">{{ detail.anomalies.length }}</span>
        </h3>
        <ul class="req__anomalies">
          <li v-for="a in detail.anomalies" :key="a.id">
            <button type="button" class="req__link req__mono" @click="openAnomaly(a.id)">
              {{ a.id }}
            </button>
            {{ a.title }}
            <span class="req__hint">
              · {{ SEVERITY_LABELS[a.severity] }} · {{ ANOMALY_STATUS_LABELS[a.status] }}
              <template v-if="a.test"> · liée à « {{ a.test }} »</template>
            </span>
          </li>
        </ul>
      </section>

      <section
        v-if="detail.requirement.source || detail.requirement.endpoints.length > 0"
        class="req__section"
        aria-labelledby="req-links"
      >
        <h3 id="req-links" class="req__subtitle">Liens</h3>
        <p v-if="detail.requirement.source" class="req__text">
          Source : {{ detail.requirement.source }}
        </p>
        <p v-if="detail.requirement.endpoints.length > 0" class="req__text">
          Endpoints concernés :
          <span v-for="e in detail.requirement.endpoints" :key="e" class="req__chip req__mono">{{
            e
          }}</span>
        </p>
      </section>
      <p class="req__hint">{{ detail.file }}</p>
    </template>
  </div>
</template>

<style scoped>
.req {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.875rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.req__crumbs,
.req__hint,
.req__summary {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.req__error {
  margin: 0;
  color: var(--color-danger);
}

.req__form {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
}

.req__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.req__title {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.req__spacer {
  flex: 1;
}

.req__mono {
  font-family: var(--font-mono);
}

.req__title .req__mono {
  font-size: var(--text-body);
  color: var(--color-muted);
}

.req__chip {
  display: inline-block;
  margin-right: 0.25rem;
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-text);
  background-color: var(--color-chip);
}

.req__status {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.req__status--covered {
  color: var(--color-success);
}

.req__status--failed,
.req__ko {
  color: var(--color-danger);
}

.req__ok {
  color: var(--color-success);
}

.req__add {
  min-height: 1.5rem;
  padding: 0 0.25rem;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: inherit;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-link);
  cursor: pointer;
  white-space: nowrap;
}

.req__add:hover {
  text-decoration: underline;
}

.req__add:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.req__notice {
  margin: 0.25rem 0 0;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  background-color: var(--color-accent-soft);
  font-size: var(--text-small);
}

.req__review {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.req__review-text {
  flex: 1;
  margin: 0;
}

.req__revoir {
  margin-left: 0.375rem;
  font-size: var(--text-small);
  color: var(--color-text);
}

.req__old {
  margin-right: 0.375rem;
  color: var(--color-muted);
}

.req__anomalies {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.req__section {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.req__subtitle {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.req__text {
  margin: 0;
}

.req__criteria {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.req__criteria li {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  padding: 0.25rem 0;
  border-bottom: 1px solid var(--color-border);
}

.req__cid {
  flex: none;
  width: 2rem;
  font-weight: 600;
  color: var(--color-muted);
}

.req__ctext {
  flex: 1;
}

.req__facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.25rem 1.5rem;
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

.req__link {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  text-align: left;
  color: var(--color-link);
  cursor: pointer;
}

.req__path {
  margin-left: 0.5rem;
}

.req__link:hover {
  text-decoration: underline;
}

.req__link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.req__table {
  width: 100%;
  border-collapse: collapse;
}

.req__table th {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-align: left;
  text-transform: uppercase;
  color: var(--color-muted);
}

.req__table td {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.req__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.req__field > label,
.req__caption {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.req__field input {
  box-sizing: border-box;
  width: 100%;
  min-height: var(--control-md);
  padding: 0.3125rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: var(--color-surface);
}

.req__field input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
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

.req__meaning legend {
  padding: 0 0.25rem;
  font-weight: 600;
}

.req__option {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
}

.req__option > span {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.req__option strong {
  font-weight: 600;
}

.req__replace {
  display: flex;
  gap: 1rem;
  padding-left: 1.5rem;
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
