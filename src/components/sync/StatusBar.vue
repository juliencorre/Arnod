<script setup lang="ts">
/**
 * Barre d'état de la fenêtre principale (`docs/plan-v2.md`, lot E, SY4), montrée seulement quand elle
 * a quelque chose à dire (docs/plan-meme-barre.md, MB7) : l'état d'un projet partagé (« À jour avec
 * l'équipe », « 3 à récupérer · 2 à envoyer », « 1 conflit à résoudre »), les étapes manuelles en
 * attente et « N mocks actifs » (V5 lot D, 3.5-d). Un clic sur l'état récupère quand rien n'attend
 * d'être envoyé (S17), sinon ouvre le panneau ou le conflit ; l'infobulle dit ce que fera le clic.
 */
import { computed, onBeforeUnmount, onMounted, watch } from "vue";

import ManualStatus from "@/components/manual/ManualStatus.vue";
import MocksStatus from "@/components/mocks/MocksStatus.vue";
import { useGuard } from "@/composables/useGuard";
import { statusLabel, statusTitle } from "@/lib/sync";
import { useManualStore } from "@/stores/manual";
import { useMocksStore } from "@/stores/mocks";
import { useSyncStore } from "@/stores/sync";
import type { SyncView } from "@/types/ipc";

const sync = useSyncStore();
const manual = useManualStore();
const mocks = useMocksStore();
const guard = useGuard();

/** État du projet courant, s'il est partagé : sinon, il n'y a rien à en dire. */
const shared = computed(() => (sync.current?.remote ? sync.current : null));

function onClick(id: string): void {
  guard(() => sync.statusClick(id));
}

function tone(view: SyncView): "conflict" | "changes" | "idle" {
  if (view.conflicts > 0) return "conflict";
  return view.incoming.length + view.outgoing.length > 0 ? "changes" : "idle";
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
});
onBeforeUnmount(() => {
  sync.stop();
});
</script>

<template>
  <footer v-if="shared || mocks.activeCount > 0 || manual.pending.length > 0" class="statusbar">
    <button
      v-if="shared"
      type="button"
      class="statusbar__sync"
      :class="`statusbar__sync--${tone(shared)}`"
      :title="statusTitle(shared)"
      :aria-busy="sync.busy"
      @click="onClick(shared.projectId)"
    >
      <span class="statusbar__icon" aria-hidden="true">⟳</span>
      <span class="visually-hidden">Synchronisation :</span>
      <span role="status" class="statusbar__label">{{ statusLabel(shared) }}</span>
    </button>
    <span class="statusbar__spacer" />
    <ManualStatus />
    <MocksStatus />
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
  min-height: var(--control-xs);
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
