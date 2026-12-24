<script setup lang="ts">
/**
 * « + Étape | ▾ » (docs/plan-test-une-page.md, PT7 ; 4.2-a) : une requête à la fin du test, ou une
 * étape d'une autre nature, choisie dans `StepPicker`.
 */
import { nextTick, ref, useTemplateRef } from "vue";

import StepPicker from "@/components/flow/StepPicker.vue";
import SplitButton from "@/components/ui/SplitButton.vue";
import type { PaletteEntry } from "@/lib/flow";

defineProps<{ projectId: string }>();
const emit = defineEmits<{ pick: [kind: PaletteEntry] }>();

const picking = ref(false);
const button = useTemplateRef<InstanceType<typeof SplitButton>>("button");

function pick(kind: PaletteEntry): void {
  picking.value = false;
  emit("pick", kind);
}

/** Échap : le choix se ferme, le focus revient sur « ▾ ». */
async function close(): Promise<void> {
  if (!picking.value) return;
  picking.value = false;
  await nextTick();
  if (document.activeElement === document.body) button.value?.focus();
}
</script>

<template>
  <SplitButton
    ref="button"
    label="+ Étape"
    other="Choisir une autre nature d'étape"
    :picking="picking"
    @press="emit('pick', 'request')"
    @pick="picking = !picking"
  >
    <template #picker>
      <StepPicker v-if="picking" :project="projectId" @pick="pick" @close="close" />
    </template>
  </SplitButton>
</template>
