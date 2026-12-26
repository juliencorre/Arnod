import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { ipc } from "@/lib/ipc";
import {
  commandQuery,
  filterCommands,
  isCommandText,
  paletteCommands,
  type CommandContext,
  type ShownCommand,
} from "@/lib/paletteCommands";
import { findFolder, testOf } from "@/lib/tree";
import { useCatalogStore } from "@/stores/catalog";
import { useNavigationStore } from "@/stores/navigation";
import { useStepsStore } from "@/stores/steps";
import { contentProject, useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { SearchHit, SearchResults } from "@/types/ipc";

/** Délai après la dernière frappe avant de chercher (RH2). */
export const SEARCH_DELAY_MS = 150;

/**
 * Recherche Ctrl+K (écrans 1.5-a et 1.5-b, `docs/plan-v2.md`, lot A). Le cœur cherche et groupe
 * (`search_query`, R1 à R3) ; le store garde la saisie, les résultats et le résultat choisi au
 * clavier.
 *
 * Étude des parcours (X10, O13) : la portée se change dans la palette, sans changer de workspace
 * (`allProjects` : tous les projets, sinon le workspace affiché) ; une saisie qui commence par
 * « > » liste les commandes (`lib/paletteCommands.ts`) au lieu de chercher.
 */
export const useSearchStore = defineStore("search", () => {
  const navigation = useNavigationStore();
  const windows = useWindowsStore();
  const workbench = useWorkbenchStore();
  const catalog = useCatalogStore();
  const steps = useStepsStore();
  const open = ref(false);
  const text = ref("");
  const results = ref<SearchResults | null>(null);
  /** Rang du résultat (ou de la commande) choisi parmi ceux montrés. */
  const selected = ref(0);
  const error = ref<string | null>(null);
  /** Portée choisie dans la palette : tous les projets plutôt que le workspace affiché. */
  const allProjects = ref(false);
  /** La prochaine recherche relit les projets (première après l'ouverture). */
  let refresh = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Numéro de la dernière recherche lancée : une réponse plus ancienne est ignorée. */
  let turn = 0;

  /** Workspace affiché : la portée qu'on peut élargir (aucun : déjà tous les projets). */
  const workspace = computed(() => navigation.currentWorkspaceId);
  /** Portée de la recherche : le workspace affiché, ou tous les projets (`null`). */
  const scope = computed(() => (allProjects.value ? null : workspace.value));
  /** Résultats montrés, dans l'ordre des groupes, pour ↑ ↓. */
  const hits = computed<SearchHit[]>(() => results.value?.groups.flatMap((g) => g.hits) ?? []);

  // --- Commandes après « > » (X10) -------------------------------------------------------------

  const commandMode = computed(() => isCommandText(text.value));

  /** Ce que la palette sait de l'endroit où l'on est : onglet actif, projet, workspace. */
  function context(): CommandContext {
    const content = windows.activeTab?.content ?? null;
    const projectId =
      (content ? contentProject(content) : null) ??
      (navigation.view.kind === "project" ? navigation.view.projectId : null);
    const nodes = projectId === null ? [] : (workbench.trees[projectId]?.nodes ?? []);
    let target: CommandContext["target"] = null;
    if (content?.kind === "test" || content?.kind === "folder") {
      const folder = findFolder(nodes, content.path);
      target = {
        projectId: content.projectId,
        path: content.path,
        name: folder?.name ?? content.path.split("/").at(-1) ?? content.path,
        test: content.kind === "test" || folder?.test === true,
        tab: content.kind === "test",
      };
    } else if (content?.kind === "request") {
      // Une étape ouverte : son test s'exécute (X13).
      const test = testOf(nodes, content.path);
      if (test) {
        target = {
          projectId: content.projectId,
          path: test.path,
          name: test.name,
          test: true,
          tab: false,
        };
      }
    }
    const view = projectId === null ? undefined : workbench.environments[projectId];
    const project =
      projectId === null
        ? null
        : {
            id: projectId,
            name: catalog.projectById(projectId)?.name ?? "",
            active: view?.active ?? null,
            environments: (view?.environments ?? []).map((env) => ({
              name: env.name,
              protected: env.protected,
            })),
          };
    return { target, project, workspaceId: workspace.value, news: steps.news };
  }

  /** Commandes montrées, filtrées par la saisie après « > ». */
  const commands = computed<ShownCommand[]>(() =>
    commandMode.value ? filterCommands(paletteCommands(context()), commandQuery(text.value)) : [],
  );

  /** Nombre d'options montrées (résultats ou commandes), pour ↑ ↓. */
  const count = computed(() => (commandMode.value ? commands.value.length : hits.value.length));
  const current = computed(() => (commandMode.value ? null : (hits.value[selected.value] ?? null)));
  const currentCommand = computed(() =>
    commandMode.value ? (commands.value[selected.value]?.command ?? null) : null,
  );

  function show(): void {
    open.value = true;
    refresh = true;
    // La palette s'ouvre sur le workspace affiché ; « Tous les projets » se choisit dedans.
    allProjects.value = false;
    selected.value = 0;
    // Les nouveautés du catalogue s'annoncent dans sa commande.
    steps.load().catch(() => undefined);
    if (text.value.trim() !== "" && !commandMode.value) void run();
  }

  function close(): void {
    open.value = false;
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  async function run(): Promise<void> {
    const mine = ++turn;
    try {
      const found = await ipc.searchQuery(scope.value, text.value, refresh);
      refresh = false;
      if (mine !== turn) return;
      results.value = found;
      selected.value = 0;
      error.value = null;
    } catch (caught) {
      if (mine === turn) error.value = caught instanceof Error ? caught.message : String(caught);
    }
  }

  /** Saisie : cherche 150 ms après la dernière frappe (RH2) ; après « > », filtre les commandes. */
  function type(next: string): void {
    text.value = next;
    if (timer !== null) clearTimeout(timer);
    if (next.trim() === "" || isCommandText(next)) {
      turn++;
      results.value = null;
      error.value = null;
      selected.value = 0;
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, SEARCH_DELAY_MS);
  }

  /**
   * Change la portée (workspace affiché ou tous les projets) sans changer de workspace (X10) ;
   * la saisie est cherchée de nouveau dans la nouvelle portée.
   */
  function setAllProjects(all: boolean): void {
    if (workspace.value === null || allProjects.value === all) return;
    allProjects.value = all;
    if (text.value.trim() !== "" && !commandMode.value) {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      void run();
    }
  }

  /** ↑ ↓ : résultat précédent ou suivant, en boucle. */
  function move(step: number): void {
    if (count.value === 0) return;
    selected.value = (selected.value + step + count.value) % count.value;
  }

  return {
    open,
    text,
    results,
    selected,
    error,
    allProjects,
    workspace,
    scope,
    hits,
    current,
    commandMode,
    commands,
    currentCommand,
    show,
    close,
    type,
    setAllProjects,
    move,
  };
});
