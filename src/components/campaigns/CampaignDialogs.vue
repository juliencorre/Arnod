<script setup lang="ts">
/**
 * Fenêtres des campagnes (V7 lot C1), sauf « Nouvelle campagne » (`NewCampaignDialog`) :
 * - « Nouvelle validation » (6.3-0) : le produit et la version métier, puis ce que couvrira la
 *   validation (exigences en vigueur, tests concernés, contrats) ;
 * - suppression d'une validation ou d'une campagne : « Annuler » les remet.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { IpcError } from "@/lib/ipc";
import { useCampaignsStore } from "@/stores/campaigns";
import { useRecetteStore } from "@/stores/recette";
import type { ValidationProposal } from "@/types/ipc";

const campaigns = useCampaignsStore();
const recette = useRecetteStore();
const productId = useId();
const versionId = useId();

const dialog = computed(() => (campaigns.dialog?.kind === "newCampaign" ? null : campaigns.dialog));
const projectId = computed(() => dialog.value?.projectId ?? "");
const busy = ref(false);
const error = ref<string | null>(null);

// --- Nouvelle validation (6.3-0) ------------------------------------------------------------

const product = ref("");
const version = ref("");
const proposal = ref<ValidationProposal | null>(null);
const products = computed(() => recette.products(projectId.value));
const versions = computed(() => products.value.find((p) => p.id === product.value)?.versions ?? []);
const chosenVersion = computed(() => versions.value.find((v) => v.id === version.value) ?? null);

async function refreshProposal(): Promise<void> {
  proposal.value = null;
  const id = version.value;
  if (dialog.value?.kind !== "newValidation" || id === "") return;
  try {
    proposal.value = await campaigns.proposal(projectId.value, id);
  } catch (caught) {
    error.value = caught instanceof IpcError ? caught.message : String(caught);
  }
}

watch(version, () => void refreshProposal());

watch(product, () => {
  if (dialog.value?.kind !== "newValidation") return;
  const list = versions.value;
  if (list.some((v) => v.id === version.value)) return;
  // La version en cours d'abord, sinon la dernière de la liste.
  version.value = (list.find((v) => v.state === "inProgress") ?? list.at(-1))?.id ?? "";
});

watch(
  dialog,
  (d) => {
    error.value = null;
    busy.value = false;
    if (d?.kind !== "newValidation") return;
    proposal.value = null;
    const first = products.value[0];
    const forVersion =
      d.version === null
        ? null
        : products.value.find((p) => p.versions.some((v) => v.id === d.version));
    product.value = forVersion?.id ?? first?.id ?? "";
    const before = version.value;
    version.value = d.version ?? "";
    if (d.version === null) {
      const list = versions.value;
      version.value = (list.find((v) => v.state === "inProgress") ?? list.at(-1))?.id ?? "";
    }
    if (version.value === before) void refreshProposal();
    if (!(d.projectId in recette.lists)) void recette.load(d.projectId);
  },
  { immediate: true },
);

const title = computed(() => {
  switch (dialog.value?.kind) {
    case "newValidation":
      return "Nouvelle validation";
    case "deleteValidation":
      return `Supprimer la validation de ${campaigns.validationTitle(projectId.value, dialog.value.version)} ?`;
    case "deleteCampaign":
      return "Supprimer la campagne ?";
    default:
      return "";
  }
});

function close(): void {
  campaigns.dialog = null;
}

async function submit(): Promise<void> {
  const d = dialog.value;
  if (!d || busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    if (d.kind === "newValidation") {
      if (version.value === "") throw new Error("Choisissez la version métier.");
      await campaigns.createValidation(d.projectId, version.value);
    } else if (d.kind === "deleteValidation") {
      await campaigns.removeValidation(d.projectId, d.version);
    } else {
      await campaigns.removeCampaign(d.projectId, d.version, d.id);
    }
    close();
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog :open="dialog !== null" :title="title" @close="close">
    <form id="campaign-dialog" class="cdlg" novalidate @submit.prevent="submit">
      <template v-if="dialog?.kind === 'newValidation'">
        <p class="cdlg__text">
          Une validation porte sur un produit dans une version métier. Ses campagnes s'y rattachent
          ensuite ; chacune se lance sur l'environnement du projet.
        </p>
        <p v-if="products.length === 0" class="cdlg__hint">
          Aucun produit pour l'instant : créez-le dans « Produits et versions ».
        </p>
        <div class="cdlg__field">
          <label :for="productId">Produit</label>
          <select :id="productId" v-model="product">
            <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
          <span class="cdlg__hint"
            >Les produits et leurs versions se gèrent dans « Produits et versions ».</span
          >
        </div>
        <div class="cdlg__field">
          <label :for="versionId">Version métier</label>
          <select :id="versionId" v-model="version">
            <option v-for="v in versions" :key="v.id" :value="v.id">
              {{ v.number }}{{ v.label ? ` · ${v.label}` : "" }}
            </option>
          </select>
        </div>
        <section v-if="proposal" class="cdlg__box" aria-label="Ce que couvrira la validation">
          <p class="cdlg__eyebrow">Ce que couvrira la validation</p>
          <ul>
            <li>
              {{ proposal.inForce }} exigence{{ proposal.inForce > 1 ? "s" : "" }} en vigueur en
              {{ chosenVersion?.number }}
              <template v-if="proposal.ended > 0">
                ({{ proposal.ended }} hors de cette version, exclue{{
                  proposal.ended > 1 ? "s" : ""
                }})
              </template>
              <template v-if="proposal.uncovered > 0">
                · {{ proposal.uncovered }} sans test<template v-if="proposal.criticalUncovered > 0"
                  >, dont {{ proposal.criticalUncovered }} critique{{
                    proposal.criticalUncovered > 1 ? "s" : ""
                  }}</template
                >
              </template>
            </li>
            <li>
              {{ proposal.tests }} test{{ proposal.tests > 1 ? "s" : "" }} du référentiel en version
              métier {{ chosenVersion?.number }}
            </li>
            <li v-if="proposal.contracts.length > 0">
              Contrats : {{ proposal.contracts.join(" · ") }}
            </li>
          </ul>
          <p v-if="proposal.exists" class="cdlg__error" role="alert">
            Cette version métier a déjà sa validation.
          </p>
        </section>
        <p v-if="chosenVersion" class="cdlg__hint">
          Sera nommée {{ products.find((p) => p.id === product)?.name }} {{ chosenVersion.number }}
        </p>
      </template>

      <template v-else-if="dialog?.kind === 'deleteValidation'">
        <p class="cdlg__text">
          Ses campagnes et leurs exécutions sont supprimées ; « Annuler » les remet.
        </p>
      </template>
      <template v-else-if="dialog?.kind === 'deleteCampaign'">
        <p class="cdlg__text">
          «
          {{ campaigns.campaignOf(dialog.projectId, dialog.version, dialog.id)?.name ?? dialog.id }}
          » et ses exécutions sont supprimées ; « Annuler » les remet.
        </p>
      </template>
      <p v-if="error" class="cdlg__error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <BaseButton @click="close">Annuler</BaseButton>
      <BaseButton
        :variant="dialog?.kind === 'newValidation' ? 'primary' : 'danger'"
        type="submit"
        form="campaign-dialog"
        :disabled="busy || (dialog?.kind === 'newValidation' && (proposal?.exists ?? false))"
      >
        {{ dialog?.kind === "newValidation" ? "Créer la validation" : "Supprimer" }}
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
.cdlg {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 26rem;
  max-width: 34rem;
}

.cdlg__text {
  margin: 0;
}

.cdlg__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.cdlg__hint {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.cdlg__box {
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.cdlg__box ul {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding-left: 1rem;
}

.cdlg__eyebrow {
  margin: 0 0 0.25rem;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.cdlg__error {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-danger);
}
</style>
