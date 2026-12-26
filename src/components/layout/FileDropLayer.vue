<script setup lang="ts">
/**
 * Fichier de l'explorateur au-dessus de la fenêtre (docs/plan-glisser-partout.md, GP1 ; 2.3-c, 2.3-a,
 * 1.2-d sexies) : un cadre entoure ce qui le recevra et dit ce qui va se passer. Monté une fois par
 * fenêtre, écran d'erreur compris : un fichier déposé ne remplace jamais Arnod (R4).
 */
import { computed } from "vue";

import DropFrame from "@/components/ui/DropFrame.vue";
import { useFileDrop } from "@/composables/useFileDrop";

/** Un cadre plus étroit ne garde que sa phrase. */
const WIDE_PX = 400;
/** Dans un cadre plus bas, un projet replié, la phrase se pose dessous. */
const TALL_PX = 80;

const { frame } = useFileDrop();

const place = computed(() => {
  const box = frame.value?.box;
  return box
    ? {
        left: `${String(box.left)}px`,
        top: `${String(box.top)}px`,
        width: `${String(box.width)}px`,
        height: `${String(box.height)}px`,
      }
    : undefined;
});
</script>

<template>
  <Teleport v-if="frame" :to="frame.dialog ?? 'body'" :disabled="frame.dialog === null">
    <div class="file-drop" :style="place">
      <DropFrame
        :text="frame.text"
        :detail="
          frame.box.width >= WIDE_PX
            ? 'Contrat de service, collection Bruno ou Postman, projet SoapUI'
            : undefined
        "
        :below="frame.box.height < TALL_PX"
      />
    </div>
  </Teleport>
</template>

<style scoped>
/* Au-dessus de tout, notifications comprises. */
.file-drop {
  position: fixed;
  z-index: 60;
  pointer-events: none;
}
</style>
