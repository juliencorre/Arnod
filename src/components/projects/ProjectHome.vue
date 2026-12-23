<script setup lang="ts">
/**
 * Accueil d'un projet (docs/plan-accueil-du-projet.md, PA1 à PA8 ; 1.2-d à d septies), à la place de
 * la zone vide ou dans un onglet (`tab`) : coller une adresse ou une commande cURL, reprendre ce qui
 * est à corriger, retrouver les derniers tests joués. Un contrat glissé n'importe où sur la page
 * rejoint le projet.
 *
 * Pendant une exécution, les lignes gardent leur place, seules leurs marques changent (R7) : les
 * listes sont celles d'avant (`frozen`) et se refont à la fin.
 */
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from "vue";

import ContractDialog from "@/components/contracts/ContractDialog.vue";
import HomeBar from "@/components/projects/HomeBar.vue";
import HomeList from "@/components/projects/HomeList.vue";
import HomeStarts from "@/components/projects/HomeStarts.vue";
import PasteField from "@/components/projects/PasteField.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import NewEnvironmentDialog from "@/components/workbench/NewEnvironmentDialog.vue";
import { useContractAdd } from "@/composables/useContractAdd";
import { useContractDrop } from "@/composables/useContractDrop";
import { useGuard } from "@/composables/useGuard";
import { countLabel } from "@/lib/format";
import {
  type HomeEntry,
  type HomeLists,
  type HomeRow,
  type HomeStart,
  homeEntry,
  homeLists,
  homeRow,
  homeShortcuts,
  runState,
} from "@/lib/home";
import { findNode } from "@/lib/tree";
import { useCatalogStore } from "@/stores/catalog";
import { useContractsStore } from "@/stores/contracts";
import { useFlowsStore } from "@/stores/flows";
import { useImportStore } from "@/stores/imports";
import { useNavigationStore } from "@/stores/navigation";
import { useRecetteStore } from "@/stores/recette";
import { useRunsStore } from "@/stores/runs";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{ projectId: string; tab?: boolean }>();

const catalog = useCatalogStore();
const workbench = useWorkbenchStore();
const contracts = useContractsStore();
const recette = useRecetteStore();
const flows = useFlowsStore();
const imports = useImportStore();
const navigation = useNavigationStore();
const runs = useRunsStore();
const toasts = useToastStore();
const guard = useGuard();
const page = useTemplateRef<HTMLElement>("page");
const bar = useTemplateRef<InstanceType<typeof HomeBar>>("bar");
/** Titres des listes, sous celui de la page. */
const level = computed(() => (props.tab ? "h3" : "h2"));

// --- Projet lu ------------------------------------------------------------------------------

/** Les contrats ont été demandés ; illisibles, le projet se montre quand même. */
const asked = ref(false);
watch(
  () => props.projectId,
  async (id) => {
    asked.value = false;
    if (!(id in recette.lists)) recette.load(id).catch(() => undefined);
    await Promise.allSettled([
      workbench.loadProject(id),
      contracts.lists[id] ? null : contracts.loadList(id),
    ]);
    if (id === props.projectId) asked.value = true;
  },
  { immediate: true },
);

const tree = computed(() => workbench.trees[props.projectId]);
const nodes = computed(() => tree.value?.tests ?? []);
const services = computed(() => contracts.lists[props.projectId]);
/** Rien ne se montre avant : ni les départs d'un projet vide, ni des listes à moitié lues (PA7). */
const ready = computed(
  () => tree.value !== undefined && (services.value !== undefined || asked.value),
);
const empty = computed(() => tree.value?.nodes.length === 0 && (services.value ?? []).length === 0);

// --- « À corriger » et « Récents » (PA5, PA6) -------------------------------------------------

const statuses = computed(() => workbench.statuses[props.projectId] ?? {});
const lists = computed(() => homeLists(nodes.value, statuses.value));
const run = computed(() => workbench.runs[props.projectId] ?? null);
const running = computed(() => run.value?.finished === false);
const frozen = shallowRef<HomeLists | null>(null);
/** Issue de la dernière relance, dite aux lecteurs d'écran. */
const outcome = ref("");

