<script setup lang="ts">
/**
 * Réglages du projet → Critères de sortie (6.5-a, V8 lot A, CS1) : le modèle que reprend chaque
 * nouvelle validation, et l'environnement de décision proposé ; l'aide est au bout de la rangée
 * d'onglets. S'enregistre seul (ER2) ; le parent appelle `flush` avant de fermer.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import SaveState from "@/components/ui/SaveState.vue";
import { useAutosave } from "@/composables/useAutosave";
import { useGuard } from "@/composables/useGuard";
import { atLeast, CRITERION_KINDS, CRITERION_LABELS, defaultThreshold } from "@/lib/decision";
import { useDecisionsStore } from "@/stores/decisions";
import type { ExitCriteriaModel, ExitCriterionKind } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

const decisions = useDecisionsStore();
const guard = useGuard();
const envId = useId();
const view = computed(() => decisions.settings[props.projectId] ?? null);
const draft = ref<ExitCriteriaModel | null>(null);

watch(
  () => props.projectId,
  (id) => {
    guard(async () => {
      const loaded = await decisions.loadSettings(id);
      draft.value = JSON.parse(JSON.stringify(loaded.model)) as ExitCriteriaModel;
      autosave.reset();
    });
  },
  { immediate: true },
);

const autosave = useAutosave(
  () => draft.value,
  async () => {
    if (!draft.value) return;
    await decisions.saveSettings(
      props.projectId,
      JSON.parse(JSON.stringify(draft.value)) as ExitCriteriaModel,
    );
  },
);

const missing = computed(() =>
  CRITERION_KINDS.filter((k) => !draft.value?.criteria.some((c) => c.kind === k)).map((k) => ({
    id: k,
    label: CRITERION_LABELS[k],
  })),
);

function add(kind: string): void {
  const k = kind as ExitCriterionKind;
  draft.value?.criteria.push({ kind: k, threshold: defaultThreshold(k) });
}

function remove(index: number): void {
  draft.value?.criteria.splice(index, 1);
}

function setThreshold(index: number, event: Event): void {
  const c = draft.value?.criteria[index];
  if (!c) return;
  const n = Number.parseInt((event.target as HTMLInputElement).value, 10);
  c.threshold = Number.isNaN(n) ? 0 : Math.max(0, atLeast(c.kind) ? Math.min(100, n) : n);
}

function setEnvironment(event: Event): void {
  if (!draft.value) return;
  const value = (event.target as HTMLSelectElement).value;
  draft.value.environment = value === "" ? null : value;
}

defineExpose({ flush: () => autosave.flush() });
</script>

<template>
  <div v-if="draft && view" class="exs">
    <SaveState :state="autosave.state.value" :error="autosave.error.value" />
    <div class="page__card">
      <table class="page__table exs__table" aria-label="Critères de sortie du projet">
        <thead>
          <tr>
            <th scope="col">Critère</th>
            <th scope="col">Seuil</th>
            <th scope="col"><span class="visually-hidden">Retirer</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(c, i) in draft.criteria" :key="c.kind">
            <th scope="row">{{ CRITERION_LABELS[c.kind] }}</th>
            <td class="exs__threshold">
              <span class="exs__muted">{{ atLeast(c.kind) ? "au moins" : "au plus" }}</span>
              <input
                class="exs__number"
                type="number"
                min="0"
                :max="atLeast(c.kind) ? 100 : undefined"
                :value="c.threshold"
                :aria-label="`Seuil : ${CRITERION_LABELS[c.kind]}`"
                @input="setThreshold(i, $event)"
              />
              <span v-if="atLeast(c.kind)" class="exs__muted">%</span>
            </td>
            <td>
              <RowRemoveButton
                :label="`Retirer le critère ${CRITERION_LABELS[c.kind]}`"
                @click="remove(i)"
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <BaseMenu v-if="missing.length > 0" :items="missing" label="Ajouter un critère" @select="add">
      <template #trigger="{ attrs }">
        <BaseButton variant="link" v-bind="attrs">+ Critère</BaseButton>
      </template>
    </BaseMenu>

    <div class="exs__environment">
      <label :for="envId">Environnement de décision</label>
      <select :id="envId" :value="draft.environment ?? ''" @change="setEnvironment">
        <option value="">Celui de la dernière exécution</option>
        <option v-for="env in view.environments" :key="env" :value="env">{{ env }}</option>
      </select>
    </div>
  </div>
</template>

<style scoped>
.exs {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.exs__muted {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

/* La croix qui retire un critère, au bord droit du tableau. */
.exs__table td:last-child {
  width: 1.5rem;
}

.exs__threshold {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}

.exs__number {
  width: 4.5rem;
  min-height: var(--control-sm);
}

.exs__environment {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  align-items: flex-start;
}
</style>
