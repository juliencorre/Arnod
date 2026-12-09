/**
 * Critères de sortie, décision et PV de recette (docs/plan-v8.md, lot A, 6.5-a à e). Le cœur
 * calcule les critères, les décisions possibles et les réserves proposées, écrit le PV et le PV
 * signé ; ce store garde ce qui est affiché, ouvre l'onglet du PV et suit `arnod://projet` en
 * portée `recette`.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { events, ipc } from "@/lib/ipc";
import { fileName, versionTitle } from "@/lib/decision";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import type {
  ContentRef,
  CriteriaSettings,
  DecisionDraft,
  DecisionRecord,
  ExitCriteriaModel,
  ExitCriterion,
  ExitView,
  ProjectChange,
} from "@/types/ipc";

const key = (projectId: string, version: string): string => `${projectId}::${version}`;

export const useDecisionsStore = defineStore("decisions", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  /** Critères et décisions des validations ouvertes. */
  const exits = ref<Record<string, ExitView>>({});
  /** Modèle du projet (réglages, 6.5-a). */
  const settings = ref<Record<string, CriteriaSettings>>({});
  /** « Prononcer la décision… » ouverte (6.5-c). */
  const dialog = ref<{ projectId: string; version: string } | null>(null);
  let subscribed = false;

  function exitOf(projectId: string, version: string): ExitView | null {
    return exits.value[key(projectId, version)] ?? null;
  }

  function recordOf(projectId: string, version: string, number: number): DecisionRecord | null {
    return exitOf(projectId, version)?.decisions.find((d) => d.number === number) ?? null;
  }

  async function loadExit(projectId: string, version: string): Promise<ExitView> {
    const view = await ipc.recetteExit(projectId, version);
    exits.value[key(projectId, version)] = view;
    return view;
  }

  async function setExit(
    projectId: string,
    version: string,
    environment: string | null,
    criteria: ExitCriterion[] | null,
  ): Promise<void> {
    // Une copie : le brouillon de l'interface est réactif.
    const plain =
      criteria === null ? null : (JSON.parse(JSON.stringify(criteria)) as ExitCriterion[]);
    exits.value[key(projectId, version)] = await ipc.recetteExitSet(
      projectId,
      version,
      environment,
      plain,
    );
  }

  async function loadSettings(projectId: string): Promise<CriteriaSettings> {
    const view = await ipc.recetteCriteria(projectId);
    settings.value[projectId] = view;
    return view;
  }

  async function saveSettings(projectId: string, model: ExitCriteriaModel): Promise<void> {
    settings.value[projectId] = await ipc.recetteCriteriaSave(projectId, model);
  }

  async function openPv(projectId: string, version: string, number: number, preview = false) {
    await windows.openSelection({ kind: "pv", projectId, version, number }, preview);
  }

  /** 6.5-c → 6.5-d : la décision est prononcée, son PV s'ouvre. */
  async function decide(projectId: string, version: string, draft: DecisionDraft): Promise<void> {
    const record = await ipc.recetteDecide(projectId, version, draft);
    dialog.value = null;
    await loadExit(projectId, version);
    await openPv(projectId, version, record.number);
    toasts.show(`PV de recette produit : ${fileName(record.file)}.`);
  }

  /** 6.5-e : le PV signé rattaché ; la validation passe à la décision. */
  async function attach(projectId: string, version: string, number: number): Promise<void> {
    const record = await ipc.recettePvAttach(projectId, version, number);
    if (record === null) return;
    await loadExit(projectId, version);
    toasts.show(`PV signé rattaché à la validation de ${versionTitle(record)}.`);
  }

  async function savePv(
    projectId: string,
    version: string,
    number: number,
    signed = false,
  ): Promise<void> {
    const path = await ipc.recettePvSave(projectId, version, number, signed);
    if (path !== null) toasts.show("PV enregistré.");
  }

  async function openFile(
    projectId: string,
    version: string,
    number: number,
    signed = false,
  ): Promise<void> {
    await ipc.recettePvOpen(projectId, version, number, signed);
  }

  /** Nom de l'onglet d'un PV : « PV de recette · Boutique v3 ». */
  function tabName(content: Extract<ContentRef, { kind: "pv" }>): string {
    const record = recordOf(content.projectId, content.version, content.number);
    return record
      ? `PV de recette · ${record.productName} ${record.versionNumber}`
      : "PV de recette";
  }

  async function onProjectChange(change: ProjectChange): Promise<void> {
    if (change.scope !== "recette" && change.scope !== "tree") return;
    const mine = Object.keys(exits.value).filter((k) => k.startsWith(`${change.projectId}::`));
    await Promise.all(
      mine.map((k) =>
        loadExit(change.projectId, k.slice(change.projectId.length + 2)).catch(() => undefined),
      ),
    );
    if (settings.value[change.projectId] && change.scope === "recette")
      await loadSettings(change.projectId).catch(() => undefined);
  }

  async function subscribe(): Promise<void> {
    if (subscribed) return;
    subscribed = true;
    await events.onProject((change) => {
      void onProjectChange(change).catch(() => undefined);
    });
  }

  return {
    exits,
    settings,
    dialog,
    exitOf,
    recordOf,
    loadExit,
    setExit,
    loadSettings,
    saveSettings,
    openPv,
    decide,
    attach,
    savePv,
    openFile,
    tabName,
    onProjectChange,
    subscribe,
  };
});
