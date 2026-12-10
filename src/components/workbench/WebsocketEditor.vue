<script setup lang="ts">
/**
 * Connexion WebSocket (docs/plan-v3.md, lot C, écran 4.5-c, WS2) : le message envoyé après la
 * connexion, puis une phrase « Attendre un message où … en moins de N s, puis extraire …, et
 * fermer la connexion ». Le cœur joue la connexion et juge l'attente (R7) ; ce composant ne fait
 * qu'éditer le brouillon.
 */
import { computed, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { OPERATORS } from "@/lib/assertions";
import { useKnownVariables, vVariables } from "@/lib/variables";
import type { AssertionOperator, Extraction, WebsocketSpec } from "@/types/ipc";

const spec = defineModel<WebsocketSpec>({ required: true });
const extractions = defineModel<Extraction[]>("extractions", { required: true });

const known = useKnownVariables();
const messageId = useId();
const waitId = useId();

/** Opérateurs sans valeur : la case de la valeur est masquée. */
const WITHOUT_VALUE = new Set<AssertionOperator>([
  "exists",
  "isUndefined",
  "isNull",
  "isEmpty",
  "isNotEmpty",
  "isTruthy",
  "isFalsy",
  "isNumber",
  "isText",
  "isBoolean",
  "isArray",
  "isJson",
]);

/** Le libellé du menu sans « est » : « un message où event égal à … ». */
const operators = OPERATORS.map((o) => ({ id: o.id, label: o.label.replace(/^est /, "") }));

const waiting = computed({
  get: () => spec.value.wait !== undefined,
  set: (on: boolean) => {
    if (on) {
      spec.value.wait = {
        id: "attente",
        target: "body.event",
        operator: "equals",
        value: "",
        origin: "manual",
        enabled: true,
      };
    } else {
      delete spec.value.wait;
    }
  },
});

/** Champ du message, sans `body.` (le message reçu tient lieu de corps). */
const field = computed({
  get: () => spec.value.wait?.target.replace(/^body\.?/, "") ?? "",
  set: (value: string) => {
    if (spec.value.wait) spec.value.wait.target = value.trim() === "" ? "body" : `body.${value}`;
  },
});

const withValue = computed(
  () => spec.value.wait !== undefined && !WITHOUT_VALUE.has(spec.value.wait.operator),
);

const expected = computed({
  get: () => {
    const value = spec.value.wait?.value;
    return value === null || value === undefined ? "" : String(value);
  },
  set: (value: string) => {
    if (spec.value.wait) spec.value.wait.value = value;
  },
});

/** Délai en secondes, pour la saisie ; écrit en millisecondes. */
const seconds = computed({
  get: () => spec.value.timeoutMs / 1000,
  set: (value: number) => {
    if (Number.isFinite(value) && value > 0) spec.value.timeoutMs = Math.round(value * 1000);
  },
});

function sourceOf(extraction: Extraction): string {
  return extraction.source.replace(/^body\.?/, "");
}

function setSource(extraction: Extraction, value: string): void {
  extraction.source = value.trim() === "" ? "body" : `body.${value}`;
}

function addExtraction(): void {
  extractions.value.push({ name: "", source: "body", enabled: true, scope: "runtime" });
}

function removeExtraction(index: number): void {
  extractions.value.splice(index, 1);
}
</script>

<template>
  <div class="ws">
    <label :for="messageId" class="ws__label">Message à envoyer après la connexion</label>
    <textarea
      :id="messageId"
      v-model="spec.message"
      v-variables="known"
      class="ws__message"
      spellcheck="false"
      placeholder="Aucun message : la connexion écoute seulement."
    />

    <p class="ws__sentence">
      <label class="ws__check">
        <input :id="waitId" v-model="waiting" type="checkbox" />
        <span class="ws__keyword">Attendre</span>
      </label>
      <template v-if="spec.wait">
        <span>un message où</span>
        <input
          v-model="field"
          class="ws__input ws__input--mono"
          type="text"
          spellcheck="false"
          aria-label="Champ du message attendu"
          placeholder="event"
        />
        <select v-model="spec.wait.operator" aria-label="Condition du message attendu">
          <option v-for="o in operators" :key="o.id" :value="o.id">{{ o.label }}</option>
        </select>
        <input
          v-if="withValue"
          v-model="expected"
          v-variables="known"
          class="ws__input ws__input--mono"
          type="text"
          spellcheck="false"
          aria-label="Valeur attendue"
          placeholder="order.paid"
        />
        <span>en moins de</span>
        <input
          v-model.number="seconds"
          class="ws__input ws__input--seconds"
          type="number"
          min="0.1"
          step="0.5"
          aria-label="Délai de l'attente, en secondes"
        />
        <span>s</span>
      </template>
      <span v-else class="ws__muted">un message (sinon la connexion est fermée tout de suite)</span>
    </p>

    <div class="ws__sentence">
      <span>puis extraire</span>
      <span v-for="(extraction, index) in extractions" :key="index" class="ws__extraction">
        <input
          v-model="extraction.name"
          class="ws__input ws__input--mono"
          type="text"
          spellcheck="false"
          :aria-label="`Variable extraite ${index + 1}`"
          placeholder="variable"
        />
        <span aria-hidden="true">←</span>
        <input
          :value="sourceOf(extraction)"
          class="ws__input ws__input--mono"
          type="text"
          spellcheck="false"
          :aria-label="`Champ extrait ${index + 1}`"
          placeholder="champ"
          @input="setSource(extraction, ($event.target as HTMLInputElement).value)"
        />
        <RowRemoveButton
          :label="`Retirer l'extraction ${extraction.name || index + 1}`"
          @click="removeExtraction(index)"
        />
      </span>
      <BaseButton @click="addExtraction">+ Extraire</BaseButton>
      <label class="ws__check">
        <span>, et</span>
        <input v-model="spec.close" type="checkbox" />
        <span>fermer la connexion</span>
      </label>
    </div>

    <p class="ws__help">
      Dans un test, c'est une étape « WebSocket » : on la place avant l'étape qui déclenche
      l'événement, elle écoute en parallèle et le test attend son résultat.
    </p>
  </div>
</template>

<style scoped>
.ws {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.ws__label {
  margin-top: 0.25rem;
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.ws__message {
  box-sizing: border-box;
  width: 100%;
  min-height: 6rem;
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: var(--editor-font-size) var(--editor-font);
  color: var(--color-text);
  background-color: var(--color-surface);
  resize: vertical;
}

.ws__message:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.ws__sentence {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-text);
}

.ws__sentence select {
  width: auto;
  max-width: 10rem;
}

.ws__keyword {
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.ws__check {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
}

.ws__input {
  box-sizing: border-box;
  width: 9rem;
  height: var(--control-sm);
  padding: 0 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font-size: var(--text-body);
  color: var(--color-text);
  background-color: var(--color-surface);
}

.ws__input--mono {
  font-family: var(--font-mono);
}

.ws__input--seconds {
  width: 4.5rem;
}

.ws__extraction {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.ws__muted,
.ws__help {
  color: var(--color-muted);
}

.ws__help {
  margin: 0.25rem 0 0;
  font-size: var(--text-small);
}
</style>
