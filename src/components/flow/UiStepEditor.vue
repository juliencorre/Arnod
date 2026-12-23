<script setup lang="ts">
/**
 * Définition d'une étape IHM (V6 lot C, 4.3-h) : le navigateur du poste, avec ou sans fenêtre,
 * puis les actions dans l'ordre (ouvrir, saisir, cliquer, vérifier, lire, attendre), une par ligne,
 * ajoutées, réordonnées, retirées, ou enregistrées dans le navigateur (lot D1, IH3). Le cœur joue
 * et enregistre ; ici, on ne fait qu'écrire le brouillon de l'étape.
 */
import { computed, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { useGuard } from "@/composables/useGuard";
import { mergeRecorded, recordingStart } from "@/lib/flow";
import { useStepsStore } from "@/stores/steps";
import { useToastStore } from "@/stores/toasts";
import type { FlowStep, UiAction, UiActionKind, UiBy, UiRecording } from "@/types/ipc";

type UiStep = Extract<FlowStep, { kind: "ui" }>;

const props = defineProps<{
  step: UiStep;
  /** Une exécution est montrée à côté, avec ses captures. */
  played: boolean;
}>();
const emit = defineEmits<{ change: [step: UiStep] }>();
const uid = useId();

const KINDS: { id: UiActionKind; label: string }[] = [
  { id: "open", label: "Ouvrir" },
  { id: "fill", label: "Saisir" },
  { id: "click", label: "Cliquer" },
  { id: "check", label: "Vérifier" },
  { id: "read", label: "Lire" },
  { id: "wait", label: "Attendre" },
];

const BY: { id: UiBy; label: string }[] = [
  { id: "text", label: "texte" },
  { id: "label", label: "champ" },
  { id: "css", label: "CSS" },
];

/** Ce que demande chaque nature : cible, valeur (et son libellé), variable. */
function needs(kind: UiActionKind): { target: boolean; value: string | null; variable: boolean } {
  switch (kind) {
    case "open":
      return { target: false, value: "Adresse", variable: false };
    case "fill":
      return { target: true, value: "Texte saisi", variable: false };
    case "check":
      return { target: true, value: "Texte attendu", variable: false };
    case "read":
      return { target: true, value: null, variable: true };
    case "click":
    case "wait":
      return { target: true, value: null, variable: false };
  }
}

function targetHint(action: UiAction): string {
  const by = action.by ?? "css";
  if (action.kind === "check") return "toute la page";
  if (by === "text") return "Payer";
  if (by === "label") return "Numéro de carte";
  return "#card";
}

function emitWith(change: (actions: UiAction[]) => void): void {
  const copy = JSON.parse(JSON.stringify(props.step)) as UiStep;
  change(copy.actions);
  emit("change", copy);
}

function setField(index: number, field: keyof UiAction, value: string): void {
  emitWith((actions) => {
    const action = actions[index];
    if (!action) return;
    if (field === "kind") {
      action.kind = value as UiActionKind;
      if (!needs(action.kind).variable) delete action.variable;
      if (needs(action.kind).value === null) delete action.value;
      if (!needs(action.kind).target) {
        delete action.target;
        delete action.by;
      }
    } else if (field === "by") {
      if (value === "css") delete action.by;
      else action.by = value as UiBy;
    } else if (field === "target") {
      if (value === "") delete action.target;
      else action.target = value;
    } else if (field === "value") {
      if (value === "") delete action.value;
      else action.value = value;
    } else if (field === "variable") {
      if (value === "") delete action.variable;
      else action.variable = value;
    }
  });
}

function add(): void {
  emitWith((actions) => {
    actions.push(actions.length === 0 ? { kind: "open" } : { kind: "click", by: "text" });
  });
}

function move(index: number, by: number): void {
  emitWith((actions) => {
    const [moved] = actions.splice(index, 1);
    if (moved) actions.splice(index + by, 0, moved);
  });
}

function remove(index: number): void {
  emitWith((actions) => {
    actions.splice(index, 1);
  });
}

const headless = computed({
  get: () => (props.step.headless ? "headless" : "window"),
  set: (value: string) => {
    const copy = JSON.parse(JSON.stringify(props.step)) as UiStep;
    copy.headless = value === "headless";
    emit("change", copy);
  },
});

const steps = useStepsStore();
const toasts = useToastStore();
const guard = useGuard();

/** Enregistrement de cette étape en cours ; un autre bloque le bouton. */
const recordingHere = computed(() => steps.recording?.stepId === props.step.id);
const recordingElsewhere = computed(() => steps.recording !== null && !recordingHere.value);
/** « 3 gestes » enregistrés jusqu'ici (l'ouverture de départ n'en est pas un). */
const gestures = computed(() => {
  const count = Math.max(0, (steps.recording?.live.actions.length ?? 1) - 1);
  return `${String(count)} geste${count > 1 ? "s" : ""}`;
});

async function record(): Promise<void> {
  const start = recordingStart(props.step.actions);
  if ("problem" in start) {
    toasts.show(start.problem, { tone: "error" });
    return;
  }
  await steps.startRecording(props.step.id, start.url);
}

function apply(result: UiRecording): void {
  const actions = mergeRecorded(props.step.actions, result.actions);
  const added = actions.length - props.step.actions.length;
  if (added > 0) {
    const copy = JSON.parse(JSON.stringify(props.step)) as UiStep;
    copy.actions = JSON.parse(JSON.stringify(actions)) as UiAction[];
    emit("change", copy);
  }
  const secrets = result.secrets.map((name) => `{{${name}}}`).join(", ");
  const text =
    added === 0
      ? "Aucun geste enregistré."
      : `${String(added)} action${added > 1 ? "s ajoutées" : " ajoutée"} à l'étape.`;
  toasts.show(
    secrets === ""
      ? text
      : `${text} Déclarez la variable secrète ${secrets} dans l'environnement : sa valeur n'a pas été lue.`,
  );
}

async function stop(): Promise<void> {
  apply(await steps.stopRecording());
}

// Fenêtre du navigateur fermée : l'enregistrement s'arrête de lui-même.
watch(
  () => (recordingHere.value ? steps.recording?.live.closed : false),
  (closed) => {
    if (closed) guard(stop);
  },
);
</script>

<template>
  <div class="ui-step">
    <div class="ui-step__setting">
      <label :for="`${uid}-browser`" class="ui-step__label">Navigateur</label>
      <select :id="`${uid}-browser`" v-model="headless" class="ui-step__select">
        <option value="headless">Navigateur du poste · sans fenêtre</option>
        <option value="window">Navigateur du poste · avec fenêtre</option>
      </select>
    </div>

    <section class="ui-step__block">
      <h3 class="ui-step__title">Actions</h3>
      <ol v-if="step.actions.length > 0" class="ui-step__actions">
        <li v-for="(action, i) in step.actions" :key="i" class="ui-step__action">
          <span class="ui-step__number" aria-hidden="true">{{ i + 1 }}</span>
          <select
            class="ui-step__kind"
            :aria-label="`Action ${i + 1}`"
            :value="action.kind"
            @change="setField(i, 'kind', ($event.target as HTMLSelectElement).value)"
          >
            <option v-for="k in KINDS" :key="k.id" :value="k.id">{{ k.label }}</option>
          </select>
          <div class="ui-step__what">
            <span v-if="needs(action.kind).target" class="ui-step__target">
              <select
                class="ui-step__by"
                :aria-label="`Cible de l'action ${i + 1} par`"
                :value="action.by ?? 'css'"
                @change="setField(i, 'by', ($event.target as HTMLSelectElement).value)"
              >
                <option v-for="b in BY" :key="b.id" :value="b.id">{{ b.label }}</option>
              </select>
              <input
                class="ui-step__input"
                data-variables
                spellcheck="false"
                :aria-label="`Cible de l'action ${i + 1}`"
                :placeholder="targetHint(action)"
                :value="action.target ?? ''"
                @input="setField(i, 'target', ($event.target as HTMLInputElement).value)"
              />
            </span>
            <span v-if="needs(action.kind).variable" class="ui-step__given">
              <span aria-hidden="true">→</span>
              <input
                class="ui-step__input"
                spellcheck="false"
                :aria-label="`Variable lue par l'action ${i + 1}`"
                placeholder="variable"
                :value="action.variable ?? ''"
                @input="setField(i, 'variable', ($event.target as HTMLInputElement).value)"
              />
            </span>
            <span v-else-if="needs(action.kind).value !== null" class="ui-step__given">
              <span v-if="needs(action.kind).target" aria-hidden="true">←</span>
              <input
                class="ui-step__input"
                data-variables
                spellcheck="false"
                :aria-label="`${needs(action.kind).value ?? ''} de l'action ${i + 1}`"
                :placeholder="
                  action.kind === 'open' ? 'https://…' : (needs(action.kind).value ?? '')
                "
                :value="action.value ?? ''"
                @input="setField(i, 'value', ($event.target as HTMLInputElement).value)"
              />
            </span>
          </div>
          <span class="ui-step__tools">
            <button
              type="button"
              class="ui-step__move"
              :aria-label="`Monter l'action ${i + 1}`"
              :disabled="i === 0"
              @click="move(i, -1)"
            >
              ↑
            </button>
            <button
              type="button"
              class="ui-step__move"
              :aria-label="`Descendre l'action ${i + 1}`"
              :disabled="i === step.actions.length - 1"
              @click="move(i, 1)"
            >
              ↓
            </button>
            <RowRemoveButton :label="`Retirer l'action ${i + 1}`" @click="remove(i)" />
          </span>
        </li>
      </ol>
      <div class="ui-step__buttons">
        <BaseButton class="ui-step__add" @click="add">+ Action</BaseButton>
        <BaseButton v-if="!recordingHere" :disabled="recordingElsewhere" @click="guard(record)"
          ><span class="ui-step__dot" aria-hidden="true">●</span> Enregistrer dans le
          navigateur</BaseButton
        >
        <template v-else>
          <span class="ui-step__live" role="status"
            ><span class="ui-step__dot" aria-hidden="true">●</span> Enregistrement{{
              steps.recording?.browser ? ` dans ${steps.recording.browser}` : ""
            }}
            · {{ gestures }}</span
          >
          <BaseButton @click="guard(stop)">Arrêter</BaseButton>
        </template>
      </div>
      <p v-if="!played" class="ui-step__help">
        Joué dans le navigateur du poste (Edge, Chrome ou Chromium) ; une capture est gardée à
        chaque action, sur ce poste.
      </p>
    </section>
  </div>
</template>

<style scoped>
.ui-step,
.ui-step__block {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.ui-step {
  gap: 1rem;
}

.ui-step__block {
  gap: 0.375rem;
}

/* La grille d'une ligne de réglage (`StepDefinition`). */
.ui-step__setting {
  display: grid;
  grid-template-columns: 10rem minmax(0, 1fr);
  gap: 0.25rem 0.5rem;
  align-items: center;
}

.ui-step__label {
  color: var(--color-muted);
}

.ui-step__title {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.ui-step__select {
  min-width: 0;
}

.ui-step__actions {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Une action par ligne : ce qu'elle fait, sur quoi, puis de quoi la déplacer ou la retirer. */
.ui-step__action {
  display: grid;
  grid-template-columns: 1.25rem 6.5rem minmax(0, 1fr) auto;
  gap: 0.375rem;
  align-items: center;
}

.ui-step__number {
  font-size: var(--text-small);
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--color-muted);
}

.ui-step__what,
.ui-step__target,
.ui-step__given {
  display: flex;
  gap: 0.375rem;
  align-items: center;
  min-width: 0;
}

/* Les deux champs se partagent la place que laissent le choix de la cible et la flèche. */
.ui-step__target {
  flex: 1 1 5.875rem;
}

.ui-step__given {
  flex: 1 1 1.25rem;
}

.ui-step__given {
  color: var(--color-muted);
}

.ui-step__by {
  flex: none;
  width: 5.5rem;
}

.ui-step__input {
  flex: 1 1 0;
  min-width: 0;
  font: var(--text-small) var(--font-mono);
}

.ui-step__tools {
  display: flex;
  align-items: center;
}

.ui-step__move {
  display: inline-grid;
  place-items: center;
  min-width: 1.5rem;
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: inherit;
  color: var(--color-muted);
  cursor: pointer;
}

.ui-step__move:hover:not(:disabled) {
  background-color: var(--color-chip);
  color: var(--color-text);
}

.ui-step__move:disabled {
  color: var(--color-subtle);
  cursor: default;
}

.ui-step__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  margin-top: 0.25rem;
}

.ui-step__dot {
  color: var(--color-danger);
}

.ui-step__live,
.ui-step__help {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

/* Étroit (panneau d'environ 420 px) : la valeur passe sous la cible. */
@container (max-width: 32rem) {
  .ui-step__what {
    flex-direction: column;
    align-items: stretch;
  }

  .ui-step__action {
    align-items: start;
  }

  .ui-step__number {
    padding-top: 0.4375rem;
  }

  .ui-step__tools {
    padding-top: 0.25rem;
  }
}

@container (max-width: 24rem) {
  .ui-step__setting {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
