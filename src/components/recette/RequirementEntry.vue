<script setup lang="ts">
/**
 * Écrire une exigence (docs/plan-recette-courte.md, RE10) : son intitulé dans la barre, le reste
 * dessous (`RequirementForm`), dans son onglet comme à droite de la liste.
 * - 6.2-a ter, nouvelle : identifiant proposé par le cœur, produit et version métier de création ;
 * - 6.2-b ter, « Modifier » : si un critère, le type ou la criticité change, Arnod demande si le sens
 *   change : correction, tests à revoir, ou fin et remplaçante.
 *
 * La saisie vit dans le store : elle attend que l'on revienne à cette ligne ou à cet onglet (R7). La
 * page montre ce qui a été créé ou enregistré, puis la referme (`dropEntry`).
 */
import {
  computed,
  onBeforeUnmount,
  onMounted,
  onScopeDispose,
  ref,
  useId,
  useTemplateRef,
  watch,
} from "vue";

import RequirementForm from "@/components/recette/RequirementForm.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import ChoiceGroup from "@/components/ui/ChoiceGroup.vue";
import type { PageCrumb } from "@/components/ui/pageBar";
import PageBar from "@/components/ui/PageBar.vue";
import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import { currentVersion } from "@/lib/recette";
import { isTouched, type RequirementEntry } from "@/lib/requirementEntry";
import { versionNumber } from "@/lib/requirements";
import { useRecetteStore } from "@/stores/recette";
import { useRequirementsStore } from "@/stores/requirements";
import type { RequirementDetail } from "@/types/ipc";

const props = withDefaults(
  defineProps<{
    projectId: string;
    /** Clé de la saisie dans le store. */
    entryKey: string;
    /** L'exigence modifiée ; `null` : une nouvelle. */
    detail: RequirementDetail | null;
    crumbs?: readonly PageCrumb[];
    /** À droite de la liste, qui dit déjà « brouillon ». */
    inList?: boolean;
  }>(),
  { crumbs: () => [], inList: false },
);
const entry = defineModel<RequirementEntry>("entry", { required: true });
const emit = defineEmits<{
  /** Créée, ou enregistrée : l'exigence à montrer (celle qui la remplace, si la règle change). */
  created: [id: string];
  saved: [id: string];
  cancelled: [];
}>();

const requirements = useRequirementsStore();
const recette = useRecetteStore();
const guard = useGuard();
const ids = {
  title: useId(),
  id: useId(),
  product: useId(),
  since: useId(),
  until: useId(),
  replacement: useId(),
};
const isNew = computed(() => entry.value.id === null);
const folders = computed(() => requirements.folders(props.projectId));
const products = computed(() => recette.products(props.projectId));

// --- Le curseur, quand on vient de demander cette saisie ------------------------------------

const title = useTemplateRef<HTMLInputElement>("title");

function takeFocus(): void {
  if (requirements.takeFocus(props.projectId, props.entryKey)) title.value?.focus();
}
onMounted(takeFocus);
watch(() => requirements.entryToFocus, takeFocus, { flush: "post" });

// Une saisie que l'on quitte sans y avoir touché ne laisse pas de brouillon.
onBeforeUnmount(() => {
  requirements.leaveEntry(props.projectId, props.entryKey);
});

// --- Nouvelle exigence (6.2-a ter) ----------------------------------------------------------

/** L'identifiant suit le dossier tant qu'il n'est pas écrit à la main. */
function proposeId(): void {
  const { id, ownId, draft } = entry.value;
  if (id !== null || ownId) return;
  guard(async () => {
    const proposed = await requirements.propose(props.projectId, draft.folder);
    if (!entry.value.ownId) entry.value.newId = proposed;
  });
}
if (entry.value.newId === "") proposeId();
watch(() => entry.value.draft.folder, proposeId);

