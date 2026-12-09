<script setup lang="ts">
/**
 * Réponse à une étape manuelle (4.6-b) : ce que la personne fait, le résultat attendu (valeurs
 * des étapes précédentes remplies par le cœur), un commentaire facultatif, puis Bloqué, Échec ou
 * Réussi. Montée dans l'onglet du test et dans la fenêtre « Répondre » (4.6-c).
 */
import { ref, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { MANUAL_VERDICTS, VERDICT_ORDER } from "@/lib/manual";
import { useManualStore } from "@/stores/manual";
import type { ManualRun, ManualVerdict } from "@/types/ipc";

const props = defineProps<{
  runId: string;
  index: number;
  manual: ManualRun;
  /** « étape 4 sur 5 ». */
  position?: string | null;
  /** Titre caché : la fenêtre « Répondre » porte déjà le nom. */
  bare?: boolean;
}>();
const emit = defineEmits<{ answered: [] }>();

const manualStore = useManualStore();
const guard = useGuard();
const comment = ref("");
const busy = ref(false);
const commentId = useId();

function answer(verdict: ManualVerdict): void {
  busy.value = true;
  guard(async () => {
    try {
      await manualStore.answer(props.runId, props.index, verdict, comment.value);
      emit("answered");
    } finally {
      busy.value = false;
    }
  });
}
</script>

<template>
  <section class="manual" :aria-label="`Étape manuelle ${manual.name}`">
    <header v-if="!bare" class="manual__head">
      <span class="manual__kind">Manuelle</span>
      <strong class="manual__name">{{ manual.name }}</strong>
      <span v-if="position" class="manual__muted">{{ position }}</span>
    </header>
    <dl class="manual__facts">
      <dt>À faire</dt>
      <dd class="manual__text">{{ manual.action }}</dd>
      <dt>Attendu</dt>
      <dd class="manual__text">{{ manual.expected }}</dd>
    </dl>
    <label :for="commentId" class="manual__label">Commentaire</label>
    <textarea
      :id="commentId"
      v-model="comment"
      class="manual__comment"
      rows="2"
      placeholder="Facultatif"
    />
    <div class="manual__actions">
      <BaseButton
        v-for="v in VERDICT_ORDER"
        :key="v"
        :variant="v === 'passed' ? 'primary' : 'secondary'"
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
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
}

.manual__head {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}

.manual__kind {
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-family-interface-text);
}

.manual__muted {
  color: var(--color-muted);
}

.manual__facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.375rem 1rem;
  margin: 0;
}

.manual__facts dt,
.manual__label {
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.manual__facts dd {
  margin: 0;
}

.manual__text {
  white-space: pre-wrap;
}

.manual__comment {
  width: 100%;
  resize: vertical;
}

.manual__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}
</style>
