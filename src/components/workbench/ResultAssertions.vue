<script setup lang="ts">
/**
 * Assertions vérifiées, dans la fenêtre de la réponse (docs/plan-requete-allegee.md, RA12 ; étude des
 * parcours, E6) : chaque résultat marqué ✓ ou ✕ (jamais la couleur seule), avec sa cible, son
 * opérateur, sa valeur et, sur un échec, ce qu'on peut en faire. Il couvre aussi la conformité au
 * contrat lié, l'attente d'un message WebSocket et les `test()` des scripts : le résultat est complet
 * sans l'éditeur, où les assertions se modifient (`AssertionsEditor`).
 */
import { computed } from "vue";

import AssertionFailure from "@/components/workbench/AssertionFailure.vue";
import { checkText } from "@/lib/assertions";
import { useWorkbenchStore } from "@/stores/workbench";
import type { AssertionResult } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();

const workbench = useWorkbenchStore();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
/** Les assertions telles qu'envoyées : ce sont elles que la réponse a vérifiées. */
const request = computed(() => workbench.sentRequest(props.editorKey));
const rows = computed(() =>
  (editor.value?.outcome?.assertions ?? []).map((check) => ({
    check,
    text: checkText(check, request.value),
  })),
);

function mark(check: AssertionResult): string {
  if (check.ignored) return "–";
  return check.passed ? "✓" : "✕";
}
</script>

<template>
  <p v-if="rows.length === 0" class="checks__empty">
    Aucune assertion n'a été vérifiée : sans assertion, la requête réussit si le statut est
    inférieur à 400.
  </p>
  <ul v-else class="checks__list" aria-label="Résultat des assertions">
    <li
      v-for="{ check, text } in rows"
      :key="check.id"
      class="check"
      :class="check.ignored ? 'check--ignored' : check.passed ? 'check--ok' : 'check--ko'"
    >
      <span class="check__mark" aria-hidden="true">{{ mark(check) }}</span>
      <span class="visually-hidden">{{
        check.ignored ? "Ignorée :" : check.passed ? "Réussie :" : "En échec :"
      }}</span>
      <code class="check__target">{{ text.label }}</code>
      <span class="check__operator">{{ text.operator || text.note }}</span>
      <code class="check__value">{{ text.value }}</code>
      <AssertionFailure
        v-if="!check.passed && !check.ignored"
        class="check__detail"
        :editor-key="editorKey"
        :check="check"
        :name="text.label"
      />
      <span v-else-if="check.ignored" class="check__detail check__detail--muted"
        >ignorée pour ce résultat</span
      >
    </li>
  </ul>
</template>

<style scoped>
.checks__empty {
  margin: 0;
  color: var(--color-muted);
}

.checks__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Une ligne : marque, cible, opérateur, valeur ; le détail d'un échec dessous (4.2-b). */
.check {
  display: grid;
  grid-template-columns: 0.875rem minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.125rem 0.5rem;
  align-items: baseline;
  margin-inline: -0.5rem;
  padding: 0.4375rem 0.5rem;
  border-radius: var(--radius-md);
  font-size: var(--text-body);
}

.check--ko {
  background: var(--color-danger-soft);
}

.check__mark {
  font-weight: 700;
  text-align: center;
}

.check--ok .check__mark {
  color: var(--color-success);
}

.check--ko .check__mark {
  color: var(--color-danger);
}

.check--ignored {
  color: var(--color-muted);
}

.check__target,
.check__value {
  min-width: 0;
  overflow-wrap: anywhere;
  font-family: var(--font-mono);
}

.check__value {
  color: var(--color-code-string);
}

.check__operator {
  color: var(--color-muted);
}

.check__detail {
  grid-column: 2 / -1;
}

.check__detail--muted {
  font-size: var(--text-small);
}
</style>
