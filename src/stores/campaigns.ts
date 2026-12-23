/**
 * Validations, campagnes et plans de test (docs/plan-v7.md, lot C1, 6.3-0 à 6.3-f, 4.9-c). Le
 * cœur choisit les tests, numérote les exécutions et calcule l'évolution et le compte rendu ;
 * ce store garde ce qui est affiché, ouvre les onglets, lance une campagne par l'établi,
 * propose « Annuler » et suit `arnod://projet` en portée `recette` et `tree`.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { events, IpcError, ipc } from "@/lib/ipc";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type {
  CampaignEdit,
  CampaignReport,
  CampaignView,
  CampaignsChange,
  ContentRef,
  NewCampaign,
  PlanView,
  ProjectChange,
  TestPlanDraft,
  ValidationProposal,
  ValidationView,
  ValidationsView,
} from "@/types/ipc";

/** Fenêtre ouverte depuis un menu ou un bouton. */
export type CampaignDialog =
  | { kind: "newValidation"; projectId: string; version: string | null }
  | { kind: "newCampaign"; projectId: string; version: string; plan: string | null }
  | { kind: "deleteValidation"; projectId: string; version: string }
  | { kind: "deleteCampaign"; projectId: string; version: string; id: string };

type CampaignContent = Extract<
  ContentRef,
  { kind: "validation" } | { kind: "campaign" } | { kind: "testPlan" }
>;

export const campaignKey = (projectId: string, version: string, id: string): string =>
  `${projectId}::${version}::${id}`;
const validationKey = (projectId: string, version: string): string => `${projectId}::${version}`;
const planKey = (projectId: string, id: string): string => `${projectId}::${id}`;

