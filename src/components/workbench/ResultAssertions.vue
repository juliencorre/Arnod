<script setup lang="ts">
/**
 * Onglet « Assertions » du résultat (étude des parcours, E6 et X2 révisés au § 12 ; écran 5.1-b) :
 * chaque résultat marqué ✓ ou ✕ (jamais la couleur seule), avec sa cible, son opérateur, sa valeur
 * et, sur un échec, son message, « Ignorer pour ce résultat » et « Retirer » (avec « Annuler »).
 * Il couvre aussi la conformité au contrat lié, qui s'ignore mais ne se retire pas, et les
 * `test()` des scripts Bruno, qui n'ont pas de ligne dans l'éditeur : le résultat reste complet
 * quand il est détaché.
 */
import { computed, onMounted } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { useAnomaliesStore } from "@/stores/anomalies";
import { OPERATORS } from "@/lib/assertions";
import { useResponseStore } from "@/stores/response";
import { useWorkbenchStore } from "@/stores/workbench";
import type { AssertionResult } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();

const workbench = useWorkbenchStore();
const response = useResponseStore();
const guard = useGuard();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const checks = computed(() => editor.value?.outcome?.assertions ?? []);
const anomalies = useAnomaliesStore();
/** Anomalie ouverte qui signale déjà cet échec (6.4-a bis) : « Ajouter à ANO-… ». */
const reported = computed(() => {
  const e = editor.value;
  if (!e) return null;
  return anomalies.openFor(e.projectId, e.path, e.outcome?.sent?.environment ?? null);
});

onMounted(() => {
  const e = editor.value;
  if (e) void anomalies.ensure(e.projectId);
});

function createAnomaly(): void {
  const e = editor.value;
  if (e) guard(() => anomalies.startCreate(e.projectId, e.path));
}

function addToAnomaly(id: string): void {
  const e = editor.value;
  if (e) guard(() => anomalies.addTo(e.projectId, id, e.path));
}

/** Identifiant du résultat de conformité au contrat lié (`CONTRACT_CHECK`, R8). */
const CONTRACT_CHECK = "contrat";
/** Cible des résultats des scripts Bruno (`test()`, erreur d'un script). */
const SCRIPT_TARGET = "script";

interface Row {
  check: AssertionResult;
  label: string;
  operator: string;
  value: string;
  /** L'assertion est dans la requête : elle peut en être retirée (R8). */
  removable: boolean;
}

const rows = computed<Row[]>(() =>
  checks.value.map((check) => {
    const written = editor.value?.draft?.assertions.find((a) => a.id === check.id);
    if (check.id === CONTRACT_CHECK) {
      return { check, label: "Conformité au contrat", operator: "", value: "", removable: false };
    }
    if (check.target === SCRIPT_TARGET && !written) {
      return {
        check,
        label: check.actual ?? "script",
        operator: "test du script",
        value: "",
        removable: false,
      };
    }
    const operator = written
      ? (OPERATORS.find((o) => o.id === written.operator)?.label ?? written.operator).replace(
          /^est /,
          "",
        )
      : "";
    const raw = written?.value;
    const value =
      raw === null || raw === undefined
        ? ""
        : `${String(raw)}${written?.target === "responseTime" ? " ms" : ""}`;
    return {
      check,
      label: check.target || (written?.target ?? check.id),
      operator,
      value,
      removable: written !== undefined,
    };
  }),
);

function mark(check: AssertionResult): string {
  if (check.ignored) return "–";
  return check.passed ? "✓" : "✕";
}
</script>

<template>
  <div class="checks">
    <p v-if="rows.length === 0" class="checks__empty">
      Aucune assertion n'a été vérifiée : sans assertion, la requête réussit si le statut est
      inférieur à 400.
    </p>
    <ul v-else class="checks__list" aria-label="Résultat des assertions">
      <li
        v-for="row in rows"
        :key="row.check.id"
        class="check"
        :class="row.check.ignored ? 'check--ignored' : row.check.passed ? 'check--ok' : 'check--ko'"
      >
        <span class="check__mark" aria-hidden="true">{{ mark(row.check) }}</span>
        <span class="visually-hidden">{{
          row.check.ignored ? "Ignorée :" : row.check.passed ? "Réussie :" : "En échec :"
        }}</span>
        <code class="check__target">{{ row.label }}</code>
        <span class="check__operator">{{ row.operator }}</span>
        <code class="check__value">{{ row.value }}</code>
        <p v-if="!row.check.passed && !row.check.ignored" class="check__detail">
          <span v-if="row.check.message" class="check__message">{{ row.check.message }}</span>
          <button
            type="button"
            class="check__link"
            :aria-label="`Ignorer ${row.label} pour ce résultat`"
            @click="guard(() => workbench.ignoreCheck(editorKey, row.check.id))"
          >
            Ignorer pour ce résultat
          </button>
          <button
            v-if="row.removable"
            type="button"
            class="check__link"
            :aria-label="`Retirer l'assertion ${row.label}`"
            @click="guard(() => response.removeAssertion(editorKey, row.check.id))"
          >
            Retirer
          </button>
          <span class="check__anomaly">
            <template v-if="reported">
              <span class="check__reported">Déjà signalé : {{ reported.id }}</span>
              <button type="button" class="check__link" @click="addToAnomaly(reported.id)">
                Ajouter à {{ reported.id }}
              </button>
            </template>
            <button v-else type="button" class="check__link" @click="createAnomaly">
              Créer une anomalie
            </button>
          </span>
        </p>
        <p v-else-if="row.check.ignored" class="check__detail check__detail--muted">
          ignorée pour ce résultat
        </p>
      </li>
    </ul>
    <p class="checks__actions">
      <BaseButton @click="guard(() => workbench.proposeAssertions(editorKey))">
        Proposer des assertions
      </BaseButton>
    </p>
  </div>
</template>

<style scoped>
.checks {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.checks__empty {
  margin: 0;
  color: var(--color-muted);
}

.checks__list {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Une ligne : marque, cible, opérateur, valeur ; le détail d'un échec dessous (5.1-b). */
.check {
  display: grid;
  grid-template-columns: 1rem minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr);
  column-gap: 0.625rem;
  align-items: baseline;
  padding: 0.4375rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: var(--text-body);
  background: var(--color-surface);
}

.check--ko {
  border-color: var(--color-danger);
  background: var(--color-danger-soft);
}

.check__mark {
  font-weight: 600;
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
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
}

.check__value {
  color: var(--color-code-string);
}

.check__operator {
  color: var(--color-muted);
  white-space: nowrap;
}

.check__detail {
  display: flex;
  flex-wrap: wrap;
  grid-column: 2 / -1;
  gap: 0.25rem 1rem;
  align-items: baseline;
  margin: 0.25rem 0 0;
  font-size: var(--text-small);
}

.check__detail--muted {
  color: var(--color-muted);
}

.check__message {
  color: var(--color-danger);
}

/* 6.4-a : « Créer une anomalie » au bout de la ligne en échec. */
.check__anomaly {
  display: flex;
  gap: 0.75rem;
  align-items: baseline;
  margin-left: auto;
}

.check__reported {
  color: var(--color-muted);
}

/* Action textuelle : couleur de lien, graisse 600, sans soulignement (ER3, 4.2-b). */
.check__link {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  cursor: pointer;
}

.check__link:hover {
  text-decoration: underline;
}

.check__link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.checks__actions {
  margin: 0.25rem 0 0;
}
</style>
