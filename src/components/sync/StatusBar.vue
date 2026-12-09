<script setup lang="ts">
/**
 * Barre d'état de la fenêtre principale (`docs/plan-v2.md`, lot E, SY4) : l'état de la
 * synchronisation du projet courant (« Pas encore partagé », « À jour avec l'équipe »,
 * « 3 à récupérer · 2 à envoyer », « 1 conflit à résoudre ») ; un clic récupère quand rien
 * n'attend d'être envoyé (S17), sinon ouvre le panneau, le dialogue « Relier » ou le conflit ;
 * l'infobulle dit ce que fera le clic. À droite, « N mocks actifs » (V5 lot D, 3.5-d) et
 * « Catalogue · N nouveautés » (V6 lot A, 4.4-a), qui ouvre le catalogue des étapes.
 */
import { computed, onBeforeUnmount, onMounted, watch } from "vue";

import ManualStatus from "@/components/manual/ManualStatus.vue";
import MocksStatus from "@/components/mocks/MocksStatus.vue";
import { useGuard } from "@/composables/useGuard";
import { statusLabel, statusTitle } from "@/lib/sync";
import { useManualStore } from "@/stores/manual";
import { useMocksStore } from "@/stores/mocks";
import { useNavigationStore } from "@/stores/navigation";
import { useStepsStore } from "@/stores/steps";
import { useSyncStore } from "@/stores/sync";

const sync = useSyncStore();
const manual = useManualStore();
const mocks = useMocksStore();
const steps = useStepsStore();
const navigation = useNavigationStore();
const guard = useGuard();

const label = computed(() => statusLabel(sync.current));
const tone = computed(() => {
  const view = sync.current;
  if (!view?.remote) return "idle";
  if (view.conflicts > 0) return "conflict";
  return view.incoming.length + view.outgoing.length > 0 ? "changes" : "idle";
});
const title = computed(() => statusTitle(sync.current));

function onClick(): void {
  const id = sync.projectId;
  if (id) guard(() => sync.statusClick(id));
}

watch(
  () => sync.projectId,
  (id) => {
    if (id) void sync.check(id);
  },
  { immediate: true },
);

onMounted(() => {
  void sync.start();
  steps.load().catch(() => undefined);
});
onBeforeUnmount(() => {
  sync.stop();
});
</script>

<template>
  <footer
    v-if="sync.projectId || mocks.activeCount > 0 || steps.news > 0 || manual.pending.length > 0"
    class="statusbar"
  >
    <button
      v-if="sync.projectId"
      type="button"
      class="statusbar__sync"
      :class="`statusbar__sync--${tone}`"
      :title="title"
      aria-label="Synchronisation"
      :aria-busy="sync.busy"
      @click="onClick"
    >
      <span class="statusbar__icon" aria-hidden="true">⟳</span>
      <span role="status" class="statusbar__label">{{ label }}</span>
    </button>
    <span class="statusbar__spacer" />
    <ManualStatus />
    <MocksStatus />
    <button
      v-if="steps.news > 0"
      type="button"
      class="statusbar__sync statusbar__sync--changes"
      title="Ouvrir le catalogue des étapes"
      @click="navigation.showSteps(sync.projectId)"
    >
      Catalogue · {{ steps.news }} nouveauté{{ steps.news > 1 ? "s" : "" }}
    </button>
  </footer>
</template>

<style scoped>
.statusbar {
  display: flex;
  flex: none;
  align-items: center;
  height: var(--control-sm);
  padding: 0 0.5rem;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-small);
  color: var(--color-muted);
  background: var(--color-sidebar);
}

.statusbar__sync {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  min-height: 1.5rem;
  padding: 0 0.5rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  color: inherit;
  background: transparent;
  cursor: pointer;
}

.statusbar__sync:hover {
  color: var(--color-text);
  background: var(--color-chip);
}

.statusbar__sync--changes {
  color: var(--color-link);
}

.statusbar__sync--conflict {
  color: var(--color-danger);
}

.statusbar__spacer {
  flex: 1;
}

.statusbar__icon {
  font-size: var(--text-body);
}
</style>
