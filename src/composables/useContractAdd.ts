/**
 * Ajout d'un contrat (C1 à C4) : une seule fenêtre (étude des parcours, S1 ; 1.2-a ter) où l'on
 * colle un contrat ou son adresse, d'où l'on choisit un fichier ou crée un contrat vide. Partagé
 * par la section « Contrats de service » de la barre latérale, le menu « + » du projet et les
 * points de départ d'un projet vide (docs/plan-mvp-d-barre-laterale.md, D2) ; le composant
 * affiche `ContractDialog` avec `mode`, `text`, `error` et `busy`.
 */
import { ref, type Ref } from "vue";

import { type ContractDialogMode, useContractsStore } from "@/stores/contracts";
import { useToastStore } from "@/stores/toasts";
import type { ContractSource } from "@/types/ipc";

export interface ContractAdd {
  mode: Ref<ContractDialogMode | null>;
  /** Texte collé, gardé si la fenêtre se ferme sans ajout ; vidé une fois le contrat ajouté. */
  text: Ref<string>;
  error: Ref<string | null>;
  busy: Ref<boolean>;
  /**
   * Ouvre la fenêtre : `text` pour coller un contrat ou son adresse (l'ancienne entrée `url` y
   * mène aussi), `template` sur le contrat vide ; `file` ouvre directement le sélecteur natif.
   */
  choose: (id: string) => void;
  /** Passe d'une façon à l'autre dans la fenêtre ouverte. */
  switchMode: (mode: ContractDialogMode) => void;
  /** « Fichier… » : le sélecteur natif ; un contrat ajouté ferme la fenêtre. */
  pickFile: () => Promise<void>;
  submit: (source: ContractSource) => Promise<void>;
  close: () => void;
}

export function useContractAdd(projectId: () => string): ContractAdd {
  const contracts = useContractsStore();
  const toasts = useToastStore();
  const mode = ref<ContractDialogMode | null>(null);
  const text = ref("");
  const error = ref<string | null>(null);
  const busy = ref(false);

  function choose(id: string): void {
    if (id === "file") {
      void contracts.importFile(projectId());
      return;
    }
    error.value = null;
    mode.value = id === "template" ? "template" : "text";
  }

  function switchMode(next: ContractDialogMode): void {
    error.value = null;
    mode.value = next;
  }

  function done(): void {
    mode.value = null;
    text.value = "";
    error.value = null;
  }

  async function pickFile(): Promise<void> {
    busy.value = true;
    error.value = null;
    try {
      if (await contracts.importFile(projectId())) done();
    } finally {
      busy.value = false;
    }
  }

  async function submit(source: ContractSource): Promise<void> {
    busy.value = true;
    error.value = null;
    try {
      const view = await contracts.add(projectId(), source);
      done();
      toasts.show(`Contrat « ${view.name} » ajouté.`);
    } catch (caught) {
      error.value = caught instanceof Error ? caught.message : String(caught);
    } finally {
      busy.value = false;
    }
  }

  function close(): void {
    mode.value = null;
  }

  return { mode, text, error, busy, choose, switchMode, pickFile, submit, close };
}
