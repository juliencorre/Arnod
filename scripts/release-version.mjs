#!/usr/bin/env node
// Version à publier pour une fusion dans main (README, « Publier une version ») : celle des
// fichiers si son tag `vX.Y.Z` n'est pas parmi les tags donnés, sinon la suivante libre. Un
// correctif passe au suivant (0.1.0 → 0.1.1) ; une préversion incrémente son dernier identifiant
// s'il est numérique (0.2.0-beta.1 → 0.2.0-beta.2), sinon en reçoit un (0.2.0-beta9 →
// 0.2.0-beta9.1). Écrit la version sur
// la sortie standard, sans rien modifier : la CI l'écrit ensuite par set-version.mjs.
//
// Usage : node scripts/release-version.mjs [vX.Y.Z…]
// Les arguments sont les tags existants ; la CI les lit sur origin (`git ls-remote`).
import { readVersions } from "./versions.mjs";

/** Version qui suit `version`. */
function bump(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/.exec(version);
  if (match === null) throw new Error(`« ${version} » n'est pas une version X.Y.Z.`);
  const [, major, minor, patch, pre] = match;
  if (pre === undefined) return `${major}.${minor}.${Number(patch) + 1}`;
  // SemVer compare un identifiant numérique en nombre, un autre en texte (beta10 < beta9) : seul
  // un dernier identifiant tout en chiffres s'incrémente, sinon `.1` s'ajoute.
  const ids = pre.split(".");
  const last = ids.at(-1) ?? "";
  const numeric = last !== "" && [...last].every((c) => c >= "0" && c <= "9");
  if (!numeric) return `${version}.1`;
  return `${major}.${minor}.${patch}-${[...ids.slice(0, -1), Number(last) + 1].join(".")}`;
}

/** Première version, à partir de `current`, dont le tag n'est pas dans `tags`. */
function releaseVersion(current, tags) {
  const taken = new Set(tags);
  let version = current;
  while (taken.has(`v${version}`)) version = bump(version);
  return version;
}

const [, current] = readVersions()[0];
console.log(releaseVersion(current, process.argv.slice(2)));
