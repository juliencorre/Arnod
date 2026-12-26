/**
 * Corps de la réponse affichée (`docs/plan-mvp-a-reponse.md`, écran 5.1-b bis), par onglet de
 * requête : format choisi, mise en forme, aperçu HTML, filtre JSONPath et ses correspondances.
 * Le cœur met en forme, filtre et tire les vérifications ; ce store garde l'état d'affichage et
 * relaie les actions (copier, enregistrer, effacer, ajouter une vérification).
 */
import { defineStore } from "pinia";
import { reactive } from "vue";

import { events, ipc } from "@/lib/ipc";
import { useToastStore } from "@/stores/toasts";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";
import type {
  Assertion,
  FilterMatch,
  FilterResult,
  HtmlNode,
  RenderedBody,
  ResponseFormat,
  SendPhases,
} from "@/types/ipc";

/** Attente après la dernière frappe avant d'évaluer le filtre. */
export const FILTER_DEBOUNCE_MS = 150;

/** Ce que montre l'onglet « Réponse » : le corps, ses en-têtes, ou l'aperçu rendu d'un HTML. */
export type ResponsePart = "body" | "headers" | "preview";

/** État d'affichage du corps d'une réponse, pour un onglet de requête. */
export interface BodyView {
  /** Format choisi ; `null` : celui détecté par le cœur (R1). */
  format: ResponseFormat | null;
  rendered: RenderedBody | null;
  part: ResponsePart;
  /** Replier les lignes longues à l’écran, sans modifier le contenu reçu. */
  wrap: boolean;
  nodes: HtmlNode[] | null;
  /** Expression JSONPath saisie. */
  expression: string;
  result: FilterResult | null;
  /** Correspondance courante, surlignée plus fort et cible de « + Vérification ». */
  current: number;
  /** Filtre ouvert par l'entonnoir ou Ctrl+F (5.1-b bis, E3). */
  filterOpen: boolean;
}

function emptyView(): BodyView {
  return {
    format: null,
    rendered: null,
    part: "body",
    wrap: true,
    nodes: null,
    expression: "",
    result: null,
    current: 0,
    filterOpen: false,
  };
}

