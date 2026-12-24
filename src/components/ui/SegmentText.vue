<script setup lang="ts">
/** Contenu d'un segment de `SegmentedControl` : pastille de couleur, libellé et nombre. */
import type { Segment } from "@/components/ui/choice";
import ColorDot from "@/components/ui/ColorDot.vue";

defineProps<{ option: Segment<string> }>();
</script>

<template>
  <ColorDot v-if="option.color" :color="option.color" size="sm" />
  <span
    >{{ option.label
    }}<template v-if="option.count !== undefined">&nbsp;{{ option.count }}</template></span
  >
</template>
