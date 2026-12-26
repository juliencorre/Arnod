<script setup lang="ts">
/**
 * « Ajouter à un test ▾ » dans la page d'un contrat (docs/plan-contrat-une-page.md, CO6 ; 3.1-e) : la
 * suite la plus fréquente d'un endpoint essayé, sans passer par « ⋯ ». Le menu est celui d'un
 * endpoint (`useAddToTest`) ; aucun dans « Non classés », qui a « Ranger ▾ » (2.2-a).
 */
import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import { useAddToTest } from "@/composables/useAddToTest";
import type { StepSource } from "@/lib/requestDrag";

const props = defineProps<{
  source: StepSource;
  /** Dans la ligne de titre d'un endpoint. */
  small?: boolean;
}>();

const { entry, select } = useAddToTest(() => props.source.projectId);
</script>

<template>
  <BaseMenu
    v-if="entry"
    :items="entry.children ?? []"
    :label="`Ajouter ${source.name} à un test`"
    align="end"
    @select="(id) => select(id, source)"
  >
    <template #trigger="{ attrs }">
      <BaseButton v-bind="attrs" :small="small" class="add-to-test"
        >Ajouter à un test <span class="add-to-test__caret" aria-hidden="true">▾</span></BaseButton
      >
    </template>
  </BaseMenu>
</template>

<style scoped>
.add-to-test {
  flex: none;
  white-space: nowrap;
}

.add-to-test__caret {
  font-size: var(--text-caption);
  color: var(--color-muted);
}
</style>
