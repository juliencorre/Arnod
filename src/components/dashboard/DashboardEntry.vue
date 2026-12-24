<script setup lang="ts">
/**
 * Entrée « Tableau de bord » en tête des sections d'un projet (6.7-a) : une page, sans enfants,
 * qui ouvre l'onglet du tableau de bord (un clic en aperçu, un double-clic sans).
 */
import SectionIcon from "@/components/ui/SectionIcon.vue";
import { useGuard } from "@/composables/useGuard";
import { useDashboardStore } from "@/stores/dashboard";

const props = defineProps<{ projectId: string }>();

const dashboard = useDashboardStore();
const guard = useGuard();

function open(preview: boolean): void {
  guard(() => dashboard.open(props.projectId, preview));
}
</script>

<template>
  <button
    type="button"
    class="board-entry"
    @click="open(true)"
    @dblclick="open(false)"
    @keydown.enter.prevent="open(false)"
  >
    <span class="board-entry__lead" aria-hidden="true"><SectionIcon name="dashboard" /></span>
    <span class="board-entry__title">Tableau de bord</span>
  </button>
</template>

<style scoped>
.board-entry {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 0.25rem;
  width: 100%;
  min-height: var(--control-sm);
  padding: 0 var(--tree-pad, 0.375rem) 0
    calc(var(--tree-pad, 0.375rem) + var(--tree-indent, 1.25rem));
  border: none;
  border-radius: var(--radius-md);
  font: inherit;
  font-weight: 600;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.board-entry:hover {
  background: var(--tree-hover);
}

.board-entry:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.board-entry__lead {
  display: grid;
  flex: none;
  place-items: center;
  width: 1rem;
  height: 1rem;
  color: var(--color-muted);
}

.board-entry__title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
