<script setup lang="ts">
/**
 * Vérifications d'une requête (V2) : opérateurs d'OpenCollection et de Bruno, activables une
 * à une ; la conformité au contrat lié est rappelée (R8 du format OpenCollection).
 *
 * Étude des parcours (E6, X4 ; 5.1-b) : chaque ligne est marquée ✓ ou ✕ d'après le dernier
 * résultat, jamais par la couleur seule ; « + Assertion » met le curseur dans la ligne ajoutée.
 */
import { nextTick, useTemplateRef } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { OPERATORS, manualAssertion } from "@/lib/assertions";
import type { Assertion, AssertionOperator, AssertionResult, Scalar } from "@/types/ipc";

const props = defineProps<{ linked: boolean; results: AssertionResult[] | null }>();
const assertions = defineModel<Assertion[]>({ required: true });

const NO_VALUE: AssertionOperator[] = [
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
];

/** Identifiant du résultat de conformité au contrat lié (`CONTRACT_CHECK`, R8). */
const CONTRACT_CHECK = "contrat";

/**
 * Origine d'une vérification (VT4), connue pendant la session : une vérification relue d'un
 * fichier est « manuelle » (Q2 de `docs/plan-fin-premier-usage.md`).
 */
const ORIGINS: Record<Assertion["origin"], string> = {
  proposed: "proposée",
  manual: "manuelle",
  default: "par défaut",
};

function setOperator(index: number, operator: AssertionOperator): void {
  const assertion = assertions.value[index];
  if (!assertion) return;
  assertion.operator = operator;
  assertion.origin = "manual";
  if (NO_VALUE.includes(operator)) assertion.value = null;
}

function scalarText(value: Scalar | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

/** Convertit la saisie : nombre ou booléen si le texte en a la forme, sinon texte. */
function parseScalar(text: string): Scalar {
  if (text === "true") return true;
  if (text === "false") return false;
  const number = Number(text);
  return text.trim() !== "" && Number.isFinite(number) ? number : text;
}

function setValue(index: number, text: string): void {
  const assertion = assertions.value[index];
  if (assertion) {
    assertion.value = parseScalar(text);
    assertion.origin = "manual";
  }
}

const list = useTemplateRef<HTMLElement>("list");

/** « + Assertion » (X4) : le curseur dans la cible de la ligne ajoutée. */
async function add(): Promise<void> {
  assertions.value.push(manualAssertion());
  await nextTick();
  const targets = list.value?.querySelectorAll<HTMLInputElement>(".assertion__target");
  targets?.[targets.length - 1]?.focus();
}

function remove(index: number): void {
  assertions.value.splice(index, 1);
}

/** Résultat du dernier envoi ; une vérification ignorée pour ce run n'en a pas (R7). */
function resultFor(id: string): boolean | null {
  const found = props.results?.find((a) => a.id === id);
  return found && !found.ignored ? found.passed : null;
}
</script>

<template>
  <div class="stack">
    <p v-if="assertions.length === 0 && !linked" class="hint">
      Sans assertion, la requête réussit si le statut est inférieur à 400.
    </p>
    <p
      v-if="linked"
      class="assertion assertion--contract"
      :class="{
        'assertion--ok': resultFor(CONTRACT_CHECK) === true,
        'assertion--ko': resultFor(CONTRACT_CHECK) === false,
      }"
    >
      La réponse est conforme au contrat (statut prévu, corps conforme au schéma) : vérifié à chaque
      envoi tant que la requête est liée.
    </p>
    <ul ref="list" class="assertions">
      <li
        v-for="(assertion, index) in assertions"
        :key="assertion.id"
        class="assertion"
        :class="{
          'assertion--ok': assertion.enabled && resultFor(assertion.id) === true,
          'assertion--ko': assertion.enabled && resultFor(assertion.id) === false,
          'assertion--off': !assertion.enabled,
        }"
      >
        <input
          v-model="assertion.enabled"
          type="checkbox"
          class="assertion__check"
          :aria-label="`Activer l'assertion ${index + 1}`"
        />
        <span
          class="assertion__mark"
          :class="{
            'assertion__mark--ok': assertion.enabled && resultFor(assertion.id) === true,
            'assertion__mark--ko': assertion.enabled && resultFor(assertion.id) === false,
          }"
        >
          <template v-if="assertion.enabled && resultFor(assertion.id) !== null">
            <span aria-hidden="true">{{ resultFor(assertion.id) ? "✓" : "✕" }}</span>
            <span class="visually-hidden">{{
              resultFor(assertion.id) ? "Réussie au dernier envoi" : "En échec au dernier envoi"
            }}</span>
          </template>
        </span>
        <input
          v-model="assertion.target"
          class="assertion__target"
          type="text"
          spellcheck="false"
          :aria-label="`Cible de l'assertion ${index + 1}`"
        />
        <select
          :value="assertion.operator"
          :aria-label="`Opérateur de l'assertion ${index + 1}`"
          @change="
            setOperator(index, ($event.target as HTMLSelectElement).value as AssertionOperator)
          "
        >
          <option v-for="o in OPERATORS" :key="o.id" :value="o.id">{{ o.label }}</option>
        </select>
        <input
          v-if="!NO_VALUE.includes(assertion.operator)"
          :value="scalarText(assertion.value)"
          type="text"
          :aria-label="`Valeur de l'assertion ${index + 1}`"
          @input="setValue(index, ($event.target as HTMLInputElement).value)"
        />
        <span v-else />
        <span class="assertion__origin">{{ ORIGINS[assertion.origin] }}</span>
        <RowRemoveButton :label="`Supprimer l'assertion ${index + 1}`" @click="remove(index)" />
      </li>
    </ul>
    <BaseButton class="assertions__add" @click="add">+ Assertion</BaseButton>
  </div>
</template>

<style scoped>
.stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
}

.hint {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.assertions {
  display: flex;
  flex-direction: column;
  align-self: stretch;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.assertion {
  display: grid;
  grid-template-columns: auto 1rem 1.4fr 1.2fr 1fr auto auto;
  gap: 0.375rem;
  align-items: center;
  padding: 0.25rem;
  border-radius: var(--radius-md);
}

.assertion--ok {
  background: var(--color-success-soft);
}

.assertion--ko {
  background: var(--color-danger-soft);
}

.assertion--off input[type="text"],
.assertion--off select {
  color: var(--color-muted);
}

.assertion--contract {
  display: block;
  align-self: stretch;
  margin: 0;
  padding: 0.5rem 0.625rem;
  font-size: var(--text-body);
  border: 1px dashed var(--color-border-strong);
}

.assertion input[type="text"],
.assertion select {
  min-width: 0;
  box-sizing: border-box;
  min-height: var(--control-sm);
  padding: 0.1875rem 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body);
  color: var(--color-text);
  background-color: var(--color-surface);
}

.assertion__mark {
  font-size: var(--text-small);
  font-weight: 700;
  text-align: center;
}

.assertion__mark--ok {
  color: var(--color-success);
}

.assertion__mark--ko {
  color: var(--color-danger);
}

.assertion__origin {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.assertions__add {
  align-self: flex-start;
}

:is(.assertion input, .assertion select):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

/* La flèche de la liste déroulante garde sa place (styles.css). */
.assertion select {
  padding-right: 1.75rem;
}
</style>
