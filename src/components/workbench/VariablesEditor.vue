<script setup lang="ts">
/**
 * Variables tirées d'une requête, à côté de la réponse qu'elles lisent (écran 4.2-b ter,
 * docs/plan-mvp-e-tests-etapes.md, EX1 à EX5) : chaque ligne est une extraction, action
 * OpenCollection `set-variable` après la réponse. Elle range une valeur de la réponse (`body.id`,
 * `headers.Location`, `status`) ou de la requête envoyée (`request.body.ref`) dans une variable que
 * les étapes suivantes du test lisent, sans script. Sous la ligne, la dernière valeur extraite ;
 * dessous, les requêtes qui lisent ces variables.
 *
 * - Portée (AM44) : « le test » (variable d'exécution) ou « l'environnement » (gardée aussi en
 *   variable locale de l'environnement de l'envoi).
 * - « + Variable » met le curseur dans le nom de la ligne ajoutée ; l'aide ne s'affiche que tant
 *   qu'il n'y a aucune variable (X3, X4). Un clic sur une valeur du corps en ajoute une aussi.
 */
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { useGuard } from "@/composables/useGuard";
import { requestPath } from "@/lib/flow";
import { findNode, parentPath } from "@/lib/tree";
import { variableSegments } from "@/lib/variables";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ExtractedValue, Extraction, ExtractionScope, VariableUser } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();

const workbench = useWorkbenchStore();
const guard = useGuard();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const draft = computed(() => editor.value?.draft ?? null);
const extractions = computed(() => draft.value?.extractions ?? []);
/** La réponse d'une requête SOAP se lit en XPath ; les autres, par un chemin du corps. */
const isSoap = computed(() => draft.value?.protocol === "soap");
const users = ref<VariableUser[]>([]);

/** Portées proposées ; celles du schéma écrites ailleurs restent montrées, comme le test. */
const SCOPES: { id: ExtractionScope; label: string }[] = [
  { id: "runtime", label: "le test" },
  { id: "environment", label: "l'environnement" },
];
const OTHER_SCOPES: Record<string, string> = {
  request: "la requête (comme le test)",
  folder: "le dossier (comme le test)",
  collection: "le projet (comme le test)",
};

function scopesOf(extraction: Extraction): { id: ExtractionScope; label: string }[] {
  const other = OTHER_SCOPES[extraction.scope];
  return other === undefined ? SCOPES : [...SCOPES, { id: extraction.scope, label: other }];
}

const root = useTemplateRef<HTMLElement>("root");

function names(): HTMLInputElement[] {
  return [...(root.value?.querySelectorAll<HTMLInputElement>(".vars__name") ?? [])];
}

/** « + Variable » (X4) : une ligne de plus, le curseur dans son nom. */
async function add(): Promise<void> {
  if (!draft.value) return;
  const source = isSoap.value ? "//" : "body.";
  draft.value.extractions.push({ name: "", source, enabled: true, scope: "runtime" });
  await nextTick();
  names().at(-1)?.focus();
}

/** × : la ligne quitte la requête ; le focus reste dans la liste. */
async function remove(index: number): Promise<void> {
  if (!draft.value) return;
  draft.value.extractions.splice(index, 1);
  await nextTick();
  const next =
    names().at(Math.min(index, extractions.value.length - 1)) ??
    root.value?.querySelector<HTMLElement>(".vars__add");
  next?.focus();
}

function nameOf(extraction: Extraction, position: number): string {
  return extraction.name.trim() === "" ? `la ligne ${String(position + 1)}` : extraction.name;
}

/** Ce que le dernier envoi a donné pour une ligne ; `null` avant tout envoi. */
function lastOf(extraction: Extraction): ExtractedValue | null {
  const extracted = editor.value?.outcome?.sent?.extracted ?? [];
  return extracted.find((e) => e.name === extraction.name.trim()) ?? null;
}

/** Requêtes qui lisent ces variables (EX5). */
const read = computed(() =>
  extractions.value.map((e) => e.name.trim()).filter((name) => name !== ""),
);
watch(
  () => [editor.value?.projectId, editor.value?.path, read.value.join("\u0000")] as const,
  async ([projectId, path]) => {
    users.value =
      projectId === undefined || path === undefined || read.value.length === 0
        ? []
        : await workbench.variableUsers(projectId, path, read.value).catch(() => []);
  },
  { immediate: true },
);

/** Numéro de l'étape qui lit la variable, dans le même test. */
function stepOf(user: VariableUser): number | null {
  const current = editor.value;
  if (!current || parentPath(user.path) !== parentPath(current.path)) return null;
  const node = findNode(workbench.trees[current.projectId]?.nodes ?? [], user.path);
  return node?.kind === "request" ? node.step : null;
}

/** L'adresse sans `{{baseUrl}}`, découpée autour des variables lues, pour les colorer. */
function urlParts(user: VariableUser): { text: string; read: boolean }[] {
  return variableSegments(requestPath(user), new Set()).map(({ text, unknown }) => ({
    text,
    read: unknown && user.variables.includes(text.slice(2, -2).trim()),
  }));
}

function open(user: VariableUser): void {
  const projectId = editor.value?.projectId;
  if (projectId !== undefined) guard(() => workbench.openRequest(projectId, user.path));
}
</script>

