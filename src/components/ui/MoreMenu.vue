<script setup lang="ts">
/**
 * « ⋯ » d'une page ou d'un volet (docs/plan-meme-barre.md, R3, R6) : les commandes rangées, chacune
 * sous son nom et avec son raccourci. `count` : combien de ses sections ont déjà un contenu.
 */
import { useTemplateRef } from "vue";

import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";

defineOptions({ inheritAttrs: false });
withDefaults(
  defineProps<{
    items: MenuItem[];
    /** Nom du menu, et du bouton sans `spoken`. */
    label: string;
    /** Infobulle du bouton, si elle dit moins que `label`. */
    hint?: string;
    /** Nom du bouton pour un lecteur d'écran, s'il en dit plus que `label`. */
    spoken?: string;
    align?: "start" | "end";
    count?: number;
    /** Au bout d'une ligne : ses points s'alignent sur le bord droit de ce qui suit. */
    edge?: boolean;
  }>(),
  { hint: undefined, spoken: undefined, align: "end", count: 0, edge: false },
);
const emit = defineEmits<{ select: [id: string]; opened: [] }>();

const button = useTemplateRef<HTMLButtonElement>("button");
/** Le bouton : ce qu'une entrée ouvre se pose sous lui, et lui rend le focus en se refermant. */
defineExpose({ button });
</script>

<template>
  <BaseMenu
    :items="items"
    :label="label"
    :align="align"
    @select="emit('select', $event)"
    @opened="emit('opened')"
  >
    <template #trigger="{ attrs }">
      <button
        ref="button"
        v-bind="{ ...attrs, ...$attrs }"
        type="button"
        class="more"
        :class="{ 'more--edge': edge }"
        :aria-label="spoken ?? label"
        :title="hint ?? label"
      >
        ⋯ <span v-if="count > 0" class="more__count" aria-hidden="true">{{ count }}</span>
      </button>
    </template>
  </BaseMenu>
</template>

<style scoped>
.more {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-width: var(--control-sm);
  min-height: var(--control-sm);
  padding: 0 0.25rem;
  border: 0;
  border-radius: var(--radius-md);
  font-size: var(--text-body-large);
  line-height: 1;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.more--edge {
  margin-right: -0.375rem;
}

.more:is(:hover, [aria-expanded="true"]) {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.more:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.more__count {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  line-height: 1.5;
  background: var(--color-chip);
}
</style>
