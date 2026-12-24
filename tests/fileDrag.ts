/**
 * Glissé de fichiers depuis l'explorateur (docs/plan-glisser-partout.md) : la fenêtre en reçoit le
 * contenu, jamais l'adresse. happy-dom ne fournit ni les fichiers d'un évènement, ni leurs dossiers.
 */
import { dragData } from "./workbench/helpers";

/** Contenu d'un dossier glissé, par nom : un texte, ou un sous-dossier. */
export interface DraggedDirectory {
  [name: string]: string | DraggedDirectory;
}

/** Ce qu'un dossier rend à la fois : le navigateur le lit par morceaux, puis rend une liste vide. */
const CHUNK = 2;

function entry(name: string, content: string | DraggedDirectory, parent = ""): FileSystemEntry {
  const fullPath = `${parent}/${name}`;
  if (typeof content === "string") {
    const file = (done: (file: File) => void) => {
      done(new File([content], name));
    };
    return { isDirectory: false, isFile: true, name, fullPath, file } as unknown as FileSystemEntry;
  }
  const createReader = () => {
    const left = Object.entries(content).map(([child, of]) => entry(child, of, fullPath));
    return {
      readEntries: (done: (some: FileSystemEntry[]) => void) => {
        done(left.splice(0, CHUNK));
      },
    };
  };
  return {
    isDirectory: true,
    isFile: false,
    name,
    fullPath,
    createReader,
  } as unknown as FileSystemEntry;
}

/** Donnée d'un glisser de fichiers et de dossiers, comme `dragData`. */
export function fileDrag(files: File[], folders: DraggedDirectory = {}) {
  const items = [
    ...files.map((file) => ({
      kind: "file",
      type: file.type,
      getAsFile: () => file,
      webkitGetAsEntry: () => ({ isDirectory: false }),
    })),
    ...Object.entries(folders).map(([name, content]) => ({
      kind: "file",
      type: "",
      getAsFile: () => null,
      webkitGetAsEntry: () => entry(name, content),
    })),
  ];
  return { ...dragData(), types: ["Files"], files, items };
}

/** Fichier texte, comme l'explorateur le donne. */
export function textFile(name: string, content = ""): File {
  return new File([content], name);
}

/** Fichier de `size` octets, sans les écrire. */
export function hugeFile(name: string, size: number): File {
  const file = textFile(name, "x");
  Object.defineProperty(file, "size", { value: size });
  return file;
}
