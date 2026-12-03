<script setup lang="ts">
/**
 * « Ranger ▾ » d'un essai de « Non classés » (2.2-a ; étude des parcours D6, D7, § 12) : le seul
 * bouton qui fait quitter la boîte à l'essai, dans sa ligne de titre. « Comme test du
 * référentiel… » ouvre le transfert (2.2-b) ; « Dans un projet… » range les essais de son contrat
 * déduit dans un projet (2.2-d), comme le menu ⋯ du contrat.
 */
import { computed, ref } from "vue";

import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import TestTransferDialog from "@/components/workbench/TestTransferDialog.vue";
import TrialFilingDialog from "@/components/workbench/TrialFilingDialog.vue";
import { useContractsStore } from "@/stores/contracts";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{ editorKey: string }>();

const workbench = useWorkbenchStore();
const contracts = useContractsStore();
const toasts = useToastStore();

const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const link = computed(() => editor.value?.draft?.contract ?? null);
const open = ref<"test" | "project" | null>(null);

const items: MenuItem[] = [
  { id: "test", label: "Comme test du référentiel…" },
  { id: "project", label: "Dans un projet…" },
];

/** Contrat déduit de l'essai, lu dans la liste des contrats de « Non classés ». */
const contract = computed(() => {
  const projectId = editor.value?.projectId ?? "";
  return contracts.lists[projectId]?.find((c) => c.path === link.value?.file) ?? null;
});

async function onSelect(id: string): Promise<void> {
  const current = editor.value;
  if (!current) return;
  if (id === "test") {
    open.value = "test";
    return;
  }
  try {
    // Les essais rangés sont ceux enregistrés : la frappe en cours part avec eux.
    await workbench.save(props.editorKey);
    if (!contract.value) await contracts.loadList(current.projectId);
    open.value = "project";
  } catch (caught) {
    toasts.showError(caught);
  }
}
</script>

<template>
  <BaseMenu
    v-if="link"
    :items="items"
    :label="`Ranger l'essai ${editor?.draft?.name ?? ''}`"
    align="end"
    @select="onSelect"
  >
    <template #trigger="{ attrs }">
      <button v-bind="attrs" type="button" class="trial-filing">
        Ranger <span class="trial-filing__caret" aria-hidden="true">▾</span>
      </button>
    </template>
  </BaseMenu>
  <TestTransferDialog v-if="open === 'test'" open :editor-key="editorKey" @close="open = null" />
  <TrialFilingDialog
    v-if="open === 'project' && editor && contract"
    open
    :project-id="editor.projectId"
    :contract="contract"
    @close="open = null"
  />
</template>

<style scoped>
/* Bouton secondaire de la ligne de titre (2.2-a), à la hauteur de la pastille d'environnement. */
.trial-filing {
  display: inline-flex;
  flex: none;
  gap: 0.375rem;
  align-items: center;
  min-height: var(--control-sm);
  padding: 0 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  font-weight: 600;
  color: var(--color-text);
  background-color: var(--color-surface);
  cursor: pointer;
}

.trial-filing:hover {
  background-color: var(--color-chip);
}

.trial-filing:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.trial-filing__caret {
  font-size: var(--text-caption);
  color: var(--color-muted);
}
</style>
