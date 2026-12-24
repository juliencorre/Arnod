/**
 * Libellé, méthode (badge) et état « modifié » d'un onglet de contenu, pour la barre des onglets,
 * Ctrl+Tab et la bulle de taille d'une séparation (1.4-b).
 */
import { findFolder } from "@/lib/tree";
import { useCatalogStore } from "@/stores/catalog";
import { contractKey, useContractsStore } from "@/stores/contracts";
import { useImportStore } from "@/stores/imports";
import { useRecetteStore } from "@/stores/recette";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useDecisionsStore } from "@/stores/decisions";
import { useCampaignsStore } from "@/stores/campaigns";
import { useRequirementsStore } from "@/stores/requirements";
import { useSecurityStore } from "@/stores/security";
import { useFlowsStore } from "@/stores/flows";
import { isTemplatePath } from "@/stores/templates";
import { findRequest, requestKey, useWorkbenchStore, type Editor } from "@/stores/workbench";
import type { ContentTab } from "@/types/ipc";

export interface TabInfo {
  name: string;
  badge: string;
  dirty: boolean;
}

export function useTabInfo(): (tab: ContentTab) => TabInfo {
  const workbench = useWorkbenchStore();
  const catalog = useCatalogStore();
  const contracts = useContractsStore();
  const imports = useImportStore();
  const recette = useRecetteStore();
  const requirements = useRequirementsStore();
  const campaigns = useCampaignsStore();
  const anomalies = useAnomaliesStore();
  const decisions = useDecisionsStore();
  const security = useSecurityStore();
  const flows = useFlowsStore();

  /** L'une de ces requêtes ouvertes a changé sans être encore enregistrée. */
  function anyDirty(editors: Editor[]): boolean {
    return editors.some(({ projectId, path }) => workbench.isDirty(requestKey(projectId, path)));
  }

  /** Libellé, méthode et état d'un onglet. */
  return function info(tab: ContentTab): { name: string; badge: string; dirty: boolean } {
    const content = tab.content;
    if (content.kind === "result") return { name: "Réponse", badge: "RÉP", dirty: false };
    if (content.kind === "run") {
      const number = workbench.runs[content.projectId]?.number ?? 0;
      return { name: number > 0 ? `Run #${String(number)}` : "Run", badge: "RUN", dirty: false };
    }
    if (content.kind === "environments") {
      return { name: "Environnements", badge: "ENV", dirty: false };
    }
    if (content.kind === "home") {
      return {
        name: catalog.projectById(content.projectId)?.name ?? "Accueil",
        badge: "⌂",
        dirty: false,
      };
    }
    if (content.kind === "mock") {
      return { name: content.name, badge: "MOCK", dirty: false };
    }
    if (content.kind === "product") {
      return { name: recette.tabName(content), badge: "PROD", dirty: false };
    }
    if (content.kind === "requirements" || content.kind === "requirement") {
      return {
        name: requirements.tabName(content),
        badge: "EXIG",
        dirty: requirements.hasDraft(content),
      };
    }
    if (content.kind === "validation" || content.kind === "campaign") {
      return { name: campaigns.tabName(content), badge: "CAMP", dirty: false };
    }
    if (content.kind === "testPlan") {
      return { name: campaigns.tabName(content), badge: "PLAN", dirty: false };
    }
    if (content.kind === "anomalies" || content.kind === "anomaly") {
      return { name: anomalies.tabName(content), badge: "ANOM", dirty: false };
    }
    if (content.kind === "review") {
      return { name: "À revoir", badge: "⟲", dirty: false };
    }
    if (content.kind === "security") {
      return { name: `Sécurité · ${security.titleOf(content)}`, badge: "SÉC", dirty: false };
    }
    if (content.kind === "load") {
      return {
        name: `Charge · ${content.test.split("/").at(-1) ?? content.test}`,
        badge: "CHG",
        dirty: false,
      };
    }
    if (content.kind === "agent") {
      return { name: `Agent · ${content.title}`, badge: "IA", dirty: false };
    }
    if (content.kind === "dashboard") {
      return { name: "Tableau de bord", badge: "◫", dirty: false };
    }
    if (content.kind === "pv") {
      return { name: decisions.tabName(content), badge: "PDF", dirty: false };
    }
    if (content.kind === "importReport") {
      const report = imports.reports[content.projectId];
      return {
        name: report ? `Rapport d'import · ${report.collection}` : "Rapport d'import",
        badge: "⇩",
        dirty: false,
      };
    }
    if (content.kind === "contract") {
      const key = contractKey(content.projectId, content.path);
      const summary = contracts.lists[content.projectId]?.find((c) => c.path === content.path);
      return {
        name:
          contracts.open[key]?.view?.name ??
          summary?.name ??
          content.path.split("/").at(-1) ??
          content.path,
        badge: "API",
        dirty:
          contracts.isDirty(key) ||
          anyDirty(workbench.contractEditors(content.projectId, content.path)),
      };
    }
    if (content.kind === "test") {
      return {
        name: content.path.split("/").at(-1) ?? content.path,
        badge: "TEST",
        dirty:
          flows.isDirty(content.projectId, content.path) ||
          anyDirty(workbench.stepEditors(content.projectId, content.path)),
      };
    }
    if (content.kind === "folder") {
      const tree = workbench.trees[content.projectId]?.tests ?? [];
      const template =
        isTemplatePath(content.path) || Boolean(findFolder(tree, content.path)?.template);
      return {
        name: content.path.split("/").at(-1) ?? content.path,
        badge: template ? "◇" : "DOS",
        dirty: false,
      };
    }
    const key = requestKey(content.projectId, content.path);
    const draft = workbench.editors[key]?.draft;
    const node = findRequest(workbench.trees[content.projectId]?.nodes ?? [], content.path);
    const fallback =
      content.path
        .split("/")
        .at(-1)
        ?.replace(/\.yml$/, "") ?? content.path;
    return {
      name: draft?.name ?? node?.name ?? fallback,
      badge:
        draft?.protocol === "graphql"
          ? "GQL"
          : draft?.protocol === "websocket"
            ? "WS"
            : draft?.protocol === "soap"
              ? "SOAP"
              : (draft?.method ?? (node?.kind === "request" ? node.method : null) ?? "GET"),
      dirty: workbench.isDirty(key),
    };
  };
}
