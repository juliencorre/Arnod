<script setup lang="ts">
/**
 * « Ajouter à un test ▾ » dans la page d'un contrat (docs/plan-contrat-une-page.md, CO6 ; 3.1-e) : la
 * suite la plus fréquente d'un endpoint essayé, sans passer par « ⋯ ». Le menu est celui d'un
 * endpoint (`useAddToTest`) ; aucun dans « Non classés », qui a « Ranger ▾ » (2.2-a).
 */
import MenuButton from "@/components/ui/MenuButton.vue";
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
  <MenuButton
    v-if="entry"
    class="add-to-test"
    label="Ajouter à un test"
    :spoken="`Ajouter à un test : ${source.name}`"
    :items="entry.children ?? []"
    :small="small"
    @select="(id) => select(id, source)"
  />
</template>
