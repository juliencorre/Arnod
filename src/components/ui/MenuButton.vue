<script setup lang="ts">
/**
 * Bouton qui ouvre un menu, « Changer le statut ▾ » (docs/plan-meme-barre.md, R4) : le même partout,
 * dans une barre comme dans une page. `spoken` précise à voix haute ce que son texte ne dit pas ; il
 * commence alors par ce texte.
 */
import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";

defineOptions({ inheritAttrs: false });
withDefaults(
  defineProps<{
    label: string;
    items: MenuItem[];
    spoken?: string;
    variant?: "primary" | "secondary" | "link";
    small?: boolean;
    align?: "start" | "end";
    disabled?: boolean;
  }>(),
  { spoken: undefined, variant: "secondary", small: false, align: "end", disabled: false },
);
const emit = defineEmits<{ select: [id: string] }>();
</script>

<template>
  <BaseMenu
    :items="items"
    :label="spoken ?? label"
    :align="align"
    @select="(id) => emit('select', id)"
  >
    <template #trigger="{ attrs }">
      <BaseButton
        v-bind="{ ...$attrs, ...attrs }"
        :variant="variant"
        :small="small"
        :disabled="disabled"
        class="menu-button"
        :aria-label="spoken"
        >{{ label }} <span class="menu-button__caret" aria-hidden="true">▾</span></BaseButton
      >
    </template>
  </BaseMenu>
</template>

<style scoped>
.menu-button {
  flex: none;
  white-space: nowrap;
}

.menu-button__caret {
  font-size: var(--text-caption);
}
</style>
