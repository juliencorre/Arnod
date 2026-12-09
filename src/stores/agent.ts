/**
 * Agent (docs/plan-v9.md, lot A, 4.10-a à 4.10-e) : clé et réglages, générations de tests et
 * analyses. Le cœur appelle Claude, vérifie et écrit (R1 à R3) ; ce store garde ce que montrent
 * la fenêtre « Générer », l'onglet des propositions, la carte d'analyse du run et Préférences ›
 * Agent. Rien ne part sans une action de l'utilisateur.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { IpcError, ipc } from "@/lib/ipc";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { AgentPrefs, AgentView, Analysis, Generation, ProposedAssertion } from "@/types/ipc";

/** La fenêtre « Générer des tests avec l'agent » (4.10-a), ouverte sur un contrat. */
export interface GenerateDialog {
  projectId: string;
  contract: string;
  title: string;
}

/** Analyse d'une ligne du run : en cours, rendue, ou son échec dit en clair (R3). */
export interface AnalysisState {
  pending: boolean;
  analysis: Analysis | null;
  error: string | null;
}

function why(caught: unknown): string {
  return caught instanceof IpcError ? caught.message : String(caught);
}

export const useAgentStore = defineStore("agent", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  const view = ref<AgentView | null>(null);
  const dialog = ref<GenerateDialog | null>(null);
  const generating = ref(false);
  const generations = ref<Record<string, Generation>>({});
  /** Propositions cochées de chaque génération ; une proposition invalide ne l'est jamais. */
  const chosen = ref<Record<string, string[]>>({});
  const analyses = ref<Record<string, AnalysisState>>({});

  async function load(): Promise<AgentView> {
    view.value = await ipc.agentLoad();
    return view.value;
  }

  async function save(prefs: AgentPrefs, key: string | null): Promise<AgentView> {
    view.value = await ipc.agentSave(prefs, key);
    return view.value;
  }

  async function forgetKey(): Promise<void> {
    view.value = await ipc.agentForgetKey();
  }

  /** « Vérifier la clé » : la clé saisie, sinon celle gardée. */
  async function check(key: string | null): Promise<void> {
    await ipc.agentCheck(key);
  }

  function openGenerate(projectId: string, contract: string, title: string): void {
    dialog.value = { projectId, contract, title };
  }

  function remember(generation: Generation): void {
    generations.value[generation.id] = generation;
    chosen.value[generation.id] = generation.proposals
      .filter((p) => p.problem === undefined)
      .map((p) => p.id);
  }

  async function show(generation: Generation, title: string): Promise<void> {
    remember(generation);
    await windows.openSelection(
      { kind: "agent", projectId: generation.project, generation: generation.id, title },
      false,
    );
  }

  /** AG1 (4.10-a) : « Générer » ; l'onglet des propositions s'ouvre (4.10-b). */
  async function generateContract(operations: string[]): Promise<void> {
    const d = dialog.value;
    if (!d) return;
    generating.value = true;
    try {
      const generation = await ipc.agentGenerateContract(d.projectId, d.contract, operations);
      dialog.value = null;
      await show(generation, d.title);
    } finally {
      generating.value = false;
    }
  }

  /** AG2 (4.10-c) : « Générer des tests » de la fiche d'une exigence. */
  async function generateRequirement(projectId: string, id: string): Promise<void> {
    generating.value = true;
    try {
      const generation = await ipc.agentGenerateRequirement(projectId, id);
      await show(generation, id);
    } finally {
      generating.value = false;
    }
  }

  /** Une génération gardée par le cœur (onglet rouvert, autre fenêtre). */
  async function ensure(id: string): Promise<Generation> {
    const known = generations.value[id];
    if (known) return known;
    const generation = await ipc.agentGeneration(id);
    remember(generation);
    return generation;
  }

  function isChosen(generation: string, proposal: string): boolean {
    return chosen.value[generation]?.includes(proposal) ?? false;
  }

  function toggle(generation: string, proposal: string): void {
    const list = chosen.value[generation] ?? [];
    chosen.value[generation] = list.includes(proposal)
      ? list.filter((p) => p !== proposal)
      : [...list, proposal];
  }

  /** « Tout régénérer » : la même demande, de nouveau ; l'onglet suit la nouvelle génération. */
  async function regenerate(id: string): Promise<void> {
    const current = await ensure(id);
    generating.value = true;
    try {
      const source = current.source;
      const next =
        source.kind === "contract"
          ? await ipc.agentGenerateContract(
              current.project,
              source.path,
              current.groups.map((g) => g.key).filter((k) => k !== ""),
            )
          : await ipc.agentGenerateRequirement(current.project, source.id);
      await show(next, source.kind === "contract" ? source.title : source.id);
    } finally {
      generating.value = false;
    }
  }

  /** « Créer N tests » (R2), avec « Annuler » ; le premier test créé s'ouvre. */
  async function create(id: string): Promise<void> {
    const generation = await ensure(id);
    const picked = chosen.value[id] ?? [];
    const created = await ipc.agentCreate(generation.project, id, picked);
    const workbench = useWorkbenchStore();
    await workbench.refreshTree(generation.project);
    const n = created.tests.length;
    const first = created.tests[0];
    if (first !== undefined)
      await windows.openSelection({ kind: "test", projectId: generation.project, path: first });
    toasts.show(
      n === 1
        ? `1 test créé dans « ${created.folder} ».`
        : `${String(n)} tests créés dans « ${created.folder} ».`,
      {
        action: {
          label: "Annuler",
          run: async () => {
            await ipc.agentCreateUndo(generation.project, created.token);
            await workbench.refreshTree(generation.project);
          },
        },
      },
    );
  }

  function analysisOf(projectId: string, path: string): AnalysisState | null {
    return analyses.value[`${projectId}::${path}`] ?? null;
  }

  /** AG3 (4.10-d) : « Analyser » une ligne en échec du run. */
  async function analyze(projectId: string, path: string): Promise<void> {
    const key = `${projectId}::${path}`;
    analyses.value[key] = { pending: true, analysis: null, error: null };
    try {
      const analysis = await ipc.agentAnalyze(projectId, path);
      analyses.value[key] = { pending: false, analysis, error: null };
    } catch (caught) {
      analyses.value[key] = { pending: false, analysis: null, error: why(caught) };
    }
  }

  function dismiss(projectId: string, path: string): void {
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete analyses.value[`${projectId}::${path}`];
  }

  /** « C'est le test : … » : l'assertion corrigée est écrite, la requête s'ouvre. */
  async function fixAssertion(
    projectId: string,
    path: string,
    assertion: ProposedAssertion,
  ): Promise<void> {
    const changed = await ipc.agentFixAssertion(projectId, path, assertion);
    await useWorkbenchStore().openRequest(projectId, path);
    toasts.show(changed ? "Assertion corrigée dans la requête." : "La requête l'attendait déjà.");
  }

  return {
    view,
    dialog,
    generating,
    generations,
    chosen,
    analyses,
    load,
    save,
    forgetKey,
    check,
    openGenerate,
    generateContract,
    generateRequirement,
    ensure,
    isChosen,
    toggle,
    regenerate,
    create,
    analysisOf,
    analyze,
    dismiss,
    fixAssertion,
  };
});
