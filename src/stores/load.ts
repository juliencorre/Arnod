/**
 * Tests de charge (docs/plan-v9.md, lot D : CH1, CH2 ; R5, R7 ; écrans 5.4-a, 5.4-b). Le cœur
 * joue le test en boucle par des utilisateurs virtuels, calcule chiffres, courbes et verdict, et
 * diffuse l'avancement par `arnod://charge` ; ce store garde, par test ouvert en charge, le
 * réglage, les réglages en cours de saisie, la charge affichée et la vue.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { IpcError, events, ipc } from "@/lib/ipc";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { DashboardFormat, LoadPlan, LoadReport, LoadSettings } from "@/types/ipc";

/** Ce que montre l'onglet : le réglage (5.4-a) ou la charge (5.4-b). */
export type LoadView = "plan" | "report";

const key = (projectId: string, test: string): string => `${projectId}::${test}`;

function copy(settings: LoadSettings): LoadSettings {
  return { profile: { ...settings.profile }, thresholds: { ...settings.thresholds } };
}

export const useLoadStore = defineStore("load", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  const workbench = useWorkbenchStore();
  const plans = ref<Record<string, LoadPlan>>({});
  const drafts = ref<Record<string, LoadSettings>>({});
  const reports = ref<Record<string, LoadReport | null>>({});
  const views = ref<Record<string, LoadView>>({});
  const starting = ref<Record<string, boolean>>({});
  /** Charge refusée sur un environnement protégé : la confirmation est demandée (R5). */
  const confirming = ref<Record<string, boolean>>({});
  const errors = ref<Record<string, string>>({});
  let listening: Promise<unknown> | null = null;

  /** Avancement diffusé par le cœur : la charge affichée de son test suit. */
  function onReport(report: LoadReport): void {
    const k = key(report.project, report.test);
    const shown = reports.value[k];
    if (shown && shown.id !== report.id && shown.state === "running") return;
    reports.value[k] = report;
    views.value[k] = "report";
  }

  function listen(): void {
    listening ??= events.onLoad(onReport).catch(() => undefined);
  }

  async function open(projectId: string, test: string): Promise<void> {
    await windows.openSelection({ kind: "load", projectId, test });
  }

  async function load(projectId: string, test: string): Promise<LoadPlan | null> {
    listen();
    const k = key(projectId, test);
    const environment = workbench.activeEnvironment(projectId) ?? "";
    try {
      const plan = await ipc.loadPlan(projectId, test, environment);
      plans.value[k] = plan;
      errors.value[k] = "";
      drafts.value[k] ??= copy(plan.settings);
      if (!(k in reports.value) || plan.running) {
        const shown = plan.running ?? plan.last ?? null;
        reports.value[k] = shown;
        views.value[k] = shown ? "report" : "plan";
      }
      return plan;
    } catch (caught) {
      errors.value[k] = caught instanceof IpcError ? caught.message : String(caught);
      return null;
    }
  }

  function planOf(projectId: string, test: string): LoadPlan | null {
    return plans.value[key(projectId, test)] ?? null;
  }

  function draftOf(projectId: string, test: string): LoadSettings | null {
    return drafts.value[key(projectId, test)] ?? null;
  }

  function reportOf(projectId: string, test: string): LoadReport | null {
    return reports.value[key(projectId, test)] ?? null;
  }

  function viewOf(projectId: string, test: string): LoadView {
    return views.value[key(projectId, test)] ?? "plan";
  }

  function isRunning(projectId: string, test: string): boolean {
    return reportOf(projectId, test)?.state === "running";
  }

  function showPlan(projectId: string, test: string): void {
    const k = key(projectId, test);
    views.value[k] = "plan";
    const report = reports.value[k];
    if (report) drafts.value[k] = copy(report.settings);
  }

  /** « Lancer la charge » ; sur un environnement protégé, demande confirmation (R5). */
  async function launch(projectId: string, test: string, confirmed = false): Promise<void> {
    listen();
    await listening;
    const k = key(projectId, test);
    const plan = plans.value[k];
    const settings = drafts.value[k];
    if (!plan || !settings || starting.value[k]) return;
    starting.value[k] = true;
    confirming.value[k] = false;
    errors.value[k] = "";
    try {
      const report = await ipc.loadStart(projectId, test, plan.environment, settings, confirmed);
      reports.value[k] = report;
      views.value[k] = "report";
    } catch (caught) {
      if (caught instanceof IpcError && caught.kind === "protectedEnvironment") {
        confirming.value[k] = true;
        return;
      }
      errors.value[k] = caught instanceof IpcError ? caught.message : String(caught);
    } finally {
      starting.value[k] = false;
    }
  }

  function cancelConfirm(projectId: string, test: string): void {
    confirming.value[key(projectId, test)] = false;
  }

  /** « Arrêter » : ce qui a été mesuré est gardé, la fin arrive par l'événement. */
  async function stop(projectId: string, test: string): Promise<void> {
    const report = reportOf(projectId, test);
    if (!report || report.state !== "running") return;
    await ipc.loadStop(report.id);
  }

  /** « Relancer » : mêmes réglages que la charge affichée. */
  async function relaunch(projectId: string, test: string): Promise<void> {
    const k = key(projectId, test);
    const report = reports.value[k];
    if (report) drafts.value[k] = copy(report.settings);
    await launch(projectId, test);
  }

  async function exportReport(
    projectId: string,
    test: string,
    format: DashboardFormat,
  ): Promise<void> {
    const report = reportOf(projectId, test);
    if (!report) return;
    const path = await ipc.loadExport(projectId, report.id, format);
    if (path) toasts.show(`Exporté : ${path}`);
  }

  return {
    plans,
    drafts,
    reports,
    views,
    starting,
    confirming,
    errors,
    onReport,
    open,
    load,
    planOf,
    draftOf,
    reportOf,
    viewOf,
    isRunning,
    showPlan,
    launch,
    cancelConfirm,
    stop,
    relaunch,
    exportReport,
  };
});
