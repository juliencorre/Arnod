<script setup lang="ts">
/**
 * Définition d'une étape IHM (V6 lot C, 4.3-h) : le navigateur du poste, avec ou sans fenêtre,
 * puis les actions dans l'ordre (ouvrir, saisir, cliquer, vérifier, lire, attendre), ajoutées,
 * réordonnées, retirées, ou enregistrées dans le navigateur (lot D1, IH3) ; enfin la dernière
 * exécution. Le cœur joue et enregistre ; ici, on ne fait qu'écrire le brouillon de l'étape.
 */
import { computed, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { useGuard } from "@/composables/useGuard";
import { formatMs, mergeRecorded, recordingStart } from "@/lib/flow";
import { useStepsStore } from "@/stores/steps";
import { useToastStore } from "@/stores/toasts";
import type { FlowStep, RunItem, UiAction, UiActionKind, UiBy, UiRecording } from "@/types/ipc";

type UiStep = Extract<FlowStep, { kind: "ui" }>;

const props = defineProps<{ step: UiStep; item: RunItem | null }>();
const emit = defineEmits<{ change: [step: UiStep] }>();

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

/** « ✓ 4/4 · 2,3 s » de la dernière exécution. */
const last = computed(() => {
  const item = props.item;
  const ui = item?.ui;
  if (!item || !ui) return null;
  const ok = ui.actions.filter((a) => a.ok).length;
  return {
    passed: item.status === "passed",
    text: `${String(ok)}/${String(props.step.actions.length)}${
      item.durationMs === null ? "" : ` · ${formatMs(item.durationMs)}`
    }`,
    captures: ui.actions.filter((a) => a.capture !== undefined).length,
  };
});
</script>

<template>
  <div class="ui-step">
    <label class="ui-step__field">
      <span class="ui-step__label">Navigateur</span>
      <select v-model="headless" class="ui-step__select">
        <option value="headless">Navigateur du poste · sans fenêtre</option>
        <option value="window">Navigateur du poste · avec fenêtre</option>
      </select>
    </label>

    <p class="ui-step__label">Actions · {{ step.actions.length }}</p>
    <ol class="ui-step__actions">
      <li v-for="(action, i) in step.actions" :key="i" class="ui-step__action">
        <span class="ui-step__number" aria-hidden="true">{{ i + 1 }}</span>
        <div class="ui-step__fields">
          <div class="ui-step__line">
            <select
              class="ui-step__select ui-step__kind"
              :aria-label="`Action ${i + 1}`"
              :value="action.kind"
              @change="setField(i, 'kind', ($event.target as HTMLSelectElement).value)"
            >
              <option v-for="k in KINDS" :key="k.id" :value="k.id">{{ k.label }}</option>
            </select>
            <template v-if="needs(action.kind).target">
              <select
                class="ui-step__select ui-step__by"
                :aria-label="`Cible de l'action ${i + 1} par`"
                :value="action.by ?? 'css'"
                @change="setField(i, 'by', ($event.target as HTMLSelectElement).value)"
              >
                <option v-for="b in BY" :key="b.id" :value="b.id">{{ b.label }}</option>
              </select>
              <input
                class="ui-step__input"
                :aria-label="`Cible de l'action ${i + 1}`"
                :placeholder="targetHint(action)"
                :value="action.target ?? ''"
                @input="setField(i, 'target', ($event.target as HTMLInputElement).value)"
              />
            </template>
            <input
              v-if="needs(action.kind).value === 'Adresse'"
              class="ui-step__input"
              :aria-label="`Adresse de l'action ${i + 1}`"
              placeholder="https://…"
              :value="action.value ?? ''"
              @input="setField(i, 'value', ($event.target as HTMLInputElement).value)"
            />
          </div>
          <div
            v-if="
              (needs(action.kind).value !== null && needs(action.kind).value !== 'Adresse') ||
              needs(action.kind).variable
            "
            class="ui-step__line"
          >
            <span class="ui-step__arrow" aria-hidden="true">{{
              action.kind === "read" ? "→" : "←"
            }}</span>
            <input
              v-if="needs(action.kind).variable"
              class="ui-step__input"
              :aria-label="`Variable lue par l'action ${i + 1}`"
              placeholder="variable"
              :value="action.variable ?? ''"
              @input="setField(i, 'variable', ($event.target as HTMLInputElement).value)"
            />
            <input
              v-else
              class="ui-step__input"
              :aria-label="`${needs(action.kind).value ?? ''} de l'action ${i + 1}`"
              :placeholder="needs(action.kind).value ?? ''"
              :value="action.value ?? ''"
              @input="setField(i, 'value', ($event.target as HTMLInputElement).value)"
            />
          </div>
        </div>
        <div class="ui-step__tools">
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
        </div>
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

    <template v-if="last">
      <p class="ui-step__label">Dernière exécution</p>
      <p class="ui-step__last">
        <b :class="last.passed ? 'ui-step__ok' : 'ui-step__ko'"
          >{{ last.passed ? "✓" : "✕" }} {{ last.text }}</b
        >
        <span class="ui-step__muted">
          · {{ last.captures }} capture{{ last.captures > 1 ? "s" : "" }} gardée{{
            last.captures > 1 ? "s" : ""
          }}
          sur ce poste</span
        >
      </p>
    </template>
    <p v-else class="ui-step__muted">
      Joué dans le navigateur du poste (Edge, Chrome ou Chromium) ; une capture est gardée à chaque
      action, sur ce poste.
    </p>
  </div>
</template>

<style scoped>
.ui-step {
  display: grid;
  gap: 8px;
}

.ui-step__field {
  display: grid;
  gap: 4px;
}

.ui-step__label {
  margin: 0;
  font: 600 var(--text-caption) var(--font-mono);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.ui-step__select,
.ui-step__input {
  min-height: var(--control-sm);
  font: inherit;
  font-size: var(--text-body);
}

.ui-step__input {
  flex: 1;
  min-width: 0;
  padding: 0 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background-color: var(--color-surface);
  color: var(--color-text);
}

.ui-step__actions {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ui-step__action {
  display: grid;
  grid-template-columns: 20px 1fr auto;
  gap: 6px;
  align-items: start;
  padding: 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
}

.ui-step__number {
  padding-top: 4px;
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--color-muted);
  text-align: center;
}

.ui-step__fields {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.ui-step__line {
  display: flex;
  gap: 4px;
  align-items: center;
  min-width: 0;
}

.ui-step__kind {
  flex: none;
  width: 6.5rem;
}

.ui-step__by {
  flex: none;
  width: 5.75rem;
}

.ui-step__arrow {
  flex: none;
  width: 1rem;
  color: var(--color-muted);
  text-align: center;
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
}

.ui-step__dot {
  color: var(--color-danger);
}

.ui-step__live {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.ui-step__last {
  margin: 0;
}

.ui-step__ok {
  color: var(--color-success);
}

.ui-step__ko {
  color: var(--color-danger);
}

.ui-step__muted {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