<template>
  <div ref="root" class="vars">
    <p v-if="extractions.length === 0" class="vars__hint">
      Une variable range une valeur de la réponse (<code>{{
        isSoap ? "//element" : "body.chemin"
      }}</code
      >, <code>headers.Nom</code>, <code>status</code>) à chaque exécution de cette requête ; les
      étapes suivantes du test la reçoivent, sans script.
      <template v-if="!isSoap">Un clic sur une valeur du corps en ajoute une.</template>
    </p>
    <div v-else class="vars__table" role="group" aria-label="Variables extraites">
      <div class="vars__head" aria-hidden="true">
        <span />
        <span>Variable</span>
        <span>Vient de</span>
        <span>Portée</span>
        <span />
      </div>
      <div
        v-for="(extraction, index) in extractions"
        :key="index"
        class="vars__row"
        :class="{ 'vars__row--off': !extraction.enabled }"
      >
        <input
          v-model="extraction.enabled"
          type="checkbox"
          :aria-label="`${extraction.enabled ? 'Désactiver' : 'Activer'} ${nameOf(extraction, index)}`"
        />
        <input
          v-model="extraction.name"
          class="vars__input vars__name"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="nom.de.variable"
          :aria-label="`Nom de la variable, ligne ${String(index + 1)}`"
        />
        <input
          v-model="extraction.source"
          class="vars__input"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :placeholder="isSoap ? '//creditOk' : 'body.id'"
          :aria-label="`Vient de, ligne ${String(index + 1)}`"
        />
        <select
          v-model="extraction.scope"
          class="vars__scope"
          :aria-label="`Portée de ${nameOf(extraction, index)}`"
        >
          <option v-for="scope in scopesOf(extraction)" :key="scope.id" :value="scope.id">
            {{ scope.label }}
          </option>
        </select>
        <RowRemoveButton :label="`Supprimer ${nameOf(extraction, index)}`" @click="remove(index)" />
        <p v-if="lastOf(extraction)" class="vars__last">
          Dernière valeur :
          <code
            class="vars__value"
            :class="{ 'vars__value--missing': lastOf(extraction)?.value === null }"
            :title="lastOf(extraction)?.message ?? lastOf(extraction)?.value ?? undefined"
            >{{ lastOf(extraction)?.value ?? "absente" }}</code
          >
        </p>
      </div>
    </div>
    <p class="vars__actions">
      <BaseButton class="vars__add" @click="add">+ Variable</BaseButton>
    </p>

    <template v-if="users.length > 0">
      <h3 class="vars__title">
        Utilisée par <span class="vars__count">{{ users.length }}</span>
      </h3>
      <ul class="vars__users">
        <li v-for="user in users" :key="user.path">
          <button type="button" class="vars__user" @click="open(user)">
            <span class="vars__step">{{ stepOf(user) }}</span>
            <span class="vars__method" :class="`vars__method--${user.method.toLowerCase()}`">{{
              user.method
            }}</span>
            <span class="vars__user-name">{{ user.name }}</span>
            <code class="vars__user-url" :title="user.url"
              ><span
                v-for="(part, index) in urlParts(user)"
                :key="index"
                :class="{ vars__read: part.read }"
                >{{ part.text }}</span
              ></code
            >
          </button>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.vars {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  min-width: 0;
}

.vars__hint,
.vars__actions {
  margin: 0;
}

.vars__hint {
  color: var(--color-muted);
}

.vars__table {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.vars__head,
.vars__row {
  display: grid;
  grid-template-columns: 0.875rem minmax(0, 1fr) minmax(0, 1fr) 7.25rem 1.5rem;
  gap: 0.125rem 0.5rem;
  align-items: center;
}

.vars__head,
.vars__title {
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.vars__row--off :is(.vars__input, .vars__value) {
  color: var(--color-muted);
}

.vars__input {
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

.vars__name {
  font-weight: 600;
  color: var(--color-link);
}

.vars__scope {
  min-width: 0;
  min-height: var(--control-sm);
  font-size: var(--text-body);
}

.vars__last {
  grid-column: 2 / -1;
  margin: 0;
  padding-left: 0.5rem;
  overflow: hidden;
  font-size: var(--text-small);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
}

.vars__value {
  font-family: var(--font-mono);
  color: var(--color-success);
}

.vars__value--missing {
  color: var(--color-danger);
}

.vars__title {
  margin: 0.25rem 0 0;
}

.vars__count {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  background: var(--color-chip);
}

.vars__users {
  display: flex;
  flex-direction: column;
  margin: -0.375rem 0 0;
  padding: 0;
  list-style: none;
}

.vars__users > li {
  border-bottom: 1px solid var(--color-border);
}

.vars__user {
  display: grid;
  grid-template-columns: 1rem 3.25rem minmax(0, 1fr) minmax(0, 1.2fr);
  gap: 0.5rem;
  align-items: center;
  width: 100%;
  min-height: var(--control-md);
  padding: 0;
  border: 0;
  font: inherit;
  text-align: left;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.vars__user:hover .vars__user-name {
  text-decoration: underline;
}

.vars__step {
  font-size: var(--text-small);
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--color-muted);
}

.vars__method {
  font: 700 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.vars__method--get {
  color: var(--color-success);
}

.vars__method--post,
.vars__method--put,
.vars__method--patch {
  color: var(--color-link);
}

.vars__method--delete {
  color: var(--color-danger);
}

.vars__user-name,
.vars__user-url {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vars__user-url {
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.vars__read {
  color: var(--color-link);
}

:is(.vars__input, .vars__user):focus-visible,
.vars__row input[type="checkbox"]:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