const product = computed(
  () =>
    products.value.find(
      (p) => p.id === (props.detail?.requirement.product ?? entry.value.product),
    ) ?? null,
);
const versions = computed(() => product.value?.versions ?? []);

watch(
  products,
  (list) => {
    if (isNew.value && entry.value.product === "") entry.value.product = list[0]?.id ?? "";
  },
  { immediate: true },
);
watch(
  versions,
  (list) => {
    if (!isNew.value || list.some((v) => v.id === entry.value.since)) return;
    entry.value.since = currentVersion(product.value)?.id ?? "";
  },
  { immediate: true },
);

// --- Modifier (6.2-b ter) -------------------------------------------------------------------

let timer: ReturnType<typeof setTimeout> | undefined;
onScopeDispose(() => {
  clearTimeout(timer);
});

/** 250 ms après la frappe, le cœur dit ce qui change le sens de l'exigence. */
function checkSoon(): void {
  const { id } = entry.value;
  if (id === null) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const checked = entry.value;
    requirements
      .check(props.projectId, id, checked.draft)
      .then((result) => {
        const first = (checked.check?.changes.length ?? 0) === 0;
        checked.check = result;
        if (first && result.changes.length > 0) {
          checked.until = result.until ?? "";
          checked.replacement = result.replacementId;
        }
      })
      .catch(() => undefined);
  }, 250);
}
watch(() => entry.value.draft, checkSoon, { deep: true });
if (isTouched(entry.value)) checkSoon();

const changes = computed(() => entry.value.check?.changes ?? []);

