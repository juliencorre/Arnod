/**
 * Faux cœur de la V3 (docs/plan-v3.md) : fichiers d'un corps (lot B). Tailles et chemins comme
 * `request::upload` : un fichier choisi ou déposé est rangé dans `fichiers/` du projet.
 */
import type { BodyFile } from "@/types/ipc";

export interface FakeUploads {
  /** Fichiers présents dans le projet, par chemin, avec leur taille. */
  sizes: Map<string, number>;
  /** Prochain fichier rendu par « Choisir… » ; `null` : l'utilisateur annule. */
  nextPick: { name: string; size: number } | null;
}

export function newUploads(): FakeUploads {
  return {
    sizes: new Map([["fichiers/facture-test.pdf", 84 * 1024]]),
    nextPick: { name: "facture-test.pdf", size: 84 * 1024 },
  };
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} o`;
  if (bytes < 1024 * 1024) return `${String(Math.ceil(bytes / 1024))} Ko`;
  const tenths = Math.ceil((bytes * 10) / (1024 * 1024));
  return tenths % 10 === 0
    ? `${String(tenths / 10)} Mo`
    : `${String(Math.floor(tenths / 10))},${String(tenths % 10)} Mo`;
}

const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  csv: "text/csv",
  json: "application/json",
};

export function describe(up: FakeUploads, path: string): BodyFile {
  const name = path.split("/").pop() ?? path;
  const size = up.sizes.get(path);
  const ext = name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "";
  return {
    path,
    name,
    ...(size === undefined ? {} : { size }),
    sizeLabel: size === undefined ? "" : sizeLabel(size),
    outside: path.startsWith("/") || path.startsWith(".."),
    contentType: TYPES[ext] ?? "application/octet-stream",
  };
}

/** Répond aux commandes de la V3 ; `undefined` pour une autre commande. */
export function handleV3(up: FakeUploads, cmd: string, args: Record<string, unknown>): unknown {
  switch (cmd) {
    case "body_files":
      return (args.paths as string[]).map((p) => describe(up, p));
    case "body_file_pick": {
      if (!up.nextPick) return null;
      const path = `fichiers/${up.nextPick.name}`;
      up.sizes.set(path, up.nextPick.size);
      return describe(up, path);
    }
    case "body_file_drop": {
      const name = String(args.name).split(/[\\/]/).pop() ?? "fichier";
      const path = `fichiers/${name}`;
      up.sizes.set(path, (args.content as number[]).length);
      return describe(up, path);
    }
    default:
      return undefined;
  }
}
