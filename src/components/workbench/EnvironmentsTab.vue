<script setup lang="ts">
/**
 * Page des environnements d'un projet (3.3-a, AM43 ; docs/plan-meme-barre.md, MB9), dans un onglet.
 * Sa barre : le projet, combien d'environnements dans la chaîne, « Copier depuis un autre projet… »
 * sous « ⋯ », « + Variable ▾ ». La liste, réordonnée par ⋮⋮ (glisser, ↑ ↓ sur la poignée), marque
 * l'actif et finit par « + Nouvel environnement ». L'environnement choisi : son nom, « Utiliser »
 * (ou « actif »), sa protection, un seul tableau de variables avec leur portée (partagée : dans le
 * projet ; locale : sur ce poste, au coffre), le certificat client s'il en attend un, son dernier
 * run ; sa couleur, un certificat et « Supprimer » sont sous son propre « ⋯ ».
 *
 * L'environnement s'enregistre seul (ER2) : changer d'environnement ou fermer l'onglet
 * enregistre d'abord ce qui attend. Une valeur locale s'enregistre quand on quitte son champ.
 *
 * Défaut 1 de l'étude des parcours : une ligne ajoutée reste hors du brouillon tant que son nom
 * et sa portée ne sont pas fixés (on quitte la ligne, ou Entrée) ; rien d'elle n'est écrit avant.
 * Un nom de secret fait proposer la portée locale (`variable_scope`, règle du cœur).
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  useTemplateRef,
  watch,
} from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import EditableTitle from "@/components/ui/EditableTitle.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import MoreMenu from "@/components/ui/MoreMenu.vue";
import PageBar from "@/components/ui/PageBar.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import SaveState from "@/components/ui/SaveState.vue";
import SplitButton from "@/components/ui/SplitButton.vue";
import ClientCertCard from "@/components/workbench/ClientCertCard.vue";
import CopyEnvironmentsDialog from "@/components/workbench/CopyEnvironmentsDialog.vue";
import NewEnvironmentDialog from "@/components/workbench/NewEnvironmentDialog.vue";
import { useAutosave } from "@/composables/useAutosave";
import { useNarrow } from "@/composables/useNarrow";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { ENVIRONMENT_COLORS, envHost, envSwatch } from "@/lib/environments";
import { formatFinished } from "@/lib/format";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { EnvironmentDoc, EnvironmentUsage, EnvironmentView, VariableScope } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

const workbench = useWorkbenchStore();
const toasts = useToastStore();
const ids = {
  title: useId(),
  variables: useId(),
  usage: useId(),
  handleHint: useId(),
};
/** Largeur, en rem, sous laquelle la liste passe au-dessus de l'environnement choisi. */
const NARROW_REM = 40;
const root = useTemplateRef<HTMLElement>("root");
const listRef = useTemplateRef<HTMLElement>("list");
const formRef = useTemplateRef<HTMLElement>("form");
const certificate = useTemplateRef<InstanceType<typeof ClientCertCard>>("certificate");
const narrow = useNarrow(() => root.value, NARROW_REM);

const crumbs = usePageCrumbs();
const from = computed(() => [crumbs.ofProject(props.projectId)]);
const view = computed(() => workbench.environments[props.projectId] ?? null);
const list = computed(() => view.value?.environments ?? []);

const editing = ref<string | null>(null);
const draft = ref<EnvironmentDoc | null>(null);
/** Valeurs locales saisies, enregistrées quand on quitte le champ. */
const localValues = ref<Record<string, string>>({});
const error = ref<string | null>(null);
const creating = ref(false);
const copying = ref(false);
const usage = ref<EnvironmentUsage[]>([]);

const current = computed<EnvironmentView | null>(
  () => list.value.find((e) => e.name === editing.value) ?? null,
);
/** L'environnement choisi est l'actif du projet (S8) : « actif » au lieu de « Utiliser ». */
const isActive = computed(() => editing.value !== null && view.value?.active === editing.value);

// --- Enregistrement ----------------------------------------------------------------------

/** Enregistre le brouillon (une copie : la saisie peut continuer pendant l'appel). */
async function saveDraft(): Promise<void> {
  const doc = draft.value;
  if (!doc) return;
  const sent = JSON.parse(JSON.stringify(doc)) as EnvironmentDoc;
  await workbench.saveEnvironment(props.projectId, sent, editing.value);
  editing.value = sent.name;
}

