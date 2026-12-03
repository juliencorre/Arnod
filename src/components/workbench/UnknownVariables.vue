<script setup lang="ts">
/**
 * Variables inconnues de l'environnement actif, sous l'adresse d'une requête (5.1-b ter ; étude
 * des parcours, S9). Chacune dit où elle est définie, puis sa valeur et sa portée se saisissent
 * sur place : partagée (écrite dans le projet) ou locale (au coffre de ce poste, valeur masquée).
 * Le cœur propose la portée d'après le nom (`variable_scope` : locale pour un nom de secret) ;
 * rien n'est écrit avant « Ajouter ». « Environnements… » ouvre la page pour aller plus loin.
 */
import { computed, reactive, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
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
const groupId = useId();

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
    <span class="unknown__icon" aria-hidden="true">!</span>
    <ul class="unknown__list">
      <li v-for="({ variable, entry }, index) in rows" :key="variable.name" class="unknown__item">
        <div class="unknown__head">
          <span class="unknown__text">
            <code class="unknown__name">{{ variable.name }}</code> est inconnue dans {{ environment
            }}{{ definedIn(variable) }}.
          </span>
          <!-- « Environnements… » au bout de la première ligne : la saisie garde toute la largeur. -->
          <button v-if="index === 0" type="button" class="unknown__manage" @click="manage">
            Environnements…
          </button>
        </div>
        <form class="unknown__form" @submit.prevent="add(variable, entry)">
          <input
            v-model="entry.value"
            class="unknown__value"
            :type="entry.scope === 'local' ? 'password' : 'text'"
            autocomplete="off"
            spellcheck="false"
            :placeholder="`Valeur dans ${environment}`"
            :aria-label="`Valeur de ${variable.name} dans ${environment}`"
          />
          <fieldset class="unknown__scopes">
            <legend class="visually-hidden">Portée de {{ variable.name }}</legend>
            <label
              v-for="option in SCOPES"
              :key="option.id"
              class="unknown__scope"
              :class="{ 'unknown__scope--on': entry.scope === option.id }"
            >
              <input
                class="visually-hidden"
                type="radio"
                :name="`${groupId}-${variable.name}`"
                :value="option.id"
                :checked="entry.scope === option.id"
                @change="choose(entry, option.id)"
              />
              {{ option.label }}
            </label>
          </fieldset>
          <BaseButton type="submit" :disabled="entry.busy">
            Ajouter<span class="visually-hidden"> {{ variable.name }} à {{ environment }}</span>
          </BaseButton>
        </form>
      </li>
    </ul>
  </div>
</template>

<style scoped>
/* Variables inconnues de l'environnement actif (5.1-b ter). */
.unknown {
  display: flex;
  align-items: flex-start;
  gap: 0.625rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-md);
  font-size: var(--text-body);
  background-color: var(--color-danger-soft);
}

.unknown__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 1.125rem;
  height: 1.125rem;
  margin-top: 0.0625rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-surface);
  background-color: var(--color-danger);
}

.unknown__list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.unknown__item {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 0;
}

.unknown__head {
  display: flex;
  gap: 0.75rem;
  align-items: baseline;
  justify-content: space-between;
  min-width: 0;
}

.unknown__name {
  font-family: var(--font-mono);
  font-weight: 600;
  color: var(--color-danger);
}

.unknown__form {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  align-items: center;
}

.unknown__value {
  box-sizing: border-box;
  flex: 1 1 8rem;
  min-width: 0;
  min-height: var(--control-md);
  padding: 0 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font-family: var(--font-mono);
  font-size: var(--text-body);
  color: var(--color-text);
  background-color: var(--color-surface);
}

.unknown__value:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

/* Partagée | Locale : deux choix d'un même groupe, le choisi en fond accent doux. */
.unknown__scopes {
  display: inline-flex;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
}

.unknown__scope {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: calc(var(--control-md) - 2px);
  padding: 0 0.625rem;
  color: var(--color-muted);
  cursor: pointer;
}

/* Séparation entre les deux choix ; les coins viennent du groupe (overflow). */
.unknown__scope + .unknown__scope {
  border-left: 1px solid var(--color-border-strong);
}

.unknown__scope--on {
  font-weight: 600;
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.unknown__scope:has(:focus-visible) {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.unknown__manage {
  flex: none;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: var(--text-body);
  font-weight: 600;
  color: var(--color-link);
  cursor: pointer;
}

.unknown__manage:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
