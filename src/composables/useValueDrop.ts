/**
 * Valeur d'une réponse, déposée dans une étape qui suit (docs/plan-test-une-page.md, PT8, PT10, R6,
 * R7). Survolée un instant, l'étape s'ouvre, puis les onglets de sa requête ; le champ sous le
 * pointeur se marque. Au lâcher, le navigateur y insère `{{nom}}` et la variable se crée dans la
 * requête qui a reçu la valeur ; « Annuler » défait les deux. Lâchée sur l'étape elle-même, la
 * variable est prête à coller, comme par « Utiliser dans ».
 */
import { nextTick, onBeforeUnmount, provide, shallowRef, watch, type ShallowRef } from "vue";

import { useGuard } from "@/composables/useGuard";
import { stepName, takesValue } from "@/lib/flow";
import { undoChange } from "@/lib/undoChange";
import { draggedValue, VALUE_STEPS, type DraggedValue, type ReceivedValue } from "@/lib/valueDrag";
import { besideReference } from "@/lib/variables";
import { type StepPanelTab, useFlowsStore } from "@/stores/flows";
import { useInputStore } from "@/stores/input";
import { useToastStore } from "@/stores/toasts";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";
import type { FlowStep, StepView } from "@/types/ipc";

/** Survol après lequel une étape, ou un onglet, s'ouvre. */
export const OPEN_AFTER_MS = 450;

/** Champ où le cœur remplace les `{{variables}}`. */
type Field = HTMLInputElement | HTMLTextAreaElement;

/** Page du test. */
export interface ValuePage {
  projectId: string;
  path: string;
  steps: FlowStep[];
  requests: StepView[];
  /** Étape montrée. */
  shown: string | null;
  /** Montre une étape. */
  show: (id: string) => void;
  /** Détail de l'étape montrée. */
  detail: HTMLElement | null;
}

/** Ce qui reçoit la valeur : un champ de l'étape montrée, ou une étape des étapes (`row`). */
type Aim = { step: FlowStep; field: Field } | { step: FlowStep; row: Element };

const copyOf = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null)) as unknown;

