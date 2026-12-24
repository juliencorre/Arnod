<script setup lang="ts">
/**
 * Exécution en cours d'une campagne (6.3-f), chaque test comparé à l'exécution précédente. Un test
 * arrêté sur une étape manuelle (4.6-c) est en tête, avec « Répondre » ; les autres continuent.
 */
import BaseButton from "@/components/ui/BaseButton.vue";
import { liveMark, outcomeMark, type LiveRow } from "@/lib/campaigns";
import { useManualStore } from "@/stores/manual";

defineProps<{
  rows: readonly LiveRow[];
  runId: string;
  /** Numéro de cette exécution, puis de la précédente sur cet environnement. */
  number: number;
  previous: number | null;
}>();

const manual = useManualStore();
</script>

<template>
  <div class="page__card live">
    <table class="page__table" :aria-label="`Exécution E${number} en cours`">
      <thead>
        <tr>
          <th scope="col">Test</th>
          <th scope="col">Métier</th>
          <th v-if="previous !== null" scope="col" class="live__cell">E{{ previous }}</th>
          <th scope="col" class="live__cell">E{{ number }}</th>
          <th scope="col">Évolution</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(r, index) in rows"
          :key="r.path"
          :class="{ 'live__row--waiting': r.waiting !== null }"
        >
          <th scope="row">
            {{ r.name }}
            <span v-if="r.waiting" class="live__step">{{ r.waiting.step }}</span>
          </th>
          <td>
            <span v-if="r.version" class="page__chip">{{ r.version }}</span>
            <template v-else>—</template>
          </td>
          <td v-if="previous !== null" class="live__cell" :class="`live__cell--${r.previous}`">
            <span aria-hidden="true">{{ outcomeMark(r.previous).mark }}</span>
            <span class="visually-hidden">{{ outcomeMark(r.previous).text }}</span>
          </td>
          <td class="live__cell" :class="`live__cell--${r.now}`">
            <span aria-hidden="true">{{ liveMark(r.now).mark }}</span>
            <span class="visually-hidden">{{ liveMark(r.now).text }}</span>
          </td>
          <td>
            <span class="live__evolution">
              {{ r.evolution }}
              <BaseButton
                v-if="r.waiting"
                small
                :variant="index === 0 ? 'primary' : 'secondary'"
                :aria-label="`Répondre pour ${r.name}`"
                @click="manual.open(runId, r.waiting.index)"
                >Répondre</BaseButton
              >
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.live__row--waiting {
  background-color: var(--color-accent-soft);
}

.live__step {
  display: block;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.live .live__cell {
  width: 3rem;
  text-align: center;
}

td.live__cell {
  color: var(--color-muted);
}

td.live__cell--passed {
  color: var(--color-success);
}

td.live__cell--failed {
  color: var(--color-danger);
}

td.live__cell--running,
td.live__cell--waiting {
  color: var(--color-link);
}

.live__evolution {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.25rem 0.75rem;
}
</style>
