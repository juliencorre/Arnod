<script setup lang="ts">
/**
 * Fenêtres des campagnes (V7 lot C1) :
 * - « Nouvelle validation » (6.3-0) : le produit et la version métier, puis ce que couvrira la
 *   validation (exigences en vigueur, tests concernés, contrats) ;
 * - « Nouvelle campagne » (6.3-b, 4.9-c) : un nom et d'où partent les tests (plan, étiquettes,
 *   autre campagne ou à la main) ; « Créer et lancer » la joue sur l'environnement du projet ;
 * - suppression d'une validation ou d'une campagne : « Annuler » les remet.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { IpcError } from "@/lib/ipc";
import { testsOf } from "@/lib/campaigns";
import { useCampaignsStore } from "@/stores/campaigns";
import { useRecetteStore } from "@/stores/recette";
import { useWorkbenchStore } from "@/stores/workbench";
import type { NewCampaignSource, TreeNode, ValidationProposal } from "@/types/ipc";

const campaigns = useCampaignsStore();
const recette = useRecetteStore();
const workbench = useWorkbenchStore();
const productId = useId();
const versionId = useId();
const nameId = useId();
const tagsId = useId();
const validationId = useId();

const dialog = computed(() => campaigns.dialog);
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

// --- Nouvelle campagne (6.3-b, 4.9-c) -------------------------------------------------------

type SourceKind = NewCampaignSource["kind"];
const name = ref("");
const source = ref<SourceKind>("tests");
const plan = ref("");
const other = ref("");
const tags = ref("");
const picked = ref<string[]>([]);
const target = ref("");
const validationsList = computed(() => campaigns.lists[projectId.value]?.validations ?? []);
const plans = computed(() => campaigns.lists[projectId.value]?.plans ?? []);
const otherCampaigns = computed(
  () => validationsList.value.find((v) => v.version === target.value)?.campaigns ?? [],
);
const allTests = computed(() => {
  const nodes: TreeNode[] = workbench.trees[projectId.value]?.nodes ?? [];
  return testsOf(nodes);
});
/** Étiquettes connues du référentiel, pour la saisie (4.9-c). */
const knownTags = computed(() => {
  const out = new Set<string>();
  const visit = (nodes: TreeNode[]) => {
    for (const n of nodes) {
      for (const t of n.tags) if (!t.includes(":")) out.add(t);
      if (n.kind === "folder") visit(n.children);
    }
  };
  visit(workbench.trees[projectId.value]?.nodes ?? []);
  return [...out].sort((a, b) => a.localeCompare(b));
});
const environment = computed(() => workbench.activeEnvironment(projectId.value));

watch(
  dialog,
  (d) => {
    error.value = null;
    busy.value = false;
    if (!d) return;
    if (d.kind === "newValidation") {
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
    } else if (d.kind === "newCampaign") {
      name.value = "";
      target.value = d.version;
      source.value = d.plan !== null ? "plan" : plans.value.length > 0 ? "plan" : "tests";
      plan.value = d.plan ?? plans.value[0]?.id ?? "";
      other.value = "";
      tags.value = "";
      picked.value = [];
      if (!(d.projectId in workbench.trees)) void workbench.loadProject(d.projectId);
      if (!(d.projectId in campaigns.lists)) void campaigns.load(d.projectId);
    }
  },
  { immediate: true },
);

watch(otherCampaigns, (list) => {
  if (!list.some((c) => c.id === other.value)) other.value = list[0]?.id ?? "";
});

const title = computed(() => {
  switch (dialog.value?.kind) {
    case "newValidation":
      return "Nouvelle validation";
    case "newCampaign":
      return "Nouvelle campagne";
    case "deleteValidation":
      return `Supprimer la validation de ${campaigns.validationTitle(projectId.value, dialog.value.version)} ?`;
    case "deleteCampaign":
      return "Supprimer la campagne ?";
    default:
      return "";
  }
});

