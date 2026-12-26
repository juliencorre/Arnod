<script setup lang="ts">
/**
 * Environnement dans la barre d'une page (docs/plan-meme-barre.md, R7) : seulement quand la barre
 * latérale de cette fenêtre ne montre pas le projet, et donc pas son environnement. Une fenêtre de
 * contenu le porte dans sa propre barre.
 */
import { computed } from "vue";

import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import { useSidebarVisible } from "@/composables/useSidebarVisible";
import { useWindowsStore } from "@/stores/windows";

const props = defineProps<{ projectId: string; reduced?: boolean }>();

const windows = useWindowsStore();
const { shows } = useSidebarVisible();
const shown = computed(() => windows.kind === "main" && !shows(props.projectId));
</script>

<template>
  <EnvironmentChip v-if="shown" :project-id="projectId" variant="title" :reduced="reduced" />
</template>
