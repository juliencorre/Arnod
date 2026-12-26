<script setup lang="ts">
/**
 * « Nouvelle campagne » (docs/plan-recette-courte.md, RE1 à RE3 ; 6.3-b, 6.3-b bis, 4.9-c) : une seule
 * fenêtre dit le produit, la version et les tests, puis lance. Le cœur propose chaque réponse et dit
 * ce qui empêche ; ce qui manque (produit, version, validation) se crée avec la campagne, ou rien
 * n'est créé.
 */
import { computed, nextTick, onBeforeUnmount, ref, useId, useTemplateRef, watch } from "vue";

import CampaignTestsField from "@/components/campaigns/CampaignTestsField.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import SplitButton from "@/components/ui/SplitButton.vue";
import SuggestInput from "@/components/ui/SuggestInput.vue";
import { useCampaignsStore } from "@/stores/campaigns";
import { useRecetteStore } from "@/stores/recette";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type {
  CampaignDraft,
  CampaignField,
  CampaignProposal,
  NewCampaignSource,
} from "@/types/ipc";

/** Délai après la dernière frappe avant de relire ce que donnera la campagne. */
const PAUSE_MS = 250;

const campaigns = useCampaignsStore();
const recette = useRecetteStore();
const toasts = useToastStore();
const workbench = useWorkbenchStore();
const ids = {
  form: useId(),
  product: useId(),
  version: useId(),
  name: useId(),
  problems: useId(),
};
const testsField = useTemplateRef<InstanceType<typeof CampaignTestsField>>("testsField");

const request = computed(() =>
  campaigns.dialog?.kind === "newCampaign" ? campaigns.dialog : null,
);
const projectId = computed(() => request.value?.projectId ?? "");

/** Ce qui est écrit ; absent, la réponse est celle que le cœur propose. */
const product = ref<string | null>(null);
const version = ref<string | null>(null);
const name = ref<string | null>(null);
const source = ref<NewCampaignSource>({ kind: "all" });
const choosing = ref(false);

const proposal = ref<CampaignProposal | null>(null);
/** Source que `proposal` a comptée. */
const counted = ref<NewCampaignSource["kind"]>("all");
/** Une création a été tentée : ce qui l'empêche s'écrit sous chaque champ. */
const tried = ref(false);
const failure = ref<string | null>(null);
const busy = ref(false);

const products = computed(() => recette.products(projectId.value));
const productText = computed(() => product.value ?? proposal.value?.product ?? "");
const versionText = computed(() => version.value ?? proposal.value?.version ?? "");
const versionNumbers = computed(() => {
  const written = productText.value.trim().toLowerCase();
  const known = products.value.find((p) => p.name.toLowerCase() === written);
  return known?.versions.map((v) => v.number) ?? [];
});

/** Ce qui naîtra avec la campagne. */
const births = computed(() => {
  if (proposal.value?.newProduct === true || products.value.length === 0)
    return "Le produit et sa version seront créés avec la campagne.";
  return proposal.value?.newVersion === true
    ? `La version ${proposal.value.version} sera créée avec la campagne.`
    : "";
});

/** Où elle se lancera ; un projet sans environnement ne peut que la créer. */
const target = computed(() => workbench.activeEnvironment(projectId.value) || null);

function draft(launch: boolean): CampaignDraft {
  return {
    product: product.value,
    version: version.value,
    name: name.value?.trim() ? name.value : null,
    source: source.value,
    launch: launch ? target.value : null,
  };
}

// --- Proposition du cœur ------------------------------------------------------------------------

let asked = 0;
let pause: ReturnType<typeof setTimeout> | undefined;

/** Relit ce que donnera la campagne ; une réponse dépassée par une question plus récente est perdue. */
async function ask(launch = true): Promise<CampaignProposal | null> {
  clearTimeout(pause);
  const rank = ++asked;
  const kind = source.value.kind;
  const found = await campaigns.campaignProposal(projectId.value, draft(launch));
  if (rank !== asked) return null;
  proposal.value = found;
  counted.value = kind;
  return found;
}

function refresh(): void {
  failure.value = null;
  ask().catch((caught: unknown) => {
    failure.value = messageOf(caught);
  });
}

function refreshSoon(): void {
  clearTimeout(pause);
  pause = setTimeout(refresh, PAUSE_MS);
}

onBeforeUnmount(() => {
  clearTimeout(pause);
});

const messageOf = (caught: unknown): string =>
  caught instanceof Error ? caught.message : String(caught);

function problemOf(field: CampaignField): string | null {
  if (!tried.value) return null;
  return proposal.value?.problems.find((p) => p.field === field)?.message ?? null;
}

const placeProblem = computed(() => problemOf("product") ?? problemOf("version"));

// --- Ouverture ----------------------------------------------------------------------------------

/** Tests proposés : ceux d'un plan, ceux d'un test, d'un dossier ou d'une sélection, sinon tous. */
function sourceOf(plan: string | null, paths: string[] | null): NewCampaignSource {
  if (plan !== null) return { kind: "plan", id: plan };
  return paths === null ? { kind: "all" } : { kind: "tests", paths };
}

