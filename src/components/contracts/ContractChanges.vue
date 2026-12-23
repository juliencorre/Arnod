<script setup lang="ts">
/**
 * Contrat comparé à sa version d'avant (docs/plan-contrat-une-page.md, CO9 ; 6.6-c) : une bande sous
 * la barre dit combien d'endpoints ont changé et combien de tests sont à revoir ; « Détail ▾ » la
 * déplie. Le cœur compare à l'enregistrement d'une nouvelle version (R8 du plan V8).
 */
import { computed, ref, useId } from "vue";

import { useGuard } from "@/composables/useGuard";
import { changeFlags } from "@/lib/endpoints";
import { comparisonText, endpointTests, testsText } from "@/lib/review";
import { vTitleIfCut } from "@/lib/truncate";
import { useReviewStore } from "@/stores/review";
import type { ContractComparison, ReviewCause } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  cause: ReviewCause;
  comparison: ContractComparison;
}>();

const review = useReviewStore();
const guard = useGuard();
const detailId = useId();
const open = ref(false);

const rows = computed(() =>
  props.comparison.endpoints.map((change) => ({
    ...change,
    flags: changeFlags(change),
    tests: endpointTests(props.cause, change.key),
  })),
);

function openReview(): void {
  guard(() => review.open(props.projectId));
}
</script>

<template>
  <section class="changes" :aria-label="`Comparaison à v${comparison.previous}`">
    <div class="changes__head">
      <p class="changes__summary">
        <strong>Comparée à v{{ comparison.previous }}</strong> · {{ comparisonText(comparison) }}
      </p>
      <button
        v-if="cause.tests.length > 0"
        type="button"
        class="changes__link"
        title="Ouvrir les tests à revoir"
        @click="openReview"
      >
        ⟲ {{ testsText(cause.tests.length) }} à revoir
      </button>
      <button
        v-if="rows.length > 0"
        type="button"
        class="changes__link"
        :aria-expanded="open"
        :aria-controls="detailId"
        @click="open = !open"
      >
        Détail <span aria-hidden="true">{{ open ? "▴" : "▾" }}</span>
      </button>
    </div>
    <ul v-if="open" :id="detailId" class="changes__rows">
      <li v-for="row in rows" :key="row.key" class="change">
        <span class="change__method" :class="`change__method--${row.method.toLowerCase()}`">{{
          row.method
        }}</span>
        <code v-title-if-cut class="change__path">{{ row.path }}</code>
        <span v-title-if-cut class="change__name">{{ row.summary ?? "" }}</span>
        <span class="change__what">
          <span
            v-for="flag in row.flags"
            :key="flag.label"
            class="change__flag"
            :class="`change__flag--${flag.tone}`"
            >{{ flag.label }}</span
          >
          <span v-for="detail in row.details" :key="detail" class="change__detail">{{
            detail
          }}</span>
        </span>
        <button
          v-if="row.tests > 0"
          type="button"
          class="changes__link"
          :title="`Ouvrir les tests à revoir : ${row.key}`"
          @click="openReview"
        >
          ⟲ {{ row.tests }} à revoir
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.changes {
  flex: none;
  container-type: inline-size;
  max-height: 40%;
  overflow: auto;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-bg);
}

.changes__head {
  display: flex;
  flex-wrap: wrap;
  gap: 0 1rem;
  align-items: center;
  min-height: 2.5rem;
  padding: 0 1.25rem;
}

.changes__summary {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
}

.changes__link {
  flex: none;
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  white-space: nowrap;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.changes__link:hover {
  text-decoration: underline;
}

.changes__link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

.changes__rows {
  margin: 0;
  padding: 0 0 0.375rem;
  list-style: none;
}

.change {
  display: grid;
  grid-template-columns: 2.75rem minmax(5rem, 1.1fr) minmax(5rem, 1.1fr) minmax(8rem, 2.2fr) 5.5rem;
  gap: 0.25rem 0.625rem;
  align-items: center;
  min-height: 2rem;
  padding: 0.125rem 1.25rem;
  border-top: 1px solid var(--color-chip);
}

.change > .changes__link {
  justify-self: end;
}

.change__method {
  font: 700 var(--text-caption) var(--font-mono);
}

.change__method--get {
  color: var(--color-success);
}

.change__method--post,
.change__method--put,
.change__method--patch {
  color: var(--color-link);
}

.change__method--delete {
  color: var(--color-danger);
}

.change__path,
.change__name {
  min-width: 0;
  overflow: hidden;
  font-size: var(--text-small);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.change__path {
  font-family: var(--font-mono);
}

.change__name {
  font-size: inherit;
  color: var(--color-muted);
}

.change__what {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.375rem;
  align-items: center;
  min-width: 0;
}

.change__flag {
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  white-space: nowrap;
  color: var(--color-muted);
  background: var(--color-chip);
}

.change__flag--breaking {
  font-weight: 600;
  color: var(--color-link);
  background: var(--color-accent-soft);
}

.change__flag--added {
  color: var(--color-family-calls-text);
  background: var(--color-family-calls-bg);
}

.change__detail {
  min-width: 0;
  font: var(--text-small) var(--font-mono);
  overflow-wrap: anywhere;
  color: var(--color-muted);
}

/* À l'étroit, ce qui change passe sous le chemin ; le nom reste dans la liste des endpoints. */
@container (max-width: 40rem) {
  .change {
    grid-template-columns: 2.75rem minmax(0, 1fr) auto;
    padding-block: 0.25rem;
  }

  .change__name {
    display: none;
  }

  .change__what {
    grid-row: 2;
    grid-column: 2 / -1;
  }
}
</style>
