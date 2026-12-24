<script setup lang="ts">
/**
 * « Ranger ▾ » d'un essai de « Non classés » (2.2-a ; étude des parcours D6, D7, § 12) : le seul
 * bouton qui fait quitter la boîte à l'essai, dans sa ligne de titre. « Comme test du
 * référentiel… » ouvre le transfert (2.2-b) ; « Dans un projet… » range les essais de son contrat
 * déduit dans un projet (2.2-d), comme le menu ⋯ du contrat.
 */
import { computed, ref } from "vue";

import type { MenuItem } from "@/components/ui/menu";
import MenuButton from "@/components/ui/MenuButton.vue";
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
  <MenuButton
    v-if="link"
    class="trial-filing"
    label="Ranger"
    :spoken="`Ranger l'essai ${editor?.draft?.name ?? ''}`"
    :items="items"
    small
    @select="onSelect"
  />
  <TestTransferDialog v-if="open === 'test'" open :editor-key="editorKey" @close="open = null" />
  <TrialFilingDialog
    v-if="open === 'project' && editor && contract"
    open
    :project-id="editor.projectId"
    :contract="contract"
    @close="open = null"
  />
</template>