/** Trois réponses, et ce que devient l'exigence avec chacune (6.2-b). */
const meanings = computed(() => {
  const id = entry.value.id ?? "";
  return [
    {
      id: "correction" as const,
      label: "Non, c'est une correction",
      hint: `Faute, précision, reformulation : ${id} est mise à jour, ses tests et ses résultats restent liés.`,
    },
    {
      id: "review" as const,
      label: "Oui, ses tests sont à revoir",
      hint: `${id} est mise à jour ; ${testsLine(props.detail?.tests.length ?? 0)} marqués ⟲ à revoir, et continuent de s'exécuter.`,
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

const endVersions = computed(() => {
  const since = versions.value.findIndex((v) => v.id === props.detail?.requirement.since);
  return since < 0 ? versions.value : versions.value.slice(since);
});
/** Version où la remplaçante commence. */
const next = computed(() => {
  const at = versions.value.findIndex((v) => v.id === entry.value.until);
  return at < 0 ? null : (versions.value[at + 1] ?? null);
});

// --- Créer, enregistrer, annuler ------------------------------------------------------------

/** Où en est la saisie : « Nouvelle », « 1 changement de sens ». */
const state = computed(() => {
  if (isNew.value) return props.inList ? "" : "Nouvelle";
  const n = changes.value.length;
  return n === 0 ? "" : `${String(n)} changement${n > 1 ? "s" : ""} de sens`;
});
const submitLabel = computed(() => {
  if (isNew.value) return "Créer l'exigence";
  return changes.value.length > 0 && entry.value.meaning === "replace"
    ? "Terminer et remplacer"
    : "Enregistrer";
});

const error = ref<string | null>(null);
/** Reste vrai une fois l'exigence créée : la page referme alors la saisie. */
const busy = ref(false);

async function save(id: string): Promise<string> {
  const { draft, meaning, until, replacement } = entry.value;
  const answer = changes.value.length > 0 ? meaning : "correction";
  const replace = answer === "replace";
  return requirements.edit(
    props.projectId,
    id,
    draft,
    replace ? until : null,
    replace ? replacement : null,
    answer === "review",
  );
}

async function submit(): Promise<void> {
  if (busy.value) return;
  const { id, meaning } = entry.value;
  if (id !== null && changes.value.length > 0 && meaning === null) {
    error.value = "Dites d'abord si le sens de l'exigence change.";
    return;
  }
  busy.value = true;
  error.value = null;
  try {
    if (id === null) emit("created", await requirements.create(props.projectId, entry.value));
    else emit("saved", await save(id));
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
    busy.value = false;
  }
}
</script>

<template>
  <form
    class="page req req__form"
    novalidate
    :aria-label="entry.id === null ? 'Nouvelle exigence' : `Modifier ${entry.id}`"
    @submit.prevent="submit"
  >
    <PageBar
      :heading="inList ? 'h3' : 'h2'"
      :title-id="ids.title"
      :title="entry.draft.title"
      :code="entry.id ?? entry.newId"
      :crumbs="crumbs"
      :help-label="isNew ? 'Aide sur une exigence' : 'Aide sur les modifications'"
    >
      <template #title>
        <input
          ref="title"
          v-model="entry.draft.title"
          class="req__entry"
          type="text"
          autocomplete="off"
          aria-label="Intitulé"
          placeholder="Intitulé de l'exigence"
        />
      </template>
      <template #facts="{ narrow }">
        <StateTag v-if="state && !narrow" :label="state" tone="current" />
      </template>
      <template #actions>
        <BaseButton @click="emit('cancelled')">Annuler</BaseButton>
      </template>
      <template #help>
        <p v-if="isNew">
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
      <p v-if="isNew && products.length === 0" class="page__error" role="alert">
        Créez d'abord un produit et ses versions métier : une exigence est créée dans une version.
      </p>
      <p v-if="error" class="page__error" role="alert">{{ error }}</p>
      <RequirementForm
        v-model="entry.draft"
        :requirement="detail?.requirement ?? null"
        :folders="folders"
        :level="inList ? 'h4' : 'h3'"
      >
        <template v-if="detail && changes.length > 0" #side>
          <div class="req__meaning">
            <ChoiceGroup
              v-model="entry.meaning"
              title
              label="Le sens de l'exigence change-t-il ?"
              :options="meanings"
            >
              <template #more="{ option }">
                <div v-if="option.id === 'replace'" class="req__replace">
                  <div class="req__field">
                    <label :for="ids.until">Fin de {{ entry.id }}</label>
                    <select :id="ids.until" v-model="entry.until">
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
                      v-model="entry.replacement"
                      class="req__mono"
                      type="text"
                      autocomplete="off"
                    />
                    <p class="req__quiet">
                      <template v-if="next">à partir de {{ next.number }}</template>
                      <template v-else>aucune version ne suit : ajoutez-la d'abord</template>
                    </p>
                  </div>
                </div>
              </template>
            </ChoiceGroup>
            <div class="req__changes">
              <p class="field-label">Ce qui change</p>
              <p v-for="c in changes" :key="c.what" class="req__change">
                <span class="req__mono">{{ c.what }}</span>
                <del v-if="c.before">{{ c.before }}</del>
                <ins v-if="c.after">{{ c.after }}</ins>
              </p>
            </div>
          </div>
        </template>

        <template #aside>
          <template v-if="isNew">
            <div class="req__field">
              <label :for="ids.id">Identifiant</label>
              <input
                :id="ids.id"
                v-model="entry.newId"
                class="req__mono"
                type="text"
                autocomplete="off"
                @input="entry.ownId = true"
              />
            </div>
            <div class="req__field">
              <label :for="ids.product">Produit</label>
              <select :id="ids.product" v-model="entry.product" @change="entry.chosen = true">
                <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}</option>
              </select>
            </div>
            <div class="req__field">
              <label :for="ids.since">Version métier de création</label>
              <select :id="ids.since" v-model="entry.since" @change="entry.chosen = true">
                <option v-for="v in versions" :key="v.id" :value="v.id">{{ v.number }}</option>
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
</template>

<style scoped>
.req__entry {
  box-sizing: border-box;
  width: 100%;
  font-size: inherit;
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

.req__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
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
  flex-wrap: wrap;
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
