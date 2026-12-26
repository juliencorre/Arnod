<script setup lang="ts">
/**
 * Recherche Ctrl+K (écrans 1.5-a et 1.5-b, `docs/plan-v2.md`, lot A, RH1 à RH6) : une palette
 * au-dessus de la zone. Le cœur cherche par nom ou par adresse et groupe les résultats ; la
 * palette les montre, surligne la saisie et ouvre le résultat choisi : Entrée dans la zone
 * active, Ctrl+Entrée dans une autre zone (créée à droite s'il n'y en a qu'une), Échap ferme et
 * rend le focus. Motif combobox : le champ garde le focus, ↑ ↓ choisissent.
 *
 * Étude des parcours (1.5-a : X10, O13) : la portée se change en tête (workspace affiché ou
 * « Tous les projets », Tab), sans changer de workspace ; après « > », les commandes (exécuter
 * le test ou le dossier de l'onglet actif, « Environnement : … », créer), exécutées par les
 * actions des stores. La palette s'ouvre aussi par « Rechercher… » de la barre latérale.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, useId, useTemplateRef, watch } from "vue";

import ColorDot from "@/components/ui/ColorDot.vue";
import { useProjectActions } from "@/composables/useProjectActions";
import { countLabel } from "@/lib/format";
import type { CommandAction, PaletteCommand } from "@/lib/paletteCommands";
import { useCatalogStore } from "@/stores/catalog";
import { useDialogStore } from "@/stores/dialogs";
import { useImportStore } from "@/stores/imports";
import { useInterfaceStore } from "@/stores/interface";
import { useNavigationStore } from "@/stores/navigation";
import { useSearchStore } from "@/stores/search";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ContentRef, SearchHit, SearchKind, ShownStep } from "@/types/ipc";

const search = useSearchStore();
const shortcuts = useInterfaceStore();
const catalog = useCatalogStore();
const windows = useWindowsStore();
const workbench = useWorkbenchStore();
const toasts = useToastStore();
const dialogs = useDialogStore();
const imports = useImportStore();
const navigation = useNavigationStore();
const projectActions = useProjectActions();
const input = useTemplateRef<HTMLInputElement>("input");
const listId = useId();
const scopeHintId = useId();
const optionId = (index: number): string => `${listId}-${String(index)}`;
/** Élément qui avait le focus à l'ouverture, qui le retrouve à la fermeture. */
let returnFocus: HTMLElement | null = null;

/** Workspace affiché, que la portée peut élargir à tous les projets. */
const workspace = computed(() =>
  search.workspace === null ? null : catalog.workspaceById(search.workspace),
);
const allCount = computed(() =>
  countLabel(catalog.snapshot?.projects.length ?? 0, "projet", "projets"),
);
/** Portée lue par un lecteur d'écran, avec la touche qui la change. */
const scopeHint = computed(() => {
  const ws = workspace.value;
  if (!ws) return `Portée : tous les projets (${allCount.value}).`;
  const other = search.allProjects ? `le workspace ${ws.name}` : "tous les projets";
  const now = search.allProjects ? `tous les projets (${allCount.value})` : `workspace ${ws.name}`;
  return `Portée : ${now}. Tab pour chercher dans ${other}.`;
});

/** Marque d'une commande, à la place de la méthode d'un résultat. */
const COMMAND_MARKS: Record<CommandAction["kind"], string> = {
  run: "▶",
  environment: "ENV.",
  environments: "ENV.",
  newProject: "+",
  import: "+",
};

const KIND_LABELS: Partial<Record<SearchKind, string>> = {
  test: "TEST",
  folder: "DOSSIER",
  contract: "CONTRAT",
  environment: "ENV.",
  project: "PROJET",
};

/** Libellé coupé en passages surlignés ou non (positions en caractères). */
function parts(hit: SearchHit): { text: string; mark: boolean }[] {
  const chars = Array.from(hit.label);
  const out: { text: string; mark: boolean }[] = [];
  let at = 0;
  for (const [start, end] of hit.highlight) {
    if (start < at) continue;
    if (start > at) out.push({ text: chars.slice(at, start).join(""), mark: false });
    out.push({ text: chars.slice(start, end).join(""), mark: true });
    at = end;
  }
  if (at < chars.length) out.push({ text: chars.slice(at).join(""), mark: false });
  return out;
}

/** Rang d'un résultat parmi tous ceux montrés (pour ↑ ↓ et `aria-activedescendant`). */
function indexOf(group: number, hit: number): number {
  const groups = search.results?.groups ?? [];
  return groups.slice(0, group).reduce((n, g) => n + g.hits.length, 0) + hit;
}

