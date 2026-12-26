/**
 * Fichiers de l'explorateur déposés sur la fenêtre (docs/plan-glisser-partout.md, GP1, GP2 ; 2.3-c).
 *
 * Un élément les reçoit s'il porte `data-file-target` : l'identifiant d'un projet, vide pour en créer
 * un, `IMPORT_TARGET` pour la fenêtre « Importer » (R7). Sous le pointeur, le plus proche l'emporte ;
 * ailleurs, celui qui porte `data-file-default`, l'onglet affiché. Une fenêtre de dialogue sans cette
 * marque les refuse. Une cible de la page qui les prend elle-même le dit par `takeFiles`.
 */
import { onBeforeUnmount, onMounted, type ComputedRef } from "vue";

import { useDragMark } from "@/composables/useDragMark";
import { useGuard } from "@/composables/useGuard";
import { useProjectActions } from "@/composables/useProjectActions";
import {
  type DroppedItems,
  droppedItems,
  hasFiles,
  mayServe,
  readDropped,
} from "@/lib/droppedFiles";
import { countLabel } from "@/lib/format";
import { useCatalogStore } from "@/stores/catalog";
import { useContractsStore } from "@/stores/contracts";
import { useImportStore } from "@/stores/imports";
import { useNavigationStore } from "@/stores/navigation";
import { type ToastAction, useToastStore } from "@/stores/toasts";
import type { ContractView, DropRefusal } from "@/types/ipc";

/** `data-file-target` de la fenêtre « Importer » : ce qu'on y dépose remplace ce qu'elle montre. */
export const IMPORT_TARGET = "import";

/** Le cadre montré pendant le survol. */
export interface FileFrame {
  /** `data-file-target` de ce qui recevra le fichier. */
  target: string;
  /** Ce que fera le dépôt. */
  text: string;
  /** Place à l'écran de ce qui le recevra. */
  box: { left: number; top: number; width: number; height: number };
  /** La fenêtre de dialogue qui le recevra : rien ne se dessine au-dessus d'elle. */
  dialog: HTMLElement | null;
}

/** Ce qui recevrait les fichiers, le pointeur étant sur `pointed` (R7). */
function targetAt(pointed: EventTarget | null): HTMLElement | null {
  if (!(pointed instanceof Element)) return null;
  const near = pointed.closest<HTMLElement>("[data-file-target], dialog");
  const target = near ?? document.querySelector<HTMLElement>("[data-file-default]");
  return target?.dataset.fileTarget === undefined ? null : target;
}

/** Partie visible de `element` : les volets qui défilent en cachent le reste. */
function visibleBox(element: HTMLElement): FileFrame["box"] {
  let { left, top, right, bottom } = element.getBoundingClientRect();
  const inPage = !(element instanceof HTMLDialogElement);
  for (let parent = inPage ? element.parentElement : null; parent; parent = parent.parentElement) {
    if (getComputedStyle(parent).overflowY === "visible") continue;
    const clip = parent.getBoundingClientRect();
    left = Math.max(left, clip.left);
    top = Math.max(top, clip.top);
    right = Math.min(right, clip.right);
    bottom = Math.min(bottom, clip.bottom);
  }
  return { left, top, width: Math.max(right - left, 0), height: Math.max(bottom - top, 0) };
}