function newSource(): NewCampaignSource {
  switch (source.value) {
    case "plan":
      return { kind: "plan", id: plan.value };
    case "campaign":
      return { kind: "campaign", id: other.value };
    case "tags":
      return {
        kind: "tags",
        tags: tags.value
          .split(/[\s,]+/)
          .map((t) => t.replace(/^#/, ""))
          .filter((t) => t !== ""),
      };
    default:
      return { kind: "tests", paths: [...picked.value] };
  }
}

function close(): void {
  campaigns.dialog = null;
}

async function submit(launchNow = false): Promise<void> {
  const d = dialog.value;
  if (!d || busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    if (d.kind === "newValidation") {
      if (version.value === "") throw new Error("Choisissez la version métier.");
      await campaigns.createValidation(d.projectId, version.value);
    } else if (d.kind === "newCampaign") {
      if (target.value === "") throw new Error("Choisissez la validation de la campagne.");
      await campaigns.createCampaign(
        d.projectId,
        target.value,
        { name: name.value, source: newSource() },
        launchNow,
      );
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

const submitLabel = computed(() => {
  switch (dialog.value?.kind) {
    case "newValidation":
      return "Créer la validation";
    case "newCampaign":
      return "Créer";
    default:
      return "Supprimer";
  }
});
</script>

<template>
  <BaseDialog :open="dialog !== null" :title="title" @close="close">
    <form id="campaign-dialog" class="cdlg" novalidate @submit.prevent="submit()">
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

      <template v-else-if="dialog?.kind === 'newCampaign'">
        <div v-if="dialog.plan !== null || validationsList.length > 1" class="cdlg__field">
          <label :for="validationId">Pour la validation</label>
          <select :id="validationId" v-model="target">
            <option v-for="v in validationsList" :key="v.version" :value="v.version">
              {{ v.productName }} {{ v.versionNumber }}
            </option>
          </select>
        </div>
        <p v-else class="cdlg__hint">
          Pour la validation de {{ campaigns.validationTitle(projectId, target) }}
        </p>
        <div class="cdlg__field">
          <label :for="nameId">Nom</label>
          <input :id="nameId" v-model="name" type="text" autocomplete="off" placeholder="Smoke" />
          <span class="cdlg__hint">
            Elle se lancera sur l'environnement du projet ; ses résultats seront gardés
            environnement par environnement.
          </span>
        </div>
        <fieldset class="cdlg__choices">
          <legend>Tests de cette campagne</legend>
          <label v-if="plans.length > 0" class="cdlg__option">
            <input v-model="source" type="radio" value="plan" />
            <span>
              <strong>Partir d'un plan de test</strong>
              <select v-if="source === 'plan'" v-model="plan" aria-label="Plan de test">
                <option v-for="p in plans" :key="p.id" :value="p.id">
                  {{ p.name }} · {{ p.tests }} test{{ p.tests > 1 ? "s" : "" }}
                </option>
              </select>
              <span class="cdlg__hint"
                >Sélection réutilisable, modifiable pour cette campagne seulement</span
              >
            </span>
          </label>
          <label class="cdlg__option">
            <input v-model="source" type="radio" value="tags" />
            <span>
              <strong>Par étiquettes</strong>
              <input
                v-if="source === 'tags'"
                :id="tagsId"
                v-model="tags"
                type="text"
                autocomplete="off"
                aria-label="Étiquettes"
                :placeholder="
                  knownTags.length > 0 ? knownTags.map((t) => `#${t}`).join(' ') : '#smoke'
                "
              />
              <span class="cdlg__hint">
                Un test qui porte l'une d'elles entre seul ; la liste jouée est figée à chaque
                exécution.
              </span>
            </span>
          </label>
          <label v-if="otherCampaigns.length > 0" class="cdlg__option">
            <input v-model="source" type="radio" value="campaign" />
            <span>
              <strong>Reprendre la sélection d'une autre campagne</strong>
              <select v-if="source === 'campaign'" v-model="other" aria-label="Campagne">
                <option v-for="c in otherCampaigns" :key="c.id" :value="c.id">{{ c.name }}</option>
              </select>
            </span>
          </label>
          <label class="cdlg__option">
            <input v-model="source" type="radio" value="tests" />
            <span>
              <strong>Choisir les tests à la main</strong>
              <span class="cdlg__hint">dans le référentiel de tests</span>
            </span>
          </label>
          <ul v-if="source === 'tests'" class="cdlg__tests" aria-label="Tests du référentiel">
            <li v-for="t in allTests" :key="t">
              <label>
                <input v-model="picked" type="checkbox" :value="t" />
                {{ t }}
              </label>
            </li>
          </ul>
        </fieldset>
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
        v-if="dialog?.kind === 'newCampaign'"
        :disabled="busy || environment === null"
        @click="submit(true)"
      >
        Créer et lancer sur {{ environment ?? "…" }}
      </BaseButton>
      <BaseButton
        :variant="
          dialog?.kind === 'deleteValidation' || dialog?.kind === 'deleteCampaign'
            ? 'danger'
            : 'primary'
        "
        type="submit"
        form="campaign-dialog"
        :disabled="busy || (dialog?.kind === 'newValidation' && (proposal?.exists ?? false))"
      >
        {{ submitLabel }}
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

.cdlg__field label {
  font-size: var(--text-small);
  color: var(--color-muted);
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
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.cdlg__choices {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.cdlg__choices legend {
  margin-bottom: 0.25rem;
  padding: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.cdlg__option {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
}

.cdlg__option > span {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.25rem;
}

.cdlg__option strong {
  font-weight: 600;
}

.cdlg__tests {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  max-height: 12rem;
  margin: 0;
  padding: 0 0 0 1.5rem;
  overflow: auto;
  list-style: none;
}

.cdlg__tests label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 1.5rem;
}

.cdlg__error {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-danger);
}
</style>