export function useValueDrop(page: () => ValuePage): {
  /** Étape survolée, qui recevra la valeur. */
  aimed: ShallowRef<string | null>;
  onDragOver: (event: DragEvent) => void;
  onDragLeave: (event: DragEvent) => void;
  onDrop: (event: DragEvent) => void;
} {
  const workbench = useWorkbenchStore();
  const flows = useFlowsStore();
  const inputs = useInputStore();
  const toasts = useToastStore();
  const guard = useGuard();

  /** Clé de la requête d'une étape. */
  function keyOf(step: FlowStep): string | null {
    const { projectId, path } = page();
    return step.kind === "request" ? requestKey(projectId, `${path}/${step.file}`) : null;
  }

  function sourceOf(editorKey: string): number {
    return page().steps.findIndex((step) => keyOf(step) === editorKey);
  }

  /** Étapes où la valeur peut servir : elles suivent celle qui l'a reçue (R6). */
  function after(editorKey: string): FlowStep[] {
    const from = sourceOf(editorKey);
    return from < 0
      ? []
      : page()
          .steps.slice(from + 1)
          .filter(takesValue);
  }

  const nameOf = (step: FlowStep): string => stepName(step, page().requests);

  // --- Survol --------------------------------------------------------------------------------

  const aimed = shallowRef<string | null>(null);
  /** Champ marqué. */
  let marked: Element | null = null;
  /** Ce qui s'ouvrira si le pointeur y reste. */
  let opening: { on: Element; timer: ReturnType<typeof setTimeout> } | null = null;
  /**
   * Une étape s'est ouverte au survol : sans dépôt, la page revient à celle de la valeur, et le
   * panneau d'une étape à cet onglet.
   */
  let strayed: { tab: StepPanelTab } | null = null;

  /** Montre l'étape là où elle reçoit la valeur : déjà jouée, elle s'ouvrirait sur son résultat. */
  function open(step: FlowStep): void {
    if (step.kind !== "request") flows.panelTab = "definition";
    page().show(step.id);
  }

  function mark(aim: Aim | null): void {
    const field = aim && "field" in aim ? aim.field : null;
    aimed.value = aim && "row" in aim ? aim.step.id : null;
    if (marked === field) return;
    marked?.removeAttribute("data-drop");
    field?.setAttribute("data-drop", "");
    marked = field;
  }

  function openLater(on: Element | null, open: () => void): void {
    if (opening?.on === on) return;
    clearTimeout(opening?.timer);
    opening = on && { on, timer: setTimeout(open, OPEN_AFTER_MS) };
  }

  function clear(): void {
    mark(null);
    openLater(null, () => undefined);
  }

  function aimOf(target: Element, value: DraggedValue): Aim | null {
    const row = target.closest<HTMLElement>("[data-step]");
    const id = row ? row.dataset.step : page().shown;
    const step = after(value.editorKey).find((s) => s.id === id);
    if (!step) return null;
    if (row) return { step, row };
    const field = target.closest<Field>("[data-variables]");
    return field && page().detail?.contains(field) && !field.disabled && !field.readOnly
      ? { step, field }
      : null;
  }

  function onDragOver(event: DragEvent): void {
    const value = draggedValue();
    // Déjà pris : les onglets « Assertions » et « Variables » de la réponse.
    if (value === null || event.defaultPrevented || !(event.target instanceof Element)) {
      clear();
      return;
    }
    const { shown, detail } = page();
    const aim = aimOf(event.target, value);
    mark(aim);
    if (aim) {
      // Arrêté ici, sinon la fenêtre refuserait la valeur. Un champ reste au navigateur : il montre
      // où le texte ira, et l'insère.
      event.stopPropagation();
      if ("row" in aim) {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
        openLater(aim.step.id === shown ? null : aim.row, () => {
          strayed ??= { tab: flows.panelTab };
          open(aim.step);
        });
        return;
      }
    }
    const tab = event.target.closest<HTMLElement>('.editor__tab[aria-selected="false"]');
    const opens =
      tab && detail?.contains(tab) && after(value.editorKey).some((s) => s.id === shown);
    openLater(opens ? tab : null, () => tab?.click());
  }

  function onDragLeave(event: DragEvent): void {
    const next = event.relatedTarget;
    if (next instanceof Node && (event.currentTarget as Node | null)?.contains(next)) return;
    clear();
  }

  watch(draggedValue, (value, was) => {
    if (value !== null) return;
    clear();
    if (strayed && was) {
      const source = page().steps[sourceOf(was.editorKey)];
      if (source) page().show(source.id);
      flows.panelTab = strayed.tab;
    }
    strayed = null;
  });
  onBeforeUnmount(clear);

  // --- Dépôt ---------------------------------------------------------------------------------

  function onDrop(event: DragEvent): void {
    const value = draggedValue();
    const aim = value && event.target instanceof Element ? aimOf(event.target, value) : null;
    clear();
    if (!value || !aim) return;
    strayed = null;
    event.stopPropagation();
    if ("field" in aim) {
      guard(() => insert(value, aim.step, aim.field));
      return;
    }
    event.preventDefault();
    guard(() => use(value, aim.step.id, value.name));
  }

  /** Brouillon où s'écrit une étape : celui de sa requête, sinon la sienne dans le schéma. */
  function draftOf(id: string): unknown {
    const { projectId, path } = page();
    const step = flows.drafts[flows.key(projectId, path)]?.steps.find((s) => s.id === id);
    const key = step ? keyOf(step) : null;
    return key === null ? step : workbench.editors[key]?.draft;
  }

  /** Le navigateur insère `{{nom}}` dans `field` juste après ; la variable se crée (R7). */
  async function insert(value: DraggedValue, step: FlowStep, field: Field): Promise<void> {
    const before = copyOf(draftOf(step.id));
    const kept = workbench.addExtraction(value.editorKey, value.source, value.name);
    if (!(await written(field)) || kept === null) {
      kept?.undo?.();
      return;
    }
    keepReferences(field, `{{${kept.name}}}`);
    const filled = copyOf(draftOf(step.id));
    // Le texte inséré est sélectionné : le curseur passe après lui, prêt pour la suite.
    field.focus();
    field.setSelectionRange(field.selectionEnd, field.selectionEnd);
    const title = nameOf(step);
    toasts.show(
      `Variable « ${kept.name} » ${kept.undo ? "créée et insérée" : "insérée"} dans « ${title} ».`,
      {
        action: {
          label: "Annuler",
          run: () => {
            if (undoChange(draftOf(step.id), before, filled)) kept.undo?.();
            else
              toasts.show(`« ${title} » a changé depuis : la variable « ${kept.name} » y reste.`);
          },
        },
      },
    );
    // Écrite, la variable est connue des étapes suivantes : elle n'y est plus soulignée.
    await workbench.save(value.editorKey);
    const key = keyOf(step);
    if (key !== null) await inputs.inspect(key);
  }

  /** « Utiliser dans » (PT10) : la variable se crée, l'étape s'ouvre et `{{nom}}` est à coller. */
  async function use(value: ReceivedValue, id: string, name: string): Promise<void> {
    const step = page().steps.find((s) => s.id === id);
    const kept =
      value.source === null ? null : workbench.addExtraction(value.editorKey, value.source, name);
    if (!step || kept === null) return;
    const text = `{{${kept.name}}}`;
    // Le presse-papiers n'accepte que pendant le geste.
    const copied = navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    );
    open(step);
    const key = keyOf(step);
    if (key !== null) workbench.focusUrl = key;
    await nextTick();
    if (key === null)
      page().detail?.querySelector<Field>("[data-variables]:not(:disabled)")?.focus();
    const action = kept.undo ? { label: "Annuler", run: kept.undo } : undefined;
    if (await copied) {
      toasts.show(`${text} copiée : collez-la dans « ${nameOf(step)} ».`, { action });
    } else {
      toasts.show(`Copie impossible : écrivez ${text} dans « ${nameOf(step)} ».`, {
        action,
        tone: "error",
      });
    }
    await workbench.save(value.editorKey);
  }

  provide(VALUE_STEPS, {
    after: (editorKey) =>
      after(editorKey).map((step) => ({
        id: step.id,
        number: page().steps.indexOf(step) + 1,
        name: nameOf(step),
      })),
    use,
  });

  return { aimed, onDragOver, onDragLeave, onDrop };
}

/** Attend le texte que le navigateur insère au dépôt ; `false` s'il n'en a pas inséré. */
function written(field: Field): Promise<boolean> {
  return new Promise((resolve) => {
    field.addEventListener(
      "input",
      () => {
        resolve(true);
      },
      { once: true },
    );
    setTimeout(() => {
      resolve(false);
    });
  });
}

/** Lâché au milieu d'une référence déjà là, le texte inséré (sélectionné) passe à son bord. */
function keepReferences(field: Field, inserted: string): void {
  const end = field.selectionEnd ?? 0;
  const start = end - inserted.length;
  if (start < 0 || field.value.slice(start, end) !== inserted) return;
  const text = field.value.slice(0, start) + field.value.slice(end);
  const at = besideReference(text, start);
  if (at === start) return;
  field.value = text.slice(0, at) + inserted + text.slice(at);
  field.setSelectionRange(at, at + inserted.length);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