/** D'où la fenêtre a été demandée : la validation donne le produit et la version. */
function start(): void {
  const from = request.value;
  if (from === null) return;
  const known = campaigns.lists[from.projectId]?.validations.find(
    (v) => v.version === from.version,
  );
  product.value = known?.productName ?? null;
  version.value = known?.versionNumber ?? null;
  name.value = null;
  source.value = sourceOf(from.plan, from.paths);
  choosing.value = false;
  tried.value = false;
  failure.value = null;
  busy.value = false;
  proposal.value = null;
  // La fenêtre s'ouvre une fois remplie : rien n'y bouge ensuite.
  ask().catch((caught: unknown) => {
    toasts.showError(caught);
    close();
  });
}

watch(request, start, { immediate: true });
watch(source, () => {
  if (proposal.value !== null) refresh();
});
// Rien à choisir que le nom : le curseur va dans son champ.
watch(choosing, async (on) => {
  if (!on) return;
  await nextTick();
  if (document.activeElement === document.body) document.getElementById(ids.name)?.focus();
});

function writeProduct(text: string): void {
  product.value = text;
  refreshSoon();
}

function writeVersion(text: string): void {
  version.value = text;
  refreshSoon();
}

function writeName(event: Event): void {
  name.value = (event.target as HTMLInputElement).value;
  refreshSoon();
}

// --- Création -----------------------------------------------------------------------------------

function close(): void {
  if (campaigns.dialog?.kind === "newCampaign") campaigns.dialog = null;
}

async function show(field: CampaignField): Promise<void> {
  await nextTick();
  if (field === "tests") testsField.value?.focus();
  else document.getElementById(ids[field])?.focus();
}

async function submit(launch: boolean): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  failure.value = null;
  try {
    const found = await ask(launch);
    tried.value = true;
    const first = found?.problems[0];
    if (first) {
      await show(first.field);
      return;
    }
    await campaigns.createCampaign(projectId.value, draft(launch));
    close();
  } catch (caught) {
    failure.value = messageOf(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog
    :open="request !== null && proposal !== null"
    title="Nouvelle campagne"
    @close="close"
  >
    <form
      v-if="proposal"
      :id="ids.form"
      class="new-campaign"
      novalidate
      @submit.prevent="submit(target !== null)"
    >
      <div class="new-campaign__place">
        <div class="new-campaign__field">
          <label :for="ids.product">Produit</label>
          <SuggestInput
            :id="ids.product"
            :model-value="productText"
            list-label="Produits du projet"
            :names="products.map((p) => p.name)"
            :invalid="problemOf('product') !== null"
            :describedby="placeProblem ? ids.problems : undefined"
            @update:model-value="writeProduct"
          />
        </div>
        <div class="new-campaign__field">
          <label :for="ids.version">Version</label>
          <SuggestInput
            :id="ids.version"
            :model-value="versionText"
            :list-label="`Versions de ${productText}`"
            :names="versionNumbers"
            :invalid="problemOf('version') !== null"
            :describedby="placeProblem ? ids.problems : undefined"
            @update:model-value="writeVersion"
          />
        </div>
        <p v-if="placeProblem" :id="ids.problems" class="new-campaign__problem" role="alert">
          {{ placeProblem }}
        </p>
        <p v-else-if="births" class="new-campaign__hint" role="status">{{ births }}</p>
      </div>

      <CampaignTestsField
        ref="testsField"
        v-model:source="source"
        v-model:choosing="choosing"
        :project-id="projectId"
        :proposal="proposal"
        :counted="counted"
        :problem="problemOf('tests')"
      />

      <div v-if="choosing" class="new-campaign__field">
        <label :for="ids.name">Nom de la campagne</label>
        <input
          :id="ids.name"
          type="text"
          autocomplete="off"
          :value="name ?? proposal.name"
          :placeholder="proposal.name"
          :aria-invalid="problemOf('name') !== null || undefined"
          :aria-describedby="problemOf('name') ? `${ids.name}-refus` : undefined"
          @input="writeName"
        />
        <p
          v-if="problemOf('name')"
          :id="`${ids.name}-refus`"
          class="new-campaign__problem"
          role="alert"
        >
          {{ problemOf("name") }}
        </p>
      </div>

      <p v-if="failure" class="new-campaign__problem" role="alert">{{ failure }}</p>
    </form>
    <template #footer>
      <BaseButton @click="close">Annuler</BaseButton>
      <SplitButton
        v-if="target !== null"
        variant="primary"
        :form="ids.form"
        :label="`▶ Lancer sur ${target}`"
        other="Autre façon de créer la campagne"
        :items="[{ id: 'create', label: 'Créer sans lancer' }]"
        :disabled="busy"
        @select="submit(false)"
      />
      <BaseButton v-else variant="primary" type="submit" :form="ids.form" :disabled="busy"
        >Créer la campagne</BaseButton
      >
    </template>
  </BaseDialog>
</template>

<style scoped>
.new-campaign {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.new-campaign__place {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.375rem 0.75rem;
}

.new-campaign__place > p {
  grid-column: 1 / -1;
}

.new-campaign__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.new-campaign__hint,
.new-campaign__problem {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.new-campaign__problem {
  color: var(--color-danger);
}
</style>
