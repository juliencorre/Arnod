/**
 * Fichiers déposés depuis l'explorateur (docs/plan-glisser-partout.md, GP1, GP2, GP7) : ce qui se
 * refuse dès le survol, puis leur lecture. La fenêtre reçoit leur contenu, jamais leur adresse ; le
 * cœur les reconnaît (R5).
 */
import type { DroppedFile } from "@/types/ipc";

/** Taille au plus d'un fichier déposé, la même que le cœur (`commands/upload.rs`). */
export const MAX_DROP_BYTES = 50 * 1024 * 1024;

/** Éléments parcourus au plus dans un dossier déposé. */
export const MAX_FOLDER_ENTRIES = 5000;

/** Fichiers d'une collection Bruno, ou qui font d'un dossier un projet : le reste n'est pas lu. */
const FOLDER_FILES = ["bruno.json", ".env", "opencollection.yml", "arnod.yml"];

/** Natures qu'Arnod ne lit jamais : image, son, vidéo, police, PDF, archive. */
const FOREIGN =
  /^(?:(?:image|audio|video|font)\/|application\/(?:pdf|zip|gzip|vnd\.rar|x-(?:zip-compressed|gzip|7z-compressed|rar-compressed|tar))$)/;

/** Le glissé vient de l'explorateur, pas d'Arnod. */
export function hasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

/**
 * Un fichier au moins peut servir, d'après la nature que le système annonce pendant le survol. Une
 * nature inconnue se juge au dépôt.
 */
export function mayServe(event: DragEvent): boolean {
  const files = Array.from(event.dataTransfer?.items ?? []).filter((item) => item.kind === "file");
  return files.length === 0 || files.some((item) => !FOREIGN.test(item.type));
}

/**
 * Une cible de la page prend les fichiers survolés (le corps d'une requête, « Données ») : la fenêtre
 * les lui laisse. Rend `false` si le glissé n'en a pas.
 */
export function takeFiles(event: DragEvent): boolean {
  if (!event.dataTransfer || !hasFiles(event)) return false;
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
  return true;
}

/** Ce qui vient d'être déposé, pas encore lu. */
export interface DroppedItems {
  files: File[];
  folders: FileSystemDirectoryEntry[];
}

function isFolder(entry: FileSystemEntry | null): entry is FileSystemDirectoryEntry {
  return entry?.isDirectory ?? false;
}

/** À lire avant toute attente : le contenu du glissé disparaît avec l'évènement. */
export function droppedItems(transfer: DataTransfer | null): DroppedItems {
  const files: File[] = [];
  const folders: FileSystemDirectoryEntry[] = [];
  for (const item of Array.from(transfer?.items ?? [])) {
    const entry = item.webkitGetAsEntry();
    const file = isFolder(entry) ? null : item.getAsFile();
    if (isFolder(entry)) folders.push(entry);
    else if (file) files.push(file);
  }
  return { files, folders };
}

/** Ce qui a été déposé, lu pour le cœur. */
export interface DroppedContent {
  files: DroppedFile[];
  /** Dossiers déposés, par leur nom. */
  folders: string[];
  /** Pourquoi un fichier ou un dossier n'a pas été lu ; « Importer… » sait encore le faire. */
  unread: string[];
}

/** Lit les fichiers déposés, et ce qui sert dans les dossiers. */
export async function readDropped({ files, folders }: DroppedItems): Promise<DroppedContent> {
  const content: DroppedContent = { files: [], folders: [], unread: [] };
  const read = async (name: string, action: () => Promise<DroppedFile[]>): Promise<boolean> => {
    try {
      content.files.push(...(await action()));
      return true;
    } catch (caught) {
      content.unread.push(
        caught instanceof UnreadError
          ? caught.message
          : `« ${name} » ne se lit pas : est-il encore à sa place ?`,
      );
      return false;
    }
  };
  for (const file of files) await read(file.name, async () => [await textOf(file.name, file)]);
  for (const folder of folders)
    if (await read(folder.name, () => filesIn(folder))) content.folders.push(folder.name);
  return content;
}

/** Refus dont le message est prêt à afficher. */
class UnreadError extends Error {}

/** Le fichier `path` et son texte ; `null` si ce n'en est pas un. */
async function textOf(path: string, file: File): Promise<DroppedFile> {
  // Refusé avant d'être lu : un gros fichier ne passe jamais en mémoire de l'interface.
  if (file.size > MAX_DROP_BYTES)
    throw new UnreadError(
      `« ${file.name} » est trop gros pour être déposé (50 Mo au plus) : choisissez-le par « Importer… ».`,
    );
  const bytes = await file.arrayBuffer();
  try {
    return { path, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch {
    return { path, text: null };
  }
}

/** Fichiers utiles du dossier `folder`, sous-dossiers compris ; ni caché, ni `node_modules`. */
async function filesIn(folder: FileSystemDirectoryEntry): Promise<DroppedFile[]> {
  const kept: FileSystemEntry[] = [];
  const folders = [folder];
  let seen = 0;
  for (const current of folders) {
    for (const entry of await entriesOf(current)) {
      seen += 1;
      if (seen > MAX_FOLDER_ENTRIES)
        throw new UnreadError(
          `« ${folder.name} » contient trop de fichiers pour être déposé : choisissez-le par « Importer… ».`,
        );
      if (!isFolder(entry)) {
        if (entry.name.endsWith(".bru") || FOLDER_FILES.includes(entry.name)) kept.push(entry);
      } else if (!entry.name.startsWith(".") && entry.name !== "node_modules") folders.push(entry);
    }
  }
  return Promise.all(
    kept.map(async (entry) =>
      // `/boutique/orders/get.bru` : le chemin commence au dossier déposé.
      textOf(entry.fullPath.slice(1), await fileOf(entry as FileSystemFileEntry)),
    ),
  );
}

/** Tout ce que contient un dossier : le navigateur en rend cent à la fois, puis une liste vide. */
async function entriesOf(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = folder.createReader();
  const next = (): Promise<FileSystemEntry[]> =>
    new Promise((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
  const entries: FileSystemEntry[] = [];
  for (let some = await next(); some.length > 0; some = await next()) entries.push(...some);
  return entries;
}

function fileOf(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}
