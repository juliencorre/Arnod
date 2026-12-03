#!/usr/bin/env node
// Vérifie que toutes les sources de version d'Arnod concordent et, si un tag est donné,
// qu'elles lui correspondent. Lancé par `npm run check`, par la CI à chaque build et avant
// chaque release.
//
// Usage : node scripts/check-version.mjs [vX.Y.Z]
import { readVersions, VERSION } from "./versions.mjs";

const sources = readVersions();

const tag = process.argv[2];
if (tag !== undefined && !(tag.startsWith("v") && VERSION.test(tag.slice(1)))) {
  console.error(`Le tag « ${tag} » n'a pas la forme vX.Y.Z (par exemple v0.0.2).`);
  process.exit(1);
}

const expected = tag === undefined ? sources[0][1] : tag.slice(1);
const wrong = sources.filter(([, version]) => version !== expected);

for (const [path, version] of sources) {
  const mark = version === expected ? "ok" : "DIFFÉRENT";
  console.log(`${mark.padEnd(9)} ${String(version ?? "introuvable").padEnd(12)} ${path}`);
}

if (wrong.length > 0) {
  const target = tag === undefined ? `à celle de package.json (${expected})` : `au tag ${tag}`;
  console.error(
    `\n${wrong.length} source(s) de version ne correspondent pas ${target}. ` +
      "Voir « Publier une version » dans le README.",
  );
  process.exit(1);
}
console.log(
  tag === undefined
    ? `\nVersion ${expected} partout.`
    : `\nVersion ${expected} partout, conforme au tag ${tag}.`,
);
