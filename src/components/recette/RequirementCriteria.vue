<script setup lang="ts">
/**
 * Critères d'acceptation d'une exigence et leurs tests (6.2-a, 6.2-b) : celui qu'aucun test ne couvre
 * ressort, avec « + Créer un test ». « Voir l'ancienne version » montre, barré, le texte d'avant (6.6-a).
 */
import { computed, useId } from "vue";

import { testsText } from "@/lib/review";
import type { CriterionCoverage, Requirement } from "@/types/ipc";

const props = defineProps<{
  criteria: readonly CriterionCoverage[];
  /** L'exigence avant sa modification, si on la montre. */
  previous: Requirement | null;
  level: "h3" | "h4";
}>();
const emit = defineEmits<{ newTest: [criterion: string] }>();

const titleId = useId();
const covered = computed(() => props.criteria.filter((c) => c.tests > 0).length);

/** Texte d'avant d'un critère, s'il a changé. */
function before(criterion: CriterionCoverage): string | null {
  const text = props.previous?.criteria.find((c) => c.id === criterion.id)?.text;
  return text === undefined || text === criterion.text ? null : text;
}
</script>

<template>
  <section class="req__section" :aria-labelledby="titleId">
    <component :is="level" :id="titleId" class="page__part">
      Critères d'acceptation
      <span v-if="criteria.length > 0" class="page__count">
        {{ covered }} sur {{ criteria.length }} couverts
      </span>
    </component>
    <ul v-if="criteria.length > 0" class="page__card req__criteria">
      <li
        v-for="c in criteria"
        :key="c.id"
        class="req__criterion"
        :class="{ 'req__criterion--uncovered': c.tests === 0 }"
      >
        <span class="page__chip req__cid">{{ c.id }}</span>
        {{ " " }}
        <span class="req__rule">
          <del v-if="before(c) !== null" class="req__old">{{ before(c) }}</del>
          {{ c.text }}
        </span>
        {{ " " }}
        <span class="req__tests">{{ c.tests === 0 ? "Aucun test" : testsText(c.tests) }}</span>
        {{ " " }}
        <button
          type="button"
          class="link req__add"
          :aria-label="c.tests === 0 ? `+ Créer un test pour ${c.id}` : `+ Test pour ${c.id}`"
          @click="emit('newTest', c.id)"
        >
          {{ c.tests === 0 ? "+ Créer un test" : "+ Test" }}
        </button>
      </li>
    </ul>
    <p v-else class="page__muted">Aucun critère : un test couvre alors l'exigence entière.</p>
  </section>
</template>

<style scoped>
.req__section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.req__criteria {
  margin: 0;
  padding: 0;
  list-style: none;
}

.req__criterion {
  display: flex;
  gap: 0.625rem;
  align-items: baseline;
  padding: 0.5rem 0.75rem;
}

.req__criterion + .req__criterion {
  border-top: 1px solid var(--color-border);
}

.req__criterion--uncovered {
  background-color: var(--color-danger-soft);
}

.req__cid {
  flex: none;
  margin: 0;
  font-weight: 600;
}

.req__rule {
  flex: 1;
  min-width: 0;
}

.req__old {
  margin-right: 0.375rem;
  color: var(--color-muted);
}

.req__tests {
  flex: none;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.req__criterion--uncovered .req__tests {
  font-weight: 600;
  color: var(--color-danger);
}

.req__add {
  flex: none;
  font-size: var(--text-small);
  white-space: nowrap;
}
</style>
