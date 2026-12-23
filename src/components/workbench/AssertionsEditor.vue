<script setup lang="ts">
/**
 * Assertions d'une requête (docs/plan-requete-allegee.md, RA9 ; écrans 4.2-b, 5.1-b) : une seule
 * liste, à côté de la réponse qu'elles lisent. Chaque ligne se modifie sur place et porte le
 * résultat du dernier envoi (✓ ou ✕, jamais la couleur seule) ; sous un échec, son message et ce
 * qu'on peut en faire (`AssertionFailure`). Quand la réponse a sa propre fenêtre, l'éditeur de la
 * requête garde cette liste.
 *
 * - En tête de ligne, la marque du résultat ; au survol et au focus, ou sans résultat, la case qui
 *   active l'assertion prend sa place.
 * - Les résultats qui ne sont pas des lignes de la requête se lisent à la suite : la conformité au
 *   contrat lié, l'attente d'un message WebSocket, les `test()` d'un script. Ils s'ignorent, mais ne
 *   se retirent pas ici.
 * - « Remplacer par une assertion… » du rapport d'import (AM42) ouvre la liste sur une assertion
 *   ajoutée, à compléter.
 */
import { computed, nextTick, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import AssertionFailure from "@/components/workbench/AssertionFailure.vue";
import { useGuard } from "@/composables/useGuard";
import {
  checkText,
  manualAssertion,
  NO_VALUE,
  OPERATORS,
  operatorLabel,
  parseScalar,
  scalarText,
  type CheckText,
} from "@/lib/assertions";
import { useResponseStore } from "@/stores/response";
import { useSidebarStore } from "@/stores/sidebar";
import { useWorkbenchStore } from "@/stores/workbench";
import type { Assertion, AssertionOperator, AssertionResult } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();

const workbench = useWorkbenchStore();
const response = useResponseStore();
const sidebar = useSidebarStore();
const guard = useGuard();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const draft = computed(() => editor.value?.draft ?? null);
const assertions = computed(() => draft.value?.assertions ?? []);
const linked = computed(() => draft.value?.contract !== undefined);

/** Résultats du dernier envoi ; aucun pendant qu'un autre part. */
const results = computed<AssertionResult[]>(() =>
  editor.value?.sending === true ? [] : (editor.value?.outcome?.assertions ?? []),
);

/**
 * D'où vient l'assertion (VT4), connu pendant la session : relue d'un fichier, elle est
 * « manuelle » (Q2 de `docs/plan-fin-premier-usage.md`).
 */
const ORIGINS: Record<Assertion["origin"], string> = {
  proposed: "Assertion proposée",
  manual: "Assertion manuelle",
  default: "Assertion par défaut",
};

type Mark = "ok" | "ko" | "ignored" | null;
const MARKS: Record<Exclude<Mark, null>, { sign: string; text: string }> = {
  ok: { sign: "✓", text: "Réussie au dernier envoi" },
  ko: { sign: "✕", text: "En échec au dernier envoi" },
  ignored: { sign: "–", text: "Ignorée pour ce résultat" },
};

function markOf(check: AssertionResult | undefined): Mark {
  if (!check) return null;
  if (check.ignored) return "ignored";
  return check.passed ? "ok" : "ko";
}

interface Row {
  assertion: Assertion;
  check: AssertionResult | undefined;
  mark: Mark;
}

const rows = computed<Row[]>(() =>
  assertions.value.map((assertion) => {
    const check = assertion.enabled ? results.value.find((a) => a.id === assertion.id) : undefined;
    return { assertion, check, mark: markOf(check) };
  }),
);

/** Résultats qui ne sont pas des lignes de la requête (contrat, attente, script). */
const others = computed<{ check: AssertionResult; mark: Mark; text: CheckText }[]>(() =>
  results.value
    .map((check) => ({ check, mark: markOf(check), text: checkText(check, draft.value) }))
    .filter(({ text }) => text.kind !== "assertion"),
);
/** Requête liée, pas encore vérifiée : la conformité au contrat s'annonce sans marque. */
const awaitsContract = computed(
  () => linked.value && !others.value.some(({ text }) => text.kind === "contract"),
);
const empty = computed(() => rows.value.length === 0 && others.value.length === 0 && !linked.value);

function setOperator(assertion: Assertion, operator: AssertionOperator): void {
  assertion.operator = operator;
  assertion.origin = "manual";
  if (NO_VALUE.has(operator)) assertion.value = null;
}

function setValue(assertion: Assertion, text: string): void {
  assertion.value = parseScalar(text);
  assertion.origin = "manual";
}

const root = useTemplateRef<HTMLElement>("root");

function targets(): HTMLInputElement[] {
  return [...(root.value?.querySelectorAll<HTMLInputElement>(".assertion__target") ?? [])];
}

/** « + Assertion » (X4) : le curseur dans la cible de la ligne ajoutée. */
async function add(): Promise<void> {
  if (!draft.value) return;
  draft.value.assertions.push(manualAssertion());
  await nextTick();
  const target = targets().at(-1);
  target?.focus();
  target?.select();
}

/** × : l'assertion quitte la requête, « Annuler » la remet ; le focus reste dans la liste. */
async function remove(index: number): Promise<void> {
  const id = assertions.value[index]?.id;
  if (id === undefined) return;
  guard(() => response.removeAssertion(props.editorKey, id));
  await nextTick();
  const next =
    targets().at(Math.min(index, assertions.value.length - 1)) ??
    root.value?.querySelector<HTMLElement>(".assertions__add");
  next?.focus();
}

// « Remplacer par une assertion… » (AM42) : servie dès que le brouillon est lu.
watch(
  () => [sidebar.assertionFocus, draft.value !== null] as const,
  ([focus, loaded]) => {
    if (focus !== props.editorKey || !loaded) return;
    sidebar.consumeAssertionFocus(props.editorKey);
    void add();
  },
  { immediate: true },
);
</script>

<template>
  <div ref="root" class="assertions">
    <p v-if="empty" class="assertions__hint">
      Sans assertion, la requête réussit si le statut est inférieur à 400.
    </p>
    <ul v-else class="assertions__list" aria-label="Assertions">
      <li
        v-for="({ assertion, check, mark }, index) in rows"
        :key="assertion.id"
        class="assertion"
        :class="[mark && `assertion--${mark}`, { 'assertion--off': !assertion.enabled }]"
      >
        <span class="assertion__lead" :title="mark ? MARKS[mark].text : undefined">
          <input
            v-model="assertion.enabled"
            type="checkbox"
            class="assertion__check"
            :aria-label="`Activer l'assertion ${index + 1}`"
          />
          <template v-if="mark">
            <span class="assertion__mark" aria-hidden="true">{{ MARKS[mark].sign }}</span>
            <span class="visually-hidden">{{ MARKS[mark].text }}</span>
          </template>
        </span>
        <input
          v-model="assertion.target"
          class="assertion__target"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :title="ORIGINS[assertion.origin]"
          :aria-label="`Cible de l'assertion ${index + 1}`"
        />
        <select
          class="assertion__operator"
          :value="assertion.operator"
          :title="operatorLabel(assertion.operator)"
          :aria-label="`Opérateur de l'assertion ${index + 1}`"
          @change="
            setOperator(assertion, ($event.target as HTMLSelectElement).value as AssertionOperator)
          "
        >
          <option v-for="o in OPERATORS" :key="o.id" :value="o.id">
            {{ operatorLabel(o.id) }}
          </option>
        </select>
        <input
          v-if="!NO_VALUE.has(assertion.operator)"
          class="assertion__value"
          :value="scalarText(assertion.value)"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :aria-label="`Valeur de l'assertion ${index + 1}`"
          @input="setValue(assertion, ($event.target as HTMLInputElement).value)"
        />
        <RowRemoveButton
          class="assertion__remove"
          :label="`Supprimer l'assertion ${index + 1}`"
          @click="remove(index)"
        />
        <AssertionFailure
          v-if="check && mark === 'ko'"
          class="assertion__detail"
          :editor-key="editorKey"
          :check="check"
          :name="assertion.target"
        />
        <span v-else-if="mark === 'ignored'" class="assertion__detail assertion__note"
          >ignorée pour ce résultat</span
        >
      </li>
      <li v-if="awaitsContract" class="assertion assertion--read">
        <span />
        <span class="assertion__text"
          >Conformité au contrat <span class="assertion__note">vérifiée à chaque envoi</span></span
        >
      </li>
      <li
        v-for="{ check, mark, text } in others"
        :key="check.id"
        class="assertion assertion--read"
        :class="[mark && `assertion--${mark}`, { 'assertion--contract': text.kind === 'contract' }]"
      >
        <span class="assertion__lead" :title="mark ? MARKS[mark].text : undefined">
          <template v-if="mark">
            <span class="assertion__mark" aria-hidden="true">{{ MARKS[mark].sign }}</span>
            <span class="visually-hidden">{{ MARKS[mark].text }}</span>
          </template>
        </span>
        <span class="assertion__text">
          <code v-if="text.kind === 'wait'">{{ text.label }}</code>
          <template v-else>{{ text.label }}</template>
          {{ text.operator }}
          <code v-if="text.value">{{ text.value }}</code>
          <span v-if="text.note" class="assertion__note">{{ text.note }}</span>
        </span>
        <AssertionFailure
          v-if="mark === 'ko'"
          class="assertion__detail"
          :editor-key="editorKey"
          :check="check"
          :name="text.label"
        />
        <span v-else-if="mark === 'ignored'" class="assertion__detail assertion__note"
          >ignorée pour ce résultat</span
        >
      </li>
    </ul>
    <p class="assertions__actions">
      <BaseButton class="assertions__add" @click="add">+ Assertion</BaseButton>
      <BaseButton
        v-if="editor?.outcome"
        @click="guard(() => workbench.proposeAssertions(editorKey))"
      >
        Proposer des assertions
      </BaseButton>
    </p>
  </div>
</template>

<style scoped>
.assertions {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  min-width: 0;
}

.assertions__hint {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.assertions__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

/*
 * Une ligne : la marque ou la case, la cible, l'opérateur, la valeur, ×. Elle déborde de 8 px de
 * chaque côté, pour que le fond d'un échec entoure la ligne sans décaler ses colonnes.
 */
.assertion {
  display: grid;
  grid-template-columns: 0.875rem minmax(0, 5fr) minmax(5.5rem, 7.25rem) minmax(0, 4fr) 1.5rem;
  gap: 0.25rem 0.5rem;
  align-items: center;
  margin-inline: -0.5rem;
  padding: 0.3125rem 0.5rem;
  border-radius: var(--radius-md);
  font-size: var(--text-body);
}

.assertion--ko {
  background: var(--color-danger-soft);
}

.assertion__lead {
  display: grid;
  place-items: center;
}

.assertion__lead > * {
  grid-area: 1 / 1;
}

.assertion__mark {
  font-weight: 700;
  color: var(--color-muted);
  pointer-events: none;
}

.assertion--ok .assertion__mark {
  color: var(--color-success);
}

.assertion--ko .assertion__mark {
  color: var(--color-danger);
}

/* La case prend la place de la marque au survol de la ligne et quand elle a le focus. */
.assertion:not(:hover) .assertion__check:not(:focus-visible, :only-child) {
  opacity: 0;
}

.assertion:hover .assertion__check ~ .assertion__mark,
.assertion__check:focus-visible ~ .assertion__mark {
  visibility: hidden;
}

.assertion__target,
.assertion__operator,
.assertion__value {
  box-sizing: border-box;
  min-width: 0;
  min-height: var(--control-sm);
  padding: 0.1875rem 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: var(--text-body) var(--font-mono);
  color: var(--color-text);
  background-color: var(--color-surface);
}

/* La flèche de la liste déroulante garde sa place (styles.css). */
.assertion__operator {
  overflow: hidden;
  padding-right: 1.75rem;
  font-family: inherit;
  text-overflow: ellipsis;
}

.assertion--off :is(.assertion__target, .assertion__operator, .assertion__value) {
  color: var(--color-muted);
}

.assertion__remove {
  grid-column: -2;
}

.assertion__detail {
  grid-column: 2 / -1;
}

/* Un résultat qui n'est pas une ligne de la requête : il se lit seulement. */
.assertion--read {
  min-height: var(--control-sm);
}

.assertion__text {
  grid-column: 2 / -1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.assertion__text code {
  font-family: var(--font-mono);
}

.assertion__note {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.assertions__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
}

:is(.assertion__target, .assertion__operator, .assertion__value):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
