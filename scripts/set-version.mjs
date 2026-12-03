#!/usr/bin/env node
// Passe Arnod à une version : l'écrit dans les dix sources (package.json, package-lock.json,
// les trois Cargo.toml, Cargo.lock, tauri.conf.json) sans changer leur mise en forme. Sert à
// choisir une version mineure ou majeure (README, « Publier une version ») et à la CI, qui passe
// au correctif suivant quand la version de main est déjà publiée (release-version.mjs).
//
// Usage : node scripts/set-version.mjs X.Y.Z
import { writeVersion } from "./versions.mjs";

const version = process.argv[2];
if (version === undefined || process.argv.length > 3) {
  console.error("Usage : node scripts/set-version.mjs X.Y.Z");
  process.exit(2);
}

try {
  writeVersion(version);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
console.log(`Version ${version} écrite dans les dix sources.`);