export const useResponseStore = defineStore("response", () => {
  const views = reactive<Record<string, BodyView>>({});
  const workbench = useWorkbenchStore();
  const toasts = useToastStore();
  /** Dernier appel par onglet : une réponse plus ancienne est ignorée. */
  const renderTurn = new Map<string, number>();
  const filterTurn = new Map<string, number>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function view(key: string): BodyView {
    const existing = views[key];
    if (existing) return existing;
    views[key] = emptyView();
    return views[key];
  }

  function response(key: string) {
    return workbench.editors[key]?.outcome?.response ?? null;
  }

  /** Met en forme le corps reçu, dans le format choisi ou détecté (R1 à R3). */
  async function render(key: string): Promise<void> {
    const current = view(key);
    const received = response(key);
    const turn = (renderTurn.get(key) ?? 0) + 1;
    renderTurn.set(key, turn);
    if (!received) {
      current.rendered = null;
      current.nodes = null;
      return;
    }
    const rendered = await ipc.responseRender(received.body, received.headers, current.format);
    if (renderTurn.get(key) !== turn) return;
    current.rendered = rendered;
    current.nodes = null;
    if (current.part !== "preview") return;
    if (rendered.format === "html") await loadPreview(key);
    else current.part = "body";
  }

  /** Format choisi dans « ⋯ » ; celui que le cœur détecte redevient automatique. */
  async function setFormat(key: string, format: ResponseFormat): Promise<void> {
    const current = view(key);
    current.format = format === current.rendered?.detected ? null : format;
    await render(key);
  }

  async function loadPreview(key: string): Promise<void> {
    const current = view(key);
    const received = response(key);
    if (!received || current.nodes) return;
    current.nodes = await ipc.responsePreview(received.body);
  }

  /** Corps, en-têtes, ou aperçu rendu d'un corps HTML (R4). */
  async function setPart(key: string, part: ResponsePart): Promise<void> {
    view(key).part = part;
    if (part === "preview") await loadPreview(key);
  }

  /** Évalue le filtre maintenant (R5, R7). */
  async function runFilter(key: string): Promise<void> {
    const current = view(key);
    const received = response(key);
    const turn = (filterTurn.get(key) ?? 0) + 1;
    filterTurn.set(key, turn);
    if (!received || current.expression.trim() === "") {
      current.result = null;
      current.current = 0;
      return;
    }
    const result = await ipc.responseFilter(received.body, current.expression);
    if (filterTurn.get(key) !== turn) return;
    current.result = result;
    current.current = 0;
  }

  /** Change l'expression ; le filtre est évalué après une courte pause. */
  function setExpression(key: string, expression: string): void {
    view(key).expression = expression;
    const pending = timers.get(key);
    if (pending !== undefined) clearTimeout(pending);
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        void runFilter(key);
      }, FILTER_DEBOUNCE_MS),
    );
  }

  /** Ouvre ou ferme le filtre ; fermé, son expression et ses correspondances sont oubliées. */
  function setFilterOpen(key: string, open: boolean): void {
    const current = view(key);
    current.filterOpen = open;
    if (open) return;
    const pending = timers.get(key);
    if (pending !== undefined) clearTimeout(pending);
    timers.delete(key);
    // Un filtre encore en route est ignoré à son retour.
    filterTurn.set(key, (filterTurn.get(key) ?? 0) + 1);
    current.expression = "";
    current.result = null;
    current.current = 0;
  }

  /** Passe à la correspondance suivante (`delta` 1) ou précédente (-1), en boucle. */
  function move(key: string, delta: number): void {
    const current = view(key);
    const count = current.result?.matches.length ?? 0;
    if (count === 0) return;
    current.current = (current.current + delta + count) % count;
  }

  function currentMatch(key: string): FilterMatch | null {
    const current = views[key];
    return current?.result?.matches[current.current] ?? null;
  }

  /** Copie le corps reçu, tel quel (R10 : un corps tronqué est signalé). */
  async function copy(key: string): Promise<void> {
    const received = response(key);
    if (!received) return;
    try {
      await navigator.clipboard.writeText(received.body);
      toasts.show(received.truncated ? "Corps copié (tronqué à 5 Mo)." : "Corps copié.");
    } catch {
      toasts.show("Copie impossible : le presse-papiers est indisponible.", { tone: "error" });
    }
  }

  /** Enregistre le corps reçu dans un fichier choisi dans le sélecteur natif (R8, R10). */
  async function save(key: string): Promise<void> {
    const received = response(key);
    const editor = workbench.editors[key];
    if (!received || !editor) return;
    const format = view(key).rendered?.format ?? "text";
    try {
      const path = await ipc.responseSave(
        received.body,
        editor.draft?.name ?? "",
        format,
        received.truncated,
      );
      if (path === null) return;
      toasts.show(
        received.truncated
          ? `Corps enregistré dans ${path} (tronqué à 5 Mo).`
          : `Corps enregistré dans ${path}.`,
      );
    } catch (error) {
      toasts.showError(error);
    }
  }

  /**
   * Efface la réponse affichée, dans toutes les fenêtres (R9) ; la notification propose
   * « Annuler », qui la rétablit (étude des parcours E3, X11).
   */
  async function clear(key: string): Promise<void> {
    const editor = workbench.editors[key];
    if (!editor) return;
    try {
      const cleared = await ipc.responseClear(editor.projectId, editor.path);
      workbench.applyResult(cleared.result);
      const current = view(key);
      current.rendered = null;
      current.nodes = null;
      current.result = null;
      current.current = 0;
      const token = cleared.undoToken;
      toasts.show(
        "Réponse effacée.",
        token === null
          ? {}
          : {
              action: {
                label: "Annuler",
                run: async () => {
                  workbench.applyResult(await ipc.responseClearUndo(token));
                },
              },
            },
      );
    } catch (error) {
      toasts.showError(error);
    }
  }

  // --- Chronologie en direct (5.1-a, étude des parcours E1) ------------------------------

  /** Phases franchies par l'envoi en cours de chaque requête, diffusées par le cœur. */
  const phases = reactive<Record<string, SendPhases>>({});
  let listening = false;

  /** Écoute l'avancement des envois (une fois par fenêtre). */
  function followProgress(): void {
    if (listening) return;
    listening = true;
    events
      .onSendProgress((change) => {
        phases[requestKey(change.projectId, change.path)] = change.progress;
      })
      .catch(() => {
        listening = false;
      });
  }

  /** Un envoi commence : les phases du précédent sont oubliées. */
  function resetPhases(key: string): void {
    Reflect.deleteProperty(phases, key);
  }

  /**
   * Ajoute au brouillon la vérification tirée d'une correspondance (R6) ; renvoie faux si une
   * vérification de même cible et même opérateur existe déjà.
   */
  function addAssertion(key: string, found: FilterMatch): boolean {
    const draft = workbench.editors[key]?.draft;
    const assertion: Assertion | null = found.assertion;
    if (!draft || !assertion) return false;
    const exists = draft.assertions.some(
      (a) => a.target === assertion.target && a.operator === assertion.operator,
    );
    if (exists) {
      toasts.show(`L'assertion sur ${assertion.target} existe déjà.`);
      return false;
    }
    const taken = new Set(draft.assertions.map((a) => a.id));
    draft.assertions = [
      ...draft.assertions,
      taken.has(assertion.id)
        ? { ...assertion, id: `${assertion.id}-${crypto.randomUUID().slice(0, 8)}` }
        : { ...assertion },
    ];
    toasts.show(`Assertion ajoutée sur ${assertion.target}.`);
    return true;
  }

  /**
   * « Extraire dans une variable » (lot E, 4.2-b bis) : la valeur trouvée devient une extraction
   * de la requête, que les étapes suivantes du test lisent. `name` : le nom saisi, sinon celui
   * tiré de la place de la valeur.
   */
  function addExtraction(key: string, found: FilterMatch, name?: string): string | null {
    const target = found.assertion?.target;
    if (target === undefined) return null;
    const added = workbench.addExtraction(key, target, name);
    if (added !== null) toasts.show(`Variable « ${added} » extraite de ${target}.`);
    return added;
  }

  /**
   * Valeur cliquée dans le corps (4.2-b bis, AM32, E4) : le cœur relit son chemin canonique
   * comme une expression JSONPath et donne l'assertion d'égalité qu'elle porte, comme pour une
   * correspondance du filtre. `null` si la valeur ne s'écrit pas en notation pointée.
   */
  async function matchAt(key: string, path: string): Promise<FilterMatch | null> {
    const received = response(key);
    if (!received) return null;
    const result = await ipc.responseFilter(received.body, path);
    return result.matches[0] ?? null;
  }

  /** « Extraire dans une variable » d'une valeur cliquée dans le corps (AM32). */
  async function extractAt(key: string, path: string, name?: string): Promise<string | null> {
    const found = await matchAt(key, path);
    return found ? addExtraction(key, found, name) : null;
  }

  /**
   * Retire une assertion (E6, X11) : elle quitte la requête (enregistrée comme toute modification)
   * et la notification propose « Annuler », qui la remet à sa place.
   */
  async function removeAssertion(key: string, id: string): Promise<void> {
    const editor = workbench.editors[key];
    const draft = editor?.draft;
    const index = draft?.assertions.findIndex((a) => a.id === id) ?? -1;
    const removed = draft?.assertions[index];
    if (!draft || !removed) return;
    /** Son résultat comptait : retirée, il ne compte plus ; annulé, il compte de nouveau. */
    const counted = editor.outcome?.assertions.some((a) => a.id === id && !a.ignored) ?? false;
    await workbench.removeCheck(key, id);
    toasts.show(`Assertion ${removed.target} retirée de la requête.`, {
      action: {
        label: "Annuler",
        run: async () => {
          const editor = workbench.editors[key];
          const current = editor?.draft;
          if (!editor || !current || current.assertions.some((a) => a.id === removed.id)) return;
          const list = [...current.assertions];
          list.splice(Math.min(index, list.length), 0, removed);
          current.assertions = list;
          // Renvoyée depuis, la requête n'a plus de résultat pour elle.
          if (!counted || !editor.outcome?.assertions.some((a) => a.id === removed.id)) return;
          workbench.applyResult(
            await ipc.resultUnignoreCheck(editor.projectId, editor.path, removed.id),
          );
        },
      },
    });
  }

  return {
    views,
    view,
    render,
    setFormat,
    setPart,
    runFilter,
    setExpression,
    setFilterOpen,
    move,
    currentMatch,
    copy,
    save,
    clear,
    addAssertion,
    addExtraction,
    matchAt,
    extractAt,
    removeAssertion,
    phases,
    followProgress,
    resetPhases,
  };
});