export function useFileDrop(): { frame: ComputedRef<FileFrame | null> } {
  const catalog = useCatalogStore();
  const contracts = useContractsStore();
  const imports = useImportStore();
  const navigation = useNavigationStore();
  const toasts = useToastStore();
  const { addExistingProject } = useProjectActions();
  const guard = useGuard();
  const { mark: frame, over, leave, take } = useDragMark<FileFrame>();

  function textOf(target: string): string {
    if (target === IMPORT_TARGET) return "Déposez pour l'importer";
    if (target === "") return "Déposez pour créer un projet";
    return `Déposez pour ajouter à « ${catalog.projectById(target)?.name ?? ""} »`;
  }

  /** Avant toute cible : la fenêtre n'ouvre jamais un fichier à la place d'Arnod (R4). */
  function protect(event: DragEvent): void {
    if (!event.dataTransfer || !hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "none";
  }

  function onDragOver(event: DragEvent): void {
    if (!event.dataTransfer || !hasFiles(event)) return;
    // Une cible de la page a pris les fichiers : elle passe devant (R7).
    const taken = event.dataTransfer.dropEffect !== "none";
    const element = taken || !mayServe(event) ? null : targetAt(event.target);
    if (!element) {
      over(null);
      return;
    }
    event.dataTransfer.dropEffect = "copy";
    const target = element.dataset.fileTarget ?? "";
    over({
      target,
      text: textOf(target),
      box: visibleBox(element),
      dialog: element.closest("dialog"),
    });
  }

  function onDrop(event: DragEvent): void {
    const place = take();
    if (!place || !hasFiles(event)) return;
    // Lus avant toute attente : le contenu du glissé disparaît avec l'évènement.
    const items = droppedItems(event.dataTransfer);
    guard(() => receive(items, place.target));
  }

  /** Contrats ajoutés au projet ; collection montrée par « Importer », rien n'est encore écrit (R6). */
  async function receive(items: DroppedItems, target: string): Promise<void> {
    const importing = target === IMPORT_TARGET ? imports.dialog : null;
    const projectId = target === IMPORT_TARGET || target === "" ? null : target;
    const content = await readDropped(items);
    const dropped = await imports.recognize(content, projectId !== null);
    const files = dropped.contracts.map((name) => ({
      name,
      text: content.files.find((file) => file.path === name)?.text ?? "",
    }));
    const { added, refusals } =
      projectId === null ? { added: [], refusals: [] } : await contracts.addFiles(projectId, files);
    if (dropped.source) {
      imports.openDropped(
        importing ? importing.projectId : projectId,
        importing ? importing.workspaceId : navigation.currentWorkspaceId,
        dropped.source,
      );
    }
    const reasons = [...content.unread, ...dropped.refusals.map((r) => r.message), ...refusals];
    if (importing) imports.refusal = reasons.length === 0 ? null : refusalText(reasons);
    else announce(projectId, added, reasons, remedy(projectId, content.unread, dropped.refusals));
  }

  /** Quoi faire de ce qu'un dépôt ne peut pas donner : le choisir sur le disque. */
  function remedy(
    projectId: string | null,
    unread: string[],
    refusals: DropRefusal[],
  ): ToastAction | null {
    const workspace = navigation.currentWorkspaceId;
    if (refusals.some((refusal) => refusal.openFolder))
      return { label: "Ouvrir un dossier…", run: () => addExistingProject(workspace) };
    if (unread.length > 0)
      return {
        label: "Importer…",
        run: () => {
          imports.open(projectId, workspace);
        },
      };
    return null;
  }

  /** Une seule raison, la première : dix fichiers refusés ne font pas dix phrases. */
  function refusalText([first = "", ...others]: string[]): string {
    if (others.length === 0) return first;
    return `${first} ${countLabel(others.length, "autre élément refusé", "autres éléments refusés")}.`;
  }

  function announce(
    projectId: string | null,
    added: ContractView[],
    reasons: string[],
    help: ToastAction | null,
  ): void {
    const parts: string[] = [];
    const [first] = added;
    if (first)
      parts.push(
        added.length === 1
          ? `Contrat « ${first.name} » ajouté.`
          : `${String(added.length)} contrats ajoutés.`,
      );
    if (reasons.length > 0) parts.push(refusalText(reasons));
    if (parts.length === 0) return;
    const paths = added.map((contract) => contract.path);
    const undo: ToastAction | null =
      projectId !== null && first
        ? { label: "Annuler", run: () => contracts.withdraw(projectId, paths) }
        : null;
    toasts.show(parts.join(" "), {
      tone: reasons.length > 0 ? "error" : "info",
      action: undo ?? help ?? undefined,
      secondary: undo ? (help ?? undefined) : undefined,
    });
  }

  const capture = { capture: true };
  onMounted(() => {
    window.addEventListener("dragover", protect, capture);
    window.addEventListener("drop", protect, capture);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", onDrop);
  });
  onBeforeUnmount(() => {
    window.removeEventListener("dragover", protect, capture);
    window.removeEventListener("drop", protect, capture);
    window.removeEventListener("dragover", onDragOver);
    window.removeEventListener("dragleave", leave);
    window.removeEventListener("drop", onDrop);
  });

  return { frame };
}
