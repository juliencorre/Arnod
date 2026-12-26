<script setup lang="ts">
/**
 * Opération qui n'a pas encore de requête, à droite de la page d'un contrat
 * (docs/plan-contrat-une-page.md, CO4 ; 3.1-e bis) : la créer, ou l'ajouter à un test, ce qui la crée
 * aussi (CG5).
 */
import { useId } from "vue";

import AddToTestMenu from "@/components/contracts/AddToTestMenu.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import type { OperationView } from "@/types/ipc";

defineProps<{
  projectId: string;
  /** Chemin du contrat. */
  contract: string;
  name: string;
  operation: OperationView;
  /** Des requêtes sont en cours de création. */
  busy: boolean;
}>();
const emit = defineEmits<{ create: [] }>();
const titleId = useId();
</script>

<template>
  <section class="operation" :aria-labelledby="titleId">
    <h3 :id="titleId" class="operation__name">{{ name }}</h3>
    <p class="operation__route">
      <span
        class="operation__method"
        :class="`operation__method--${operation.method.toLowerCase()}`"
        >{{ operation.method }}</span
      >
      <code>{{ operation.path }}</code>
    </p>
    <template v-if="operation.supported">
      <p class="operation__text">Cette opération n'a pas encore de requête.</p>
      <div class="operation__actions">
        <BaseButton variant="primary" :disabled="busy" @click="emit('create')"
          >Créer la requête</BaseButton
        >
        <AddToTestMenu
          :source="{ kind: 'operation', projectId, contract, operation: operation.key, name }"
        />
      </div>
    </template>
    <p v-else class="operation__text">Arnod n'envoie pas la méthode {{ operation.method }}.</p>
  </section>
</template>

<style scoped>
.operation {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 0.875rem 1.25rem;
}

.operation__name {
  max-width: 100%;
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.operation__route {
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
  max-width: 100%;
  margin: 0;
  font-family: var(--font-mono);
  overflow-wrap: anywhere;
}

.operation__method {
  flex: none;
  padding: 0.125rem 0.5rem;
  border-radius: var(--radius-sm);
  font: 700 var(--text-small) var(--font-mono);
  background: var(--color-chip);
}

.operation__method--get {
  color: var(--color-success);
  background: var(--color-success-soft);
}

.operation__method--post,
.operation__method--put,
.operation__method--patch {
  color: var(--color-link);
  background: var(--color-accent-soft);
}

.operation__method--delete {
  color: var(--color-danger);
  background: var(--color-danger-soft);
}

.operation__text {
  margin: 0;
  color: var(--color-muted);
}

.operation__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>
