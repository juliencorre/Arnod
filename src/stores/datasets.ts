/**
 * Jeux de données (docs/plan-v4.md, lot D, 4.7-a à 4.7-b) : tableau de chaque requête ouverte,
 * cas choisi, requête du cas, résultat de chaque cas. Le cœur lit et écrit le CSV, résout et
 * envoie (R11, R12) ; ce store garde l'état d'affichage.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { MAX_DROP_BYTES } from "@/lib/droppedFiles";
import { ipc } from "@/lib/ipc";
import type {
  CasePreview,
  CasesOutcome,
  DataReceived,
  DataSet,
  DataTable,
  RequestDoc,
} from "@/types/ipc";

export const useDatasetsStore = defineStore("datasets", () => {
  /** Jeu de données de chaque requête ouverte, par clé d'éditeur (`null` : aucun). */
  const sets = ref<Record<string, DataSet | null>>({});
  /** Dernier envoi de tous les cas, par clé d'éditeur. */
  const outcomes = ref<Record<string, CasesOutcome | null>>({});
  /** Cas choisi (à partir de 1), par clé d'éditeur. */
  const selected = ref<Record<string, number>>({});
  /** Cas ignorés pour le résultat affiché (4.7-b « Ignorer ce cas pour ce résultat »). */
  const ignored = ref<Record<string, number[]>>({});
  /** Requête du cas choisi, résolue (4.7-a). */
  const previews = ref<Record<string, CasePreview | null>>({});

  async function load(key: string, projectId: string, path: string): Promise<DataSet | null> {
    const set = await ipc.dataRead(projectId, path);
    sets.value[key] = set;
    return set;
  }

  async function save(
    key: string,
    projectId: string,
    path: string,
    table: DataTable,
  ): Promise<DataSet> {
    const set = await ipc.dataSave(projectId, path, table);
    sets.value[key] = set;
    return set;
  }

  /** « Fichier » : choisi dans le sélecteur du système ; `null` si l'utilisateur annule. */
  async function importFile(
    key: string,
    projectId: string,
    path: string,
  ): Promise<DataReceived | null> {
    const received = await ipc.dataImport(projectId, path);
    if (received) adopt(key, received);
    return received;
  }

  /** Fichier déposé sur « Données » (4.7-a ter) : même suite qu'`importFile`. */
  async function dropFile(
    key: string,
    projectId: string,
    path: string,
    file: File,
  ): Promise<DataReceived> {
    // Refusé avant d'être lu : un gros fichier ne passe jamais en mémoire de l'interface.
    if (file.size > MAX_DROP_BYTES) {
      throw new Error(
        `« ${file.name} » est trop gros pour être déposé (50 Mo au plus) : choisissez-le par « Fichier ».`,
      );
    }
    const content = Array.from(new Uint8Array(await file.arrayBuffer()));
    const received = await ipc.dataDrop(projectId, path, file.name, content);
    adopt(key, received);
    return received;
  }

  /** Les cas d'avant ne disent plus rien de ce jeu de données. */
  function adopt(key: string, received: DataReceived): void {
    sets.value[key] = received.set;
    outcomes.value[key] = null;
  }

  /** « Annuler » : le jeu de données d'avant revient. */
  async function takeBack(
    key: string,
    projectId: string,
    path: string,
    received: DataReceived,
  ): Promise<void> {
    await ipc.treeBatchUndo(received.undoToken);
    await load(key, projectId, path);
  }

  async function remove(key: string, projectId: string, path: string): Promise<void> {
    await ipc.dataRemove(projectId, path);
    sets.value[key] = null;
    outcomes.value[key] = null;
  }

  function parse(text: string): Promise<string[][]> {
    return ipc.dataParse(text);
  }

  function open(projectId: string, path: string): Promise<void> {
    return ipc.dataOpen(projectId, path);
  }

  async function preview(
    key: string,
    projectId: string,
    path: string,
    request: RequestDoc,
    environment: string,
  ): Promise<void> {
    const number = selected.value[key] ?? 1;
    previews.value[key] = await ipc.dataCase(projectId, path, request, environment, number);
  }

  function select(key: string, number: number): void {
    selected.value[key] = number;
  }

  function setOutcome(key: string, outcome: CasesOutcome | null): void {
    outcomes.value[key] = outcome;
    ignored.value[key] = [];
  }

  function ignore(key: string, number: number): void {
    ignored.value[key] = [...(ignored.value[key] ?? []), number];
  }

  /** Cas en échec qui comptent : ni réussis, ni ignorés (comptage d'affichage). */
  function failures(key: string): number[] {
    const outcome = outcomes.value[key];
    const skip = ignored.value[key] ?? [];
    return (outcome?.cases ?? [])
      .filter((c) => c.outcome?.passed !== true && !skip.includes(c.number))
      .map((c) => c.number);
  }

  return {
    sets,
    outcomes,
    selected,
    ignored,
    previews,
    load,
    save,
    importFile,
    dropFile,
    takeBack,
    remove,
    parse,
    open,
    preview,
    select,
    setOutcome,
    ignore,
    failures,
  };
});
