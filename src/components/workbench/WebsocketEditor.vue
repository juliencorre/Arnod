<script setup lang="ts">
/**
 * Connexion WebSocket (docs/plan-v3.md, lot C, WS2 ; docs/plan-requete-allegee.md, RA11 ; écran
 * 4.5-c) : le message envoyé après la connexion, puis l'attente en une phrase, « Attendre event
 * égal à order.paid en 5 s », ce qu'on extrait du message attendu, et la fermeture. Le cœur joue la
 * connexion et juge l'attente (R7) ; ce composant ne fait qu'éditer le brouillon.
 */
import { computed, nextTick, useId, useTemplateRef } from "vue";

import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { NO_VALUE, operatorLabel, OPERATORS, scalarText } from "@/lib/assertions";
import { useKnownVariables, vVariables } from "@/lib/variables";
import type { Extraction, WebsocketSpec } from "@/types/ipc";

const spec = defineModel<WebsocketSpec>({ required: true });
const extractions = defineModel<Extraction[]>("extractions", { required: true });

const known = useKnownVariables();
const messageId = useId();
const root = useTemplateRef<HTMLElement>("root");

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
  () => spec.value.wait !== undefined && !NO_VALUE.has(spec.value.wait.operator),
);

const expected = computed({
  get: () => scalarText(spec.value.wait?.value),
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

/** Hauteur du message là où le moteur ne la suit pas seul (`field-sizing`, WebKitGTK). */
const messageRows = computed(() =>
  Math.min(Math.max(spec.value.message.split("\n").length, 2), 12),
);

function sourceOf(extraction: Extraction): string {
  return extraction.source.replace(/^body\.?/, "");
}

function setSource(extraction: Extraction, value: string): void {
  extraction.source = value.trim() === "" ? "body" : `body.${value}`;
}

/** « + Extraire » : le curseur dans le nom de la variable ajoutée (X4). */
async function addExtraction(): Promise<void> {
  extractions.value.push({ name: "", source: "body", enabled: true, scope: "runtime" });
  await nextTick();
  const names = root.value?.querySelectorAll<HTMLInputElement>(".ws__variable");
  names?.[names.length - 1]?.focus();
}

function removeExtraction(index: number): void {
  extractions.value.splice(index, 1);
}
</script>

<template>
  <div ref="root" class="ws">
    <label :for="messageId" class="ws__label">Message à envoyer après la connexion</label>
    <textarea
      :id="messageId"
      v-model="spec.message"
      v-variables="known"
      class="ws__message"
      :rows="messageRows"
      spellcheck="false"
      placeholder="Aucun message : la connexion écoute seulement."
    />

    <p class="ws__sentence">
      <!-- Dans un test, l'étape écoute pendant les suivantes : sa place se dit au survol. -->
      <label
        class="ws__check"
        title="Dans un test, placez cette étape avant celle qui déclenche l'événement : elle écoute en parallèle et le test attend son résultat."
      >
        <input v-model="waiting" type="checkbox" />
        Attendre
      </label>
      <template v-if="spec.wait">
        <input
          v-model="field"
          class="ws__input"
          type="text"
          spellcheck="false"
          aria-label="Champ du message attendu"
          placeholder="event"
        />
        <select
          v-model="spec.wait.operator"
          class="ws__operator"
          aria-label="Condition du message attendu"
        >
          <option v-for="o in OPERATORS" :key="o.id" :value="o.id">
            {{ operatorLabel(o.id) }}
          </option>
        </select>
        <input
          v-if="withValue"
          v-model="expected"
          v-variables="known"
          class="ws__input ws__input--value"
          type="text"
          spellcheck="false"
          aria-label="Valeur attendue"
          placeholder="order.paid"
        />
        <span>en</span>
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
      <span v-if="extractions.length > 0">puis extraire</span>
      <span v-for="(extraction, index) in extractions" :key="index" class="ws__extraction">
        <input
          v-model="extraction.name"
          class="ws__input ws__variable"
          type="text"
          spellcheck="false"
          :aria-label="`Variable extraite ${index + 1}`"
          placeholder="variable"
        />
        <span aria-hidden="true">←</span>
        <input
          :value="sourceOf(extraction)"
          class="ws__input"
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
      <button type="button" class="ws__add" @click="addExtraction">+ Extraire</button>
    </div>

    <label class="ws__check">
      <input v-model="spec.close" type="checkbox" />
      Fermer la connexion ensuite
    </label>
  </div>
</template>

<style scoped>
.ws {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}

.ws__label {
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

/* Le message garde la hauteur de son texte. */
.ws__message {
  max-height: 18rem;
  padding: 0.5rem 0.625rem;
  font: var(--editor-font-size) / 1.55 var(--editor-font);
  field-sizing: content;
  resize: none;
}

/* « Attendre event égal à order.paid en 5 s » : une ligne, qui se replie si la place manque. */
.ws__sentence {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  margin: 0;
}

.ws__check {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 0.375rem;
  min-height: 1.5rem;
}

.ws__sentence .ws__check {
  align-self: auto;
}

.ws__input {
  flex: 1 1 4.5rem;
  width: 4.5rem;
  max-width: 14rem;
  min-height: var(--control-sm);
  padding: 0.1875rem 0.5rem;
  border-color: var(--color-border);
  font-family: var(--font-mono);
}

.ws__input--value {
  flex: 2 1 6.25rem;
  max-width: 20rem;
}

.ws__input--seconds {
  flex: none;
  width: 3rem;
}

/* La liste prend la largeur du choix, là où le moteur le permet (WebView2). */
.ws__operator {
  flex: none;
  width: 6.5rem;
  min-height: var(--control-sm);
}

@supports (field-sizing: content) {
  .ws__operator {
    width: auto;
    field-sizing: content;
  }
}

.ws__extraction {
  display: inline-flex;
  flex: 0 1 16rem;
  align-items: center;
  gap: 0.375rem;
}

.ws__muted {
  color: var(--color-muted);
}

.ws__add {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.ws__add:hover {
  text-decoration: underline;
}

:is(.ws__message, .ws__input, .ws__add):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
