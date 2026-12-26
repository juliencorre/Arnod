<script setup lang="ts">
/**
 * Une action et ses variantes (docs/plan-meme-barre.md, MB9 ; « + Variable ▾ » de 3.3-a, « + Étape ▾ »
 * de 4.2-a) : un clic sur son nom fait la plus courante, « ▾ » propose les autres. Les variantes sont
 * les entrées d'un menu (`items`), ou un choix propre à la page (emplacement `picker`), qu'elle ouvre
 * et referme elle-même (`picking`). Au pied d'une fenêtre, l'action envoie son formulaire (`form`) :
 * Entrée dans un champ la fait aussi.
 */
import { useTemplateRef } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";

withDefaults(
  defineProps<{
    label: string;
    /** Nom de « ▾ » pour un lecteur d'écran, et son infobulle. */
    other: string;
    items?: MenuItem[];
    variant?: "primary" | "secondary";
    /** Le choix de l'emplacement `picker` est ouvert. */
    picking?: boolean;
    /** Formulaire que l'action envoie ; `press` n'est alors pas émis. */
    form?: string;
    disabled?: boolean;
  }>(),
  { items: () => [], variant: "secondary", picking: false, form: undefined, disabled: false },
);
const emit = defineEmits<{ press: []; select: [id: string]; pick: [] }>();
defineSlots<{ picker?(): unknown }>();

const caret = useTemplateRef<InstanceType<typeof BaseButton>>("caret");
/** Rend le focus à « ▾ », une fois son choix refermé. */
defineExpose({
  focus(): void {
    (caret.value?.$el as HTMLElement | undefined)?.focus();
  },
});
</script>

<template>
  <span class="split">
    <BaseButton
      v-if="form !== undefined"
      type="submit"
      :form="form"
      :variant="variant"
      :disabled="disabled"
      class="split__main"
      >{{ label }}</BaseButton
    >
    <BaseButton
      v-else
      :variant="variant"
      :disabled="disabled"
      class="split__main"
      @click="emit('press')"
      >{{ label }}</BaseButton
    >
    <template v-if="$slots.picker">
      <BaseButton
        ref="caret"
        :variant="variant"
        :disabled="disabled"
        class="split__other"
        :aria-label="other"
        :title="other"
        aria-haspopup="dialog"
        :aria-expanded="picking"
        @mousedown.prevent
        @click="emit('pick')"
        ><span aria-hidden="true">▾</span></BaseButton
      >
      <slot name="picker" />
    </template>
    <BaseMenu v-else :items="items" :label="other" align="end" @select="emit('select', $event)">
      <template #trigger="{ attrs }">
        <BaseButton
          v-bind="attrs"
          :variant="variant"
          :disabled="disabled"
          class="split__other"
          :aria-label="other"
          :title="other"
          ><span aria-hidden="true">▾</span></BaseButton
        >
      </template>
    </BaseMenu>
  </span>
</template>

<style scoped>
.split {
  display: inline-flex;
  flex: none;
}

.split__main {
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}

.split__other {
  min-width: 1.875rem;
  padding: 0;
  border-left-width: 0;
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
  font-size: var(--text-caption);
}

/* Un trait sépare les deux moitiés : le bord droit de l'action, teinté quand elle est pleine. */
.split__main.button--primary {
  border-right-color: color-mix(in srgb, currentColor 35%, transparent);
}

/* Les deux moitiés forment un seul bouton : aucune ne se réduit seule sous le doigt. */
.split .split__main:active,
.split .split__other:active {
  transform: none;
}

.split__main:focus-visible,
.split__other:focus-visible {
  z-index: 1;
}
</style>
