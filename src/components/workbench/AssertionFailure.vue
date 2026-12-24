<script setup lang="ts">
/**
 * Sous une assertion en échec (4.2-b, 6.4-a) : le message du cœur, « Ignorer pour ce résultat », et
 * l'anomalie, à créer ou déjà ouverte pour cet échec (« Ajouter à ANO-… », 6.4-a bis). Le même
 * détail dans la liste modifiable (`AssertionsEditor`) et dans la fenêtre de la réponse
 * (`ResultAssertions`).
 */
import { computed, onMounted } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useWorkbenchStore } from "@/stores/workbench";
import type { AssertionResult } from "@/types/ipc";

const props = defineProps<{
  editorKey: string;
  check: AssertionResult;
  /** L'assertion, telle que la ligne la nomme (« headers.Location »). */
  name: string;
}>();

const workbench = useWorkbenchStore();
const anomalies = useAnomaliesStore();
const guard = useGuard();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);

/** Anomalie ouverte qui signale déjà cet échec, dans l'environnement de l'envoi. */
const reported = computed(() => {
  const e = editor.value;
  if (!e) return null;
  return anomalies.openFor(e.projectId, e.path, e.outcome?.sent?.environment ?? null);
});

onMounted(() => {
  if (editor.value) void anomalies.ensure(editor.value.projectId);
});

function create(): void {
  const e = editor.value;
  if (e) guard(() => anomalies.startCreate(e.projectId, e.path));
}

function addTo(id: string): void {
  const e = editor.value;
  if (e) guard(() => anomalies.addTo(e.projectId, id, e.path));
}

function open(id: string): void {
  const e = editor.value;
  if (e) guard(() => anomalies.openAnomaly(e.projectId, id));
}
</script>

<template>
  <div class="check__failure">
    <p v-if="check.message" class="check__message">{{ check.message }}</p>
    <p class="check__actions">
      <BaseButton
        variant="link"
        class="check__link"
        :aria-label="`Ignorer pour ce résultat : ${name}`"
        @click="guard(() => workbench.ignoreCheck(editorKey, check.id))"
      >
        Ignorer pour ce résultat
      </BaseButton>
      <template v-if="reported">
        <span class="check__reported"
          >Déjà signalé :
          <BaseButton variant="link" class="check__link" @click="open(reported.id)">
            {{ reported.id }}
          </BaseButton></span
        >
        <BaseButton variant="link" class="check__link" @click="addTo(reported.id)">
          Ajouter à {{ reported.id }}
        </BaseButton>
      </template>
      <BaseButton v-else variant="link" class="check__link" @click="create"
        >Créer une anomalie</BaseButton
      >
    </p>
  </div>
</template>

<style scoped>
.check__failure {
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-size: var(--text-small);
}

.check__message {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--color-danger);
}

.check__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 0.875rem;
  margin: 0;
}

.check__reported {
  color: var(--color-muted);
}
</style>
