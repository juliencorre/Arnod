/**
 * Serveur SSH factice des e2e (V6 lot G, NA2, NA5) : l'exemple `serveur_ssh` du cœur (le serveur
 * des tests Rust, `src-tauri/core/src/steps/ssh_testserver.rs`), construit par
 * `npm run build:e2e`. Utilisateur `recette`, mot de passe `motdepasse-de-test` ; commandes
 * `echo`, `pwd`, `exit N`… ; SFTP en mémoire avec `/sortant/factures.csv`.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

import { ROOT } from "./app";

export const SSH_USER = "recette";
export const SSH_PASSWORD = "motdepasse-de-test";

const BINARY = path.join(
  ROOT,
  "src-tauri",
  "target",
  "debug",
  "examples",
  process.platform === "win32" ? "serveur_ssh.exe" : "serveur_ssh",
);

export interface FakeSsh {
  port: number;
  close: () => void;
}

export async function startFakeSsh(): Promise<FakeSsh> {
  if (!existsSync(BINARY)) {
    throw new Error(`${BINARY} absent : lancez « npm run build:e2e ».`);
  }
  const child: ChildProcess = spawn(BINARY, [], { stdio: ["ignore", "pipe", "inherit"] });
  const port = await new Promise<number>((resolve, reject) => {
    let seen = "";
    const timer = setTimeout(() => {
      reject(new Error("le serveur SSH factice ne démarre pas"));
    }, 10_000);
    child.stdout?.on("data", (chunk: Buffer) => {
      seen += chunk.toString("utf8");
      const found = /PORT=(\d+)/.exec(seen);
      if (found?.[1] !== undefined) {
        clearTimeout(timer);
        resolve(Number(found[1]));
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`le serveur SSH factice s'est arrêté (code ${String(code)})`));
    });
  });
  return {
    port,
    close: () => {
      child.kill();
    },
  };
}
