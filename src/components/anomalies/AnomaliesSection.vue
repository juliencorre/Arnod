<script setup lang="ts">
/**
 * Section « Anomalies » d'un projet dans la barre latérale (6.4, V7 lot E1) : rangées comme les
 * anomalies elles-mêmes, produit → version → environnement, avec le nombre d'ouvertes. Un clic
 * ouvre le tableau (6.4-b) de la version ou de l'environnement ; « Toutes les anomalies » ouvre le
 * tableau entier. Dépliable comme toutes les sections (1.2-h) ; elle s'affiche dès la première
 * anomalie, ou depuis « Plus ».
 */
import { computed, onMounted, ref } from "vue";

import SectionHeading from "@/components/ui/SectionHeading.vue";
import { useGuard } from "@/composables/useGuard";
import { isOpen } from "@/lib/anomalies";
import { useAnomaliesStore } from "@/stores/anomalies";

const props = defineProps<{ projectId: string; projectName: string }>();

const anomalies = useAnomaliesStore();
const guard = useGuard();
const expanded = ref(true);
/** Versions dépliées sur leurs environnements. */
const unfolded = ref<Set<string>>(new Set());
const view = computed(() => anomalies.lists[props.projectId] ?? null);
const versions = computed(() =>
  (view.value?.products ?? []).flatMap((p) =>
    p.versions
      .filter((v) => v.open + v.closed > 0)
      .map((v) => ({ ...v, label: `${p.name} ${v.number}` })),
  ),
);
const openCount = computed(
  () => (view.value?.anomalies ?? []).filter((a) => isOpen(a.status)).length,
);

onMounted(() => {
  if (!(props.projectId in anomalies.lists)) guard(() => anomalies.load(props.projectId));
});

function toggle(version: string): void {
  const next = new Set(unfolded.value);
  if (next.has(version)) next.delete(version);
  else next.add(version);
  unfolded.value = next;
}

const plural = (n: number): string => `${String(n)} ${n > 1 ? "ouvertes" : "ouverte"}`;
</script>

<template>
  <section
    class="anoms"
    :class="{ 'band--open': expanded }"
    :aria-label="`Anomalies de ${projectName}`"
  >
    <SectionHeading
      icon="anomalies"
      title="Anomalies"
      :count="openCount"
      :expanded="expanded"
      @toggle="expanded = !expanded"
    />
    <ul v-if="expanded" class="anoms__list">
      <template v-for="v in versions" :key="v.id">
        <li class="anoms__item">
          <button
            v-if="v.environments.length > 0"
            type="button"
            class="anoms__chevron"
            :aria-expanded="unfolded.has(v.id)"
            :aria-label="`${unfolded.has(v.id) ? 'Replier' : 'Déplier'} ${v.label}`"
            @click="toggle(v.id)"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path :d="unfolded.has(v.id) ? 'M2 3.5 5 6.5 8 3.5' : 'M3.5 2 6.5 5 3.5 8'" />
            </svg>
          </button>
          <button
            type="button"
            class="anoms__row"
            :aria-label="`Anomalies de ${v.label}, ${plural(v.open)}`"
            @click="guard(() => anomalies.openList(projectId, v.id, null, true))"
            @dblclick="guard(() => anomalies.openList(projectId, v.id, null))"
          >
            <span class="anoms__name">{{ v.label }}</span>
            {{ " " }}
            <span class="anoms__count">{{ v.open }}</span>
          </button>
        </li>
        <template v-if="unfolded.has(v.id)">
          <li v-for="e in v.environments" :key="`${v.id}-${e.name}`">
            <button
              type="button"
              class="anoms__row anoms__row--env"
              :aria-label="`Anomalies de ${v.label} sur ${e.name}, ${plural(e.open)}`"
              @click="guard(() => anomalies.openList(projectId, v.id, e.name, true))"
              @dblclick="guard(() => anomalies.openList(projectId, v.id, e.name))"
            >
              <span class="anoms__name">{{ e.name }}</span>
              {{ " " }}
              <span class="anoms__count">{{ e.open }}</span>
            </button>
          </li>
        </template>
      </template>
      <li>
        <button
          type="button"
          class="anoms__row anoms__row--all"
          @click="guard(() => anomalies.openList(projectId, null, null, true))"
          @dblclick="guard(() => anomalies.openList(projectId, null, null))"
        >
          <span class="anoms__name">Toutes les anomalies</span>
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.anoms__chevron path {
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.anoms__chevron:hover {
  background: var(--tree-hover);
}

/* 1.2-h : contenu de la bande, trait sous l'icône de la section ; 2 px entre deux lignes. */
.anoms__list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.anoms__list::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: calc(var(--tree-pad) + var(--tree-indent) + 0.5rem);
  width: 1px;
  background-color: var(--tree-line);
  pointer-events: none;
}

.anoms__item {
  position: relative;
}

.anoms__chevron {
  position: absolute;
  top: 0.125rem;
  left: calc(var(--tree-pad) + var(--tree-indent) * 2);
  z-index: 1;
  display: grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  margin-left: calc((var(--tree-lead) - 1.5rem) / 2);
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.anoms__row {
  display: flex;
  align-items: center;
  gap: var(--tree-gap);
  width: 100%;
  min-height: var(--control-sm);
  padding: 0 var(--tree-pad) 0
    calc(var(--tree-pad) + var(--tree-indent) * 2 + var(--tree-lead) + var(--tree-gap));
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.anoms__row--env {
  padding-left: calc(var(--tree-pad) + var(--tree-indent) * 3 + var(--tree-lead) + var(--tree-gap));
}

.anoms__row--all {
  color: var(--color-link);
}

.anoms__row:hover {
  background: var(--tree-hover);
}

.anoms__row:focus-visible,
.anoms__chevron:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.anoms__name {
  overflow: hidden;
  flex: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.anoms__count {
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
