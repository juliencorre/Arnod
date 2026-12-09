<script setup lang="ts">
/**
 * « Générer des tests avec l'agent » (4.10-a, AG1) : les opérations du contrat à cocher (toutes
 * par défaut), ce qui part chez Claude (R1), le modèle de Préférences › Agent. « Générer » ouvre
 * l'onglet des propositions ; rien n'est écrit avant « Créer » (R2).
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { sentSummary } from "@/lib/agent";
import { IpcError } from "@/lib/ipc";
import { useAgentStore } from "@/stores/agent";
import { contractKey, useContractsStore } from "@/stores/contracts";
import { useNetworkStore } from "@/stores/network";

const agent = useAgentStore();
const contracts = useContractsStore();
const network = useNetworkStore();
const ids = { sent: useId(), error: useId() };

const open = computed(() => agent.dialog !== null);
const operations = computed(() => {
  const d = agent.dialog;
  if (!d) return [];
  const view = contracts.open[contractKey(d.projectId, d.contract)]?.view;
  return (view?.operations ?? []).filter((o) => o.supported);
});
const checked = ref<string[]>([]);
const error = ref<string | null>(null);

watch(
  () => agent.dialog,
  (d) => {
    if (!d) return;
    error.value = null;
    checked.value = operations.value.map((o) => o.key);
    void agent.load().catch(() => undefined);
  },
  { immediate: true },
);

const keyMissing = computed(() => agent.view?.key === "missing");

function close(): void {
  if (!agent.generating) agent.dialog = null;
}

function toggle(key: string): void {
  checked.value = checked.value.includes(key)
    ? checked.value.filter((k) => k !== key)
    : [...checked.value, key];
}

async function submit(): Promise<void> {
  if (agent.generating || checked.value.length === 0) return;
  error.value = null;
  try {
    await agent.generateContract(checked.value);
  } catch (caught) {
    error.value = caught instanceof IpcError ? caught.message : String(caught);
  }
}

function openPreferences(): void {
  agent.dialog = null;
  void network.openPreferences("agent");
}
</script>

<template>
  <BaseDialog
    :open="open"
    wide
    title="Générer des tests avec l'agent"
    description="Pour chaque opération cochée, l'agent propose des tests : cas nominal, erreurs attendues, enchaînements."
    @close="close"
  >
    <form id="agent-generate" class="gen" novalidate @submit.prevent="submit">
      <ul class="gen__ops" aria-label="Opérations">
        <li v-for="o in operations" :key="o.key" class="gen__op">
          <label class="gen__label">
            <input
              type="checkbox"
              :checked="checked.includes(o.key)"
              :disabled="agent.generating"
              @change="toggle(o.key)"
            />
            <span class="gen__method">{{ o.method }}</span>
            <span class="gen__path">{{ o.path }}</span>
            <span v-if="o.summary" class="gen__summary">{{ o.summary }}</span>
          </label>
        </li>
      </ul>
      <div :id="ids.sent" class="gen__sent">
        <b>Ce qui part chez Claude</b>
        <span>{{ sentSummary(checked.length) }}</span>
      </div>
      <p v-if="keyMissing" class="gen__error" role="alert">
        Aucune clé de l'API Anthropic sur ce poste.
        <BaseButton variant="link" @click="openPreferences">Préférences › Agent</BaseButton>
      </p>
      <p v-else class="gen__muted">
        {{ agent.view?.modelLabel ?? "Claude" }} · clé du poste ·
        <BaseButton variant="link" @click="openPreferences">Préférences › Agent</BaseButton>
      </p>
      <p v-if="agent.generating" class="gen__muted" role="status">
        L'agent prépare ses propositions…
      </p>
      <p v-if="error" :id="ids.error" class="gen__error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <BaseButton :disabled="agent.generating" @click="close">Annuler</BaseButton>
      <BaseButton
        variant="primary"
        type="submit"
        form="agent-generate"
        :disabled="agent.generating || checked.length === 0 || keyMissing"
        :aria-describedby="ids.sent"
      >
        Générer
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
.gen {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

.gen__ops {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.gen__op + .gen__op {
  border-top: 1px solid var(--color-border);
}

.gen__label {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  min-height: var(--control-md);
  padding: 0 0.75rem;
}

.gen__method {
  width: 3.5rem;
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.gen__path {
  font-family: var(--font-mono);
}

.gen__summary {
  margin-left: auto;
  color: var(--color-muted);
}

.gen__sent {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.625rem 0.75rem;
  border-radius: var(--radius-md);
  background-color: var(--color-chip);
}

.gen__sent b {
  font-weight: 600;
}

.gen__muted {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.gen__error {
  margin: 0;
  color: var(--color-danger);
}
</style>