export const useCampaignsStore = defineStore("campaigns", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  /** Section « Campagnes » lue, par projet. */
  const lists = ref<Record<string, ValidationsView>>({});
  /** Validations ouvertes. */
  const validations = ref<Record<string, ValidationView>>({});
  /** Campagnes ouvertes (vues depuis l'environnement choisi). */
  const campaigns = ref<Record<string, CampaignView>>({});
  /** Environnement montré par l'onglet d'une campagne (sinon celui du projet). */
  const shownEnv = ref<Record<string, string>>({});
  /** Compte rendu montré dans l'onglet d'une campagne (6.3-d). */
  const reports = ref<Record<string, CampaignReport>>({});
  /** Plans ouverts. */
  const plans = ref<Record<string, PlanView>>({});
  /** Run lancé par une campagne, par campagne (6.3-f). */
  const live = ref<Record<string, { runId: string; environment: string; previous: number | null }>>(
    {},
  );
  /** Lancement à confirmer sur un environnement protégé. */
  const confirm = ref<{ projectId: string; version: string; id: string } | null>(null);
  const dialog = ref<CampaignDialog | null>(null);
  let subscribed = false;

  function validationOf(projectId: string, version: string): ValidationView | null {
    return validations.value[validationKey(projectId, version)] ?? null;
  }

  function campaignOf(projectId: string, version: string, id: string): CampaignView | null {
    return campaigns.value[campaignKey(projectId, version, id)] ?? null;
  }

  function reportOf(projectId: string, version: string, id: string): CampaignReport | null {
    return reports.value[campaignKey(projectId, version, id)] ?? null;
  }

  function planOf(projectId: string, id: string): PlanView | null {
    return plans.value[planKey(projectId, id)] ?? null;
  }

  /** Environnement montré : choisi dans l'onglet, sinon l'environnement du projet. */
  function environmentOf(projectId: string, version: string, id: string): string {
    const chosen = shownEnv.value[campaignKey(projectId, version, id)];
    if (chosen) return chosen;
    const workbench = useWorkbenchStore();
    return (
      workbench.activeEnvironment(projectId) ??
      workbench.environments[projectId]?.environments[0]?.name ??
      ""
    );
  }

  function summaryOf(projectId: string, version: string) {
    return lists.value[projectId]?.validations.find((v) => v.version === version) ?? null;
  }

  function validationTitle(projectId: string, version: string): string {
    const v = validationOf(projectId, version) ?? summaryOf(projectId, version);
    return v ? `${v.productName} ${v.versionNumber}` : "Validation";
  }

  function campaignName(projectId: string, version: string, id: string): string {
    return (
      campaignOf(projectId, version, id)?.name ??
      summaryOf(projectId, version)?.campaigns.find((c) => c.id === id)?.name ??
      id
    );
  }

  function planName(projectId: string, id: string | null): string {
    if (id === null) return "Nouveau plan de test";
    return (
      planOf(projectId, id)?.plan.name ??
      lists.value[projectId]?.plans.find((p) => p.id === id)?.name ??
      id
    );
  }

  function tabName(content: CampaignContent): string {
    if (content.kind === "validation") return validationTitle(content.projectId, content.version);
    if (content.kind === "campaign")
      return campaignName(content.projectId, content.version, content.id);
    return planName(content.projectId, content.id);
  }

  /** Fil d'Ariane : « Campagnes / Boutique v3 / Complète ». */
  function crumbs(content: CampaignContent): string[] {
    if (content.kind === "testPlan") return ["Campagnes", planName(content.projectId, content.id)];
    const parts = ["Campagnes", validationTitle(content.projectId, content.version)];
    if (content.kind === "campaign")
      parts.push(campaignName(content.projectId, content.version, content.id));
    return parts;
  }

  // --- Lecture -------------------------------------------------------------------------------

  async function load(projectId: string): Promise<ValidationsView> {
    const view = await ipc.recetteValidations(projectId);
    lists.value[projectId] = view;
    return view;
  }

  async function loadValidation(projectId: string, version: string): Promise<ValidationView> {
    const view = await ipc.recetteValidation(projectId, version);
    validations.value[validationKey(projectId, version)] = view;
    return view;
  }

  async function loadCampaign(
    projectId: string,
    version: string,
    id: string,
  ): Promise<CampaignView> {
    const key = campaignKey(projectId, version, id);
    const view = await ipc.recetteCampaign(
      projectId,
      version,
      id,
      environmentOf(projectId, version, id),
    );
    campaigns.value[key] = view;
    if (key in reports.value) await loadReport(projectId, version, id);
    return view;
  }

  async function loadReport(projectId: string, version: string, id: string): Promise<void> {
    reports.value[campaignKey(projectId, version, id)] = await ipc.recetteCampaignReport(
      projectId,
      version,
      id,
      environmentOf(projectId, version, id),
    );
  }

  function closeReport(projectId: string, version: string, id: string): void {
    const key = campaignKey(projectId, version, id);
    reports.value = Object.fromEntries(Object.entries(reports.value).filter(([k]) => k !== key));
  }

  async function loadPlan(projectId: string, id: string): Promise<PlanView> {
    const view = await ipc.recettePlan(projectId, id);
    plans.value[planKey(projectId, id)] = view;
    return view;
  }

  function proposal(projectId: string, version: string): Promise<ValidationProposal> {
    return ipc.recetteValidationProposal(projectId, version);
  }

  async function showEnvironment(
    projectId: string,
    version: string,
    id: string,
    environment: string,
  ): Promise<void> {
    shownEnv.value[campaignKey(projectId, version, id)] = environment;
    await loadCampaign(projectId, version, id);
  }

  /** Relit ce qui est ouvert pour ce projet. */
  async function refresh(projectId: string): Promise<void> {
    const drop = <T>(record: Record<string, T>, key: string): Record<string, T> =>
      Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
    const mine = (key: string) => key.startsWith(`${projectId}::`);
    await Promise.all([
      ...Object.keys(validations.value)
        .filter(mine)
        .map((key) =>
          loadValidation(projectId, key.slice(projectId.length + 2)).catch(() => {
            validations.value = drop(validations.value, key);
          }),
        ),
      ...Object.keys(campaigns.value)
        .filter(mine)
        .map((key) => {
          const [, version = "", id = ""] = key.split("::");
          return loadCampaign(projectId, version, id).catch(() => {
            campaigns.value = drop(campaigns.value, key);
          });
        }),
      ...Object.keys(plans.value)
        .filter(mine)
        .map((key) =>
          loadPlan(projectId, key.slice(projectId.length + 2)).catch(() => {
            plans.value = drop(plans.value, key);
          }),
        ),
    ]);
  }

  async function apply(projectId: string, change: CampaignsChange): Promise<CampaignsChange> {
    lists.value[projectId] = change.view;
    await refresh(projectId);
    return change;
  }

  function undoToast(projectId: string, message: string, token: string | null): void {
    toasts.show(message, {
      action: token
        ? {
            label: "Annuler",
            run: async () => {
              await apply(projectId, await ipc.recetteCampaignUndo(projectId, token));
            },
          }
        : undefined,
    });
  }

  async function closeWhere(test: (content: ContentRef) => boolean): Promise<void> {
    const tabs = windows.zones.flatMap((zone) =>
      zone.tabs.filter((t) => test(t.content)).map((t) => t.id),
    );
    if (tabs.length > 0) await windows.closeTabs(tabs);
  }

  // --- Ouverture -----------------------------------------------------------------------------

  async function openValidation(projectId: string, version: string, preview = false) {
    await windows.openSelection({ kind: "validation", projectId, version }, preview);
  }

  async function openCampaign(projectId: string, version: string, id: string, preview = false) {
    await windows.openSelection({ kind: "campaign", projectId, version, id }, preview);
  }

  async function openPlan(projectId: string, id: string | null, preview = false) {
    await windows.openSelection({ kind: "testPlan", projectId, id }, preview);
  }

  // --- Validations ---------------------------------------------------------------------------

  async function createValidation(projectId: string, version: string): Promise<void> {
    await apply(projectId, await ipc.recetteValidationCreate(projectId, version));
    await openValidation(projectId, version);
    toasts.show(`Validation de ${validationTitle(projectId, version)} créée.`);
  }

  async function removeValidation(projectId: string, version: string): Promise<void> {
    const title = validationTitle(projectId, version);
    const change = await ipc.recetteValidationDelete(projectId, version);
    await closeWhere(
      (c) =>
        (c.kind === "validation" || c.kind === "campaign") &&
        c.projectId === projectId &&
        c.version === version,
    );
    await apply(projectId, change);
    undoToast(projectId, `Validation de ${title} supprimée.`, change.undo);
  }

  // --- Campagnes -----------------------------------------------------------------------------

  /**
   * « Nouvelle campagne… » de l'accueil du projet (docs/plan-accueil-du-projet.md, PA2) : dans la
   * validation de la version en cours, sinon dans la dernière ; sans validation, elle se crée
   * d'abord.
   */
  async function startCampaign(projectId: string): Promise<void> {
    const known = (lists.value[projectId] ?? (await load(projectId))).validations;
    const target = known.find((v) => v.state === "inProgress") ?? known.at(-1);
    dialog.value = target
      ? { kind: "newCampaign", projectId, version: target.version, plan: null }
      : { kind: "newValidation", projectId, version: null };
  }

  async function createCampaign(
    projectId: string,
    version: string,
    campaign: NewCampaign,
    launchNow = false,
  ): Promise<string> {
    const change = await apply(
      projectId,
      await ipc.recetteCampaignCreate(projectId, version, campaign),
    );
    const id = change.id ?? "";
    await openCampaign(projectId, version, id);
    if (launchNow) await launch(projectId, version, id);
    else toasts.show(`Campagne « ${campaignName(projectId, version, id)} » créée.`);
    return id;
  }

  async function edit(
    projectId: string,
    version: string,
    id: string,
    changes: CampaignEdit,
  ): Promise<void> {
    await apply(projectId, await ipc.recetteCampaignEdit(projectId, version, id, changes));
  }

  async function removeCampaign(projectId: string, version: string, id: string): Promise<void> {
    const name = campaignName(projectId, version, id);
    const change = await ipc.recetteCampaignDelete(projectId, version, id);
    await closeWhere(
      (c) =>
        c.kind === "campaign" && c.projectId === projectId && c.version === version && c.id === id,
    );
    await apply(projectId, change);
    undoToast(projectId, `Campagne « ${name} » supprimée.`, change.undo);
  }

  /**
   * « ▶ Lancer sur … » (6.3-c) : le run de l'établi, suivi dans l'onglet de la campagne (6.3-f) ;
   * l'exécution est écrite par le cœur à la fin du run.
   */
  async function launch(
    projectId: string,
    version: string,
    id: string,
    confirmed = false,
  ): Promise<void> {
    const workbench = useWorkbenchStore();
    const environment = workbench.activeEnvironment(projectId);
    if (environment === null) {
      toasts.show("Choisissez un environnement pour le projet avant de lancer la campagne.");
      return;
    }
    const key = campaignKey(projectId, version, id);
    shownEnv.value[key] = environment;
    await workbench.saveAll();
    const before = await loadCampaign(projectId, version, id).catch(() => null);
    try {
      const run = await ipc.recetteCampaignLaunch(projectId, version, id, environment, confirmed);
      live.value[key] = {
        runId: run.id,
        environment,
        previous: before?.executions.at(-1)?.number ?? null,
      };
      workbench.follow(projectId, run);
      if (run.finished) await loadCampaign(projectId, version, id);
    } catch (caught) {
      if (caught instanceof IpcError && caught.kind === "protectedEnvironment") {
        confirm.value = { projectId, version, id };
      } else throw caught;
    }
  }

  async function confirmLaunch(): Promise<void> {
    const pending = confirm.value;
    confirm.value = null;
    if (pending) await launch(pending.projectId, pending.version, pending.id, true);
  }

  function liveOf(projectId: string, version: string, id: string) {
    return live.value[campaignKey(projectId, version, id)] ?? null;
  }

  function runningRun(projectId: string, version: string, id: string): string | null {
    return liveOf(projectId, version, id)?.runId ?? null;
  }

  async function saveConclusion(
    projectId: string,
    version: string,
    id: string,
    text: string,
  ): Promise<void> {
    await edit(projectId, version, id, {
      conclusion: { environment: environmentOf(projectId, version, id), text },
    });
  }

  async function exportReport(projectId: string, version: string, id: string): Promise<void> {
    const path = await ipc.recetteCampaignReportExport(
      projectId,
      version,
      id,
      environmentOf(projectId, version, id),
    );
    if (path !== null) toasts.show("Compte rendu exporté.");
  }

  // --- Plans ---------------------------------------------------------------------------------

  async function savePlan(
    projectId: string,
    id: string | null,
    plan: TestPlanDraft,
  ): Promise<string> {
    const change = await apply(projectId, await ipc.recettePlanSave(projectId, id, plan));
    const saved = change.id ?? "";
    if (id === null) {
      await closeWhere((c) => c.kind === "testPlan" && c.projectId === projectId && c.id === null);
      await openPlan(projectId, saved);
      toasts.show(`Plan de test « ${plan.name.trim()} » créé.`);
    }
    return saved;
  }

  async function removePlan(projectId: string, id: string): Promise<void> {
    const name = planName(projectId, id);
    const change = await ipc.recettePlanDelete(projectId, id);
    await closeWhere((c) => c.kind === "testPlan" && c.projectId === projectId && c.id === id);
    await apply(projectId, change);
    undoToast(projectId, `Plan de test « ${name} » supprimé.`, change.undo);
  }

  // --- Événements ----------------------------------------------------------------------------

  async function onProjectChange(change: ProjectChange): Promise<void> {
    if (change.scope !== "recette" && change.scope !== "tree") return;
    if (lists.value[change.projectId]) await load(change.projectId);
    await refresh(change.projectId);
  }

  async function subscribe(): Promise<void> {
    if (subscribed) return;
    subscribed = true;
    await events.onProject((change) => {
      void onProjectChange(change).catch(() => undefined);
    });
  }

  return {
    lists,
    validations,
    campaigns,
    reports,
    plans,
    live,
    confirm,
    dialog,
    validationOf,
    campaignOf,
    reportOf,
    planOf,
    environmentOf,
    tabName,
    crumbs,
    validationTitle,
    load,
    loadValidation,
    loadCampaign,
    loadReport,
    closeReport,
    loadPlan,
    proposal,
    showEnvironment,
    openValidation,
    openCampaign,
    openPlan,
    createValidation,
    removeValidation,
    startCampaign,
    createCampaign,
    edit,
    removeCampaign,
    launch,
    confirmLaunch,
    liveOf,
    runningRun,
    saveConclusion,
    exportReport,
    savePlan,
    removePlan,
    onProjectChange,
    subscribe,
  };
});
