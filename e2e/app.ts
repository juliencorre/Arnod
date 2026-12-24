/**
 * Pilotage de l'application réelle pour les tests e2e.
 *
 * `tauri-driver` relaie WebDriver vers le pilote natif (WebKitWebDriver sous
 * Linux) et lance le binaire debug d'Arnod. Chaque bac à sable fournit un
 * dossier personnel et un dossier de données vierges : l'application crée ses
 * projets et son `arnod.json` sur un vrai disque, isolé de l'utilisateur.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { remote } from "webdriverio";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const APPLICATION = path.join(
  ROOT,
  "src-tauri",
  "target",
  "debug",
  process.platform === "win32" ? "arnod.exe" : "arnod",
);
export const ARTIFACTS = path.join(ROOT, "e2e", "artifacts");
const IDENTIFIER = "io.github.juliencorre.arnod";
const DRIVER_PORT = 4444;

/**
 * Chemin absolu de `tauri-driver`, lancé sans recherche dans PATH : variable
 * `ARNOD_E2E_TAURI_DRIVER`, sinon le binaire de `cargo install` (`$CARGO_HOME/bin`,
 * par défaut `~/.cargo/bin`).
 */
export const TAURI_DRIVER = process.env.ARNOD_E2E_TAURI_DRIVER
  ? path.resolve(process.env.ARNOD_E2E_TAURI_DRIVER)
  : path.join(
      process.env.CARGO_HOME ?? path.join(homedir(), ".cargo"),
      "bin",
      process.platform === "win32" ? "tauri-driver.exe" : "tauri-driver",
    );

export type Browser = Awaited<ReturnType<typeof remote>>;

/** Dossiers d'un bac à sable : personnel (projets) et données (arnod.json). */
export interface Sandbox {
  root: string;
  home: string;
  dataDir: string;
}

export function createSandbox(): Sandbox {
  const root = mkdtempSync(path.join(tmpdir(), "arnod-e2e-"));
  const home = path.join(root, "home");
  mkdirSync(home, { recursive: true });
  const dataDir = path.join(root, "data", IDENTIFIER);
  // Lot L : pas de vérification des mises à jour au démarrage (ni réseau, ni notification).
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(path.join(dataDir, "updates.json"), JSON.stringify({ automatic: false }));
  return { root, home, dataDir };
}

export async function removeSandbox(sandbox: Sandbox): Promise<void> {
  // La WebView peut encore écrire son cache et son stockage en se fermant : on retire de nouveau tout
  // le dossier. `maxRetries` ne revide pas un sous-dossier où un fichier vient d'arriver (ENOTEMPTY).
  for (let attempt = 1; ; attempt += 1) {
    try {
      rmSync(sandbox.root, { recursive: true, force: true });
      return;
    } catch (cause) {
      if (attempt === 20) throw cause;
      await delay(300);
    }
  }
}

/** État enregistré par l'application (`arnod.json`). */
export function readState(sandbox: Sandbox): {
  projects: { id: string; name: string; path: string }[];
  workspaces: { id: string; name: string; projectIds: string[] }[];
  /** Dernier onglet ouvert ; `null` pour « Tous les projets ». */
  lastWorkspaceId: string | null;
  /** Projet « Non classés », absent avant le premier essai. */
  inboxProjectId?: string;
} {
  return JSON.parse(readFileSync(path.join(sandbox.dataDir, "arnod.json"), "utf8")) as ReturnType<
    typeof readState
  >;
}

/** Nœud de disposition enregistré (`windows.json`), réduit à ce que vérifie le parcours. */
export type SavedNode =
  | {
      kind: "zone";
      id: string;
      tabs: { id: string; content: { kind: string; path?: string }; preview?: boolean }[];
      activeTab: string | null;
      /** Lot F : place du résultat (F6, 1.4-j). */
      placement?: "auto" | "right" | "below";
    }
  | { kind: "split"; axis: "row" | "column"; ratio: number; first: SavedNode; second: SavedNode };

/** État des fenêtres enregistré par l'application (`windows.json`). */
export function readWindows(sandbox: Sandbox): {
  windows: {
    label: string;
    kind: "main" | "content" | "sidebar";
    layout: { root: SavedNode; activeZone: string } | null;
    /** Fenêtre de contenu : suit la sélection de la barre latérale (F10). */
    follow: boolean;
    sidebarDetached: boolean;
    /** Lot F : barre latérale masquée (Ctrl+\, 1.4-j). */
    sidebarHidden?: boolean;
  }[];
} {
  return JSON.parse(readFileSync(path.join(sandbox.dataDir, "windows.json"), "utf8")) as ReturnType<
    typeof readWindows
  >;
}

function waitForPort(port: number, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = (): void => {
      const socket = connect(port, "127.0.0.1");
      socket.once("connect", () => {
        socket.end();
        resolve();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() > deadline) reject(new Error(`tauri-driver n'écoute pas sur ${port}`));
        else setTimeout(attempt, 200);
      });
    };
    attempt();
  });
}

/**
 * Lance `tauri-driver` avec l'environnement du bac à sable : l'application qu'il
 * démarre hérite de HOME (projets dans ~/arnod) et XDG_DATA_HOME (arnod.json).
 */
