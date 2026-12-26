/**
 * Brouillons de la fenêtre (plan qualité, R6) : avant de fermer, détacher, rattacher, déplacer,
 * quitter ou installer, tout ce qui est modifié est enregistré ; ce qui ne peut pas l'être
 * (échec, conflit, secret en attente, source de contrat illisible) arrête l'action et le dit.
 */
import { useContractsStore } from "@/stores/contracts";
import { useFlowsStore } from "@/stores/flows";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";

/** Dernier segment d'un chemin, sans extension : le nom montré d'un fichier. */
function fileName(path: string): string {
  return (path.split("/").at(-1) ?? path).replace(/\.(ya?ml|json)$/, "");
}

/** Raison suivie d'un seul point final. */
function ending(reason: string): string {
  let end = reason.trimEnd();
  while (end.endsWith(".")) end = end.slice(0, -1).trimEnd();
  return `${end}.`;
}

export function useDrafts() {
  const workbench = useWorkbenchStore();
  const contracts = useContractsStore();
  const toasts = useToastStore();

  /** Message d'un brouillon resté non enregistré, `null` s'il n'y en a pas. */
  function refusal(requests: string[], contractKeys: string[]): string | null {
    const first = requests[0];
    if (first !== undefined) {
      const editor = workbench.editors[first];
      const name = editor?.draft?.name ?? fileName(editor?.path ?? first);
      const others = requests.length + contractKeys.length - 1;
      const more = others > 0 ? ` (et ${String(others)} autre${others > 1 ? "s" : ""})` : "";
      return `« ${name} »${more} n'est pas enregistrée : ${ending(workbench.unsavedReason(first))}`;
    }
    const contract = contractKeys[0];
    if (contract !== undefined) {
      const entry = contracts.open[contract];
      const reason = ending(entry?.saveError ?? "illisible");
      return `Source du contrat « ${fileName(entry?.path ?? contract)} » non enregistrée : ${reason}`;
    }
    return null;
  }

  /** Message d'un test dont le schéma n'est pas enregistré, `null` s'il n'y en a pas. */
  function flowRefusal(tests: string[]): string | null {
    const first = tests[0];
    return first === undefined
      ? null
      : `Le schéma de « ${fileName(first)} » n'est pas enregistré : réessayez.`;
  }

  /** Enregistre une requête ; `false`, et la raison montrée, si elle ne l'est pas. */
  async function saveRequest(key: string): Promise<boolean> {
    if ((await workbench.save(key)) === "saved") return true;
    toasts.show(refusal([key], []) ?? "", { tone: "error" });
    return false;
  }

  /**
   * Enregistre un contrat, sa source et les endpoints modifiés dans sa page
   * (docs/plan-contrat-une-page.md, CO12) ; `false`, et la raison montrée, si l'un ne l'est pas.
   */
  async function saveContract(key: string): Promise<boolean> {
    const entry = contracts.open[key];
    const endpoints = entry ? workbench.contractEditors(entry.projectId, entry.path) : [];
    const unsaved: string[] = [];
    for (const { projectId, path } of endpoints) {
      const request = requestKey(projectId, path);
      if ((await workbench.save(request)) !== "saved") unsaved.push(request);
    }
    const message = refusal(unsaved, (await contracts.save(key)) ? [] : [key]);
    if (message !== null) toasts.show(message, { tone: "error" });
    return message === null;
  }

  /**
   * Enregistre un test, son schéma et ses étapes ouvertes (docs/plan-test-une-page.md, PT16) ;
   * `false`, et la raison montrée, si l'un ne l'est pas.
   */
  async function saveTest(projectId: string, path: string): Promise<boolean> {
    const message = await saveTouching([{ projectId, paths: [path] }]);
    if (message !== null) toasts.show(message, { tone: "error" });
    return message === null;
  }

  /**
   * Enregistre contrats, schémas de tests et requêtes modifiés de la fenêtre. `null` si tout
   * l'est, sinon le message à montrer (rien n'est montré ici : l'appelant choisit, notification ou
   * erreur).
   */
  async function saveAll(): Promise<string | null> {
    const keys = Object.keys(contracts.open);
    const saved = await Promise.all(keys.map((key) => contracts.save(key)));
    const contractKeys = keys.filter((_, i) => !saved[i]);
    const tests = await useFlowsStore().saveAll();
    const requests = await workbench.saveAll();
    return refusal(requests, contractKeys) ?? flowRefusal(tests);
  }

  /**
   * Avant une action sur l'arborescence (déplacer, dupliquer, transférer, annuler) : enregistre
   * toutes les requêtes modifiées, mais ne refuse que pour celles que l'action touche, dans
   * `places` (projet, puis chemins : la requête ou un dossier qui la contient ; `""` : tout le
   * projet). Un brouillon en attente ailleurs n'empêche rien. `null` si l'action peut partir.
   */
  async function saveTouching(
    places: { projectId: string; paths: string[] }[],
  ): Promise<string | null> {
    // Le schéma d'un test touché part avec lui : enregistré d'abord, sinon l'action s'arrête.
    const flows = await useFlowsStore().saveTouching(places);
    const unsaved = await workbench.saveAll();
    const touched = unsaved.filter((key) => {
      const editor = workbench.editors[key];
      if (!editor) return false;
      return places.some(
        (place) =>
          place.projectId === editor.projectId &&
          place.paths.some(
            (path) => path === "" || editor.path === path || editor.path.startsWith(`${path}/`),
          ),
      );
    });
    return refusal(touched, []) ?? flowRefusal(flows);
  }

  /** Comme `saveAll`, la raison d'un refus montrée en notification ; `true` si tout est écrit. */
  async function saveAllOrSay(): Promise<boolean> {
    const message = await saveAll();
    if (message !== null) toasts.show(message, { tone: "error" });
    return message === null;
  }

  /**
   * « Rattacher » ou fermeture d'une fenêtre détachée (Z6, IN2, IN3) : enregistre, puis rend ses
   * onglets à la fenêtre principale ; un brouillon non enregistré garde la fenêtre ouverte.
   */
  async function reattach(): Promise<boolean> {
    if (!(await saveAllOrSay())) return false;
    await useWindowsStore().reattach();
    return true;
  }

  return {
    saveRequest,
    saveContract,
    saveTest,
    saveAll,
    saveTouching,
    saveAllOrSay,
    reattach,
  };
}