const autosave = useAutosave(() => draft.value, saveDraft);
const saveState = autosave.state;
const saveError = autosave.error;

/** Valeur locale lisible : déjà en clair sur ce poste (une valeur extraite, Q10). */
function clearValue(env: EnvironmentView | null, name: string): string | null {
  const local = env?.localVars.find((v) => v.name === name);
  return local && !local.secret ? local.value : null;
}

function load(env: EnvironmentView | undefined): void {
  error.value = null;
  pending.value = [];
  if (!env) {
    editing.value = null;
    draft.value = null;
    localValues.value = {};
    autosave.reset();
    return;
  }
  editing.value = env.name;
  draft.value = {
    name: env.name,
    color: env.color,
    protected: env.protected,
    variables: env.variables.map((v) => ({ ...v })),
    locals: [...env.locals],
  };
  localValues.value = Object.fromEntries(env.locals.map((n) => [n, clearValue(env, n) ?? ""]));
  autosave.reset();
}

async function loadUsage(): Promise<void> {
  usage.value = await workbench.environmentUsage(props.projectId).catch(() => []);
}

onMounted(async () => {
  if (!view.value) await workbench.refreshEnvironments(props.projectId).catch(toasts.showError);
  const focus = workbench.environmentFocus;
  const wanted =
    focus?.projectId === props.projectId ? focus.name : (view.value?.active ?? undefined);
  if (focus?.projectId === props.projectId) workbench.environmentFocus = null;
  load(list.value.find((e) => e.name === wanted) ?? list.value[0]);
  if (focus?.projectId === props.projectId) await focusSecret(focus.secret);
  await loadUsage();
});

/** Curseur dans la valeur de la variable locale `name` (secret à renseigner, 7.1-e, S19). */
async function focusSecret(name: string | null): Promise<void> {
  if (name === null) return;
  await nextTick();
  const inputs = formRef.value?.querySelectorAll<HTMLInputElement>("input[data-local]") ?? [];
  Array.from(inputs)
    .find((input) => input.dataset.local === name)
    ?.focus();
}

/** Ouverte une seconde fois sur un environnement (après sa création ailleurs) : il est choisi. */
watch(
  () => workbench.environmentFocus,
  async (focus) => {
    if (focus?.projectId !== props.projectId) return;
    workbench.environmentFocus = null;
    const env = list.value.find((e) => e.name === focus.name);
    if (env && (await settle())) {
      load(env);
      await focusSecret(focus.secret);
    }
  },
);

/** Un environnement retiré ailleurs (autre fenêtre, « Annuler ») : la page suit la liste. */
watch(list, (all) => {
  if (
    editing.value !== null &&
    !all.some((e) => e.name === editing.value) &&
    saveState.value === "saved"
  )
    load(all[0]);
});

onBeforeUnmount(() => {
  void settle();
});

async function guard(work: () => Promise<void>): Promise<void> {
  error.value = null;
  try {
    await work();
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  }
}

/** Passe à l'environnement `env` après avoir enregistré celui qui est ouvert. */
async function select(env: EnvironmentView): Promise<void> {
  if (await settle()) load(env);
}

// --- En-tête et liste ----------------------------------------------------------------------

/** « + Nouvel environnement » : ce qui attend est enregistré, puis la fenêtre de création. */
async function create(): Promise<void> {
  if (await settle()) creating.value = true;
}

function onCreated(name: string): void {
  creating.value = false;
  load(list.value.find((e) => e.name.toLowerCase() === name.toLowerCase()));
}

/** « ⋯ » de la page : ce qui vaut pour toute la chaîne. */
const pageMenu: MenuItem[] = [{ id: "copy", label: "Copier depuis un autre projet…" }];

async function copy(): Promise<void> {
  if (await settle()) copying.value = true;
}

function onCopied(name: string): void {
  copying.value = false;
  load(list.value.find((e) => e.name === name));
}

/** Ordre de la chaîne : `name` retiré puis remis à la place `index`. */
function moved(name: string, index: number): string[] {
  const names = list.value.map((e) => e.name).filter((n) => n !== name);
  names.splice(Math.max(0, Math.min(index, names.length)), 0, name);
  return names;
}

