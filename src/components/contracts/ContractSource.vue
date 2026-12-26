<script setup lang="ts">
/**
 * Source d'un contrat, à la place de ses endpoints (docs/plan-contrat-une-page.md, CO8 ; 3.1-e
 * quater) : son format et ses serveurs, « Remplacer par un fichier… », « Enregistrer » (Ctrl+S),
 * puis le texte. Une source illisible n'est jamais écrite (R10 du plan des contrats) ; modifiée, elle
 * attend ici, et la barre le dit.
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { specLabel } from "@/lib/endpoints";
import { vTitleIfCut } from "@/lib/truncate";
import { contractKey, useContractsStore } from "@/stores/contracts";
import { useInterfaceStore } from "@/stores/interface";
import type { ContractView } from "@/types/ipc";

const props = defineProps<{ projectId: string; path: string; view: ContractView }>();
const emit = defineEmits<{ back: [] }>();

const contracts = useContractsStore();
const shortcuts = useInterfaceStore();

const key = computed(() => contractKey(props.projectId, props.path));
const entry = computed(() => contracts.open[key.value] ?? null);
const facts = computed(() =>
  [specLabel(props.view), props.view.servers.join(", ")].filter((part) => part !== "").join(" · "),
);

function onKeydown(event: KeyboardEvent): void {
  if (!shortcuts.matches(event, "saveContract")) return;
  event.preventDefault();
  void contracts.save(key.value);
}
</script>

<template>
  <section v-if="entry" class="source" aria-label="Source du contrat" @keydown="onKeydown">
    <div class="source__head">
      <button type="button" class="source__back" @click="emit('back')">
        <span aria-hidden="true">‹ </span>Endpoints
      </button>
      <h3 class="source__title">Source</h3>
      <span v-title-if-cut class="source__facts">{{ facts }}</span>
      <span v-if="contracts.isDirty(key)" class="source__state">● Modifiée</span>
      <BaseButton @click="contracts.replaceFromFile(key)">Remplacer par un fichier…</BaseButton>
      <BaseButton variant="primary" :disabled="!contracts.isDirty(key)" @click="contracts.save(key)"
        >Enregistrer</BaseButton
      >
    </div>
    <p v-if="view.description" class="source__text">{{ view.description }}</p>
    <p v-if="view.error" class="source__error" role="alert">
      Contrat illisible : {{ view.error }} Corrigez la source.
    </p>
    <p v-if="entry.saveError" class="source__error" role="alert">{{ entry.saveError }}</p>
    <textarea
      v-model="entry.draft"
      class="source__editor"
      spellcheck="false"
      aria-label="Source du contrat"
    />
  </section>
</template>

<style scoped>
.source {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  padding: 0.5rem 1.25rem 1.25rem;
}

.source__head {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 0.375rem 0.75rem;
  align-items: center;
}

.source__back {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  cursor: pointer;
}

.source__back:hover {
  text-decoration: underline;
}

.source__back:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

.source__title {
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.source__facts {
  flex: 1 1 8rem;
  min-width: 0;
  overflow: hidden;
  font-size: var(--text-small);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
}

.source__state {
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-link);
}

.source__text {
  margin: 0;
  color: var(--color-muted);
}

.source__error {
  margin: 0;
  color: var(--color-danger);
}

.source__editor {
  box-sizing: border-box;
  flex: 1;
  width: 100%;
  min-height: 8rem;
  font-family: var(--editor-font);
  font-size: var(--editor-font-size);
  line-height: 1.5;
  resize: none;
  tab-size: 2;
}
</style>
