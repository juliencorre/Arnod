#!/usr/bin/env node
/**
 * Reconstruit les modules WebAssembly des natures du catalogue (V6 lot B, docs/plan-v6.md, R2) et
 * reporte leur empreinte SHA-256 dans l'index embarqué (`src-tauri/steps/index.json`).
 *
 *   node scripts/steps-wasm.mjs            reconstruit chaque module et met l'index à jour
 *   node scripts/steps-wasm.mjs --verifier  vérifie seulement que les empreintes concordent
 *
 * Chaque module est une crate `no_std` de `src-tauri/steps/wasm/<nom>/` (cible
 * `wasm32-unknown-unknown`), copiée en `src-tauri/steps/wasm/<nom>.wasm` et embarquée par le cœur
 * (`core/src/steps/run.rs`). Le test Rust `chaque_module_embarque_a_l_empreinte_de_l_index` fait
 * la même vérification que `--verifier`.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const wasmDir = join(root, "src-tauri/steps/wasm");
const indexPath = join(root, "src-tauri/steps/index.json");
const verifyOnly = process.argv.includes("--verifier");
// cargo par chemin absolu, jamais cherché dans PATH : celui de rustup (CARGO_HOME), sinon le
// chemin donné par CARGO (posé par cargo lui-même quand il lance un script).
const cargo =
  process.env.CARGO ??
  join(
    process.env.CARGO_HOME ?? join(homedir(), ".cargo"),
    "bin",
    process.platform === "win32" ? "cargo.exe" : "cargo",
  );

const crates = readdirSync(wasmDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== "abi" && d.name !== "target")
  .map((d) => d.name);

if (!verifyOnly) {
  for (const name of crates) {
    const dir = join(wasmDir, name);
    console.log(`Construction du module ${name}…`);
    execFileSync(cargo, ["build", "--release", "--target", "wasm32-unknown-unknown"], {
      cwd: dir,
      stdio: "inherit",
    });
    const built = join(dir, `target/wasm32-unknown-unknown/release/arnod_step_${name}.wasm`);
    copyFileSync(built, join(wasmDir, `${name}.wasm`));
  }
}

let text = readFileSync(indexPath, "utf8");
const index = JSON.parse(text);
let wrong = 0;
for (const nature of index.natures) {
  const engine = nature.engine;
  if (engine.kind !== "wasm") continue;
  const file = join(wasmDir, engine.module);
  if (!existsSync(file)) continue;
  const sha = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (sha === engine.sha256) continue;
  if (verifyOnly) {
    console.error(`${engine.module} : empreinte ${sha}, l'index dit ${engine.sha256}.`);
    wrong++;
  } else {
    // Remplacement dans le texte : la mise en forme de l'index reste celle de Prettier.
    // Le remplacement vise l'empreinte qui suit le nom du module (d'autres natures peuvent
    // porter la même empreinte provisoire).
    const at = text.indexOf(`"module": "${engine.module}"`);
    const shaAt = text.indexOf(engine.sha256, at);
    text = text.slice(0, shaAt) + sha + text.slice(shaAt + engine.sha256.length);
    console.log(`${engine.module} : empreinte mise à jour (${sha}).`);
  }
}
if (verifyOnly) {
  if (wrong > 0) process.exit(1);
  console.log("Empreintes des modules conformes à l'index.");
} else {
  writeFileSync(indexPath, text);
}
