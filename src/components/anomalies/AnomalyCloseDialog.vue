<script setup lang="ts">
/**
 * Clôturer une anomalie après son rejeu réussi (6.4-d, V7 lot E1, R7) : comment elle est résolue,
 * la version qui la corrige, sa cause. Le rejeu est joint à la clôture.
 */
import { ref, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { CAUSE_LABELS, longDate, RESOLUTION_LABELS } from "@/lib/anomalies";
import { IpcError } from "@/lib/ipc";
import { useAnomaliesStore } from "@/stores/anomalies";
import type { AnomalyCause, AnomalyResolutionKind, AnomalyView } from "@/types/ipc";

const props = defineProps<{ projectId: string; open: boolean; view: AnomalyView }>();
const emit = defineEmits<{ close: [] }>();

const anomalies = useAnomaliesStore();
const ids = { form: useId(), kind: useId(), fixedIn: useId(), cause: useId(), info: useId() };

const kind = ref<AnomalyResolutionKind>("fixed");
const fixedIn = ref("");
const cause = ref<AnomalyCause>("code");
const info = ref("");
const busy = ref(false);
const error = ref<string | null>(null);

async function submit(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    await anomalies.close(props.projectId, props.view.anomaly.id, {
      kind: kind.value,
      fixedIn: fixedIn.value,
      cause: cause.value,
      info: info.value,
    });
    emit("close");
  } catch (caught) {
    error.value = caught instanceof IpcError ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog
    :open="open"
    :title="`Clôturer ${view.anomaly.id}`"
    description="Le rejeu réussi est joint à la clôture."
    @close="emit('close')"
  >
    <form :id="ids.form" class="closing" novalidate @submit.prevent="submit">
      <p v-if="view.anomaly.replay" class="closing__replay">
        <strong>✓ Rejeu réussi · {{ longDate(view.anomaly.replay.at) }}</strong>
        <span v-if="view.anomaly.replay.checks.length > 0" class="closing__checks">{{
          view.anomaly.replay.checks.join(" · ")
        }}</span>
        <span class="closing__quiet">
          {{ view.anomaly.environment }} · {{ view.productName }} {{ view.versionNumber }}
        </span>
      </p>
      <p class="closing__field">
        <label :for="ids.kind">Résolution</label>
        <select :id="ids.kind" v-model="kind">
          <option v-for="(label, k) in RESOLUTION_LABELS" :key="k" :value="k">{{ label }}</option>
        </select>
      </p>
      <p class="closing__field">
        <label :for="ids.fixedIn">Corrigée en</label>
        <input
          :id="ids.fixedIn"
          v-model="fixedIn"
          type="text"
          autocomplete="off"
          :autofocus="kind === 'fixed'"
          :placeholder="`${view.productName} ${view.versionNumber} · livraison 3.0.4`"
        />
      </p>
      <p class="closing__field closing__field--wide">
        <label :for="ids.cause">Cause</label>
        <select :id="ids.cause" v-model="cause">
          <option v-for="(label, c) in CAUSE_LABELS" :key="c" :value="c">{{ label }}</option>
        </select>
      </p>
      <p class="closing__field closing__field--wide">
        <label :for="ids.info">Informations de résolution</label>
        <textarea :id="ids.info" v-model="info" rows="3" />
      </p>
      <p v-if="error" class="page__error closing__field--wide" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <BaseButton @click="emit('close')">Annuler</BaseButton>
      <BaseButton variant="primary" type="submit" :form="ids.form" :disabled="busy">
        Clôturer l'anomalie
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
.closing {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.closing > * {
  margin: 0;
}

.closing__replay {
  display: flex;
  grid-column: 1 / -1;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.625rem 0.75rem;
  border-radius: var(--radius-md);
  background-color: var(--color-success-soft);
}

.closing__replay strong {
  font-weight: 600;
  color: var(--color-success);
}

.closing__checks {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.closing__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.closing__field--wide {
  grid-column: 1 / -1;
}

.closing__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
