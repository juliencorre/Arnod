// Les dix sources de version d'Arnod, lues par check-version.mjs et écrites par set-version.mjs
// (README, « Publier une version »). Chaque fichier est réécrit sur place, ligne par ligne :
// sa mise en forme ne change pas.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Version SemVer acceptée : X.Y.Z, éventuellement suivie d'une préversion aux identifiants non
 * vides séparés par des points (0.2.0-beta.1). */
export const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/;

// Motifs à trois groupes : ce qui précède la version, la version, ce qui la suit.

/** Clé `version` de premier niveau d'un JSON indenté de deux espaces. */
const TOP_JSON = /^( {2}"version": ")([^"]*)(")/m;

/** Clé `version` du paquet racine (`packages[""]`) de package-lock.json. */
const LOCK_ROOT = /(\n {4}"": \{\n(?: {6}[^\n]*\n)*? {6}"version": ")([^"]*)(")/;

/** Ligne `version` d'un paquet (`arnod`, `arnod-core`, `arnod-cli`) dans Cargo.lock. */
const cargoLock = (name) => new RegExp(`(^name = "${name}"\\r?\\nversion = ")([^"]*)(")`, "m");

/** Version de la section `[package]` d'un Cargo.toml. */
function cargoPackageVersion(text) {
  let inPackage = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) {
      inPackage = line.trim() === "[package]";
    } else if (inPackage) {
      const match = /^\s*version\s*=\s*"([^"]+)"/.exec(line);
      if (match) return match[1];
    }
  }
  return undefined;
}

/** Remplace la version de la section `[package]` d'un Cargo.toml. */
function setCargoPackageVersion(text, version) {
  let inPackage = false;
  let done = false;
  const lines = text.split("\n").map((line) => {
    if (/^\s*\[/.test(line)) {
      inPackage = line.trim() === "[package]";
    } else if (inPackage && !done && /^\s*version\s*=\s*"[^"]*"/.test(line)) {
      done = true;
      return line.replace(/"[^"]*"/, `"${version}"`);
    }
    return line;
  });
  return lines.join("\n");
}

/** Remplace la version de la première correspondance de `pattern`. */
const replace = (pattern) => (text, version) =>
  text.replace(pattern, (_match, before, _old, after) => `${before}${version}${after}`);

const cargoToml = (path) => ({
  path,
  read: (text) => [[path, cargoPackageVersion(text)]],
  write: setCargoPackageVersion,
});

/** Fichiers et sources de version, dans l'ordre où check-version.mjs les affiche. */
const FILES = [
  {
    path: "package.json",
    read: (text) => [["package.json", JSON.parse(text).version]],
    write: replace(TOP_JSON),
  },
  {
    path: "package-lock.json",
    read: (text) => {
      const lock = JSON.parse(text);
      return [
        ["package-lock.json", lock.version],
        ['package-lock.json (packages[""])', lock.packages?.[""]?.version],
      ];
    },
    write: (text, version) => replace(LOCK_ROOT)(replace(TOP_JSON)(text, version), version),
  },
  cargoToml("src-tauri/Cargo.toml"),
  // Cœur sans Tauri (V2, lot C), publié avec l'application.
  cargoToml("src-tauri/core/Cargo.toml"),
  // Ligne de commande (V2, lot D) : `arnod --version`.
  cargoToml("src-tauri/cli/Cargo.toml"),
  {
    path: "src-tauri/Cargo.lock",
    read: (text) =>
      ["arnod", "arnod-core", "arnod-cli"].map((name) => [
        name === "arnod" ? "src-tauri/Cargo.lock" : `src-tauri/Cargo.lock (${name})`,
        cargoLock(name).exec(text)?.[2],
      ]),
    write: (text, version) =>
      ["arnod", "arnod-core", "arnod-cli"].reduce(
        (out, name) => replace(cargoLock(name))(out, version),
        text,
      ),
  },
  {
    path: "src-tauri/tauri.conf.json",
    read: (text) => [["src-tauri/tauri.conf.json", JSON.parse(text).version]],
    write: replace(TOP_JSON),
  },
];

const read = (path) => readFileSync(join(ROOT, path), "utf8");

/** Les dix sources : `[libellé, version]` (`undefined` si introuvable). */
export function readVersions() {
  return FILES.flatMap((file) => file.read(read(file.path)));
}

/** Écrit `version` dans les dix sources, puis vérifie qu'elles la portent toutes. */
export function writeVersion(version) {
  if (!VERSION.test(version)) {
    throw new Error(`« ${version} » n'est pas une version X.Y.Z (par exemple 0.2.0).`);
  }
  for (const file of FILES) {
    const text = read(file.path);
    const next = file.write(text, version);
    if (next !== text) writeFileSync(join(ROOT, file.path), next);
  }
  const wrong = readVersions().filter(([, found]) => found !== version);
  if (wrong.length > 0) {
    throw new Error(`Version non écrite dans : ${wrong.map(([label]) => label).join(", ")}.`);
  }
}
