<script setup lang="ts">
/**
 * Variables inconnues de l'environnement actif, sous l'adresse d'une requête (5.1-b ter ; étude
 * des parcours, S9 ; docs/plan-requete-allegee.md, RA10) : une ligne chacune. Elle dit où la variable
 * est définie, puis sa valeur et sa portée se saisissent sur place : partagée (écrite dans le
 * projet) ou locale (au coffre de ce poste, valeur masquée). Le cœur propose la portée d'après le
 * nom (`variable_scope` : locale pour un nom de secret) ; rien n'est écrit avant « Ajouter ».
 * « Environnements… » ouvre la page pour aller plus loin.
 */
import { computed, reactive, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import { useInputStore } from "@/stores/input";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { UnknownVariable, VariableScope } from "@/types/ipc";

const props = defineProps<{
  /** Identifiant du bloc, cité par `aria-describedby` de l'adresse. */
  id: string;
  projectId: string;
  /** Environnement actif, où la variable est ajoutée. */
  environment: string;
  variables: UnknownVariable[];
}>();

const workbench = useWorkbenchStore();
const inputs = useInputStore();
const toasts = useToastStore();

/** Les deux portées, dans l'ordre de l'écran. */
const SCOPES: readonly { id: VariableScope; label: string }[] = [
  { id: "shared", label: "Partagée" },
  { id: "local", label: "Locale" },
];

/** Saisie d'une variable inconnue : valeur et portée, en mémoire jusqu'à « Ajouter ». */
interface Entry {
  value: string;
  scope: VariableScope;
  /** Portée choisie par l'utilisateur : la proposition du cœur ne la change plus. */
  chosen: boolean;
  busy: boolean;
}

const entries = reactive<Record<string, Entry>>({});

/** Une saisie par variable inconnue ; la portée proposée par le cœur d'après le nom. */
watch(
  () => props.variables.map((variable) => variable.name),
  (names) => {
    for (const name of Object.keys(entries)) {
      if (!names.includes(name)) Reflect.deleteProperty(entries, name);
    }
    for (const name of names) {
      if (name in entries) continue;
      entries[name] = { value: "", scope: "shared", chosen: false, busy: false };
      void workbench
        .variableScope(name)
        .then((scope) => {
          const entry = entries[name];
          if (entry && !entry.chosen) entry.scope = scope;
        })
        .catch(() => {
          // Proposition indisponible : la portée reste à choisir, rien n'est écrit.
        });
    }
  },
  { immediate: true },
);

const rows = computed(() =>
  props.variables.flatMap((variable) => {
    const entry = entries[variable.name];
    return entry ? [{ variable, entry }] : [];
  }),
);

/** « ; définie dans Local (v2) », ou rien. */
function definedIn(variable: UnknownVariable): string {
  const places = variable.definedIn.map((source) =>
    source.value === null
      ? `${source.environment} (locale)`
      : source.value === ""
        ? source.environment
        : `${source.environment} (${source.value})`,
  );
  return places.length === 0 ? "" : ` ; définie dans ${places.join(", ")}`;
}

function choose(entry: Entry, scope: VariableScope): void {
  entry.scope = scope;
  entry.chosen = true;
}

/** « Ajouter » : la valeur et la portée choisies vont dans l'environnement actif. */
async function add(variable: UnknownVariable, entry: Entry): Promise<void> {
  if (entry.busy) return;
  entry.busy = true;
  try {
    const env = await inputs.declareValue(props.projectId, variable.name, entry.value, entry.scope);
    const where = entry.scope === "local" ? ", valeur au coffre de ce poste" : "";
    toasts.show(`✓ Variable « ${variable.name} » ajoutée à ${env}${where}.`);
  } catch (cause) {
    toasts.showError(cause);
  } finally {
    entry.busy = false;
  }
}

/** « Environnements… » : la page des environnements du projet (3.3-a, AM43). */
function manage(): void {
  void workbench.openEnvironments(props.projectId).catch(toasts.showError);
}
</script>

<template>
  <div :id="id" class="unknown" role="status">
    <ul class="unknown__list">
      <li v-for="({ variable, entry }, index) in rows" :key="variable.name">
        <form class="unknown__form" @submit.prevent="add(variable, entry)">
          <span class="unknown__icon" aria-hidden="true">!</span>
          <span class="unknown__text">
            <code class="unknown__name">{{ variable.name }}</code> est inconnue dans {{ environment
            }}{{ definedIn(variable) }}
          </span>
          <input
            v-model="entry.value"
            class="unknown__value"
            :type="entry.scope === 'local' ? 'password' : 'text'"
            autocomplete="off"
            spellcheck="false"
            placeholder="Valeur"
            :aria-label="`Valeur de ${variable.name} dans ${environment}`"
          />
          <SegmentedControl
            :model-value="entry.scope"
            :label="`Portée de ${variable.name}`"
            :options="SCOPES"
            @update:model-value="choose(entry, $event)"
          />
          <BaseButton type="submit" class="unknown__add" :disabled="entry.busy">
            Ajouter<span class="visually-hidden"> {{ variable.name }} à {{ environment }}</span>
          </BaseButton>
          <!-- Une seule fois, au bout de la première ligne ; les autres gardent sa place. -->
          <button
            type="button"
            class="unknown__manage"
            :class="{ 'unknown__manage--spare': index > 0 }"
            @click="manage"
          >
            Environnements…
          </button>
        </form>
      </li>
    </ul>
  </div>
</template>

<style scoped>
/* Variables inconnues de l'environnement actif (5.1-b ter) : une ligne chacune. */
.unknown {
  padding: 0.5rem 0.625rem;
  border-radius: var(--radius-md);
  background-color: var(--color-danger-soft);
}

.unknown__list {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.unknown__form {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem 0.625rem;
  align-items: center;
}

.unknown__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 1.125rem;
  height: 1.125rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-surface);
  background-color: var(--color-danger);
}

.unknown__text {
  flex: 1 1 12rem;
  min-width: 0;
}

.unknown__name {
  font-family: var(--font-mono);
  font-weight: 600;
  color: var(--color-danger);
}

/* Le champ se resserre avec la page, pour laisser sa place à la phrase. */
.unknown__value {
  flex: 0 1 clamp(9rem, 22%, 14rem);
  min-width: 8rem;
  min-height: var(--control-sm);
  padding: 0.1875rem 0.5rem;
  border-color: var(--color-border);
  font-family: var(--font-mono);
  text-overflow: ellipsis;
}

.unknown__add {
  min-height: var(--control-sm);
}

.unknown__manage {
  flex: none;
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: var(--text-small);
  text-decoration: underline;
  text-underline-offset: 2px;
  color: var(--color-link);
  cursor: pointer;
}

.unknown__manage--spare {
  visibility: hidden;
}

:is(.unknown__value, .unknown__manage):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
