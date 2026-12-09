<script setup lang="ts">
/**
 * Résultat d'une nature du catalogue essayée depuis l'accueil (V6 lot B, 2.1-a ter) : verdict
 * et résumé (« 3 lignes · 12 ms »), message et code d'un échec, lignes reçues en tableau.
 */
import { computed } from "vue";

import type { StepRunResult } from "@/types/ipc";

const props = defineProps<{ result: StepRunResult }>();

const shown = computed(() => props.result.table?.rows.length ?? 0);
const more = computed(() => {
  const table = props.result.table;
  if (!table) return null;
  if (table.total > shown.value) {
    return `${String(shown.value)} lignes montrées sur ${String(table.total)} (« Lignes au plus »).`;
  }
  return null;
});
</script>

<template>
  <section class="run" aria-label="Résultat de l'essai">
    <p class="run__head" role="status">
      <span :class="result.ok ? 'run__ok' : 'run__ko'" aria-hidden="true">{{
        result.ok ? "✓" : "✕"
      }}</span>
      <span class="run__verdict">{{ result.ok ? "Réussie" : "En échec" }}</span>
      <span class="run__summary">{{ result.ok ? result.summary : `${result.durationMs} ms` }}</span>
    </p>
    <p v-if="result.message" class="run__message">
      {{ result.message }}
      <span v-if="result.code" class="run__code">Code {{ result.code }}</span>
    </p>
    <div v-if="result.table" class="run__scroll">
      <table class="run__table">
        <thead>
          <tr>
            <th v-for="column in result.table.columns" :key="column" scope="col">{{ column }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in result.table.rows" :key="index">
            <td v-for="(cell, at) in row" :key="at" :class="{ run__null: cell === null }">
              {{ cell ?? "NULL" }}
            </td>
          </tr>
          <tr v-if="result.table.rows.length === 0">
            <td class="run__empty" :colspan="result.table.columns.length">Aucune ligne.</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="more" class="run__more">{{ more }}</p>
  </section>
</template>

<style scoped>
.run {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.run p {
  margin: 0;
}

.run__head {
  display: flex;
  gap: 0.375rem;
  align-items: baseline;
  font-size: var(--text-body);
}

.run__ok {
  color: var(--color-success);
}

.run__ko {
  color: var(--color-danger);
}

.run__verdict {
  font-weight: 600;
}

.run__summary,
.run__more {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.run__message {
  font-size: var(--text-body);
  color: var(--color-danger);
}

.run__code {
  margin-left: 0.375rem;
  font-family: var(--font-mono);
  font-size: var(--text-small);
  color: var(--color-muted);
}

.run__scroll {
  max-height: 18rem;
  overflow: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.run__table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-small);
}

.run__table th,
.run__table td {
  padding: 0.25rem 0.625rem;
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  white-space: nowrap;
}

.run__table th {
  position: sticky;
  top: 0;
  font-weight: 600;
  background-color: var(--color-sidebar);
}

.run__table td {
  font-family: var(--editor-font);
}

.run__null,
.run__empty {
  color: var(--color-muted);
}
</style>
