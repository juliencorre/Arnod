/**
 * Parcours de bout en bout sur l'application réelle (binaire debug, cœur Rust,
 * vrai disque) : création et gestion des projets et des workspaces.
 *
 * Les étapes s'enchaînent et partagent un même bac à sable : elles suivent le
 * premier usage puis l'usage quotidien d'un utilisateur, avec les workspaces en
 * onglets et l'onglet épinglé « Tous les projets ». Le sélecteur de dossier
 * natif (« Changer », P3) ne se pilote pas par WebDriver : il est couvert par les
 * tests Rust et Vitest. Les dernières étapes divisent la fenêtre en zones et
 * ouvrent des fenêtres interconnectées (docs/plan-fenetres-zones.md), puis
 * ajoutent un contrat de service et exécutent ses requêtes contre un serveur
 * HTTP local (docs/plan-contrats-services.md). Les dernières essaient une étape
 * REST depuis « Tous les projets » : l'essai est gardé dans « Non classés », sous
 * le contrat déduit de son serveur (docs/plan-accueil-non-classes.md). Les toutes dernières suivent
 * le premier usage jusqu'au run d'un dossier : vérifications en échec, résultat par dossier et
 * statuts de la barre latérale gardés au redémarrage (docs/plan-fin-premier-usage.md).
 */
import { type ChildProcess, execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import { createServer as createTcpServer, type Server as TcpServer } from "node:net";
import type { AddressInfo, Socket } from "node:net";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLAUDE_KEY, type FakeClaude, startFakeClaude } from "./fakeClaude";
import { BOUTIQUE_PROTO, type FakeGrpc, startFakeGrpc } from "./fakeGrpc";
import { type FakeJira, startFakeJira } from "./fakeJira";
import { type FakeKafka, startFakeKafka } from "./fakeKafka";
import { type FakeSecure, SECURE_TOKEN, startFakeSecure } from "./fakeSecure";
import { type FakeSsh, SSH_PASSWORD, SSH_USER, startFakeSsh } from "./fakeSsh";

import {
  type Browser,
  type Sandbox,
  cardNames,
  createSandbox,
  heading,
  launchApp,
  removeSandbox,
  readState,
  readWindows,
  type SavedNode,
  screenshot,
  startDriver,
  stopDriver,
  themeEnv,
  toastText,
  waitForHeading,
} from "./app";

let sandbox: Sandbox;
let driver: ChildProcess | undefined;
let browser: Browser;
/** Faux service Claude (V9 lot A), lancé avant le pilote : son adresse va dans l'environnement. */
let claude: FakeClaude | undefined;

beforeAll(async () => {
  sandbox = createSandbox();
  claude = await startFakeClaude();
  driver = await startDriver(sandbox, { ...themeEnv(), ARNOD_AGENT_URL: claude.url });
  browser = await launchApp();
});

afterAll(async () => {
  try {
    // `browser` reste indéfini si le lancement a échoué.
    await (browser as Browser | undefined)?.deleteSession().catch(() => undefined);
  } finally {
    await stopDriver(driver);
    await claude?.close();
    await removeSandbox(sandbox);
  }
});

/** Redémarre Arnod sur le même bac à sable (nouvelle session WebDriver). */
async function restart(): Promise<void> {
  await browser.deleteSession();
  browser = await launchApp();
}

/** Workspace affiché par le sélecteur (docs/plan-selecteur-workspace.md, S1). */
async function currentWorkspace(): Promise<string> {
  // Texte du DOM : `getText` de WebKitWebDriver rend vide un libellé tronqué par ellipse.
  return browser.execute(
    () => document.querySelector(".switcher__label")?.textContent.trim() ?? "",
  );
}

async function openSwitcher(): Promise<void> {
  const menu = browser.$('.switcher__popover [role="menu"]');
  if (await menu.isExisting()) return;
  await browser.$(".switcher__trigger").click();
  await menu.waitForDisplayed();
}

async function closeSwitcher(): Promise<void> {
  if (!(await browser.$('.switcher__popover [role="menu"]').isExisting())) return;
  await browser.keys("Escape");
  await browser.$('.switcher__popover [role="menu"]').waitForExist({ reverse: true });
}

/** Vérifie que le menu passe au-dessus du contenu, y compris hors de la barre latérale. */
async function expectMenuFullyVisible(selector: string): Promise<void> {
  const hidden = await browser.execute((target) => {
    const menu = document.querySelector(target);
    if (!menu) throw new Error(`Menu introuvable : ${target}`);
    const { left, right, top, bottom } = menu.getBoundingClientRect();
    // Sonder chaque bord à 2 px de ses deux extrémités, en évitant les arrondis.
    // Un point à 4 px des deux bords tombe hors d'un coin de rayon 14 px.
    const radius = Math.max(2, Number.parseFloat(getComputedStyle(menu).borderTopLeftRadius));
    const points = [
      [left + radius, top + 2],
      [right - radius, top + 2],
      [left + radius, bottom - 2],
      [right - radius, bottom - 2],
      [left + 2, top + radius],
      [left + 2, bottom - radius],
      [right - 2, top + radius],
      [right - 2, bottom - radius],
    ] as const;
    return points.filter(([x, y]) => !menu.contains(document.elementFromPoint(x, y)));
  }, selector);
  expect(hidden, `Points masqués du menu ${selector}`).toEqual([]);
}

/** « Tous les projets » puis les workspaces, lus dans le menu du sélecteur. */
async function workspaceNames(): Promise<string[]> {
  await openSwitcher();
  const names = await browser.execute(() =>
    Array.from(
      document.querySelectorAll('.switcher__popover [role="menuitemradio"] .switcher__name'),
    ).map((name) => name.textContent.trim()),
  );
  await closeSwitcher();
  return names;
}

/** Ligne d'un workspace (ou de « Tous les projets ») dans le menu ouvert. */
async function clickSwitcherEntry(label: string, role = "menuitemradio"): Promise<void> {
  await browser.execute(
    (text, kind) => {
      const entry = Array.from(
        document.querySelectorAll<HTMLElement>(`.switcher__popover [role="${kind}"]`),
      ).find((item) => item.querySelector(".switcher__name")?.textContent.trim() === text);
      if (!entry) throw new Error(`« ${text} » absent du sélecteur`);
      entry.click();
    },
    label,
    role,
  );
}

/**
 * Ouvre un workspace, ou « Tous les projets », par le sélecteur, et attend qu'il soit affiché : le
 * menu se ferme avant la réponse du cœur, puis la barre latérale change de projets. Un clic parti
 * entre les deux tombe à la place qu'avait sa cible.
 */
async function chooseWorkspace(name: string): Promise<void> {
  await openSwitcher();
  await clickSwitcherEntry(name);
  await browser.$('.switcher__popover [role="menu"]').waitForExist({ reverse: true });
  await browser.waitUntil(async () => (await currentWorkspace()) === name, {
    timeout: 10_000,
    timeoutMsg: `« ${name} » attendu dans le sélecteur de workspace`,
  });
}

/** Actions d'un workspace : menu du sélecteur, puis clic droit sur sa ligne (S4). */
async function openWorkspaceActions(name: string): Promise<void> {
  await openSwitcher();
  // Clic droit émis dans la WebView : un clic droit par actions WebDriver dérègle
  // ensuite la frappe des majuscules sous WebKitWebDriver. Le vrai clic droit est
  // couvert par Vitest ; ici, le menu s'ouvre sur le même événement `contextmenu`.
  await browser.execute((label) => {
    const target = Array.from(
      document.querySelectorAll('.switcher__popover [role="menuitemradio"]'),
    ).find((t) => t.querySelector(".switcher__name")?.textContent.trim() === label);
    if (!target) throw new Error(`workspace « ${label} » introuvable`);
    const box = target.getBoundingClientRect();
    target.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: box.right - 24,
        clientY: box.top + box.height / 2,
      }),
    );
  }, name);
  await browser.$('.switcher__context [role="menu"]').waitForDisplayed();
}

async function chooseWorkspaceAction(label: string): Promise<void> {
  await browser.$(".switcher__context").$(`[role="menuitem"]*=${label}`).click();
}

/** Crée un workspace par « + Nouveau workspace » du sélecteur (S3). */
async function createWorkspace(name: string): Promise<void> {
  await openSwitcher();
  await clickSwitcherEntry("Nouveau workspace", "menuitem");
  const popover = browser.$('[role="dialog"][aria-labelledby]');
  await popover.waitForDisplayed();
  await popover.$("input").setValue(name);
  await browser.keys("Enter");
  await waitForHeading(browser, name);
}

async function openProjectMenu(name: string): Promise<void> {
  await browser.$(`button[aria-label="Actions du projet ${name}"]`).click();
  await browser.$('main [role="menu"]').waitForDisplayed();
}

async function dismissToast(): Promise<void> {
  await browser.execute(() => {
    document.querySelector(".toast")?.dispatchEvent(new MouseEvent("mouseleave"));
  });
}

/** Noms des onglets de chaque zone de la fenêtre courante. */
async function zoneTabs(): Promise<string[][]> {
  return browser.execute(() =>
    Array.from(document.querySelectorAll("section.zone")).map((zone) =>
      Array.from(zone.querySelectorAll(".zone__tab-button .zone__name")).map((name) =>
        name.textContent.trim(),
      ),
    ),
  );
}

async function waitForZoneTabs(expected: string[][]): Promise<void> {
  await browser.waitUntil(
    async () => JSON.stringify(await zoneTabs()) === JSON.stringify(expected),
    { timeout: 10_000, timeoutMsg: `onglets ${JSON.stringify(expected)} attendus` },
  );
}

/** Choisit `label` dans le menu de l'onglet `name` (clic droit, émis dans la WebView). */
async function chooseInTabMenu(name: string, label: string): Promise<void> {
  await browser.execute((text) => {
    const tab = Array.from(document.querySelectorAll<HTMLElement>(".zone__tab-button")).find(
      (button) => button.querySelector(".zone__name")?.textContent.trim() === text,
    );
    if (!tab) throw new Error(`onglet « ${text} » introuvable`);
    tab.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  }, name);
  await clickText('.zone__context [role="menuitem"]', label);
}

/** Clic émis dans la WebView, pour un bouton qui n'apparaît qu'au survol. */
async function clickHidden(selector: string): Promise<void> {
  await browser.execute((css) => {
    const target = document.querySelector<HTMLElement>(css);
    if (!target) throw new Error(`élément « ${css} » introuvable`);
    target.click();
  }, selector);
}

/**
 * Nomme sur place la ligne en saisie de l'arbre (X6), puis valide par Entrée. Pas de `setValue` :
 * son « Element Clear » WebDriver retire le focus du champ, ce qui garde le nom proposé et ferme
 * la saisie avant la frappe.
 */
async function nameInPlace(name: string): Promise<void> {
  await browser.$("aside .row__input").waitForDisplayed();
  await browser.waitUntil(
    () => browser.execute(() => document.activeElement?.classList.contains("row__input") ?? false),
    { timeoutMsg: "champ du nom au focus attendu" },
  );
  await browser.execute((text) => {
    const input = document.querySelector<HTMLInputElement>("aside .row__input");
    if (!input) throw new Error("champ du nom introuvable");
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, name);
  await browser.keys("Enter");
  await browser.$("aside .row__input").waitForExist({ reverse: true, timeout: 10_000 });
}

/** Attend au moins un élément `selector` : `$()` est strict et refuse un menu à plusieurs entrées. */
async function waitForAny(selector: string, timeoutMsg: string): Promise<void> {
  await browser.waitUntil(async () => (await browser.$$(selector).length) > 0, { timeoutMsg });
}

/**
 * Clique, depuis la page, le premier élément `selector` dont le texte contient `text`, une fois
 * qu'il est là : un fichier vu sur disque précède parfois l'écran qui le montre.
 */
async function clickText(selector: string, text: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(
        (css, label) => {
          const target = Array.from(document.querySelectorAll<HTMLElement>(css)).find((element) =>
            element.textContent.includes(label),
          );
          target?.click();
          return target !== undefined;
        },
        selector,
        text,
      ),
    { timeout: 5_000, timeoutMsg: `« ${text} » introuvable dans ${selector}` },
  );
}

/**
 * Choisit un bouton radio par son libellé, comme à la souris (celui d'un choix segmenté ne se voit
 * pas), et recommence tant qu'il ne l'est pas : le clic simulé par le pilote s'est déjà perdu sur la
 * CI, sans jamais se reproduire en local.
 */
async function choose(selector: string): Promise<void> {
  await browser.waitUntil(
    async () => {
      const radio = browser.$(selector);
      if (!(await radio.isSelected())) await radio.$("./ancestor::label[1]").click();
      return radio.isSelected();
    },
    { timeout: 10_000, timeoutMsg: `bouton radio à choisir : ${selector}` },
  );
}

/** Choisit `option` dans le formulaire d'une nature essayée (méthode, action, lieu…). */
async function chooseInNature(option: string): Promise<void> {
  await choose(`main .nature-form input[type="radio"][value="${option}"]`);
}

/** Rangées de la page d'une requête : leurs onglets et leur « ⋯ ». */
const ROWS = {
  title: { tabs: ".editor__menu", more: ".editor__menu" },
  send: { tabs: ".editor__tab", more: ".editor__more" },
  response: { tabs: ".result__tab", more: ".result__more" },
};

/**
 * Choisit `label` dans la page d'une requête : un onglet de la rangée, sinon une entrée de son
 * « ⋯ ». `owner` désigne la requête par son nom ou par l'opération de son contrat, quand d'autres
 * zones en montrent d'autres.
 */
async function chooseInRow(row: keyof typeof ROWS, label: string, owner = ""): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(
        ({ tabs, more }, text, name) => {
          const page = Array.from(document.querySelectorAll<HTMLElement>(".request-pane")).find(
            (tab) =>
              tab.querySelector<HTMLInputElement>(".editor__name input")?.value.includes(name) ===
                true || tab.querySelector(".editor__contract")?.textContent.includes(name) === true,
          );
          const target = Array.from(
            page?.querySelectorAll<HTMLElement>(`${tabs}, [role^="menuitem"]`) ?? [],
          ).find((element) => element.textContent.trim().startsWith(text));
          if (target) target.click();
          else page?.querySelector<HTMLElement>(`${more}[aria-expanded="false"]`)?.click();
          return target !== undefined;
        },
        ROWS[row],
        label,
        owner,
      ),
    { timeout: 10_000, timeoutMsg: `« ${label} » introuvable dans la page de la requête` },
  );
}

/**
 * Texte de `selector` lu dans la page : `getText` du pilote WebKit perd des blancs entre éléments, et
 * rend un texte vide pour un nom qui peut être coupé, pourtant affiché en entier.
 */
function textOf(selector: string): Promise<string> {
  return browser.execute(
    (css) => document.querySelector(css)?.textContent.replace(/\s+/g, " ").trim() ?? "",
    selector,
  );
}

/** Étape montrée à droite, d'après la liste du test. */
function shownStep(): Promise<string> {
  return textOf(".step--shown .step__name");
}

/** Ajoute une étape d'une autre nature qu'une requête au test ouvert, cherchée au clavier. */
async function addStep(nature: string): Promise<void> {
  await browser.$(".test .split__other").click();
  await browser.$(".picker__input").waitForDisplayed();
  await browser.$(".picker__input").setValue(nature);
  await browser.keys("Enter");
  await browser.$(".picker").waitForExist({ reverse: true, timeout: 10_000 });
}

/** Choisit `label` dans le « ⋯ » de la barre du test. */
async function chooseInTestMenu(label: string): Promise<void> {
  await browser.$(".test__bar .page-bar__more").click();
  await clickText('.test__bar [role^="menuitem"]', label);
}

/**
 * Choisit `label` dans le « ⋯ » de la barre de la page `page` (« .ano »), une fois affichée. Une page
 * en liste et détail a deux barres : c'est la sienne, pas celle de l'élément montré.
 */
async function chooseInPageMenu(page: string, label: string): Promise<void> {
  const bar = `main ${page} > .page-bar`;
  await browser.$(`${bar} .page-bar__more`).waitForDisplayed({ timeout: 15_000 });
  await browser.$(`${bar} .page-bar__more`).click();
  await clickText(`${bar} [role^="menuitem"]`, label);
}

/** Choisit `label` dans le « ⋯ » de la barre du contrat ouvert, une fois le contrat lu. */
async function chooseInContractMenu(label: string): Promise<void> {
  await browser.$(".contract-bar .page-bar__more").waitForDisplayed({ timeout: 15_000 });
  await browser.$(".contract-bar .page-bar__more").click();
  await clickText('.contract-bar [role^="menuitem"]', label);
}

/** Choisit `label` dans le sous-menu `group` de « Filtrer ▾ », en tête de la liste de la page. */
async function filterBy(group: string, label: string): Promise<void> {
  await browser.$("main .list-filter__button").waitForDisplayed({ timeout: 10_000 });
  await browser.$("main .list-filter__button").click();
  await clickText('main .list-filter [role="menuitem"]', group);
  await clickText('main .list-filter .menu__list--sub [role="menuitemradio"]', label);
}

/** Produit `name` du référentiel des exigences : il se choisit parce que ce projet en a plusieurs. */
async function chooseRequirementProduct(name: string): Promise<void> {
  await filterBy("Produit", name);
}

/** Choisit la ligne `id` dans la liste de la page : son détail s'affiche à côté. */
async function chooseItem(id: string): Promise<void> {
  const row = browser.$(`main .page__list [data-item="${id}"]`);
  await row.waitForDisplayed({ timeout: 15_000, timeoutMsg: `ligne ${id} attendue` });
  await row.click();
  await browser.waitUntil(
    async () => (await browser.$("main .page__detail .page-bar__code").getText()) === id,
    { timeout: 10_000, timeoutMsg: `${id} attendue à droite de la liste` },
  );
}

/** Délai du clic de `clickClosing`, laissé à WebDriver pour rendre sa réponse. */
const CLOSING_CLICK_DELAY_MS = 100;

/** Vrai pour l'erreur de WebDriver d'une commande adressée à une fenêtre déjà fermée. */
function isNoSuchWindow(error: unknown): boolean {
  return error instanceof Error && `${error.name} ${error.message}`.includes("no such window");
}

/**
 * Clique un bouton qui ferme sa propre fenêtre (« Rattacher ») : le clic part peu après la
 * réponse de WebDriver. Un clic WebDriver attend la suite de l'action ; si la fenêtre se ferme
 * avant, la commande échoue (« no such window ») et la session perd sa fenêtre courante. Même
 * différé, le clic peut encore devancer la réponse sur une machine chargée (CI de #92, puis de
 * `Develop` après #115) : la fermeture est alors l'effet attendu, et l'appelant vérifie qu'elle a
 * eu lieu (`waitForWindows`) avant de revenir à une autre fenêtre.
 */
async function clickClosing(selector: string, text: string): Promise<void> {
  try {
    await browser.execute(
      (css, label, delay) => {
        const target = Array.from(document.querySelectorAll<HTMLElement>(css)).find(
          (element) => element.textContent.trim() === label,
        );
        if (!target) throw new Error(`« ${label} » introuvable dans ${css}`);
        setTimeout(() => {
          target.click();
        }, delay);
      },
      selector,
      text,
      CLOSING_CLICK_DELAY_MS,
    );
  } catch (error) {
    if (!isNoSuchWindow(error)) throw error;
  }
}

/** Attend qu'une requête écrite sur disque apparaisse dans l'arborescence, puis l'ouvre. */
async function openTreeRequest(name: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(
        (n) =>
          Array.from(document.querySelectorAll('aside [role="treeitem"]')).some((i) =>
            i.textContent.includes(n),
          ),
        name,
      ),
    { timeout: 10_000, timeoutMsg: `« ${name} » attendue dans l'arborescence` },
  );
  await browser.execute((n) => {
    Array.from(document.querySelectorAll<HTMLElement>('aside [role="treeitem"]'))
      .find((i) => i.textContent.includes(n))
      ?.click();
  }, name);
  await browser.$(".request-pane .editor__url").waitForExist({ timeout: 10_000 });
}

/** Ferme un serveur de test, connexions gardées ouvertes par le client de l'application comprises. */
async function closeServer(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
}

/** Attend `count` fenêtres et renvoie leurs identifiants WebDriver. */
async function waitForWindows(count: number): Promise<string[]> {
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === count, {
    timeout: 15_000,
    timeoutMsg: `${count} fenêtre(s) attendue(s)`,
  });
  return browser.getWindowHandles();
}

function zonesOf(node: SavedNode): Extract<SavedNode, { kind: "zone" }>[] {
  return node.kind === "zone" ? [node] : [...zonesOf(node.first), ...zonesOf(node.second)];
}

function workspaceNamed(name: string) {
  return readState(sandbox).workspaces.find((w) => w.name === name);
}

describe("Arnod, de bout en bout", () => {
  it("premier lancement : seul l'onglet « Tous les projets », aucun workspace (1a, R3, A1)", async () => {
    expect(await heading(browser)).toBe("Bienvenue dans Arnod");
    expect(await currentWorkspace()).toBe("Tous les projets");
    expect(await workspaceNames()).toEqual(["Tous les projets"]);
    // 2.1-a (D1) : barre latérale vide avec « + Ouvrir un projet » ; aides derrière « ? » (X3).
    const aside = await browser.$("aside").getText();
    expect(aside).toContain("Aucun projet pour l'instant.");
    expect(aside).toContain("Ouvrir un projet");
    const main = await browser.$("main").getText();
    expect(main).toContain("Essayer une étape");
    expect(main).toContain("Créer un projet");
    expect(main).not.toContain("Un projet = un dossier");

    const state = readState(sandbox);
    expect(state.workspaces).toEqual([]);
    expect(state.projects).toEqual([]);
    expect(state.lastWorkspaceId).toBeNull();
    expect(state.inboxProjectId).toBeUndefined();
    await screenshot(browser, "01-premier-lancement");
  });

  it("choisir REST dans « Auto ▾ » ouvre son formulaire, créer et importer se réduisent à une ligne (A3, A4)", async () => {
    // « Auto ▾ » choisit la nature (2.1-a : plus de rangée « Ou choisissez »).
    await browser.$("main .try__nature").click();
    await waitForAny('[role="menuitemradio"]', "natures attendues");
    await clickText('[role="menuitemradio"]', "REST");
    const form = browser.$('main [role="group"][aria-label="Formulaire de la nature REST"]');
    await form.waitForDisplayed();
    expect(await browser.$("main .first-run__compact").isDisplayed()).toBe(true);
    expect(await browser.$("main .first-run__cards").isExisting()).toBe(false);
    expect(await browser.$("main .try__form").$("button=Essayer").isDisplayed()).toBe(true);
    // POST montre le type et le corps (champs conditionnels de la définition).
    await chooseInNature("POST");
    await form.$("textarea[id$='-body']").waitForDisplayed();
    await screenshot(browser, "01b-accueil-rest");

    // Échap ferme le formulaire : les cartes reviennent.
    await browser.$("main .try__input").click();
    await browser.keys("Escape");
    await browser.$("main .first-run__cards").waitForDisplayed();
    expect(await form.isExisting()).toBe(false);
  });

  it("crée le premier projet sur disque, sans workspace, et l'ouvre (P1, P4, P5)", async () => {
    // Les fenêtres fermées restent dans le DOM, hors de `main` : leurs champs ne comptent pas.
    expect(await browser.$("main .first-run__card form").isExisting()).toBe(false);
    await browser.$("main .first-run__create").click();
    await browser.$("main .first-run__card form input").setValue("boutique-tests");
    const folder = browser.$('main [data-testid="project-folder"]');
    const expected = path.join(sandbox.home, "arnod", "boutique-tests");
    await browser.waitUntil(async () => (await folder.getText()) === expected, {
      timeoutMsg: `aperçu du dossier « ${expected} » attendu`,
    });

    await browser.$("main").$("button=Créer le projet").click();
    await waitForHeading(browser, "boutique-tests");

    expect(await toastText(browser)).toContain(
      "« boutique-tests » créé · visible dans « Tous les projets ».",
    );
    // Le projet est une collection OpenCollection 1.0.0.
    const manifest = readFileSync(path.join(expected, "opencollection.yml"), "utf8");
    expect(manifest).toMatch(/^opencollection: "?1\.0\.0"?\n/);
    expect(manifest).toContain("name: boutique-tests");
    const state = readState(sandbox);
    expect(state.projects.map((p) => p.name)).toEqual(["boutique-tests"]);
    expect(state.workspaces).toEqual([]);
    await screenshot(browser, "02-projet-cree");
  });

  it("refuse un nom déjà pris, message du cœur sous le champ (R9)", async () => {
    // Depuis un projet, l'onglet de départ ramène à sa liste.
    await chooseWorkspace("Tous les projets");
    await waitForHeading(browser, "Tous les projets · 1");
    await browser.$("main").$("button=+ Nouveau projet").click();
    const dialog = browser.$("dialog[open]");
    await dialog.waitForDisplayed();

    await dialog.$("input").setValue("BOUTIQUE-TESTS");
    await dialog.$("button=Créer le projet").click();

    const error = dialog.$('[role="alert"]');
    await error.waitForDisplayed();
    expect(await error.getText()).toBe(
      "Un projet « boutique-tests » existe déjà dans « Tous les projets ».",
    );
    await dialog.$("button=Annuler").click();
    await dialog.waitForDisplayed({ reverse: true });
  });

  it("« + Nouveau workspace » du sélecteur crée un workspace et l'ouvre (S3)", async () => {
    await createWorkspace("Boutique");

    expect(await workspaceNames()).toEqual(["Tous les projets", "Boutique"]);
    expect(await currentWorkspace()).toBe("Boutique");
    expect(await browser.$("main").getText()).toContain("Aucun projet pour l'instant");
    const state = readState(sandbox);
    expect(state.workspaces.map((w) => w.name)).toEqual(["Boutique"]);
    expect(state.lastWorkspaceId).toBe(workspaceNamed("Boutique")?.id);
  });

  it("le sélecteur et les actions d'un workspace s'affichent en entier, par-dessus la zone principale (S2, S4)", async () => {
    await openWorkspaceActions("Boutique");
    await expectMenuFullyVisible(".switcher__context .menu__popover");
    await screenshot(browser, "02b-selecteur-workspace");

    // Le clic droit peut ouvrir les actions par-dessus une partie du sélecteur.
    await browser.keys("Escape");
    await browser.$('.switcher__context [role="menu"]').waitForExist({ reverse: true });
    await expectMenuFullyVisible(".switcher__popover");
    await closeSwitcher();
  });

  it("ajoute un projet existant au workspace, depuis « ⋯ » (1.1-a ter, W6, PA9)", async () => {
    // Un seul bouton plein, « + Nouveau projet » : le reste de la page est sous « ⋯ ».
    await browser.$(".workspace-home__more").click();
    const entries = '.workspace-home [role="menuitem"]';
    await waitForAny(entries, "menu « ⋯ » du workspace attendu");
    expect(await browser.$$(entries).map((entry) => entry.getText())).toEqual([
      expect.stringContaining("Renommer"),
      expect.stringContaining("Changer la couleur"),
      "Ajouter un projet existant…",
      "Ouvrir un dossier…",
      "Importer…",
    ]);
    await screenshot(browser, "03b-workspace-actions");
    await clickText(entries, "Ajouter un projet existant…");
    const dialog = browser.$("dialog[open]");
    await dialog.waitForDisplayed();
    expect(await dialog.$("h2").getText()).toBe("Ajouter un projet à « Boutique »");

    await dialog.$("label*=boutique-tests").click();
    await dialog.$("button=Ajouter 1 projet").click();

    await browser.waitUntil(async () => (await cardNames(browser)).length === 1);
    expect(await cardNames(browser)).toEqual(["boutique-tests"]);
    expect(await toastText(browser)).toBe("« boutique-tests » ajouté à « Boutique ».");
  });

  it("crée un projet depuis le workspace : rangé ici seulement (2a bis, R4)", async () => {
    await browser.$("main").$("button=+ Nouveau projet").click();
    const dialog = browser.$("dialog[open]");
    await dialog.waitForDisplayed();
    expect(await dialog.getText()).toContain("workspace ouvert");

    await dialog.$("input").setValue("paiements-v3");
    await dialog.$("button=Créer le projet").click();
    await waitForHeading(browser, "paiements-v3");

    expect(existsSync(path.join(sandbox.home, "arnod", "paiements-v3", "opencollection.yml"))).toBe(
      true,
    );
    const state = readState(sandbox);
    const id = state.projects.find((p) => p.name === "paiements-v3")?.id;
    expect(
      state.workspaces.map((w) => [w.name, id !== undefined && w.projectIds.includes(id)]),
    ).toEqual([["Boutique", true]]);

    await chooseWorkspace("Boutique");
    await waitForHeading(browser, "Boutique");
    expect(await cardNames(browser)).toEqual(["boutique-tests", "paiements-v3"]);
    await screenshot(browser, "03-workspace-boutique");
  });

  it("retire un projet du workspace puis annule (P7, R5, R6)", async () => {
    await openProjectMenu("paiements-v3");
    await browser.$("main").$('[role="menuitem"]*=Retirer de « Boutique »').click();

    await browser.waitUntil(async () => (await cardNames(browser)).length === 1);
    expect(await toastText(browser)).toContain("Le projet reste dans « Tous les projets ».");
    expect(readState(sandbox).projects).toHaveLength(2);

    await browser.$(".toast").$("button=Annuler").click();
    await browser.waitUntil(async () => (await cardNames(browser)).length === 2);
    expect(await cardNames(browser)).toEqual(["boutique-tests", "paiements-v3"]);
    await dismissToast();
  });

  it("renomme un workspace depuis le sélecteur (S4)", async () => {
    await openWorkspaceActions("Boutique");
    await chooseWorkspaceAction("Renommer");
    const dialog = browser.$("dialog[open]");
    await dialog.waitForDisplayed();
    expect(await dialog.$("h2").getText()).toBe("Renommer le workspace");
    const input = dialog.$("input");
    expect(await input.getValue()).toBe("Boutique");
    await input.setValue("E-commerce");
    await browser.keys("Enter");

    await waitForHeading(browser, "E-commerce");
    expect(await currentWorkspace()).toBe("E-commerce");
    expect(await workspaceNames()).toEqual(["Tous les projets", "E-commerce"]);
    expect(workspaceNamed("E-commerce")?.projectIds).toHaveLength(2);
  });

  it("glisser une ligne de « Tous les projets » sur le sélecteur ajoute le projet (S6)", async () => {
    await createWorkspace("Recette");
    await chooseWorkspace("Tous les projets");
    await waitForHeading(browser, "Tous les projets · 2");

    // Le glisser natif ne se pilote pas par WebDriver sous WebKit : on émet les
    // événements HTML du glisser-déposer dans la vraie WebView. Le sélecteur
    // s'ouvre au survol, puis le projet se dépose sur un workspace.
    await browser.execute(() => {
      const row = Array.from(document.querySelectorAll("main tbody tr")).find(
        (tr) => tr.querySelector(".all__project")?.textContent.trim() === "boutique-tests",
      );
      const trigger = document.querySelector(".switcher__trigger");
      if (!row || !trigger) throw new Error("ligne ou sélecteur introuvable");
      const dataTransfer = new DataTransfer();
      (window as unknown as { __drag: { row: Element; dataTransfer: DataTransfer } }).__drag = {
        row,
        dataTransfer,
      };
      for (const [element, type] of [
        [row, "dragstart"],
        [trigger, "dragenter"],
      ] as const) {
        element.dispatchEvent(
          new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }),
        );
      }
    });
    await browser.$('.switcher__popover [role="menu"]').waitForDisplayed();
    await browser.execute(() => {
      const { row, dataTransfer } = (
        window as unknown as { __drag: { row: Element; dataTransfer: DataTransfer } }
      ).__drag;
      const target = Array.from(
        document.querySelectorAll('.switcher__popover [role="menuitemradio"]'),
      ).find((t) => t.querySelector(".switcher__name")?.textContent.trim() === "Recette");
      if (!target) throw new Error("workspace « Recette » absent du sélecteur");
      const fire = (element: Element, type: string) =>
        element.dispatchEvent(
          new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }),
        );
      fire(target, "dragover");
      fire(target, "drop");
      fire(row, "dragend");
    });

    expect(await toastText(browser)).toBe("« boutique-tests » ajouté à « Recette ».");
    const boutique = readState(sandbox).projects.find((p) => p.name === "boutique-tests");
    expect(workspaceNamed("Recette")?.projectIds).toEqual([boutique?.id]);
    await dismissToast();
  });

  it("gère les workspaces : suppression sans confirmation, puis annulée (2d, O6, O11)", async () => {
    await openWorkspaceActions("Recette");
    await chooseWorkspaceAction("Gérer les workspaces…");
    await waitForHeading(browser, "Workspaces");
    expect(await browser.$("aside").isExisting()).toBe(false);
    expect(await browser.$("main").getText()).not.toContain("par défaut");
    await screenshot(browser, "04-gerer-workspaces");

    await browser.$('main button[aria-label="Actions du workspace Recette"]').click();
    await clickText('main [role="menuitem"]', "Supprimer");
    expect(await toastText(browser)).toContain(
      "Workspace « Recette » supprimé · 1 projet conservé dans « Tous les projets ».",
    );
    expect(readState(sandbox).workspaces.map((w) => w.name)).toEqual(["E-commerce"]);
    expect(await workspaceNames()).toEqual(["Tous les projets", "E-commerce"]);

    await browser.$(".toast").$("button=Annuler").click();
    await browser.waitUntil(() => readState(sandbox).workspaces.length === 2);
    expect(await workspaceNames()).toEqual(["Tous les projets", "E-commerce", "Recette"]);
    await dismissToast();
    await browser.$("main .page-bar__crumb--link").click();
    await waitForHeading(browser, "Tous les projets · 2");
  });

  it("« Tous les projets » liste chaque projet une fois avec ses workspaces (2e, O1)", async () => {
    expect(await browser.$$("main tbody .all__project").map((name) => name.getText())).toEqual([
      "boutique-tests",
      "paiements-v3",
    ]);
    expect(
      await browser.$$("main tbody tr:first-child .chip").map((chip) => chip.getText()),
    ).toEqual(["E-commerce", "Recette"]);
    // La barre latérale reste : on en sort en ouvrant un projet ou par le sélecteur (2e, 2f).
    // Noms lus par textContent, comme ceux du sélecteur : sous WebKitWebDriver, getText
    // (innerText) renvoie une chaîne vide pour un nom en text-overflow: ellipsis.
    expect(
      await browser.execute(() =>
        Array.from(document.querySelectorAll("aside .project__name")).map((name) =>
          name.textContent.trim(),
        ),
      ),
    ).toEqual(["boutique-tests", "paiements-v3"]);
    expect(await browser.$("aside .sidebar__hint").getText()).toBe(
      "Ouvrez un projet ici, ou choisissez un workspace dans le sélecteur.",
    );
    await screenshot(browser, "05-tous-les-projets");
  });

  it("au redémarrage, rouvre le dernier onglet utilisé (R7)", async () => {
    await restart();
    await waitForHeading(browser, "Tous les projets · 2");
    expect(readState(sandbox).lastWorkspaceId).toBeNull();

    await chooseWorkspace("E-commerce");
    await waitForHeading(browser, "E-commerce");
    await restart();

    await waitForHeading(browser, "E-commerce");
    expect(await cardNames(browser)).toEqual(["boutique-tests", "paiements-v3"]);
  });

  it("signale un dossier supprimé hors d'Arnod sans planter (P10)", async () => {
    rmSync(path.join(sandbox.home, "arnod", "paiements-v3"), { recursive: true });
    await restart();

    const card = browser.$("main").$("article*=paiements-v3");
    expect(await card.getText()).toContain("Dossier introuvable");
    await browser.$("aside nav").$("button*=paiements-v3").click();
    expect(await toastText(browser)).toContain(
      "Le dossier du projet « paiements-v3 » est introuvable",
    );
    expect(await heading(browser)).toBe("E-commerce");
  });

  it("inscrit un projet du format précédent et le convertit (P12, R6)", async () => {
    const folder = path.join(sandbox.home, "dev", "catalogue-legacy");
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      path.join(folder, "arnod.yml"),
      "version: 1\nid: 7f3c2a10-5b1e-4c8d-9a2f-0e6b4d3c2a10\nname: catalogue-legacy\n",
    );
    const workspaceId = readState(sandbox).lastWorkspaceId;

    // Le sélecteur natif ne se pilote pas : on appelle la commande Rust réelle.
    await browser.execute(
      (target, workspace) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => Promise<unknown> };
          }
        ).__TAURI_INTERNALS__.invoke("project_add_existing", {
          path: target,
          workspaceId: workspace,
        }),
      folder,
      workspaceId,
    );
    await restart();

    await waitForHeading(browser, "E-commerce");
    expect(await cardNames(browser)).toContain("catalogue-legacy");
    const added = readState(sandbox).projects.find((p) => p.name === "catalogue-legacy");
    expect(added?.id).toBe("7f3c2a10-5b1e-4c8d-9a2f-0e6b4d3c2a10");
    // Converti une fois en collection OpenCollection, identifiant gardé.
    expect(existsSync(path.join(folder, "arnod.yml"))).toBe(false);
    const root = readFileSync(path.join(folder, "opencollection.yml"), "utf8");
    expect(root).toContain("name: catalogue-legacy");
    expect(root).toContain("id: 7f3c2a10-5b1e-4c8d-9a2f-0e6b4d3c2a10");
  });

  it("oublie un projet sans toucher à ses fichiers, puis annule (P11, R6)", async () => {
    await chooseWorkspace("Tous les projets");
    await waitForHeading(browser, "Tous les projets · 3");

    await browser.$('button[aria-label="Oublier catalogue-legacy"]').click();
    await waitForHeading(browser, "Tous les projets · 2");

    expect(await toastText(browser)).toContain("Ses fichiers restent sur le disque.");
    const state = readState(sandbox);
    expect(state.projects.map((p) => p.name)).not.toContain("catalogue-legacy");
    expect(state.workspaces.flatMap((w) => w.projectIds)).not.toContain(
      "7f3c2a10-5b1e-4c8d-9a2f-0e6b4d3c2a10",
    );
    expect(
      existsSync(path.join(sandbox.home, "dev", "catalogue-legacy", "opencollection.yml")),
    ).toBe(true);

    await browser.$(".toast").$("button=Annuler").click();
    await waitForHeading(browser, "Tous les projets · 3");
    expect(readState(sandbox).projects.map((p) => p.name)).toContain("catalogue-legacy");
  });
});

describe("Fenêtres et zones", () => {
  let mainWindow: string;

  it("ouvre les requêtes en onglets et divise la zone (F1, F2, F4)", async () => {
    await chooseWorkspace("E-commerce");
    await waitForHeading(browser, "E-commerce");
    await browser.$("aside nav").$("button*=boutique-tests").click();
    await waitForHeading(browser, "boutique-tests");

    // « + » de la ligne du projet, puis « Requête libre » (barre latérale du projet, B3, 1.2-a ter),
    // nommée sur place dans l'arbre (étude des parcours, X6).
    const freeRequest = async (name: string): Promise<void> => {
      await browser.$('aside button[aria-label="Ajouter au projet boutique-tests"]').click();
      await browser.$('[role="menuitem"]*=Requête libre').click();
      await nameInPlace(name);
    };
    await freeRequest("Nouvelle requête");
    await waitForZoneTabs([["Nouvelle requête"]]);
    await freeRequest("lister");
    await waitForZoneTabs([["Nouvelle requête", "lister"]]);

    await chooseInTabMenu("lister", "Diviser à droite");
    await waitForZoneTabs([["Nouvelle requête"], ["lister"]]);

    // Au clavier : la séparation prend le focus, la flèche droite élargit la première zone.
    await browser.execute(() => {
      document
        .querySelector<HTMLElement>('[role="separator"][aria-label="Largeur des zones"]')
        ?.focus();
    });
    await browser.keys("ArrowRight");
    const handle = browser.$('[role="separator"][aria-label="Largeur des zones"]');
    await browser.waitUntil(async () => (await handle.getAttribute("aria-valuenow")) === "55");
    await browser.waitUntil(() => {
      const root = readWindows(sandbox).windows[0]?.layout?.root;
      return root?.kind === "split" && Math.abs(root.ratio - 0.55) < 0.001;
    });
    expect(readWindows(sandbox).windows[0]?.layout?.root).toMatchObject({
      kind: "split",
      axis: "row",
    });
    await screenshot(browser, "06-zones");
  });

  it("ouvre une zone dans sa fenêtre, puis la rattache (F8, F12)", async () => {
    mainWindow = await browser.getWindowHandle();
    await chooseInTabMenu("lister", "Ouvrir la zone dans une fenêtre");
    const handles = await waitForWindows(2);
    await waitForZoneTabs([["Nouvelle requête"]]);
    expect(readWindows(sandbox).windows.map((w) => w.kind)).toEqual(["main", "content"]);

    const detached = handles.find((h) => h !== mainWindow) ?? "";
    await browser.switchToWindow(detached);
    const crumbs = browser.$('nav[aria-label="Emplacement"]');
    await crumbs.waitForDisplayed({ timeout: 15_000 });
    await browser.waitUntil(async () => (await crumbs.getText()).includes("lister"));
    expect(await crumbs.getText()).toContain("boutique-tests");
    expect(await browser.$(".content-window__follow").getAttribute("aria-pressed")).toBe("true");
    await screenshot(browser, "07-fenetre-contenu");

    // Plan qualité, IN2 : une frappe faite juste avant « Rattacher » (moins de 600 ms) est
    // enregistrée avant que l'onglet ne quitte la fenêtre.
    const detachedLayout = readWindows(sandbox).windows[1]?.layout;
    const listerPath = detachedLayout
      ? zonesOf(detachedLayout.root)
          .flatMap((z) => z.tabs)
          .find((t) => t.content.kind === "request")?.content.path
      : undefined;
    if (!listerPath) throw new Error("requête de la fenêtre détachée introuvable");
    const listerFile = path.join(sandbox.home, "arnod", "boutique-tests", listerPath);
    await browser.$(".editor__url").waitForExist({ timeout: 10_000 });
    await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>(".editor__url");
      if (!input) throw new Error("adresse introuvable");
      input.value = `${input.value}?rattache=1`;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clickClosing(".content-window__bar button", "Rattacher");
    await waitForWindows(1);
    expect(readFileSync(listerFile, "utf8")).toContain("rattache=1");
    await browser.switchToWindow(mainWindow);
    await waitForZoneTabs([["Nouvelle requête", "lister"]]);
    expect(readWindows(sandbox).windows.map((w) => w.kind)).toEqual(["main"]);
  });

  it("détache la barre latérale, qui pilote la fenêtre principale (F9, Z5)", async () => {
    await clickHidden('button[aria-label="Détacher la barre latérale dans une fenêtre"]');
    const handles = await waitForWindows(2);
    await browser.waitUntil(async () => !(await browser.$("aside").isExisting()));

    await browser.switchToWindow(handles.find((h) => h !== mainWindow) ?? "");
    const pilot = browser.$(".sidebar-window__pilot");
    await pilot.waitForDisplayed({ timeout: 15_000 });
    expect(await pilot.getText()).toBe("Pilote 1 fenêtre de contenu");
    const expand = browser.$('button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.$('[role="tree"]').$("button*=Nouvelle requête").click();
    await browser.waitUntil(() => {
      const layout = readWindows(sandbox).windows[0]?.layout;
      const zone = layout ? zonesOf(layout.root).find((z) => z.id === layout.activeZone) : null;
      const active = zone?.tabs.find((t) => t.id === zone.activeTab);
      return active?.content.path?.includes("nouvelle") ?? false;
    });
    await screenshot(browser, "08-barre-detachee");

    await clickClosing(".sidebar-window__footer button", "Rattacher");
    await waitForWindows(1);
    await browser.switchToWindow(mainWindow);
    await browser.$("aside").waitForDisplayed();
    expect(readWindows(sandbox).windows[0]?.sidebarDetached).toBe(false);
  });

  it("au redémarrage, rouvre les onglets dans leurs zones (Z8)", async () => {
    await restart();
    await waitForZoneTabs([["Nouvelle requête", "lister"]]);
    expect(await browser.$("aside").isExisting()).toBe(true);
  });

  it("le menu de l'environnement n'est pas rogné par la barre latérale, sa gestion tient dans la fenêtre", async () => {
    await browser.$('aside button[aria-label^="Environnement de boutique-tests"]').click();
    await browser.$('aside [role="menu"]').waitForDisplayed();
    await expectMenuFullyVisible("aside .menu__popover");
    await screenshot(browser, "08b-menu-environnement");

    await browser.$('[role="menuitem"]*=Gérer les environnements').click();
    // 3.3-a (AM43) : la page des environnements, dans un onglet.
    const page = browser.$(".envs");
    await page.waitForDisplayed();
    // Aucun champ ne dépasse : le contenu suit la largeur de la zone, sans défilement horizontal.
    const fits = await browser.execute(() => {
      const body = document.querySelector(".envs");
      return body ? body.scrollWidth <= body.clientWidth : null;
    });
    expect(fits).toBe(true);
    await screenshot(browser, "08c-environnements");
    // 3.3-b (AM34) : « + Nouvel environnement », sous la liste (S8 : un seul), ouvre sa fenêtre.
    await clickText(".envs__side button", "+ Nouvel environnement");
    await browser.$("#new-environment").waitForExist({ timeout: 5_000 });
    await screenshot(browser, "08d-nouvel-environnement");
    await clickText("dialog[open] button", "Annuler");
    await browser.$("#new-environment").waitForExist({ reverse: true, timeout: 5_000 });
    await clickHidden('[aria-label="Fermer Environnements"]');
    await browser.$(".envs").waitForExist({ reverse: true, timeout: 5_000 });
  });
});

/** Contrat OpenAPI du serveur de test, servi à `url`. */
function animalerie(url: string): string {
  return `openapi: 3.0.3
info:
  title: Animalerie
  version: 2.1.0
servers:
  - url: ${url}
paths:
  /pets:
    get:
      tags: [animaux]
      summary: Lister les animaux
      responses:
        "200":
          description: Liste
          content:
            application/json:
              schema:
                type: array
                items: { $ref: "#/components/schemas/Pet" }
    post:
      tags: [animaux]
      summary: Créer un animal
      requestBody:
        content:
          application/json:
            schema: { $ref: "#/components/schemas/Pet" }
      responses:
        "201":
          description: Créé
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Pet" }
  /pets/{petId}:
    get:
      tags: [animaux]
      summary: Trouver un animal
      parameters:
        - { name: petId, in: path, required: true, schema: { type: integer }, example: 1 }
      responses:
        "200":
          description: Un animal
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Pet" }
components:
  schemas:
    Pet:
      type: object
      required: [id, name]
      properties:
        id: { type: integer }
        name: { type: string }
`;
}

describe("Contrats de services", () => {
  let server: Server;
  let url = "";
  /** Le serveur répond un identifiant texte : écart au contrat. */
  let broken = false;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const json = (status: number, body: unknown): void => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(body));
      };
      const pet = { id: broken ? "un" : 1, name: "Rex" };
      if (request.method === "GET" && request.url === "/pets") json(200, [pet]);
      else if (request.method === "GET" && request.url === "/pets/1") json(200, pet);
      else if (request.method === "POST" && request.url === "/pets") json(201, pet);
      else json(404, { message: "absent" });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    // Les connexions gardées ouvertes par le client de l'application retiendraient `close`.
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");

  /** Endpoints de la page du contrat, lus dans le DOM : le pilote rend vide un texte coupé. */
  const endpoints = (): Promise<
    { id: string; name: string; mark: string; missing: boolean; shown: boolean }[]
  > =>
    browser.execute(() =>
      Array.from(document.querySelectorAll<HTMLElement>(".endpoint__row")).map((row) => ({
        id: row.dataset.endpoint ?? "",
        name: row.querySelector(".endpoint__name")?.textContent.trim() ?? "",
        // Le code seul : « , réussie » n'est que pour les lecteurs d'écran.
        mark: (row.querySelector(".endpoint__mark")?.textContent ?? "").split(",")[0]?.trim() ?? "",
        missing: row.querySelector(".endpoint__create") !== null,
        shown: row.getAttribute("aria-current") === "true",
      })),
    );
  /** Choisit l'endpoint `id` dans la liste, et attend sa requête à droite. */
  const showEndpoint = async (id: string, name: string): Promise<void> => {
    await browser.$(`[data-endpoint="${id}"]`).click();
    await browser.waitUntil(
      () =>
        browser.execute(
          (wanted) =>
            document.querySelector<HTMLInputElement>(".contract__detail .editor__name input")
              ?.value === wanted,
          name,
        ),
      { timeout: 10_000, timeoutMsg: `« ${name} » attendue à droite de la liste` },
    );
  };
  /** Exécute le contrat dans sa page, et attend ce que la barre en dit. */
  const runContract = async (result: string): Promise<void> => {
    await browser.$(".contract-bar__run").click();
    await browser.waitUntil(
      () =>
        browser.execute(
          (wanted) =>
            document.querySelector(".contract-bar__last")?.textContent.includes(wanted) === true,
          result,
        ),
      { timeout: 15_000, timeoutMsg: `« ${result} » attendu dans la barre du contrat` },
    );
  };

  it("ajoute un contrat collé, présenté dans sa page (C2, C5)", async () => {
    // S1 (1.2-a ter) : le « + » ouvre directement la fenêtre unique d'ajout ; section repliée, il ne
    // paraît qu'au survol (1.2-h).
    await clickHidden('button[aria-label="Ajouter un contrat à boutique-tests"]');
    const dialog = browser.$("dialog[open]");
    await dialog.waitForDisplayed();
    // Texte collé d'un bloc, comme un Ctrl+V.
    await browser.execute((text) => {
      const area = document.querySelector<HTMLTextAreaElement>("dialog[open] textarea");
      if (!area) throw new Error("zone de texte introuvable");
      area.value = text;
      area.dispatchEvent(new Event("input", { bubbles: true }));
    }, animalerie(url));
    await dialog.$("button=Ajouter").click();

    await browser.$(".contract-bar .page-bar__name").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf(".contract-bar .page-bar__name")).toBe("Animalerie");
    expect(await browser.$(".contract-bar__version").getText()).toBe("v2.1.0");
    expect(await browser.$(".contract-row__version").getText()).toBe("2.1.0");
    // Aucune requête encore : chaque opération propose la sienne, le détail toutes d'un coup.
    expect((await endpoints()).map((e) => [e.id, e.name, e.missing])).toEqual([
      ["GET /pets", "Lister les animaux", true],
      ["POST /pets", "Créer un animal", true],
      ["GET /pets/{petId}", "Trouver un animal", true],
    ]);
    expect(await browser.$(".contract__start button").getText()).toBe("Créer les requêtes (3)");
    expect(readFileSync(path.join(project(), "contracts", "animalerie.yaml"), "utf8")).toBe(
      animalerie(url),
    );
  });

  it("crée les requêtes du contrat et renseigne baseUrl (C6, R8 ; plan-contrat-une-page, CO4)", async () => {
    // Un clic sur une opération crée sa requête et la montre ; « + Créer les requêtes » fait le reste.
    await showEndpoint("GET /pets/{petId}", "Trouver un animal");
    expect((await endpoints()).map((e) => e.missing)).toEqual([true, true, false]);
    const rest = browser.$(".endpoints__generate");
    expect(await rest.getText()).toBe("+ Créer les requêtes (2)");
    await screenshot(browser, "09b-contrat-requetes-a-creer");
    await rest.click();
    await browser.waitUntil(async () => (await endpoints()).every((e) => !e.missing), {
      timeout: 10_000,
      timeoutMsg: "requêtes du contrat non créées",
    });
    expect(await rest.isExisting()).toBe(false);
    const request = readFileSync(
      path.join(project(), "Animalerie", "animaux", "trouver-un-animal.yml"),
      "utf8",
    );
    // Requête OpenCollection, liée par une étiquette ; la conformité n'est pas écrite (R8).
    expect(request).toContain("type: http");
    // Endpoint : paramètre de chemin dans l'adresse, réponses attendues du contrat (R8).
    expect(request).toContain("{{baseUrl}}/pets/:petId");
    expect(request).toContain("type: path");
    expect(request).toContain("name: Un animal");
    expect(request).toContain("contract:contracts/animalerie.yaml#GET /pets/{petId}");
    expect(request).toContain("operator: eq");
    expect(request).not.toContain("matchesContract");
    expect(readFileSync(path.join(project(), "environments", "local.yml"), "utf8")).toContain(url);

    // Rangées sous le contrat, qui se déplie (RC7) ; aucune dans le référentiel de tests (RC6).
    const operation = browser.$(
      'aside [aria-label="GET /pets/{petId}"], aside [aria-label^="GET /pets/{petId},"]',
    );
    await operation.waitForExist({
      timeout: 10_000,
      timeoutMsg: "opération absente du contrat déplié",
    });
    // Texte du DOM : une ligne hors de la partie visible de la barre latérale compte aussi.
    const sidebar = () =>
      browser.execute(() => ({
        resources: Array.from(document.querySelectorAll("aside .crow__resource .crow__name")).map(
          (n) => n.textContent.trim(),
        ),
        tests: Array.from(document.querySelectorAll('aside [role="treeitem"]')).map((i) =>
          i.textContent.trim(),
        ),
      }));
    expect((await sidebar()).resources).toEqual(["/pets"]);
    expect((await sidebar()).tests.some((text) => text.includes("Animalerie"))).toBe(false);
    // Un clic sur l'opération ouvre son endpoint (RC2).
    await operation.click();
    await browser.waitUntil(async () => (await zoneTabs()).flat().includes("Trouver un animal"), {
      timeout: 10_000,
      timeoutMsg: "endpoint de l'opération non ouvert",
    });
  });

  it("essaie deux endpoints dans la page, sans ouvrir d'onglet (CO2, CO3)", async () => {
    await clickText(".zone__tab-button", "Animalerie");
    const tabs = await zoneTabs();
    for (const [id, name] of [
      ["GET /pets", "Lister les animaux"],
      ["GET /pets/{petId}", "Trouver un animal"],
    ] as const) {
      await showEndpoint(id, name);
      await browser.$(".contract__detail .editor__line button[type=submit]").click();
      await browser.waitUntil(
        async () => (await endpoints()).some((e) => e.id === id && e.mark === "✓ 200"),
        { timeout: 15_000, timeoutMsg: `${id} : réponse attendue sur sa ligne` },
      );
    }
    expect(await browser.$(".contract__detail .result").getText()).toContain("Rex");
    expect(await endpoints()).toMatchObject([
      { mark: "✓ 200", shown: false },
      { mark: "", shown: false },
      { mark: "✓ 200", shown: true },
    ]);
    expect(await zoneTabs()).toEqual(tabs);
    await screenshot(browser, "09-contrat");

    // Ce qui sert moins souvent est sous « ⋯ » (CO8).
    await browser.$(".contract-bar .page-bar__more").click();
    await browser.$('.contract-bar [role="menu"]').waitForDisplayed();
    expect(await browser.$$('.contract-bar [role="menuitem"]').map((e) => e.getText())).toEqual([
      "Générer des tests…",
      "Créer un mock",
      "Sécurité…",
      "Source",
    ]);
    await screenshot(browser, "09c-contrat-menu");
    await browser.keys("Escape");
    await browser.$('.contract-bar [role="menu"]').waitForExist({ reverse: true });
  });

  it("la source prend la place des endpoints ; modifiée, la barre le dit (CO8)", async () => {
    await chooseInContractMenu("Source");
    await browser.$(".source__editor").waitForDisplayed({ timeout: 10_000 });
    const text = animalerie(url).replace(
      "  version:",
      "  description: Vente d'animaux\n  version:",
    );
    await browser.execute((value) => {
      const area = document.querySelector<HTMLTextAreaElement>(".source__editor");
      if (!area) throw new Error("source introuvable");
      area.value = value;
      area.dispatchEvent(new Event("input", { bubbles: true }));
    }, text);
    await browser.$(".source__state").waitForDisplayed({ timeout: 10_000 });
    await screenshot(browser, "09d-contrat-source");
    // « ‹ Endpoints » y ramène sans rien perdre : la source attend, la barre y mène.
    await browser.$(".source__back").click();
    await browser.$(".contract__detail .editor__name").waitForDisplayed({ timeout: 10_000 });
    await clickText(".contract-bar__last", "Source modifiée");
    await browser.$(".source__editor").waitForDisplayed({ timeout: 10_000 });
    await clickText(".source__head button", "Enregistrer");
    await browser.waitUntil(
      () => readFileSync(path.join(project(), "contracts", "animalerie.yaml"), "utf8") === text,
      { timeout: 10_000, timeoutMsg: "source du contrat non enregistrée" },
    );
    await browser.$(".source__state").waitForExist({ reverse: true, timeout: 10_000 });
    await browser.$(".source__back").click();
    expect(await endpoints()).toHaveLength(3);
  });

  it("exécute le contrat dans sa page : réponses conformes (C10, CO5)", async () => {
    const tabs = await zoneTabs();
    await runContract("✓ Réussi");
    expect((await endpoints()).map((e) => e.mark)).toEqual(["✓ 200", "✓ 201", "✓ 200"]);
    expect(await zoneTabs()).toEqual(tabs);

    // Le run reste à un clic.
    await browser.$(".contract-bar__last").click();
    const progress = browser.$(".run__progress");
    await progress.waitForDisplayed({ timeout: 10_000 });
    await browser.waitUntil(async () => (await progress.getText()) === "✓ 3 réussies sur 3", {
      timeout: 15_000,
      timeoutMsg: "run du contrat non réussi",
    });
    expect(await textOf(".run .page-bar__crumbs")).toContain("Animalerie");
    expect(await browser.$$(".run__item--passed").length).toBe(3);
  });

  it("un écart au contrat fait échouer la conformité, avec le chemin (C8)", async () => {
    broken = true;
    await clickText(".zone__tab-button", "Animalerie");
    await showEndpoint("GET /pets", "Lister les animaux");
    await runContract("3 en échec sur 3");
    broken = false;
    expect((await endpoints()).map((e) => e.mark)).toEqual(["✕ 200", "✕ 201", "✕ 200"]);
    // L'endpoint choisi le reste ; sa réponse dit l'écart (CO5).
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            document
              .querySelector(".contract__detail .received__failures")
              ?.textContent.includes("body[0].id : attendu entier") === true,
        ),
      { timeout: 10_000, timeoutMsg: "écart au contrat attendu avec la réponse" },
    );
    await screenshot(browser, "10-run-contrat");

    await browser.$(".contract-bar__last").click();
    const progress = browser.$(".run__progress");
    await browser.waitUntil(async () => (await progress.getText()).includes("3 en échec"), {
      timeout: 15_000,
      timeoutMsg: "écart au contrat non détecté",
    });
    const errors = await browser.$$(".run__error").map((e) => e.getText());
    expect(errors.some((text) => text.includes("body[0].id : attendu entier"))).toBe(true);
    expect(errors.some((text) => text.includes("body.id : attendu entier"))).toBe(true);
  });

  it("une requête liée est vérifiée contre le contrat à l'envoi (R8, S3)", async () => {
    // Un endpoint garde son onglet, à un clic de la page de son contrat (CO7).
    await clickText(".zone__tab-button", "Animalerie");
    await showEndpoint("GET /pets/{petId}", "Trouver un animal");
    await chooseInRow("title", "Ouvrir dans un onglet", "Trouver un animal");
    const linked = "GET /pets/{petId}";
    await chooseInRow("response", "Assertions", linked);
    // Page de la requête liée (d'autres zones peuvent en afficher d'autres).
    const inEditor = (action: "send" | "state") =>
      browser.execute((step) => {
        const editor = Array.from(document.querySelectorAll<HTMLElement>(".editor")).find((e) =>
          e.querySelector(".editor__contract")?.textContent.includes("GET /pets/{petId}"),
        );
        if (!editor) throw new Error("page de la requête liée introuvable");
        const buttons = Array.from(editor.querySelectorAll<HTMLButtonElement>("button"));
        if (step === "send") buttons.find((b) => b.textContent.trim() === "Envoyer")?.click();
        // Annoncée avant l'envoi, la conformité porte son résultat ensuite.
        const contract = Array.from(editor.querySelectorAll(".assertion--read")).find((row) =>
          row.textContent.includes("Conformité au contrat"),
        );
        return {
          contract: contract?.className ?? null,
          operators: editor.querySelectorAll(`[aria-label="Opérateur de l'assertion 1"] option`)
            .length,
        };
      }, action);
    await browser.waitUntil(async () => (await inEditor("state")).contract !== null, {
      timeout: 10_000,
      timeoutMsg: "conformité au contrat absente des assertions",
    });
    expect((await inEditor("state")).operators).toBe(28);
    await inEditor("send");
    await browser.waitUntil(
      async () => (await inEditor("state")).contract?.includes("assertion--ok") === true,
      { timeout: 15_000, timeoutMsg: "conformité non vérifiée à l'envoi" },
    );
    await screenshot(browser, "11-requete-liee");
  });

  it("configure l'endpoint : réglages et réponses attendues (EP7 à EP9)", async () => {
    const linked = "GET /pets/{petId}";
    // Page de la requête liée, dans sa zone (d'autres zones peuvent en afficher d'autres).
    const inTab = (step: "back" | "ten" | "state") =>
      browser.execute((action) => {
        const tab = Array.from(document.querySelectorAll<HTMLElement>(".request-pane")).find((t) =>
          t.querySelector(".editor__contract")?.textContent.includes("GET /pets/{petId}"),
        );
        if (!tab) throw new Error("onglet de la requête liée introuvable");
        if (action === "back") tab.querySelector<HTMLElement>(".expected__back")?.click();
        if (action === "ten") {
          tab
            .querySelector<HTMLInputElement>('[data-setting="timeoutMs"] input[value="10000"]')
            ?.click();
        }
        return {
          rows: Array.from(tab.querySelectorAll(".expected__name")).map((n) => n.textContent),
          // Rien n'est montré quand tout est enregistré : l'état est lu sur `data-save`.
          saved: tab.querySelector(".editor__state")?.getAttribute("data-save") ?? "",
        };
      }, step);
    await chooseInRow("response", "Réponses attendues", linked);
    await browser.waitUntil(async () => (await inTab("state")).rows.length === 1, {
      timeout: 10_000,
      timeoutMsg: "réponse attendue du contrat absente",
    });
    expect((await inTab("state")).rows).toEqual(["Un animal"]);
    // S6 (3.2-a) : la dernière réponse se garde depuis le « ⋯ » de la réponse.
    await chooseInRow("response", "Garder comme réponse attendue", linked);
    await browser.waitUntil(async () => (await inTab("back")).rows.length === 2, {
      timeout: 10_000,
      timeoutMsg: "réponse reçue non reprise",
    });
    await chooseInRow("send", "Réglages", linked);
    await inTab("ten");
    await browser.waitUntil(async () => (await inTab("state")).saved === "saved", {
      timeout: 10_000,
      timeoutMsg: "endpoint non enregistré",
    });
    const file = readFileSync(
      path.join(project(), "Animalerie", "animaux", "trouver-un-animal.yml"),
      "utf8",
    );
    expect(file).toContain("timeout: 10000");
    expect(file).toContain("examples:");
    expect(file).toMatch(/name: "?Reçue le \d\d\/\d\d à \d\d:\d\d/);
    expect(file).toContain("status: 200");
    await screenshot(browser, "12-endpoint");
  });

  it("trois fenêtres : barre latérale, requête et réponse qui suit la requête active (D1 à D6)", async () => {
    const mainWindow = await browser.getWindowHandle();
    // Dans la page de la requête liée : l'envoi, le volet de la réponse et sa fenêtre.
    const linked = (action: "send" | "detach" | "state") =>
      browser.execute((step) => {
        const tab = Array.from(document.querySelectorAll<HTMLElement>(".request-pane")).find((t) =>
          t.querySelector(".editor__contract")?.textContent.includes("GET /pets/{petId}"),
        );
        if (!tab) throw new Error("onglet de la requête liée introuvable");
        if (step === "send") {
          Array.from(tab.querySelectorAll<HTMLButtonElement>("button"))
            .find((b) => b.textContent.trim() === "Envoyer")
            ?.click();
        } else if (step === "detach") {
          tab
            .querySelector<HTMLElement>('[aria-label="Ouvrir la réponse dans une fenêtre"]')
            ?.click();
        }
        return { response: tab.querySelector(".editor__receive") !== null };
      }, action);

    await linked("detach");
    let handles = await waitForWindows(2);
    const result = handles.find((h) => h !== mainWindow) ?? "";
    expect(readWindows(sandbox).windows.map((w) => [w.kind, w.follow])).toEqual([
      ["main", true],
      ["content", false],
    ]);
    await browser.waitUntil(async () => !(await linked("state")).response, {
      timeoutMsg: "la réponse reste dans l'onglet de la requête",
    });

    await clickHidden('button[aria-label="Détacher la barre latérale dans une fenêtre"]');
    handles = await waitForWindows(3);
    const sidebar = handles.find((h) => h !== mainWindow && h !== result) ?? "";

    // Envoi depuis la fenêtre principale : la réponse arrive dans sa fenêtre.
    await browser.switchToWindow(mainWindow);
    await linked("send");
    await browser.switchToWindow(result);
    const name = browser.$(".result-tab__name");
    await name.waitForDisplayed({ timeout: 15_000 });
    expect((await name.getText()).toLowerCase()).toContain("animal");
    expect(await browser.$(".content-window__follow").getText()).toBe("⇆ Suit la requête active");
    await browser.waitUntil(async () => (await browser.$(".result").getText()).includes("200"), {
      timeout: 15_000,
      timeoutMsg: "réponse absente de sa fenêtre",
    });
    await screenshot(browser, "14-fenetre-resultat");
    await browser.switchToWindow(sidebar);
    await browser.$(".sidebar-window__pilot").waitForDisplayed({ timeout: 15_000 });
    await screenshot(browser, "15-fenetre-barre");
    await browser.switchToWindow(mainWindow);
    await screenshot(browser, "13-fenetre-requete");

    // Rattacher : la réponse revient dans l'onglet de la requête (R4).
    await browser.switchToWindow(result);
    await clickClosing(".content-window__bar button", "Rattacher");
    await waitForWindows(2);
    await browser.switchToWindow(sidebar);
    await clickClosing(".sidebar-window__footer button", "Rattacher");
    await waitForWindows(1);
    await browser.switchToWindow(mainWindow);
    await browser.waitUntil(async () => (await linked("state")).response, {
      timeoutMsg: "la réponse n'est pas revenue dans l'onglet",
    });
    expect(readWindows(sandbox).windows.map((w) => w.kind)).toEqual(["main"]);
  });
});

describe("Accueil, catalogue des étapes et Non classés", () => {
  let server: Server;
  let url = "";
  let host = "";

  beforeAll(async () => {
    server = createServer((request, response) => {
      const json = (status: number, body: unknown): void => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(body));
      };
      if (request.method === "GET" && request.url === "/sante") {
        json(200, { etat: "ok", version: "1.4.2" });
      } else if (request.method === "POST" && request.url === "/commandes") {
        json(201, { id: 42, statut: "créée" });
      } else if (request.method === "GET" && request.url === "/commandes/42/suivi") {
        json(200, { commande: 42, transporteur: "Colissimo" });
      } else json(404, { message: "absent" });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = String((server.address() as AddressInfo).port);
    url = `http://127.0.0.1:${port}`;
    host = `127.0.0.1:${port}`;
  });

  afterAll(async () => {
    // Les connexions gardées ouvertes par le client de l'application retiendraient `close`.
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  const inbox = () => path.join(sandbox.home, "arnod", "Non classés");
  const contractFile = () => path.join(inbox(), "contracts", `${host.replace(/[.:]/g, "-")}.yaml`);

  async function showAllProjects(): Promise<void> {
    // Les zones ont aussi leurs listes d'onglets : on vise celle des workspaces.
    await chooseWorkspace("Tous les projets");
    await browser.waitUntil(async () => (await heading(browser)).startsWith("Tous les projets"), {
      timeoutMsg: "« Tous les projets » attendu",
    });
  }

  /** Colle `text` d'un bloc dans l'entrée « Essayer une étape », comme un Ctrl+V. */
  async function paste(text: string): Promise<void> {
    await browser.execute((value) => {
      const input = document.querySelector<HTMLInputElement>("main .try__input");
      if (!input) throw new Error("entrée « Essayer une étape » introuvable");
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, text);
  }

  /** Envoie l'essai reconnu et attend son onglet. */
  async function sendTrial(name: string): Promise<void> {
    await browser
      .$('main [role="group"][aria-label="Formulaire de la nature REST"]')
      .waitForDisplayed({ timeoutMsg: "nature REST non reconnue" });
    await clickText("main .try__form button", "Essayer");
    await browser.waitUntil(async () => (await zoneTabs()).flat().includes(name), {
      timeout: 15_000,
      timeoutMsg: `onglet « ${name} » attendu`,
    });
    await browser.waitUntil(async () => (await toastText(browser)).includes("Essai gardé"), {
      timeoutMsg: "notification de l'essai attendue",
    });
  }

  it("le catalogue des étapes liste REST, intégrée à Arnod (K1, K2)", async () => {
    await showAllProjects();
    await browser.$("main .try").$("button*=Parcourir le catalogue").click();
    await waitForHeading(browser, "Catalogue des étapes");
    const table = await browser.$("main .catalog__table").getText();
    expect(table).toContain("REST");
    expect(table).toContain("intégré");
    const main = await browser.$("main").getText();
    expect(main).toContain("arnod-steps");
    expect(main).toContain("intégré à Arnod");
    await screenshot(browser, "16-catalogue-etapes");

    await browser.$("main .catalog .page-bar__crumb").click();
    await browser.waitUntil(async () => (await heading(browser)).startsWith("Tous les projets"), {
      timeoutMsg: "retour à « Tous les projets » attendu",
    });
  });

  it("une adresse collée crée « Non classés », son contrat déduit et « Essai 1 » (A2, A5, N1)", async () => {
    await paste(`${url}/sante`);
    await sendTrial("Essai 1");

    // « Non classés » : un vrai projet, premier de la liste, hors des workspaces.
    const state = readState(sandbox);
    const project = state.projects.find((p) => p.name === "Non classés");
    expect(project).toBeDefined();
    expect(state.inboxProjectId).toBe(project?.id);
    expect(state.workspaces.some((w) => w.projectIds.includes(project?.id ?? ""))).toBe(false);
    expect(existsSync(path.join(inbox(), "opencollection.yml"))).toBe(true);

    // Contrat déduit du serveur et requête liée à son opération.
    const contract = readFileSync(contractFile(), "utf8");
    expect(contract).toContain("x-arnod-deduced: true");
    expect(contract).toContain("/sante:");
    const request = readFileSync(path.join(inbox(), host.replace(":", " "), "essai-1.yml"), "utf8");
    expect(request).toContain("name: Essai 1");
    expect(request).toContain("contract:contracts/");
    expect(request).toContain("GET /sante");

    // Dans la barre latérale, l'essai est sous le contrat déduit, à son opération (RC8).
    const operation = browser.$(
      'aside [aria-label="GET /sante"], aside [aria-label^="GET /sante,"]',
    );
    await operation.waitForExist({
      timeout: 10_000,
      timeoutMsg: "essai absent du contrat déduit",
    });
    const tests = await browser.execute(() =>
      Array.from(document.querySelectorAll('aside [role="treeitem"]')).map((i) => i.textContent),
    );
    expect(tests.some((text) => text.includes("Essai 1"))).toBe(false);

    // La réponse est déjà dans l'onglet, vérifications proposées comprises.
    const status = await browser.execute(() => {
      const tab = Array.from(document.querySelectorAll<HTMLElement>(".request-pane")).find((t) =>
        t.querySelector(".editor__contract")?.textContent.includes("GET /sante"),
      );
      return tab?.querySelector(".result__code")?.textContent.trim() ?? "";
    });
    expect(status).toContain("200");
    await screenshot(browser, "17-essai-non-classes");
  });

  it("une méthode en tête est reprise ; l'essai suivant enrichit le même contrat (A2, N2, N3)", async () => {
    await showAllProjects();
    await paste(`POST ${url}/commandes`);
    const form = browser.$('main [role="group"][aria-label="Formulaire de la nature REST"]');
    await form.waitForDisplayed();
    // Options cochées : méthode, puis type du corps (visible pour un POST).
    const checked = () => form.$$("label:has(:checked)").map((r) => r.getText());
    await browser.waitUntil(async () => (await checked())[0] === "POST", {
      timeoutMsg: "méthode POST non reprise de la saisie",
    });
    expect(await checked()).toEqual(["POST", "JSON"]);
    expect(await browser.$("main .try__input").getValue()).toBe(`${url}/commandes`);
    await form.$("textarea[id$='-body']").setValue('{"article":"T-shirt"}');
    await sendTrial("Essai 2");

    const contract = readFileSync(contractFile(), "utf8");
    expect(contract).toContain("/sante:");
    expect(contract).toContain("/commandes:");
    expect(contract).toMatch(/"?201"?:/);
    expect(existsSync(path.join(inbox(), host.replace(":", " "), "essai-2.yml"))).toBe(true);
    // « Non classés » reste premier dans « Tous les projets ».
    await showAllProjects();
    const rows = await browser.$$("main tr.all__row").map((row) => row.getText());
    expect(rows[0]).toContain("Non classés");
    expect(rows[0]).toContain("Hors workspaces");
    await screenshot(browser, "18-tous-les-projets-non-classes");
  });

  /** Marque l'onglet de l'essai `name` (`data-essai`), les autres essais restant ouverts. */
  async function markTrial(name: string): Promise<boolean> {
    return browser.execute((n) => {
      const tab = Array.from(document.querySelectorAll<HTMLElement>(".request-pane")).find(
        (t) => t.querySelector<HTMLInputElement>(".editor__name input")?.value === n,
      );
      tab?.setAttribute("data-essai", "");
      return tab !== undefined;
    }, name);
  }

  it("un chemin qui ressemble à /commandes/{id}/suivi se généralise, puis l'essai devient un test (2.2-c, 2.2-b)", async () => {
    await showAllProjects();
    await paste(`${url}/commandes/42/suivi`);
    await sendTrial("Essai 3");
    await browser.waitUntil(() => markTrial("Essai 3"), {
      timeoutMsg: "onglet de l'essai attendu",
    });
    const banner = browser.$("[data-essai] .generalize");
    await banner.waitForDisplayed({ timeoutMsg: "proposition de chemin généralisé attendue" });
    await screenshot(browser, "27-essai-chemin-generalise");
    await clickText("[data-essai] .generalize button", "Généraliser");
    const essai = () => path.join(inbox(), host.replace(":", " "), "essai-3.yml");
    await browser.waitUntil(
      () => readFileSync(contractFile(), "utf8").includes("/commandes/{id}/suivi"),
      { timeoutMsg: "chemin généralisé dans le contrat déduit attendu" },
    );
    expect(readFileSync(essai(), "utf8")).toContain("/commandes/{id}/suivi");

    // 2.2-a : « Ranger ▾ » de la ligne de titre de l'essai, puis « Comme test du référentiel… ».
    await clickText("[data-essai] .trial-filing", "Ranger");
    await waitForAny('[role="menuitem"]', "menu « Ranger » attendu");
    await clickText('[role="menuitem"]', "Comme test du référentiel…");
    const input = browser.$("[data-essai] .transfer input");
    await input.waitForDisplayed({ timeoutMsg: "fenêtre de transfert attendue" });
    await browser.execute(() => {
      const field = document.querySelector<HTMLInputElement>("[data-essai] .transfer input");
      if (!field) throw new Error("nom du test introuvable");
      field.value = "Suivre une commande";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await screenshot(browser, "28-transferer-au-referentiel");
    await browser.execute(() => {
      document.querySelector<HTMLFormElement>("[data-essai] .transfer")?.requestSubmit();
    });
    const step = path.join(inbox(), "Suivre une commande", "essai-3.yml");
    await browser.waitUntil(() => existsSync(step), { timeoutMsg: "étape 1 du test attendue" });
    expect(readFileSync(step, "utf8")).not.toContain("contract:");
    expect(existsSync(essai())).toBe(false);
  });

  it("les essais d'un contrat déduit se rangent dans un projet, avec leur contrat (2.2-d)", async () => {
    const target = path.join(sandbox.home, "arnod", "boutique-tests");
    await clickHidden(`aside button[aria-label="Actions pour le contrat ${host}"]`);
    await clickText('[role="menuitem"]', "Ranger dans un projet…");
    await browser.$(".filing").waitForDisplayed({ timeoutMsg: "fenêtre de rangement attendue" });
    // 2.2-d : les projets en liste (ChoiceList), le dernier ouvert en tête.
    await browser.execute(() => {
      const option = Array.from(
        document.querySelectorAll<HTMLElement>('.filing [role="option"]'),
      ).find((o) => o.querySelector(".choices__name")?.textContent.trim() === "boutique-tests");
      if (!option) throw new Error("projet boutique-tests introuvable");
      option.click();
    });
    await browser.$(".filing__select").waitForExist({ timeoutMsg: "choix du contrat attendu" });
    await screenshot(browser, "29-ranger-dans-un-projet");
    await browser.execute(() => {
      document.querySelector<HTMLFormElement>(".filing")?.requestSubmit();
    });
    const moved = path.join(target, host.replace(":", " "), "essai-1.yml");
    await browser.waitUntil(() => existsSync(moved), {
      timeoutMsg: "essai rangé dans le projet attendu",
    });
    expect(existsSync(path.join(target, "contracts", `${host.replace(/[.:]/g, "-")}.yaml`))).toBe(
      true,
    );
    expect(existsSync(contractFile())).toBe(false);
    await browser.waitUntil(
      async () => (await toastText(browser)).includes("rangés dans boutique-tests"),
      {
        timeoutMsg: "notification du rangement attendue",
      },
    );
  });
});

describe("Premier usage : assertions, run et statuts", () => {
  let server: Server;
  let url = "";

  beforeAll(async () => {
    server = createServer((request, response) => {
      const json = (status: number, body: unknown): void => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(body));
      };
      // Pas d'en-tête Location sur la création : la vérification ajoutée échoue (1e).
      if (request.method === "GET" && request.url === "/commandes") {
        json(200, [{ id: 1, amount: "129.90" }]);
      } else if (request.method === "POST" && request.url === "/commandes") {
        json(201, { id: 2, status: "pending" });
      } else json(404, { message: "absent" });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    // Les connexions gardées ouvertes par le client de l'application retiendraient `close`.
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");

  /**
   * Ligne de l'arborescence (référentiel de tests) dont le nom est `name` : sa marque et le jeton de
   * sa couleur (`success`, `danger`), comparé à la couleur calculée.
   */
  async function treeRow(name: string): Promise<{ status: string; tone: string } | null> {
    return browser.execute((label) => {
      const item = Array.from(document.querySelectorAll('aside [role="treeitem"]')).find(
        (row) => row.querySelector(".row__name")?.textContent.trim() === label,
      );
      if (!item) return null;
      const mark = item.querySelector(".row__status");
      const tone = (el: Element | null): string => {
        if (!el) return "";
        const color = getComputedStyle(el).color;
        for (const token of ["success", "danger"]) {
          const probe = document.createElement("span");
          probe.style.color = `var(--color-${token})`;
          document.body.append(probe);
          const same = getComputedStyle(probe).color === color;
          probe.remove();
          if (same) return token;
        }
        return color;
      };
      return { status: mark?.textContent.trim() ?? "", tone: tone(mark) };
    }, name);
  }

  /** Ouvre le menu « ⋯ » d'une ligne de l'arborescence et choisit `action`. */
  async function rowAction(name: string, action: string): Promise<void> {
    await browser.execute((label) => {
      const row = Array.from(document.querySelectorAll('aside li[role="presentation"]')).find(
        (li) => li.querySelector(".row__name")?.textContent.trim() === label,
      );
      const more = row?.querySelector<HTMLElement>(".row__more");
      if (!more) throw new Error(`ligne « ${label} » introuvable`);
      more.click();
    }, name);
    await clickText('aside [role="menuitem"]', action);
  }

  /** Saisit `name` dans la ligne créée, nommée sur place dans l'arbre (X6), et valide. */
  async function nameIt(name: string): Promise<void> {
    await nameInPlace(name);
  }

  type Step =
    | { kind: "url"; value: string }
    | { kind: "method"; value: string }
    | { kind: "click"; value: string }
    | { kind: "addCheck"; target: string; operator: string }
    | { kind: "checks" }
    | { kind: "state" };

  /**
   * Agit dans l'onglet de la requête `name` (d'autres zones en montrent d'autres) et renvoie son
   * état : statut de la réponse, compteur des assertions, assertions et celles en échec.
   */
  function inRequest(name: string, step: Step) {
    return browser.execute(
      (label, action) => {
        const tab = Array.from(document.querySelectorAll<HTMLElement>(".request-pane")).find(
          (t) => t.querySelector<HTMLInputElement>(".editor__name input")?.value === label,
        );
        if (!tab) throw new Error(`onglet « ${label} » introuvable`);
        const input = (el: HTMLInputElement | HTMLSelectElement | null, value: string): void => {
          if (!el) throw new Error("champ introuvable");
          el.value = value;
          el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input"));
        };
        const button = (text: string): HTMLButtonElement | undefined =>
          Array.from(tab.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
            b.textContent.trim().startsWith(text),
          );
        if (action.kind === "url") input(tab.querySelector(".editor__url"), action.value);
        if (action.kind === "method") input(tab.querySelector(".editor__method"), action.value);
        if (action.kind === "click") {
          const found = button(action.value);
          if (!found) throw new Error(`bouton « ${action.value} » introuvable`);
          found.click();
        }
        // Onglet « Assertions » : les assertions de la requête et leur résultat, à côté de la
        // réponse (RA6).
        const openChecks = (): void => {
          Array.from(tab.querySelectorAll<HTMLElement>(".result__tab"))
            .find((b) => b.textContent.trim().startsWith("Assertions"))
            ?.click();
        };
        if (action.kind === "checks") openChecks();
        if (action.kind === "addCheck") {
          openChecks();
          const rows = tab.querySelectorAll(".assertions .assertion").length;
          button("+ Assertion")?.click();
          const n = String(rows + 1);
          setTimeout(() => {
            input(tab.querySelector(`[aria-label="Cible de l'assertion ${n}"]`), action.target);
            input(
              tab.querySelector(`[aria-label="Opérateur de l'assertion ${n}"]`),
              action.operator,
            );
          }, 50);
        }
        return {
          status: tab.querySelector(".result__code")?.textContent.trim() ?? "",
          verdict:
            tab.querySelector(".tab-row__count--ok, .tab-row__count--ko")?.textContent.trim() ?? "",
          failures: Array.from(
            tab.querySelectorAll<HTMLInputElement>(".assertion--ko .assertion__target"),
          ).map((f) => f.value),
          checks: Array.from(
            tab.querySelectorAll<HTMLInputElement>('.assertion input[aria-label^="Cible"]'),
          ).map((i) => i.value),
          // Rien n'est montré quand tout est enregistré : l'état est lu sur `data-save`.
          saved: tab.querySelector(".editor__state")?.getAttribute("data-save") ?? "",
        };
      },
      name,
      step,
    );
  }

  async function createRequest(name: string): Promise<void> {
    // Dossier ordinaire (vide) : « + » au survol, « Requête libre » (AM36) ; test : menu ⋯.
    const plain = await browser.execute(
      () => document.querySelector('aside button[aria-label="Ajouter dans Commandes"]') !== null,
    );
    if (plain) {
      await clickHidden('aside button[aria-label="Ajouter dans Commandes"]');
      await clickText('aside [role="menuitem"]', "Requête libre");
    } else await rowAction("Commandes", "Nouvelle requête");
    await nameIt(name);
    // Le dossier est un test dès sa première requête : elle s'ouvre dans la page du test (PT1).
    await browser.waitUntil(
      async () => (await zoneTabs()).flat().includes("Commandes") && (await shownStep()) === name,
      { timeout: 10_000, timeoutMsg: `étape « ${name} » montrée par le test attendue` },
    );
  }

  async function sendAndWait(name: string, status: string): Promise<void> {
    await inRequest(name, { kind: "click", value: "Envoyer" });
    await browser.waitUntil(
      async () => (await inRequest(name, { kind: "state" })).status.startsWith(status),
      { timeout: 15_000, timeoutMsg: `réponse ${status} attendue pour « ${name} »` },
    );
  }

  it("crée un dossier et une requête, l'envoie et accepte les assertions proposées (B1, X1, V1)", async () => {
    // La notification de l'essai précédent ne doit pas masquer les captures.
    await dismissToast();
    await browser.$(".toast").waitForExist({ reverse: true, timeout: 15_000 });
    await chooseWorkspace("E-commerce");
    // Les onglets ouverts restent dans la zone principale : le projet se déplie dans la barre.
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    // « + » n'apparaît qu'au survol ou sur le projet ouvert.
    await clickHidden('aside button[aria-label="Ajouter au projet boutique-tests"]');
    await browser.$('[role="menuitem"]*=Nouveau dossier').click();
    await nameIt("Commandes");
    await browser.waitUntil(async () => (await treeRow("Commandes")) !== null, {
      timeoutMsg: "dossier « Commandes » attendu",
    });
    expect(existsSync(path.join(project(), "Commandes"))).toBe(true);
    // 4.1-a bis (AM37) : un clic sur le dossier ouvre sa vue ; l'onglet est refermé ensuite.
    await clickHidden('aside [role="treeitem"][data-path="Commandes"]');
    await browser.$(".folder").waitForExist({ timeout: 10_000 });
    expect(await browser.$(".folder__summary").getText()).toBe("0 test");
    await screenshot(browser, "21b-vue-dossier");
    await clickHidden('button[aria-label="Fermer Commandes"]');
    await browser.$(".folder").waitForExist({ reverse: true, timeout: 10_000 });

    await createRequest("Lister les commandes");
    await inRequest("Lister les commandes", { kind: "url", value: `${url}/commandes` });
    await sendAndWait("Lister les commandes", "200");
    await inRequest("Lister les commandes", { kind: "checks" });
    await inRequest("Lister les commandes", { kind: "click", value: "Proposer des assertions" });
    await browser.waitUntil(
      async () =>
        (await inRequest("Lister les commandes", { kind: "state" })).checks.includes("status"),
      { timeoutMsg: "assertion de statut proposée attendue" },
    );
    expect((await treeRow("Lister les commandes"))?.status).toBe("✓, réussie");
  });

  it("une assertion en échec se détaille, s'ignore pour ce run et reste dans la requête (VT1, VT2)", async () => {
    await createRequest("Créer une commande");
    await inRequest("Créer une commande", { kind: "method", value: "POST" });
    await inRequest("Créer une commande", { kind: "url", value: `${url}/commandes` });
    await inRequest("Créer une commande", {
      kind: "addCheck",
      target: "headers.Location",
      operator: "exists",
    });
    await browser.waitUntil(
      async () =>
        (await inRequest("Créer une commande", { kind: "state" })).checks.includes(
          "headers.Location",
        ),
      { timeoutMsg: "assertion ajoutée attendue" },
    );
    await sendAndWait("Créer une commande", "201");
    const failed = await inRequest("Créer une commande", { kind: "state" });
    expect(failed.failures).toEqual(["headers.Location"]);
    expect(failed.verdict).toBe("✕ 1/2");
    expect((await treeRow("Créer une commande"))?.status).toBe("✕, en échec");
    await screenshot(browser, "19-verification-en-echec");

    await inRequest("Créer une commande", { kind: "click", value: "Ignorer pour ce résultat" });
    await browser.waitUntil(
      async () =>
        (await inRequest("Créer une commande", { kind: "state" })).verdict.startsWith("✓"),
      { timeoutMsg: "compteur recalculé attendu" },
    );
    expect((await treeRow("Créer une commande"))?.status).toBe("✓, réussie");
    // La vérification reste dans le fichier : elle sera de nouveau évaluée (R7).
    const file = readFileSync(path.join(project(), "Commandes", "creer-une-commande.yml"), "utf8");
    // OpenCollection écrit le nom de l'en-tête en minuscules.
    expect(file).toContain('res.headers["location"]');
  });

  it("exécute le dossier : résumé, échecs détaillés, résultat par dossier (RU1 à RU4)", async () => {
    // « Commandes » ne contient que des requêtes : c'est un test, arrêté au premier échec (lot E).
    await rowAction("Commandes", "Exécuter le test");
    const progress = browser.$(".run__progress");
    await browser.waitUntil(async () => (await progress.getText()).includes("en échec"), {
      timeout: 15_000,
      timeoutMsg: "run du dossier attendu",
    });
    // 5.2-f : le verdict en titre, l'environnement du run écrit (E9, X8).
    expect(await progress.getText()).toBe("✕ 1 en échec sur 2");
    expect(await textOf(".run .page-bar__title")).toMatch(/^Run #\d+$/);
    expect(await textOf(".run__meta")).toMatch(/^Local · \d.* · aujourd'hui \d\d:\d\d$/);
    expect(await textOf(".run__filter label:has(:checked)")).toContain("Échecs");
    const failures = await browser.$$(".run__item").map((item) => item.getText());
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("Créer une commande");
    expect(await browser.$(".run__failure .run__error").getText()).toBe(
      "headers.location — en-tête absent de la réponse",
    );
    // À droite, la dernière exécution de la ligne choisie : celle du run, sans renvoi (E9).
    await browser.waitUntil(
      async () => (await browser.$(".run__side .run__code").getText()).startsWith("201"),
      { timeoutMsg: "réponse de la ligne du run attendue" },
    );
    // La barre latérale suit le run (R4, R6) : le test n'a qu'une marque, celle de sa dernière
    // exécution, rouge en échec (PA10, ST2, 1.2-h).
    expect(await treeRow("Commandes")).toEqual({ status: "✕, en échec", tone: "danger" });
    expect((await treeRow("Créer une commande"))?.status).toBe("✕, en échec");
    await screenshot(browser, "20-run-dossier");

    await browser.$(".run__link=Ignorer pour ce run").click();
    await browser.waitUntil(async () => (await progress.getText()).includes("non jouée"), {
      timeoutMsg: "échec ignoré attendu",
    });
    expect(await treeRow("Commandes")).toEqual({ status: "✓, réussi", tone: "success" });
  });

  it("au redémarrage, les statuts et le dernier run sont relus (ST4)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.waitUntil(async () => Boolean((await treeRow("Créer une commande"))?.status), {
      timeout: 15_000,
      timeoutMsg: "statut relu attendu",
    });
    expect((await treeRow("Créer une commande"))?.status).toBe("✓, réussie");
    expect((await treeRow("Lister les commandes"))?.status).toBe("✓, réussie");
    expect((await treeRow("Commandes"))?.status).toBe("✓, réussi");
  });
});

describe("Lot A - Réponse : format, aperçu, filtre JSONPath (5.1-b bis)", () => {
  let server: Server;
  let url = "";
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");

  beforeAll(async () => {
    server = createServer((request, response) => {
      if (request.url === "/commande") {
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(
          JSON.stringify({
            id: "ord_8F2kQ",
            items: [
              { sku: "TSH-BLU-M", qty: 2 },
              { sku: "MUG-NOIR", qty: 1 },
            ],
            total: 47.82,
          }),
        );
      } else {
        response.writeHead(502, { "Content-Type": "text/html; charset=utf-8" });
        response.end(
          '<html><head><script>document.title="piégé"</script></head><body><h1>Panne</h1><img src="https://example.com/x.png" alt="Logo"><p>Réessayez.</p></body></html>',
        );
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    // Les connexions gardées ouvertes par le client de l'application retiendraient `close`.
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  /** Onglet de la requête « Lister les commandes » (premier usage), ouvert depuis la barre. */
  async function openRequest(): Promise<void> {
    await browser.execute(() => {
      const row = Array.from(
        document.querySelectorAll<HTMLElement>('aside [role="treeitem"]'),
      ).find(
        (item) => item.querySelector(".row__name")?.textContent.trim() === "Lister les commandes",
      );
      if (!row) throw new Error("requête « Lister les commandes » introuvable");
      row.click();
    });
    await browser.$(".request-pane .editor__url").waitForExist({ timeout: 10_000 });
  }

  /** Envoie la requête ouverte à `target` et attend la réponse. */
  async function sendTo(target: string, status: string): Promise<void> {
    await browser.execute((address) => {
      const input = document.querySelector<HTMLInputElement>(".request-pane .editor__url");
      if (!input) throw new Error("adresse introuvable");
      input.value = address;
      input.dispatchEvent(new Event("input"));
    }, target);
    await clickText(".request-pane button", "Envoyer");
    await browser.waitUntil(
      async () => (await browser.$(".result__code").getText()).startsWith(status),
      { timeout: 15_000, timeoutMsg: `réponse ${status} attendue` },
    );
  }

  /** Format du corps affiché, coché dans le « ⋯ » de la réponse ; le menu est refermé. */
  async function shownFormat(): Promise<string> {
    await browser.$(".received__more").click();
    const checked = browser.$('.received [role="menuitemradio"][aria-checked="true"]');
    await checked.waitForDisplayed({ timeout: 5_000 });
    const label = await checked.getText();
    await browser.keys("Escape");
    await checked.waitForExist({ reverse: true, timeout: 5_000 });
    return label;
  }

  it("met en forme le JSON, filtre en JSONPath et ajoute une assertion (F1 à F4)", async () => {
    await openRequest();
    await chooseInRow("response", "Réponse");
    await sendTo(`${url}/commande`, "200");
    await browser.waitUntil(async () => (await browser.$(".code").getText()).includes("MUG-NOIR"));
    expect(await shownFormat()).toContain("JSON");

    // E3 : le filtre s'ouvre par l'entonnoir, à droite du corps.
    await browser.$('.received__tool[aria-label="Filtrer en JSONPath"]').click();
    await browser.$(".filter__input").setValue("$.items[*].sku");
    // « $.items[*] », tapé en chemin, donne aussi deux résultats : on attend ceux de « .sku ».
    const marks = async () => browser.$$(".tok--match").map((m) => m.getText());
    await browser.waitUntil(
      async () =>
        (await browser.$(".filter__position").isExisting()) &&
        (await browser.$(".filter__position").getText()) === "1/2" &&
        (await marks()).join() === '"TSH-BLU-M","MUG-NOIR"',
      { timeoutMsg: "deux résultats attendus" },
    );
    expect(await marks()).toEqual(['"TSH-BLU-M"', '"MUG-NOIR"']);
    await screenshot(browser, "a1-reponse-filtre");

    await browser.$(".filter__input").setValue("$.items[0");
    await browser.waitUntil(async () =>
      (await browser.$(".filter [role='alert']").getText()).includes("Crochet « [ » non fermé"),
    );

    await browser.$(".filter__input").setValue("$.items[1].sku");
    await browser.waitUntil(
      async () => (await browser.$(".filter__count").getText()) === "1 résultat",
    );
    await clickText(".filter__actions button", "+ Assertion");
    const file = path.join(project(), "Commandes", "lister-les-commandes.yml");
    await browser.waitUntil(() => readFileSync(file, "utf8").includes("res.body.items[1].sku"), {
      timeout: 10_000,
      timeoutMsg: "assertion écrite dans le fichier attendue",
    });
  });

  it("montre un HTML en aperçu sans script ni image distante, puis efface la réponse (R4, R9)", async () => {
    await sendTo(`${url}/page`, "502");
    // « Aperçu » rejoint « Corps » et « En-têtes » pour une page HTML.
    await clickText(".received__bar .segments__item", "Aperçu");
    const preview = browser.$(".preview");
    await preview.waitForExist({ timeout: 10_000 });
    expect(await preview.$("h1").getText()).toBe("Panne");
    expect(await preview.getText()).toContain("[image : Logo]");
    expect(await preview.$("script").isExisting()).toBe(false);
    expect(await preview.$("img").isExisting()).toBe(false);
    expect(await browser.getTitle()).not.toBe("piégé");
    await screenshot(browser, "a2-reponse-apercu-html");

    await browser.$(".received__more").click();
    await clickText('.received [role="menuitem"]', "Effacer la réponse");
    await browser.waitUntil(async () =>
      (await browser.$(".response").getText()).includes("Envoyez la requête pour voir la réponse."),
    );
  });
});

// --- Lot D - Barre latérale (docs/plan-mvp-d-barre-laterale.md) -----------------------------

describe("Lot D - Barre latérale", () => {
  /** Valeur saisie dans le champ, événement `input` compris (le filtre réagit à la frappe). */
  async function typeFilter(value: string): Promise<void> {
    await browser.execute((text) => {
      const input = document.querySelector<HTMLInputElement>("aside .tree .tree-filter input");
      if (!input) throw new Error("filtre du référentiel introuvable");
      input.focus();
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  }

  function filterState() {
    return browser.execute(() => ({
      count: document.querySelector("aside .tree .tree-filter__count")?.textContent.trim() ?? "",
      names: Array.from(document.querySelectorAll('aside .tree [role="treeitem"] .row__name')).map(
        (n) => n.textContent.trim(),
      ),
      none: document.querySelector("aside .tree__none")?.textContent.trim() ?? "",
    }));
  }

  it("filtre le référentiel : dossiers dépliés, compte affiché, Échap efface (1.2-e)", async () => {
    await chooseWorkspace("E-commerce");
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.$("aside .tree .tree-filter input").waitForExist({ timeout: 10_000 });

    await typeFilter("créer");
    await browser.waitUntil(async () => (await filterState()).count.startsWith("1 sur"), {
      timeoutMsg: "compte du filtre attendu",
    });
    expect((await filterState()).names).toEqual(["Commandes", "Créer une commande"]);
    await screenshot(browser, "21-filtre-referentiel");

    await typeFilter("introuvable");
    await browser.waitUntil(async () => (await filterState()).none !== "", {
      timeoutMsg: "« aucun résultat » attendu",
    });
    expect((await filterState()).none).toBe("Aucune requête ne correspond.");

    await browser.keys("Escape");
    await browser.waitUntil(async () => (await filterState()).count === "", {
      timeoutMsg: "filtre effacé attendu",
    });
  });

  it("le menu « + » du projet propose ses créations avec leurs raccourcis (1.2-a ter)", async () => {
    await clickHidden('aside button[aria-label="Ajouter au projet boutique-tests"]');
    const items = await browser.$$('aside [role="menuitem"]').map((i) => i.getText());
    expect(items.some((t) => t.includes("Nouveau test") && t.includes("Ctrl+N"))).toBe(true);
    expect(items.some((t) => t.includes("Requête libre"))).toBe(true);
    expect(items.some((t) => t.includes("Nouveau dossier") && t.includes("Ctrl+Maj+N"))).toBe(true);
    expect(items.some((t) => t.includes("Nouvel environnement"))).toBe(true);
    await screenshot(browser, "22-menu-ajouter");
    await browser.keys("Escape");
  });

  it("l'endpoint liste ses réponses attendues ; un clic ouvre la réponse (3.2-a3)", async () => {
    const contract = browser.$('aside button[aria-label="Déplier le contrat Animalerie"]');
    if (await contract.isExisting()) await contract.click();
    await clickText("aside .crow__resource", "/pets");
    const operation = browser.$('aside button[aria-label="Déplier GET /pets/{petId}"]');
    await operation.waitForExist({ timeout: 10_000 });
    await operation.click();
    const rows = () =>
      browser.execute(() =>
        Array.from(document.querySelectorAll("aside .crow__example .crow__name")).map((n) =>
          n.textContent.trim(),
        ),
      );
    await browser.waitUntil(async () => (await rows()).includes("Un animal"), {
      timeoutMsg: "réponses attendues sous l'endpoint attendues",
    });
    expect(await rows()).toContain("Un animal");
    await clickText("aside .crow__example", "Un animal");
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll<HTMLInputElement>(".expected input")).some(
            (i) => i.value === "Un animal",
          ),
        ),
      { timeout: 10_000, timeoutMsg: "réponse attendue ouverte attendue" },
    );
    await screenshot(browser, "23-reponses-attendues-arborescence");
  });

  it("les cartes de projet disent leur nombre de contrats (1.1-a)", async () => {
    await chooseWorkspace("E-commerce");
    await waitForHeading(browser, "E-commerce");
    // Une carte par projet du workspace : chacune dit son nombre de contrats.
    await browser.waitUntil(
      async () => (await browser.$$("main article .card__stats")).length > 0,
      {
        timeout: 10_000,
        timeoutMsg: "cartes de projet attendues",
      },
    );
    const stats = await browser.$$("main article .card__stats").map((s) => s.getText());
    expect(stats.length).toBeGreaterThan(0);
    for (const text of stats) expect(text).toMatch(/contrats? de service/);
    await screenshot(browser, "24-cartes-contrats");
  });
});

describe("Lot B : saisie, texte et cURL", () => {
  // docs/plan-mvp-b-saisie-curl.md : 2.1-a sexies, 5.1-b ter, 5.1-b quater.
  let server: Server;
  let url = "";

  beforeAll(async () => {
    server = createServer((request, response) => {
      response.writeHead(request.method === "POST" ? 201 : 200, {
        "Content-Type": "application/json",
      });
      response.end(JSON.stringify({ id: 7, recu: request.headers["x-client"] ?? null }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    // Les connexions gardées ouvertes par le client de l'application retiendraient `close`.
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  /** Colle `text` d'un bloc dans l'entrée « Essayer une étape », comme un Ctrl+V. */
  async function paste(text: string): Promise<void> {
    await browser.execute((value) => {
      const input = document.querySelector<HTMLInputElement>("main .try__input");
      if (!input) throw new Error("entrée « Essayer une étape » introuvable");
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, text);
  }

  /** Agit dans l'onglet de la requête dont le nom est `name` et renvoie ce qu'il montre. */
  function inEditor(
    name: string,
    action:
      | { kind: "url"; value: string }
      | { kind: "click"; value: string }
      | { kind: "text"; value: string }
      | { kind: "state" },
  ) {
    return browser.execute(
      (label, step) => {
        const tab = Array.from(document.querySelectorAll<HTMLElement>(".request-pane")).find(
          (t) => t.querySelector<HTMLInputElement>(".editor__name input")?.value === label,
        );
        if (!tab) throw new Error(`onglet « ${label} » introuvable`);
        const set = (field: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
          field.value = value;
          field.dispatchEvent(new Event("input", { bubbles: true }));
        };
        if (step.kind === "url") {
          const field = tab.querySelector<HTMLInputElement>(".editor__url");
          if (field) set(field, step.value);
        } else if (step.kind === "text") {
          const field = tab.querySelector<HTMLTextAreaElement>(".pairs__textarea");
          if (field) set(field, step.value);
        } else if (step.kind === "click") {
          const button = Array.from(tab.querySelectorAll<HTMLElement>("button")).find(
            (b) =>
              b.textContent.trim().startsWith(step.value) ||
              b.getAttribute("aria-label") === step.value,
          );
          if (!button) throw new Error(`bouton « ${step.value} » introuvable`);
          button.click();
        }
        return {
          unknown: tab.querySelector(".unknown")?.textContent.replace(/\s+/g, " ").trim() ?? "",
          marked: tab.querySelector(".editor__url")?.getAttribute("data-unknown-variables") ?? "",
          tabs: Array.from(tab.querySelectorAll('[role="tab"]')).map((t) =>
            t.textContent.replace(/\s+/g, " ").trim(),
          ),
          added: Array.from(tab.querySelectorAll(".added .added__name")).map((n) =>
            n.textContent.trim(),
          ),
          text: tab.querySelector<HTMLTextAreaElement>(".pairs__textarea")?.value ?? null,
          // La dernière ligne, prête à remplir, n'est pas un en-tête (R5).
          rows: tab.querySelectorAll(".pairs__row:not(.pairs__row--ready)").length,
          curl: document.querySelector(".curl__command")?.textContent ?? "",
        };
      },
      name,
      action,
    );
  }

  let essai = "";

  it("une commande cURL collée devient une requête REST ; l'option sans équivalent est signalée (2.1-a sexies)", async () => {
    await chooseWorkspace("Tous les projets");
    // Un jeton collé ne reste pas dans le texte (le coffre n'est rempli qu'à l'envoi).
    await paste(`curl ${url}/moi -H 'Authorization: Bearer eyJ.e2e'`);
    await browser.waitUntil(
      async () =>
        (
          await browser
            .$("main .try__import")
            .getText()
            .catch(() => "")
        ).includes("{{token}}"),
      { timeoutMsg: "jeton retiré attendu" },
    );
    const headers = await browser.$("main .try__form textarea").getValue();
    expect(headers).toBe("Authorization: Bearer {{token}}");
    await browser.keys("Escape");

    const before = (await zoneTabs()).flat();
    await paste(
      `curl -X POST ${url}/orders \\\n  -H 'Content-Type: application/json' \\\n  -H 'X-Client: arnod-tests' \\\n  --data '{"sku":"TSH-BLU-M"}' --compressed`,
    );
    const note = browser.$("main .try__import");
    await note.waitForDisplayed({ timeoutMsg: "commande cURL non reconnue" });
    expect(await browser.$("main .try__input").getValue()).toBe(`${url}/orders`);
    expect(await textOf("main .try__status")).toBe("Reconnu : une commande cURL.");
    expect(await note.getText()).toContain("--compressed est ignorée");
    await screenshot(browser, "21-curl-collee");

    await clickText("main .try__form button", "Essayer");
    await browser.waitUntil(
      async () =>
        (await zoneTabs()).flat().some((t) => /^Essai \d+$/.test(t) && !before.includes(t)),
      { timeout: 15_000, timeoutMsg: "onglet de l'essai attendu" },
    );
    // L'essai envoyé est l'onglet de requête affiché (son numéro dépend des essais précédents).
    await browser.waitUntil(
      async () =>
        /^Essai \d+$/.test(
          await browser.execute(
            () =>
              document.querySelector<HTMLInputElement>(".request-pane .editor__name input")
                ?.value ?? "",
          ),
        ),
      { timeout: 15_000, timeoutMsg: "onglet de l'essai envoyé attendu" },
    );
    essai = await browser.execute(
      () =>
        document.querySelector<HTMLInputElement>(".request-pane .editor__name input")?.value ?? "",
    );
    // Le serveur a reçu les en-têtes de la commande.
    await browser.waitUntil(
      async () =>
        (
          await browser.execute(() => document.querySelector(".response")?.textContent ?? "")
        ).includes("arnod-tests"),
      { timeout: 10_000, timeoutMsg: "réponse avec l'en-tête X-Client attendue" },
    );
  });

  it("une variable inconnue est soulignée et signalée ; compteurs et en-têtes ajoutés (5.1-b ter)", async () => {
    await inEditor(essai, { kind: "url", value: `${url}/{{apiVersion}}/orders` });
    await browser.waitUntil(async () => (await inEditor(essai, { kind: "state" })).unknown !== "", {
      timeoutMsg: "variable inconnue signalée attendue",
    });
    const state = await inEditor(essai, { kind: "state" });
    expect(state.unknown).toContain("apiVersion est inconnue dans Local");
    expect(state.marked).toBe("{{apiVersion}}");
    expect(state.tabs).toContain("En-têtes 2");
    // DE7 (lot I) : un compteur en pastille, plus de point « rempli » sur l'onglet Corps.
    expect(state.tabs).toContain("Corps");

    await inEditor(essai, { kind: "click", value: "En-têtes" });
    await browser.waitUntil(
      async () => (await inEditor(essai, { kind: "state" })).added.length > 0,
      {
        timeoutMsg: "en-têtes ajoutés attendus",
      },
    );
    expect((await inEditor(essai, { kind: "state" })).added).toEqual([
      "User-Agent",
      "Accept",
      "Content-Length",
      "Host",
    ]);
    await screenshot(browser, "22-variable-inconnue");
  });

  it("les en-têtes s'éditent en texte ; « ⋯ » copie la requête en cURL (5.1-b quater)", async () => {
    await inEditor(essai, { kind: "click", value: "Éditer en texte" });
    await browser.waitUntil(async () => (await inEditor(essai, { kind: "state" })).text !== null, {
      timeoutMsg: "zone de texte attendue",
    });
    expect((await inEditor(essai, { kind: "state" })).text).toBe(
      "Content-Type: application/json\nX-Client: arnod-tests",
    );
    await inEditor(essai, {
      kind: "text",
      value:
        "Content-Type: application/json\nX-Client: arnod-tests\n# X-Debug: true\nAccept-Language: fr-FR",
    });
    await screenshot(browser, "23-en-tetes-en-texte");
    // Le même bouton revient au tableau.
    await inEditor(essai, { kind: "click", value: "Éditer en texte" });
    await browser.waitUntil(async () => (await inEditor(essai, { kind: "state" })).rows === 4, {
      timeoutMsg: "quatre lignes attendues",
    });

    await inEditor(essai, { kind: "url", value: `${url}/orders` });
    await chooseInRow("title", "Copier en cURL", essai);
    await browser.waitUntil(async () => (await inEditor(essai, { kind: "state" })).curl !== "", {
      timeoutMsg: "commande cURL attendue",
    });
    const command = (await inEditor(essai, { kind: "state" })).curl;
    expect(command).toContain(`curl -X POST '${url}/orders'`);
    expect(command).toContain("-H 'X-Client: arnod-tests'");
    expect(command).not.toContain("X-Debug");
    await browser.keys("Escape");
  });
});

// Lot C - Import Bruno (docs/plan-mvp-c-import-bruno.md).
describe("Import d'une collection Bruno (2.3-a, 2.3-f)", () => {
  const source = () => path.join(sandbox.home, "bruno", "boutique-api");
  const project = () => path.join(sandbox.home, "arnod", "Boutique API");

  function invoke(cmd: string, args: unknown): Promise<unknown> {
    return browser.execute(
      (name, payload) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => Promise<unknown> };
          }
        ).__TAURI_INTERNALS__.invoke(name, payload),
      cmd,
      args,
    );
  }

  beforeAll(() => {
    cpSync(
      path.join(
        import.meta.dirname,
        "..",
        "src-tauri",
        "core",
        "src",
        "bruno",
        "fixtures",
        "boutique",
      ),
      source(),
      {
        recursive: true,
      },
    );
  });

  it("reconnaît la collection .bru sans rien écrire (2.3-a)", async () => {
    const detected = (await invoke("import_detect", { path: source() })) as {
      format: string;
      name: string;
      counts: { requests: number };
    };
    expect(detected.format).toBe("bruno");
    expect(detected.name).toBe("Boutique API");
    expect(detected.counts.requests).toBe(6);
    expect(existsSync(project())).toBe(false);
  });

  it("crée le projet OpenCollection à côté, ouvre le rapport, les .bru restent intacts (2.3-f)", async () => {
    const before = readFileSync(path.join(source(), "Commandes", "Créer une commande.bru"), "utf8");
    // Le sélecteur natif ne se pilote pas : on appelle la commande Rust réelle.
    const done = (await invoke("import_run", {
      path: source(),
      target: { kind: "newProject", location: path.join(sandbox.home, "arnod"), workspaceId: null },
      options: { environments: [], secretsLocal: true },
    })) as { projectId: string };
    await invoke("layout_open_selection", {
      content: { kind: "importReport", projectId: done.projectId },
    });

    await browser.waitUntil(async () => await browser.$(".report__stats").isExisting(), {
      timeout: 15_000,
      timeoutMsg: "rapport d'import attendu",
    });
    expect(await textOf(".report .page-bar__title")).toBe("Rapport d'import");
    expect(await textOf(".report .page-bar__crumb")).toBe("Boutique API");
    // WebKitGTK rend le nombre et son libellé sans séparateur : on compare sans les blancs.
    const stats = await browser.$$(".report__stat").map((s) => s.getText());
    expect(stats.map((s) => s.replace(/\s/g, ""))).toContain("6requêtes");
    await screenshot(browser, "c1-rapport-import");

    expect(readFileSync(path.join(source(), "Commandes", "Créer une commande.bru"), "utf8")).toBe(
      before,
    );
    const root = readFileSync(path.join(project(), "opencollection.yml"), "utf8");
    expect(root).toContain("name: Boutique API");
    const request = readFileSync(
      path.join(project(), "Commandes", "creer-une-commande.yml"),
      "utf8",
    );
    expect(request).toContain("set-variable");
    expect(request).toContain("{{$randomUUID}}");
    expect(readFileSync(path.join(project(), "environments", "recette.yml"), "utf8")).not.toContain(
      "ne-pas-lire",
    );
  });

  it("« Accepter sans ce script » retire le script du fichier (2.3-f, AM42)", async () => {
    const file = path.join(project(), "Commandes", "creer-une-commande.yml");
    expect(readFileSync(file, "utf8")).toContain("type: tests");
    // Le rapport montre 5 éléments, puis « … N autres » : le script peut être plus loin.
    if (await browser.$(".report__more").isExisting()) await clickText(".report__more", "autre");
    await clickText(".report__item", "TESTS");
    await browser.waitUntil(async () => await browser.$(".report__actions").isExisting(), {
      timeout: 5_000,
      timeoutMsg: "actions du script attendues",
    });
    await screenshot(browser, "c1b-script-a-reprendre");
    await clickText(".report__actions button", "Accepter sans ce script");
    await browser.waitUntil(() => !readFileSync(file, "utf8").includes("type: tests"), {
      timeout: 5_000,
      timeoutMsg: "script retiré du fichier attendu",
    });
    expect(await browser.$(".report__item[aria-pressed='true'] .report__status").getText()).toBe(
      "repris",
    );
  });
});

// V4-P - Import Postman (docs/plan-v4-postman.md).
describe("Import d'une collection Postman (2.3-d)", () => {
  const dir = () => path.join(sandbox.home, "postman");
  const source = () => path.join(dir(), "boutique.postman_collection.json");
  const project = () => path.join(sandbox.home, "arnod", "Boutique");

  function invoke(cmd: string, args: unknown): Promise<unknown> {
    return browser.execute(
      (name, payload) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => Promise<unknown> };
          }
        ).__TAURI_INTERNALS__.invoke(name, payload),
      cmd,
      args,
    );
  }

  beforeAll(() => {
    cpSync(
      path.join(import.meta.dirname, "..", "src-tauri", "core", "src", "postman", "fixtures"),
      dir(),
      { recursive: true },
    );
  });

  it("reconnaît la collection et son environnement, crée le projet et ouvre le rapport", async () => {
    const detected = (await invoke("import_detect", { path: source() })) as {
      format: string;
      environments: unknown[];
    };
    expect(detected.format).toBe("postman");
    expect(detected.environments).toHaveLength(1);
    const before = readFileSync(source(), "utf8");
    const done = (await invoke("import_run", {
      path: source(),
      target: { kind: "newProject", location: path.join(sandbox.home, "arnod"), workspaceId: null },
      options: { environments: [], secretsLocal: true },
    })) as { projectId: string };
    await invoke("layout_open_selection", {
      content: { kind: "importReport", projectId: done.projectId },
    });
    await browser.waitUntil(async () => (await textOf(".report .page-bar__crumb")) === "Boutique", {
      timeout: 15_000,
      timeoutMsg: "rapport d'import Postman attendu",
    });
    expect(await textOf(".report__main h3")).toContain("À vérifier");
    await clickText(".report__item", "Lister les commandes");
    await browser.waitUntil(async () => await browser.$(".report__actions").isExisting(), {
      timeout: 5_000,
      timeoutMsg: "« Marquer comme vérifié » attendu",
    });
    await screenshot(browser, "pm1-rapport-postman");

    const file = path.join(project(), "Commandes", "lister-les-commandes.yml");
    const request = readFileSync(file, "utf8");
    expect(request).toContain("type: tests");
    await clickText(".report__actions button", "Marquer comme vérifié");
    await browser.waitUntil(
      async () =>
        (await browser.$(".report__item[aria-pressed='true'] .report__status").getText()) ===
        "vérifié",
      { timeout: 5_000, timeoutMsg: "élément vérifié attendu" },
    );
    expect(readFileSync(file, "utf8")).toBe(request);
    expect(readFileSync(source(), "utf8")).toBe(before);
    expect(readFileSync(path.join(project(), "environments", "recette.yml"), "utf8")).not.toContain(
      "secret-de-test",
    );
  });
});

// ---------------------------------------------------------------------------
// Lot E : tests et étapes (docs/plan-mvp-e-tests-etapes.md)
// ---------------------------------------------------------------------------

describe("Lot E - tests et étapes", () => {
  let server: Server;
  let url = "";
  let deleted = 0;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const json = (status: number, body: unknown): void => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(body));
      };
      if (request.method === "POST" && request.url === "/clients") {
        json(201, { id: "cus_7", name: "Léa" });
      } else if (request.method === "GET" && request.url === "/clients/cus_7") {
        json(200, { id: "cus_7", name: "Léa" });
      } else if (request.method === "DELETE" && request.url === "/clients/cus_7") {
        deleted += 1;
        response.writeHead(204);
        response.end();
      } else json(404, { message: "absent" });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    // Les connexions gardées ouvertes par le client de l'application retiendraient `close`.
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");

  /** Fichier OpenCollection d'une étape du test « Créer puis lire ». */
  function writeStep(file: string, name: string, seq: number, body: string): void {
    writeFileSync(
      path.join(project(), "Créer puis lire", file),
      `info:\n  name: ${name}\n  type: http\n  seq: ${String(seq)}\n${body}`,
    );
  }

  /** Étapes de l'onglet du test : numéro, nom et dernier résultat. */
  function steps() {
    return browser.execute(() =>
      Array.from(document.querySelectorAll(".test .step")).map((step) => ({
        number: step.querySelector(".step__number")?.textContent.trim() ?? "",
        name: step.querySelector(".step__name")?.textContent.trim() ?? "",
        mark: step.querySelector(".step__mark")?.textContent.trim() ?? "",
      })),
    );
  }

  it("un test de trois étapes passe la valeur extraite de l'étape 1 à l'étape 3 (4.2-a, R2, R3)", async () => {
    // Les trois étapes sont écrites sur disque, comme par Git ou un import de Bruno.
    mkdirSync(path.join(project(), "Créer puis lire"), { recursive: true });
    writeStep(
      "creer.yml",
      "Créer le client",
      1,
      `http:\n  method: POST\n  url: ${url}/clients\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: "201"\n  actions:\n    - type: set-variable\n      phase: after-response\n      selector:\n        expression: res.body.id\n        method: jsonq\n      variable:\n        name: client.id\n        scope: runtime\n`,
    );
    writeStep(
      "lire.yml",
      "Lire le client",
      2,
      `http:\n  method: GET\n  url: ${url}/clients/{{client.id}}\nruntime:\n  assertions:\n    - expression: res.body.name\n      operator: eq\n      value: Léa\n`,
    );
    writeStep(
      "supprimer.yml",
      "Supprimer le client",
      3,
      `http:\n  method: DELETE\n  url: ${url}/clients/{{client.id}}\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: "204"\n`,
    );
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await clickText('aside [role="treeitem"]', "Créer puis lire");
    await browser.$(".test").waitForDisplayed({ timeout: 10_000 });
    expect((await steps()).map((s) => `${s.number} ${s.name}`)).toEqual([
      "1 Créer le client",
      "2 Lire le client",
      "3 Supprimer le client",
    ]);

    // T10 : le run s'affiche dans l'onglet du test, la dernière exécution en un lien.
    await clickText(".test button", "Exécuter le test");
    const last = browser.$(".test__last");
    await browser.waitUntil(async () => (await last.getText()).startsWith("✓ Réussi"), {
      timeout: 15_000,
      timeoutMsg: "test réussi attendu",
    });
    // L'étape 3 a reçu l'identifiant extrait de la réponse de l'étape 1.
    expect(deleted).toBe(1);
    await browser.waitUntil(async () => (await steps()).every((s) => s.mark.startsWith("✓")), {
      timeoutMsg: "résultats des étapes attendus",
    });
    await screenshot(browser, "21-test-reussi");
  });

  it("une étape en échec arrête le test : les suivantes ne sont pas jouées (R3, R4)", async () => {
    writeStep(
      "lire.yml",
      "Lire le client",
      2,
      `http:\n  method: GET\n  url: ${url}/clients/{{client.id}}\nruntime:\n  assertions:\n    - expression: res.body.name\n      operator: eq\n      value: Hugo\n`,
    );
    await clickText(".test button", "Exécuter le test");
    const last = browser.$(".test__last");
    await browser.waitUntil(async () => (await last.getText()).includes("En échec"), {
      timeout: 15_000,
      timeoutMsg: "test en échec attendu",
    });
    expect(await last.getText()).toMatch(/^✕ En échec à l'étape 2 /);
    expect(deleted).toBe(1);
    // Le lien de la dernière exécution ouvre le run (E9).
    await last.click();
    await browser.$(".run__progress").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$(".run__progress").getText()).toBe("✕ 1 en échec sur 3");
    await clickText(".run__filter label", "Tous");
    const statuses = await browser.execute(() =>
      Array.from(document.querySelectorAll(".run__item .run__status")).map((s) =>
        s.textContent.trim(),
      ),
    );
    expect(statuses).toEqual(["Réussie", "Échec", "Non jouée"]);
    await screenshot(browser, "22-test-arrete");
  });

  it("une étape s'ouvre à côté de la liste ; « Variables » montre l'extraction et sa dernière valeur (4.2-a, 4.2-b bis)", async () => {
    await clickText('aside [role="treeitem"]', "Créer le client");
    await browser.$(".request-pane").waitForDisplayed();
    // Une seule page (PT1, PT2) : la liste des étapes reste à gauche, celle-ci est marquée.
    expect((await steps()).map((s) => s.name)).toEqual([
      "Créer le client",
      "Lire le client",
      "Supprimer le client",
    ]);
    expect(await shownStep()).toBe("Créer le client");
    await clickText(".request-pane .editor__line button", "Envoyer");
    await browser.waitUntil(
      async () => (await browser.$(".result__code").getText()).startsWith("201"),
      { timeout: 15_000, timeoutMsg: "réponse 201 attendue" },
    );
    await chooseInRow("response", "Variables");
    const row = await browser.execute(() => ({
      name: document.querySelector<HTMLInputElement>(".vars__name")?.value ?? "",
      value: document.querySelector(".vars__value")?.textContent.trim() ?? "",
    }));
    expect(row).toEqual({ name: "client.id", value: "cus_7" });
    await screenshot(browser, "23-variables");
  });

  it("« Nouveau test » crée le dossier et son étape 1, curseur dans l'adresse (4.1-b)", async () => {
    await clickHidden(
      'aside button[aria-label="Ajouter au référentiel de tests de boutique-tests"]',
    );
    await clickText('aside [role="menuitem"]', "Nouveau test");
    await browser.waitUntil(() => existsSync(path.join(project(), "Nouveau test", "etape-1.yml")), {
      timeoutMsg: "étape 1 du nouveau test attendue",
    });
    // X6 : le test se nomme sur place ; Entrée garde le nom proposé et ouvre l'étape 1.
    await browser.$("aside .row__input").waitForDisplayed();
    await browser.keys("Enter");
    // L'étape s'ouvre après la création : le curseur arrive dans l'adresse une fois l'éditeur monté.
    await browser.waitUntil(
      () =>
        browser.execute(() => document.activeElement?.classList.contains("editor__url") ?? false),
      { timeout: 10_000, timeoutMsg: "curseur dans l'adresse attendu" },
    );
    expect(
      await browser.execute(() => document.activeElement?.classList.contains("editor__url")),
    ).toBe(true);
    await screenshot(browser, "24-nouveau-test");
  });

  it("la liste des valeurs dynamiques s'ouvre à la frappe de {{$ et insère la valeur choisie (5.1-h)", async () => {
    // Le curseur est resté dans l'adresse de l'étape 1 (4.1-b) : on tape à la suite.
    const value = () =>
      browser.execute(() => (document.activeElement as HTMLInputElement | null)?.value ?? "");
    // Deux « { » envoyés d'un coup se fondent en un sous WebKitGTK : une touche par appel.
    for (const key of ["End", "{", "{", "$", "r", "a", "n", "d"]) await browser.keys([key]);
    await browser.waitUntil(() => browser.$(".dynamic-values").isExisting(), {
      timeoutMsg: "liste des valeurs dynamiques attendue",
    });
    const wrapped = await browser.execute(() =>
      [...document.querySelectorAll(".dynamic-values__name")]
        .filter((name) => {
          const line = Number.parseFloat(getComputedStyle(name).lineHeight);
          return name.getBoundingClientRect().height > 1.5 * line;
        })
        .map((name) => name.textContent),
    );
    expect(wrapped).toEqual([]);
    await screenshot(browser, "25-valeurs-dynamiques");
    await browser.keys(["ArrowDown", "Enter"]);
    await browser.waitUntil(async () => (await value()).endsWith("{{$randomInt}}"), {
      timeoutMsg: "valeur dynamique insérée attendue",
    });
    expect(await browser.$(".dynamic-values").isExisting()).toBe(false);
  });

  it("une étiquette du projet est proposée avec son nombre de requêtes (4.9-a)", async () => {
    const file = (name: string) => path.join(project(), "Créer puis lire", name);
    /** Ouvre une requête de la barre latérale et attend son éditeur. */
    const open = async (name: string): Promise<void> => {
      await clickText('aside [role="treeitem"]', name);
      await browser.waitUntil(
        () =>
          browser.execute(
            (n) =>
              Array.from(
                document.querySelectorAll<HTMLInputElement>(".request-pane .editor__name input"),
              ).some((input) => input.value === n),
            name,
          ),
        { timeoutMsg: `éditeur de « ${name} » attendu` },
      );
    };
    await open("Lire le client");
    await chooseInRow("title", "Étiquettes…");
    await browser.keys([..."parcours".split(""), "Enter"]);
    await browser.waitUntil(() => readFileSync(file("lire.yml"), "utf8").includes("parcours"), {
      timeoutMsg: "étiquette enregistrée attendue",
    });
    await open("Supprimer le client");
    await chooseInRow("title", "Étiquettes…");
    await browser.keys("par".split(""));
    await browser.waitUntil(
      async () =>
        (await browser.$(".tag-list").isExisting()) &&
        (await browser.$(".tag-list").getText()).includes("parcours"),
      { timeoutMsg: "étiquette du projet proposée attendue" },
    );
    await screenshot(browser, "26-etiquettes");
    await browser.keys(["Enter"]);
    await browser.waitUntil(
      () => readFileSync(file("supprimer.yml"), "utf8").includes("parcours"),
      { timeoutMsg: "étiquette proposée ajoutée attendue" },
    );
    expect(readFileSync(file("supprimer.yml"), "utf8")).toContain("parcours");
  });
});

describe("Lot H - Réseau et authentification", () => {
  let server: Server;
  let url = "";
  /** Dernier en-tête Cookie reçu par le serveur. */
  let received: string | null = null;

  beforeAll(async () => {
    server = createServer((request, response) => {
      if (request.url === "/login") {
        response.writeHead(200, {
          "Content-Type": "application/json",
          "Set-Cookie": "session=lot-h-1234; Path=/; HttpOnly; Max-Age=1800",
        });
        response.end('{"ok":true}');
      } else {
        // Garde le cookie reçu : la requête suivante doit l'avoir.
        received = request.headers.cookie ?? null;
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ cookie: received }));
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    // Les connexions gardées ouvertes par le client de l'application retiendraient `close`.
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  /** Ouvre « Lister les commandes » et l'envoie à `target`. */
  async function sendTo(target: string): Promise<void> {
    await browser.execute(() => {
      const row = Array.from(
        document.querySelectorAll<HTMLElement>('aside [role="treeitem"]'),
      ).find(
        (item) => item.querySelector(".row__name")?.textContent.trim() === "Lister les commandes",
      );
      if (!row) throw new Error("requête « Lister les commandes » introuvable");
      row.click();
    });
    await browser.$(".request-pane .editor__url").waitForExist({ timeout: 10_000 });
    await browser.execute((address) => {
      const input = document.querySelector<HTMLInputElement>(".request-pane .editor__url");
      if (!input) throw new Error("adresse introuvable");
      input.value = address;
      input.dispatchEvent(new Event("input"));
    }, target);
    await clickText(".request-pane button", "Envoyer");
  }

  it("Ctrl+, ouvre les préférences : proxy et autorités du poste (1.6-e)", async () => {
    await browser.execute(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: ",", ctrlKey: true }));
    });
    const dialog = browser.$("dialog[open]");
    await dialog.waitForExist({ timeout: 10_000 });
    await browser.waitUntil(async () => (await dialog.getText()).includes("Autorités racines"), {
      timeoutMsg: "section Certificats attendue",
    });
    expect(await dialog.getText()).toContain("Celui du système");
    await screenshot(browser, "h1-preferences-reseau");
    await browser.keys("Escape");
    await browser.$("dialog[open]").waitForExist({ reverse: true, timeout: 5_000 });
  });

  it("un serveur injoignable est expliqué : la requête n'est pas partie (5.1-i)", async () => {
    await sendTo("http://127.0.0.1:1/commandes");
    const panel = browser.$(".net-failure");
    await panel.waitForExist({ timeout: 30_000 });
    const text = await panel.getText();
    expect(text).toContain("127.0.0.1:1");
    expect(text).toContain("La requête n'est pas partie");
    expect(text).not.toContain("Ignorer");
    await screenshot(browser, "h2-echec-reseau");
  });

  it("un cookie reçu est gardé pour l'environnement et renvoyé (3.4-g)", async () => {
    await sendTo(`${url}/login`);
    await browser.waitUntil(
      async () => (await browser.$(".result__code").getText()).startsWith("200"),
      { timeout: 15_000, timeoutMsg: "réponse 200 attendue" },
    );
    await sendTo(`${url}/moi`);
    await browser.waitUntil(() => received === "session=lot-h-1234", {
      timeout: 15_000,
      timeoutMsg: "le cookie gardé doit repartir",
    });
    // HttpOnly : sa valeur reste masquée dans la réponse affichée.
    await chooseInRow("response", "Réponse");
    await browser.waitUntil(
      async () => {
        const code = browser.$(".code");
        return (await code.isExisting()) && (await code.getText()).includes("session=••••");
      },
      {
        timeout: 10_000,
        timeoutMsg: "valeur du cookie masquée attendue",
      },
    );
    await clickText(".request-pane .editor__tab", "En-têtes");
    const cookies = browser.$('[aria-label="Cookies gardés de 127.0.0.1"]');
    await cookies.waitForExist({ timeout: 10_000 });
    expect(await cookies.getText()).toContain("GET /login");
    await screenshot(browser, "h4-cookies");
    await clickText(".cookies button", "Vider");
    await cookies.waitForExist({ reverse: true, timeout: 10_000 });
  });

  it("les réglages du projet règlent OAuth 2 et disent qui l'hérite (3.4-a)", async () => {
    await clickHidden(`aside button[aria-label="Plus d'actions sur boutique-tests"]`);
    await clickText('[role="menuitem"]', "Réglages du projet…");
    // Le texte est lu dans le DOM : WebKitGTK ne rend pas toute la fenêtre visible d'un coup.
    const settingsText = () =>
      browser.execute(() => document.querySelector("dialog[open]")?.textContent ?? "");
    await browser.waitUntil(async () => (await settingsText()).includes("Qui l'utilise"), {
      timeout: 10_000,
      timeoutMsg: "réglages du projet attendus",
    });
    const choose = (type: string) =>
      browser.execute((value) => {
        const select = document.querySelector<HTMLSelectElement>("dialog[open] select");
        if (!select) throw new Error("type introuvable");
        const before = select.value;
        select.value = value;
        select.dispatchEvent(new Event("change"));
        return before;
      }, type);
    const previous = await choose("oauth2");
    await browser.$("dialog[open] .oauth2").waitForExist({ timeout: 5_000 });
    expect(await settingsText()).toContain("URL du jeton");
    await screenshot(browser, "h3-reglages-projet");
    // ER2 : les réglages s'enregistrent seuls ; le type d'origine est remis avant de fermer,
    // pour que les tests suivants n'héritent pas d'un OAuth 2 vide.
    await choose(previous);
    await clickText("dialog[open] button", "Fermer");
    await browser.$("dialog[open]").waitForExist({ reverse: true, timeout: 10_000 });
  });
});

describe("Lot F - onglets et clavier", () => {
  /** Requêtes libres écrites pour remplir la barre d'onglets : nom et fichier. */
  const extra = Array.from({ length: 6 }, (_, index) => ({
    name: `Onglet en trop ${String(index + 1)}`,
    file: `onglet-en-trop-${String(index + 1)}.yml`,
  }));
  const extraPath = (file: string) => path.join(sandbox.home, "arnod", "boutique-tests", file);

  afterAll(() => {
    for (const { file } of extra) rmSync(extraPath(file), { force: true });
  });

  /** Onglets de la zone active : nom et aperçu (titre en italique). */
  async function activeZoneTabs(): Promise<{ name: string; preview: boolean }[]> {
    return browser.execute(() =>
      Array.from(document.querySelectorAll(".zone__tab:not(.zone__tab--hidden)")).map((tab) => ({
        name: tab.querySelector(".zone__name")?.textContent.trim() ?? "",
        preview: tab.classList.contains("zone__tab--preview"),
      })),
    );
  }

  async function waitForTabs(expected: { name: string; preview: boolean }[]): Promise<void> {
    const norm = (tabs: { name: string; preview: boolean }[]) =>
      JSON.stringify(
        tabs.map((t) => ({
          name: t.name.normalize("NFC").replace(/\s+/g, " "),
          preview: t.preview,
        })),
      );
    let last: unknown = null;
    try {
      await browser.waitUntil(
        async () => {
          const tabs = await activeZoneTabs();
          last = tabs;
          return norm(tabs) === norm(expected);
        },
        { timeout: 10_000 },
      );
    } catch (error) {
      console.error("activeZoneTabs", JSON.stringify(last), String(error));
      // Diagnostic : tous les onglets du DOM (cachés compris) et les zones enregistrées.
      const dom = await browser.execute(() =>
        Array.from(document.querySelectorAll(".zone__tab")).map(
          (tab) => `${tab.className}:${tab.querySelector(".zone__name")?.textContent ?? ""}`,
        ),
      );
      const saved = readWindows(sandbox).windows.map((w) =>
        w.layout ? zonesOf(w.layout.root).map((z) => z.tabs) : w.kind,
      );
      throw new Error(
        `onglets ${JSON.stringify(expected)} attendus, lus ${JSON.stringify(last)} ; DOM ${JSON.stringify(dom)} ; windows.json ${JSON.stringify(saved)}`,
      );
    }
  }

  /** Raccourci émis dans la WebView, par le code de la touche (AZERTY compris). */
  async function shortcut(code: string, type = "keydown", shift = false): Promise<void> {
    await browser.execute(
      (keyCode, eventType, withShift) => {
        const key = keyCode === "Tab" ? "Tab" : keyCode === "ControlLeft" ? "Control" : keyCode;
        window.dispatchEvent(
          new KeyboardEvent(eventType, {
            code: keyCode,
            key,
            ctrlKey: eventType === "keydown",
            shiftKey: withShift,
            bubbles: true,
          }),
        );
      },
      code,
      type,
      shift,
    );
  }

  async function dblclickRow(name: string): Promise<void> {
    await browser.execute((label) => {
      const row = Array.from(
        document.querySelectorAll<HTMLElement>('aside [role="treeitem"]'),
      ).find((r) => r.textContent.includes(label));
      if (!row) throw new Error(`« ${label} » introuvable`);
      row.click();
      row.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    }, name);
  }

  it("ferme tout, puis un simple clic ouvre en aperçu, remplacé au suivant (1.3-a, 1.3-b)", async () => {
    if ((await activeZoneTabs()).length > 0) {
      await browser.execute(() => {
        document
          .querySelector('.zone__tab-button[aria-selected="true"]')
          ?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
      });
      await browser.$('[role="menu"]').waitForDisplayed();
      await clickText('[role="menuitem"]', "Fermer tout");
    }
    await waitForTabs([]);

    await clickText('aside [role="treeitem"]', "Créer le client");
    await waitForTabs([{ name: "Créer puis lire", preview: true }]);
    // Une autre étape du même test s'ouvre dans la même page (PT1).
    await clickText('aside [role="treeitem"]', "Lire le client");
    await browser.waitUntil(async () => (await shownStep()) === "Lire le client", {
      timeoutMsg: "étape « Lire le client » montrée attendue",
    });
    await waitForTabs([{ name: "Créer puis lire", preview: true }]);
    await clickText('aside [role="treeitem"]', "Nouveau test");
    await waitForTabs([{ name: "Nouveau test", preview: true }]);
    await dblclickRow("Supprimer le client");
    await waitForTabs([{ name: "Créer puis lire", preview: false }]);
    await clickText('aside [role="treeitem"]', "Nouveau test");
    await waitForTabs([
      { name: "Créer puis lire", preview: false },
      { name: "Nouveau test", preview: true },
    ]);
    expect(await activeZoneTabs()).toHaveLength(2);
    await screenshot(browser, "25-onglet-apercu");
  });

  it("« +N » liste les onglets en trop et ferme les autres (1.3-b)", async () => {
    // Des requêtes libres, chacune dans son onglet : les étapes d'un test partagent le sien.
    for (const { name, file } of extra)
      writeFileSync(
        extraPath(file),
        `info:\n  name: ${name}\n  type: http\nhttp:\n  method: GET\n  url: http://localhost/onglets\n`,
      );
    for (const { name } of extra) {
      await browser.waitUntil(
        () =>
          browser.execute(
            (label) =>
              Array.from(document.querySelectorAll('aside [role="treeitem"]')).some((row) =>
                row.textContent.includes(label),
              ),
            name,
          ),
        { timeout: 10_000, timeoutMsg: `« ${name} » attendue dans l'arborescence` },
      );
      if (await browser.$(".zone__more").isExisting()) break;
      await dblclickRow(name);
    }
    const more = browser.$(".zone__more");
    await more.waitForExist({ timeout: 10_000, timeoutMsg: "bouton « +N » attendu" });
    await more.click();
    const menu = browser.$('[role="menu"][aria-label^="Autres onglets"]');
    await menu.waitForDisplayed();
    expect(await menu.getText()).toContain("Fermer les autres onglets");
    await screenshot(browser, "26-onglets-en-trop");

    await clickText('[role="menuitem"]', "Fermer les autres onglets");
    await browser.waitUntil(async () => (await activeZoneTabs()).length === 1, {
      timeoutMsg: "un seul onglet attendu",
    });
    expect(await browser.$(".zone__more").isExisting()).toBe(false);
  });

  it("Ctrl+Tab passe à l'onglet utilisé juste avant (1.3-c)", async () => {
    const [first] = (await activeZoneTabs()).map((t) => t.name);
    await dblclickRow(first === "Créer puis lire" ? "Nouveau test" : "Lire le client");
    await browser.waitUntil(async () => (await activeZoneTabs()).length === 2);

    await shortcut("Tab");
    const list = browser.$(".zone__switcher");
    await list.waitForDisplayed();
    expect(await textOf('.zone__switcher [aria-selected="true"]')).toContain(first ?? "");
    await screenshot(browser, "27-ctrl-tab");
    await shortcut("ControlLeft", "keyup");
    await browser.waitUntil(async () => !(await list.isExisting()));
    expect(await textOf('.zone__tab-button[aria-selected="true"]')).toContain(first ?? "");
  });

  it("Ctrl+J met la réponse dessous, Ctrl+\\ masque la barre latérale (1.4-j)", async () => {
    await dblclickRow("Lire le client");
    await browser.$(".request-pane").waitForDisplayed();
    const below = () => browser.$(".editor--stacked").isExisting();
    const before = await below();
    await shortcut("KeyJ");
    await browser.waitUntil(async () => (await below()) !== before, {
      timeoutMsg: "place de la réponse changée attendue",
    });

    await shortcut("Backslash");
    await browser.waitUntil(async () => !(await browser.$("aside").isExisting()), {
      timeoutMsg: "barre latérale masquée attendue",
    });
    await browser.waitUntil(() => readWindows(sandbox).windows[0]?.sidebarHidden === true);
    expect(readWindows(sandbox).windows[0]?.sidebarHidden).toBe(true);
    await screenshot(browser, "28-clavier");

    // Gardé par la fenêtre : rouvert après un redémarrage, masqué.
    await restart();
    await browser.$('[aria-label="Afficher la barre latérale"]').waitForDisplayed();
    await browser.$('[aria-label="Afficher la barre latérale"]').click();
    await browser.$("aside").waitForDisplayed();
    expect(readWindows(sandbox).windows[0]?.sidebarHidden).toBe(false);
    await shortcut("KeyJ");
    await browser.waitUntil(async () => (await below()) === before);
  });
});

describe("Lot I - Fichiers modifiés hors d'Arnod (4.1-e)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const file = () => path.join(project(), "surveille.yml");

  /** Écrit la requête comme un éditeur ou un `git pull`, application lancée. */
  function writeOutside(url: string): void {
    writeFileSync(
      file(),
      `info:\n  name: Fichier surveillé\n  type: http\nhttp:\n  method: GET\n  url: ${url}\n`,
    );
  }

  /** Adresse de l'onglet de la requête surveillée, s'il est affiché. */
  function shownUrl(): Promise<string> {
    return browser.execute(() => {
      const fields = Array.from(document.querySelectorAll<HTMLInputElement>(".editor__url"));
      return fields.find((f) => f.offsetParent !== null)?.value ?? "";
    });
  }

  it("une requête ajoutée sur disque apparaît, puis son onglet suit le fichier (R3)", async () => {
    writeOutside("http://localhost/v1");
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll('aside [role="treeitem"]')).some((i) =>
            i.textContent.includes("Fichier surveillé"),
          ),
        ),
      { timeout: 10_000, timeoutMsg: "requête ajoutée hors d'Arnod attendue dans l'arborescence" },
    );
    await clickText('aside [role="treeitem"]', "Fichier surveillé");
    await browser.waitUntil(async () => (await shownUrl()) === "http://localhost/v1", {
      timeoutMsg: "onglet de la requête attendu",
    });

    writeOutside("http://localhost/v2");
    await browser.waitUntil(async () => (await shownUrl()) === "http://localhost/v2", {
      timeout: 10_000,
      timeoutMsg: "onglet relu après la modification sur disque attendu",
    });
    expect(await shownUrl()).toBe("http://localhost/v2");
    await screenshot(browser, "25-recharge-depuis-le-disque");
  });

  it("un brouillon en conflit n'est pas écrasé et se règle élément par élément (R9 à R11)", async () => {
    await browser.execute(() => {
      const field = Array.from(document.querySelectorAll<HTMLInputElement>(".editor__url")).find(
        (f) => f.offsetParent !== null,
      );
      if (!field) throw new Error("adresse introuvable");
      field.value = "http://localhost/brouillon";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // Écrit avant l'enregistrement automatique (600 ms) : le brouillon est en conflit.
    writeOutside("http://localhost/v3");
    await browser.$(".conflict").waitForDisplayed({ timeout: 10_000 });
    expect(readFileSync(file(), "utf8")).toContain("http://localhost/v3");
    await screenshot(browser, "26-conflit");

    await clickText(".conflict__actions button", "Tout garder de mon brouillon");
    await clickText(".conflict__actions button", "Appliquer et enregistrer");
    await browser.waitUntil(
      () => readFileSync(file(), "utf8").includes("http://localhost/brouillon"),
      { timeout: 10_000, timeoutMsg: "brouillon écrit une seule fois après le choix" },
    );
    expect(await browser.$(".conflict").isExisting()).toBe(false);
  });

  it("une requête supprimée sur disque ferme son onglet (R4)", async () => {
    rmSync(file());
    await browser.waitUntil(async () => (await shownUrl()) !== "http://localhost/brouillon", {
      timeout: 10_000,
      timeoutMsg: "onglet fermé attendu",
    });
    expect(
      await browser.execute(() =>
        Array.from(document.querySelectorAll(".zone__tab-button")).some((t) =>
          t.textContent.includes("Fichier surveillé"),
        ),
      ),
    ).toBe(false);
  });
});

describe("Lot J - Copier et déplacer (4.1-f, 4.1-g)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");

  function step(name: string, method: string, seq: number): string {
    return `info:\n  name: ${name}\n  type: http\n  seq: ${String(seq)}\nhttp:\n  method: ${method}\n  url: http://localhost/orders\n`;
  }

  async function inTree(name: string): Promise<boolean> {
    return browser.execute(
      (n) =>
        Array.from(document.querySelectorAll('aside [role="treeitem"]')).some((i) =>
          i.textContent.includes(n),
        ),
      name,
    );
  }

  it("une requête se déplace à une place d'un test, les étapes suivantes reculent (4.1-g)", async () => {
    const test = path.join(project(), "Parcours J");
    mkdirSync(test, { recursive: true });
    writeFileSync(path.join(test, "creer.yml"), step("Créer la commande J", "POST", 1));
    writeFileSync(path.join(test, "relire.yml"), step("Relire la commande J", "GET", 2));
    writeFileSync(path.join(project(), "sans-coupon.yml"), step("Sans coupon", "POST", 1));
    await browser.waitUntil(() => inTree("Sans coupon"), {
      timeout: 10_000,
      timeoutMsg: "requêtes écrites sur disque attendues dans l'arborescence",
    });
    await clickHidden('aside button[aria-label="Actions pour Sans coupon"]');
    await clickText('[role="menuitem"]', "Copier ou déplacer…");
    await browser.$(".copy-move").waitForDisplayed({ timeoutMsg: "dialogue attendu" });
    await browser.execute(() => {
      const field = document.querySelector<HTMLInputElement>(".copy-move__search");
      if (!field) throw new Error("recherche introuvable");
      field.value = "Parcours";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await browser.waitUntil(
      () => browser.execute(() => document.querySelector(".copy-move__place select") !== null),
      { timeoutMsg: "choix de la place dans le test attendu" },
    );
    await browser.execute(() => {
      const select = document.querySelector<HTMLSelectElement>(".copy-move__place select");
      if (!select) throw new Error("place introuvable");
      select.value = "1";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          (document.querySelector(".copy-move__changes")?.textContent ?? "").includes(
            "Devient l'étape 2",
          ),
        ),
      { timeoutMsg: "« Ce qui change » attendu" },
    );
    await screenshot(browser, "31-copier-deplacer");
    await clickText("dialog[open] button", "Déplacer");
    const moved = path.join(test, "sans-coupon.yml");
    await browser.waitUntil(() => existsSync(moved), { timeoutMsg: "étape déplacée attendue" });
    expect(readFileSync(moved, "utf8")).toContain("seq: 2");
    expect(readFileSync(path.join(test, "relire.yml"), "utf8")).toContain("seq: 3");
    expect(existsSync(path.join(project(), "sans-coupon.yml"))).toBe(false);

    // « Annuler » de la notification remet tout.
    await browser.waitUntil(async () => (await toastText(browser)).includes("déplacée"), {
      timeoutMsg: "notification du déplacement attendue",
    });
    await clickText(".toast button", "Annuler");
    await browser.waitUntil(() => existsSync(path.join(project(), "sans-coupon.yml")), {
      timeoutMsg: "requête remise à sa place attendue",
    });
    expect(existsSync(moved)).toBe(false);
    expect(readFileSync(path.join(test, "relire.yml"), "utf8")).toContain("seq: 2");
  });
});

describe("Créer en glissant - Ajouter un endpoint à un test (3.2-c à 3.2-c ter, 4.2-a bis)", () => {
  const TAG = "contract:contracts/commandes-j.yaml#POST /orders";
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  /** L'endpoint, rangé sous son contrat : ce parcours n'y touche jamais (R1). */
  const endpoint = () => path.join(project(), "API Commandes J", "commande-simple.yml");
  const endpointText = `info:\n  name: Commande simple J\n  type: http\n  tags:\n    - "${TAG}"\nhttp:\n  method: POST\n  url: http://localhost/orders\n`;
  /** Test créé depuis l'endpoint, dans le dossier proposé par le cœur. */
  const created = () =>
    (readdirSync(project(), { recursive: true }) as string[]).find(
      (file) => path.basename(file) === "POST orders",
    );
  const copyIn = (test: string) => path.join(project(), test, "commande-simple-j.yml");
  /** Entrées du sous-menu seulement : le texte de l'entrée qui l'ouvre contient les leurs. */
  const SUBMENU = '.menu__list--sub [role="menuitem"]';

  beforeAll(() => {
    // Écrits hors d'Arnod : un contrat et son endpoint, puis neuf tests ; le menu en montre huit
    // au plus, « Autre test… » cherche parmi tous.
    const write = (file: string, text: string): void => {
      mkdirSync(path.dirname(path.join(project(), file)), { recursive: true });
      writeFileSync(path.join(project(), file), text);
    };
    write(
      "contracts/commandes-j.yaml",
      'openapi: 3.0.3\ninfo:\n  title: API Commandes J\n  version: 2.4.0\npaths:\n  /orders:\n    post:\n      responses:\n        "201": { description: créée }\n',
    );
    write("API Commandes J/commande-simple.yml", endpointText);
    for (let n = 1; n <= 9; n += 1)
      write(
        `Tests glisser/Parcours ${String(n)}/relire.yml`,
        "info:\n  name: Relire\n  type: http\n  seq: 1\nhttp:\n  method: GET\n  url: http://localhost/stock\n",
      );
  });

  afterAll(() => {
    const test = created();
    for (const folder of ["Tests glisser", ...(test === undefined ? [] : [test])])
      rmSync(path.join(project(), folder), { recursive: true, force: true });
  });

  /** Premier clic : le menu ⋯ de l'endpoint et son sous-menu « Ajouter à un test ▸ ». */
  async function openAddMenu(): Promise<void> {
    await clickHidden('aside button[aria-label="Actions pour Commande simple J"]');
    await waitForAny('[role="menuitem"]', "menu ⋯ de l'endpoint attendu");
    await clickText('[role="menuitem"]', "Ajouter à un test");
    await waitForAny(SUBMENU, "sous-menu « Ajouter à un test » attendu");
  }

  /** Clique l'action `label` de la notification qui contient `text`. */
  async function clickToast(text: string, label: string): Promise<void> {
    await browser.waitUntil(
      () =>
        browser.execute(
          (wanted, action) => {
            const toast = Array.from(document.querySelectorAll(".toast")).find((t) =>
              t.textContent.includes(wanted),
            );
            const button = Array.from(toast?.querySelectorAll("button") ?? []).find((b) =>
              b.textContent.includes(action),
            );
            button?.click();
            return button !== undefined;
          },
          text,
          label,
        ),
      { timeout: 10_000, timeoutMsg: `« ${label} » attendu dans la notification « ${text} »` },
    );
  }

  /** Noms des étapes de l'onglet du test. */
  function steps(): Promise<string[]> {
    return browser.execute(() =>
      Array.from(document.querySelectorAll(".test .step__name")).map((s) => s.textContent.trim()),
    );
  }

  it("un nouveau test reçoit une copie de l'endpoint, qui reste dans son contrat (3.2-c, c bis)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    // Le contrat, sa ressource et son opération se déplient jusqu'à la ligne de l'endpoint.
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const row = document.querySelector('[aria-label="Actions pour Commande simple J"]');
          if (row) return true;
          document
            .querySelector<HTMLElement>('[aria-label="Déplier le contrat API Commandes J"]')
            ?.click();
          for (const resource of document.querySelectorAll<HTMLElement>(
            '.crow__resource[aria-expanded="false"]',
          )) {
            if (resource.textContent.includes("/orders")) resource.click();
          }
          return false;
        }),
      { timeout: 15_000, timeoutMsg: "endpoint « Commande simple J » attendu sous son contrat" },
    );

    await openAddMenu();
    await screenshot(browser, "30-ajouter-a-un-test");
    await clickText(SUBMENU, "Nouveau test…");
    await browser.$(".add-step").waitForDisplayed({ timeoutMsg: "« Nouveau test » attendue" });
    // Nom tiré de l'opération, curseur dans le champ (CG12).
    expect(
      await browser.execute(() => (document.activeElement as HTMLInputElement | null)?.value),
    ).toBe("POST orders");
    await screenshot(browser, "30b-ajouter-a-un-nouveau-test");
    await clickText(".add-step button", "Créer le test");
    await browser.waitUntil(() => created() !== undefined, {
      timeout: 10_000,
      timeoutMsg: "dossier du test « POST orders » attendu",
    });
    const copy = copyIn(created() ?? "");
    await browser.waitUntil(() => existsSync(copy), { timeoutMsg: "étape copiée attendue" });
    const text = readFileSync(copy, "utf8");
    expect(text).toContain("name: Commande simple J");
    expect(text).not.toContain("contract:");
    expect(readFileSync(endpoint(), "utf8")).toBe(endpointText);

    await clickToast("« POST orders » créé", "Ouvrir le test");
    await browser.waitUntil(async () => (await steps()).length === 1, {
      timeout: 10_000,
      timeoutMsg: "onglet du test et sa première étape attendus",
    });
    expect(await steps()).toEqual(["Commande simple J"]);
  });

  it("le test ouvert vient en tête ; Ctrl+Z retire l'étape ajoutée (CG6, CG7)", async () => {
    const test = created() ?? "";
    await openAddMenu();
    const names = await browser.execute(
      (css) => Array.from(document.querySelectorAll(css)).map((i) => i.textContent.trim()),
      SUBMENU,
    );
    expect(names.slice(0, 2)).toEqual(["Nouveau test…", "POST orders"]);
    await clickText(SUBMENU, "POST orders");
    await browser.waitUntil(async () => (await steps()).length === 2, {
      timeout: 10_000,
      timeoutMsg: "deuxième étape attendue dans l'onglet du test",
    });
    await browser.execute(() => {
      document
        .querySelector(".test .step__name")
        ?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true }),
        );
    });
    await browser.waitUntil(async () => (await steps()).length === 1, {
      timeout: 10_000,
      timeoutMsg: "étape retirée par Ctrl+Z attendue",
    });
    expect(existsSync(copyIn(test))).toBe(true);
    expect(readFileSync(endpoint(), "utf8")).toBe(endpointText);
  });

  it("« Autre test… » cherche par le nom ; « Annuler » retire la copie (3.2-c ter)", async () => {
    await openAddMenu();
    await clickText(SUBMENU, "Autre test…");
    await browser.$(".add-step").waitForDisplayed({ timeoutMsg: "« Ajouter à un test » attendue" });
    await browser.execute(() => {
      const field = document.querySelector<HTMLInputElement>(".add-step input");
      if (!field) throw new Error("recherche introuvable");
      field.value = "parcours 7";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const options = Array.from(document.querySelectorAll('.add-step [role="option"]'));
          return (
            options.length === 1 &&
            options[0]?.getAttribute("aria-selected") === "true" &&
            options[0].textContent.includes("Parcours 7")
          );
        }),
      { timeoutMsg: "« Parcours 7 » trouvé et choisi attendu" },
    );
    await screenshot(browser, "30c-ajouter-a-un-autre-test");
    await clickText(".add-step button", "Ajouter");
    const copy = copyIn(path.join("Tests glisser", "Parcours 7"));
    await browser.waitUntil(() => existsSync(copy), {
      timeout: 10_000,
      timeoutMsg: "étape copiée dans « Parcours 7 » attendue",
    });
    expect(readFileSync(copy, "utf8")).toContain("seq: 2");

    await clickToast("ajoutée à « Parcours 7 »", "Annuler");
    await browser.waitUntil(() => !existsSync(copy), {
      timeout: 10_000,
      timeoutMsg: "copie retirée attendue",
    });
    expect(readFileSync(endpoint(), "utf8")).toBe(endpointText);
  });

  it("un test vidé de ses étapes dit quoi y glisser (4.2-a bis)", async () => {
    await chooseInRow("title", "Supprimer");
    await browser.$(".test__empty").waitForDisplayed({
      timeout: 10_000,
      timeoutMsg: "zone de dépôt d'un test vide attendue",
    });
    expect(await browser.$(".test__empty").getText()).toContain("Glissez ici un endpoint");
    await screenshot(browser, "21c-test-vide");
  });
});

describe("Accueil d'un projet (1.2-d, 1.2-d ter à 1.2-d septies)", () => {
  const NAME = "suivi-clients";
  const TEST = "GET clients 42";
  const project = () => path.join(sandbox.home, "arnod", NAME);
  let server: Server;
  let url = "";
  /** Faux : `GET /clients/42` répond 404, et le test qui attend son client casse. */
  let known = true;
  /** Réponses retenues, le temps de voir une exécution en cours ; `null` : rien n'attend. */
  let held: (() => void)[] | null = null;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const answer = (): void => {
        const found = request.url === "/clients/42" && known;
        response.writeHead(found ? 200 : 404, { "Content-Type": "application/json" });
        response.end(JSON.stringify(found ? { id: 42 } : { message: "client inconnu" }));
      };
      if (held) held.push(answer);
      else answer();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  /** Listes de l'accueil : leur titre, puis « nom | détail | date » de chaque ligne. */
  function lists(): Promise<Record<string, string[]>> {
    return browser.execute(() => {
      const text = (root: Element, css: string): string =>
        root.querySelector(css)?.textContent.trim() ?? "";
      return Object.fromEntries(
        Array.from(document.querySelectorAll(".home-list")).map((list) => [
          text(list, ".home-list__title"),
          Array.from(list.querySelectorAll("[data-home-row]")).map((row) =>
            [".home-list__name", ".home-list__detail", ".home-list__when"]
              .map((css) => text(row, css))
              .join(" | "),
          ),
        ]),
      );
    });
  }

  async function waitForLists(expected: Record<string, string[]>): Promise<void> {
    let shown: Record<string, string[]> = {};
    try {
      await browser.waitUntil(
        async () => {
          shown = await lists();
          return JSON.stringify(shown) === JSON.stringify(expected);
        },
        { timeout: 15_000 },
      );
    } catch {
      throw new Error(
        `listes de l'accueil ${JSON.stringify(expected)} attendues, ${JSON.stringify(shown)} montrées`,
      );
    }
  }

  /** Un clic sur le nom du projet, dans la barre latérale. */
  async function showHome(): Promise<void> {
    await browser.execute((name) => {
      const row = Array.from(document.querySelectorAll<HTMLElement>("aside .project__main")).find(
        (button) => button.querySelector(".project__name")?.textContent.trim() === name,
      );
      if (!row) throw new Error(`projet « ${name} » absent de la barre latérale`);
      row.click();
    }, NAME);
    await browser.$(".home-bar").waitForDisplayed({ timeout: 10_000 });
  }

  /**
   * Met `text` dans le champ de l'accueil et valide. Le presse-papiers ne se pilote pas : comme le
   * navigateur au collage dans un champ d'une ligne, chaque retour à la ligne devient un espace.
   */
  async function paste(text: string): Promise<void> {
    await browser.$(".paste__input").setValue(text.replaceAll("\n", " "));
    await browser.keys("Enter");
  }

  it("un projet vide s'ouvre sur ses quatre départs ; une saisie refusée le dit sur place (PA3, PA7)", async () => {
    // Des onglets sont ouverts : l'accueil du nouveau projet en prend un, sans en fermer.
    await chooseWorkspace("Tous les projets");
    // Depuis la page : un arbre qui finit de se charger déplace encore « + Projet ▾ ».
    await clickText("aside .sidebar__add", "Projet");
    await clickText('aside [role="menuitem"]', "Nouveau projet…");
    const dialog = browser.$("dialog[open]");
    await dialog.waitForDisplayed();
    await dialog.$("input").setValue(NAME);
    await dialog.$("button=Créer le projet").click();
    await browser.$(".home .starts").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$(".home-bar__title").getText()).toBe(NAME);
    expect(await browser.$$(".starts__action").map((action) => action.getText())).toEqual([
      "Importer…",
      "+ Contrat",
      "+ Test",
      "+ Environnement",
    ]);

    await paste("bonjour");
    await browser.$(".paste__error").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$(".paste__error").getText()).toBe(
      "« bonjour » n'est ni une adresse complète (https://…) ni une commande cURL.",
    );
    await screenshot(browser, "36b-accueil-saisie-refusee");
  });

  it("une commande cURL collée y crée un test, qui s'ouvre et part aussitôt (PA3)", async () => {
    await paste(`curl '${url}/clients/42' \\\n  -H 'X-Tenant: demo'`);
    await browser.$(".test__bar").waitForDisplayed({ timeout: 10_000 });
    await browser.waitUntil(
      async () => (await browser.$(".result__code").getText()).startsWith("200"),
      { timeout: 15_000, timeoutMsg: "réponse 200 attendue sans clic de plus" },
    );
    const file = path.join(project(), TEST, "get-clients-42.yml");
    const step = readFileSync(file, "utf8");
    expect(step).toContain(`url: ${url}/clients/42`);
    expect(step).toContain("X-Tenant");

    // Le code reçu devient une assertion : sans elle, un 404 réussirait.
    await clickText(".result__tab", "Assertions");
    await clickText(".result button", "Proposer des assertions");
    await browser.waitUntil(() => readFileSync(file, "utf8").includes("res.status"), {
      timeout: 10_000,
      timeoutMsg: "assertion sur le code enregistrée attendue",
    });
    // Une réponse retenue plus bas (PA6) dépasserait la durée que toute requête nouvelle accepte.
    writeFileSync(file, readFileSync(file, "utf8").replace('value: "500"', 'value: "60000"'));
    expect(readFileSync(file, "utf8")).toContain('value: "60000"');
  });

  it("le nom du projet y ramène ; un test qui casse y dit son étape et la raison (PA1, PA2, PA5)", async () => {
    await showHome();
    await waitForLists({ Récents: [`${TEST} | Référentiel | à l'instant`] });
    // ▶ d'une ligne, au survol ou au focus : rejoué sur place.
    known = false;
    await clickHidden(`.home-list__run[aria-label="Relancer « ${TEST} »"]`);
    await waitForLists({ "À corriger · 1": [`${TEST} | Étape 1 · code 404 | à l'instant`] });
    await dismissToast();
    await browser.$(".toast").waitForExist({ reverse: true, timeout: 15_000 });
    await screenshot(browser, "36-accueil-projet");

    await browser.$(".home-bar__more").click();
    const entries = '.home-bar [role="menuitem"]';
    await waitForAny(entries, "menu « ⋯ » de l'accueil attendu");
    expect(await browser.$$(entries).map((entry) => entry.getText())).toEqual([
      "Dernier run",
      "Nouvelle campagne…",
      "Ajouter un contrat…",
      "Importer…",
      "Nouvel environnement…",
      "Partager avec l'équipe…",
    ]);
    await screenshot(browser, "36c-accueil-actions");
    await browser.keys("Escape");
    await browser.$('.home-bar [role="menu"]').waitForExist({ reverse: true });
  });

  it("« Relancer » rejoue le test sur place, sa ligne suit l'exécution (PA6)", async () => {
    known = true;
    held = [];
    await clickText(".home-list button", "Relancer");
    await waitForLists({ "À corriger · 1": [`${TEST} | Étape 1 · code 404 | en cours`] });
    await screenshot(browser, "36d-accueil-relance");

    const waiting = held;
    held = null;
    for (const answer of waiting) answer();
    // L'exécution finie, les listes se refont : corrigé, il rejoint « Récents » (R7).
    await waitForLists({ Récents: [`${TEST} | Référentiel | à l'instant`] });
    expect(await browser.$(".home").isDisplayed()).toBe(true);
  });

  it("un contrat glissé sur l'accueil s'ajoute et s'ouvre (PA4)", async () => {
    const drag = (type: string): Promise<void> =>
      browser.execute((kind) => {
        const text =
          'openapi: 3.0.3\ninfo:\n  title: API Clients\n  version: 1.0.0\npaths:\n  /clients:\n    get:\n      responses:\n        "200": { description: ok }\n';
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File([text], "clients.yaml"));
        document
          .querySelector(".home__page")
          ?.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer }));
      }, type);
    await drag("dragover");
    await browser.$(".drop-frame__text").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf(".drop-frame__text")).toBe(`Déposez pour ajouter à « ${NAME} »`);
    await screenshot(browser, "36e-accueil-contrat-glisse");
    await drag("drop");
    await browser.$(".contract-bar .page-bar__name").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf(".contract-bar .page-bar__name")).toBe("API Clients");
    expect(readdirSync(path.join(project(), "contracts"))).toEqual(["api-clients.yaml"]);

    // Le contrat s'est ouvert dans un onglet à lui : l'accueil est toujours là.
    await showHome();
    await waitForLists({ Récents: [`${TEST} | Référentiel | à l'instant`] });
  });

  it("une première campagne se crée d'une seule fenêtre et part aussitôt ; « Annuler » retire tout (RE1, R1, 6.3-b)", async () => {
    const products = path.join(project(), "recette", "produits.yml");
    const validations = path.join(project(), "recette", "validations");
    expect(existsSync(products)).toBe(false);
    await browser.$(".home-bar__more").click();
    await clickText('.home-bar [role="menuitem"]', "Nouvelle campagne…");
    await browser.$("dialog[open] .new-campaign").waitForDisplayed({ timeout: 10_000 });
    // Le curseur est dans « Produit » ; une première version est déjà proposée.
    await browser.keys("Suivi clients");
    await browser.waitUntil(
      async () =>
        (await browser.$("dialog[open] .new-campaign__hint").isExisting()) &&
        (await browser.$("dialog[open] .new-campaign__hint").getText()) ===
          "Le produit et sa version seront créés avec la campagne.",
      { timeout: 10_000, timeoutMsg: "produit et version à créer attendus" },
    );
    expect(await textOf("dialog[open] .tests__line")).toContain("Tout le référentiel · 1 test");
    await screenshot(browser, "v7-nouvelle-campagne");
    await browser.keys("Enter");

    await browser.waitUntil(
      async () => (await textOf("main .camp .tests__name")) === "1 exécution",
      {
        timeout: 30_000,
        timeoutMsg: "campagne créée, ouverte et jouée attendue",
      },
    );
    expect(await textOf("main .camp .tests__rows .tests__name")).toBe(TEST);
    expect(readFileSync(products, "utf8")).toContain("name: Suivi clients");
    expect(readdirSync(validations)).toHaveLength(1);

    await clickText(".toast__action", "Annuler");
    await browser.waitUntil(() => !existsSync(products), {
      timeout: 10_000,
      timeoutMsg: "produit retiré avec la campagne attendu",
    });
    expect(existsSync(validations) ? readdirSync(validations) : []).toEqual([]);
  });
});

describe("Lot L allégé - Mises à jour (1.6-g)", () => {
  it("la section dit la version installée, la vérification et le canal", async () => {
    await browser.execute(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: ",", ctrlKey: true }));
    });
    await browser.$(".preferences").waitForDisplayed({ timeoutMsg: "préférences attendues" });
    await clickText(".preferences__section", "Mises à jour");
    await browser.$(".updates").waitForDisplayed({ timeoutMsg: "section Mises à jour attendue" });
    const text = await browser.execute(
      () => document.querySelector(".updates")?.textContent.replace(/\s+/g, " ") ?? "",
    );
    expect(text).toContain("installée sur ce poste");
    expect(text).toContain("Vérifier maintenant");
    // Le bac à sable coupe la vérification automatique (e2e/app.ts).
    expect(
      await browser.execute(
        () => document.querySelector<HTMLInputElement>('.updates input[type="checkbox"]')?.checked,
      ),
    ).toBe(false);
    await screenshot(browser, "32-mises-a-jour");
    await browser.keys("Escape");
  });
});

describe("Version 1 - Apparence et raccourcis (1.6-f, 1.6-f bis)", () => {
  async function openSection(label: string): Promise<void> {
    await browser.execute(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: ",", ctrlKey: true }));
    });
    await browser.$(".preferences").waitForDisplayed({ timeoutMsg: "préférences attendues" });
    await clickText(".preferences__section", label);
  }

  it("le thème se force en sombre, puis revient au système (1.6-f)", async () => {
    await openSection("Apparence");
    await browser.$(".appearance").waitForDisplayed({ timeoutMsg: "section Apparence attendue" });
    await choose('.appearance input[value="dark"]');
    await browser.waitUntil(
      () => browser.execute(() => document.documentElement.dataset.theme === "dark"),
      { timeoutMsg: "thème sombre forcé attendu" },
    );
    await choose('.appearance input[value="system"]');
    await browser.waitUntil(
      () => browser.execute(() => document.documentElement.dataset.theme === undefined),
      { timeoutMsg: "thème du système attendu" },
    );
    await screenshot(browser, "v1-apparence");
  });

  it("le thème forcé et le zoom reviennent au redémarrage (1.6-f)", async () => {
    await choose('.appearance input[value="dark"]');
    await browser.execute(() => {
      const zoom = document.querySelector<HTMLSelectElement>(".appearance select");
      if (!zoom) throw new Error("liste du zoom introuvable");
      zoom.value = "110";
      zoom.dispatchEvent(new Event("change"));
    });
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            document.querySelector<HTMLInputElement>('.appearance input[value="dark"]')?.checked ===
            true,
        ),
      { timeoutMsg: "« Sombre » choisi attendu" },
    );
    await browser.keys("Escape");
    await restart();
    await browser.waitUntil(
      () => browser.execute(() => document.documentElement.dataset.theme === "dark"),
      { timeoutMsg: "thème sombre attendu après le redémarrage" },
    );
    // Retour aux réglages du système pour la suite des parcours.
    await openSection("Apparence");
    await choose('.appearance input[value="system"]');
    await browser.execute(() => {
      const zoom = document.querySelector<HTMLSelectElement>(".appearance select");
      if (!zoom) throw new Error("liste du zoom introuvable");
      zoom.value = "100";
      zoom.dispatchEvent(new Event("change"));
    });
    await browser.waitUntil(
      () => browser.execute(() => document.documentElement.dataset.theme === undefined),
      { timeoutMsg: "thème du système attendu" },
    );
    await browser.keys("Escape");
    await browser.$("dialog[open]").waitForExist({ reverse: true, timeout: 5_000 });
    await openSection("Raccourcis");
  });

  it("les raccourcis sont listés par usage, les fixes signalés (1.6-f bis)", async () => {
    await browser.$(".shortcuts").waitForDisplayed({ timeoutMsg: "section Raccourcis attendue" });
    const text = await browser.execute(
      () => document.querySelector(".shortcuts")?.textContent.replace(/\s+/g, " ") ?? "",
    );
    expect(text).toContain("Requête et réponse");
    expect(text).toContain("Ctrl+Entrée");
    expect(text).toContain("fixe");
    // La barre de défilement a sa place : elle ne couvre aucun bouton du bord droit.
    const free = await browser.execute(() => {
      const edge = document.querySelector("dialog[open] .dialog__body")?.getBoundingClientRect();
      const buttons = [...document.querySelectorAll(".shortcuts button")];
      return Math.min(...buttons.map((b) => (edge?.right ?? 0) - b.getBoundingClientRect().right));
    });
    expect(free).toBeGreaterThanOrEqual(12);
    await screenshot(browser, "v1-raccourcis");
    await browser.keys("Escape");
    await browser.$("dialog[open]").waitForExist({ reverse: true, timeout: 5_000 });
  });
});

describe("Version 2 - Recherche Ctrl+K (1.5-a, 1.5-b)", () => {
  it("Ctrl+K trouve une requête par nom, Entrée l'ouvre", async () => {
    await browser.execute(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", ctrlKey: true }));
    });
    await browser.$(".palette__input").waitForDisplayed({ timeoutMsg: "palette attendue" });
    await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>(".palette__input");
      if (!input) throw new Error("champ de recherche introuvable");
      input.value = "lister les comm";
      input.dispatchEvent(new Event("input"));
    });
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll(".palette__label")).some((l) =>
            l.textContent.includes("Lister les commandes"),
          ),
        ),
      { timeout: 10_000, timeoutMsg: "« Lister les commandes » attendu dans les résultats" },
    );
    await screenshot(browser, "v2-recherche");
    await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>(".palette__input");
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await browser.$(".palette").waitForExist({ reverse: true, timeout: 5_000 });
    // C'est une étape de « Commandes » : la page du test s'ouvre, l'étape montrée (PT1).
    await browser.waitUntil(async () => (await shownStep()) === "Lister les commandes", {
      timeout: 10_000,
      timeoutMsg: "étape « Lister les commandes » montrée par son test attendue",
    });
    expect((await zoneTabs()).flat()).toContain("Commandes");
    expect(await browser.$(".palette").isExisting()).toBe(false);
  });
});

describe("Version 2 - Étiquettes partagées (4.9-b)", () => {
  const folder = () => path.join(sandbox.home, "arnod", "boutique-tests", "Etiquettes V2");

  beforeAll(() => {
    // Un dossier ordinaire (un sous-dossier, deux requêtes), écrit hors d'Arnod : le lot I le
    // fait paraître dans l'arborescence.
    mkdirSync(path.join(folder(), "archives"), { recursive: true });
    writeFileSync(
      path.join(folder(), "smoke.yml"),
      "info:\n  name: Requête smoke\n  type: http\n  tags:\n    - smoke\nhttp:\n  method: GET\n  url: http://127.0.0.1:1/smoke\n",
    );
    writeFileSync(
      path.join(folder(), "autre.yml"),
      "info:\n  name: Autre requête\n  type: http\nhttp:\n  method: GET\n  url: http://127.0.0.1:1/autre\n",
    );
  });

  it("une étiquette de dossier vaut pour ses requêtes ; le filtre estompe les autres", async () => {
    // Le parcours précédent a pu ouvrir la requête du même nom d'un projet importé.
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            document.querySelector('aside [role="treeitem"][data-path="Etiquettes V2"]') !== null,
        ),
      { timeout: 15_000, timeoutMsg: "dossier « Etiquettes V2 » attendu dans l'arborescence" },
    );
    await clickHidden('aside [role="treeitem"][data-path="Etiquettes V2"]');
    // MB10 : « Étiquettes… » du « ⋯ » ouvre le champ d'ajout, dans la barre du dossier.
    await browser.$(".folder .page-bar__more").waitForDisplayed({ timeout: 10_000 });
    await browser.$(".folder .page-bar__more").click();
    await clickText('[role="menuitem"]', "Étiquettes…");
    await browser.$(".folder__tags .tag__input").setValue("régression");
    await browser.keys("Enter");
    await browser.waitUntil(
      () => readFileSync(path.join(folder(), "folder.yml"), "utf8").includes("régression"),
      { timeout: 10_000, timeoutMsg: "étiquette écrite dans folder.yml attendue" },
    );
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll(".folder__row-tag")).some((t) =>
            t.textContent.includes("régression"),
          ),
        ),
      { timeout: 10_000, timeoutMsg: "étiquette du dossier sur les lignes attendue" },
    );
    // T9 : « Filtrer ▾ » au bout des onglets, les étiquettes à cocher.
    await clickHidden(".folder__filter-button");
    await clickText('[role="menuitemcheckbox"]', "smoke");
    await browser.$(".folder__filter-summary").waitForExist({ timeout: 5_000 });
    expect(await browser.$(".folder__filter-summary").getText()).toContain("1 test sur 2");
    await screenshot(browser, "v2-etiquettes-dossier");
    await clickHidden('button[aria-label="Fermer Etiquettes V2"]');
  });
});

describe("Version 2 - Copier la commande (5.3-c)", () => {
  it("le menu ⋯ d'un dossier copie arnod run avec l'environnement actif", async () => {
    // « Etiquettes V2 » (écrit par le parcours précédent) : un dossier ordinaire du projet.
    await browser.execute(() => {
      const row = Array.from(document.querySelectorAll('aside li[role="presentation"]')).find(
        (li) => li.querySelector(".row__name")?.textContent.trim() === "Etiquettes V2",
      );
      const more = row?.querySelector<HTMLElement>(".row__more");
      if (!more) throw new Error("ligne « Etiquettes V2 » introuvable");
      more.click();
    });
    await browser.$('[role="menuitem"]=Copier la commande').waitForExist({ timeout: 5_000 });
    await screenshot(browser, "v2-copier-commande-menu");
    await clickText('[role="menuitem"]', "Copier la commande");
    const toast = browser.$(".toast__message");
    await toast.waitForExist({ timeout: 10_000 });
    // Presse-papiers accepté ou refusé par la WebView : la commande est donnée dans les deux cas.
    const message = await toast.getText();
    expect(
      message.startsWith("✓ Commande copiée · elle utilise l'environnement") ||
        message.includes('arnod run "Etiquettes V2" --env'),
    ).toBe(true);
    await screenshot(browser, "v2-copier-commande");
  });
});

describe("Version 2 - Synchronisation (7.1-a, 7.1-b, 7.1-c, 7.1-d)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const bare = () => path.join(sandbox.home, "depots", "boutique-tests.git");
  const smoke = "Etiquettes V2/smoke.yml";
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Marc",
        "-c",
        "user.email=marc@exemple.fr",
        "-c",
        "init.defaultBranch=main",
        ...args,
      ],
      { cwd, stdio: "pipe" },
    ).toString();

  /** Un collègue : un clone du dépôt où il change l'adresse de la requête smoke, puis envoie. */
  function colleague(url: string): void {
    const dir = path.join(sandbox.home, "collegue");
    rmSync(dir, { recursive: true, force: true });
    git(sandbox.home, "clone", "-q", "-b", "main", bare(), dir);
    const file = path.join(dir, smoke);
    writeFileSync(file, readFileSync(file, "utf8").replace(/url: .*\/smoke[^\n]*/, `url: ${url}`));
    git(dir, "commit", "-q", "-am", "Adresse de la requête smoke");
    git(dir, "push", "-q", "origin", "main");
  }

  async function statusIs(text: string): Promise<void> {
    await browser.waitUntil(
      async () => (await browser.$(".statusbar [role='status']").getText()) === text,
      { timeout: 20_000, timeoutMsg: `barre d'état « ${text} » attendue` },
    );
  }

  /** Ouvre le panneau et attend que la vérification voie `count` éléments à récupérer. */
  async function openPanel(count: number): Promise<void> {
    await clickHidden(".statusbar__sync");
    await browser.waitUntil(
      () =>
        browser.execute(
          (n) =>
            document
              .querySelector("dialog[open] #sync-incoming")
              ?.textContent.replace(/\s+/g, " ")
              .trim() === `À récupérer ${String(n)}`,
          count,
        ),
      { timeout: 20_000, timeoutMsg: `${String(count)} élément(s) à récupérer attendu(s)` },
    );
    await browser.$("dialog[open] #sync-incoming").waitForDisplayed({ timeout: 10_000 });
  }

  beforeAll(() => {
    mkdirSync(path.dirname(bare()), { recursive: true });
    git(sandbox.home, "init", "-q", "--bare", "-b", "main", bare());
  });

  it("relie le projet à un dépôt, récupère la modification d'un collègue, règle un conflit", async () => {
    // La barre d'état suit le projet de l'onglet actif : un parcours précédent (import) peut
    // en avoir laissé un d'un autre projet. On rend actif boutique-tests.
    const projectId = readState(sandbox).projects.find((p) => p.path === project())?.id;
    if (!projectId) throw new Error("projet boutique-tests introuvable");
    await browser.execute(
      (id, file) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => Promise<unknown> };
          }
        ).__TAURI_INTERNALS__.invoke("layout_open_selection", {
          content: { kind: "request", projectId: id, path: file },
        }),
      projectId,
      smoke,
    );
    await browser.$(".request-pane .editor__url").waitForExist({ timeout: 10_000 });
    // Un projet non partagé n'a pas de barre d'état : il se partage par son menu « ⋯ ».
    expect(await browser.$(".statusbar__sync").isExisting()).toBe(false);
    await clickHidden(`aside [aria-label="Plus d'actions sur boutique-tests"]`);
    await clickText('aside [role="menuitem"]', "Partager avec l'équipe…");
    await browser.$("dialog[open] .link__forges").waitForDisplayed({ timeout: 10_000 });
    await choose('dialog[open] .link__forges input[value="other"]');
    await browser.execute((url) => {
      const input = document.querySelector<HTMLInputElement>(
        'dialog[open] input[aria-label="Adresse du dépôt"]',
      );
      if (!input) throw new Error("adresse du dépôt introuvable");
      input.value = url;
      input.dispatchEvent(new Event("input"));
    }, bare());
    await screenshot(browser, "v2-relier");
    await clickText("dialog[open] button", "Relier et envoyer");
    await statusIs("À jour avec l'équipe");
    expect(git(bare(), "log", "--format=%s", "main")).toContain("Partage du projet");

    // 7.1-b : la modification d'un collègue arrive, décrite en clair.
    colleague("http://127.0.0.1:1/smoke-v2");
    await openPanel(1);
    const panel = await browser.$("dialog[open]").getText();
    expect(panel).toContain("Requête smoke");
    expect(panel).toContain("adresse modifiée");
    expect(panel).toContain("Marc");
    // Ce que seul le collègue a changé n'est pas « à envoyer ».
    expect(panel).toContain("Aucune modification à envoyer.");
    await screenshot(browser, "v2-synchroniser");
    await clickText("dialog[open] button", "Récupérer");
    await statusIs("À jour avec l'équipe");
    expect(readFileSync(path.join(project(), smoke), "utf8")).toContain("smoke-v2");
    // S17 : le panneau se ferme après la récupération.
    await browser.waitUntil(async () => !(await browser.$("dialog[open]").isExisting()), {
      timeout: 10_000,
      timeoutMsg: "panneau de synchronisation resté ouvert",
    });
    // 7.1-d : la pastille du collègue dans la barre latérale.
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll("aside .row__author")).some((a) =>
            a.textContent.includes("Marc"),
          ),
        ),
      { timeout: 10_000, timeoutMsg: "pastille de Marc attendue" },
    );
    await screenshot(browser, "v2-pastille");

    // 7.1-c : la même adresse changée des deux côtés.
    const file = path.join(project(), smoke);
    writeFileSync(file, readFileSync(file, "utf8").replace("smoke-v2", "smoke-local"));
    colleague("http://127.0.0.1:1/smoke-marc");
    await openPanel(1);
    await clickText("dialog[open] button", "Récupérer");
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          document.querySelector("dialog[open] .dialog__title")?.textContent.includes("conflit"),
        ),
      { timeout: 20_000, timeoutMsg: "conflit attendu" },
    );
    // Rien n'est écrit avant de valider (R13).
    expect(readFileSync(file, "utf8")).toContain("smoke-local");
    // Le titre existe dans le DOM avant que WebKit rende le texte du dialogue en cours d'ouverture.
    await browser.waitUntil(
      async () =>
        (await browser.$("dialog[open] .conflict .choice-group__question").getText()) === "Adresse",
      { timeout: 10_000, timeoutMsg: "champ Adresse du conflit attendu à l'écran" },
    );
    await screenshot(browser, "v2-conflit");
    await browser.execute(() => {
      const radios = document.querySelectorAll<HTMLInputElement>(
        'dialog[open] input[type="radio"]',
      );
      radios[1]?.click();
    });
    // S18 : « Valider et envoyer » quand l'envoi de la modification locale attend.
    await clickText("dialog[open] button", "Valider");
    await browser.waitUntil(() => readFileSync(file, "utf8").includes("smoke-marc"), {
      timeout: 20_000,
      timeoutMsg: "version de Marc écrite attendue",
    });
    await statusIs("À jour avec l'équipe");
    await browser.$("dialog[open] .conflict").waitForExist({ reverse: true, timeout: 10_000 });
  });
});

describe("Lot K - Vocabulaire et finitions (4.2-c, 5.1-c)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const file = () => path.join(project(), "chrono-k.yml");
  let server: Server;

  beforeAll(async () => {
    server = createServer((_request, response) => {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ etat: "ok" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = String((server.address() as AddressInfo).port);
    writeFileSync(
      file(),
      `info:\n  name: Chrono K\n  type: http\nhttp:\n  method: GET\n  url: http://127.0.0.1:${port}/sante\n`,
    );
  });

  afterAll(() => closeServer(server));

  it("l'onglet Chronologie dit où le temps est passé (5.1-c)", async () => {
    await openTreeRequest("Chrono K");
    await clickText(".request-pane button", "Envoyer");
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll(".result__code")).some((t) =>
            t.textContent.includes("200"),
          ),
        ),
      { timeout: 15_000, timeoutMsg: "réponse attendue" },
    );
    // La Chronologie est rangée dans le « ⋯ » de la réponse (RA6).
    await chooseInRow("response", "Chronologie");
    await browser.$(".timeline").waitForDisplayed({ timeout: 15_000 });
    const labels = await browser.execute(() =>
      Array.from(document.querySelectorAll(".timeline__label")).map((l) => l.textContent.trim()),
    );
    expect(labels).toContain("Attente du serveur");
    expect(labels).toContain("Réception");
    await screenshot(browser, "34-chronologie");
  });

  it("chaque envoi rejoint l'historique de la requête, comparé au précédent (5.1-c bis)", async () => {
    await clickText(".request-pane button", "Envoyer");
    await browser.waitUntil(
      () => browser.execute(() => document.querySelector(".result__sending") === null),
      { timeout: 15_000, timeoutMsg: "réponse attendue" },
    );
    await chooseInRow("response", "Historique");
    await browser.waitUntil(
      () => browser.execute(() => document.querySelectorAll(".history__row").length >= 2),
      { timeout: 15_000, timeoutMsg: "deux envois attendus dans l'historique" },
    );
    const compare = await browser.execute(
      () => document.querySelector(".history__compare")?.textContent ?? "",
    );
    expect(compare).toContain("Comparé à");
    await screenshot(browser, "v1-historique");
    await chooseInRow("response", "Réponse");
  });

  it("un jeton saisi en clair est proposé en variable locale, rien n'est écrit avant (4.2-c)", async () => {
    await clickText(".request-pane .editor__tab", "Auth");
    await browser.execute(() => {
      const select = document.querySelector<HTMLSelectElement>(".request-pane .auth select");
      if (!select) throw new Error("mode d'authentification introuvable");
      select.value = "bearer";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await browser.$('.request-pane .auth input[type="text"]').waitForExist();
    await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>(
        '.request-pane .auth input[type="text"]',
      );
      if (!input) throw new Error("jeton introuvable");
      input.value = "eyJhbGciOiJIUzI1NiJ9.e2e";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await browser
      .$(".secret")
      .waitForDisplayed({ timeout: 10_000, timeoutMsg: "proposition attendue" });
    // Le jeton n'est jamais écrit dans le projet tant que l'utilisateur n'a pas choisi.
    expect(readFileSync(file(), "utf8")).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    await screenshot(browser, "33-secret-en-clair");
    await clickText(".secret button", "Mettre dans une variable locale");
    // Avec un coffre du système, la référence est écrite ; sans coffre (bac à sable e2e sans
    // service de secrets), l'échec est dit. Dans les deux cas, le jeton n'est jamais écrit.
    await browser.waitUntil(
      async () =>
        readFileSync(file(), "utf8").includes("{{token}}") ||
        (await browser.$(".toast--error").isExisting()),
      { timeout: 10_000, timeoutMsg: "référence écrite ou échec du coffre annoncé attendu" },
    );
    expect(readFileSync(file(), "utf8")).not.toContain("eyJhbGciOiJIUzI1NiJ9");
  });
});

describe("Sélection multiple (4.1-a quater)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const names = ["Sel A", "Sel B"];
  const files = ["sel-a.yml", "sel-b.yml"];

  beforeAll(() => {
    names.forEach((name, i) => {
      writeFileSync(
        path.join(project(), files[i] ?? ""),
        `info:\n  name: ${name}\n  type: http\nhttp:\n  method: GET\n  url: http://127.0.0.1:9/${String(i)}\n`,
      );
    });
  });

  it("Ctrl+clic choisit deux requêtes ; « Dupliquer » puis « Annuler » remet le projet", async () => {
    await browser.waitUntil(
      () =>
        browser.execute(
          (wanted) =>
            wanted.every((n) =>
              Array.from(document.querySelectorAll('aside [role="treeitem"]')).some((i) =>
                i.textContent.includes(n),
              ),
            ),
          names,
        ),
      { timeout: 10_000, timeoutMsg: "requêtes écrites sur disque attendues dans l'arborescence" },
    );
    // Un simple clic ouvre la première ; le Ctrl+clic suivant la prend avec la seconde (la ligne
    // ouverte entre dans la sélection, comme dans un explorateur de fichiers).
    const clickRow = (name: string, ctrlKey: boolean) =>
      browser.execute(
        (n, ctrl) => {
          Array.from(document.querySelectorAll<HTMLElement>('aside [role="treeitem"]'))
            .find((item) => item.textContent.includes(n))
            ?.dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: ctrl }));
        },
        name,
        ctrlKey,
      );
    await clickRow("Sel A", false);
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            document
              .querySelector('.zone__tab-button[aria-selected="true"]')
              ?.textContent.includes("Sel A") ?? false,
        ),
      { timeout: 10_000, timeoutMsg: "onglet « Sel A » actif attendu" },
    );
    // T8 : le premier Ctrl+clic ne prend que l'élément cliqué, pas celui de l'onglet actif.
    await clickRow("Sel A", true);
    await clickRow("Sel B", true);
    await browser.$(".selection").waitForDisplayed({ timeout: 10_000 });
    expect(
      await browser.execute(
        () => document.querySelector(".selection__count")?.textContent.trim() ?? "",
      ),
    ).toBe("2 sélectionnés");
    // Une notification se pose au-dessus de la barre, jamais sur ses boutons.
    const [notice, bar] = await browser.execute(() => [
      document.querySelector(".toast-host")?.getBoundingClientRect().bottom ?? Infinity,
      document.querySelector(".selection")?.getBoundingClientRect().top ?? 0,
    ]);
    expect(notice).toBeLessThan(bar);
    await screenshot(browser, "35-selection-multiple");
    await clickText(".selection button", "Dupliquer");
    const copies = files.map((f) => path.join(project(), f.replace(".yml", "-copie.yml")));
    await browser.waitUntil(() => copies.every((c) => existsSync(c)), {
      timeout: 10_000,
      timeoutMsg: "copies attendues",
    });
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            document.querySelector(".toast__message")?.textContent.includes("dupliqués") ?? false,
        ),
      { timeout: 10_000, timeoutMsg: "notification « 2 éléments dupliqués » attendue" },
    );
    await clickText(".toast button", "Annuler");
    await browser.waitUntil(() => copies.every((c) => !existsSync(c)), {
      timeout: 10_000,
      timeoutMsg: "copies retirées attendues",
    });
    expect(files.every((f) => existsSync(path.join(project(), f)))).toBe(true);
  });
});

describe("Plan qualité, lot A - Corps choisi dans l'éditeur (IN1)", () => {
  const file = () => path.join(sandbox.home, "arnod", "boutique-tests", "corps-in1.yml");
  let server: Server;
  const received: { type: string; body: string }[] = [];

  beforeAll(async () => {
    server = createServer((request, response) => {
      let body = "";
      request.on("data", (chunk: Buffer) => (body += chunk.toString()));
      request.on("end", () => {
        received.push({ type: request.headers["content-type"] ?? "", body });
        response.writeHead(201, { "Content-Type": "application/json" });
        response.end("{}");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = String((server.address() as AddressInfo).port);
    const http = `http:\n  method: POST\n  url: http://127.0.0.1:${port}/orders\n`;
    writeFileSync(file(), `info:\n  name: Corps IN1\n  type: http\n${http}`);
  });

  afterAll(() => closeServer(server));

  it("le corps JSON choisi dans l'éditeur est enregistré et part au serveur", async () => {
    await openTreeRequest("Corps IN1");
    await clickText(".request-pane .editor__tab", "Corps");
    await browser.execute(() => {
      const select = document.querySelector<HTMLSelectElement>(".request-pane .body__type");
      if (!select) throw new Error("type de corps introuvable");
      select.value = "json";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await browser.$(".request-pane .body__content").waitForExist({ timeout: 10_000 });
    await browser.execute(() => {
      const area = document.querySelector<HTMLTextAreaElement>(".request-pane .body__content");
      if (!area) throw new Error("contenu du corps introuvable");
      area.value = '{"sku": "TSH-BLU-M"}';
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // Enregistré seul (600 ms) : le fichier porte le type choisi.
    await browser.waitUntil(() => readFileSync(file(), "utf8").includes("type: json"), {
      timeout: 10_000,
      timeoutMsg: "type du corps écrit dans le fichier attendu",
    });
    await clickText(".request-pane button", "Envoyer");
    await browser.waitUntil(() => received.length > 0, {
      timeout: 15_000,
      timeoutMsg: "requête reçue par le serveur attendue",
    });
    expect(received[0]?.type).toContain("application/json");
    expect(received[0]?.body).toBe('{"sku": "TSH-BLU-M"}');
  });
});

describe("Version 3, lot B - Envoi de fichiers (4.5-b)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  let server: Server;
  const received: { type: string; body: string }[] = [];

  beforeAll(async () => {
    server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        received.push({
          type: request.headers["content-type"] ?? "",
          body: Buffer.concat(chunks).toString("latin1"),
        });
        response.writeHead(201, { "Content-Type": "application/json" });
        response.end('{"invoice":"inv_42"}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = String((server.address() as AddressInfo).port);
    mkdirSync(path.join(project(), "fichiers"), { recursive: true });
    writeFileSync(path.join(project(), "fichiers", "facture-test.pdf"), "%PDF-1.4 facture");
    writeFileSync(
      path.join(project(), "facture-v3.yml"),
      `info:\n  name: Joindre une facture\n  type: http\nhttp:\n  method: POST\n  url: http://127.0.0.1:${port}/invoice\n  body:\n    type: multipart-form\n    data:\n      - name: orderId\n        type: text\n        value: ord_8F2kQ\n      - name: facture\n        type: file\n        value: fichiers/facture-test.pdf\n`,
    );
  });

  afterAll(() => closeServer(server));

  it("le formulaire multipart part avec le fichier du projet ; « Envoyé » montre sa taille", async () => {
    await openTreeRequest("Joindre une facture");
    await clickText(".request-pane .editor__tab", "Corps");
    await browser.$(".request-pane .multipart").waitForExist({ timeout: 10_000 });
    await browser.waitUntil(
      async () => (await browser.$(".request-pane .file__size").getText()) === "16 o",
      { timeout: 10_000, timeoutMsg: "taille du fichier attendue" },
    );
    await screenshot(browser, "v3-multipart");
    await clickText(".request-pane button", "Envoyer");
    await browser.waitUntil(() => received.length > 0, {
      timeout: 15_000,
      timeoutMsg: "requête reçue par le serveur attendue",
    });
    expect(received[0]?.type).toMatch(/^multipart\/form-data; boundary=----arnod/);
    expect(received[0]?.body).toContain('name="orderId"\r\n\r\nord_8F2kQ');
    expect(received[0]?.body).toContain('filename="facture-test.pdf"');
    expect(received[0]?.body).toContain("%PDF-1.4 facture");
  });

  it("un champ texte devient un fichier, puis redevient un texte, sur sa ligne (4.5-b)", async () => {
    const setKind = (kind: "file" | "text") =>
      browser.execute((value) => {
        const select = document.querySelector<HTMLSelectElement>(".request-pane .multipart__kind");
        if (!select) throw new Error("type du premier champ introuvable");
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }, kind);
    /** Ce que montre la première ligne : son champ de texte, ou le choix d'un fichier. */
    const firstRow = () =>
      browser.execute(() => {
        const row = document.querySelector(".request-pane .multipart__row");
        return {
          text: row?.querySelector(".multipart__value > .multipart__input") !== null,
          file: row?.querySelector(".multipart__value .file") !== null,
          rows: document.querySelectorAll(".request-pane .multipart__row").length,
        };
      });
    const before = await firstRow();
    expect(before).toEqual({ text: true, file: false, rows: 3 });
    await setKind("file");
    await browser.waitUntil(async () => (await firstRow()).file, {
      timeoutMsg: "choix d'un fichier attendu sur la première ligne",
    });
    expect((await firstRow()).rows).toBe(3);
    await setKind("text");
    await browser.waitUntil(async () => (await firstRow()).text, {
      timeoutMsg: "champ de texte attendu sur la première ligne",
    });
    expect(await firstRow()).toEqual(before);
  });
});

describe("Version 3, lot A - GraphQL (4.5-a)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  let server: Server;
  const received: { type: string; body: string }[] = [];

  beforeAll(async () => {
    server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        received.push({ type: request.headers["content-type"] ?? "", body });
        response.writeHead(200, { "Content-Type": "application/json" });
        if (body.includes("__schema")) {
          const ref = (name: string) => ({ kind: "OBJECT", name, ofType: null });
          response.end(
            JSON.stringify({
              data: {
                __schema: {
                  queryType: { name: "Query" },
                  mutationType: null,
                  subscriptionType: null,
                  types: [
                    {
                      kind: "OBJECT",
                      name: "Query",
                      fields: [{ name: "order", args: [], type: ref("Order") }],
                    },
                    {
                      kind: "OBJECT",
                      name: "Order",
                      fields: [{ name: "status", args: [], type: ref("String") }],
                    },
                  ],
                },
              },
            }),
          );
        } else {
          response.end('{"data":{"order":{"status":"pending"}}}');
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = String((server.address() as AddressInfo).port);
    writeFileSync(
      path.join(project(), "commande-graphql.yml"),
      `info:\n  name: Lire une commande (GraphQL)\n  type: graphql\ngraphql:\n  method: POST\n  url: http://127.0.0.1:${port}/graphql\n  body:\n    query: "query { order { status } }"\n    variables: "{}"\n`,
    );
  });

  afterAll(() => closeServer(server));

  it("la requête GraphQL lit le schéma par introspection et part en JSON", async () => {
    await openTreeRequest("Lire une commande (GraphQL)");
    await browser.$(".request-pane .graphql").waitForExist({ timeout: 10_000 });
    await clickText(".request-pane .graphql__schema button", "Lire le schéma");
    await browser.waitUntil(
      async () =>
        (await browser.$(".request-pane .graphql__schema").getText()).includes(
          "lu par introspection · 2 types",
        ),
      { timeout: 15_000, timeoutMsg: "schéma lu attendu" },
    );
    await screenshot(browser, "v3-graphql");
    const before = received.length;
    await clickText(".request-pane button", "Envoyer");
    await browser.waitUntil(() => received.length > before, {
      timeout: 15_000,
      timeoutMsg: "requête reçue par le serveur attendue",
    });
    expect(received.at(-1)?.type).toBe("application/json");
    expect(JSON.parse(received.at(-1)?.body ?? "{}")).toMatchObject({
      query: "query { order { status } }",
    });
  });
});

describe("Version 3, lot C - WebSocket (4.5-c)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  let server: Server;
  const received: string[] = [];

  /** Trame texte du serveur (non masquée, moins de 126 octets). */
  const frame = (text: string): Buffer =>
    Buffer.concat([Buffer.from([0x81, Buffer.byteLength(text)]), Buffer.from(text)]);

  beforeAll(async () => {
    server = createServer((_request, response) => {
      response.writeHead(404);
      response.end();
    });
    // Poignée de main (RFC 6455) puis : premier message reçu, `subscribed`, puis `order.paid`.
    server.on("upgrade", (request, socket: Socket) => {
      const key = request.headers["sec-websocket-key"] ?? "";
      const accept = createHash("sha1")
        .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
        .digest("base64");
      socket.write(
        `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
      );
      let buffer = Buffer.alloc(0);
      socket.on("data", (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);
        while (buffer.length >= 6) {
          const opcode = (buffer[0] ?? 0) & 0x0f;
          const length = (buffer[1] ?? 0) & 0x7f;
          if (length > 125 || buffer.length < 6 + length) return;
          const mask = buffer.subarray(2, 6);
          const data = Buffer.from(
            buffer.subarray(6, 6 + length).map((b, i) => b ^ (mask[i % 4] ?? 0)),
          );
          buffer = buffer.subarray(6 + length);
          if (opcode === 0x8) {
            socket.end(Buffer.from([0x88, 0x02, 0x03, 0xe8]));
            return;
          }
          if (opcode === 0x1) {
            received.push(data.toString("utf8"));
            socket.write(frame('{"event":"subscribed"}'));
            setTimeout(() => {
              socket.write(frame('{"event":"order.paid","paidAt":"2026-11-07T11:42:05Z"}'));
            }, 300);
          }
        }
      });
      socket.on("error", () => undefined);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = String((server.address() as AddressInfo).port);
    writeFileSync(
      path.join(project(), "suivre-le-paiement.yml"),
      `info:\n  name: Suivre le paiement\n  type: websocket\nwebsocket:\n  url: ws://127.0.0.1:${port}/events\n  message:\n    type: json\n    data: '{"subscribe":"order.ord_8F2kQ"}'\n`,
    );
  });

  afterAll(() => closeServer(server));

  it("la connexion envoie son message, attend order.paid et montre le fil", async () => {
    await openTreeRequest("Suivre le paiement");
    await browser.$(".request-pane .ws").waitForExist({ timeout: 10_000 });
    // Première case de la phrase : « Attendre » (la dernière ferme la connexion).
    const checks = await browser.$$(
      ".request-pane .ws__sentence .ws__check input[type='checkbox']",
    );
    await checks[0]?.click();
    await browser.$(".request-pane [aria-label='Champ du message attendu']").setValue("event");
    await browser.$(".request-pane [aria-label='Valeur attendue']").setValue("order.paid");
    // L'attente s'enregistre dans extensions.arnod de la racine (Q3).
    await browser.waitUntil(
      () => readFileSync(path.join(project(), "opencollection.yml"), "utf8").includes("order.paid"),
      { timeout: 15_000, timeoutMsg: "attente enregistrée attendue" },
    );
    await clickText(".request-pane button", "Connecter");
    await browser.waitUntil(
      async () =>
        (await browser.$(".wsm__end").isExisting()) &&
        (await browser.$(".wsm__end").getText()).includes("reçu en"),
      { timeout: 15_000, timeoutMsg: "message attendu reçu" },
    );
    expect(received).toContain('{"subscribe":"order.ord_8F2kQ"}');
    expect(await browser.$$(".wsm__row").length).toBe(3);
    await screenshot(browser, "v3-websocket");
  });
});

describe("Version 3, lot D - Certificat client (3.4-d)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const envFile = () => path.join(project(), "environments", "local.yml");

  it("un certificat attendu par le projet s'importe sur le poste ; les serveurs s'écrivent (R9, R10)", async () => {
    // Le projet, venu de Git, attend un certificat pour un serveur du partenaire.
    writeFileSync(
      envFile(),
      `${readFileSync(envFile(), "utf8").trimEnd()}\nclientCertificates:\n  - domain: scoring.recette.partenaire.fr\n    type: pkcs12\n    pkcs12FilePath: "coffre:"\n`,
    );
    await browser.$('aside button[aria-label^="Environnement de boutique-tests"]').click();
    await browser.$('[role="menuitem"]*=Gérer les environnements').click();
    await browser.$(".envs").waitForDisplayed();
    await clickText(".envs .envs__item", "Local");
    const card = browser.$(".cert");
    await card.waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$(".cert__name").getText()).toBe("Aucun certificat sur ce poste");
    const domains = browser.$(".cert__domains input");
    expect(await domains.getValue()).toBe("scoring.recette.partenaire.fr");
    await screenshot(browser, "v3-certificat-client");

    await domains.setValue("scoring.recette.partenaire.fr, *.partenaire.fr");
    await browser.keys("Enter");
    await browser.waitUntil(() => readFileSync(envFile(), "utf8").includes("*.partenaire.fr"), {
      timeout: 10_000,
      timeoutMsg: "serveurs écrits dans l'environnement",
    });
    const text = readFileSync(envFile(), "utf8");
    // R9 : rien d'autre que « coffre: » dans le projet.
    expect(text.match(/pkcs12FilePath: ["']?coffre:["']?\n/g)?.length).toBe(2);
    expect(text).not.toContain("passphrase");
    await clickHidden('[aria-label="Fermer Environnements"]');
    await browser.$(".envs").waitForExist({ reverse: true, timeout: 5_000 });
  });

  it("Windows (NTLM) se règle sur le projet, écrit en type: ntlm (AU3)", async () => {
    const root = () => readFileSync(path.join(project(), "opencollection.yml"), "utf8");
    await clickHidden(`aside button[aria-label="Plus d'actions sur boutique-tests"]`);
    await clickText('[role="menuitem"]', "Réglages du projet…");
    await browser.$("dialog[open] select").waitForExist({ timeout: 10_000 });
    const choose = (type: string) =>
      browser.execute((value) => {
        const select = document.querySelector<HTMLSelectElement>("dialog[open] select");
        if (!select) throw new Error("type introuvable");
        const before = select.value;
        select.value = value;
        select.dispatchEvent(new Event("change"));
        return before;
      }, type);
    const previous = await choose("ntlm");
    await browser.$('dialog[open] input[placeholder="BOUTIQUE"]').waitForExist({ timeout: 5_000 });
    await browser.execute(() => {
      const inputs = Array.from(
        document.querySelectorAll<HTMLInputElement>("dialog[open] .field input"),
      );
      const values: Record<string, string> = {
        Domaine: "BOUTIQUE",
        Identifiant: "{{compteWindows}}",
        "Mot de passe": "{{motDePasseWindows}}",
      };
      for (const input of inputs) {
        const value = values[input.labels?.[0]?.textContent.trim() ?? ""];
        if (value === undefined) continue;
        input.value = value;
        input.dispatchEvent(new Event("input"));
      }
    });
    await browser.waitUntil(() => /type: ntlm[\s\S]*domain: BOUTIQUE/.test(root()), {
      timeout: 10_000,
      timeoutMsg: "authentification NTLM écrite dans opencollection.yml",
    });
    await screenshot(browser, "v3-ntlm");
    // Le type d'origine est remis : les tests suivants n'héritent pas de NTLM.
    await choose(previous);
    await clickText("dialog[open] button", "Fermer");
    await browser.$("dialog[open]").waitForExist({ reverse: true, timeout: 10_000 });
  });
});

// V5 lot C - Import SoapUI (docs/plan-v5.md, SU1, R9).
describe("Version 5, lot C - Import SoapUI (2.3-e)", () => {
  const dir = () => path.join(sandbox.home, "soapui");
  const source = () => path.join(dir(), "paiements-soapui-project.xml");
  const project = () => path.join(sandbox.home, "arnod", "Paiements partenaires");

  function invoke(cmd: string, args: unknown): Promise<unknown> {
    return browser.execute(
      (name, payload) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => Promise<unknown> };
          }
        ).__TAURI_INTERNALS__.invoke(name, payload),
      cmd,
      args,
    );
  }

  beforeAll(() => {
    cpSync(
      path.join(import.meta.dirname, "..", "src-tauri", "core", "src", "soapui", "fixtures"),
      dir(),
      { recursive: true },
    );
  });

  it("reprend le projet, montre les étapes Groovy à réécrire et accepte une proposition", async () => {
    const detected = (await invoke("import_detect", { path: source() })) as { format: string };
    expect(detected.format).toBe("soapui");
    const before = readFileSync(source(), "utf8");
    const done = (await invoke("import_run", {
      path: source(),
      target: { kind: "newProject", location: path.join(sandbox.home, "arnod"), workspaceId: null },
      options: { environments: [], secretsLocal: true },
    })) as { projectId: string };
    await invoke("layout_open_selection", {
      content: { kind: "importReport", projectId: done.projectId },
    });
    await browser.waitUntil(
      async () => (await textOf(".report .page-bar__crumb")) === "Paiements partenaires",
      { timeout: 15_000, timeoutMsg: "rapport d'import SoapUI attendu" },
    );
    expect(await textOf(".report__main h3")).toContain("À réécrire 4");
    expect((await browser.$(".report__detail").getText()).toLowerCase()).toContain(
      "proposition d'arnod",
    );
    await screenshot(browser, "v5-rapport-soapui");

    expect(readFileSync(path.join(project(), "contracts", "paiementsoap.wsdl"), "utf8")).toContain(
      "PaiementSoap",
    );
    const root = path.join(project(), "opencollection.yml");
    const groovyBefore = readFileSync(root, "utf8").match(/language: groovy/g)?.length ?? 0;
    expect(groovyBefore).toBe(4);
    await clickText(".report__actions button", "Accepter la proposition");
    await browser.waitUntil(
      async () =>
        (await browser.$(".report__item[aria-pressed='true'] .report__status").getText()) ===
        "repris",
      { timeout: 5_000, timeoutMsg: "proposition acceptée attendue" },
    );
    const after = readFileSync(root, "utf8");
    expect(after.match(/language: groovy/g)?.length ?? 0).toBe(3);
    expect(after).toContain("vars.total");
    expect(readFileSync(source(), "utf8")).toBe(before);
  });
});

describe("Version 6, lot A - Catalogue des étapes (4.4-a à 4.4-d)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");

  it("annonce les nouveautés, ajoute une nature au projet à une version fixée", async () => {
    // Le catalogue ouvert par un parcours précédent (K1) a marqué les nouveautés comme vues :
    // on repart d'un poste qui ne l'a jamais ouvert.
    rmSync(path.join(sandbox.dataDir, "steps", "catalogue.json"), { force: true });
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    // Un onglet du projet actif : le catalogue se voit depuis ce projet (pas depuis un projet
    // importé par un parcours précédent).
    const projectId = readState(sandbox).projects.find((p) => p.path === project())?.id;
    if (!projectId) throw new Error("projet boutique-tests introuvable");
    await browser.execute(
      (id) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => Promise<unknown> };
          }
        ).__TAURI_INTERNALS__.invoke("layout_open_selection", {
          content: { kind: "request", projectId: id, path: "Etiquettes V2/smoke.yml" },
        }),
      projectId,
    );
    await browser.$(".request-pane .editor__url").waitForExist({ timeout: 10_000 });
    // 4.4-a : Ctrl+K, « > cata » annonce les nouveautés et ouvre le catalogue.
    await browser.keys(["Control", "k"]);
    const palette = browser.$(".palette__input");
    await palette.waitForDisplayed({ timeout: 10_000 });
    await palette.setValue("> cata");
    await browser.waitUntil(async () => (await textOf(".palette__hit")).includes("3 nouveautés"), {
      timeout: 15_000,
      timeoutMsg: "« Catalogue des étapes », 3 nouveautés attendues",
    });
    await screenshot(browser, "v6-catalogue-nouveautes");
    await clickText(".palette__hit", "Catalogue des étapes");
    await browser.$(".catalog__table").waitForDisplayed({ timeout: 10_000 });
    const filters = await browser.execute(() =>
      Array.from(document.querySelectorAll(".catalog .segments__item")).map((t) =>
        t.textContent.replace(/\s+/g, " ").trim(),
      ),
    );
    expect(filters).toEqual(["Toutes 9", "Dans le projet 3", "Mises à jour 0", "Nouvelles 3"]);
    expect(existsSync(path.join(sandbox.dataDir, "steps", "catalogue.json"))).toBe(true);
    await screenshot(browser, "v6-catalogue");

    // Fiche de Kafka, puis « Ajouter au projet » : la version est écrite dans le projet.
    await clickText(".catalog__name", "Kafka");
    await browser.waitUntil(
      async () => (await browser.$(".detail h2").getText()).startsWith("Kafka"),
      { timeout: 5_000, timeoutMsg: "fiche de Kafka attendue" },
    );
    await screenshot(browser, "v6-catalogue-fiche");
    await clickText(".detail button", "Ajouter au projet");
    await browser.waitUntil(
      () =>
        /kafka: ['"]?1\.0\.2/.test(
          readFileSync(path.join(project(), "opencollection.yml"), "utf8"),
        ),
      { timeout: 10_000, timeoutMsg: "épinglage de Kafka attendu dans opencollection.yml" },
    );
    await clickText(".toast button", "Annuler");
    await browser.waitUntil(
      () =>
        !/kafka: ['"]?1\.0\.2/.test(
          readFileSync(path.join(project(), "opencollection.yml"), "utf8"),
        ),
      { timeout: 10_000, timeoutMsg: "épinglage retiré attendu" },
    );
    // « Vérifier maintenant » sans source configurée : l'index embarqué reste.
    await clickText(".catalog button", "Vérifier maintenant");
    await browser.waitUntil(
      async () => (await browser.$(".toast").getText()).includes("pas configurée"),
      { timeout: 10_000, timeoutMsg: "réponse de « Vérifier maintenant » attendue" },
    );
    await browser.$("main .catalog .page-bar__crumb").click();
  });
});

describe("Version 6, lot B - Nature SQL (2.1-a ter)", () => {
  /** Ce que le faux serveur PostgreSQL a reçu : requête préparée et paramètres. */
  const received = { query: "", params: [] as string[], password: "" };
  let pg: TcpServer;
  let port = 0;

  function message(tag: string, body: Buffer = Buffer.alloc(0)): Buffer {
    const head = Buffer.alloc(5);
    head.write(tag, 0, "latin1");
    head.writeInt32BE(body.length + 4, 1);
    return Buffer.concat([head, body]);
  }

  function int32(value: number): Buffer {
    const out = Buffer.alloc(4);
    out.writeInt32BE(value);
    return out;
  }

  /** Lignes `orders` du faux serveur : `id` (int4), `status` (text), `total` (text, NULL). */
  function answer(): Buffer {
    const columns = [
      ["id", 23],
      ["status", 25],
      ["total", 25],
    ] as const;
    const description = [Buffer.from([0, columns.length])];
    for (const [name, oid] of columns) {
      const field = Buffer.alloc(18);
      field.writeInt32BE(oid, 6);
      field.writeInt16BE(-1, 10);
      field.writeInt32BE(-1, 12);
      description.push(Buffer.from(`${name}\0`), field);
    }
    const row = (cells: (string | null)[]): Buffer =>
      Buffer.concat([
        Buffer.from([0, cells.length]),
        ...cells.map((cell) =>
          cell === null ? int32(-1) : Buffer.concat([int32(cell.length), Buffer.from(cell)]),
        ),
      ]);
    return Buffer.concat([
      message("1"),
      message("2"),
      message("T", Buffer.concat(description)),
      message("D", row(["42", "PAID", "129.90"])),
      message("D", row(["43", "PENDING", null])),
      message("C", Buffer.from("SELECT 2\0")),
      message("Z", Buffer.from("I")),
    ]);
  }

  beforeAll(async () => {
    pg = createTcpServer((socket) => {
      let data = Buffer.alloc(0);
      let started = false;
      socket.on("data", (chunk: Buffer) => {
        data = Buffer.concat([data, chunk]);
        for (;;) {
          if (!started) {
            if (data.length < 4 || data.length < data.readInt32BE(0)) return;
            data = data.subarray(data.readInt32BE(0));
            started = true;
            socket.write(message("R", int32(3)));
            continue;
          }
          if (data.length < 5 || data.length < data.readInt32BE(1) + 1) return;
          const tag = String.fromCharCode(data[0] ?? 0);
          const body = data.subarray(5, data.readInt32BE(1) + 1);
          data = data.subarray(data.readInt32BE(1) + 1);
          const strings = body.toString("utf8").split("\0");
          if (tag === "p") {
            received.password = strings[0] ?? "";
            socket.write(Buffer.concat([message("R", int32(0)), message("Z", Buffer.from("I"))]));
          } else if (tag === "P") {
            received.query = strings[1] ?? "";
          } else if (tag === "B") {
            // Portail et instruction vides, aucun format, puis les paramètres.
            let at = 4;
            const count = body.readInt16BE(at);
            at += 2;
            received.params = [];
            for (let i = 0; i < count; i++) {
              const length = body.readInt32BE(at);
              at += 4;
              received.params.push(body.subarray(at, at + length).toString("utf8"));
              at += length;
            }
          } else if (tag === "S") {
            socket.write(answer());
          } else if (tag === "X") {
            socket.end();
          }
        }
      });
      socket.on("error", () => undefined);
    });
    await new Promise<void>((resolve) => {
      pg.listen(0, "127.0.0.1", () => {
        resolve();
      });
    });
    port = (pg.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      pg.close(() => {
        resolve();
      });
    });
  });

  /** Remplit le champ `label` du formulaire de la nature. */
  async function setField(label: string, value: string): Promise<void> {
    await browser.execute(
      (name, text) => {
        const tag = Array.from(document.querySelectorAll("main .nature-form__label")).find(
          (l) => l.textContent.trim() === name,
        );
        const field = document.getElementById(tag?.getAttribute("for") ?? "");
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
          throw new Error(`champ « ${name} » introuvable`);
        }
        field.value = text;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      },
      label,
      value,
    );
  }

  it("une requête SQL collée est reconnue et exécutée par le module WASM : lignes reçues", async () => {
    await chooseWorkspace("Tous les projets");
    await browser.execute((value) => {
      const input = document.querySelector<HTMLInputElement>("main .try__input");
      if (!input) throw new Error("entrée « Essayer une étape » introuvable");
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, "SELECT status, total FROM orders WHERE id = :id");
    await browser.waitUntil(
      async () =>
        (await textOf("main .try__status")) === "Reconnu : une requête sur une base de données.",
      { timeout: 10_000, timeoutMsg: "nature SQL reconnue attendue" },
    );
    await setField("Connexion", `127.0.0.1:${String(port)}/boutique`);
    await setField("Utilisateur", "recette");
    await setField("Mot de passe", "motdepasse");
    await setField("Paramètres", ":id = 42");
    await clickText("main .try__form button", "Essayer");
    await browser.$("main .run__table").waitForDisplayed({ timeout: 15_000 });
    expect(await browser.$("main .run__summary").getText()).toMatch(/^2 lignes · \d+ ms$/);
    const cells = await browser.execute(() =>
      Array.from(document.querySelectorAll("main .run__table tbody tr")).map((r) =>
        Array.from(r.querySelectorAll("td")).map((c) => c.textContent.trim()),
      ),
    );
    expect(cells).toEqual([
      ["42", "PAID", "129.90"],
      ["43", "PENDING", "NULL"],
    ]);
    // Le module a préparé la requête : `:id` devient `$1`, sa valeur part à part.
    expect(received).toEqual({
      query: "SELECT status, total FROM orders WHERE id = $1",
      params: ["42"],
      password: "motdepasse",
    });
    // La notification de « Vérifier maintenant » (lot A) ne doit pas couvrir les lignes.
    await browser.execute(() => {
      document.querySelectorAll<HTMLElement>(".toast__close").forEach((b) => {
        b.click();
      });
    });
    await screenshot(browser, "v6-sql-essai");
    // R5 : une autre adresse que la connexion n'est jamais ouverte (ici, aucune base saisie).
    await setField("Connexion", "");
    await clickText("main .try__form button", "Essayer");
    await browser.waitUntil(async () => await browser.$("main .run__message").isExisting(), {
      timeout: 10_000,
      timeoutMsg: "échec attendu sans connexion",
    });
    await browser.$("main .try__input").click();
    await browser.keys("Escape");
  });
});

describe("Version 6, lot E - Nature Kafka (2.1-a quater)", () => {
  let kafka: FakeKafka;

  beforeAll(async () => {
    kafka = await startFakeKafka("orders.paid");
  });

  afterAll(async () => {
    await kafka.close();
  });

  /** Remplit le champ `label` du formulaire de la nature. */
  async function setField(label: string, value: string): Promise<void> {
    await browser.execute(
      (name, text) => {
        const tag = Array.from(document.querySelectorAll("main .nature-form__label")).find(
          (l) => l.textContent.trim() === name,
        );
        const field = document.getElementById(tag?.getAttribute("for") ?? "");
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
          throw new Error(`champ « ${name} » introuvable`);
        }
        field.value = text;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      },
      label,
      value,
    );
  }

  async function summary(pattern: RegExp, what: string): Promise<void> {
    await browser.waitUntil(
      async () => {
        const el = browser.$("main .run__summary");
        return (await el.isExisting()) && pattern.test(await el.getText());
      },
      { timeout: 15_000, timeoutMsg: what },
    );
  }

  it("publier puis attendre le message qui correspond, par le module WASM (NA3)", async () => {
    await chooseWorkspace("Tous les projets");
    await browser.$("main .try__nature").click();
    await waitForAny('[role="menuitemradio"]', "natures attendues");
    await clickText('[role="menuitemradio"]', "Kafka");
    await browser
      .$('main [role="group"][aria-label="Formulaire de la nature Kafka"]')
      .waitForDisplayed();
    await browser.execute((value) => {
      const input = document.querySelector<HTMLInputElement>("main .try__input");
      if (!input) throw new Error("entrée « Essayer une étape » introuvable");
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, "orders.paid");
    // Publier : la clé choisit la partition, le contenu part tel quel.
    await chooseInNature("Publier");
    await setField("Serveurs", `127.0.0.1:${String(kafka.port)}`);
    await setField("Clé", "ord_8812");
    await setField("Contenu", '{"id":"ord_8812","status":"PAID"}');
    await clickText("main .try__form button", "Essayer");
    await summary(/^Publié · partition 0 · offset 0 · \d+ ms$/, "message publié attendu");
    expect(kafka.log).toEqual([{ key: "ord_8812", value: '{"id":"ord_8812","status":"PAID"}' }]);
    // Attendre depuis le début du topic le message payé de cette commande.
    await chooseInNature("Attendre");
    await chooseInNature("Début du topic");
    await setField("Message attendu si", "value.status = PAID");
    await clickText("main .try__form button", "Essayer");
    await summary(/^Message reçu · partition 0 · offset 0 · /, "message reçu attendu");
    const cells = await browser.execute(() =>
      Array.from(document.querySelectorAll("main .run__table tbody td")).map((c) =>
        c.textContent.trim(),
      ),
    );
    expect(cells).toEqual(["0", "0", "ord_8812", '{"id":"ord_8812","status":"PAID"}']);
    await browser.execute(() => {
      document.querySelectorAll<HTMLElement>(".toast__close").forEach((b) => {
        b.click();
      });
    });
    await screenshot(browser, "v6-kafka-essai");
    // Rien ne correspond : l'échec dit ce qui a été lu.
    await setField("Message attendu si", "value.status = CANCELLED");
    await setField("Délai", "2 s");
    await clickText("main .try__form button", "Essayer");
    await browser.waitUntil(
      async () =>
        (await browser.$("main .run__message").isExisting()) &&
        (await browser.$("main .run__message").getText()).includes("1 message lu"),
      { timeout: 15_000, timeoutMsg: "échec « aucun message » attendu" },
    );
    await browser.$("main .try__input").click();
    await browser.keys("Escape");
  });
});

describe("Version 6, lot B2 - Nature Batch et étape du catalogue (2.1-a quinquies, 4.4-b)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");

  async function invoke(cmd: string, args: Record<string, unknown>): Promise<unknown> {
    return browser.execute(
      (name, payload) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => Promise<unknown> };
          }
        ).__TAURI_INTERNALS__.invoke(name, payload),
      cmd,
      args,
    );
  }

  it("une commande lancée depuis l'accueil montre son code de sortie et sa sortie", async () => {
    await chooseWorkspace("Tous les projets");
    await browser.$("main .try__nature").click();
    await waitForAny('[role="menuitemradio"]', "natures attendues");
    await clickText('[role="menuitemradio"]', "Batch");
    await browser
      .$('main [role="group"][aria-label="Formulaire de la nature Batch"]')
      .waitForDisplayed();
    await browser.execute((value) => {
      const input = document.querySelector<HTMLInputElement>("main .try__input");
      if (!input) throw new Error("entrée « Essayer une étape » introuvable");
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, "echo facturation terminée");
    await clickText("main .try__form button", "Essayer");
    await browser.$("main .run__output").waitForDisplayed({ timeout: 15_000 });
    expect(await browser.$("main .run__summary").getText()).toMatch(/^Code de sortie 0 · /);
    expect(await browser.$("main .run__output").getText()).toContain("facturation terminée");
    await browser.execute(() => {
      document.querySelectorAll<HTMLElement>(".toast__close").forEach((b) => {
        b.click();
      });
    });
    await screenshot(browser, "v6-batch-essai");
    await browser.$("main .try__input").click();
    await browser.keys("Escape");
  });

  it("une étape Batch d'un test se joue avec le test, sa sortie dans le résultat", async () => {
    const projectId = readState(sandbox).projects.find((p) => p.path === project())?.id;
    if (!projectId) throw new Error("projet boutique-tests introuvable");
    await invoke("steps_pin", { project: projectId, nature: "batch", version: "1.0.0" });
    const folder = (await invoke("tree_create_folder", {
      project: projectId,
      parent: "",
      name: "Traitements de nuit",
    })) as string;
    await invoke("flow_add_step", {
      project: projectId,
      path: folder,
      kind: "nature",
      placement: { kind: "end" },
      name: null,
      protocol: null,
      nature: "batch",
    });
    // Sortie de « Tous les projets » (essai précédent) : l'onglet du test se montre.
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await invoke("layout_open_selection", {
      content: { kind: "test", projectId, path: folder },
    });
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll(".step__name")).some((b) =>
            b.textContent.includes("Batch"),
          ),
        ),
      { timeout: 15_000, timeoutMsg: "étape Batch du test attendue" },
    );
    await clickText(".step__name", "Batch");
    await browser.$(".panel textarea.def__code").waitForDisplayed({ timeout: 10_000 });
    await browser.execute(() => {
      const area = document.querySelector<HTMLTextAreaElement>(".panel textarea.def__code");
      if (!area) throw new Error("commande de l'étape introuvable");
      area.value = "echo lot de nuit traité";
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // Enregistré seul : le schéma du test garde la commande, dans le projet.
    await browser.waitUntil(
      () =>
        readFileSync(path.join(project(), "opencollection.yml"), "utf8").includes(
          "echo lot de nuit traité",
        ),
      {
        timeout: 10_000,
        timeoutMsg: `commande de l'étape enregistrée attendue : ${readFileSync(path.join(project(), "opencollection.yml"), "utf8").slice(-1500)}`,
      },
    );
    await clickText(".test button", "Exécuter le test");
    const last = browser.$(".test__last");
    await browser.waitUntil(async () => (await last.getText()).startsWith("✓ Réussi"), {
      timeout: 20_000,
      timeoutMsg: "test Batch réussi attendu",
    });
    // Dans la liste, la durée seule : la sortie de la commande se lit à droite.
    const mark = await browser.execute(() => {
      const row = [...document.querySelectorAll(".step__row")].find((r) =>
        r.querySelector(".step__name")?.textContent.includes("Batch"),
      );
      return row?.querySelector(".step__mark")?.textContent.trim() ?? "";
    });
    expect(mark).toMatch(/^✓ [\d,]+ m?s/);
    await screenshot(browser, "v6-batch-etape");
  });
});

describe("Version 6, lots C et D - Étape IHM et enregistreur (4.3-h, 4.3-i)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  let server: Server;
  let url = "";

  beforeAll(async () => {
    // Page de paiement locale : « Payer » affiche « Paiement accepté » et une référence.
    server = createServer((_request, response) => {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(`<!doctype html><html lang="fr"><head><title>Paiement</title></head><body>
<label>Numéro de carte <input id="card"></label>
<label>Code <input id="code" type="password"></label>
<button onclick="document.getElementById('ok').hidden = false">Payer</button>
<p id="ok" hidden>Paiement accepté · <span id="ref">PAY-9921</span></p>
</body></html>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/pay`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  async function invoke(cmd: string, args: Record<string, unknown>): Promise<unknown> {
    return browser.execute(
      (name, payload) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => Promise<unknown> };
          }
        ).__TAURI_INTERNALS__.invoke(name, payload),
      cmd,
      args,
    );
  }

  /** Écrit dans le champ (ou la liste) nommé, comme une frappe. */
  async function setField(label: string, value: string): Promise<void> {
    await browser.$(`.panel [aria-label="${label}"]`).waitForDisplayed({ timeout: 10_000 });
    await browser.execute(
      (name, text) => {
        const field = document.querySelector<HTMLInputElement | HTMLSelectElement>(
          `.panel [aria-label="${name}"]`,
        );
        if (!field) throw new Error(`champ « ${name} » introuvable`);
        field.value = text;
        field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? "change" : "input"));
      },
      label,
      value,
    );
  }

  it("une étape IHM se joue dans le navigateur du poste, capture comprise", async () => {
    const projectId = readState(sandbox).projects.find((p) => p.path === project())?.id;
    if (!projectId) throw new Error("projet boutique-tests introuvable");
    await invoke("steps_pin", { project: projectId, nature: "ui", version: "0.9.0" });
    const folder = (await invoke("tree_create_folder", {
      project: projectId,
      parent: "",
      name: "Paiement en ligne",
    })) as string;
    await invoke("flow_add_step", {
      project: projectId,
      path: folder,
      kind: "nature",
      placement: { kind: "end" },
      name: null,
      protocol: null,
      nature: "ui",
    });
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await invoke("layout_open_selection", {
      content: { kind: "test", projectId, path: folder },
    });
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll(".step__name")).some((b) =>
            b.textContent.includes("Parcours dans le navigateur"),
          ),
        ),
      { timeout: 15_000, timeoutMsg: "étape IHM du test attendue" },
    );
    await clickText(".step__name", "Parcours dans le navigateur");
    await setField("Adresse de l'action 1", url);
    await clickText(".panel button", "+ Action");
    await setField("Cible de l'action 2", "Payer");
    await clickText(".panel button", "+ Action");
    await setField("Action 3", "check");
    await setField("Texte attendu de l'action 3", "Paiement accepté");
    await clickText(".panel button", "+ Action");
    await setField("Action 4", "read");
    await setField("Cible de l'action 4 par", "css");
    await setField("Cible de l'action 4", "#ref");
    await setField("Variable lue par l'action 4", "paymentRef");
    // Enregistré seul : le schéma du test garde les actions, dans le projet.
    await browser.waitUntil(
      () => readFileSync(path.join(project(), "opencollection.yml"), "utf8").includes("paymentRef"),
      { timeout: 10_000, timeoutMsg: "actions de l'étape IHM enregistrées attendues" },
    );
    await screenshot(browser, "v6-ihm-etape");
    await clickText(".test button", "Exécuter le test");
    const last = browser.$(".test__last");
    await browser.waitUntil(async () => (await last.getText()).startsWith("✓ Réussi"), {
      timeout: 40_000,
      timeoutMsg: "test IHM réussi attendu",
    });
    // La capture de la dernière action arrive du poste, en image.
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Boolean(
            document
              .querySelector<HTMLImageElement>(".panel img")
              ?.src.startsWith("data:image/png;base64,"),
          ),
        ),
      { timeout: 10_000, timeoutMsg: "capture de l'étape IHM attendue" },
    );
    expect(await browser.$(".panel").getText()).toContain("PAY-9921");
    await screenshot(browser, "v6-ihm-execution");
  });

  /** Adresse DevTools de la page ouverte par l'enregistreur (profil temporaire le plus récent). */
  async function recorderPage(): Promise<string> {
    const profiles = readdirSync(tmpdir())
      .filter((name) => name.startsWith("arnod-ihm-"))
      .map((name) => path.join(tmpdir(), name))
      .filter((dir) => existsSync(path.join(dir, "DevToolsActivePort")))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    const profile = profiles[0];
    if (!profile) throw new Error("navigateur de l'enregistreur introuvable");
    const port = readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0];
    const pages = (await (await fetch(`http://127.0.0.1:${String(port)}/json/list`)).json()) as {
      type: string;
      url: string;
      webSocketDebuggerUrl: string;
    }[];
    const target = pages.find((p) => p.type === "page" && p.url.startsWith(url));
    if (!target) throw new Error(`page enregistrée introuvable : ${JSON.stringify(pages)}`);
    return target.webSocketDebuggerUrl;
  }

  /** Gestes « faits » dans la page enregistrée, par son protocole DevTools. */
  async function gesturesIn(socketUrl: string, expression: string): Promise<void> {
    const socket = new WebSocket(socketUrl);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => {
        resolve();
      });
      socket.addEventListener("error", () => {
        reject(new Error("DevTools injoignable"));
      });
    });
    const answered = new Promise<void>((resolve) => {
      socket.addEventListener("message", (event) => {
        if ((JSON.parse(String(event.data)) as { id?: number }).id === 1) resolve();
      });
    });
    socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression } }));
    await answered;
    socket.close();
  }

  it("les gestes faits dans le navigateur deviennent des actions (IH3, R9)", async () => {
    await clickText(".panel button", "Définition").catch(() => undefined);
    await clickText(".panel button", "Enregistrer dans le navigateur");
    const live = browser.$(".panel .ui-step__live");
    await browser.waitUntil(async () => (await live.getText()).includes(" dans "), {
      timeout: 30_000,
      timeoutMsg: "enregistrement en cours attendu",
    });
    await gesturesIn(
      await recorderPage(),
      `(() => {
        const set = (id, value) => {
          const field = document.getElementById(id);
          field.value = value;
          field.dispatchEvent(new Event('change', { bubbles: true }));
        };
        set('card', '4242 4242');
        set('code', '0000');
        document.querySelector('button').click();
      })()`,
    );
    await browser.waitUntil(async () => (await live.getText()).endsWith("3 gestes"), {
      timeout: 10_000,
      timeoutMsg: "trois gestes enregistrés attendus",
    });
    await screenshot(browser, "v6-ihm-enregistrement");
    await clickText(".panel button", "Arrêter");
    await browser.waitUntil(
      () => readFileSync(path.join(project(), "opencollection.yml"), "utf8").includes("{{code}}"),
      { timeout: 10_000, timeoutMsg: "gestes enregistrés dans le schéma attendus" },
    );
    const yml = readFileSync(path.join(project(), "opencollection.yml"), "utf8");
    // Le mot de passe n'est jamais lu : seule la variable est écrite.
    expect(yml).not.toContain("0000");
    expect(yml).toContain("4242 4242");
    expect(await browser.$(".toast").getText()).toContain("{{code}}");
  });
});

describe("Version 5, lot D - Mocks (3.5-a à 3.5-d)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  let url = "";

  beforeAll(() => {
    // Contrat écrit hors d'Arnod, comme par Git.
    mkdirSync(path.join(project(), "contracts"), { recursive: true });
    cpSync(
      path.join(
        import.meta.dirname,
        "..",
        "src-tauri",
        "core",
        "src",
        "mock",
        "fixtures",
        "api-paiements.yaml",
      ),
      path.join(project(), "contracts", "api-paiements.yaml"),
    );
  });

  afterAll(async () => {
    // Un mock oublié garderait son port jusqu'à la fin de la suite.
    await browser.execute(() =>
      (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke: (cmd: string) => Promise<unknown> };
        }
      ).__TAURI_INTERNALS__.invoke("mock_stop_all"),
    );
  });

  it("crée un mock d'après le contrat, le démarre et répond comme le service", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll("aside .contract-row__main")).some((b) =>
            b.textContent.includes("API Paiements"),
          ),
        ),
      { timeout: 15_000, timeoutMsg: "contrat « API Paiements » attendu" },
    );
    await clickText("aside .contract-row__main", "API Paiements");
    await chooseInContractMenu("Créer un mock");
    await browser.$("dialog[open] .new-mock").waitForDisplayed({ timeout: 10_000 });
    await browser.waitUntil(
      async () => (await browser.$$("dialog[open] .new-mock__endpoint").length) === 3,
      { timeout: 10_000, timeoutMsg: "endpoints simulés attendus" },
    );
    await screenshot(browser, "v5-nouveau-mock");
    await clickText("dialog[open] button", "Créer et démarrer");
    await browser.$(".mock__state--on").waitForDisplayed({ timeout: 15_000 });
    url = await browser.execute(
      () => document.querySelector(".mock__url code")?.textContent.trim() ?? "",
    );
    expect(url).toMatch(/^http:\/\/localhost:\d+\/v1$/);
    await screenshot(browser, "v5-mock");

    // Le mock répond l'exemple du contrat, et 404 en listant ce qu'il simule.
    const created = await fetch(`${url}/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: "cmd_1", amount: 120, currency: "EUR" }),
    });
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ id: "pay_9Xk1" });
    const missing = await fetch(`${url}/payments/pay_9Xk1/capture`, { method: "POST" });
    expect(missing.status).toBe(404);
    expect(await missing.text()).toContain("Non simulé");

    // L'environnement pointe sur le mock.
    const envs = readdirSync(path.join(project(), "environments"));
    expect(
      envs.some((f) => readFileSync(path.join(project(), "environments", f), "utf8").includes(url)),
    ).toBe(true);
  });

  it("montre les appels en direct dans le journal, et la barre d'état les mocks actifs", async () => {
    await clickText(".mock__tab", "Journal");
    await browser.waitUntil(async () => (await browser.$$(".journal__row").length) >= 2, {
      timeout: 10_000,
      timeoutMsg: "appels du journal attendus",
    });
    await clickText(".journal__filters label", "Sans endpoint");
    await browser.waitUntil(async () => (await browser.$$(".journal__row").length) === 1, {
      timeout: 5_000,
      timeoutMsg: "appel sans endpoint attendu",
    });
    await screenshot(browser, "v5-mock-journal");
    expect(await browser.$(".mocks-status__toggle").getText()).toContain("1 mock actif");
    await browser.$(".mocks-status__toggle").click();
    await browser.$(".mocks-status__panel").waitForDisplayed({ timeout: 5_000 });
    await screenshot(browser, "v5-mocks-actifs");
    await clickText(".mocks-status__actions button", "Tout arrêter");
    await browser.$(".mocks-status").waitForExist({ reverse: true, timeout: 10_000 });
    await expect(fetch(`${url}/payments`, { method: "POST" })).rejects.toThrow();
  });
});

describe("Version 5, lot A - Étape SOAP (4.3-f)", () => {
  let server: Server;
  let url = "";
  const actions: string[] = [];
  const envelopes: string[] = [];
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const folder = () => path.join(project(), "Crédit V5");
  /** Fichier de l'étape SOAP créée dans le test, s'il existe. */
  const soapFile = (): string | undefined =>
    readdirSync(folder()).find(
      (f) =>
        f.endsWith(".yml") &&
        f !== "ping.yml" &&
        readFileSync(path.join(folder(), f), "utf8").includes("CheckCredit"),
    );

  beforeAll(async () => {
    server = createServer((request, response) => {
      if (request.method === "POST" && request.url === "/ws/scoring") {
        actions.push(String(request.headers.soapaction ?? ""));
        let body = "";
        request.on("data", (chunk: Buffer) => {
          body += chunk.toString("utf8");
        });
        request.on("end", () => {
          envelopes.push(body);
          response.writeHead(200, { "Content-Type": "text/xml; charset=utf-8" });
          response.end(
            '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><CheckCreditResponse xmlns="urn:exemple:scoring"><creditOk>true</creditOk><score>712</score></CheckCreditResponse></soap:Body></soap:Envelope>',
          );
        });
      } else {
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end('{"ok":true}');
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    // Contrat WSDL et test d'une étape, écrits hors d'Arnod comme par Git.
    const wsdl = readFileSync(
      path.join(
        import.meta.dirname,
        "..",
        "src-tauri",
        "core",
        "src",
        "contract",
        "fixtures",
        "scoring.wsdl",
      ),
      "utf8",
    ).replace("https://scoring.exemple.test", url);
    mkdirSync(path.join(project(), "contracts"), { recursive: true });
    writeFileSync(path.join(project(), "contracts", "scoring.wsdl"), wsdl);
    mkdirSync(folder(), { recursive: true });
    writeFileSync(
      path.join(folder(), "ping.yml"),
      `info:\n  name: Ping\n  type: http\n  seq: 1\nhttp:\n  method: GET\n  url: ${url}/ping\n`,
    );
  });

  afterAll(() => closeServer(server));

  it("une étape SOAP prend son service et son opération du WSDL, puis se joue", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.waitUntil(
      () =>
        browser.execute(
          () => document.querySelector('aside [role="treeitem"][data-path="Crédit V5"]') !== null,
        ),
      { timeout: 15_000, timeoutMsg: "test « Crédit V5 » attendu dans l'arborescence" },
    );
    await clickHidden('aside [role="treeitem"][data-path="Crédit V5"]');
    await browser.$(".test").waitForDisplayed({ timeout: 10_000 });

    // Q3 : la nature SOAP est une étape requête, choisie dans la famille Appels ; son service et
    // son opération se choisissent sous l'adresse, tant qu'elle n'est pas écrite (PT7).
    await addStep("soap");
    /** Choisit `value` dans la liste de libellé `label`, une fois qu'elle la propose. */
    const chooseOption = (label: string, value: string) =>
      browser.waitUntil(
        () =>
          browser.execute(
            (l, v) => {
              const named = Array.from(
                document.querySelectorAll<HTMLLabelElement>(".test .operation__label"),
              ).find((e) => e.textContent.trim() === l);
              const select = named?.control;
              if (!(select instanceof HTMLSelectElement)) return false;
              if (!Array.from(select.options).some((o) => o.value === v)) return false;
              select.value = v;
              select.dispatchEvent(new Event("change", { bubbles: true }));
              return true;
            },
            label,
            value,
          ),
        { timeout: 10_000, timeoutMsg: `« ${value} » attendu dans « ${label} »` },
      );
    await chooseOption("Service", "contracts/scoring.wsdl");
    await chooseOption("Opération", "CheckCredit");
    await browser.waitUntil(
      async () => (await browser.$(".test .editor__name input").getValue()) === "CheckCredit",
      { timeout: 10_000, timeoutMsg: "requête de CheckCredit attendue" },
    );

    // Le fichier reste une requête OpenCollection http ; la partie SOAP va dans extensions.arnod.
    await browser.waitUntil(() => soapFile() !== undefined, {
      timeout: 10_000,
      timeoutMsg: "requête SOAP écrite attendue",
    });
    const file = path.join(folder(), soapFile() ?? "");
    expect(readFileSync(file, "utf8")).toContain("type: http");
    await browser.waitUntil(
      () =>
        readFileSync(path.join(project(), "opencollection.yml"), "utf8").includes(
          "urn:exemple:scoring#CheckCredit",
        ),
      { timeout: 10_000, timeoutMsg: "spécification SOAP dans extensions.arnod attendue" },
    );
    await screenshot(browser, "v5-etape-soap");

    // Adresse du WSDL écrite en dur (l'environnement du bac à sable vise un autre serveur).
    writeFileSync(file, readFileSync(file, "utf8").replace("{{baseUrl}}", url));
    await browser.pause(1_000);
    await clickText(".test button", "Exécuter le test");
    await browser.waitUntil(
      async () => (await browser.$(".test__last").getText()).startsWith("✓ Réussi"),
      { timeout: 15_000, timeoutMsg: "test SOAP réussi attendu" },
    );
    expect(actions).toContain('"urn:exemple:scoring#CheckCredit"');
  });

  it("WS-Security remplace l'authentification et s'ajoute à l'enveloppe envoyée (3.4-c)", async () => {
    await openTreeRequest("CheckCredit");
    await clickText(".request-pane .editor__tab", "Auth");
    await browser.$(".request-pane .auth select").waitForExist({ timeout: 10_000 });
    await browser.execute(() => {
      const select = document.querySelector<HTMLSelectElement>(".request-pane .auth select");
      if (!select) throw new Error("type d'authentification introuvable");
      select.value = "wsse";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await browser.$(".request-pane .wsse").waitForExist({ timeout: 5_000 });
    const fields = await browser.$$(".request-pane .auth .field input");
    await fields[0]?.setValue("agence");
    await fields[1]?.setValue("pa55-agence");
    const file = path.join(folder(), soapFile() ?? "");
    // Un mot de passe en clair n'est écrit qu'une fois le choix fait (4.2-c).
    await browser.$(".request-pane .secret").waitForDisplayed({ timeout: 10_000 });
    expect(readFileSync(file, "utf8")).not.toContain("pa55-agence");
    await clickText(".request-pane .secret button", "Laisser dans");
    await browser.waitUntil(() => readFileSync(file, "utf8").includes("type: wsse"), {
      timeout: 10_000,
      timeoutMsg: "authentification wsse enregistrée attendue",
    });
    await screenshot(browser, "v5-ws-security");
    const before = envelopes.length;
    await clickText(".request-pane button", "Envoyer");
    await browser.waitUntil(() => envelopes.length > before, {
      timeout: 15_000,
      timeoutMsg: "enveloppe reçue attendue",
    });
    const received = envelopes.at(-1) ?? "";
    expect(received).toContain("<wsse:Username>agence</wsse:Username>");
    expect(received).toContain("#PasswordDigest");
    expect(received).not.toContain("pa55-agence");
    expect(received).toContain("<wsu:Timestamp");
  });
});

describe("Version 4 - Tests en schéma, données, Avant / Après et templates", () => {
  let server: Server;
  let url = "";
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const rootFile = () => readFileSync(path.join(project(), "opencollection.yml"), "utf8");

  beforeAll(async () => {
    const names: Record<string, string> = { FR: "France", DE: "Allemagne", IT: "Italia" };
    server = createServer((request, response) => {
      const json = (status: number, body: unknown): void => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(body));
      };
      const pays = /^\/pays\/([A-Z]{2})$/.exec(request.url ?? "");
      if (request.method === "POST" && request.url === "/commandes") {
        json(201, { id: "cmd_1" });
      } else if (request.method === "GET" && request.url === "/commandes/cmd_1") {
        json(200, { id: "cmd_1", statut: "payée" });
      } else if (request.method === "GET" && pays?.[1] && names[pays[1]]) {
        json(200, { code: pays[1], nom: names[pays[1]] });
      } else json(404, { message: "absent" });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;

    // Fichiers écrits hors d'Arnod, comme par Git : un test de deux étapes, une requête seule jouée
    // par cas d'un jeu de données (CSV de données/), un dossier qui range un test.
    const write = (file: string, text: string): void => {
      mkdirSync(path.dirname(path.join(project(), file)), { recursive: true });
      writeFileSync(path.join(project(), file), text);
    };
    write(
      "Parcours V4/creer.yml",
      `info:\n  name: Créer la commande\n  type: http\n  seq: 1\nhttp:\n  method: POST\n  url: ${url}/commandes\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: "201"\n  actions:\n    - type: set-variable\n      phase: after-response\n      selector:\n        expression: res.body.id\n        method: jsonq\n      variable:\n        name: cmd.id\n        scope: runtime\n`,
    );
    write(
      "Parcours V4/lire.yml",
      `info:\n  name: Lire la commande\n  type: http\n  seq: 2\nhttp:\n  method: GET\n  url: ${url}/commandes/{{cmd.id}}\nruntime:\n  assertions:\n    - expression: res.body.statut\n      operator: eq\n      value: payée\n`,
    );
    write(
      "lire-un-pays.yml",
      `info:\n  name: Lire un pays\n  type: http\n  seq: 1\n  tags:\n    - "data:données/pays.csv"\nhttp:\n  method: GET\n  url: ${url}/pays/{{code}}\nruntime:\n  assertions:\n    - expression: res.body.nom\n      operator: eq\n      value: "{{attendu}}"\n`,
    );
    write("données/pays.csv", "code,attendu\nFR,France\nDE,Allemagne\nIT,Italie\n");
    write(
      "Suite V4/Achat/payer.yml",
      `info:\n  name: Payer\n  type: http\n  seq: 1\nhttp:\n  method: GET\n  url: ${url}/pays/{{pays}}\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: "200"\n`,
    );
  });

  afterAll(async () => {
    await closeServer(server);
  });

  /** Étapes de l'onglet du test : numéro, nom et dernier résultat. */
  function steps() {
    return browser.execute(() =>
      Array.from(document.querySelectorAll(".test .step")).map((step) => ({
        name: step.querySelector(".step__name")?.textContent.trim() ?? "",
        mark: step.querySelector(".step__mark")?.textContent.trim() ?? "",
      })),
    );
  }

  /** Change la valeur d'un champ et émet l'événement que le composant écoute. */
  async function fill(selector: string, value: string, event = "input"): Promise<void> {
    await browser.execute(
      (css, text, type) => {
        const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(css);
        if (!field) throw new Error(`champ « ${css} » introuvable`);
        field.value = text;
        field.dispatchEvent(new Event(type, { bubbles: true }));
      },
      selector,
      value,
      event,
    );
  }

  /** Choisit une nature dans le sélecteur d'étape ouvert (choix à la pression du bouton). */
  async function pick(label: string): Promise<void> {
    await browser.$(".picker").waitForExist({ timeout: 5_000 });
    await browser.execute((text) => {
      const option = Array.from(document.querySelectorAll(".picker__option")).find(
        (o) => o.querySelector(".picker__kind")?.textContent.trim() === text,
      );
      if (!option) throw new Error(`nature « ${text} » absente du sélecteur`);
      option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    }, label);
  }

  async function openFolder(name: string): Promise<void> {
    await browser.waitUntil(
      () =>
        browser.execute(
          (n) => document.querySelector(`aside [role="treeitem"][data-path="${n}"]`) !== null,
          name,
        ),
      { timeout: 15_000, timeoutMsg: `dossier « ${name} » attendu dans l'arborescence` },
    );
    await clickHidden(`aside [role="treeitem"][data-path="${name}"]`);
  }

  it("une étape Script s'ajoute au test et lit vars, response et assert() (4.3-a, 4.3-c, 4.3-g)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await openFolder("Parcours V4");
    await browser.$(".test").waitForDisplayed({ timeout: 10_000 });
    await browser.waitUntil(async () => (await steps()).length === 2, {
      timeoutMsg: "deux étapes attendues",
    });

    // « + Étape » ajoute une requête ; son « ▾ », une autre nature, cherchée au clavier (PT6).
    await addStep("script");
    await browser.$(".panel .def__code").waitForExist({ timeout: 10_000 });
    await fill(
      ".panel .def__code",
      'assert(response.body.statut === "payée", "commande payée");\nvars.set("verifiee", vars["cmd.id"]);\n',
    );
    await browser.waitUntil(() => rootFile().includes("verifiee"), {
      timeout: 10_000,
      timeoutMsg: "schéma du test écrit dans opencollection.yml attendu",
    });
    expect((await steps()).map((s) => s.name)).toEqual([
      "Créer la commande",
      "Lire la commande",
      "Nouveau script",
    ]);
    await screenshot(browser, "v4-etape-script");

    await clickText(".test button", "Exécuter le test");
    await browser.waitUntil(
      async () => (await browser.$(".test__last").getText()).startsWith("✓ Réussi"),
      { timeout: 15_000, timeoutMsg: "test réussi attendu" },
    );
    await browser.waitUntil(async () => (await steps()).every((s) => s.mark.startsWith("✓")), {
      timeout: 10_000,
      timeoutMsg: "résultats des étapes attendus",
    });
    await screenshot(browser, "v4-test-liste");

    // Une étape requête s'ouvre dans l'éditeur, réponse du run comprise (PT3, PT4 ; 4.3-c, 4.3-d).
    await clickText(".test .step__name", "Lire la commande");
    await browser.waitUntil(
      async () =>
        (await browser.$(".test .editor__name input").getValue()) === "Lire la commande" &&
        (await browser.$(".test .result__code").getText()).startsWith("200"),
      { timeout: 10_000, timeoutMsg: "réponse de l'étape au dernier run attendue" },
    );
    await screenshot(browser, "v4-etape-choisie");
    await chooseInRow("response", "Envoyé");
    await browser.waitUntil(
      () =>
        browser.execute(
          () => document.querySelector(".test .sent")?.textContent.includes("cmd.id") === true,
        ),
      { timeoutMsg: "variable cmd.id envoyée par l'étape attendue" },
    );
    await screenshot(browser, "v4-etape-executee");
    await chooseInRow("response", "Réponse");
  });

  it("« Utiliser dans » passe une valeur reçue à une étape qui suit, la variable qui la lit déjà reprise (PT10, R7)", async () => {
    const file = () => readFileSync(path.join(project(), "Parcours V4", "creer.yml"), "utf8");
    await clickText(".test .step__name", "Créer la commande");
    await browser.$('.test .code [data-path="$.id"]').waitForDisplayed({ timeout: 10_000 });
    // La valeur est déjà lue par « cmd.id » : elle est reprise, rien n'est créé (R7).
    await browser.$('.test .code [data-path="$.id"]').click();
    await browser.$(".value-menu").waitForDisplayed();
    await screenshot(browser, "v4-valeur-menu");
    // Un vrai clic : le presse-papiers n'accepte que pendant un geste.
    await browser.$(".value-menu__steps").$("button*=Lire la commande").click();
    await browser.waitUntil(
      async () =>
        (await toastText(browser)).includes(
          "{{cmd.id}} copiée : collez-la dans « Lire la commande »",
        ),
      { timeoutMsg: "variable copiée annoncée attendue" },
    );
    // L'étape s'ouvre, le curseur au bout de son adresse, prête à recevoir la variable copiée.
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const field = document.activeElement as HTMLInputElement | null;
          return (
            field?.classList.contains("editor__url") === true &&
            field.value.endsWith("/commandes/{{cmd.id}}")
          );
        }),
      { timeout: 10_000, timeoutMsg: "curseur dans l'adresse de l'étape suivante attendu" },
    );
    expect(await shownStep()).toBe("Lire la commande");
    expect(file().match(/name: cmd\.id/g)).toHaveLength(1);
  });

  it("le schéma montre le chemin suivi ; « + » sur un lien insère une étape, annulable (4.3-b, 4.3-d, 4.3-b bis, 4.3-b quater)", async () => {
    await browser.$(".test__bar .page-bar__more").click();
    await browser.$('.test__bar [role="menu"]').waitForDisplayed({ timeout: 5_000 });
    await screenshot(browser, "v4-test-menu");
    await clickText('.test__bar [role^="menuitem"]', "Voir en schéma");
    await browser.$(".diagram").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$$(".node").length).toBe(3);
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll(".node")).every((n) =>
            n.classList.contains("node--ok"),
          ),
        ),
      { timeoutMsg: "nœuds réussis attendus" },
    );
    await screenshot(browser, "v4-test-schema");

    await clickHidden('.edge__plus[aria-label*="« Créer la commande » et « Lire la commande »"]');
    await screenshot(browser, "v4-inserer");
    await pick("Condition");
    await browser.waitUntil(async () => (await browser.$$(".node").length) === 4, {
      timeoutMsg: "étape insérée attendue",
    });
    await browser.$(".panel").waitForExist({ timeout: 5_000 });
    await screenshot(browser, "v4-insere");
    await browser.$(".panel__menu").click();
    await clickText('.panel [role="menuitem"]', "Annuler l'insertion");
    await browser.waitUntil(async () => (await browser.$$(".node").length) === 3, {
      timeoutMsg: "insertion annulée attendue",
    });
    await chooseInTestMenu("Voir en liste");
  });

  it("un jeu de données joue la requête une fois par cas, avec le résultat de chaque cas (4.7-a, 4.7-b)", async () => {
    await openTreeRequest("Lire un pays");
    // « Données » est rangé dans le « ⋯ » de l'envoi (RA3).
    await chooseInRow("send", "Données");
    await browser.$(".data__table").waitForExist({ timeout: 10_000 });
    expect(await browser.$$(".data__table tbody tr").length).toBe(3);
    // Les colonnes du tableau sont les variables de la requête : aucune n'est inconnue.
    await browser.pause(500);
    expect(
      await browser.execute(() =>
        (document.querySelector(".request-pane")?.textContent ?? "").includes("est inconnue"),
      ),
    ).toBe(false);
    await screenshot(browser, "v4-donnees");

    await clickText(".request-pane .editor__line button", "Envoyer");
    await browser.$(".cases").waitForExist({ timeout: 15_000 });
    await browser.waitUntil(
      async () => (await browser.$(".cases__head").getText()).includes("✕ 1"),
      { timeout: 15_000, timeoutMsg: "un cas en échec attendu" },
    );
    expect(await browser.$(".cases__ok").getText()).toBe("✓ 2");
    await screenshot(browser, "v4-cas");
  });

  it("les propriétés d'un dossier valent pour ses tests (4.8-a)", async () => {
    await openFolder("Suite V4");
    await browser.$(".folder").waitForDisplayed({ timeout: 10_000 });
    await clickText(".folder__view", "Propriétés");
    await clickText(".props button", "+ Propriété");
    await fill('.props input[aria-label="Nom de la propriété"]', "pays");
    await fill('.props input[aria-label="Valeur de la propriété"]', "FR");
    await clickText(".props button", "Ajouter");
    await browser.waitUntil(
      () => readFileSync(path.join(project(), "Suite V4", "folder.yml"), "utf8").includes("pays"),
      { timeout: 10_000, timeoutMsg: "propriété écrite dans folder.yml attendue" },
    );
    // Écrite dans request.variables du folder.yml, et montrée « défini ici ».
    expect(readFileSync(path.join(project(), "Suite V4", "folder.yml"), "utf8")).toMatch(
      /variables:[\s\S]*name: pays[\s\S]*value: FR/,
    );
    expect(await browser.$(".props").getText()).toContain("défini ici");
    await screenshot(browser, "v4-proprietes");
  });

  it("« Avant le dossier » se joue une fois avant ses tests (4.7-c)", async () => {
    // T12 : un onglet « Avant / Après » ; une phase vide est un bouton qui choisit la nature.
    await clickText(".folder__view", "Avant / Après");
    await browser.waitUntil(
      () => browser.execute(() => document.querySelectorAll(".hooks__new").length === 4),
      { timeout: 5_000, timeoutMsg: "quatre phases à ajouter attendues" },
    );
    await clickText(".hooks__new", "+ Avant le dossier");
    await clickText('[role="menuitem"]', "Variable");
    await browser.waitUntil(() => rootFile().includes("beforeAll"), {
      timeout: 10_000,
      timeoutMsg: "Avant du dossier écrit dans opencollection.yml attendu",
    });
    // Le fichier peut être écrit avant que la vue ne montre l'étape ajoutée.
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll(".hooks__name")).some((e) =>
            e.textContent.includes("Nouvelle variable"),
          ),
        ),
      { timeout: 10_000, timeoutMsg: "étape « Nouvelle variable » attendue dans l'Avant" },
    );
    await clickText(".hooks__name", "Nouvelle variable");
    await fill('.hooks__edit input[aria-label="Variable"]', "jeton", "change");
    await browser.waitUntil(() => rootFile().includes("jeton"), {
      timeout: 10_000,
      timeoutMsg: "variable de l'Avant enregistrée attendue",
    });
    await fill('.hooks__edit input[aria-label="Valeur"]', "abc", "change");
    await browser.waitUntil(() => rootFile().includes("abc"), {
      timeout: 10_000,
      timeoutMsg: "valeur de l'Avant enregistrée attendue",
    });

    await clickText(".folder button", "Exécuter le dossier");
    await browser.waitUntil(
      async () => (await browser.$(".run__progress").getText()).includes("réussi"),
      { timeout: 15_000, timeoutMsg: "run du dossier réussi attendu" },
    );
    await openFolder("Suite V4");
    await clickText(".folder__view", "Avant / Après");
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          (document.querySelector(".hooks__result")?.textContent ?? "").includes("Réussi"),
        ),
      { timeout: 15_000, timeoutMsg: "Avant du dossier réussi attendu" },
    );
    expect(
      await browser.execute(
        () => document.querySelector(".hooks__content")?.textContent.trim() ?? "",
      ),
    ).toBe("jeton = abc");
    await screenshot(browser, "v4-avant-apres");
  });

  it("« Plus » range les sections masquées ; un template se crée depuis un dossier (1.2-d bis, 4.8-b, 4.8-c, 4.8-d)", async () => {
    await clickHidden('aside button[aria-label^="Plus,"][aria-label$="de boutique-tests"]');
    await browser.$(".more__list").waitForExist({ timeout: 5_000 });
    expect(await browser.$(".more__list").getText()).toContain("Templates");
    await screenshot(browser, "v4-plus");
    await clickHidden('aside button[aria-label^="Plus,"][aria-label$="de boutique-tests"]');

    // T14 : dans le menu ⋯ de l'en-tête du dossier.
    await clickHidden('.folder [aria-label="Actions du dossier Suite V4"]');
    await clickText('[role="menuitem"]', "Créer un template de ce dossier");
    await browser.$(".tpl").waitForDisplayed({ timeout: 10_000 });
    await browser.waitUntil(async () => (await browser.$(".tpl").getText()).includes("pays"), {
      timeoutMsg: "paramètre « pays » détecté attendu",
    });
    await screenshot(browser, "v4-creer-template");
    await clickText(".tpl button", "Créer");
    await browser.$(".template").waitForDisplayed({ timeout: 10_000 });
    await browser.waitUntil(() => existsSync(path.join(project(), "templates", "Suite V4")), {
      timeoutMsg: "template rangé sous templates/ attendu",
    });
    expect(await browser.$("aside .templates").isExisting()).toBe(true);
    await screenshot(browser, "v4-template");

    await openFolder("Suite V4");
    await browser.waitUntil(
      async () =>
        (await browser.$$(".instance").length) > 0 &&
        (await browser.$(".instance").getText()).includes("pays"),
      { timeout: 10_000, timeoutMsg: "utilisation du template attendue" },
    );
    await screenshot(browser, "v4-utilisation");
  });
});

describe("Lot G - Démarrage et erreurs (0.3)", () => {
  const statePath = () => path.join(sandbox.dataDir, "arnod.json");

  it("un arnod.json illisible s'explique, intact, avec deux issues (0.3-b, 0.3-b ter)", async () => {
    const original = readFileSync(statePath(), "utf8");
    await browser.deleteSession();
    writeFileSync(statePath(), "{ pas du JSON");
    browser = await launchApp();

    await browser.$(".startup-problem").waitForDisplayed({ timeout: 10_000 });
    expect(await heading(browser)).toBe("L'état d'Arnod est illisible");
    expect(await textOf(".startup-problem__intact")).toContain("Rien n'a été modifié.");
    const buttons = await browser.execute(() =>
      Array.from(document.querySelectorAll(".startup-problem__option-button")).map((b) =>
        b.textContent.trim(),
      ),
    );
    expect(buttons).toEqual(["Repartir d'un état vide", "Réessayer"]);
    // Rien n'est écrit tant que l'utilisateur n'a pas choisi.
    expect(readFileSync(statePath(), "utf8")).toBe("{ pas du JSON");
    await screenshot(browser, "0.3-b-illisible");

    await browser.$(".startup-problem__toggle").click();
    await browser.$("#startup-problem-details").waitForDisplayed();
    expect(await textOf("#startup-problem-details")).toContain("corruptState");
    await screenshot(browser, "0.3-b-ter-details");

    await browser.$(".startup-problem__option-button*=Repartir").click();
    await browser.$(".startup-problem").waitForExist({ reverse: true, timeout: 10_000 });
    expect(await toastText(browser)).toContain("arnod.json.illisible");
    expect(readFileSync(path.join(sandbox.dataDir, "arnod.json.illisible"), "utf8")).toBe(
      "{ pas du JSON",
    );
    expect(readState(sandbox).projects).toEqual([]);

    // L'état d'origine remis en place, les projets reviennent.
    await browser.deleteSession();
    writeFileSync(statePath(), original);
    browser = await launchApp();
    expect(await browser.$(".startup-problem").isExisting()).toBe(false);
    expect(readState(sandbox).projects.length).toBeGreaterThan(0);
  });

  it("un état d'une version plus récente n'est ni lu ni réécrit (0.3-b)", async () => {
    const original = readFileSync(statePath(), "utf8");
    const newer = JSON.stringify({ version: 99, writtenBy: "9.0.0" });
    await browser.deleteSession();
    writeFileSync(statePath(), newer);
    browser = await launchApp();

    await browser.$(".startup-problem").waitForDisplayed({ timeout: 10_000 });
    expect(await heading(browser)).toBe("Cet état vient d'une version plus récente d'Arnod");
    expect(await textOf(".startup-problem__option--recommended h3")).toContain(
      "Installer Arnod 9.0.0 ou plus récent",
    );

    await browser.deleteSession();
    expect(readFileSync(statePath(), "utf8")).toBe(newer);
    writeFileSync(statePath(), original);
    browser = await launchApp();
    expect(await browser.$(".startup-problem").isExisting()).toBe(false);
  });
});

describe("Version 6, lot F - Nature gRPC (NA4)", () => {
  let grpc: FakeGrpc;

  beforeAll(async () => {
    grpc = await startFakeGrpc();
    // Un essai depuis l'accueil lit ses chemins depuis le dossier personnel.
    mkdirSync(path.join(sandbox.home, "protos"), { recursive: true });
    writeFileSync(path.join(sandbox.home, "protos", "boutique.proto"), BOUTIQUE_PROTO);
  });

  afterAll(async () => {
    await grpc.close();
  });

  async function setField(label: string, value: string): Promise<void> {
    await browser.execute(
      (name, text) => {
        const tag = Array.from(document.querySelectorAll("main .nature-form__label")).find(
          (l) => l.textContent.trim() === name,
        );
        const field = document.getElementById(tag?.getAttribute("for") ?? "");
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
          throw new Error(`champ « ${name} » introuvable`);
        }
        field.value = text;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      },
      label,
      value,
    );
  }

  it("un appel unaire reconnu d'après grpc://, réponse en JSON (NA4)", async () => {
    await chooseWorkspace("Tous les projets");
    await browser.execute(
      (value) => {
        const input = document.querySelector<HTMLInputElement>("main .try__input");
        if (!input) throw new Error("entrée « Essayer une étape » introuvable");
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      },
      `grpc://127.0.0.1:${String(grpc.port)}`,
    );
    await browser
      .$('main [role="group"][aria-label="Formulaire de la nature gRPC"]')
      .waitForDisplayed();
    await setField("Fichier .proto", "protos/boutique.proto");
    await setField("Méthode", "boutique.Stock/Reserve");
    await setField("Message", '{ "sku": "A-1", "quantity": 2 }');
    await setField("Métadonnées", "authorization: Bearer jeton-e2e");
    await clickText("main .try__form button", "Essayer");
    await browser.waitUntil(
      async () => {
        const el = browser.$("main .run__summary");
        return (await el.isExisting()) && /^OK · ReserveReply · /.test(await el.getText());
      },
      { timeout: 15_000, timeoutMsg: "réponse gRPC attendue" },
    );
    const output = JSON.parse(await browser.$("main .run__output").getText()) as unknown;
    expect(output).toEqual({ reservationId: "R-42", state: "RESERVED", totalCents: "12990" });
    expect(grpc.calls).toHaveLength(1);
    expect(grpc.calls[0]?.path).toBe("/boutique.Stock/Reserve");
    expect(grpc.calls[0]?.authorization).toBe("Bearer jeton-e2e");
    // sku = 1 (« A-1 »), quantity = 2 (2).
    expect(grpc.calls[0]?.message.toString("hex")).toBe("0a03412d311002");
    await browser.execute(() => {
      document.querySelectorAll<HTMLElement>(".toast__close").forEach((b) => {
        b.click();
      });
    });
    await screenshot(browser, "v6-grpc-essai");
    // Une méthode absente du serveur : le statut gRPC est dit.
    await setField("Fichier .proto", "protos/absent.proto");
    await clickText("main .try__form button", "Essayer");
    await browser.waitUntil(
      async () =>
        (await browser.$("main .run__message").isExisting()) &&
        (await browser.$("main .run__message").getText()).includes("introuvable"),
      { timeout: 15_000, timeoutMsg: "fichier .proto introuvable attendu" },
    );
    await browser.$("main .try__input").click();
    await browser.keys("Escape");
  });
});

describe("Version 6, lot G - SSH : Batch sur un serveur et SFTP (NA2, NA5)", () => {
  let ssh: FakeSsh;

  beforeAll(async () => {
    ssh = await startFakeSsh();
  });

  afterAll(() => {
    ssh.close();
  });

  async function setField(label: string, value: string): Promise<void> {
    await browser.execute(
      (name, text) => {
        const tag = Array.from(document.querySelectorAll("main .nature-form__label")).find(
          (l) => l.textContent.trim() === name,
        );
        const field = document.getElementById(tag?.getAttribute("for") ?? "");
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
          throw new Error(`champ « ${name} » introuvable`);
        }
        field.value = text;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      },
      label,
      value,
    );
  }

  async function setSubject(value: string): Promise<void> {
    await browser.execute((text) => {
      const input = document.querySelector<HTMLInputElement>("main .try__input");
      if (!input) throw new Error("entrée « Essayer une étape » introuvable");
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  }

  async function closeToasts(): Promise<void> {
    await browser.execute(() => {
      document.querySelectorAll<HTMLElement>(".toast__close").forEach((b) => {
        b.click();
      });
    });
  }

  async function waitSummary(pattern: RegExp, what: string): Promise<void> {
    await browser.waitUntil(
      async () => {
        const el = browser.$("main .run__summary");
        return (await el.isExisting()) && pattern.test(await el.getText());
      },
      { timeout: 20_000, timeoutMsg: what },
    );
  }

  it("SFTP lit un fichier distant reconnu d'après sftp:// et retient la clé du serveur", async () => {
    await chooseWorkspace("Tous les projets");
    await setSubject(`sftp://${SSH_USER}@127.0.0.1:${String(ssh.port)}/sortant/factures.csv`);
    await browser
      .$('main [role="group"][aria-label="Formulaire de la nature SFTP"]')
      .waitForDisplayed();
    await setField("Clé ou mot de passe", SSH_PASSWORD);
    await clickText("main .try__form button", "Essayer");
    await waitSummary(/^Lu · 33 octets · /, "lecture SFTP attendue");
    expect(await browser.$("main .run__output").getText()).toContain("F-2026-001;120,00");
    expect(await browser.$("main .run__message--note").getText()).toContain(
      `Première connexion à 127.0.0.1:${String(ssh.port)}`,
    );
    const known = readFileSync(path.join(sandbox.dataDir, "ssh", "known_hosts"), "utf8");
    expect(known).toContain(`[127.0.0.1]:${String(ssh.port)} ssh-ed25519 `);
    await closeToasts();
    await screenshot(browser, "v6-sftp-essai");
    // Un fichier absent du serveur est dit.
    await setSubject(`sftp://${SSH_USER}@127.0.0.1:${String(ssh.port)}/sortant/absent.csv`);
    await clickText("main .try__form button", "Essayer");
    await browser.waitUntil(
      async () =>
        (await browser.$("main .run__message").isExisting()) &&
        (await browser.$("main .run__message").getText()).includes("n'existe pas sur le serveur"),
      { timeout: 20_000, timeoutMsg: "fichier absent attendu" },
    );
    await browser.$("main .try__input").click();
    await browser.keys("Escape");
  });

  it("Batch sur « Un serveur SSH » lance la commande dans son dossier de travail", async () => {
    await chooseWorkspace("Tous les projets");
    await browser.$("main .try__nature").click();
    await waitForAny('[role="menuitemradio"]', "natures attendues");
    await clickText('[role="menuitemradio"]', "Batch");
    await browser
      .$('main [role="group"][aria-label="Formulaire de la nature Batch"]')
      .waitForDisplayed();
    await chooseInNature("Un serveur SSH");
    await setSubject("pwd");
    await setField("Serveur", `127.0.0.1:${String(ssh.port)}`);
    await setField("Utilisateur", SSH_USER);
    await setField("Clé ou mot de passe", SSH_PASSWORD);
    await setField("Dossier de travail", "/data/factures");
    await clickText("main .try__form button", "Essayer");
    await waitSummary(/^Code de sortie 0 · /, "commande SSH attendue");
    expect(await browser.$("main .run__output").getText()).toBe("/data/factures");
    // La clé a été retenue au premier essai : rien à dire cette fois.
    expect(await browser.$("main .run__message").isExisting()).toBe(false);
    await closeToasts();
    await screenshot(browser, "v6-batch-ssh");
    // Un mauvais mot de passe est refusé, en clair.
    await setField("Clé ou mot de passe", "mauvais");
    await clickText("main .try__form button", "Essayer");
    await browser.waitUntil(
      async () =>
        (await browser.$("main .run__message").isExisting()) &&
        (await browser.$("main .run__message").getText()).startsWith(
          `Authentification refusée pour « ${SSH_USER} »`,
        ),
      { timeout: 20_000, timeoutMsg: "authentification refusée attendue" },
    );
    await browser.$("main .try__input").click();
    await browser.keys("Escape");
  });
});

describe("Version 7, lot A - Produits et versions (6.1-a à 6.1-c)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const produits = () => path.join(project(), "recette", "produits.yml");

  function invoke(cmd: string, args: Record<string, unknown>): Promise<unknown> {
    return browser.execute(
      (name, payload) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: {
              invoke: (cmd: string, args: Record<string, unknown>) => Promise<unknown>;
            };
          }
        ).__TAURI_INTERNALS__.invoke(name, payload),
      cmd,
      args,
    );
  }

  async function projectId(): Promise<string> {
    const { snapshot } = (await invoke("catalog_load", {})) as {
      snapshot: { projects: { id: string; name: string }[] };
    };
    const found = snapshot.projects.find((p) => p.name === "boutique-tests");
    if (!found) throw new Error("projet boutique-tests introuvable");
    return found.id;
  }

  async function versionRows(): Promise<string[]> {
    return browser.execute(() =>
      Array.from(document.querySelectorAll("main .product__table tbody .product__number")).map(
        (b) => b.textContent.trim(),
      ),
    );
  }

  async function newVersion(number: string): Promise<void> {
    await clickText("main .product .page-bar button", "+ Version");
    await browser.$("dialog[open] .new-version").waitForDisplayed({ timeout: 10_000 });
    await browser.execute((text) => {
      const input = document.querySelector<HTMLInputElement>(
        "dialog[open] .new-version input[type='text']",
      );
      if (!input) throw new Error("champ « Version » introuvable");
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, number);
    await clickText("dialog[open] button", "Créer");
    await browser.$("dialog[open] .new-version").waitForExist({ reverse: true, timeout: 10_000 });
  }

  it("crée un produit et ses versions, les réordonne : recette/produits.yml suit (PV1, PV2)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    // La section est proposée par « Plus » tant qu'aucun produit n'existe.
    await clickHidden('aside button[aria-label^="Plus,"][aria-label$="de boutique-tests"]');
    await browser.execute(() => {
      const item = Array.from(document.querySelectorAll("aside .more__item")).find((li) =>
        li.textContent.includes("Produits et versions"),
      );
      const show = item?.querySelector<HTMLElement>("button");
      if (!show) throw new Error("« Produits et versions » absent de « Plus »");
      show.click();
    });
    await browser.$("aside section.products").waitForDisplayed({ timeout: 10_000 });
    await clickHidden("aside .products__tool");
    await browser.$("aside .products__new input").waitForDisplayed();
    await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>("aside .products__new input");
      if (!input) throw new Error("champ du produit introuvable");
      input.value = "Boutique";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    const productName = browser.$('main [aria-label="Nom du produit"]');
    await productName.waitForDisplayed({ timeout: 10_000 });
    expect(await productName.getValue()).toBe("Boutique");

    await newVersion("v1");
    await newVersion("Lot remboursement");
    await clickText("main .product .page-bar button", "+ Version");
    await browser.$("dialog[open] .new-version").waitForDisplayed({ timeout: 10_000 });
    await screenshot(browser, "v7-nouvelle-version");
    await clickText("dialog[open] button", "Annuler");
    await newVersion("v2");
    await browser.waitUntil(
      async () => JSON.stringify(await versionRows()) === '["v1","Lot remboursement","v2"]',
      { timeout: 10_000, timeoutMsg: "trois versions attendues" },
    );
    // ⋮⋮ au clavier : v2 passe avant « Lot remboursement » (R2).
    await browser.$('main .product__handle[data-id="boutique-v2"]').click();
    await browser.keys("ArrowUp");
    await browser.waitUntil(
      async () => JSON.stringify(await versionRows()) === '["v1","v2","Lot remboursement"]',
      { timeout: 10_000, timeoutMsg: "nouvel ordre attendu" },
    );
    await screenshot(browser, "v7-produit");
    const text = readFileSync(produits(), "utf8");
    expect(text.indexOf("number: v2")).toBeLessThan(text.indexOf("number: Lot remboursement"));
    // La recette n'est pas un dossier du référentiel.
    expect(
      await browser.execute(() =>
        Array.from(document.querySelectorAll('aside [role="treeitem"]')).some(
          (i) => i.textContent.trim() === "recette",
        ),
      ),
    ).toBe(false);
  });

  it("une version dit ce qui s'applique et se marque livrée (PV3, 6.1-b)", async () => {
    const test = path.join(project(), "Recette V7", "Payer");
    mkdirSync(test, { recursive: true });
    writeFileSync(
      path.join(test, "payer.yml"),
      "info:\n  name: Payer la commande\n  type: http\n  seq: 1\nhttp:\n  method: POST\n  url: http://localhost/payments\n",
    );
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll('aside [role="treeitem"]')).some((i) =>
            i.textContent.includes("Payer la commande"),
          ),
        ),
      { timeout: 10_000, timeoutMsg: "test écrit sur disque attendu" },
    );
    const id = await projectId();
    await invoke("recette_test_version", {
      project: id,
      test: "Recette V7/Payer",
      version: "boutique-v1",
    });
    const copy = await invoke("recette_test_new_version", {
      project: id,
      test: "Recette V7/Payer",
      version: "boutique-lot-remboursement",
    });
    expect(copy).toBe("Recette V7/Payer (Lot remboursement)");
    expect(readFileSync(path.join(project(), String(copy), "folder.yml"), "utf8")).toContain(
      "version:boutique-lot-remboursement",
    );

    await clickText("aside .products__row--version", "v2");
    await browser.$("main .product__facts").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf("main .product .page-bar__title")).toBe("v2");
    await browser.waitUntil(
      () =>
        browser
          .execute(() =>
            Array.from(document.querySelectorAll("main .product__applied tbody td")).map((td) =>
              td.textContent.trim(),
            ),
          )
          .then(
            (cells) =>
              cells.map((c) => c.replace(/\s+/g, "")).join("|") ===
              "Payer|v1Lotremboursement|✓v1|placéavantv2",
          ),
      { timeout: 10_000, timeoutMsg: "version retenue de « Payer » attendue" },
    );
    // Une version prévue se démarre, puis se livre (6.1-b).
    await clickText("main .product .page-bar button", "Démarrer");
    await clickText("main .product .page-bar button", "Marquer livrée");
    await browser.waitUntil(
      async () => (await browser.$("main .product .state-tag").getText()) === "livrée",
      { timeout: 10_000, timeoutMsg: "version livrée attendue" },
    );
    await screenshot(browser, "v7-version");
    expect(readFileSync(produits(), "utf8")).toContain("state: delivered");
  });
});

describe("Version 7, lot B1 - Exigences (6.2-a à 6.2-b quater)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const exigences = () => path.join(project(), "recette", "exigences");

  async function fill(selector: string, value: string): Promise<void> {
    await browser.execute(
      (sel, text) => {
        const input = document.querySelector<HTMLInputElement | HTMLSelectElement>(sel);
        if (!input) throw new Error(`champ ${sel} introuvable`);
        input.value = text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      },
      selector,
      value,
    );
  }

  async function menuItem(label: string): Promise<void> {
    await browser.execute((text) => {
      const item = Array.from(document.querySelectorAll<HTMLElement>("[role='menuitem']")).find(
        (m) => m.textContent.trim().startsWith(text),
      );
      if (!item) throw new Error(`entrée « ${text} » introuvable`);
      item.click();
    }, label);
  }

  it("crée un dossier et une exigence : recette/exigences/ suit (EX1, 6.2-a, 6.2-a ter)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    // La section est proposée par « Plus » tant qu'il n'y a ni exigence ni dossier.
    await clickHidden('aside button[aria-label^="Plus,"][aria-label$="de boutique-tests"]');
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll("aside .more__item")).some((li) =>
            li.textContent.includes("Exigences"),
          ),
        ),
      { timeout: 10_000, timeoutMsg: "« Exigences » attendue dans « Plus »" },
    );
    await browser.execute(() => {
      const item = Array.from(document.querySelectorAll("aside .more__item")).find((li) =>
        li.textContent.includes("Exigences"),
      );
      const show = item?.querySelector<HTMLElement>("button");
      if (!show) throw new Error("« Exigences » absent de « Plus »");
      show.click();
    });
    await browser.$("aside section.reqs").waitForDisplayed({ timeout: 10_000 });
    await clickText("aside .reqs__row--all", "Toutes les exigences");
    await browser.$("main .reqtab .page-bar__title").waitForDisplayed({ timeout: 10_000 });
    await clickText("main .reqtab .page-bar button", "⋯");
    await menuItem("Nouveau dossier");
    await browser.$("main .reqtab__new input").waitForDisplayed();
    await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>("main .reqtab__new input");
      if (!input) throw new Error("champ du dossier introuvable");
      input.value = "Paiement";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await browser.waitUntil(() => existsSync(path.join(exigences(), "Paiement")), {
      timeout: 10_000,
      timeoutMsg: "dossier Paiement attendu sur disque",
    });
    await clickText("aside .reqs__row--folder", "Paiement");
    await browser.waitUntil(
      async () =>
        (await browser.$('main .reqtab [aria-label="Nom du dossier"]').getValue()) === "Paiement",
      { timeout: 10_000, timeoutMsg: "dossier Paiement ouvert attendu" },
    );
    await clickText("main .reqtab .page-bar button", "+ Exigence");
    await browser.$("main .req__form").waitForDisplayed({ timeout: 10_000 });
    await browser.waitUntil(
      async () => (await browser.$("main .req__form input.req__mono").getValue()) === "EX-PAI-001",
      { timeout: 10_000, timeoutMsg: "identifiant proposé attendu" },
    );
    await fill("main .req__entry", "Paiement en plusieurs fois");
    await fill("main .reqform__criterion input", "De 2 à 4 échéances");
    await clickText("main .reqform button", "+ Critère");
    await fill("main .reqform__criterion:nth-child(2) input", "Commande de 100 € minimum");
    // Créée en v1 : v2 est livrée, la remplaçante pourra suivre.
    await browser.execute(() => {
      const selects = Array.from(
        document.querySelectorAll<HTMLSelectElement>("main .req__field select"),
      );
      const since = selects.find((s) => [...s.options].some((o) => o.value === "boutique-v1"));
      if (!since) throw new Error("version de création introuvable");
      since.value = "boutique-v1";
      since.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await screenshot(browser, "v7-exigence-nouvelle");
    await clickText("main .req .page-bar button", "Créer l'exigence");
    const file = path.join(exigences(), "Paiement", "EX-PAI-001.yml");
    await browser.waitUntil(() => existsSync(file), {
      timeout: 10_000,
      timeoutMsg: "fichier de l'exigence attendu",
    });
    const text = readFileSync(file, "utf8");
    expect(text).toContain("since: boutique-v1");
    expect(text).toContain("id: C2");
    await browser.waitUntil(
      async () => (await browser.$("main .req .page-bar__code").getText()) === "EX-PAI-001",
      { timeout: 10_000, timeoutMsg: "exigence créée ouverte attendue" },
    );
    // La recette n'est pas un dossier du référentiel de tests.
    expect(
      await browser.execute(() =>
        Array.from(document.querySelectorAll('aside [role="treeitem"]')).some(
          (i) => i.textContent.trim() === "exigences",
        ),
      ),
    ).toBe(false);
  });

  it("une exigence liée à un test : critères, modifier (fin et remplaçante), supprimer (EX2)", async () => {
    // Lien posé à la main (« Couvre » arrive au lot B2) : étiquette exig: du test.
    writeFileSync(
      path.join(project(), "Recette V7", "Payer", "folder.yml"),
      "info:\n  name: Payer\n  type: folder\n  tags:\n    - version:boutique-v1\n    - exig:EX-PAI-001#C1\n",
    );
    await clickText("aside .reqs__row--all", "Toutes les exigences");
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            document
              .querySelector('main .page__list [data-item="EX-PAI-001"]')
              ?.textContent.includes("Partielle") === true,
        ),
      { timeout: 15_000, timeoutMsg: "exigence partiellement couverte attendue" },
    );
    // Sa fiche est à côté de la liste : critères, tests, cycle de vie (RE8).
    await chooseItem("EX-PAI-001");
    expect(await browser.$("main .req .page-bar").getText()).toContain("Partielle");
    expect(await browser.$("main .req__table").getText()).toContain("Payer");
    await screenshot(browser, "v7-exigences");
    // « Filtrer ▾ » : un critère posé se lit au-dessus de la liste (RE9).
    await filterBy("Type", "Sécurité");
    await browser.$("main .page__list [role=status]").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf("main .filter-chip__label")).toBe("Sécurité");
    await screenshot(browser, "v7-exigences-filtre");
    await clickHidden('main [aria-label="Retirer Sécurité du filtre"]');
    await chooseItem("EX-PAI-001");
    // Elle garde son onglet (R9), avec son dossier et sa description.
    await chooseInPageMenu(".req", "Ouvrir dans un onglet");
    await browser.$("main .page__list").waitForExist({ reverse: true, timeout: 10_000 });
    expect(await textOf("main .req .page-bar__code")).toBe("EX-PAI-001");
    await screenshot(browser, "v7-exigence");

    // 6.2-b ter : un critère change, la règle change : fin en v2, remplaçante en Lot remboursement.
    await clickText("main .req .page-bar button", "Modifier");
    await browser.$("main .req__form").waitForDisplayed({ timeout: 10_000 });
    await fill("main .reqform__criterion:nth-child(2) input", "Commande de 150 € minimum");
    await browser.$("main .req__meaning").waitForDisplayed({ timeout: 10_000 });
    await choose("main .req__meaning input[value='replace']");
    await browser.waitUntil(
      async () =>
        (await browser.$("main .req__replace").getText()).includes("à partir de Lot remboursement"),
      { timeout: 10_000, timeoutMsg: "remplaçante proposée attendue" },
    );
    await screenshot(browser, "v7-exigence-modifier");
    await clickText("main .req .page-bar button", "Terminer et remplacer");
    const next = path.join(exigences(), "Paiement", "EX-PAI-002.yml");
    await browser.waitUntil(() => existsSync(next), {
      timeout: 10_000,
      timeoutMsg: "remplaçante attendue sur disque",
    });
    expect(readFileSync(next, "utf8")).toContain("replaces: EX-PAI-001");
    expect(readFileSync(next, "utf8")).toContain("Commande de 150 € minimum");
    const old = readFileSync(path.join(exigences(), "Paiement", "EX-PAI-001.yml"), "utf8");
    expect(old).toContain("until: boutique-v2");
    expect(old).toContain("replacedBy: EX-PAI-002");

    // 6.2-b quater : une exigence couverte se termine plutôt que de disparaître.
    writeFileSync(
      path.join(project(), "Recette V7", "Payer", "folder.yml"),
      "info:\n  name: Payer\n  type: folder\n  tags:\n    - version:boutique-v1\n    - exig:EX-PAI-002\n",
    );
    await browser.waitUntil(
      async () => (await browser.$("main .req .page-bar").getText()).includes("Couverte"),
      { timeout: 15_000, timeoutMsg: "remplaçante couverte attendue" },
    );
    await clickText("main .req .page-bar button", "⋯");
    await menuItem("Supprimer");
    await browser.$("dialog[open] .reqdlg").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("dialog[open]").getText()).toContain("couverte par 1 test");
    await screenshot(browser, "v7-exigence-supprimer");
    await choose("dialog[open] input[value='delete']");
    await clickText("dialog[open] button", "Supprimer définitivement");
    await browser.waitUntil(() => !existsSync(next), {
      timeout: 10_000,
      timeoutMsg: "remplaçante supprimée attendue",
    });
    expect(
      readFileSync(path.join(project(), "Recette V7", "Payer", "folder.yml"), "utf8"),
    ).not.toContain("exig:");
    // R5 : l'identifiant est retiré, jamais repris.
    expect(readFileSync(path.join(project(), "recette", "identifiants.yml"), "utf8")).toContain(
      "EX-PAI-002",
    );
    await browser.waitUntil(
      async () =>
        (
          await browser.execute(() =>
            Array.from(document.querySelectorAll(".toast"), (t) => t.textContent).join("\n"),
          )
        ).includes("EX-PAI-002 supprimée"),
      { timeout: 10_000, timeoutMsg: "notification de la suppression attendue" },
    );
    await clickText(".toast button", "Annuler");
    await browser.waitUntil(() => existsSync(next), {
      timeout: 10_000,
      timeoutMsg: "remplaçante remise attendue",
    });
  });
});

describe("Version 7, lot B2 - Liens, couverture et import (6.2-b quinquies à 6.2-d)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const exigences = () => path.join(project(), "recette", "exigences");

  function invoke(cmd: string, args: Record<string, unknown>): Promise<unknown> {
    return browser.execute(
      (name, payload) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: {
              invoke: (cmd: string, args: Record<string, unknown>) => Promise<unknown>;
            };
          }
        ).__TAURI_INTERNALS__.invoke(name, payload),
      cmd,
      args,
    );
  }

  async function projectId(): Promise<string> {
    const { snapshot } = (await invoke("catalog_load", {})) as {
      snapshot: { projects: { id: string; name: string }[] };
    };
    const found = snapshot.projects.find((p) => p.name === "boutique-tests");
    if (!found) throw new Error("projet boutique-tests introuvable");
    return found.id;
  }

  it("crée un test depuis une exigence, déjà lié ; « Couvre » l'affiche (EX3, 6.2-b quinquies, 6.2-c)", async () => {
    await clickText("aside .reqs__row--all", "Toutes les exigences");
    await chooseItem("EX-PAI-002");
    await clickText("main .req__add", "+ Créer un test");
    await browser.$("dialog[open] #requirement-link-dialog").waitForDisplayed({ timeout: 10_000 });
    await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>(
        "#requirement-link-dialog input[type='text']",
      );
      if (!input) throw new Error("nom du test introuvable");
      input.value = "Rembourser une partie";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await screenshot(browser, "v7-exigence-nouveau-test");
    await clickText("dialog[open] button", "Créer et ouvrir");
    await browser.$("main .covers").waitForDisplayed({ timeout: 15_000 });
    expect(await browser.$("main .covers").getText()).toContain("EX-PAI-002");
    const yml = readFileSync(
      path.join(project(), "Recette V7", "Rembourser une partie", "folder.yml"),
      "utf8",
    );
    expect(yml).toContain("exig:EX-PAI-002");
    expect(yml).toContain("version:");

    // 6.2-c : « + Exigence » cherche parmi les exigences en vigueur dans la version du test.
    await clickText("main .covers__add", "+ Exigence");
    const search = browser.$("main .covers input[role='combobox']");
    await search.waitForDisplayed({ timeout: 10_000 });
    await search.setValue("EX-PAI");
    await browser.$("main .covers__pop").waitForDisplayed({ timeout: 10_000 });
    await screenshot(browser, "v7-test-couvre");
    await browser.keys("Escape");
  });

  it("montre la couverture d'une version et importe un CSV (EX4, EX1, 6.2-d, 6.2-a)", async () => {
    await clickText("aside .reqs__row--all", "Toutes les exigences");
    await clickText("main .reqtab__mode", "Couverture");
    await browser.$("main .cov__figures").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("main .cov").getText()).toContain("couvertes");
    await screenshot(browser, "v7-couverture");

    // « Importer (CSV) » : le sélecteur natif ne se pilote pas, on appelle les commandes réelles.
    const csv = path.join(sandbox.home, "exigences.csv");
    writeFileSync(
      csv,
      "Identifiant;Intitulé;Type;Critères;Dossier\nEX-LIV-001;Livrer en 48 h;Métier;Délai affiché|Suivi envoyé;Livraison\n;Livrer en point relais;métier;;Livraison\nEX-PAI-002;Doublon;Métier;;Paiement\n",
    );
    const id = await projectId();
    const args = { project: id, product: "boutique", since: "boutique-v1", folder: "", path: csv };
    const preview = (await invoke("recette_requirement_import_preview", args)) as {
      ready: number;
      rows: { id: string; problem: string | null }[];
    };
    expect(preview.ready).toBe(2);
    expect(preview.rows.find((r) => r.id === "EX-PAI-002")?.problem).toContain("existe déjà");
    await invoke("recette_requirement_import", args);
    const file = path.join(exigences(), "Livraison", "EX-LIV-001.yml");
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toContain("Suivi envoyé");
    await clickText("main .reqtab__mode", "Liste");
    await chooseItem("EX-LIV-001");
    expect(await browser.$("main .page__detail").getText()).toContain("Suivi envoyé");

    // L'exigence choisie appartient à l'onglet : Arnod relancé la montre encore (RE12).
    await restart();
    await browser.$("main .page__detail .page-bar__code").waitForDisplayed({ timeout: 15_000 });
    expect(await textOf("main .page__detail .page-bar__code")).toBe("EX-LIV-001");
  });
});

describe("Version 7, lot C1 - Validations et campagnes (6.3-0 à 6.3-f, 4.9-c)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");

  it("crée la validation d'une version, puis une campagne choisie à la main (6.3-0, 6.3-b bis)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    // La section est proposée par « Plus » tant qu'aucune validation ni plan n'existe.
    await clickHidden('aside button[aria-label^="Plus,"][aria-label$="de boutique-tests"]');
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll("aside .more__item")).some((li) =>
            li.textContent.includes("Campagnes"),
          ),
        ),
      { timeout: 10_000, timeoutMsg: "« Campagnes » attendue dans « Plus »" },
    );
    await browser.execute(() => {
      const item = Array.from(document.querySelectorAll("aside .more__item")).find((li) =>
        li.textContent.includes("Campagnes"),
      );
      const show = item?.querySelector<HTMLElement>("button");
      if (!show) throw new Error("« Campagnes » absent de « Plus »");
      show.click();
    });
    await browser.$("aside section.camps").waitForDisplayed({ timeout: 10_000 });
    const toggle = browser.$("aside section.camps .section-head__toggle");
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await browser.$("aside .camps__add").waitForDisplayed({ timeout: 10_000 });
    // Une campagne crée sa validation au besoin ; seule, elle se crée sous « + » (RE1, R9).
    expect(await browser.$("aside .camps__add").getText()).toBe("+ Nouvelle campagne");
    await clickHidden("aside .camps__tool");
    await clickText('aside .camps [role="menuitem"]', "Nouvelle validation…");
    await browser.$("dialog[open] #campaign-dialog").waitForDisplayed({ timeout: 10_000 });
    await browser.$("dialog[open] .cdlg__box").waitForDisplayed({ timeout: 10_000 });
    await screenshot(browser, "v7-nouvelle-validation");
    await clickText("dialog[open] button", "Créer la validation");
    await browser.$("main .val .page-bar__title").waitForDisplayed({ timeout: 15_000 });
    expect(await textOf("main .val .page-bar__title")).toContain("Validation de Boutique");
    const validations = path.join(project(), "recette", "validations");
    expect(existsSync(validations)).toBe(true);

    // Le produit et la version sont ceux de la validation d'où l'on part (RE2).
    await clickText("main .val .page-bar button", "+ Campagne");
    await browser.$("dialog[open] .new-campaign__place").waitForDisplayed({ timeout: 10_000 });
    const place = await browser.execute(() =>
      Array.from(
        document.querySelectorAll<HTMLInputElement>("dialog[open] .new-campaign__place input"),
        (field) => field.value,
      ).join(" "),
    );
    expect(await textOf("main .val .page-bar__title")).toBe(`Validation de ${place}`);
    await clickText("dialog[open] .tests button", "Choisir…");
    await choose('dialog[open] .tests input[type="radio"][value="tests"]');
    await clickText("dialog[open] .checks__test", "Payer");
    await browser.waitUntil(
      async () => (await browser.$$("dialog[open] .checks input:checked").length) === 1,
      { timeout: 10_000, timeoutMsg: "un test coché attendu" },
    );
    await browser.$("dialog[open] .new-campaign > .new-campaign__field input").setValue("Smoke");
    await screenshot(browser, "v7-nouvelle-campagne-tests");
    await browser.$("dialog[open] .split__other").click();
    await clickText('dialog[open] .split [role="menuitem"]', "Créer sans lancer");
    const name = browser.$('main .camp [aria-label="Nom de la campagne"]');
    await name.waitForDisplayed({ timeout: 15_000 });
    expect(await name.getValue()).toBe("Smoke");
    expect(await textOf("main .camp .tests__name")).toBe("Aucune exécution");
  });

  it("lance la campagne ; chaque test et ses passages se lisent dans sa page (RE5, RE6, 6.3-c à 6.3-d)", async () => {
    await clickText("main .camp .page-bar button", "▶ Lancer sur");
    const confirm = browser.$("main .camp__confirm");
    if (await confirm.isExisting())
      await clickText("main .camp__confirm button", "Lancer quand même");
    await browser.waitUntil(
      async () => (await textOf("main .camp .tests__name")) === "1 exécution",
      {
        timeout: 45_000,
        timeoutMsg: "exécution de la campagne attendue",
      },
    );

    const row = "main .camp .tests__rows [data-item]";
    const played = await textOf(`${row} .tests__name`);
    await browser.$(row).click();
    await browser.$("main .page__detail .why__history").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf("main .page__detail .page-bar__title")).toBe(played);
    expect(await textOf("main .page__detail .why__history .why__number")).toBe("E1");
    await screenshot(browser, "v7-campagne");

    await clickText("main .camp__tests button", "Modifier");
    await browser.$("main .played__checks").waitForDisplayed({ timeout: 10_000 });
    await screenshot(browser, "v7-campagne-tests-joues");
    await clickText("main .page__detail .page-bar button", "Terminé");

    // « 1 exécution », en tête de la liste, mène au compte rendu.
    await browser.$("main .camp .tests > .tests__row").click();
    await browser.$("main .runs__list").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("main .runs__list").getText()).toContain("Exécution 1");
    await screenshot(browser, "v7-campagne-executions");
    await clickText("main .page__detail .page-bar button", "Compte rendu");
    await browser.$("main .report").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("main .report .state-tag").getText()).not.toBe("");
    await screenshot(browser, "v7-compte-rendu");
  });

  it("la validation montre la campagne et ses résultats par environnement (6.3-a)", async () => {
    await clickText("aside .camps__row--validation", "Boutique");
    await browser.$("main .val__campaigns").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("main .val__campaigns").getText()).toContain("Smoke");
    await screenshot(browser, "v7-validation");
  });

  it("crée un plan de test par dossiers entiers (6.3-e)", async () => {
    await clickHidden("aside .camps__tool");
    await clickText(".menu__item", "Nouveau plan de test");
    await browser.$("main .plan__entry").waitForDisplayed({ timeout: 10_000 });
    await browser.execute(() => {
      const name = document.querySelector<HTMLInputElement>("main .plan__entry");
      if (!name) throw new Error("nom du plan introuvable");
      name.value = "Non-régression";
      name.dispatchEvent(new Event("input", { bubbles: true }));
      const box = document.querySelector<HTMLInputElement>(
        "main .plan__row input[type='checkbox']",
      );
      if (!box) throw new Error("aucun dossier à cocher");
      box.click();
    });
    await clickText("main .plan .page-bar button", "Créer le plan");
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll("aside .camps__row--plan")).some((r) =>
            r.textContent.includes("Non-régression"),
          ),
        ),
      { timeout: 15_000, timeoutMsg: "plan de test attendu dans la barre latérale" },
    );
    expect(existsSync(path.join(project(), "recette", "plans"))).toBe(true);
    await screenshot(browser, "v7-plan");
  });
});

describe("Version 7, lot D1 - Étapes manuelles (4.6-a à 4.6-c)", () => {
  let server: Server;
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const rootFile = () => readFileSync(path.join(project(), "opencollection.yml"), "utf8");

  beforeAll(async () => {
    server = createServer((request, response) => {
      response.writeHead(request.method === "POST" ? 201 : 404, {
        "Content-Type": "application/json",
      });
      response.end(JSON.stringify(request.method === "POST" ? { id: "cmd_7" } : {}));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const file = path.join(project(), "Parcours manuel", "creer.yml");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      `info:\n  name: Créer la commande\n  type: http\n  seq: 1\nhttp:\n  method: POST\n  url: ${url}/commandes\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: "201"\n  actions:\n    - type: set-variable\n      phase: after-response\n      selector:\n        expression: res.body.id\n        method: jsonq\n      variable:\n        name: cmd.id\n        scope: runtime\n`,
    );
  });

  afterAll(async () => {
    await closeServer(server);
  });

  /** Change la valeur d'un champ et émet l'événement que le composant écoute. */
  async function fill(selector: string, index: number, value: string): Promise<void> {
    await browser.execute(
      (css, n, text) => {
        const field = document.querySelectorAll<HTMLTextAreaElement>(css)[n];
        if (!field) throw new Error(`champ « ${css} » ${String(n)} introuvable`);
        field.value = text;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      },
      selector,
      index,
      value,
    );
  }

  it("une étape manuelle s'ajoute, arrête le test le temps de la réponse, puis il continue (4.6-a, 4.6-b)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            document.querySelector('aside [role="treeitem"][data-path="Parcours manuel"]') !== null,
        ),
      { timeout: 15_000, timeoutMsg: "test « Parcours manuel » attendu" },
    );
    await clickHidden('aside [role="treeitem"][data-path="Parcours manuel"]');
    await browser.$(".test").waitForDisplayed({ timeout: 10_000 });

    await addStep("manuelle");
    await browser.waitUntil(
      async () => (await browser.$$(".panel textarea.def__text").length) === 2,
      { timeout: 10_000, timeoutMsg: "champs de l'étape manuelle attendus" },
    );
    await fill(".panel textarea.def__text", 0, "Ouvrir le SMS reçu sur le téléphone de test.");
    await fill(".panel textarea.def__text", 1, "Le SMS cite la commande {{cmd.id}}.");
    await browser.waitUntil(() => rootFile().includes("kind: manual"), {
      timeout: 10_000,
      timeoutMsg: "étape manuelle écrite dans opencollection.yml attendue",
    });
    await screenshot(browser, "v7-etape-manuelle");

    await clickText(".test button", "Exécuter le test");
    // L'étape qui attend s'ouvre seule dans la page (PT12).
    await browser.$(".test .manual").waitForDisplayed({ timeout: 15_000 });
    // Les variables des étapes précédentes sont remplacées dans ce qui est montré.
    expect(await browser.$(".test .manual").getText()).toContain("cmd_7");
    await browser.$(".test .manual__comment").setValue("SMS reçu en 4 s.");
    await screenshot(browser, "v7-manuelle-reponse");
    await clickText(".test .manual button", "Réussi");
    await browser.waitUntil(
      async () => (await browser.$(".test__last").getText()).startsWith("✓ Réussi"),
      { timeout: 15_000, timeoutMsg: "test réussi après la réponse attendu" },
    );
    expect(await browser.$(".test .manual").isExisting()).toBe(false);
  });

  it("dans une campagne, elle se répond à côté de la liste des tests, sans fenêtre (RE7, 6.3-f, 4.6-c)", async () => {
    await browser.$("aside section.camps .camps__row--validation").waitForDisplayed();
    await clickHidden("aside section.camps .camps__tool");
    await clickText('aside .camps [role="menuitem"]', "Nouvelle campagne…");
    await browser.$("dialog[open] .new-campaign").waitForDisplayed({ timeout: 10_000 });
    await clickText("dialog[open] .tests button", "Choisir…");
    await choose('dialog[open] .tests input[type="radio"][value="tests"]');
    await browser.$("dialog[open] .checks").waitForDisplayed({ timeout: 10_000 });
    await clickText("dialog[open] .checks__test", "Parcours manuel");
    await browser.waitUntil(
      async () => (await browser.$$("dialog[open] .checks input:checked").length) === 1,
      { timeout: 10_000, timeoutMsg: "« Parcours manuel » coché attendu" },
    );
    await browser.$('dialog[open] button[type="submit"]').click();
    const confirm = browser.$("main .camp__confirm");

    // Le test attend : sa ligne le dit, et l'étape à jouer s'affiche dans le détail.
    await browser.waitUntil(
      async () => {
        if (await confirm.isExisting())
          await clickText("main .camp__confirm button", "Lancer quand même");
        return browser.$("main .camp .page__detail .manual").isExisting();
      },
      { timeout: 30_000, timeoutMsg: "étape manuelle attendue dans la page de la campagne" },
    );
    expect(await textOf("main .camp .tests__rows [data-item]")).toContain(
      "En attente de votre réponse",
    );
    expect(await textOf("main .camp .page-bar .fact")).toContain("Exécution 1");
    expect(await browser.$("dialog[open]").isExisting()).toBe(false);
    await screenshot(browser, "v7-campagne-en-cours");
    await clickText("main .camp .manual button", "Réussi");
    await browser.waitUntil(
      async () => (await textOf("main .camp .tests__name")) === "1 exécution",
      {
        timeout: 30_000,
        timeoutMsg: "exécution terminée après la réponse attendue",
      },
    );
  });
});

describe("Version 7, lot E1 - Anomalies (6.4-a à 6.4-e)", () => {
  let server: Server;
  let url = "";
  /** Le serveur renvoie l'en-tête `Location` une fois l'anomalie « corrigée ». */
  let fixed = false;
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");

  /** Fichiers d'anomalie du projet (`recette/anomalies/…/ANO-NNNN.yml`). */
  function anomalyFiles(): string[] {
    const root = path.join(project(), "recette", "anomalies");
    if (!existsSync(root)) return [];
    return (readdirSync(root, { recursive: true }) as string[]).filter((f) =>
      /ANO-\d{4}\.yml$/.test(f),
    );
  }

  beforeAll(async () => {
    server = createServer((_request, response) => {
      response.writeHead(201, {
        "Content-Type": "application/json",
        ...(fixed ? { Location: "/commandes/cmd_9" } : {}),
      });
      response.end(JSON.stringify({ id: "cmd_9" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const file = path.join(project(), "Anomalie Location", "creer.yml");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      `info:\n  name: Créer la commande\n  type: http\n  seq: 1\nhttp:\n  method: POST\n  url: ${url}/commandes\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: "201"\n    - expression: res.headers["location"]\n      operator: isDefined\n`,
    );
    // Un produit en cours, si le parcours de « Produits et versions » ne l'a pas déjà créé.
    const produits = path.join(project(), "recette", "produits.yml");
    if (!existsSync(produits)) {
      mkdirSync(path.dirname(produits), { recursive: true });
      writeFileSync(
        produits,
        "format: 1\nproducts:\n  - id: boutique\n    name: Boutique\n    versions:\n      - id: boutique-v1\n        number: v1\n        state: inProgress\n",
      );
    }
  });

  afterAll(async () => {
    await closeServer(server);
  });

  it("crée l'anomalie depuis l'assertion en échec, préremplie ; l'échec est ensuite « déjà signalé » (6.4-a, a bis)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            document.querySelector(
              'aside [role="treeitem"][data-path="Anomalie Location/creer.yml"]',
            ) !== null,
        ),
      { timeout: 15_000, timeoutMsg: "étape « Créer la commande » attendue" },
    );
    await clickHidden('aside [role="treeitem"][data-path="Anomalie Location/creer.yml"]');
    await browser.$(".editor__line button[type='submit']").waitForDisplayed({ timeout: 10_000 });
    await browser.$(".editor__line button[type='submit']").click();
    // La bande de l'échec, au-dessus du corps, mène à l'assertion et à ses actions (RA7).
    await browser.$(".received__failure").waitForDisplayed({ timeout: 15_000 });
    await browser.$(".received__failure").click();
    await clickText(".assertion--ko .check__link", "Créer une anomalie");
    await browser.$("dialog[open] #anomaly-dialog").waitForDisplayed({ timeout: 10_000 });
    const form = await browser.$("dialog[open] #anomaly-dialog").getText();
    expect(form.toLowerCase()).toContain("headers.location existe");
    expect(form).toContain("POST /commandes");
    await screenshot(browser, "v7-anomalie-creer");
    await browser.$('dialog[open] button[type="submit"][form="anomaly-dialog"]').click();
    await browser.waitUntil(() => anomalyFiles().length > 0, {
      timeout: 15_000,
      timeoutMsg: "fichier ANO-NNNN.yml attendu dans recette/anomalies",
    });
    await browser.waitUntil(
      async () => (await browser.$(".assertion--ko").getText()).includes("Déjà signalé"),
      { timeout: 10_000, timeoutMsg: "« Déjà signalé » attendu sur l'assertion en échec" },
    );
  });

  it("range l'anomalie par version et environnement ; sa liste se filtre, son détail est à côté (6.4-b, b bis)", async () => {
    await browser.$("aside section.anoms").waitForDisplayed({ timeout: 10_000 });
    await clickText("aside .anoms__row", "Toutes les anomalies");
    await browser.$("main .anolist").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf("main .anolist")).toContain("Créée");
    // La première se lit sans la choisir.
    await browser.$("main .page__detail .anosheet").waitForDisplayed({ timeout: 10_000 });

    await browser.$("main .list-filter__button").click();
    await clickText('main .list-filter [role="menuitem"]', "Statut");
    await browser.$("main .menu__list--sub").waitForDisplayed({ timeout: 10_000 });
    await screenshot(browser, "v7-anomalies-filtre");
    await clickText('main .menu__list--sub [role="menuitemradio"]', "Clôturées");
    await browser.$("main .anolist").waitForExist({ reverse: true, timeout: 10_000 });
    expect(await textOf("main .page__list [role=status]")).toContain("Aucune anomalie clôturée");
    await clickHidden('main [aria-label="Retirer Clôturées du filtre"]');
    await browser.$("main .anolist").waitForDisplayed({ timeout: 10_000 });
    await screenshot(browser, "v7-anomalies");
    await chooseInPageMenu(".ano", "Ouvrir dans un onglet");
    await browser.$("main .ano .state-tag").waitForDisplayed({ timeout: 10_000 });
  });

  it("un rejeu en échec refuse la clôture ; un rejeu réussi la permet (6.4-c à 6.4-e, R7)", async () => {
    await clickText("main .ano .page-bar button", "Changer le statut");
    await clickText(".menu__item", "Corrigée · à vérifier");
    await browser.waitUntil(
      async () =>
        (await browser.$("main .anosheet__step--now").getText()) === "Corrigée · à vérifier",
      { timeout: 10_000, timeoutMsg: "statut « Corrigée · à vérifier » attendu" },
    );
    await screenshot(browser, "v7-anomalie-suivi");

    await clickText("main .ano .page-bar button", "Rejouer le test");
    await browser.$("main .anosheet__failed").waitForDisplayed({ timeout: 30_000 });
    expect(await browser.$("dialog[open] .closing").isExisting()).toBe(false);
    await screenshot(browser, "v7-anomalie-rejeu-echec");

    fixed = true;
    await clickText("main .ano .page-bar button", "Rejouer le test");
    await browser.$("dialog[open] .closing").waitForDisplayed({ timeout: 30_000 });
    await browser.$("dialog[open] .closing input[type='text']").setValue("v1 · livraison 1.0.1");
    await screenshot(browser, "v7-anomalie-cloture");
    await clickText("dialog[open] button", "Clôturer l'anomalie");
    await browser.waitUntil(
      async () => (await browser.$("main .anosheet__step--now").getText()) === "Clôturée",
      { timeout: 10_000, timeoutMsg: "anomalie clôturée attendue" },
    );
    const file = anomalyFiles()[0] ?? "";
    const yaml = readFileSync(path.join(project(), "recette", "anomalies", file), "utf8");
    expect(yaml).toContain("status: closed");
  });

  it("dans un projet sans version, crée l'anomalie avec son produit et sa version (6.4-a ter, CG9)", async () => {
    // Un projet à part, sans produit : il est oublié à la fin, les autres parcours ne le voient pas.
    const invoke = (cmd: string, args: unknown): Promise<unknown> =>
      browser.execute(
        (name, payload) =>
          (
            window as unknown as {
              __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => Promise<unknown> };
            }
          ).__TAURI_INTERNALS__.invoke(name, payload),
        cmd,
        args,
      );
    const { projectId } = (await invoke("project_create", {
      name: "Sans version",
      location: path.join(sandbox.home, "arnod"),
      workspaceId: null,
    })) as { projectId: string };
    const root = path.join(sandbox.home, "arnod", "Sans version");
    mkdirSync(path.join(root, "Commandes"), { recursive: true });
    writeFileSync(
      path.join(root, "Commandes", "creer.yml"),
      `info:\n  name: Créer la commande\n  type: http\n  seq: 1\nhttp:\n  method: POST\n  url: ${url}/commandes\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: "200"\n`,
    );
    await restart();
    await invoke("layout_open_selection", {
      content: { kind: "request", projectId, path: "Commandes/creer.yml" },
    });
    // Ouverte par son chemin, cette étape l'est dans la page de son test (R2).
    await browser.waitUntil(async () => (await shownStep()) === "Créer la commande", {
      timeout: 15_000,
      timeoutMsg: "étape « Créer la commande » montrée par son test attendue",
    });
    await browser.$(".editor__line button[type='submit']").waitForDisplayed({ timeout: 10_000 });
    await browser.$(".editor__line button[type='submit']").click();
    // La bande de l'échec, au-dessus du corps, mène à l'assertion et à ses actions (RA7).
    await browser.$(".received__failure").waitForDisplayed({ timeout: 15_000 });
    await browser.$(".received__failure").click();
    await clickText(".assertion--ko .check__link", "Créer une anomalie");
    await browser.$("dialog[open] #anomaly-dialog").waitForDisplayed({ timeout: 10_000 });
    // Le curseur est dans « Produit », vide ; « Version » propose « v1 ».
    expect(
      await browser.execute(() => {
        const field = document.activeElement;
        if (!(field instanceof HTMLInputElement)) return null;
        return [field.labels?.[0]?.textContent.trim(), field.value];
      }),
    ).toEqual(["Produit", ""]);
    // Sans lettre double : le pilote de WebKit peut perdre la seconde.
    await browser.keys("Paiement");
    await screenshot(browser, "v7-anomalie-sans-produit");
    await browser.keys("Enter");
    const products = path.join(root, "recette", "produits.yml");
    await browser.waitUntil(() => existsSync(products), {
      timeout: 15_000,
      timeoutMsg: "produit créé avec l'anomalie attendu",
    });
    expect(readFileSync(products, "utf8")).toContain("name: Paiement");
    expect(readFileSync(products, "utf8")).toContain("number: v1");
    const anomaly = path.join(
      ...[root, "recette", "anomalies", "paiement", "paiement-v1", "local", "ANO-0001.yml"],
    );
    await browser.waitUntil(() => existsSync(anomaly), {
      timeout: 15_000,
      timeoutMsg: "ANO-0001.yml attendu sous le produit et sa version",
    });
    await invoke("project_forget", { projectId });
    await restart();
  });
});

describe("Version 7, lot E2 - Outil du fabricant (6.4-f, 6.4-c)", () => {
  let jira: FakeJira;
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const anomalyFile = () =>
    path.join(
      project(),
      "recette",
      "anomalies",
      "boutique",
      "boutique-v1",
      "local",
      "ANO-0900.yml",
    );

  beforeAll(async () => {
    jira = await startFakeJira("BOUT", "jeton-e2e");
    const produits = path.join(project(), "recette", "produits.yml");
    if (!existsSync(produits)) {
      mkdirSync(path.dirname(produits), { recursive: true });
      writeFileSync(
        produits,
        "format: 1\nproducts:\n  - id: boutique\n    name: Boutique\n    versions:\n      - id: boutique-v1\n        number: v1\n        state: inProgress\n",
      );
    }
    mkdirSync(path.dirname(anomalyFile()), { recursive: true });
    writeFileSync(
      anomalyFile(),
      [
        "format: 1",
        "id: ANO-0900",
        "title: Total du panier arrondi au centime supérieur",
        "status: created",
        "severity: major",
        "product: boutique",
        "version: boutique-v1",
        "environment: Local",
        "origin:",
        "  request: Panier/total.yml",
        "  name: Total du panier",
        "  executedAt: 2026-12-09T09:30:00",
        "expected:",
        "  - body.total = 19.99",
        "obtained:",
        "  - body.total = 20.00",
        "history:",
        "  - at: 2026-12-09T09:31",
        "    by: Testeur",
        "    kind: created",
        "    text: Créée depuis « Total du panier »",
        "",
      ].join("\n"),
    );
  });

  afterAll(async () => {
    await jira.close();
  });

  it("relie Jira : le jeton est vérifié, il ne va jamais dans le projet (6.4-f, R8)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.$("aside section.anoms").waitForDisplayed({ timeout: 15_000 });
    await clickText("aside .anoms__row", "Toutes les anomalies");
    await chooseInPageMenu(".anl", "outil du fabricant");
    await browser.$("dialog[open] #tracker-dialog").waitForDisplayed({ timeout: 10_000 });
    const fill = async (selector: string, value: string) => {
      const input = browser.$(`#tracker-dialog ${selector}`);
      await input.clearValue();
      await input.setValue(value);
    };
    await fill(".trk__grid > input:nth-of-type(1)", jira.url);
    await fill(".trk__grid > input:nth-of-type(2)", "bout");
    await fill(".trk__grid > input:nth-of-type(3)", "recette@acme.fr");
    await fill('input[type="password"]', "jeton-faux");
    await clickText("dialog[open] button", "Relier");
    await browser.$("#tracker-dialog [role=alert]").waitForDisplayed({ timeout: 15_000 });
    expect(await browser.$("#tracker-dialog [role=alert]").getText()).toContain("refuse le jeton");

    await fill('input[type="password"]', "jeton-e2e");
    await screenshot(browser, "v7-outil-fabricant");
    await clickText("dialog[open] button", "Relier");
    await browser
      .$("dialog[open] #tracker-dialog")
      .waitForExist({ reverse: true, timeout: 15_000, timeoutMsg: "outil Jira relié attendu" });
    const outil = readFileSync(path.join(project(), "recette", "outil.yml"), "utf8");
    expect(outil).toContain("kind: jira");
    expect(outil).toContain("project: BOUT");
    expect(outil).not.toContain("jeton");
  });

  it("crée le ticket, envoie le statut, reprend le commentaire du fabricant (6.4-c, AN3)", async () => {
    await chooseItem("ANO-0900");
    await chooseInPageMenu(".ano", "Créer le ticket dans Jira");
    await browser.waitUntil(
      async () =>
        (await browser.$("main .anosheet__ticket").isExisting()) &&
        (await browser.$("main .anosheet__ticket").getText()).includes("BOUT-1"),
      { timeout: 15_000, timeoutMsg: "ticket BOUT-1 attendu" },
    );
    expect(jira.issues.get("BOUT-1")?.summary).toBe(
      "ANO-0900 Total du panier arrondi au centime supérieur",
    );

    await clickText("main .ano .page-bar button", "Changer le statut");
    await clickText(".menu__item", "En correction");
    await browser.waitUntil(() => jira.transitions.includes("En cours"), {
      timeout: 15_000,
      timeoutMsg: "transition Jira « En cours » attendue",
    });
    expect(jira.issues.get("BOUT-1")?.comments.some((c) => c.body.includes("En correction"))).toBe(
      true,
    );

    const issue = jira.issues.get("BOUT-1");
    issue?.comments.push({ id: "20001", author: "Léa", body: "Corrigé dans la 1.0.1." });
    if (issue) issue.status = "Résolu";
    // La synchronisation qui suit « En correction » peut tourner encore : « Synchroniser » est
    // alors inactif, le menu refermé puis repris jusqu'au commentaire du fabricant.
    await browser.waitUntil(
      async () => {
        if ((await browser.$("main .follow__history").getText()).includes("Léa (fabricant)"))
          return true;
        await browser.keys("Escape");
        await chooseInPageMenu(".ano", "Synchroniser");
        return false;
      },
      { timeout: 15_000, timeoutMsg: "commentaire du fabricant attendu dans le suivi" },
    );
    await browser.waitUntil(
      async () =>
        (await browser.$("main .anosheet__step--now").getText()) === "Corrigée · à vérifier",
      { timeout: 10_000, timeoutMsg: "« Corrigée · à vérifier » repris de Jira attendu" },
    );
    await screenshot(browser, "v7-anomalie-ticket");
    const yaml = readFileSync(anomalyFile(), "utf8");
    expect(yaml).toContain("key: BOUT-1");
  });
});

describe("Version 8, lot A - Critères de sortie et PV (6.5-a à 6.5-d)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const validation = () => path.join(project(), "recette", "validations", "caisse-v1");

  beforeAll(() => {
    // Un produit à part, « Caisse », pour ne pas dépendre des parcours de la version 7.
    const produits = path.join(project(), "recette", "produits.yml");
    mkdirSync(path.dirname(produits), { recursive: true });
    const caisse =
      "- id: caisse\n  name: Caisse\n  versions:\n  - id: caisse-v1\n    number: v1\n    state: inProgress\n";
    if (!existsSync(produits)) writeFileSync(produits, `format: 1\nproducts:\n${caisse}`);
    else if (!readFileSync(produits, "utf8").includes("id: caisse\n")) {
      const text = readFileSync(produits, "utf8");
      writeFileSync(produits, `${text.endsWith("\n") ? text : `${text}\n`}${caisse}`);
    }
    mkdirSync(validation(), { recursive: true });
    writeFileSync(
      path.join(validation(), "validation.yml"),
      "format: 1\nproduct: caisse\nversion: caisse-v1\ncreated: 2026-12-01\n",
    );
  });

  it("règle les critères de sortie du projet (6.5-a)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await clickHidden(`aside button[aria-label="Plus d'actions sur boutique-tests"]`);
    await clickText('[role="menuitem"]', "Réglages du projet…");
    await clickText("dialog[open] .settings__tab", "Critères de sortie");
    await browser.$("dialog[open] .exs__table").waitForDisplayed({ timeout: 10_000 });
    await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>(
        'dialog[open] input[aria-label="Seuil : Réussite des tests"]',
      );
      if (!input) throw new Error("seuil de réussite introuvable");
      input.value = "90";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const file = path.join(project(), "recette", "criteres.yml");
    await browser.waitUntil(
      () => existsSync(file) && readFileSync(file, "utf8").includes("threshold: 90"),
      { timeout: 10_000, timeoutMsg: "recette/criteres.yml attendu avec le seuil 90" },
    );
    await screenshot(browser, "v8-criteres");
    await browser.keys("Escape");
    await browser.$("dialog[open]").waitForExist({ reverse: true, timeout: 10_000 });
  });

  it("la validation montre les critères, puis la décision produit le PV (6.5-b à 6.5-d)", async () => {
    if (!(await browser.$("aside section.camps").isExisting())) {
      await clickHidden('aside button[aria-label^="Plus,"][aria-label$="de boutique-tests"]');
      await browser.execute(() => {
        const item = Array.from(document.querySelectorAll("aside .more__item")).find((li) =>
          li.textContent.includes("Campagnes"),
        );
        item?.querySelector<HTMLElement>("button")?.click();
      });
      await browser.$("aside section.camps").waitForDisplayed({ timeout: 10_000 });
    }
    const toggle = browser.$("aside section.camps .section-head__toggle");
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await clickText("aside .camps__row--validation", "Caisse");
    await browser.$("main .exit").waitForDisplayed({ timeout: 15_000 });
    expect(await browser.$("main .exit").getText()).toContain("Réussite des tests");
    await screenshot(browser, "v8-sortie");

    // Rien n'est encore exécuté : la barre propose « + Campagne », la décision est sous « ⋯ ».
    await chooseInPageMenu(".val", "Prononcer la décision…");
    await browser.$("dialog[open] #decision-dialog").waitForDisplayed({ timeout: 10_000 });
    await browser.execute(() => {
      const radio = document.querySelector<HTMLInputElement>(
        "#decision-dialog input[type='radio'][value='withReserves']",
      );
      if (!radio) throw new Error("« Validée avec réserves » introuvable");
      radio.click();
    });
    await browser.$("dialog[open] .dec__add input").waitForDisplayed({ timeout: 10_000 });
    await browser.$("dialog[open] .dec__add input").setValue("Campagne de non-régression à jouer");
    await clickText("dialog[open] .dec__add button", "+ Ajouter une réserve");
    await screenshot(browser, "v8-decision");
    await browser.$('dialog[open] button[type="submit"][form="decision-dialog"]').click();
    await browser.$("main .pv__page").waitForDisplayed({ timeout: 15_000 });
    expect(await browser.$("main .pv__page").getText()).toContain(
      "Campagne de non-régression à jouer",
    );
    const pvDir = path.join(validation(), "pv");
    const pdfs = existsSync(pvDir) ? readdirSync(pvDir).filter((f) => f.endsWith(".pdf")) : [];
    expect(pdfs.length).toBe(1);
    const bytes = readFileSync(path.join(pvDir, pdfs[0] ?? ""));
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(readFileSync(path.join(validation(), "validation.yml"), "utf8")).toContain(
      "withReserves",
    );
    await screenshot(browser, "v8-pv");
  });
});

describe("Version 8, lot B - Tableau de bord (6.7-a, 6.7-b, 6.5-b bis, 6.7-d)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const validation = () => path.join(project(), "recette", "validations", "caisse-v1");
  const runs = () => path.join(validation(), "executions", "encaissement");

  beforeAll(() => {
    // Le produit « Caisse » (lot A) et deux exécutions de sa campagne sur « Local ».
    const produits = path.join(project(), "recette", "produits.yml");
    mkdirSync(path.dirname(produits), { recursive: true });
    const caisse =
      "- id: caisse\n  name: Caisse\n  versions:\n  - id: caisse-v1\n    number: v1\n    state: inProgress\n";
    if (!existsSync(produits)) writeFileSync(produits, `format: 1\nproducts:\n${caisse}`);
    else if (!readFileSync(produits, "utf8").includes("id: caisse\n")) {
      const text = readFileSync(produits, "utf8");
      writeFileSync(produits, `${text.endsWith("\n") ? text : `${text}\n`}${caisse}`);
    }
    mkdirSync(runs(), { recursive: true });
    if (!existsSync(path.join(validation(), "validation.yml")))
      writeFileSync(
        path.join(validation(), "validation.yml"),
        "format: 1\nproduct: caisse\nversion: caisse-v1\ncreated: 2026-12-01\n",
      );
    writeFileSync(
      path.join(validation(), "encaissement.yml"),
      "format: 1\nname: Encaissement\ntests:\n  - Caisse/Encaisser\n  - Caisse/Rembourser\n",
    );
    const run = (n: number, refund: string) =>
      `format: 1\nenvironment: Local\nnumber: ${String(n)}\nstarted: 2026-12-0${String(n)}T09:00\nfinished: 2026-12-0${String(n)}T09:02\nby: Testeur\ntests:\n  - path: Caisse/Encaisser\n    outcome: passed\n    durationMs: 120\n${refund}`;
    writeFileSync(
      path.join(runs(), "local-E1.yml"),
      run(1, "  - path: Caisse/Rembourser\n    outcome: passed\n    durationMs: 90\n"),
    );
    writeFileSync(
      path.join(runs(), "local-E2.yml"),
      run(
        2,
        "  - path: Caisse/Rembourser\n    outcome: failed\n    category: product\n    cause: body.amount — attendu number\n    step: Rembourser\n    durationMs: 95\n",
      ),
    );
  });

  it("des produits à la version, puis ses échecs et leur catégorie (6.7-a à 6.7-d)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await clickText("aside .board-entry", "Tableau de bord");
    await browser.$("main .prods__cards").waitForDisplayed({ timeout: 15_000 });
    expect(await browser.$("main .prods__cards").getText()).toContain("Caisse");
    // « Lot remboursement », plus long qu'un numéro, ne recouvre pas son taux de réussite.
    expect(
      await browser.execute(() =>
        [...document.querySelectorAll<HTMLElement>(".prods__number")]
          .filter((number) => number.scrollWidth > number.clientWidth)
          .map((number) => number.textContent),
      ),
    ).toEqual([]);
    await screenshot(browser, "v8-tableau-de-bord");

    await clickHidden('main button[aria-label="Voir les versions de Caisse"]');
    await browser.$("main .prod__table").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf("main .page-bar__title")).toBe("Caisse");
    await screenshot(browser, "v8-produit");

    await clickHidden('main button[aria-label="Ouvrir Caisse v1"]');
    await browser.$("main .ver__donut").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("main .ver__donut").getText()).toContain("50 %");
    await screenshot(browser, "v8-version");

    await clickText("main .ver__link", "Voir les échecs");
    await browser.$("main .fail__row").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("main .page__side").getText()).toContain("Rembourser");
    await clickText("main .page__side .menu-button", "Défaut produit");
    await clickText('[role="menuitemradio"]', "Environnement");
    const file = path.join(runs(), "local-E2.yml");
    await browser.waitUntil(() => readFileSync(file, "utf8").includes("category: environment"), {
      timeout: 10_000,
      timeoutMsg: "catégorie « environment » attendue dans l'exécution E2",
    });
    await browser.waitUntil(
      async () => (await browser.$("main .fail__row").getText()).includes("changée"),
      { timeout: 10_000, timeoutMsg: "catégorie changée attendue dans le tableau" },
    );
    await screenshot(browser, "v8-echecs");
  });
});

describe("Version 8, lot C - Analyse d'impact (6.6-a à 6.6-e)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const exigence = () => path.join(project(), "recette", "exigences", "Impact", "EX-IMP-001.yml");
  const revoir = () => path.join(project(), "recette", "a-revoir.yml");
  const contract = (version: string, required: string) =>
    `openapi: 3.0.3\ninfo:\n  title: API Impact\n  version: ${version}\npaths:\n  /impact-orders:\n    post:\n      operationId: createImpactOrder\n      requestBody:\n        content:\n          application/json:\n            schema:\n              type: object\n              properties:\n                items:\n                  type: array\n                  items:\n                    type: object\n${required}                    properties:\n                      qty:\n                        type: integer\n      responses:\n        "201":\n          description: Créée\n`;

  function invoke(cmd: string, args: Record<string, unknown>): Promise<unknown> {
    return browser.execute(
      (name, payload) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: {
              invoke: (cmd: string, args: Record<string, unknown>) => Promise<unknown>;
            };
          }
        ).__TAURI_INTERNALS__.invoke(name, payload),
      cmd,
      args,
    );
  }

  async function projectId(): Promise<string> {
    const { snapshot } = (await invoke("catalog_load", {})) as {
      snapshot: { projects: { id: string; name: string }[] };
    };
    const found = snapshot.projects.find((p) => p.name === "boutique-tests");
    if (!found) throw new Error("projet boutique-tests introuvable");
    return found.id;
  }

  beforeAll(() => {
    // Produit « Impact », une exigence à deux critères, un test qui la couvre (C2) et appelle
    // POST /impact-orders, et le contrat de cette opération en 1.0.0.
    const produits = path.join(project(), "recette", "produits.yml");
    mkdirSync(path.dirname(produits), { recursive: true });
    const impact =
      "- id: impact\n  name: Impact\n  versions:\n  - id: impact-v1\n    number: v1\n    state: inProgress\n";
    if (!existsSync(produits)) writeFileSync(produits, `format: 1\nproducts:\n${impact}`);
    else if (!readFileSync(produits, "utf8").includes("id: impact\n")) {
      const text = readFileSync(produits, "utf8");
      writeFileSync(produits, `${text.endsWith("\n") ? text : `${text}\n`}${impact}`);
    }
    mkdirSync(path.dirname(exigence()), { recursive: true });
    writeFileSync(
      exigence(),
      "format: 1\nid: EX-IMP-001\ntitle: Commander en quantité\nproduct: impact\ntype: business\ncriticality: high\ncriteria:\n  - id: C1\n    text: La commande est créée\n  - id: C2\n    text: Quantité de 1 à 99\nlastCriterion: 2\nsince: impact-v1\n",
    );
    const test = path.join(project(), "Impact", "Commander");
    mkdirSync(test, { recursive: true });
    writeFileSync(
      path.join(test, "folder.yml"),
      "info:\n  name: Commander\n  type: folder\n  tags:\n    - version:impact-v1\n    - exig:EX-IMP-001#C2\n",
    );
    writeFileSync(
      path.join(test, "Créer.yml"),
      "info:\n  name: Créer\n  type: http\n  seq: 1\nhttp:\n  method: POST\n  url: http://localhost/impact-orders\n",
    );
    mkdirSync(path.join(project(), "contracts"), { recursive: true });
    writeFileSync(path.join(project(), "contracts", "impact.yaml"), contract("1.0.0", ""));
    if (existsSync(revoir())) rmSync(revoir());
  });

  it("une exigence dont le sens change marque ses tests à revoir (IM1, 6.6-a, 6.6-b, 6.6-e)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.$("aside .reqs__row--all").waitForDisplayed({ timeout: 15_000 });
    await clickText("aside .reqs__row--all", "Toutes les exigences");
    await chooseRequirementProduct("Impact");
    await chooseItem("EX-IMP-001");
    await clickText("main .req .page-bar button", "Modifier");
    await browser.$("main .req__form").waitForDisplayed({ timeout: 10_000 });
    await browser.execute(() => {
      const input = document.querySelector<HTMLInputElement>(
        "main .reqform__criterion:nth-child(2) input",
      );
      if (!input) throw new Error("critère C2 introuvable");
      input.value = "Quantité de 1 à 50";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await browser.$("main .req__meaning").waitForDisplayed({ timeout: 10_000 });
    await choose("main .req__meaning input[value='review']");
    await clickText("main .req .page-bar button", "Enregistrer");
    await browser.waitUntil(() => existsSync(revoir()), {
      timeout: 10_000,
      timeoutMsg: "recette/a-revoir.yml attendu",
    });
    const text = readFileSync(revoir(), "utf8");
    expect(text).toContain("Impact/Commander");
    expect(text).toContain("EX-IMP-001 C2 modifié");
    expect(readFileSync(exigence(), "utf8")).toContain("Quantité de 1 à 50");
    await browser.$("main .req__review").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("main .req__review").getText()).toContain("à revoir");
    await clickText("main .req__review button", "Voir l'ancienne version");
    await browser.$("main .req__old").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("main .req__old").getText()).toContain("1 à 99");
    await screenshot(browser, "v8-exigence-modifiee");

    // 6.6-e : la ligne « ⟲ 1 À revoir » du référentiel ouvre la liste.
    await clickText("aside .tree__review", "À revoir");
    await browser.$("main .rev__table").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf("main .rev .fact")).toContain("1 test");
    await screenshot(browser, "v8-a-revoir");
  });

  it("une nouvelle version du contrat se compare et marque les tests qui l'appellent (IM2, 6.6-c)", async () => {
    const id = await projectId();
    await invoke("contract_save", {
      project: id,
      path: "contracts/impact.yaml",
      text: contract("1.1.0", "                    required:\n                      - qty\n"),
    });
    await browser.waitUntil(() => readFileSync(revoir(), "utf8").includes("POST /impact-orders"), {
      timeout: 10_000,
      timeoutMsg: "cause du contrat attendue dans a-revoir.yml",
    });
    await browser.waitUntil(
      async () => (await browser.$("main .rev").getText()).includes("API Impact"),
      { timeout: 10_000, timeoutMsg: "cause du contrat attendue dans la liste" },
    );
    await clickText("main .rev__subject", "API Impact");
    // Une bande sous la barre du contrat ; « Détail » dit ce qui change dans chaque endpoint.
    const changes = browser.$("main .changes");
    await changes.waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("main .changes__summary").getText()).toContain("1 changement cassant");
    await clickText("main .changes__link", "Détail");
    await browser.$("main .change").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf("main .change__path")).toBe("/impact-orders");
    expect(await browser.$("main .change__flag--breaking").getText()).toBe("cassant");
    await screenshot(browser, "v8-contrat-compare");
  });

  it("« Toujours valable » retire le test de la liste, « Annuler » le remet (IM3)", async () => {
    await clickText("aside .tree__review", "À revoir");
    // Une table par cause : l'exigence, puis le contrat.
    await waitForAny("main .rev__table", "tests à revoir attendus");
    await clickText("main .rev__action button", "Toujours valable");
    await browser.waitUntil(() => !readFileSync(revoir(), "utf8").includes("Impact/Commander"), {
      timeout: 10_000,
      timeoutMsg: "test retiré de a-revoir.yml attendu",
    });
    await browser.$(".toast__action").click();
    await browser.waitUntil(() => readFileSync(revoir(), "utf8").includes("Impact/Commander"), {
      timeout: 10_000,
      timeoutMsg: "test remis par « Annuler » attendu",
    });
  });
});

describe("Version 9, lot A - Agent (4.10-a à 4.10-e)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const contract = `openapi: 3.0.3\ninfo:\n  title: API Agent\n  version: 1.0.0\nservers:\n  - url: http://localhost:9\npaths:\n  /agent-orders:\n    post:\n      operationId: createAgentOrder\n      summary: Créer une commande\n      requestBody:\n        content:\n          application/json:\n            schema:\n              type: object\n              properties:\n                items:\n                  type: array\n      responses:\n        "201":\n          description: Créée\n        "400":\n          description: Commande vide\n`;

  /** Fichiers `folder.yml` du projet qui contiennent `text`. */
  function foldersWith(text: string): string[] {
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith(".")) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === "folder.yml" && readFileSync(full, "utf8").includes(text))
          found.push(path.relative(project(), dir));
      }
    };
    walk(project());
    return found;
  }

  async function rowAction(name: string, action: string): Promise<void> {
    await browser.execute((label) => {
      const row = Array.from(document.querySelectorAll('aside li[role="presentation"]')).find(
        (li) => li.querySelector(".row__name")?.textContent.trim() === label,
      );
      const more = row?.querySelector<HTMLElement>(".row__more");
      if (!more) throw new Error(`ligne « ${label} » introuvable`);
      more.click();
    }, name);
    await clickText('aside [role="menuitem"]', action);
  }

  async function waitText(selector: string, text: string, message: string): Promise<void> {
    await browser.waitUntil(
      () =>
        browser.execute(
          (css, label) =>
            Array.from(document.querySelectorAll(css)).some((e) => e.textContent.includes(label)),
          selector,
          text,
        ),
      { timeout: 15_000, timeoutMsg: message },
    );
  }

  beforeAll(() => {
    // Contrat « API Agent », produit « Agent » et son exigence à deux critères, et un test qui
    // lit une commande annulée en l'attendant « pending » (faux service Claude, /demo/orders/1).
    mkdirSync(path.join(project(), "contracts"), { recursive: true });
    writeFileSync(path.join(project(), "contracts", "agent.yaml"), contract);
    const produits = path.join(project(), "recette", "produits.yml");
    mkdirSync(path.dirname(produits), { recursive: true });
    const agent =
      "- id: agent\n  name: Agent\n  versions:\n  - id: agent-v1\n    number: v1\n    state: inProgress\n";
    if (!existsSync(produits)) writeFileSync(produits, `format: 1\nproducts:\n${agent}`);
    else if (!readFileSync(produits, "utf8").includes("id: agent\n")) {
      const text = readFileSync(produits, "utf8");
      writeFileSync(produits, `${text.endsWith("\n") ? text : `${text}\n`}${agent}`);
    }
    const exigence = path.join(project(), "recette", "exigences", "Agent", "EX-AGT-001.yml");
    mkdirSync(path.dirname(exigence), { recursive: true });
    writeFileSync(
      exigence,
      "format: 1\nid: EX-AGT-001\ntitle: Commander\nproduct: agent\ntype: business\ncriticality: high\ncriteria:\n  - id: C1\n    text: Une commande d'un article est créée\n  - id: C2\n    text: Une commande vide est refusée\nlastCriterion: 2\nsince: agent-v1\n",
    );
    const test = path.join(project(), "Statut commande");
    mkdirSync(test, { recursive: true });
    writeFileSync(
      path.join(test, "folder.yml"),
      "info:\n  name: Statut commande\n  type: folder\n",
    );
    writeFileSync(
      path.join(test, "Lire.yml"),
      `info:\n  name: Lire la commande\n  type: http\n  seq: 1\nhttp:\n  method: GET\n  url: ${claude?.url ?? ""}/demo/orders/1\nruntime:\n  assertions:\n    - expression: res.body.status\n      operator: eq\n      value: pending\n`,
    );
  });

  it("Préférences › Agent : la clé se vérifie et reste pour la session (4.10-e)", async () => {
    await restart();
    await browser.execute(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: ",", ctrlKey: true }));
    });
    await browser.$("dialog[open]").waitForExist({ timeout: 10_000 });
    await clickText("dialog[open] .preferences__section", "Agent");
    await browser.$("dialog[open] .agent").waitForDisplayed({ timeout: 10_000 });
    await browser.execute((key) => {
      const input = document.querySelector<HTMLInputElement>(
        'dialog[open] .agent input[type="password"]',
      );
      if (!input) throw new Error("champ de la clé introuvable");
      input.value = key;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, CLAUDE_KEY);
    // Sans coffre dans le conteneur, la clé reste pour la session (dit par la note).
    await waitText("dialog[open] .agent__note", "session", "clé gardée pour la session attendue");
    await clickText("dialog[open] .agent button", "Vérifier la clé");
    await browser.$("dialog[open] .agent__ok").waitForDisplayed({ timeout: 15_000 });
    await screenshot(browser, "v9-agent-preferences");
    await browser.keys("Escape");
    await browser.$("dialog[open]").waitForExist({ reverse: true, timeout: 5_000 });
  });

  it("génère des tests depuis un contrat, puis les crée (AG1, 4.10-a, 4.10-b)", async () => {
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await waitText("aside .contract-row__main", "API Agent", "contrat « API Agent » attendu");
    await clickText("aside .contract-row__main", "API Agent");
    await chooseInContractMenu("Générer des tests…");
    await browser.$("dialog[open] .gen").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("dialog[open] .gen__ops").getText()).toContain("/agent-orders");
    await screenshot(browser, "v9-agent-generer");
    await clickText("dialog[open] button", "Générer");
    await browser.waitUntil(async () => (await browser.$$("main .agt__row").length) === 2, {
      timeout: 20_000,
      timeoutMsg: "deux propositions attendues",
    });
    expect(await browser.$("main .agt").getText()).toContain("Refuser une commande vide");
    await screenshot(browser, "v9-agent-propositions");
    // Ce qui est parti : le contrat et ses opérations, jamais la clé dans le corps.
    const sent = JSON.stringify(claude?.requests.at(-1) ?? {});
    expect(sent).toContain("POST /agent-orders");
    expect(sent).not.toContain(CLAUDE_KEY);

    await clickText("main .agt .page-bar button", "Créer");
    await browser.waitUntil(
      () => existsSync(path.join(project(), "Agent", "Refuser une commande vide")),
      {
        timeout: 15_000,
        timeoutMsg: "tests créés dans « Agent » attendus",
      },
    );
  });

  it("génère un test par critère d'une exigence, liés à leur critère (AG2, 4.10-c)", async () => {
    await browser.$("aside .reqs__row--all").waitForDisplayed({ timeout: 15_000 });
    await clickText("aside .reqs__row--all", "Toutes les exigences");
    await chooseRequirementProduct("Agent");
    await chooseItem("EX-AGT-001");
    await chooseInPageMenu(".req", "Générer des tests");
    await waitText("main .agt", "Commande vide refusée", "propositions par critère attendues");
    await screenshot(browser, "v9-agent-exigence");
    await clickText("main .agt .page-bar button", "Créer");
    await browser.waitUntil(() => foldersWith("exig:EX-AGT-001#C2").length === 1, {
      timeout: 15_000,
      timeoutMsg: "test lié à EX-AGT-001 C2 attendu",
    });
    expect(foldersWith("exig:EX-AGT-001#C1")).toHaveLength(1);
    expect(foldersWith("version:agent-v1").length).toBeGreaterThanOrEqual(2);
  });

  it("analyse un échec du run et corrige l'assertion du test (AG3, 4.10-d)", async () => {
    await waitText("aside .row__name", "Statut commande", "test « Statut commande » attendu");
    await rowAction("Statut commande", "Exécuter le test");
    await waitText(".run__progress", "en échec", "run en échec attendu");
    await browser.$(".run__side .ana__start").waitForDisplayed({ timeout: 15_000 });
    await browser.$(".run__side .ana__start").click();
    await browser.$(".run__side .ana__card").waitForDisplayed({ timeout: 20_000 });
    const card = await browser.$(".run__side .ana__card").getText();
    expect(card).toContain("Le test attend un statut dépassé");
    expect(card).toContain("cancelled");
    // Le contexte envoyé est l'échec, sans en-tête d'authentification ni cookie.
    const sent = JSON.stringify(claude?.requests.at(-1) ?? {});
    expect(sent).toContain("pending");
    expect(sent.toLowerCase()).not.toContain("authorization");
    await screenshot(browser, "v9-agent-analyse");
    await clickText(".run__side .ana__actions button", "C'est le test");
    const file = path.join(project(), "Statut commande", "Lire.yml");
    await browser.waitUntil(() => readFileSync(file, "utf8").includes("cancelled"), {
      timeout: 10_000,
      timeoutMsg: "assertion corrigée dans Lire.yml attendue",
    });
  });
});

describe("Version 9, lot B - Note de qualité (4.11-a, 4.11-b)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");

  beforeAll(() => {
    // Un dossier « Qualité » : un test de deux étapes (valeur en dur, sans durée fixée) et un
    // test d'une étape qui ne vérifie que son code HTTP.
    const write = (dir: string, file: string, text: string) => {
      mkdirSync(path.join(project(), dir), { recursive: true });
      writeFileSync(path.join(project(), dir, file), text);
    };
    write(
      "Qualité/Commander",
      "1-creer.yml",
      `info:\n  name: Créer la commande\n  type: http\n  seq: 1\nhttp:\n  method: POST\n  url: "{{baseUrl}}/agent-orders"\n  body:\n    type: json\n    data: '{"sku":"SKU-42"}'\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: "201"\n    - expression: res.body.status\n      operator: eq\n      value: pending\n  actions:\n    - type: set-variable\n      phase: after-response\n      selector:\n        expression: res.body.id\n        method: jsonq\n      variable:\n        name: order.id\n        scope: runtime\n`,
    );
    write(
      "Qualité/Commander",
      "2-lire.yml",
      `info:\n  name: Lire la commande\n  type: http\n  seq: 2\nhttp:\n  method: GET\n  url: "{{baseUrl}}/commandes/{{order.id}}"\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: "200"\n    - expression: res.body.id\n      operator: eq\n      value: "{{order.id}}"\n`,
    );
    write(
      "Qualité/Lister",
      "lister.yml",
      `info:\n  name: Lister\n  type: http\n  seq: 1\nhttp:\n  method: GET\n  url: "{{baseUrl}}/agent-orders"\nruntime:\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: "200"\n`,
    );
  });

  it("notes d'un dossier, puis détail d'un test et son action (NQ1, NQ2, R4)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll("aside .row__name")).some(
            (r) => r.textContent.trim() === "Qualité",
          ),
        ),
      { timeout: 15_000, timeoutMsg: "dossier « Qualité » attendu" },
    );
    await clickText("aside .row__name", "Qualité");
    await waitForAny("main .folder__view", "vues du dossier attendues");
    await clickText("main .folder__view", "Qualité");
    await browser.$("main .fq__table").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf("main .folder__notes")).toMatch(/^2 tests · note moyenne/);
    const rows = await browser.$$("main .fq__row").map((r) => r.getText());
    expect(rows.join("\n")).toContain("Commander");
    expect(rows.join("\n")).toContain("Lister");
    await screenshot(browser, "v9-qualite-dossier");

    await clickText("main .fq__open", "Commander");
    // La note est dans le « ⋯ » du test, qui ouvre sa page « Qualité » (PT14).
    await browser.$("main .test__bar .page-bar__more").waitForDisplayed({ timeout: 10_000 });
    await chooseInTestMenu("Qualité");
    await browser.$("main .test__grade").waitForDisplayed({ timeout: 10_000 });
    expect(await browser.$("main .test__grade").getText()).toMatch(/^[A-E] · \d+\/100$/);
    await browser.waitUntil(async () => (await browser.$$("main .qual__row").length) === 6, {
      timeout: 10_000,
      timeoutMsg: "six critères attendus",
    });
    const detail = await browser.$("main .qual__list").getText();
    expect(detail).toContain("2 / 2 étapes");
    expect(detail).toContain("« SKU-42 »");
    expect(detail).toContain("order.id extrait puis relu");
    expect(detail).toContain("l'étape 2 n'appelle aucune opération d'un contrat");
    await screenshot(browser, "v9-qualite-test");

    // R4 : « Fixer une durée » ouvre la première étape.
    await clickText("main .qual__row button", "Fixer une durée");
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll("main .step--shown .step__name")).some(
            (n) => n.textContent.trim() === "Créer la commande",
          ),
        ),
      { timeout: 10_000, timeoutMsg: "étape « Créer la commande » ouverte attendue" },
    );
  });
});

describe("Version 9, lot C - Tests de sécurité (3.6-a, 3.6-b)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  let secure: FakeSecure | undefined;
  /** Environnements d'origine, remis après : `baseUrl` vise le faux service le temps du test. */
  const saved = new Map<string, string>();

  beforeAll(async () => {
    secure = await startFakeSecure();
    const contract = [
      "openapi: 3.0.3",
      "info:",
      "  title: API Sécurisée",
      "  version: 1.0.0",
      "servers:",
      `  - url: ${secure.url}`,
      "security:",
      "  - jeton: []",
      "components:",
      "  securitySchemes:",
      "    jeton:",
      "      type: http",
      "      scheme: bearer",
      "paths:",
      "  /secure-orders:",
      "    post:",
      "      operationId: createSecureOrder",
      "      requestBody:",
      "        content:",
      "          application/json:",
      "            schema:",
      "              type: object",
      "              properties:",
      "                note:",
      "                  type: string",
      "      responses:",
      '        "201":',
      "          description: Créée",
      "  /secure-orders/{id}:",
      "    get:",
      "      operationId: readSecureOrder",
      "      parameters:",
      "        - name: id",
      "          in: path",
      "          required: true",
      "          schema:",
      "            type: integer",
      "      responses:",
      '        "200":',
      "          description: La commande",
      "",
    ].join("\n");
    mkdirSync(path.join(project(), "contracts"), { recursive: true });
    writeFileSync(path.join(project(), "contracts", "securisee.yaml"), contract);
    const envs = path.join(project(), "environments");
    if (existsSync(envs))
      for (const file of readdirSync(envs)) {
        const full = path.join(envs, file);
        const text = readFileSync(full, "utf8");
        // `baseUrl` vers le faux service, et le jeton que lit l'authentification du contrat.
        const changed = text.replace(
          /\n( *)- name: baseUrl\n(\s+)value: .*/g,
          (_all, indent: string, inner: string) =>
            `\n${indent}- name: baseUrl\n${inner}value: ${secure?.url ?? ""}\n${indent}- name: token\n${inner}value: ${SECURE_TOKEN}`,
        );
        if (changed !== text) {
          saved.set(full, text);
          writeFileSync(full, changed);
        }
      }
  });

  afterAll(async () => {
    for (const [file, text] of saved) writeFileSync(file, text);
    await secure?.close();
  });

  it("contrôles tirés du contrat, puis résultats et anomalie (SE1, SE2)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll("aside .contract-row__main")).some((r) =>
            r.textContent.includes("API Sécurisée"),
          ),
        ),
      { timeout: 15_000, timeoutMsg: "contrat « API Sécurisée » attendu" },
    );
    await clickText("aside .contract-row__main", "API Sécurisée");
    await chooseInContractMenu("Sécurité…");
    await browser.$("main .sec__list").waitForDisplayed({ timeout: 10_000 });
    const kinds = (await browser.$$("main .sec__kind").map((k) => k.getText())).join("\n");
    expect(kinds).toContain("Accès sans jeton");
    expect(kinds).toContain("Accès à la ressource d'un autre");
    expect(await textOf("main .sec .page-bar")).toContain("7 contrôles tirés du contrat");
    await screenshot(browser, "v9-securite-controles");

    await clickText("main .sec .page-bar button", "Lancer 7 contrôles");
    // Un environnement protégé demande confirmation (R5).
    await browser.waitUntil(
      async () =>
        (await browser.$("main .sec__table").isExisting()) ||
        (await browser.$("main .sec__confirm").isExisting()),
      { timeout: 20_000, timeoutMsg: "résultats ou confirmation attendus" },
    );
    if (await browser.$("main .sec__confirm").isExisting())
      await clickText("main .sec__confirm button", "Lancer quand même");
    await browser.$("main .sec__table").waitForDisplayed({ timeout: 20_000 });
    const rows = (await browser.$$("main .sec__row").map((r) => r.getText())).join("\n");
    expect(rows).toContain("X-Content-Type-Options");
    expect(rows).toMatch(/Accès à la ressource d'un autre\s*GET \/secure-orders/);
    expect(await textOf("main .sec .page-bar")).toContain("4 constats sur 7 contrôles");
    expect(secure?.calls.some((c) => c.startsWith("GET /secure-orders/"))).toBe(true);
    await browser.$("main .sec__exchange").waitForDisplayed({ timeout: 5_000 });
    await screenshot(browser, "v9-securite-resultats");

    // « Créer une anomalie » ouvre la création, préremplie depuis le constat.
    await clickText("main .sec__action button", "Créer une anomalie");
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll("dialog[open]")).some((d) =>
            d.textContent.includes("Sécurité · API Sécurisée"),
          ),
        ),
      { timeout: 10_000, timeoutMsg: "anomalie préremplie attendue" },
    );
    await browser.keys("Escape");
    await browser.$("dialog[open]").waitForExist({ reverse: true, timeout: 5_000 });
    // Le résultat est gardé sur le poste, jamais dans le projet (Q4).
    expect(existsSync(path.join(project(), "securite"))).toBe(false);
  });
});

describe("Version 9, lot D - Tests de charge (5.4-a, 5.4-b)", () => {
  const project = () => path.join(sandbox.home, "arnod", "boutique-tests");
  const folder = () => path.join(project(), "Charge e2e");
  let server: Server | undefined;
  let calls = 0;

  beforeAll(async () => {
    // Faux service : une commande créée, puis lue (un peu plus lente).
    server = createServer((req, res) => {
      calls += 1;
      const created = req.method === "POST";
      setTimeout(
        () => {
          res.writeHead(created ? 201 : 200, { "content-type": "application/json" });
          res.end(JSON.stringify({ id: 7, status: "pending" }));
        },
        created ? 5 : 20,
      );
    });
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    // Dernier parcours de la suite : le test reste dans le bac à sable.
    mkdirSync(folder(), { recursive: true });
    writeFileSync(
      path.join(folder(), "creer.yml"),
      `info:\n  name: Créer une commande\n  type: http\n  seq: 1\nhttp:\n  method: POST\n  url: ${url}/orders\n`,
    );
    writeFileSync(
      path.join(folder(), "lire.yml"),
      `info:\n  name: Lire la commande\n  type: http\n  seq: 2\nhttp:\n  method: GET\n  url: ${url}/orders/7\n`,
    );
  });

  afterAll(async () => {
    server?.closeAllConnections();
    await new Promise<void>((resolve) =>
      server?.close(() => {
        resolve();
      }),
    );
  });

  it("réglage puis charge courte : chiffres, courbes, étapes (CH1, CH2)", async () => {
    await restart();
    const expand = browser.$('aside button[aria-label="Déplier boutique-tests"]');
    if (await expand.isExisting()) await expand.click();
    await browser.waitUntil(
      () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll("aside .row__name")).some(
            (r) => r.textContent.trim() === "Charge e2e",
          ),
        ),
      { timeout: 15_000, timeoutMsg: "test « Charge e2e » attendu" },
    );
    await browser.execute(() => {
      const row = Array.from(document.querySelectorAll('aside li[role="presentation"]')).find(
        (li) => li.querySelector(".row__name")?.textContent.trim() === "Charge e2e",
      );
      const more = row?.querySelector<HTMLElement>(".row__more");
      if (!more) throw new Error("ligne « Charge e2e » introuvable");
      more.click();
    });
    await clickText('[role="menuitem"]', "Charge…");
    await browser.$("main .chg__fields").waitForDisplayed({ timeout: 10_000 });
    expect(await textOf("main .chg .page-bar")).toContain("2 étapes jouées en boucle");
    await screenshot(browser, "v9-charge-reglage");

    // Une charge courte : 3 utilisateurs, montée 1 s, 3 s, pause 0,1 s.
    const inputs = await browser.$$("main .chg__field input");
    const values = ["3", "1", "0.05", "0.1"];
    for (const [i, value] of values.entries()) {
      const input = inputs[i];
      if (!input) throw new Error(`champ ${String(i)} introuvable`);
      await input.setValue(value);
    }
    await clickText("main .chg .page-bar button", "Lancer la charge");
    await browser.waitUntil(
      async () =>
        (await browser.$("main .chg__confirm").isExisting()) ||
        (await browser.$("main .chg__figures").isExisting()),
      { timeout: 10_000, timeoutMsg: "charge ou confirmation attendue" },
    );
    if (await browser.$("main .chg__confirm").isExisting())
      await clickText("main .chg__confirm button", "Lancer quand même");
    // En direct, puis « terminée » à la fin de la durée.
    await browser.waitUntil(
      async () => (await textOf("main .chg .page-bar")).includes("terminée"),
      { timeout: 20_000, timeoutMsg: "charge terminée attendue" },
    );
    const head = await textOf("main .chg .page-bar");
    expect(head).toContain("3 s · 3 utilisateurs");
    const steps = (await browser.$$("main .chg__row").map((r) => r.getText())).join("\n");
    expect(steps).toContain("1 · Créer une commande");
    expect(steps).toContain("2 · Lire la commande");
    expect(await browser.$$("main .chg__chart polyline").length).toBe(2);
    expect(calls).toBeGreaterThan(6);
    await screenshot(browser, "v9-charge-resultat");
    // Le résultat est gardé sur le poste, jamais dans le projet (Q4).
    expect(existsSync(path.join(project(), "charge"))).toBe(false);
  });
});

describe("Glisser partout (2.3-c, 4.7-a ter, 6.2-c bis, 6.3-e bis, 4.1-a quinquies)", () => {
  // Un projet à part, créé au début et oublié à la fin.
  const NAME = "Glisser partout";
  const PAY = "Paiements/Payer une commande";
  const EXPIRED = "Paiements/Carte expirée";
  const REQUIREMENTS = `aside [aria-label="Exigences de ${NAME}"]`;
  const CAMPAIGNS = `aside [aria-label="Campagnes de ${NAME}"]`;
  const project = () => path.join(sandbox.home, "arnod", NAME);
  const read = (file: string) => readFileSync(path.join(project(), file), "utf8");
  const row = (folder: string) => `aside .row__main[data-path="${folder}"]`;
  const campaign = (name: string) => `${CAMPAIGNS} .camps__row[aria-label^="Campagne ${name} "]`;
  let projectId = "";

  function invoke(cmd: string, args: unknown): Promise<unknown> {
    return browser.execute(
      (name, payload) =>
        (
          window as unknown as {
            __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => Promise<unknown> };
          }
        ).__TAURI_INTERNALS__.invoke(name, payload),
      cmd,
      args,
    );
  }

  /**
   * Saisit la ligne `source`, ou un fichier de l'explorateur. WebDriver ne joue pas le glisser natif :
   * ses évènements partent de la page. Le navigateur n'y écrit pas `dropEffect`, par lequel une cible
   * dit qu'elle prend ce qui la survole : il est rendu modifiable.
   */
  async function grab(source: string | { name: string; text: string }): Promise<void> {
    await browser.execute((from) => {
      const dataTransfer = Object.defineProperty(new DataTransfer(), "dropEffect", {
        value: "none",
        writable: true,
      });
      (window as unknown as { __held: DataTransfer }).__held = dataTransfer;
      if (typeof from !== "string") {
        dataTransfer.items.add(new File([from.text], from.name));
        return;
      }
      const element = document.querySelector(from);
      if (!element) throw new Error(`« ${from} » introuvable`);
      element.dispatchEvent(
        new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer }),
      );
    }, source);
  }

  /** Survole `target` avec ce qui est saisi, ou l'y dépose. */
  async function drag(type: "dragover" | "drop", target: string): Promise<void> {
    await browser.execute(
      (kind, css) => {
        const element = document.querySelector(css);
        if (!element) throw new Error(`« ${css} » introuvable`);
        // Un pointeur ne survole que ce qui se voit.
        element.scrollIntoView({ block: "center" });
        const dataTransfer = (window as unknown as { __held: DataTransfer }).__held;
        element.dispatchEvent(
          new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer }),
        );
      },
      type,
      target,
    );
  }

  /** Reste au-dessus de `target` jusqu'à voir `mark`, comme un pointeur qui ne bouge plus. */
  async function hover(target: string, mark: string): Promise<void> {
    await browser.waitUntil(
      async () => {
        await drag("dragover", target);
        return browser.$(mark).isExisting();
      },
      { timeout: 10_000, timeoutMsg: `${mark} attendu au survol de ${target}` },
    );
  }

  async function open(content: Record<string, string>, shown: string): Promise<void> {
    await invoke("layout_open_selection", { content: { ...content, projectId } });
    await browser.$(shown).waitForDisplayed({ timeout: 15_000 });
  }

  /** Attend la notification `text`, puis choisit « Annuler ». */
  async function undo(text: string): Promise<void> {
    await browser.waitUntil(async () => (await toastText(browser)).includes(text), {
      timeout: 10_000,
      timeoutMsg: `notification « ${text} » attendue`,
    });
    await clickText(".toast__action", "Annuler");
  }

  async function until(file: string, matches: (text: string) => boolean): Promise<void> {
    await browser.waitUntil(() => existsSync(path.join(project(), file)) && matches(read(file)), {
      timeout: 10_000,
      timeoutMsg: `${file} attendu à jour`,
    });
  }

  beforeAll(async () => {
    const created = (await invoke("project_create", {
      name: NAME,
      location: path.join(sandbox.home, "arnod"),
      workspaceId: null,
    })) as { projectId: string };
    projectId = created.projectId;
    const request = (name: string, address: string) =>
      `info:\n  name: ${name}\n  type: http\n  seq: 1\nhttp:\n  method: GET\n  url: http://127.0.0.1:9/${address}\n`;
    const files = {
      "Rechercher.yml": request("Rechercher", "orders?qty={{qty}}"),
      [`${PAY}/payer.yml`]: request("Payer", "payments"),
      [`${EXPIRED}/refuser.yml`]: request("Refuser", "payments/expired"),
      "recette/produits.yml":
        "format: 1\nproducts:\n- id: boutique\n  name: Boutique\n  versions:\n  - id: boutique-v1\n    number: v1\n    state: inProgress\n",
      "recette/exigences/Paiement/EX-PAI-001.yml":
        "format: 1\nid: EX-PAI-001\ntitle: Refuser une carte expirée\nproduct: boutique\ntype: business\ncriticality: high\ncriteria:\n- id: C1\n  text: Le paiement est refusé\n- id: C2\n  text: Le client peut changer de carte\nlastCriterion: 2\nsince: boutique-v1\n",
      "recette/validations/boutique-v1/validation.yml":
        "format: 1\nproduct: boutique\nversion: boutique-v1\ncreated: 2026-12-01\n",
      "recette/validations/boutique-v1/smoke.yml": `format: 1\nname: Smoke\ntests:\n- ${PAY}\n`,
      "recette/validations/boutique-v1/regression.yml": `format: 1\nname: Régression\ntests:\n- ${PAY}\n`,
    };
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(project(), file)), { recursive: true });
      writeFileSync(path.join(project(), file), text);
    }
    await restart();
    await open({ kind: "test", path: PAY }, "main .test .steps");
    await browser.$(row(EXPIRED)).waitForExist({ timeout: 15_000 });
  });

  afterAll(async () => {
    await invoke("project_forget", { projectId });
  });

  it("une collection déposée pendant qu'un test est ouvert remplit « Importer » ; rien n'est écrit avant (GP1, R6)", async () => {
    const before = readdirSync(project()).sort();
    const copies = path.join(sandbox.dataDir, "depots");
    await grab({
      name: "boutique.postman_collection.json",
      text: readFileSync(
        path.join(
          import.meta.dirname,
          "../src-tauri/core/src/postman/fixtures/boutique.postman_collection.json",
        ),
        "utf8",
      ),
    });
    await hover("main .test", ".drop-frame");
    expect(await textOf(".drop-frame__text")).toBe(`Déposez pour ajouter à « ${NAME} »`);
    await screenshot(browser, "glisser-fichier");

    await drag("drop", "main .test");
    await browser.$("dialog[open] .import__source-name").waitForDisplayed({ timeout: 15_000 });
    // La fenêtre nomme le fichier déposé, jamais sa copie de travail.
    const source = await textOf("dialog[open] .import__source");
    expect(source).toContain("boutique.postman_collection.json");
    expect(source).toContain("Collection Postman · 5 requêtes dans 3 dossiers");
    expect(readdirSync(project()).sort()).toEqual(before);
    expect(readdirSync(copies)).toHaveLength(1);

    await browser.$("dialog[open] .button--primary").click();
    await browser.$("main .report").waitForDisplayed({ timeout: 15_000 });
    const added = readdirSync(project()).filter((name) => !before.includes(name));
    expect(added).toContain("Boutique");
    expect(existsSync(path.join(project(), "Boutique", "Commandes"))).toBe(true);
    // La copie de travail ne sert qu'à l'import.
    await browser.waitUntil(() => readdirSync(copies).length === 0, {
      timeout: 10_000,
      timeoutMsg: "copie de travail effacée attendue",
    });
  });

  it("un fichier CSV déposé sur « Données » en fait le jeu de données de la requête (GP7, 4.7-a ter)", async () => {
    await open({ kind: "request", path: "Rechercher.yml" }, ".request-pane .editor__url");
    await chooseInRow("send", "Données", "Rechercher");
    await browser.$(".request-pane .data").waitForDisplayed({ timeout: 10_000 });
    await grab({ name: "quantites.csv", text: "qty,attendu\n1,201\n0,400\n" });
    await hover(".request-pane .data", ".data__frame");
    // Le panneau passe avant la fenêtre : un seul cadre (R7).
    expect(await browser.$$(".drop-frame").length).toBe(1);
    expect(await textOf(".drop-frame__text")).toBe("Déposez pour en faire le jeu de données");
    await screenshot(browser, "glisser-donnees");

    await drag("drop", ".request-pane .data");
    await browser.waitUntil(async () => (await browser.$$(".data__table tbody tr").length) === 2, {
      timeout: 10_000,
      timeoutMsg: "deux cas attendus",
    });
    expect(read("données/quantites.csv")).toBe("qty,attendu\n1,201\n0,400\n");
    expect(read("Rechercher.yml")).toContain("data-file:données/quantites.csv");
    await undo("quantites.csv");
    await until("Rechercher.yml", (text) => !text.includes("quantites.csv"));
    expect(existsSync(path.join(project(), "données", "quantites.csv"))).toBe(false);
  });

  it("un test glissé couvre une exigence, dont le dossier s'ouvre au survol ; « Annuler » le délie (GP3, GP6)", async () => {
    const files = () => readdirSync(path.join(project(), EXPIRED)).sort();
    const before = files();
    await grab(row(EXPIRED));
    // Le dossier « Paiement » est replié : s'y arrêter l'ouvre, sans rien y déposer.
    await hover(`${REQUIREMENTS} .reqs__row--folder`, `${REQUIREMENTS} .reqs__row--requirement`);
    await hover(`${REQUIREMENTS} .reqs__row--requirement`, ".reqs__row--drop");
    await screenshot(browser, "glisser-exigence");

    await drag("drop", `${REQUIREMENTS} .reqs__row--requirement`);
    await until(`${EXPIRED}/folder.yml`, (text) => text.includes("exig:EX-PAI-001"));
    await undo("« Carte expirée » couvre EX-PAI-001.");
    await browser.waitUntil(() => files().length === before.length, {
      timeout: 10_000,
      timeoutMsg: "lien à l'exigence retiré attendu",
    });
    // Le lien avait créé `folder.yml` : l'annuler rend le dossier du test tel qu'il était (R3).
    expect(files()).toEqual(before);
  });

  it("un test glissé rejoint une campagne ; celle qui le joue déjà le refuse (GP4, R2, 6.3-e bis)", async () => {
    const smoke = "recette/validations/boutique-v1/smoke.yml";
    await grab(row(PAY));
    await drag("dragover", campaign("Smoke"));
    await drag("drop", campaign("Smoke"));
    expect(read(smoke).split(PAY)).toHaveLength(2);

    await grab(row(EXPIRED));
    await hover(campaign("Smoke"), ".camps__row--drop");
    await screenshot(browser, "glisser-campagne");
    await drag("drop", campaign("Smoke"));
    await until(smoke, (text) => text.includes(EXPIRED));
    await undo("« Carte expirée » rejoint la campagne « Smoke ».");
    await until(smoke, (text) => !text.includes(EXPIRED));
  });

  it("sans glisser : « Ajouter à une campagne ▸ » et « Couvrir une exigence… » (GP8, 4.1-a quinquies)", async () => {
    const openMenu = () =>
      browser.execute((css) => {
        document
          .querySelector(css)
          ?.closest(".row")
          ?.querySelector<HTMLElement>(".row__more")
          ?.click();
      }, row(EXPIRED));
    await openMenu();
    await clickText('aside [role="menuitem"]', "Ajouter à une campagne");
    await browser.$("aside .menu__list--sub").waitForDisplayed({ timeout: 10_000 });
    await screenshot(browser, "glisser-menu");
    await clickText('aside .menu__list--sub [role="menuitem"]', "Régression");
    const regression = "recette/validations/boutique-v1/regression.yml";
    await until(regression, (text) => text.includes(EXPIRED));
    // Rejoindre une campagne n'en retire rien (R1).
    expect(read(regression)).toContain(PAY);

    await openMenu();
    await clickText('aside [role="menuitem"]', "Couvrir une exigence…");
    await browser.$("main .covers__search input").waitForDisplayed({ timeout: 15_000 });
    await browser.$("main .covers__search input").setValue("carte");
    // La première proposition est l'exigence entière ; ses critères la suivent.
    await waitForAny("main .covers__option", "exigence proposée attendue");
    await browser.keys("Enter");
    await until(`${EXPIRED}/folder.yml`, (text) => text.includes("exig:EX-PAI-001"));
    await browser.waitUntil(
      async () => (await textOf("main .covers__open")).startsWith("EX-PAI-001"),
      { timeout: 10_000, timeoutMsg: "« Couvre EX-PAI-001 » attendu dans la page du test" },
    );
  });

  it("un test déposé dans la page d'un autre en devient une étape, qui le joue (GP5)", async () => {
    await open({ kind: "test", path: PAY }, "main .test .steps");
    await grab(row(EXPIRED));
    await hover("main .test .step", ".step--drop-before, .step--drop-after");
    await drag("drop", "main .test .step");
    await browser.waitUntil(async () => (await browser.$$("main .test .step").length) === 2, {
      timeout: 10_000,
      timeoutMsg: "deux étapes attendues",
    });
    expect(await textOf("main .test .steps")).toContain("Carte expirée");
    await until("opencollection.yml", (text) => text.includes(EXPIRED));
    // Le test joué reste à sa place : rien n'est copié ni déplacé (R1).
    expect(existsSync(path.join(project(), EXPIRED, "refuser.yml"))).toBe(true);
  });
});