/** Contenu qu'ouvre un résultat ; `null` pour une requête, un projet ou un environnement. */
function contentOf(hit: SearchHit): ContentRef | null {
  const projectId = hit.projectId;
  switch (hit.kind) {
    case "test":
      return hit.path === null ? null : { kind: "test", projectId, path: hit.path };
    case "folder":
      return hit.path === null ? null : { kind: "folder", projectId, path: hit.path };
    case "operation":
      return hit.contract === null ? null : { kind: "contract", projectId, path: hit.contract };
    case "contract":
      return hit.path === null ? null : { kind: "contract", projectId, path: hit.path };
    default:
      return null;
  }
}

/** Ctrl+Entrée : une autre zone de la fenêtre, ou une nouvelle à droite de la zone active. */
async function openElsewhere(content: ContentRef, step?: ShownStep): Promise<boolean> {
  const active = windows.activeZone;
  const other = windows.zones.find((zone) => zone.id !== active?.id);
  if (other) return windows.open(content, other.id, step);
  if (!(await windows.open(content, active?.id ?? null, step))) return false;
  const tab = windows.tabFor(content);
  if (active && tab) await windows.split(active.id, tab.id, "right");
  return true;
}

async function openHit(hit: SearchHit, elsewhere: boolean): Promise<void> {
  close(false);
  const open = (content: ContentRef, step?: ShownStep): Promise<boolean> =>
    elsewhere ? openElsewhere(content, step) : windows.open(content, null, step);
  const content = contentOf(hit);
  try {
    if (hit.path !== null && (hit.kind === "request" || hit.kind === "operation")) {
      await workbench.showRequest(hit.projectId, hit.path, open);
    } else if (content !== null) {
      // Une opération qui n'a pas encore de requête se crée dans la page de son contrat (CO7).
      await open(
        content,
        hit.operation === null ? undefined : { kind: "other", id: hit.operation },
      );
    } else if (hit.kind === "environment") {
      await workbench.openEnvironments(hit.projectId, hit.label);
    } else if (hit.kind === "project") {
      // La portée a pu s'élargir : le workspace affiché reste s'il contient le projet.
      const ws = navigation.currentWorkspaceId;
      const inside =
        ws !== null && (catalog.projectById(hit.projectId)?.workspaceIds.includes(ws) ?? false);
      if (elsewhere) await openElsewhere({ kind: "home", projectId: hit.projectId });
      else await projectActions.showHome(hit.projectId, inside ? ws : null, false);
    }
  } catch (caught) {
    toasts.showError(caught);
  }
}

/** Exécute une commande par l'action du store qui convient ; le focus revient d'abord. */
async function runCommand(command: PaletteCommand): Promise<void> {
  close();
  const action = command.action;
  try {
    switch (action.kind) {
      case "run":
        await workbench.runFolder(action.projectId, action.path, false, action.stay);
        break;
      case "environment":
        await workbench.selectEnvironment(action.projectId, action.name);
        break;
      case "environments":
        await workbench.openEnvironments(action.projectId);
        break;
      case "newProject":
        dialogs.openNewProject(action.workspaceId);
        break;
      case "import":
        imports.open(action.projectId, action.workspaceId);
        break;
    }
  } catch (caught) {
    toasts.showError(caught);
  }
}

function focusInput(): void {
  void nextTick(() => {
    input.value?.focus();
    input.value?.select();
  });
}

/** Ctrl+K ou « Rechercher… » (X10) : la palette s'ouvre, le champ prend le focus. */
function show(): void {
  if (search.open) focusInput();
  else search.show();
}

// Ouverte d'ici ou par le champ-bouton de la barre latérale : le focus revient où il était.
watch(
  () => search.open,
  (open) => {
    if (!open) return;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    focusInput();
  },
);

function close(restore = true): void {
  search.close();
  if (restore) returnFocus?.focus();
  returnFocus = null;
}

function onInputKeydown(event: KeyboardEvent): void {
  switch (event.key) {
    case "ArrowDown":
    case "ArrowUp":
      event.preventDefault();
      search.move(event.key === "ArrowDown" ? 1 : -1);
      break;
    case "Enter": {
      event.preventDefault();
      const command = search.currentCommand;
      const hit = search.current;
      if (command) void runCommand(command);
      else if (hit) void openHit(hit, event.ctrlKey || event.metaKey);
      break;
    }
    case "Escape":
      event.preventDefault();
      event.stopPropagation();
      close();
      break;
    case "Tab":
      // Le champ garde le focus tant que la palette est ouverte ; Tab change la portée (X10).
      event.preventDefault();
      search.setAllProjects(!search.allProjects);
      break;
  }
}

/** Ctrl+K par défaut, d'après les raccourcis du poste (1.6-f bis). */
function onGlobalKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || !shortcuts.matches(event, "search")) return;
  event.preventDefault();
  show();
}

