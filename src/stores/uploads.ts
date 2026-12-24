/**
 * Fichiers d'un corps (docs/plan-v3.md, lot B, 4.5-b) : état de chaque fichier (taille,
 * absent, hors du projet), choix et dépôt. Le cœur copie le fichier dans `fichiers/` du projet
 * (R2) et le relit à l'envoi (R3) ; ce store garde l'état d'affichage.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { ipc } from "@/lib/ipc";
import { useToastStore } from "@/stores/toasts";
import type { BodyFile } from "@/types/ipc";

/** Taille au plus d'un fichier glissé, la même que le cœur (`commands/upload.rs`). */
export const MAX_DROP_BYTES = 50 * 1024 * 1024;

export const useUploadsStore = defineStore("uploads", () => {
  const toasts = useToastStore();
  /** État de chaque fichier lu, par projet puis par chemin. */
  const files = ref<Record<string, Record<string, BodyFile>>>({});

  function remember(projectId: string, list: BodyFile[]): void {
    const known = (files.value[projectId] ??= {});
    for (const file of list) known[file.path] = file;
  }

  /** Relit l'état des fichiers `paths` du projet. */
  async function describe(projectId: string, paths: string[]): Promise<void> {
    const wanted = paths.filter((p) => p.trim() !== "");
    if (wanted.length === 0) return;
    remember(projectId, await ipc.bodyFiles(projectId, wanted));
  }

  /** « Choisir… » : sélecteur natif ; `null` si l'utilisateur annule. */
  async function pick(projectId: string): Promise<BodyFile | null> {
    const file = await ipc.bodyFilePick(projectId);
    if (file) remember(projectId, [file]);
    return file;
  }

  /** Fichier glissé depuis l'explorateur : son contenu est écrit dans le projet. */
  async function drop(projectId: string, file: File): Promise<BodyFile> {
    // Refusé avant d'être lu : un gros fichier ne passe jamais en mémoire de l'interface.
    if (file.size > MAX_DROP_BYTES) {
      throw new Error(
        "Fichier trop gros pour être déposé (50 Mo au plus) : utilisez « Choisir… ».",
      );
    }
    const content = Array.from(new Uint8Array(await file.arrayBuffer()));
    const stored = await ipc.bodyFileDrop(projectId, file.name, content);
    remember(projectId, [stored]);
    return stored;
  }

  /** Dit où sont allés les fichiers glissés : dans le projet, donc chez l'équipe (R2). */
  function announce(names: string[]): void {
    const [first] = names;
    if (first === undefined) return;
    const what =
      names.length === 1
        ? `« ${first} » est copié`
        : `${String(names.length)} fichiers sont copiés`;
    toasts.show(`${what} dans le dossier « fichiers » du projet, partagé avec l'équipe.`);
  }

  function get(projectId: string, path: string): BodyFile | undefined {
    return files.value[projectId]?.[path];
  }

  return { files, describe, pick, drop, announce, get };
});
