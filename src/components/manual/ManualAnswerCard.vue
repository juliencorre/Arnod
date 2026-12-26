<script setup lang="ts">
/**
 * Réponse à une étape manuelle (4.6-b) : ce que la personne fait, le résultat attendu (valeurs
 * des étapes précédentes remplies par le cœur), un commentaire facultatif, puis Bloqué, Échec ou
 * Réussi. Montée dans la page du test, à l'étape qui attend, et dans la fenêtre « Répondre »
 * (4.6-c) : le nom de l'étape est écrit au-dessus.
 */
import { computed, ref, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { MANUAL_VERDICTS, VERDICT_ORDER } from "@/lib/manual";
import { useManualStore } from "@/stores/manual";
import type { ManualRun, ManualVerdict } from "@/types/ipc";

const props = defineProps<{ runId: string; index: number; manual: ManualRun }>();
const emit = defineEmits<{ answered: [] }>();

const manualStore = useManualStore();
const guard = useGuard();
const comment = computed({
  get: () => manualStore.commentOf(props.runId, props.index),
  set: (text) => {
    manualStore.setComment(props.runId, props.index, text);
  },
});
const busy = ref(false);
const commentId = useId();

/** Poids des boutons : le verdict courant est plein, l'échec est rouge. */
const VARIANTS: Record<ManualVerdict, "primary" | "secondary" | "danger"> = {
  passed: "primary",
  failed: "danger",
  blocked: "secondary",
};

function answer(verdict: ManualVerdict): void {
  busy.value = true;
  guard(async () => {
    try {
      await manualStore.answer(props.runId, props.index, verdict);
      emit("answered");
    } finally {
      busy.value = false;
    }
  });
}
</script>

<template>
  <section class="manual" :aria-label="`Étape manuelle ${manual.name}`">
    <dl class="manual__facts">
      <dt>À faire</dt>
      <dd class="manual__text">{{ manual.action }}</dd>
      <dt>Attendu</dt>
      <dd class="manual__text">{{ manual.expected }}</dd>
    </dl>
    <div class="manual__facts">
      <label :for="commentId" class="manual__label">Commentaire</label>
      <textarea
        :id="commentId"
        v-model="comment"
        class="manual__comment"
        rows="3"
        placeholder="Facultatif"
      />
    </div>
    <div class="manual__actions">
      <BaseButton
        v-for="v in VERDICT_ORDER"
        :key="v"
        :variant="VARIANTS[v]"
        :disabled="busy"
        @click="answer(v)"
      >
        {{ MANUAL_VERDICTS[v] }}
      </BaseButton>
    </div>
  </section>
</template>

<style scoped>
.manual {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
}

.manual__facts {
  display: grid;
  grid-template-columns: 6rem minmax(0, 1fr);
  gap: 0.75rem 0.5rem;
  margin: 0;
}

.manual__facts dt {
  color: var(--color-muted);
}

.manual__label {
  padding-top: 0.375rem;
}

.manual__facts dd {
  margin: 0;
}

.manual__text {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.manual__comment {
  width: 100%;
  resize: vertical;
}

.manual__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.5rem;
}

/* Une réponse se vise sans effort (Material) : des boutons larges. */
.manual__actions > * {
  min-width: 5.75rem;
}
</style>