async function reorder(names: string[], focus: string | null): Promise<void> {
  if (!(await settle())) return;
  await guard(() => workbench.reorderEnvironments(props.projectId, names));
  if (focus === null) return;
  await nextTick();
  listRef.value
    ?.querySelector<HTMLElement>(`.envs__handle[data-name="${CSS.escape(focus)}"]`)
    ?.focus();
}

/** ↑ ↓ sur la poignée : l'environnement monte ou descend d'un rang (équivalent du glisser). */
function onHandleKey(event: KeyboardEvent, env: EnvironmentView, index: number): void {
  const delta = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
  if (delta === 0) return;
  event.preventDefault();
  const target = index + delta;
  if (target < 0 || target >= list.value.length) return;
  void reorder(moved(env.name, target), env.name);
}

let dragged: string | null = null;
const dropping = ref<{ name: string; where: "before" | "after" } | null>(null);

function onDragStart(event: DragEvent, env: EnvironmentView): void {
  dragged = env.name;
  event.dataTransfer?.setData("text/plain", env.name);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

function onDragOver(event: DragEvent, env: EnvironmentView): void {
  if (dragged === null || dragged === env.name) return;
  event.preventDefault();
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const ratio = box.height > 0 ? (event.clientY - box.top) / box.height : 0.5;
  dropping.value = { name: env.name, where: ratio < 0.5 ? "before" : "after" };
}

function onDrop(event: DragEvent, index: number): void {
  const source = dragged;
  const where = dropping.value?.where ?? "before";
  dragged = null;
  dropping.value = null;
  if (source === null) return;
  event.preventDefault();
  const from = list.value.findIndex((e) => e.name === source);
  const at = (where === "before" ? index : index + 1) - (from >= 0 && from < index ? 1 : 0);
  void reorder(moved(source, at), null);
}

function onDragEnd(): void {
  dragged = null;
  dropping.value = null;
}

// --- Environnement choisi ------------------------------------------------------------------

/**
 * « ⋯ » de l'environnement choisi (MB9) : sa couleur, un premier certificat client, « Supprimer ».
 * Une fois attendu ou importé, le certificat a sa place dans la page.
 */
const environmentMenu = computed<MenuItem[]>(() => [
  {
    id: "color",
    label: "Couleur",
    children: ENVIRONMENT_COLORS.map(([id, label]) => ({
      id: `color:${id}`,
      label,
      radio: true,
      checked: draft.value?.color === id,
      swatch: envSwatch(id),
    })),
  },
  ...(certificate.value?.shown === false
    ? [{ id: "certificate", label: "+ Certificat client…" }]
    : []),
  { id: "delete", label: "Supprimer", tone: "danger", separatorBefore: true },
]);

function onEnvironmentMenu(id: string): void {
  if (id === "delete") void remove();
  else if (id === "certificate") certificate.value?.choose();
  else if (draft.value) draft.value.color = id.slice("color:".length);
}

/** Nom validé par Entrée ou à la sortie du titre (EditableTitle), puis enregistré. */
async function rename(name: string): Promise<void> {
  if (!draft.value) return;
  draft.value.name = name;
  await autosave.flush();
}

/** « Utiliser » (S8) : l'environnement choisi devient l'actif du projet. */
async function use(): Promise<void> {
  if (!(await settle())) return;
  const name = editing.value;
  if (name !== null) await guard(() => workbench.selectEnvironment(props.projectId, name));
}

const variableCount = computed(
  () => (draft.value?.variables.length ?? 0) + (draft.value?.locals.length ?? 0),
);

/** « + Variable ▾ » : l'autre façon d'ajouter une variable. */
const ADD_ITEMS: MenuItem[] = [
  { id: "local", label: "+ Variable locale", hint: "Sa valeur reste au coffre de ce poste." },
];

function rowName(name: string, position: number): string {
  return name.trim() === "" ? `la variable ${String(position + 1)}` : name;
}

// --- Lignes ajoutées (défaut 1, S9, X4) ---------------------------------------------------

/** Ligne ajoutée, hors du brouillon tant que son nom et sa portée ne sont pas fixés. */
interface PendingVariable {
  id: number;
  name: string;
  value: string;
  scope: VariableScope;
  /** Portée choisie (« + Variable locale » ou la liste) : le nom ne la change plus. */
  chosen: boolean;
}

const pending = ref<PendingVariable[]>([]);
let pendingCount = 0;
/** Dernière portée demandée au cœur, par ligne : une réponse plus ancienne est ignorée. */
const scopeAsked = new Map<number, number>();
let scopeTicket = 0;
/** Lignes en cours d'enregistrement : la sortie de la ligne et Entrée ne l'écrivent qu'une fois. */
const committing = new Map<number, Promise<void>>();

/** « + Variable » ou « + Variable locale » : une ligne ajoutée, le curseur dans son nom (X4). */
async function addPending(local: boolean): Promise<void> {
  const row: PendingVariable = {
    id: ++pendingCount,
    name: "",
    value: "",
    scope: local ? "local" : "shared",
    chosen: local,
  };
  pending.value.push(row);
  await nextTick();
  formRef.value
    ?.querySelector<HTMLInputElement>(`[data-pending="${String(row.id)}"] input`)
    ?.focus();
}

/** Ligne `id` telle qu'elle est dans la liste réactive. */
function pendingRow(id: number): PendingVariable | undefined {
  return pending.value.find((row) => row.id === id);
}

/** Portée proposée par le cœur pour `name` ; locale si la question échoue (rien en clair). */
function scopeFor(name: string): Promise<VariableScope> {
  return workbench.variableScope(name).catch(() => "local" as const);
}

/** Le nom change : la portée proposée suit, tant que l'utilisateur ne l'a pas choisie (S9). */
async function onPendingName(id: number): Promise<void> {
  const row = pendingRow(id);
  if (!row || row.chosen) return;
  const ticket = ++scopeTicket;
  scopeAsked.set(id, ticket);
  const name = row.name.trim();
  const scope = name === "" ? "shared" : await scopeFor(name);
  const now = pendingRow(id);
  if (now && !now.chosen && scopeAsked.get(id) === ticket) now.scope = scope;
}

function onPendingScope(event: Event, id: number): void {
  const row = pendingRow(id);
  if (!row) return;
  row.scope = (event.target as HTMLSelectElement).value === "local" ? "local" : "shared";
  row.chosen = true;
}

/** La ligne perd le focus au profit d'un élément hors d'elle : son nom et sa portée sont fixés. */
function onPendingFocusOut(event: FocusEvent, id: number): void {
  const next = event.relatedTarget;
  if (next instanceof Node && (event.currentTarget as HTMLElement).contains(next)) return;
  void commitPending(id);
}

/** Entrée : la ligne est enregistrée ; dans la valeur, une autre ligne de même portée suit (X4). */
async function onPendingEnter(id: number, again: boolean): Promise<void> {
  const scope = pendingRow(id)?.scope;
  await commitPending(id);
  if (again && scope !== undefined && !pendingRow(id)) await addPending(scope === "local");
}

function dropPending(id: number): void {
  pending.value = pending.value.filter((row) => row.id !== id);
}

/** Enregistre la ligne `id` (une fois à la fois) : rien sans nom. */
function commitPending(id: number): Promise<void> {
  const running = committing.get(id);
  if (running) return running;
  const work = writePending(id).finally(() => committing.delete(id));
  committing.set(id, work);
  return work;
}

/**
 * Le nom et la portée de la ligne `id` sont fixés : elle rejoint le brouillon. Partagée, sa valeur
 * part avec lui dans le projet ; locale, le nom seul est déclaré, la valeur va au coffre.
 */
async function writePending(id: number): Promise<void> {
  const row = pendingRow(id);
  const doc = draft.value;
  if (!row || !doc) return;
  const name = row.name.trim();
  if (name === "") return;
  if (doc.variables.some((v) => v.name === name) || doc.locals.includes(name)) {
    error.value = `La variable « ${name} » existe déjà dans cet environnement.`;
    return;
  }
  const proposed = row.chosen ? row.scope : await scopeFor(name);
  const fixed = pendingRow(id);
  // Ligne retirée, environnement quitté ou nom changé pendant la question : rien n'est écrit.
  if (!fixed || draft.value !== doc || fixed.name.trim() !== name) return;
  const scope = fixed.chosen ? fixed.scope : proposed;
  pending.value = pending.value.filter((r) => r.id !== id);
  error.value = null;
  if (scope === "shared") {
    doc.variables.push({ name, value: fixed.value });
    return;
  }
  doc.locals.push(name);
  localValues.value[name] = fixed.value;
  if (fixed.value !== "") await saveLocal(name);
  else await autosave.flush();
}

/** Enregistre les lignes ajoutées complètes, puis le brouillon : avant de quitter l'environnement. */
async function settle(): Promise<boolean> {
  for (const row of [...pending.value]) await commitPending(row.id);
  return autosave.flush();
}

function removeVariable(index: number): void {
  draft.value?.variables.splice(index, 1);
}

function removeLocal(index: number): void {
  draft.value?.locals.splice(index, 1);
}

/** Valeur d'une variable locale : au coffre, sauf une valeur déjà en clair sur ce poste (Q10). */
async function saveLocal(name: string): Promise<void> {
  const env = editing.value;
  const value = localValues.value[name] ?? "";
  const clear = clearValue(current.value, name);
  if (env === null || value === (clear ?? "")) return;
  if (!(await autosave.flush())) return;
  const secret = clear === null;
  await guard(async () => {
    await workbench.setLocal(props.projectId, env, name, value, secret);
    if (secret) {
      localValues.value[name] = "";
      toasts.show(`Valeur de « ${name} » rangée dans le coffre du système.`);
    }
  });
}

/** Portée « locale » : le nom reste déclaré dans le projet, la valeur va au coffre (Q10). */
async function toLocal(index: number): Promise<void> {
  const doc = draft.value;
  const variable = doc?.variables[index];
  if (!doc || !variable) return;
  const name = variable.name.trim();
  if (name === "" || doc.locals.includes(name)) return;
  doc.variables.splice(index, 1);
  doc.locals.push(name);
  localValues.value[name] = variable.value;
  if (variable.value !== "") await saveLocal(name);
  else await autosave.flush();
}

/** Portée « partagée » : la variable revient dans le projet ; une valeur au coffre est à saisir. */
async function toShared(index: number): Promise<void> {
  const doc = draft.value;
  const name = doc?.locals[index];
  if (!doc || name === undefined) return;
  const clear = clearValue(current.value, name);
  doc.locals.splice(index, 1);
  doc.variables.push({ name, value: clear ?? "" });
  if (clear === null && current.value?.localVars.some((v) => v.name === name && v.hasValue)) {
    toasts.show(`La valeur de « ${name} » reste au coffre : saisissez-la pour la partager.`);
  }
  await autosave.flush();
}

function onScope(event: Event, index: number, from: "shared" | "local"): void {
  const to = (event.target as HTMLSelectElement).value;
  if (to === from) return;
  void (from === "shared" ? toLocal(index) : toShared(index));
}

function localPlaceholder(name: string): string {
  return current.value?.localVars.find((v) => v.name === name)?.hasValue
    ? "•••• (au coffre)"
    : "Valeur à saisir";
}

/** « Utilisation » (Q8) : dernier run sur l'environnement que le cœur garde. */
const usageText = computed(() => {
  const found = usage.value.find((u) => u.environment === editing.value);
  if (!found) return "Aucun run sur cet environnement pour l'instant.";
  const what =
    found.contract !== null
      ? `du contrat « ${found.contract} »`
      : found.folder === ""
        ? "du projet"
        : `du dossier « ${found.folder} »`;
  const number = found.number > 0 ? ` n° ${String(found.number)}` : "";
  return `Dernier run${number} ${what}, ${formatFinished(found.startedAt)}.`;
});

async function remove(): Promise<void> {
  if (!(await settle())) return;
  const name = editing.value;
  if (name === null) return;
  await guard(async () => {
    await workbench.deleteEnvironment(props.projectId, name);
    load(list.value[0]);
  });
}
</script>

<template>
  <section ref="root" class="page envs" :aria-labelledby="ids.title">
    <PageBar
      :title-id="ids.title"
      title="Environnements"
      :crumbs="from"
      :menu="pageMenu"
      menu-label="Actions sur les environnements"
      @menu="copy"
    >
      <template #facts="{ narrow: tight }">
        <BarFact v-if="!tight" class="envs__count" :text="`${list.length} dans la chaîne`" />
      </template>
      <template #actions>
        <SaveState :state="saveState" :error="saveError" @retry="autosave.flush()" />
      </template>
      <template #main>
        <SplitButton
          v-if="draft"
          variant="primary"
          label="+ Variable"
          other="Ajouter une autre variable"
          :items="ADD_ITEMS"
          @press="addPending(false)"
          @select="addPending(true)"
        />
        <BaseButton v-else variant="primary" @click="create">+ Nouvel environnement</BaseButton>
      </template>
    </PageBar>

    <div class="page__split" :class="{ 'page__split--stacked': narrow }">
      <div class="page__list envs__side">
        <p :id="ids.handleHint" class="visually-hidden">
          L'ordre de la liste est la chaîne de validation. Flèches haut et bas pour déplacer
          l'environnement dans la chaîne ; ou glisser.
        </p>
        <ol ref="list" class="envs__list" aria-label="Environnements du projet">
          <li
            v-for="(env, index) in list"
            :key="env.name"
            class="envs__entry"
            :class="dropping?.name === env.name && `envs__entry--${dropping.where}`"
            @dragover="onDragOver($event, env)"
            @dragleave="dropping = null"
            @drop="onDrop($event, index)"
          >
            <button
              type="button"
              class="envs__handle"
              draggable="true"
              :data-name="env.name"
              :aria-label="`Déplacer ${env.name}`"
              :aria-describedby="ids.handleHint"
              title="Glisser pour réordonner la chaîne"
              @dragstart="onDragStart($event, env)"
              @dragend="onDragEnd"
              @keydown="onHandleKey($event, env, index)"
            >
              ⋮⋮
            </button>
            <button
              type="button"
              class="page__item envs__item"
              :aria-current="env.name === editing"
              @click="select(env)"
            >
              <span class="envs__number" aria-hidden="true">{{ index + 1 }}</span>
              <span class="envs__swatch" :style="{ background: envSwatch(env.color) }" />
              <span class="envs__item-text">
                <span class="envs__item-name">{{ env.name }}</span>
                <span v-if="envHost(env)" class="envs__item-host">{{ envHost(env) }}</span>
              </span>
              <span class="envs__item-marks">
                <span v-if="env.name === view?.active" class="envs__active">actif</span>
                <span v-if="env.protected" class="envs__item-meta">protégé</span>
              </span>
            </button>
          </li>
        </ol>
        <BaseButton v-if="draft" variant="link" class="envs__new" @click="create">
          + Nouvel environnement
        </BaseButton>
      </div>

      <form
        v-if="draft"
        ref="form"
        class="page__detail envs__form"
        novalidate
        @submit.prevent="autosave.flush()"
      >
        <div class="envs__name-row">
          <span class="envs__swatch" :style="{ background: envSwatch(draft.color) }" />
          <h3 class="envs__env-title">
            <EditableTitle :name="draft.name" label="Nom de l'environnement" @commit="rename" />
          </h3>
          <span v-if="isActive" class="envs__active">actif</span>
          <BaseButton v-else @click="use">Utiliser</BaseButton>
          <MoreMenu
            class="envs__more"
            edge
            :items="environmentMenu"
            :label="`Actions sur l'environnement ${draft.name}`"
            @select="onEnvironmentMenu"
          />
        </div>
        <label class="envs__check">
          <input v-model="draft.protected" type="checkbox" />
          <span>Demander une confirmation avant POST, PUT, PATCH et DELETE</span>
        </label>

        <div class="page__part">
          <h4 :id="ids.variables">
            Variables <span class="page__count">{{ variableCount }}</span>
          </h4>
          <HelpButton label="À propos des variables et de leur portée">
            <p>
              Utilisables partout avec <code v-pre>{{ nom }}</code>.
            </p>
            <p>Partagée : enregistrée dans le projet, envoyée à l'équipe avec lui.</p>
            <p>
              Locale : rangée dans le coffre du système de ce poste, jamais envoyée. Un nom de
              secret (jeton, mot de passe, clé) est proposé en locale.
            </p>
            <p v-if="certificate?.shown">
              Certificat client : présenté aux serveurs nommés, gardé dans le coffre du système de
              ce poste, jamais envoyé. L'équipe voit qu'un certificat est attendu, chacun importe le
              sien.
            </p>
          </HelpButton>
        </div>
        <p v-if="variableCount + pending.length === 0" class="envs__none">Aucune variable.</p>
        <div v-else class="page__card">
          <table class="page__table envs__table" :aria-labelledby="ids.variables">
            <thead>
              <tr>
                <th scope="col">Variable</th>
                <th scope="col">Valeur</th>
                <th scope="col">Portée</th>
                <th scope="col"><span class="visually-hidden">Retirer</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(variable, index) in draft.variables" :key="`p${index}`">
                <td>
                  <input
                    v-model="variable.name"
                    class="field--quiet"
                    type="text"
                    spellcheck="false"
                    :aria-label="`Nom de la variable ${index + 1}`"
                  />
                </td>
                <td>
                  <input
                    v-model="variable.value"
                    class="field--quiet"
                    type="text"
                    spellcheck="false"
                    :aria-label="`Valeur de ${rowName(variable.name, index)}`"
                  />
                </td>
                <td>
                  <select
                    class="envs__scope envs__scope--shared"
                    value="shared"
                    :aria-label="`Portée de ${rowName(variable.name, index)}`"
                    @change="onScope($event, index, 'shared')"
                  >
                    <option value="shared">partagée</option>
                    <option value="local">locale</option>
                  </select>
                </td>
                <td>
                  <RowRemoveButton
                    :label="`Supprimer ${rowName(variable.name, index)}`"
                    @click="removeVariable(index)"
                  />
                </td>
              </tr>
              <tr v-for="(name, index) in draft.locals" :key="`l${name}`">
                <td>
                  <code class="envs__local-name">{{ name }}</code>
                </td>
                <td>
                  <input
                    v-model="localValues[name]"
                    class="field--quiet"
                    :data-local="name"
                    :type="clearValue(current, name) === null ? 'password' : 'text'"
                    autocomplete="off"
                    :placeholder="localPlaceholder(name)"
                    :aria-label="`Valeur de ${name}`"
                    @change="saveLocal(name)"
                    @keydown.enter.prevent="saveLocal(name)"
                  />
                </td>
                <td>
                  <select
                    class="envs__scope envs__scope--local"
                    value="local"
                    :aria-label="`Portée de ${name}`"
                    @change="onScope($event, index, 'local')"
                  >
                    <option value="shared">partagée</option>
                    <option value="local">locale</option>
                  </select>
                </td>
                <td>
                  <RowRemoveButton :label="`Supprimer ${name}`" @click="removeLocal(index)" />
                </td>
              </tr>
              <!-- Défaut 1 : une ligne ajoutée n'est écrite qu'une fois son nom et sa portée fixés,
                 quand on la quitte ou par Entrée. -->
              <tr
                v-for="row in pending"
                :key="`n${row.id}`"
                class="envs__pending"
                :data-pending="row.id"
                @focusout="onPendingFocusOut($event, row.id)"
              >
                <td>
                  <input
                    v-model="row.name"
                    type="text"
                    spellcheck="false"
                    autocomplete="off"
                    placeholder="nom"
                    aria-label="Nom de la nouvelle variable"
                    @input="onPendingName(row.id)"
                    @keydown.enter.prevent="onPendingEnter(row.id, false)"
                  />
                </td>
                <td>
                  <input
                    v-model="row.value"
                    :type="row.scope === 'local' ? 'password' : 'text'"
                    spellcheck="false"
                    autocomplete="off"
                    :placeholder="row.scope === 'local' ? 'valeur masquée' : 'valeur'"
                    :aria-label="`Valeur de ${row.name.trim() || 'la nouvelle variable'}`"
                    @keydown.enter.prevent="onPendingEnter(row.id, true)"
                  />
                </td>
                <td>
                  <select
                    class="envs__scope"
                    :class="`envs__scope--${row.scope}`"
                    :value="row.scope"
                    :aria-label="`Portée de ${row.name.trim() || 'la nouvelle variable'}`"
                    @change="onPendingScope($event, row.id)"
                  >
                    <option value="shared">partagée</option>
                    <option value="local">locale</option>
                  </select>
                </td>
                <td>
                  <RowRemoveButton
                    :label="`Retirer ${row.name.trim() || 'la nouvelle variable'}`"
                    @click="dropPending(row.id)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="error ?? saveError" class="envs__error" role="alert">{{ error ?? saveError }}</p>

        <ClientCertCard
          v-if="editing !== null"
          ref="certificate"
          :project-id="projectId"
          :environment="editing"
        />

        <h4 :id="ids.usage" class="page__part">Utilisation</h4>
        <p class="envs__usage" :aria-labelledby="ids.usage">{{ usageText }}</p>
      </form>
    </div>
  </section>
  <NewEnvironmentDialog
    v-if="creating"
    :open="creating"
    :project-id="projectId"
    @close="creating = false"
    @created="onCreated"
  />
  <CopyEnvironmentsDialog
    v-if="copying"
    :open="copying"
    :project-id="projectId"
    @close="copying = false"
    @copied="onCopied"
  />
</template>

<style scoped>
/* Assez large pour un nom d'environnement et sa marque. */
.envs__side {
  width: clamp(15rem, 30%, 20rem);
}

.envs__new {
  margin: 0.375rem 0 0 0.5rem;
}

.envs__list {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.envs__entry {
  display: flex;
  align-items: center;
  gap: 0.125rem;
  border-radius: var(--radius-md);
}

.envs__entry--before {
  box-shadow: inset 0 2px 0 var(--color-accent);
}

.envs__entry--after {
  box-shadow: inset 0 -2px 0 var(--color-accent);
}

.envs__handle {
  display: inline-grid;
  flex: none;
  place-items: center;
  min-width: var(--control-xs);
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: inherit;
  color: var(--color-muted);
  cursor: grab;
}

.envs__handle:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.envs__number {
  flex: none;
  width: 1rem;
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.envs__swatch {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--radius-sm);
}

.envs__item-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.envs__item-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.envs__item-host {
  overflow: hidden;
  font: var(--text-small) var(--font-mono);
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
}

.envs__item-marks {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 0.125rem;
  align-items: flex-end;
}

.envs__item-meta {
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

/* L'environnement actif (S8) : marque neutre, jamais la couleur seule. */
.envs__active {
  flex: none;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
  background: var(--color-chip);
}

.envs__form {
  gap: 0.75rem;
  padding: 0.75rem 1.25rem 1.25rem;
}

.envs__form > * {
  flex: none;
}

.envs__name-row {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  min-width: 0;
}

/* « ⋯ » de l'environnement, au bord droit de sa ligne. */
.envs__name-row > :last-child {
  margin-left: auto;
}

.envs__env-title {
  min-width: 0;
  margin: 0;
}

.envs__check {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
}

.envs__none {
  margin: 0;
  color: var(--color-muted);
}

.envs__table {
  min-width: 26rem;
  table-layout: fixed;
}

.envs__table th:first-child {
  width: 24%;
}

.envs__table th:nth-child(3) {
  width: 7rem;
}

.envs__table th:last-child {
  width: 2.5rem;
}

/* Le texte d'un champ s'aligne sur l'en-tête de sa colonne. */
.envs__table td:first-child {
  padding-left: 0.4375rem;
}

.envs__table th:nth-child(2) {
  padding-left: 1.0625rem;
}

/* Une ligne enregistrée se lit comme du texte, son champ paraît au survol et au focus ; la ligne
   ajoutée garde ses champs bordés tant que son nom et sa portée ne sont pas fixés (3.3-a). */
.envs__table input {
  width: 100%;
  min-width: 0;
  min-height: var(--control-sm);
  padding: 0 0.5rem;
  font-family: var(--font-mono);
}

.envs__local-name {
  padding: 0 0.5rem;
  font-family: var(--font-mono);
}

.envs__scope {
  min-height: var(--control-sm);
  font-size: var(--text-small);
}

.envs__scope--shared {
  background-color: var(--color-success-soft);
}

.envs__scope--local {
  background-color: var(--color-accent-soft);
}

.envs__usage {
  margin: 0;
}

.envs__error {
  margin: 0;
  color: var(--color-danger);
}
</style>