// Le résultat choisi reste visible pendant ↑ ↓.
watch(
  () => search.selected,
  (index) => {
    void nextTick(() => {
      document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
    });
  },
);

onMounted(() => {
  window.addEventListener("keydown", onGlobalKeydown);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onGlobalKeydown);
});
</script>

<template>
  <div v-if="search.open" class="palette-backdrop" @pointerdown.self="close()">
    <div class="palette" role="dialog" aria-modal="true" aria-label="Rechercher">
      <div class="palette__field">
        <svg class="palette__icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="5" />
          <path d="M11 11l3.5 3.5" />
        </svg>
        <input
          ref="input"
          class="palette__input"
          type="text"
          role="combobox"
          spellcheck="false"
          autocomplete="off"
          aria-label="Rechercher un test, un endpoint, une adresse…"
          placeholder="Rechercher un test, un endpoint, une adresse…"
          aria-autocomplete="list"
          :aria-expanded="search.commandMode ? search.commands.length > 0 : search.hits.length > 0"
          :aria-controls="listId"
          :aria-describedby="scopeHintId"
          :aria-activedescendant="
            search.current || search.currentCommand ? optionId(search.selected) : undefined
          "
          :value="search.text"
          @input="search.type(($event.target as HTMLInputElement).value)"
          @keydown="onInputKeydown"
        />
        <span :id="scopeHintId" class="visually-hidden">{{ scopeHint }}</span>
        <!-- X10 : la portée se change ici (Tab), sans changer de workspace. -->
        <div class="palette__scope">
          <template v-if="workspace">
            <kbd class="palette__key" aria-hidden="true">Tab</kbd>
            <div class="palette__scopes" role="radiogroup" aria-label="Portée de la recherche">
              <button
                type="button"
                role="radio"
                tabindex="-1"
                class="palette__scope-option"
                :aria-checked="!search.allProjects"
                :title="`Workspace ${workspace.name} · ${countLabel(workspace.projectIds.length, 'projet', 'projets')}`"
                @pointerdown.prevent
                @click="search.setAllProjects(false)"
              >
                <ColorDot :color="workspace.color" size="sm" />
                {{ workspace.name }}
              </button>
              <button
                type="button"
                role="radio"
                tabindex="-1"
                class="palette__scope-option"
                :aria-checked="search.allProjects"
                :title="`Tous les projets · ${allCount}`"
                @pointerdown.prevent
                @click="search.setAllProjects(true)"
              >
                Tous les projets
              </button>
            </div>
          </template>
          <span v-else class="palette__scope-all" :title="allCount">Tous les projets</span>
        </div>
      </div>

      <div :id="listId" class="palette__results" role="listbox" aria-label="Résultats">
        <div
          v-if="search.commandMode && search.commands.length > 0"
          role="group"
          :aria-labelledby="`${listId}-commands`"
          class="palette__group"
        >
          <p :id="`${listId}-commands`" class="palette__group-title">Commandes</p>
          <div
            v-for="(shown, c) in search.commands"
            :id="optionId(c)"
            :key="shown.command.id"
            role="option"
            class="palette__hit"
            :aria-selected="search.selected === c"
            @pointerdown.prevent
            @click="runCommand(shown.command)"
            @pointermove="search.selected = c"
          >
            <span class="palette__kind" aria-hidden="true">{{
              COMMAND_MARKS[shown.command.action.kind]
            }}</span>
            <span class="palette__label"
              ><template v-for="(part, p) in shown.parts" :key="p"
                ><mark v-if="part.hit" class="palette__mark">{{ part.text }}</mark
                ><template v-else>{{ part.text }}</template></template
              ></span
            >
            <span class="palette__detail">{{ shown.command.detail }}</span>
          </div>
        </div>
        <p v-if="search.commandMode && search.commands.length === 0" class="palette__empty">
          Aucune commande pour « {{ search.text.trim().slice(1).trim() }} ».
        </p>
        <template v-if="!search.commandMode">
          <div
            v-for="(group, g) in search.results?.groups ?? []"
            :key="group.title"
            role="group"
            :aria-labelledby="`${listId}-g${String(g)}`"
            class="palette__group"
          >
            <p :id="`${listId}-g${String(g)}`" class="palette__group-title">
              {{ group.title }}
              <span v-if="group.total > group.hits.length" class="palette__more">
                · {{ group.hits.length }} sur {{ group.total }}
              </span>
            </p>
            <div
              v-for="(hit, h) in group.hits"
              :id="optionId(indexOf(g, h))"
              :key="`${hit.kind}:${hit.projectId}:${hit.path ?? hit.label}:${hit.detail}`"
              role="option"
              class="palette__hit"
              :aria-selected="search.selected === indexOf(g, h)"
              @pointerdown.prevent
              @click="openHit(hit, $event.ctrlKey || $event.metaKey)"
              @pointermove="search.selected = indexOf(g, h)"
            >
              <span
                v-if="hit.method"
                class="palette__method"
                :class="`palette__method--${hit.method.toLowerCase()}`"
                >{{ hit.method }}</span
              >
              <span v-else class="palette__kind">{{ KIND_LABELS[hit.kind] ?? "" }}</span>
              <span class="palette__label"
                ><template v-for="(part, p) in parts(hit)" :key="p"
                  ><mark v-if="part.mark" class="palette__mark">{{ part.text }}</mark
                  ><template v-else>{{ part.text }}</template></template
                ></span
              >
              <span class="palette__detail">{{ hit.detail }}</span>
            </div>
          </div>
          <p v-if="search.error" class="palette__empty" role="alert">{{ search.error }}</p>
          <p
            v-else-if="search.results && search.results.groups.length === 0 && search.text.trim()"
            class="palette__empty"
          >
            Aucun résultat pour « {{ search.text.trim() }} ».
          </p>
          <p v-else-if="!search.text.trim()" class="palette__empty">
            Un nom, une adresse (POST /orders), une URL complète ou une #étiquette.
          </p>
        </template>
      </div>

      <p v-if="search.commandMode" class="palette__keys">
        <kbd>↑↓</kbd> choisir · <kbd>Entrée</kbd> exécuter · <kbd>Échap</kbd> fermer
      </p>
      <p v-else class="palette__keys">
        <kbd>↑↓</kbd> choisir · <kbd>Entrée</kbd> ouvrir · <kbd>Ctrl+Entrée</kbd> dans une autre
        zone · <kbd>Échap</kbd> fermer · <kbd>&gt;</kbd> pour les commandes
      </p>
    </div>
  </div>
