<script setup lang="ts">
/**
 * « N mocks actifs » dans la barre d'état (3.5-d) : depuis n'importe où, la liste des mocks en
 * cours (adresse, nombre d'appels, ■ pour l'arrêter), « Tout arrêter » et « Voir le journal ».
 */
import { onBeforeUnmount, ref, useId, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { useMocksStore } from "@/stores/mocks";
import type { RunningMock } from "@/types/ipc";

const mocks = useMocksStore();
const guard = useGuard();
const open = ref(false);
const panelId = useId();
const root = useTemplateRef<HTMLElement>("root");
const toggle = useTemplateRef<HTMLButtonElement>("toggle");

function close(focus = false): void {
  open.value = false;
  if (focus) toggle.value?.focus();
}

function onDocument(event: MouseEvent): void {
  if (root.value && event.target instanceof Node && !root.value.contains(event.target)) close();
}

watch(open, (value) => {
  if (value) document.addEventListener("mousedown", onDocument);
  else document.removeEventListener("mousedown", onDocument);
});
watch(
  () => mocks.activeCount,
  (count) => {
    if (count === 0) close();
  },
);
onBeforeUnmount(() => {
  document.removeEventListener("mousedown", onDocument);
});

function host(mock: RunningMock): string {
  return mock.url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}

async function journal(mock: RunningMock): Promise<void> {
  close();
  await mocks.open(mock.project, mock.name);
}
</script>

<template>
  <div v-if="mocks.activeCount > 0" ref="root" class="mocks-status" @keydown.esc="close(true)">
    <button
      ref="toggle"
      type="button"
      class="mocks-status__toggle"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click="open = !open"
    >
      <span class="mocks-status__dot" aria-hidden="true" />
      {{ mocks.activeCount }} mock{{ mocks.activeCount > 1 ? "s" : "" }} actif{{
        mocks.activeCount > 1 ? "s" : ""
      }}
    </button>
    <div
      v-if="open"
      :id="panelId"
      class="mocks-status__panel"
      role="region"
      aria-label="Mocks en cours"
    >
      <p class="mocks-status__title">Mocks en cours</p>
      <ul class="mocks-status__list">
        <li
          v-for="mock in mocks.running"
          :key="`${mock.project}:${mock.name}`"
          class="mocks-status__item"
        >
          <span class="mocks-status__dot" aria-hidden="true" />
          <button type="button" class="mocks-status__name" @click="guard(() => journal(mock))">
            {{ mock.name }}
          </button>
          <code class="mocks-status__host">{{ host(mock) }}</code>
          <span class="mocks-status__calls"
            >{{ mock.calls }} appel{{ mock.calls > 1 ? "s" : "" }}</span
          >
          <button
            type="button"
            class="mocks-status__stop"
            :aria-label="`Arrêter le mock ${mock.name}`"
            :title="`Arrêter le mock ${mock.name}`"
            @click="guard(() => mocks.stop(mock.project, mock.name))"
          >
            ■
          </button>
        </li>
      </ul>
      <div class="mocks-status__actions">
        <BaseButton variant="link" @click="guard(() => mocks.stopAll())">Tout arrêter</BaseButton>
        <BaseButton
          variant="link"
          @click="guard(() => (mocks.running[0] ? journal(mocks.running[0]) : undefined))"
          >Voir le journal</BaseButton
        >
      </div>
      <p class="mocks-status__note">Les mocks s'arrêtent à la fermeture d'Arnod.</p>
    </div>
  </div>
</template>

<style scoped>
.mocks-status {
  position: relative;
}

.mocks-status__toggle {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  min-height: 1.5rem;
  padding: 0 0.5rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-link);
  background: transparent;
  cursor: pointer;
}

.mocks-status__toggle:hover,
.mocks-status__toggle[aria-expanded="true"] {
  background: var(--color-chip);
}

.mocks-status__dot {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--radius-pill);
  background-color: var(--color-success);
}

.mocks-status__panel {
  position: absolute;
  right: 0;
  bottom: calc(100% + 0.375rem);
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  width: 22rem;
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  font-size: var(--text-body);
  color: var(--color-text);
  background-color: var(--color-surface);
  box-shadow: var(--shadow-popover);
}

.mocks-status__title {
  margin: 0;
  font: 600 var(--text-caption) var(--font-mono);
  text-transform: uppercase;
  color: var(--color-muted);
}

.mocks-status__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.mocks-status__item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--control-md);
}

.mocks-status__name {
  padding: 0;
  border: 0;
  font: inherit;
  font-weight: 600;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.mocks-status__host {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.mocks-status__calls {
  margin-left: auto;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.mocks-status__stop {
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  color: var(--color-danger);
  background: none;
  cursor: pointer;
}

.mocks-status__stop:hover {
  background: var(--color-danger-soft);
}

.mocks-status__toggle:focus-visible,
.mocks-status__name:focus-visible,
.mocks-status__stop:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.mocks-status__actions {
  display: flex;
  gap: 0.75rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--color-border);
}

.mocks-status__note {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
