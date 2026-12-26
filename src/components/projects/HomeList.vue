<script setup lang="ts">
/**
 * Liste de l'accueil d'un projet (docs/plan-accueil-du-projet.md, PA5, PA6 ; 1.2-d ter, d quinquies) :
 * « À corriger », « Récents » ou « Accès rapide ». Une ligne s'ouvre d'un clic ; ▶, au survol ou au
 * focus, relance un test déjà joué. Au-delà de cinq lignes, « Voir les N autres ».
 */
import { computed, ref, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import SectionIcon from "@/components/ui/SectionIcon.vue";
import { formatAgo } from "@/lib/format";
import { type HomeRow, SHOWN } from "@/lib/home";
import { vTitleIfCut } from "@/lib/truncate";

const props = defineProps<{
  title: string;
  rows: HomeRow[];
  /** Niveau du titre, sous celui de la page. */
  level: "h2" | "h3";
  /** Heure de l'affichage, pour « il y a 6 min ». */
  now: number;
  /** Faux pendant une exécution : l'accueil n'en lance qu'une à la fois. */
  runnable: boolean;
}>();
const emit = defineEmits<{ open: [path: string]; run: [path: string] }>();
defineSlots<{ actions?(): unknown }>();

const titleId = useId();
const listId = useId();
const all = ref(false);
const shown = computed(() => (all.value ? props.rows : props.rows.slice(0, SHOWN)));
const others = computed(() => props.rows.length - SHOWN);
const more = computed(() => {
  if (all.value) return "Voir moins";
  return others.value === 1 ? "Voir l'autre" : `Voir les ${String(others.value)} autres`;
});

/** Le résultat en mots, pour les lecteurs d'écran : jamais la marque seule. */
function result(row: HomeRow): string {
  if (row.progress === "running") return "en cours";
  return row.passed === null ? "" : row.passed ? "réussi" : "en échec";
}

function when(row: HomeRow): string {
  if (row.progress !== null) return row.progress === "running" ? "en cours" : "à venir";
  return row.at === null ? "" : formatAgo(row.at, props.now);
}
</script>

<template>
  <section class="home-list" :aria-labelledby="titleId">
    <div class="home-list__head">
      <component :is="level" :id="titleId" class="home-list__title">{{ title }}</component>
      <slot name="actions" />
    </div>
    <ul :id="listId" class="home-list__rows">
      <li v-for="row in shown" :key="row.path" class="home-list__item" :data-home-row="row.path">
        <button type="button" class="home-list__open" @click="emit('open', row.path)">
          <SectionIcon v-if="row.icon" :name="row.icon" class="home-list__icon" />
          <span
            v-else
            class="home-list__mark"
            :class="
              row.progress === 'running'
                ? 'home-list__mark--running'
                : row.passed
                  ? 'home-list__mark--ok'
                  : 'home-list__mark--ko'
            "
            aria-hidden="true"
            >{{ row.progress === "running" ? "◐" : row.passed ? "✓" : "✕" }}</span
          >
          <span v-title-if-cut class="home-list__name">{{ row.name }}</span>
          <span v-if="result(row)" class="visually-hidden">, {{ result(row) }},</span>
          <span v-title-if-cut class="home-list__detail">{{ row.detail }}</span>
          <span class="home-list__when">{{ when(row) }}</span>
        </button>
        <button
          v-if="runnable && row.passed !== null"
          type="button"
          class="home-list__run"
          :aria-label="`Relancer « ${row.name} »`"
          :title="`Relancer « ${row.name} »`"
          @click="emit('run', row.path)"
        >
          <span aria-hidden="true">▶</span>
        </button>
      </li>
    </ul>
    <BaseButton
      v-if="others > 0"
      variant="link"
      class="home-list__others"
      :aria-expanded="all"
      :aria-controls="listId"
      @click="all = !all"
      >{{ more }}</BaseButton
    >
  </section>
</template>

<style scoped>
.home-list {
  --home-when: 5.5rem;

  container-type: inline-size;
}

.home-list__head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: var(--control-sm);
  margin-bottom: 0.375rem;
}

.home-list__title {
  flex: 1;
  margin: 0;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.home-list__rows {
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  list-style: none;
  background: var(--color-surface);
}

.home-list__item {
  position: relative;
}

.home-list__item + .home-list__item {
  border-top: 1px solid var(--color-border);
}

/* Le nom d'abord, puis la raison ; la place de ▶ est réservée devant la date. */
.home-list__open {
  display: grid;
  grid-template-columns: 1rem minmax(0, 1.1fr) minmax(0, 1.7fr) 1.5rem var(--home-when);
  align-items: center;
  gap: 0.75rem;
  box-sizing: border-box;
  width: 100%;
  min-height: var(--control-lg);
  padding: 0.375rem 0.875rem;
  border: 0;
  font: inherit;
  color: var(--color-muted);
  text-align: left;
  background: none;
  cursor: pointer;
}

.home-list__item:hover .home-list__open {
  background: var(--color-bg);
}

.home-list__open:active {
  background: var(--color-accent-soft);
}

.home-list__open:focus-visible {
  outline-offset: -2px;
}

.home-list__mark {
  font-size: var(--text-small);
  font-weight: 600;
  text-align: center;
}

.home-list__mark--ok {
  color: var(--color-success);
}

.home-list__mark--ko {
  color: var(--color-danger);
}

.home-list__mark--running {
  color: var(--color-link);
}

.home-list__name,
.home-list__detail {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.home-list__name {
  font-weight: 600;
  color: var(--color-text);
}

.home-list__when {
  grid-column: -2;
  font-size: var(--text-small);
  text-align: right;
  white-space: nowrap;
}

.home-list__run {
  position: absolute;
  top: 50%;
  right: calc(0.875rem + var(--home-when) + 0.75rem);
  display: grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  margin-top: -0.75rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-small);
  color: var(--color-link);
  background: none;
  cursor: pointer;
  opacity: 0;
}

.home-list__item:hover .home-list__run,
.home-list__item:focus-within .home-list__run {
  opacity: 1;
}

.home-list__run:hover {
  background: var(--color-accent-soft);
}

.home-list__others {
  margin-top: 0.25rem;
}

/* Zone étroite : la raison passe sous le nom, ▶ sous la date. */
@container (width < 34rem) {
  .home-list__open {
    grid-template-columns: 1rem minmax(0, 1fr) auto;
    row-gap: 0.125rem;
  }

  .home-list__detail {
    grid-row: 2;
    grid-column: 2 / -1;
  }

  .home-list__open:has(+ .home-list__run) .home-list__detail {
    margin-right: 1.75rem;
  }

  .home-list__run {
    top: auto;
    right: 0.625rem;
    bottom: 0.1875rem;
    margin-top: 0;
  }
}
</style>