export async function startDriver(
  sandbox: Sandbox,
  extraEnv: Record<string, string> = {},
): Promise<ChildProcess> {
  if (!existsSync(TAURI_DRIVER)) {
    throw new Error(
      `tauri-driver introuvable (${TAURI_DRIVER}) : cargo install tauri-driver --locked, ` +
        "ou chemin dans ARNOD_E2E_TAURI_DRIVER",
    );
  }
  const driver = spawn(TAURI_DRIVER, ["--port", String(DRIVER_PORT)], {
    env: {
      ...process.env,
      HOME: sandbox.home,
      XDG_DATA_HOME: path.dirname(sandbox.dataDir),
      XDG_CONFIG_HOME: path.join(sandbox.root, "config"),
      // Caches graphiques hors du bac à sable : WebKit peut encore y écrire en se
      // fermant, ce qui empêcherait de le supprimer.
      XDG_CACHE_HOME: path.join(tmpdir(), "arnod-e2e-cache"),
      MESA_SHADER_CACHE_DISABLE: "true",
      ...extraEnv,
    },
    stdio: ["ignore", "inherit", "inherit"],
  });
  await waitForPort(DRIVER_PORT, 30_000);
  return driver;
}

export async function stopDriver(driver: ChildProcess | undefined): Promise<void> {
  if (!driver || driver.exitCode !== null) return;
  const exited = new Promise((resolve) => driver.once("exit", resolve));
  driver.kill();
  await exited;
}

/** Démarre Arnod (nouvelle session WebDriver) et attend son premier écran. */
export async function launchApp(): Promise<Browser> {
  const browser = await remote({
    hostname: "127.0.0.1",
    port: DRIVER_PORT,
    logLevel: "error",
    capabilities: {
      // WebKitWebDriver ne parle pas WebDriver BiDi : WebDriver classique.
      "wdio:enforceWebDriverClassic": true,
      "tauri:options": { application: APPLICATION },
    } as WebdriverIO.Capabilities,
  });
  // `main` paraît avec la vue ; son titre peut n'être lu que par les lecteurs d'écran. Le squelette
  // du démarrage est aussi un `main`, occupé (`aria-busy`) tant que l'application n'est pas lue.
  await browser.$("main:not([aria-busy])").waitForDisplayed({ timeout: 30_000 });
  return browser;
}

/**
 * Texte du titre principal de la vue courante, lu dans le DOM : `getText` de WebKitWebDriver rend
 * vide un titre qu'une barre étroite couperait.
 */
export async function heading(browser: Browser): Promise<string> {
  await browser.$("main h1").waitForExist();
  return browser.execute(() => {
    const title = document.querySelector("main h1");
    // Le nom d'un workspace se modifie sur place : son titre est un champ.
    const field = title?.querySelector("input");
    return field?.value ?? title?.textContent.replace(/\s+/g, " ").trim() ?? "";
  });
}

/** Attend que le titre principal vaille `text`. */
export async function waitForHeading(browser: Browser, text: string): Promise<void> {
  await browser.waitUntil(async () => (await heading(browser)) === text, {
    timeout: 10_000,
    timeoutMsg: `titre « ${text} » attendu, obtenu « ${await heading(browser)} »`,
  });
}

/** Noms des cartes de projets de la vue workspace. */
export async function cardNames(browser: Browser): Promise<string[]> {
  return browser.$$("main article h2").map((title) => title.getText());
}

/** Texte de la notification courante. */
export async function toastText(browser: Browser): Promise<string> {
  const toast = browser.$(".toast");
  await toast.waitForDisplayed({ timeout: 10_000 });
  return toast.getText();
}

/** Thème demandé à GTK, donc à WebKitGTK (`ARNOD_E2E_THEME=dark` pour le thème sombre). */
export const THEME = process.env.ARNOD_E2E_THEME === "dark" ? "dark" : "light";

/** Variables d'environnement propres au thème de la session. */
export function themeEnv(): Record<string, string> {
  return THEME === "dark" ? { GTK_THEME: "Adwaita:dark" } : {};
}

/**
 * De combien la fenêtre défile, en pixels : jamais, seuls ses volets défilent. Un élément en position
 * absolue qui échappe à son volet lui donnerait une seconde barre de défilement.
 */
function windowOverflow(browser: Browser): Promise<number> {
  return browser.execute(() => {
    const page = document.documentElement;
    return page.scrollHeight - page.clientHeight;
  });
}

/**
 * Capture de la fenêtre dans `e2e/artifacts/`. WebKit renvoie la dernière image
 * peinte : on attend deux images d'animation pour capturer l'état courant.
 */
export async function screenshot(browser: Browser, name: string): Promise<void> {
  mkdirSync(ARTIFACTS, { recursive: true });
  await browser.execute(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
  await browser.pause(300);
  await browser.saveScreenshot(path.join(ARTIFACTS, `${name}-${THEME}.png`));
  const overflow = await windowOverflow(browser);
  if (overflow > 0) {
    throw new Error(`capture « ${name} » : toute la fenêtre défile, de ${String(overflow)} px`);
  }
}
