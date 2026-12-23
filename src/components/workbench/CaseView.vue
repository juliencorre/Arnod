<script setup lang="ts">
/**
 * Cas choisi d'un jeu de données (4.7-a), à la place de la réponse tant que les cas ne sont pas
 * envoyés : « Cas 4 sur 11 » et ses flèches, la requête du cas résolue par le cœur (`data_case`),
 * ses valeurs et les assertions qui seront vérifiées. Après l'envoi, la réponse du cas et la barre
 * des cas prennent la place (4.7-b, `CasesBar`).
 *
 * Dans l'onglet de la requête (`placement`), son « ⋯ » porte la place de la réponse, comme celui de
 * `ResultSide`.
 */
import { computed } from "vue";

import BaseMenu from "@/components/ui/BaseMenu.vue";
import FactsList from "@/components/ui/FactsList.vue";
import { operatorLabel, scalarText } from "@/lib/assertions";
import { DETACH, PLACE, placementItems } from "@/lib/resultTabs";
import { formatCombo } from "@/lib/shortcuts";
import { useDatasetsStore } from "@/stores/datasets";
import { useInterfaceStore } from "@/stores/interface";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{
  editorKey: string;
  /** Place de la réponse dans l'onglet ; absente quand elle a sa fenêtre. */
  placement?: "right" | "below";
}>();
const emit = defineEmits<{ place: []; detach: [] }>();

const workbench = useWorkbenchStore();
const datasets = useDatasetsStore();
const shortcuts = useInterfaceStore();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);

/** Cas remplis du jeu de données enregistré (une ligne vide n'est pas un cas). */
const caseCount = computed(
  () =>
    datasets.sets[props.editorKey]?.rows.filter((row) => row.some((cell) => cell.trim() !== ""))
      .length ?? 0,
);
const current = computed(() =>
  Math.min(Math.max(datasets.selected[props.editorKey] ?? 1, 1), Math.max(caseCount.value, 1)),
);
const preview = computed(() => datasets.previews[props.editorKey] ?? null);
const assertions = computed(() => editor.value?.draft?.assertions.filter((a) => a.enabled) ?? []);
const items = computed(() =>
  placementItems(props.placement, shortcuts.keysOf("togglePlacement").map(formatCombo)[0]),
);

function select(number: number): void {
  datasets.select(props.editorKey, number);
}

function onMore(id: string): void {
  if (id === PLACE) emit("place");
  else if (id === DETACH) emit("detach");
}
</script>

<template>
  <section class="case" aria-label="Cas choisi">
    <div class="case__bar">
      <p class="case__nav">
        <b>Cas {{ current }}</b> sur {{ caseCount }}
        <button
          type="button"
          class="case__arrow"
          aria-label="Cas précédent"
          :disabled="current <= 1"
          @click="select(current - 1)"
        >
          ‹
        </button>
        <button
          type="button"
          class="case__arrow"
          aria-label="Cas suivant"
          :disabled="current >= caseCount"
          @click="select(current + 1)"
        >
          ›
        </button>
      </p>
      <BaseMenu
        v-if="items.length > 0"
        :items="items"
        label="Place de la réponse"
        align="end"
        @select="onMore"
      >
        <template #trigger="{ attrs }">
          <button
            v-bind="attrs"
            type="button"
            class="case__more"
            aria-label="Place de la réponse"
            title="Place de la réponse"
          >
            ⋯
          </button>
        </template>
      </BaseMenu>
    </div>
    <div class="case__panel">
      <template v-if="preview">
        <h3 class="case__label">Requête du cas</h3>
        <code class="case__url"
          ><b>{{ preview.method }}</b> {{ preview.url }}</code
        >
        <h3 class="case__label">Valeurs du cas</h3>
        <FactsList class="case__values" :facts="preview.values" />
      </template>
      <template v-if="assertions.length > 0">
        <h3 class="case__label">Assertions</h3>
        <ul class="case__assertions">
          <li v-for="assertion in assertions" :key="assertion.id">
            <code>{{ assertion.target }}</code>
            {{ operatorLabel(assertion.operator) }} {{ scalarText(assertion.value) }}
          </li>
        </ul>
      </template>
      <p class="case__muted">
        Ces cas ne sont pas encore envoyés. « Envoyer » joue les {{ caseCount }} cas.
      </p>
    </div>
  </section>
</template>

<style scoped>
.case {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  font-size: var(--text-body);
}

/* La hauteur et le trait de la rangée d'onglets de la réponse, qu'elle remplace. */
.case__bar {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  min-height: 2.25rem;
  padding-bottom: 2px;
  border-bottom: 1px solid var(--color-border);
}

.case__nav {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  margin: 0;
  color: var(--color-muted);
}

.case__nav b {
  color: var(--color-text);
}

.case__arrow,
.case__more {
  display: inline-grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body-large);
  line-height: 1;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.case__more {
  width: var(--control-sm);
  height: var(--control-sm);
  color: var(--color-muted);
}

:is(.case__arrow:not(:disabled), .case__more):is(:hover, [aria-expanded="true"]) {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.case__arrow:disabled {
  color: var(--color-subtle);
  cursor: default;
}

:is(.case__arrow, .case__more):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.case__panel {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 0.375rem;
  min-height: 0;
  padding: 0.75rem 0 0.875rem;
  overflow: auto;
}

.case__label {
  margin: 0.5rem 0 0;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.case__label:first-child {
  margin-top: 0;
}

.case__url {
  font: var(--text-body) var(--font-mono);
  overflow-wrap: anywhere;
}

.case__assertions {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.case__assertions code {
  font-family: var(--font-mono);
}

.case__muted {
  margin: 0.5rem 0 0;
  color: var(--color-muted);
}
</style>
