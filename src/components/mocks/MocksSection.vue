<script setup lang="ts">
/**
 * Section « Mocks » d'un projet dans la barre latérale (3.5, lot D) : chaque mock, avec un point
 * vert et son port quand il tourne ; un clic ouvre son onglet (3.5-b), « + » la fenêtre
 * « Nouveau mock » (3.5-a). Elle s'affiche dès le premier mock, ou depuis « Plus » (R21).
 */
import { computed, onMounted, ref } from "vue";

import SectionHeading from "@/components/ui/SectionHeading.vue";
import { useGuard } from "@/composables/useGuard";
import { useMocksStore } from "@/stores/mocks";
import type { MockView } from "@/types/ipc";

const props = defineProps<{ projectId: string; projectName: string }>();

const mocks = useMocksStore();
const guard = useGuard();
const expanded = ref(true);
const list = computed(() => mocks.list(props.projectId));
const active = computed(() => list.value.filter((m) => m.running).length);

onMounted(() => {
  if (!(props.projectId in mocks.lists)) guard(() => mocks.load(props.projectId));
});

function label(mock: MockView): string {
  return mock.running ? `${mock.name} :${String(mock.spec.port)}, en cours` : mock.name;
}
</script>

<template>
  <section
    class="mocks"
    :class="{ 'band--open': expanded }"
    :aria-label="`Mocks de ${projectName}`"
  >
    <SectionHeading
      icon="mocks"
      title="Mocks"
      :count="active > 0 ? active : list.length"
      :expanded="expanded"
      @toggle="expanded = !expanded"
    >
      <button
        type="button"
        class="mocks__tool"
        aria-haspopup="dialog"
        :aria-label="`Nouveau mock dans ${projectName}`"
        :title="`Nouveau mock dans ${projectName}`"
        @click="mocks.openDialog(projectId)"
      >
        <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M6 2.5v7M2.5 6h7" />
        </svg>
      </button>
    </SectionHeading>
    <ul v-if="expanded" class="mocks__list">
      <li v-for="mock in list" :key="mock.name">
        <button
          type="button"
          class="mocks__row"
          :aria-label="label(mock)"
          @click="guard(() => mocks.open(projectId, mock.name, true))"
          @dblclick="guard(() => mocks.open(projectId, mock.name))"
        >
          <span class="mocks__lead" aria-hidden="true">
            <span class="mocks__dot" :class="{ 'mocks__dot--on': mock.running }" />
          </span>
          <span class="mocks__name">{{ mock.name }}</span>
          {{ " " }}
          <span v-if="mock.running" class="mocks__port">:{{ mock.spec.port }}</span>
        </button>
      </li>
      <li v-if="list.length === 0">
        <button type="button" class="mocks__add" @click="mocks.openDialog(projectId)">
          + Nouveau mock
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.mocks__tool {
  display: grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.mocks__tool path {
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
}

.mocks__tool:hover {
  background: var(--tree-hover);
}

/* 1.2-h : contenu de la bande, trait sous l'icône de la section ; 2 px entre deux lignes. */
.mocks__list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mocks__list::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: calc(var(--tree-pad) + var(--tree-indent) + 0.5rem);
  width: 1px;
  background-color: var(--tree-line);
  pointer-events: none;
}

.mocks__row,
.mocks__add {
  display: flex;
  align-items: center;
  gap: var(--tree-gap);
  width: 100%;
  min-height: var(--control-sm);
  padding: 0 var(--tree-pad) 0 calc(var(--tree-pad) + var(--tree-indent) * 2);
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.mocks__add {
  padding-left: calc(var(--tree-pad) + var(--tree-indent) * 2 + var(--tree-lead) + var(--tree-gap));
  color: var(--color-link);
}

.mocks__row:hover,
.mocks__add:hover {
  background: var(--tree-hover);
}

.mocks__row:focus-visible,
.mocks__add:focus-visible,
.mocks__tool:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.mocks__lead {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--tree-lead);
}

.mocks__dot {
  width: 0.5rem;
  height: 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
}

.mocks__dot--on {
  border-color: var(--color-success);
  background-color: var(--color-success);
}

.mocks__name {
  overflow: hidden;
  flex: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mocks__port {
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}
</style>
