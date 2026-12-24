<script setup lang="ts">
/**
 * Tests d'une campagne, à gauche de sa page (docs/plan-recette-courte.md, RE4, RE7 ; 6.3-c, 6.3-f) :
 * la suite des exécutions, puis une ligne par test, ses derniers résultats et leur évolution. Les tests
 * stables se replient ; pendant une exécution, toutes les lignes restent, à leur place.
 *
 * ↑ ↓, Début et Fin passent d'une ligne à l'autre. Affichage seulement : `lib/campaignPage` donne les
 * lignes.
 */
import { computed, ref, useTemplateRef, watch } from "vue";

import { useRowKeys } from "@/composables/useRowKeys";
import { EXECUTIONS, stableLine, type CampaignRow, type ExecutionsHead } from "@/lib/campaignPage";
import { vTitleIfCut } from "@/lib/truncate";

const props = defineProps<{
  /** Nom de la liste, pour un lecteur d'écran. */
  label: string;
  /** Première ligne : la suite des exécutions. */
  head: ExecutionsHead;
  rows: readonly CampaignRow[];
  /** Ligne montrée à droite. */
  shown: string | null;
  /** Une exécution est en cours : rien ne se replie. */
  live: boolean;
}>();
const emit = defineEmits<{ choose: [id: string] }>();

// --- Lignes affichées --------------------------------------------------------------------------

interface Part {
  id: "first" | "stable";
  label: string;
  rows: readonly CampaignRow[];
}

const unfolded = ref(false);
const toggle = computed(() => (props.live ? "" : stableLine(props.rows, unfolded.value)));
const parts = computed<Part[]>(() => {
  if (toggle.value === "") return [{ id: "first", label: props.label, rows: props.rows }];
  const stable = props.rows.filter((row) => row.group === "stable");
  return [
    { id: "first", label: props.label, rows: props.rows.filter((r) => r.group !== "stable") },
    { id: "stable", label: `${props.label}, stables`, rows: unfolded.value ? stable : [] },
  ];
});

// Un test stable choisi hors de la liste se montre.
watch(
  () => props.shown,
  (id) => {
    if (props.rows.some((row) => row.id === id && row.group === "stable")) unfolded.value = true;
  },
  { immediate: true },
);

/** Numéros des exécutions, au-dessus de leurs marques. */
const numbers = computed(() => props.rows[0]?.marks.map((mark) => mark.number) ?? []);

// --- Clavier -----------------------------------------------------------------------------------

const list = useTemplateRef<HTMLElement>("list");
const ids = computed(() => [
  EXECUTIONS,
  ...parts.value.flatMap((part) => part.rows.map((row) => row.id)),
]);
const { stop, onKeydown, focusShown } = useRowKeys({
  list: () => list.value,
  ids: () => ids.value,
  shown: () => props.shown,
  choose: (id) => {
    emit("choose", id);
  },
});

defineExpose({ focusShown });
</script>

<template>
  <div ref="list" class="tests">
    <button
      type="button"
      class="tests__row"
      :class="{ 'tests__row--shown': shown === EXECUTIONS }"
      :data-item="EXECUTIONS"
      :tabindex="stop === EXECUTIONS ? 0 : -1"
      :aria-current="shown === EXECUTIONS ? 'true' : undefined"
      @click="emit('choose', EXECUTIONS)"
      @keydown="onKeydown($event, EXECUTIONS)"
    >
      <span class="tests__line">
        <span class="tests__name">{{ head.title }}</span>
        {{ " " }}
        <span class="tests__marks" aria-hidden="true">
          <span v-for="number in numbers" :key="number" class="tests__mark tests__number"
            >E{{ number }}</span
          >
        </span>
      </span>
      {{ " " }}
      <span v-if="head.line" class="tests__line tests__under">
        <span v-if="head.mark" class="tests__tone--running" aria-hidden="true">{{
          head.mark
        }}</span>
        {{ " " }}
        <span>{{ head.line }}</span>
      </span>
    </button>

    <template v-for="part in parts" :key="part.id">
      <p v-if="part.id === 'stable'" class="tests__stable">
        <button type="button" class="link" :aria-expanded="unfolded" @click="unfolded = !unfolded">
          {{ toggle }}
        </button>
      </p>
      <ol v-if="part.rows.length > 0" class="tests__rows" :aria-label="part.label">
        <li v-for="row in part.rows" :key="row.id">
          <button
            type="button"
            class="tests__row"
            :class="{ 'tests__row--shown': shown === row.id }"
            :data-item="row.id"
            :tabindex="stop === row.id ? 0 : -1"
            :aria-current="shown === row.id ? 'true' : undefined"
            @click="emit('choose', row.id)"
            @keydown="onKeydown($event, row.id)"
          >
            <span class="tests__line">
              <span v-title-if-cut class="tests__name">{{ row.name }}</span>
              {{ " " }}
              <span class="tests__marks">
                <span
                  v-for="mark in row.marks"
                  :key="mark.number"
                  class="tests__mark"
                  :class="`tests__tone--${mark.tone}`"
                >
                  <span aria-hidden="true">{{ mark.mark }}</span>
                  <span class="visually-hidden">{{
                    ` E${String(mark.number)} : ${mark.text}, `
                  }}</span>
                </span>
              </span>
            </span>
            {{ " " }}
            <span class="tests__line tests__under">
              <span v-if="row.line" :class="`tests__tone--${row.tone}`">{{ row.line }}</span>
              {{ " " }}
              <span v-if="row.version" class="page__chip">{{ row.version }}</span>
            </span>
          </button>
        </li>
      </ol>
    </template>
  </div>
</template>

<style scoped>
.tests__rows {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0.125rem 0 0;
  padding: 0;
  list-style: none;
}

.tests__row {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  width: 100%;
  min-height: var(--control-md);
  padding: 0.375rem 0.625rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.tests__row:hover {
  background-color: var(--color-bg);
}

.tests__row--shown,
.tests__row--shown:hover {
  background-color: var(--color-accent-soft);
}

.tests__row:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.tests__line {
  display: flex;
  gap: 0.375rem;
  align-items: baseline;
  min-width: 0;
}

/* Une ligne sans rien à dire garde sa hauteur : les autres ne bougent pas pendant l'exécution. */
.tests__under {
  min-height: 1.25rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.tests__name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tests__marks {
  display: flex;
  flex: none;
}

.tests__mark {
  width: 1.5rem;
  text-align: center;
}

.tests__number {
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.tests__tone--success {
  color: var(--color-success);
}

.tests__tone--danger {
  color: var(--color-danger);
}

.tests__tone--muted {
  color: var(--color-muted);
}

.tests__tone--running {
  color: var(--color-link);
}

.tests__stable {
  margin: 0.125rem 0 0;
  padding: 0.375rem 0.625rem;
}
</style>
