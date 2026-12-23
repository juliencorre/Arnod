<script setup lang="ts">
/**
 * Sous une assertion en échec (4.2-b, 6.4-a) : le message du cœur, « Ignorer pour ce résultat », et
 * l'anomalie, à créer ou déjà ouverte pour cet échec (« Ajouter à ANO-… », 6.4-a bis). Le même
 * détail dans la liste modifiable (`AssertionsEditor`) et dans la fenêtre de la réponse
 * (`ResultAssertions`).
 */
import { computed, onMounted } from "vue";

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
      <button
        type="button"
        class="check__link"
        :aria-label="`Ignorer ${name} pour ce résultat`"
        @click="guard(() => workbench.ignoreCheck(editorKey, check.id))"
      >
        Ignorer pour ce résultat
      </button>
      <template v-if="reported">
        <span class="check__reported"
          >Déjà signalé :
          <button type="button" class="check__link" @click="open(reported.id)">
            {{ reported.id }}
          </button></span
        >
        <button type="button" class="check__link" @click="addTo(reported.id)">
          Ajouter à {{ reported.id }}
        </button>
      </template>
      <button v-else type="button" class="check__link" @click="create">Créer une anomalie</button>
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

/* Action textuelle : couleur de lien, graisse 600, sans soulignement (ER3, 4.2-b). */
.check__link {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  cursor: pointer;
}

.check__link:hover {
  text-decoration: underline;
}

.check__link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
