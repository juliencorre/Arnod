<script setup lang="ts">
/**
 * Enchaînement d'une étape (docs/plan-test-une-page.md, PT6 ; 4.3-a, 4.3-b quater, 4.3-c) : l'étape
 * où aller ensuite, « Si oui » et « Sinon » pour une condition, et « Si cette étape échoue ». Pour
 * une requête (`inputs`), une section de l'envoi, qui dit d'abord d'où viennent ses valeurs et
 * lesquelles sont disponibles à ce point ; pour une autre nature, la fin de sa définition. Les
 * modifications vont au brouillon du schéma, qui s'enregistre seul.
 */
import { computed, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { following, stepName } from "@/lib/flow";
import { useFlowsStore } from "@/stores/flows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { FlowStep, OnFailure } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  /** Chemin du test. */
  path: string;
  /** Identifiant de l'étape. */
  step: string;
  /** Entrées et données disponibles, pour une requête. */
  inputs?: boolean;
}>();

const flows = useFlowsStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const uid = useId();

const flow = computed(() => flows.draft(props.projectId, props.path));
const view = computed(() => workbench.tests[flows.key(props.projectId, props.path)] ?? null);
const requests = computed(() => view.value?.steps ?? []);
const index = computed(() => flow.value?.steps.findIndex((s) => s.id === props.step) ?? -1);
const current = computed<FlowStep | null>(() => flow.value?.steps[index.value] ?? null);
const info = computed(() => view.value?.info.find((i) => i.id === props.step) ?? null);

/** « 3 · Lire la commande ». */
function numbered(step: FlowStep, at: number): string {
  return `${String(at + 1)} · ${stepName(step, requests.value)}`;
}

/** D'où vient une valeur : l'étape qui la donne, ou l'environnement. */
function origin(from: string | null): string {
  const steps = flow.value?.steps ?? [];
  const at = steps.findIndex((s) => s.id === from);
  const step = steps[at];
  if (step) return `donnée par l'étape ${numbered(step, at)}`;
  const environment = workbench.activeEnvironment(props.projectId);
  return environment === null ? "environnement" : `environnement ${environment}`;
}

/** Cibles possibles d'un renvoi : les autres étapes, puis les fins. */
const targets = computed(() => [
  ...(flow.value?.steps ?? [])
    .map((step, at) => ({ id: step.id, label: numbered(step, at) }))
    .filter((target) => target.id !== props.step),
  { id: "end", label: "Fin, test réussi" },
  { id: "fail", label: "Fin en échec" },
]);

/** Remplace l'étape dans le brouillon. */
function update(change: (step: FlowStep) => void): void {
  if (!current.value) return;
  const copy = JSON.parse(JSON.stringify(current.value)) as FlowStep;
  change(copy);
  flows.setStep(props.projectId, props.path, copy);
}

const next = computed({
  get: () => (flow.value ? following(flow.value, index.value) : "end"),
  set: (value: string) => {
    update((s) => {
      s.next = value;
    });
  },
});

const otherwise = computed({
  get: () =>
    current.value?.kind === "condition" ? (current.value.otherwise ?? next.value) : next.value,
  set: (value: string) => {
    update((s) => {
      if (s.kind === "condition") s.otherwise = value;
    });
  },
});

const onFailure = computed({
  get: () => current.value?.onFailure ?? "",
  set: (value: OnFailure | "") => {
    update((s) => {
      if (value === "") delete s.onFailure;
      else s.onFailure = value;
    });
  },
});

/** Le réglage du test, écrit avec ce qu'il fait. */
const inherited = computed(
  () => `Réglage du test : ${flow.value?.onFailure === "continue" ? "continuer" : "arrêter"}`,
);
</script>

<template>
  <div v-if="current" class="links">
    <template v-if="inputs">
      <section v-if="info?.inputs.length" class="links__block">
        <h3 class="links__title">Entrées</h3>
        <ul class="links__list">
          <li v-for="input in info.inputs" :key="input.name" class="links__item">
            <code class="links__name">{{ input.name }}</code>
            <span class="links__from">{{ origin(input.from) }}</span>
            <code class="links__source">{{ input.source }}</code>
          </li>
        </ul>
      </section>
      <section class="links__block">
        <h3 class="links__title">Données disponibles à cette étape</h3>
        <ul v-if="info?.available.length" class="links__list">
          <li v-for="given in info.available" :key="given.name" class="links__item">
            <code class="links__name">{{ given.name }}</code>
            <span class="links__from">{{ origin(given.from) }}</span>
            <BaseButton
              variant="link"
              :aria-label="`Utiliser ${given.name}`"
              @click="guard(() => flows.copyVariable(given.name))"
              >Utiliser</BaseButton
            >
          </li>
        </ul>
        <p v-else class="links__none">Aucune valeur extraite avant cette étape.</p>
      </section>
    </template>

    <section class="links__block">
      <h3 class="links__title">Enchaînement</h3>
      <template v-if="current.kind === 'condition'">
        <div class="links__row">
          <label :for="`${uid}-next`" class="links__label">Si oui, aller à</label>
          <select :id="`${uid}-next`" v-model="next" class="links__select">
            <option v-for="t in targets" :key="t.id" :value="t.id">{{ t.label }}</option>
          </select>
        </div>
        <div class="links__row">
          <label :for="`${uid}-otherwise`" class="links__label">Sinon, aller à</label>
          <select :id="`${uid}-otherwise`" v-model="otherwise" class="links__select">
            <option v-for="t in targets" :key="t.id" :value="t.id">{{ t.label }}</option>
          </select>
        </div>
      </template>
      <!-- Une boucle répète jusqu'à une étape, réglée dans sa définition. -->
      <div v-else-if="current.kind !== 'loop'" class="links__row">
        <label :for="`${uid}-next`" class="links__label">Ensuite, aller à</label>
        <select :id="`${uid}-next`" v-model="next" class="links__select">
          <option v-for="t in targets" :key="t.id" :value="t.id">{{ t.label }}</option>
        </select>
      </div>
      <!-- Une condition ne fait jamais échouer le test. -->
      <div v-if="current.kind !== 'condition'" class="links__row">
        <label :for="`${uid}-failure`" class="links__label">Si cette étape échoue</label>
        <select :id="`${uid}-failure`" v-model="onFailure" class="links__select">
          <option value="">{{ inherited }}</option>
          <option value="stop">Arrêter le test</option>
          <option value="continue">Continuer</option>
        </select>
      </div>
    </section>
  </div>
</template>

<style scoped>
.links,
.links__block {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.links {
  container-type: inline-size;
  gap: 1rem;
}

.links__block {
  gap: 0.375rem;
}

.links__title {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.links__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.links__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 0.5rem;
  min-height: var(--control-md);
  border-bottom: 1px solid var(--color-border);
}

.links__name {
  font: 600 var(--text-body) var(--font-mono);
  color: var(--color-link);
}

.links__from {
  flex: 1 1 10rem;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--color-muted);
}

.links__source {
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.links__none {
  margin: 0;
  color: var(--color-muted);
}

.links__row {
  display: grid;
  grid-template-columns: 10rem minmax(0, 1fr);
  gap: 0.25rem 0.5rem;
  align-items: center;
}

.links__label {
  color: var(--color-muted);
}

.links__select {
  min-width: 0;
}

@container (max-width: 24rem) {
  .links__row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
