/**
 * Contrat glissé depuis l'explorateur sur l'accueil d'un projet (docs/plan-accueil-du-projet.md, PA4 ;
 * 1.2-d sexies) : chaque fichier devient un contrat du projet et s'ouvre. Un glissé interne à Arnod
 * est refusé au survol ; un fichier qui n'est pas un contrat le dit et propose « Importer… ».
 */
import { ref, type Ref } from "vue";

import { useContractsStore } from "@/stores/contracts";
import { useImportStore } from "@/stores/imports";
import { useNavigationStore } from "@/stores/navigation";
import { useToastStore } from "@/stores/toasts";

export interface ContractDrop {
  /** Un fichier est au-dessus de l'accueil. */
  dropping: Ref<boolean>;
  onDragOver: (event: DragEvent) => void;
  onDragLeave: (event: DragEvent) => void;
  onDrop: (event: DragEvent) => Promise<void>;
}

/** Le glissé vient de l'explorateur, pas d'Arnod. */
function hasFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes("Files") ?? false;
}

export function useContractDrop(projectId: () => string): ContractDrop {
  const contracts = useContractsStore();
  const imports = useImportStore();
  const navigation = useNavigationStore();
  const toasts = useToastStore();
  const dropping = ref(false);

  function onDragOver(event: DragEvent): void {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    dropping.value = true;
  }

  function onDragLeave(event: DragEvent): void {
    const next = event.relatedTarget;
    if (next instanceof Node && (event.currentTarget as Node | null)?.contains(next)) return;
    dropping.value = false;
  }

  /** Refus d'un fichier ou d'un dossier : l'import reconnaît d'autres formats. */
  function refuse(message: string): void {
    const project = projectId();
    toasts.show(message, {
      tone: "error",
      action: {
        label: "Importer…",
        run: () => {
          imports.open(project, navigation.currentWorkspaceId);
        },
      },
    });
  }

  async function onDrop(event: DragEvent): Promise<void> {
    dropping.value = false;
    if (!hasFiles(event)) return;
    event.preventDefault();
    // Lus avant toute attente : le contenu du glissé disparaît avec l'événement.
    const project = projectId();
    const files = Array.from(event.dataTransfer?.files ?? []);
    const folders = Array.from(event.dataTransfer?.items ?? [])
      .map((item) => item.webkitGetAsEntry())
      .filter((entry) => entry?.isDirectory === true);
    const folder = folders[0];
    if (folder) {
      refuse(`« ${folder.name} » est un dossier, pas un contrat.`);
      return;
    }
    const added: string[] = [];
    let refusal: string | null = null;
    for (const file of files) {
      try {
        added.push((await contracts.addFile(project, file)).name);
      } catch (caught) {
        refusal ??= caught instanceof Error ? caught.message : String(caught);
      }
    }
    if (refusal !== null) refuse(refusal);
    else if (added.length === 1) toasts.show(`Contrat « ${added[0] ?? ""} » ajouté.`);
    else if (added.length > 1) toasts.show(`${String(added.length)} contrats ajoutés.`);
  }

  return { dropping, onDragOver, onDragLeave, onDrop };
}