/** « À corriger » : où en est chaque test que l'exécution rejoue. */
const replayed = computed(() => {
  const current = run.value;
  if (!current || !frozen.value) return [];
  return frozen.value.toFix.flatMap(({ path }) => runState(current, path) ?? []);
});
const done = computed(
  () => replayed.value.filter((state) => state === "passed" || state === "failed").length,
);

watch(
  running,
  (now) => {
    if (now) {
      frozen.value = lists.value;
      outcome.value = "";
      return;
    }
    if (replayed.value.length > 0) {
      const passed = replayed.value.filter((state) => state === "passed").length;
      const failed = replayed.value.length - passed;
      outcome.value = run.value?.cancelled
        ? "Exécution arrêtée"
        : `${countLabel(passed, "réussi", "réussis")}, ${String(failed)} en échec`;
    }
    frozen.value = null;
  },
  { flush: "sync", immediate: true },
);

function rowsOf(entries: HomeEntry[]): HomeRow[] {
  const current = frozen.value ? run.value : null;
  if (!current) return entries.map((entry) => homeRow(entry, entry, null));
  // Un test supprimé pendant l'exécution, lui, quitte la liste.
  return entries
    .filter(({ path }) => findNode(nodes.value, path) !== null)
    .map((entry) =>
      homeRow(
        entry,
        homeEntry(nodes.value, entry.path, statuses.value),
        runState(current, entry.path),
      ),
    );
}
const toFix = computed(() => rowsOf((frozen.value ?? lists.value).toFix));
const recent = computed(() => rowsOf((frozen.value ?? lists.value).recent));
const shortcuts = computed(() => homeShortcuts(nodes.value, services.value ?? []));

/** « il y a 5 min » avance même si rien d'autre ne change. */
const now = ref(Date.now());
const clock = setInterval(() => {
  now.value = Date.now();
}, 30_000);
onBeforeUnmount(() => {
  clearInterval(clock);
});

// Une ligne change de liste, ▶ ou « Arrêter » s'en va : le focus suit la ligne, sinon va au titre.
watch([toFix, recent, running], async () => {
  const held = document.activeElement;
  if (!(held instanceof HTMLElement) || !page.value?.contains(held)) return;
  const path = held.closest<HTMLElement>("[data-home-row]")?.dataset.homeRow;
  await nextTick();
  if (held.isConnected) return;
  const row = Array.from(page.value.querySelectorAll<HTMLElement>("[data-home-row]")).find(
    (line) => line.dataset.homeRow === path,
  );
  const next = row?.querySelector("button");
  if (next) next.focus();
  else bar.value?.focus();
});

/** Ouvre une ligne à demeure ; un test en échec, sur l'étape fautive. */
async function open(path: string): Promise<void> {
  const id = props.projectId;
  const node = findNode(nodes.value, path);
  if (!node) await contracts.show(id, path);
  else if (node.kind === "request") await workbench.openRequest(id, path);
  else if (!node.test) await workbench.openFolder(id, path);
  else {
    const step = homeEntry(nodes.value, path, statuses.value)?.step ?? null;
    if (step !== null && step.file !== null) {
      await workbench.openRequest(id, `${path}/${step.file}`);
      return;
    }
    if (step !== null) flows.select(id, path, step.id);
    await workbench.openTest(id, path);
  }
}

/** Rejoue les tests `paths` en entier ; l'exécution se suit sur leurs lignes (PA6). */
async function replay(paths: string[]): Promise<void> {
  const id = props.projectId;
  if (!workbench.activeEnvironment(id)) {
    toasts.show("Aucun environnement actif : choisissez-en un pour relancer.", {
      tone: "error",
      action: { label: "Environnements", run: () => workbench.openEnvironments(id) },
    });
    return;
  }
  await workbench.runSelection(id, paths, false, true);
}

/** Tous les tests à corriger, même ceux que la liste ne montre pas encore ; ou l'arrêt. */
function toggleReplay(): void {
  guard(() =>
    replayed.value.length > 0
      ? workbench.cancelRun(props.projectId)
      : replay(toFix.value.map((row) => row.path)),
  );
}

