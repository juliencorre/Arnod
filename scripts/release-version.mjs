#!/usr/bin/env node
// Version à publier pour une fusion dans main (README, « Publier une version ») : celle des
// fichiers si son tag `vX.Y.Z` n'existe pas encore, sinon la suivante libre. Un correctif passe
// au suivant (0.1.0 → 0.1.1) ; une préversion incrémente son dernier nombre (0.2.0-beta.1 →
// 0.2.0-beta.2) ou en reçoit un (0.2.0-beta → 0.2.0-beta.1). Écrit la version sur la sortie
// standard, sans rien modifier : la CI l'écrit ensuite par set-version.mjs.
//
// Usage :
//   node scripts/release-version.mjs                    tags lus sur origin (git ls-remote)
//   node scripts/release-version.mjs --tags [vX.Y.Z…]   tags donnés (essais)
import { execFileSync } from "node:child_process";
import { readVersions } from "./versions.mjs";

/** Version qui suit `version`. */
function bump(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/.exec(version);
  if (match === null) throw new Error(`« ${version} » n'est pas une version X.Y.Z.`);
  const [, major, minor, patch, pre] = match;
  if (pre === undefined) return `${major}.${minor}.${Number(patch) + 1}`;
  const last = /^(.*?)(\d+)$/.exec(pre);
  return last === null
    ? `${version}.1`
    : `${major}.${minor}.${patch}-${last[1]}${Number(last[2]) + 1}`;
}

/** Première version, à partir de `current`, dont le tag n'est pas dans `tags`. */
function releaseVersion(current, tags) {
  const taken = new Set(tags);
  let version = current;
  while (taken.has(`v${version}`)) version = bump(version);
  return version;
}

/** Tags `v*` du dépôt distant. */
function remoteTags() {
  const out = execFileSync("git", ["ls-remote", "--tags", "--refs", "origin", "v*"], {
    encoding: "utf8",
  });
  return out
    .split("\n")
    .map((line) => line.split("refs/tags/")[1])
    .filter((tag) => tag !== undefined && tag !== "");
}

const args = process.argv.slice(2);
if (args.length > 0 && args[0] !== "--tags") {
  console.error("Usage : node scripts/release-version.mjs [--tags vX.Y.Z…]");
  process.exit(2);
}
const [, current] = readVersions()[0];
console.log(releaseVersion(current, args.length > 0 ? args.slice(1) : remoteTags()));
