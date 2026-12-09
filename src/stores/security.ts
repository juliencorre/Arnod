/**
 * Tests de sécurité (docs/plan-v9.md, lot C : SE1, SE2 ; R5, R6 ; écrans 3.6-a, 3.6-b). Le cœur
 * tire les contrôles du contrat, les joue dans l'environnement du projet et garde le résultat
 * sur le poste ; ce store garde, par contrat ouvert, les contrôles proposés, les natures
 * cochées, le résultat affiché et l'échange choisi.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { IpcError, ipc } from "@/lib/ipc";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type {
  DashboardFormat,
  SecurityCheckKind,
  SecurityPlan,
  SecurityReport,
  SecurityResult,
} from "@/types/ipc";

/** Ce que montre l'onglet : les contrôles à lancer (3.6-a) ou le résultat (3.6-b). */
export type SecurityView = "plan" | "report";

const key = (projectId: string, contract: string): string => `${projectId}::${contract}`;

/** Nom du fichier sans dossier ni extension : titre provisoire avant la lecture du contrat. */
export function contractStem(contract: string): string {
  const base = contract.split("/").pop() ?? contract;
  return base.replace(/\.(ya?ml|json)$/i, "");
}

export const useSecurityStore = defineStore("security", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  const workbench = useWorkbenchStore();
  const plans = ref<Record<string, SecurityPlan>>({});
  const reports = ref<Record<string, SecurityReport | null>>({});
  const chosen = ref<Record<string, SecurityCheckKind[]>>({});
  const views = ref<Record<string, SecurityView>>({});
  const running = ref<Record<string, boolean>>({});
  /** Contrôles refusés sur un environnement protégé : la confirmation est demandée (R5). */
  const confirming = ref<Record<string, boolean>>({});
  const exchange = ref<Record<string, SecurityCheckKind | null>>({});
  const errors = ref<Record<string, string>>({});

  function titleOf(content: { projectId: string; contract: string }): string {
    return (
      plans.value[key(content.projectId, content.contract)]?.title ?? contractStem(content.contract)
    );
  }

  async function open(projectId: string, contract: string): Promise<void> {
    await windows.openSelection({ kind: "security", projectId, contract });
  }

  async function load(projectId: string, contract: string): Promise<SecurityPlan | null> {
    const k = key(projectId, contract);
    const environment = workbench.activeEnvironment(projectId) ?? "";
    try {
      const plan = await ipc.securityPlan(projectId, contract, environment);
      plans.value[k] = plan;
      errors.value[k] = "";
      const offered = plan.kinds.map((p) => p.kind);
      const previous = chosen.value[k];
      chosen.value[k] = previous ? previous.filter((c) => offered.includes(c)) : offered;
      if (!(k in reports.value)) {
        reports.value[k] = plan.last ?? null;
        views.value[k] = plan.last ? "report" : "plan";
      }
      return plan;
    } catch (caught) {
      errors.value[k] = caught instanceof IpcError ? caught.message : String(caught);
      return null;
    }
  }

  function planOf(projectId: string, contract: string): SecurityPlan | null {
    return plans.value[key(projectId, contract)] ?? null;
  }

  function reportOf(projectId: string, contract: string): SecurityReport | null {
    return reports.value[key(projectId, contract)] ?? null;
  }

  function viewOf(projectId: string, contract: string): SecurityView {
    return views.value[key(projectId, contract)] ?? "plan";
  }

  function chosenOf(projectId: string, contract: string): SecurityCheckKind[] {
    return chosen.value[key(projectId, contract)] ?? [];
  }

  function toggle(projectId: string, contract: string, kind: SecurityCheckKind, on: boolean): void {
    const k = key(projectId, contract);
    const list = (chosen.value[k] ?? []).filter((c) => c !== kind);
    chosen.value[k] = on ? [...list, kind] : list;
  }

  /** Nombre de contrôles des natures cochées. */
  function chosenCount(projectId: string, contract: string): number {
    const plan = planOf(projectId, contract);
    const list = chosenOf(projectId, contract);
    return (plan?.kinds ?? [])
      .filter((p) => list.includes(p.kind))
      .reduce((n, p) => n + p.count, 0);
  }

  function showPlan(projectId: string, contract: string): void {
    views.value[key(projectId, contract)] = "plan";
  }

  /** Lance les contrôles cochés ; sur un environnement protégé, demande confirmation (R5). */
  async function launch(projectId: string, contract: string, confirmed = false): Promise<void> {
    const k = key(projectId, contract);
    const plan = plans.value[k];
    if (!plan || running.value[k]) return;
    running.value[k] = true;
    confirming.value[k] = false;
    try {
      const report = await ipc.securityRun(
        projectId,
        contract,
        plan.environment,
        chosenOf(projectId, contract),
        confirmed,
      );
      reports.value[k] = report;
      views.value[k] = "report";
      exchange.value[k] = report.results.find((r) => r.exchange)?.kind ?? null;
    } catch (caught) {
      if (caught instanceof IpcError && caught.kind === "protectedEnvironment") {
        confirming.value[k] = true;
        return;
      }
      throw caught;
    } finally {
      running.value[k] = false;
    }
  }

  function cancelConfirm(projectId: string, contract: string): void {
    confirming.value[key(projectId, contract)] = false;
  }

  function exchangeOf(projectId: string, contract: string): SecurityResult | null {
    const k = key(projectId, contract);
    const report = reports.value[k];
    if (!report) return null;
    const chosenKind = exchange.value[k];
    return (
      report.results.find((r) => r.kind === chosenKind && r.exchange) ??
      report.results.find((r) => r.exchange) ??
      null
    );
  }

  function showExchange(projectId: string, contract: string, kind: SecurityCheckKind): void {
    exchange.value[key(projectId, contract)] = kind;
  }

  async function exportReport(
    projectId: string,
    contract: string,
    format: DashboardFormat,
  ): Promise<void> {
    const report = reportOf(projectId, contract);
    if (!report) return;
    const path = await ipc.securityExport(projectId, report.id, format);
    if (path) toasts.show(`Exporté : ${path}`);
  }

  /** « Créer une anomalie » d'un constat (3.6-b) : la fenêtre de création, préremplie. */
  async function createAnomaly(
    projectId: string,
    contract: string,
    kind: SecurityCheckKind,
  ): Promise<void> {
    const report = reportOf(projectId, contract);
    if (!report) return;
    const proposal = await ipc.securityAnomalyProposal(projectId, report.id, kind);
    await useAnomaliesStore().startCreateFrom(projectId, proposal);
  }

  return {
    plans,
    reports,
    chosen,
    views,
    running,
    confirming,
    exchange,
    errors,
    titleOf,
    open,
    load,
    planOf,
    reportOf,
    viewOf,
    chosenOf,
    toggle,
    chosenCount,
    showPlan,
    launch,
    cancelConfirm,
    exchangeOf,
    showExchange,
    exportReport,
    createAnomaly,
  };
});