</template>

<style scoped>
.palette-backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding-top: 12vh;
  background-color: var(--backdrop);
}

.palette {
  display: flex;
  flex-direction: column;
  width: min(40rem, calc(100vw - 2rem));
  max-height: 70vh;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
  box-shadow: var(--shadow-dialog);
  overflow: hidden;
}

.palette__field {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0 0.75rem;
  border-bottom: 1px solid var(--color-border);
}

.palette__icon {
  flex: none;
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
}

.palette__input {
  flex: 1;
  min-width: 0;
  min-height: var(--control-lg);
  padding: 0;
  border: 0;
  font: inherit;
  font-size: var(--text-body-large);
  color: var(--color-text);
  background-color: transparent;
}

.palette__input:focus-visible {
  outline: none;
}

.palette__scope {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.5rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.palette__key,
.palette__keys kbd {
  font: var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.palette__key {
  padding: 0.0625rem 0.3125rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
}

/* Portée (X10) : deux choix accolés, le choisi en surface. */
.palette__scopes {
  display: flex;
  padding: 0.125rem;
  border-radius: var(--radius-md);
  background-color: var(--color-chip);
}

.palette__scope-option {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: 1.5rem;
  padding: 0 0.625rem;
  border: none;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-small);
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.palette__scope-option[aria-checked="true"] {
  font-weight: 600;
  color: var(--color-text);
  background-color: var(--color-surface);
  box-shadow: inset 0 0 0 1px var(--color-border);
}

.palette__scope-all {
  font-weight: 600;
  color: var(--color-text);
}

.palette__results {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.25rem 0;
}

.palette__group-title {
  margin: 0;
  padding: 0.5rem 0.75rem 0.25rem;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.palette__hit {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--control-md);
  padding: 0 0.75rem;
  cursor: pointer;
}

.palette__hit[aria-selected="true"] {
  background-color: var(--color-accent-soft);
}

.palette__method,
.palette__kind {
  flex: none;
  min-width: 3.5rem;
  font: 700 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.palette__method--get {
  color: var(--color-success);
}

.palette__method--post,
.palette__method--put,
.palette__method--patch {
  color: var(--color-link);
}

.palette__method--delete {
  color: var(--color-danger);
}

.palette__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-text);
}

.palette__mark {
  font-weight: 600;
  color: inherit;
  background-color: var(--color-match);
}

.palette__detail {
  flex: none;
  max-width: 45%;
  margin-left: auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.palette__empty {
  margin: 0;
  padding: 0.75rem;
  color: var(--color-muted);
}

.palette__keys {
  margin: 0;
  padding: 0.375rem 0.75rem;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-small);
  color: var(--color-muted);
}

.palette__keys kbd {
  font-weight: 600;
  color: var(--color-text);
}
</style>
