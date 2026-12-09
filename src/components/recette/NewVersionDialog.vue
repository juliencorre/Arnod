<script setup lang="ts">
/**
 * « Nouvelle version » d'un produit (6.1-c, PV2) : un numéro ou un libellé, un libellé
 * facultatif, sa place dans la liste (qui décide ce qui s'applique, R2), une échéance et ses
 * contrats (repris d'une version, ceux du projet, ou aucun). Le cœur vérifie et range.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { IpcError } from "@/lib/ipc";
import { nextNumber } from "@/lib/recette";
import { useRecetteStore } from "@/stores/recette";
import type { VersionContracts } from "@/types/ipc";

const recette = useRecetteStore();
const ids = {
  number: useId(),
  hint: useId(),
  label: useId(),
  after: useId(),
  afterHint: useId(),
  due: useId(),
  contracts: useId(),
};

const number = ref("");
const label = ref("");
/** Version après laquelle se placer ; `""` : en tête. */
const after = ref("");
const due = ref("");
/** `version:<id>`, `project` ou `none`. */
const contracts = ref("none");
const busy = ref(false);
const error = ref<string | null>(null);

const open = computed(() => recette.dialog !== null);
const product = computed(() =>
  recette.dialog ? recette.product(recette.dialog.projectId, recette.dialog.product) : null,
);
const versions = computed(() => product.value?.versions ?? []);

watch(
  () => recette.dialog,
  (request) => {
    if (!request) return;
    const current = product.value;
    number.value = current ? nextNumber(current) : "";
    label.value = "";
    due.value = "";
    error.value = null;
    const last = current?.versions.at(-1);
    after.value = last?.id ?? "";
    contracts.value = last ? `version:${last.id}` : "project";
  },
  { immediate: true },
);

function choice(): VersionContracts {
  if (contracts.value === "project") return { kind: "project" };
  if (contracts.value.startsWith("version:")) {
    return { kind: "version", id: contracts.value.slice("version:".length) };
  }
  return { kind: "none" };
}

function close(): void {
  recette.dialog = null;
}

async function submit(): Promise<void> {
  const request = recette.dialog;
  if (!request || busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    await recette.createVersion(request.projectId, request.product, {
      number: number.value,
      label: label.value,
      after: after.value === "" ? null : after.value,
      due: due.value,
      contracts: choice(),
    });
  } catch (caught) {
    error.value = caught instanceof IpcError ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog :open="open" :title="`Nouvelle version · ${product?.name ?? ''}`" @close="close">
    <form id="new-version" class="new-version" novalidate @submit.prevent="submit">
      <div class="new-version__field">
        <label :for="ids.number">Version</label>
        <input
          :id="ids.number"
          v-model="number"
          type="text"
          autocomplete="off"
          :aria-describedby="ids.hint"
        />
        <p :id="ids.hint" class="new-version__hint">
          Un numéro ou un libellé, par exemple « Lot remboursement ».
        </p>
      </div>
      <div class="new-version__field">
        <label :for="ids.label">Libellé facultatif</label>
        <input :id="ids.label" v-model="label" type="text" autocomplete="off" />
      </div>
      <div class="new-version__field">
        <label :for="ids.after">Position</label>
        <select :id="ids.after" v-model="after" :aria-describedby="ids.afterHint">
          <option value="">En tête de la liste</option>
          <option v-for="v in versions" :key="v.id" :value="v.id">Après {{ v.number }}</option>
        </select>
        <p :id="ids.afterHint" class="new-version__hint">
          Décide quelles exigences et quelles versions de tests s'appliquent.
        </p>
      </div>
      <div class="new-version__row">
        <div class="new-version__field">
          <label :for="ids.due">Échéance</label>
          <input :id="ids.due" v-model="due" type="date" />
        </div>
        <div class="new-version__field new-version__field--wide">
          <label :for="ids.contracts">Contrats</label>
          <select :id="ids.contracts" v-model="contracts">
            <option v-for="v in versions" :key="v.id" :value="`version:${v.id}`">
              Reprendre ceux de {{ v.number }}
            </option>
            <option value="project">Versions actuelles des contrats du projet</option>
            <option value="none">Aucun</option>
          </select>
        </div>
      </div>
      <p v-if="error" class="new-version__error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <BaseButton @click="close">Annuler</BaseButton>
      <BaseButton variant="primary" type="submit" form="new-version" :disabled="busy">
        Créer
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
.new-version {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 22rem;
}

.new-version__row {
  display: flex;
  gap: 0.75rem;
}

.new-version__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.new-version__field--wide {
  flex: 1;
}

.new-version__field input {
  box-sizing: border-box;
  min-height: var(--control-md);
  padding: 0.3125rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: var(--color-surface);
}

.new-version__field input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.new-version__field label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.new-version__hint {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.new-version__error {
  margin: 0;
  color: var(--color-danger);
}
</style>