// --- Commencer (PA2, PA4, PA7) -----------------------------------------------------------------

const adding = useContractAdd(() => props.projectId);
const { mode, text, error, busy } = adding;
const { dropping, onDragOver, onDragLeave, onDrop } = useContractDrop(() => props.projectId);
const creatingEnvironment = ref(false);

function start(id: HomeStart): void {
  if (id === "import") imports.open(props.projectId, navigation.currentWorkspaceId);
  else if (id === "contract") adding.choose(empty.value ? "template" : "text");
  else if (id === "test") guard(() => workbench.createTest(props.projectId, ""));
  else creatingEnvironment.value = true;
}

/** L'environnement créé s'ouvre dans la page des environnements (3.3-a, AM43). */
function onEnvironmentCreated(name: string): void {
  creatingEnvironment.value = false;
  guard(() => workbench.openEnvironments(props.projectId, name));
}
</script>

<template>
  <div
    v-if="catalog.projectById(projectId)"
    ref="page"
    class="home"
    :class="{ 'home--dropping': dropping }"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <div class="home__page">
      <HomeBar
        ref="bar"
        :project-id="projectId"
        :tab="tab"
        :commands="ready && !empty"
        @start="start"
      />
      <PasteField :project-id="projectId" :dropping="dropping" />
      <template v-if="ready">
        <HomeStarts v-if="empty" :project-id="projectId" :level="level" @start="start" />
        <HomeList
          v-else-if="toFix.length + recent.length === 0"
          title="Accès rapide"
          :rows="shortcuts"
          :level="level"
          :now="now"
          :runnable="false"
          @open="(path) => guard(() => open(path))"
        />
        <template v-else>
          <HomeList
            v-if="toFix.length > 0"
            :title="`À corriger · ${toFix.length}`"
            :rows="toFix"
            :level="level"
            :now="now"
            :runnable="!running"
            @open="(path) => guard(() => open(path))"
            @run="(path) => guard(() => replay([path]))"
          >
            <template #actions>
              <button
                v-if="replayed.length > 0"
                type="button"
                class="home__progress"
                title="Voir le run"
                @click="guard(() => runs.open(projectId))"
              >
                ◐ En cours · {{ done }}/{{ replayed.length }}
              </button>
              <BaseButton small :disabled="running && replayed.length === 0" @click="toggleReplay"
                >{{ replayed.length > 0 ? "Arrêter" : "Relancer"
                }}<span class="visually-hidden">{{
                  replayed.length > 0 ? " l'exécution" : " les tests à corriger"
                }}</span></BaseButton
              >
            </template>
          </HomeList>
          <HomeList
            v-if="recent.length > 0"
            title="Récents"
            :rows="recent"
            :level="level"
            :now="now"
            :runnable="!running"
            @open="(path) => guard(() => open(path))"
            @run="(path) => guard(() => replay([path]))"
          />
        </template>
      </template>
      <p class="visually-hidden" role="status">{{ outcome }}</p>
    </div>
    <ContractDialog
      v-model:text="text"
      :mode="mode"
      :error="error"
      :busy="busy"
      @close="adding.close"
      @submit="adding.submit"
      @file="adding.pickFile"
      @mode="adding.switchMode"
    />
    <NewEnvironmentDialog
      v-if="creatingEnvironment"
      :open="creatingEnvironment"
      :project-id="projectId"
      @close="creatingEnvironment = false"
      @created="onEnvironmentCreated"
    />
  </div>
</template>

<style scoped>
/* Toute la zone reçoit un contrat glissé, pas seulement le champ. */
.home {
  flex: 1;
  min-width: 0;
}

.home--dropping {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.home__page {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  box-sizing: border-box;
  max-width: 72rem;
  margin-inline: auto;
  padding: 1.75rem clamp(1.25rem, 3vw, 2.25rem);
}

.home__progress {
  flex: none;
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.home__progress:hover {
  text-decoration: underline;
}
</style>
