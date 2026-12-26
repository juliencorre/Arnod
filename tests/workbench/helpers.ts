import { flushPromises } from "@vue/test-utils";

import { useWorkbenchStore } from "@/stores/workbench";

import { installFakeCore, type FakeCore } from "../fakeCore";
import { newRequest } from "../fakeWorkbench";
import { BOUTIQUE_TESTS, boutiqueSnapshot } from "../fixtures";
import { type AppWrapper, mountApp } from "../mountApp";

/** Monte l'application sur « boutique-tests » avec un petit projet, et l'ouvre. */
export async function openProject(
  setup?: (core: FakeCore) => void,
  snapshot = boutiqueSnapshot(),
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const core = installFakeCore(snapshot);
  const wb = core.workbench;
  wb.folders.add("Clients");
  wb.requests.set("Clients/lister.yml", newRequest("Lister", { url: "{{baseUrl}}/clients" }));
  wb.requests.set("Clients/creer.yml", newRequest("Créer", { method: "POST" }));
  wb.requests.set("sante.yml", newRequest("Santé"));
  setup?.(core);
  const app = await mountApp();
  const card = app.findAll("main article").find((a) => a.find("h2").text() === "boutique-tests");
  const open = card?.findAll("button").find((b) => b.text().includes("Ouvrir"));
  if (!open) throw new Error("bouton d'ouverture introuvable");
  await open.trigger("click");
  await flushPromises();
  return { app, core };
}

/**
 * « Clients » range aussi un sous-dossier : c'est un dossier ordinaire, pas un test. Ses requêtes ne
 * sont pas des étapes, chacune a donc son onglet (docs/plan-test-une-page.md, R2).
 */
export function plainClients(core: FakeCore): void {
  core.workbench.folders.add("Clients/Archives");
}

/**
 * Lance le run du projet entier (son dossier racine) par le store. La ligne du projet n'a plus de
 * ▶ (1.2-g, 1.2-h) ; l'écran du run se teste encore sur les requêtes de tout le projet.
 */
export async function runWholeProject(projectId = BOUTIQUE_TESTS): Promise<void> {
  await useWorkbenchStore().runFolder(projectId, "");
  await flushPromises();
}

export async function click(app: AppWrapper, selector: string, text?: string): Promise<void> {
  const elements = app.findAll(selector);
  const target = text === undefined ? elements[0] : elements.find((e) => e.text().includes(text));
  if (!target) throw new Error(`élément introuvable : ${selector} ${text ?? ""}`);
  await target.trigger("click");
  await flushPromises();
}

/**
 * Étape d'un test (sa ligne dans la liste, son nœud dans le schéma) comme un lecteur d'écran la
 * nomme : « Étape 2 : Lister », sans la suite (résultat, adresse, données).
 */
export function stepTitle(step: Element | null): string {
  const spoken = step?.textContent.trim() ?? "";
  const name = step?.querySelector(".step__name, .node__name")?.textContent ?? "";
  const number = /^Étape \d+ : /.exec(spoken)?.[0] ?? "";
  return spoken.startsWith(number + name) ? number + name : spoken;
}

/** Ouvre le menu de l'onglet actif d'une zone (clic droit ; Maj+F10 au clavier). */
export async function openTabMenu(app: AppWrapper, zone = 0): Promise<void> {
  const tab = app.findAll("section.zone")[zone]?.find('.zone__tab-button[aria-selected="true"]');
  if (!tab?.exists()) throw new Error(`onglet actif introuvable dans la zone ${String(zone + 1)}`);
  await tab.trigger("contextmenu");
  await flushPromises();
}

/** Choisit `label` dans le menu de l'onglet actif d'une zone (« Diviser à droite »). */
export async function chooseInTabMenu(app: AppWrapper, label: string, zone = 0): Promise<void> {
  await openTabMenu(app, zone);
  await click(app, '.zone__context [role="menuitem"]', label);
}

/** Clique l'onglet `label` d'une rangée ; à défaut, l'entrée de même nom de son « ⋯ ». */
async function openTab(app: AppWrapper, block: string, label: string): Promise<void> {
  const shown = app.findAll(`.${block}__tab`).find((t) => t.text().startsWith(label));
  if (shown) {
    await shown.trigger("click");
    await flushPromises();
    return;
  }
  await app.get(`.${block}__more`).trigger("click");
  await flushPromises();
  const item = app.findAll('[role="menuitem"]').find((i) => i.text().startsWith(label));
  if (!item) throw new Error(`onglet introuvable : ${label}`);
  await item.trigger("click");
  await flushPromises();
}

/** Ouvre l'onglet `label` de l'envoi : dans la rangée, sinon par son « ⋯ » (R3, RA3). */
export function openEditorTab(app: AppWrapper, label: string): Promise<void> {
  return openTab(app, "editor", label);
}

/** Ouvre l'onglet `label` de la réponse : dans la rangée, sinon par son « ⋯ » (R3, RA6). */
export function openResponseTab(app: AppWrapper, label: string): Promise<void> {
  return openTab(app, "result", label);
}

/** Montre une partie de la réponse reçue : « Corps », « En-têtes », « Aperçu », « Messages ». */
export async function showResponsePart(app: AppWrapper, label: string): Promise<void> {
  const part = app
    .findAll(".received__bar .segments__item")
    .find((i) => i.text().startsWith(label));
  if (!part) throw new Error(`partie de la réponse introuvable : ${label}`);
  await part.get("input").setValue(true);
  await flushPromises();
}

/** Joue une entrée du « ⋯ » de la réponse reçue : format, retour à la ligne, enregistrer, effacer. */
export async function responseAction(app: AppWrapper, label: string): Promise<void> {
  await click(app, ".received__more");
  await click(app, '.received [role^="menuitem"]', label);
}

/**
 * Donnée d'un glisser : happy-dom n'en fournit pas aux évènements. Ses types se lisent au survol,
 * comme dans un navigateur ; `dropEffect` dit ce que la cible annonce (copier, déplacer).
 */
export function dragData() {
  const data = new Map<string, string>();
  return {
    setData: (type: string, value: string) => data.set(type, value),
    getData: (type: string) => data.get(type) ?? "",
    get types() {
      return [...data.keys()];
    },
    effectAllowed: "",
    dropEffect: "none",
  };
}

/** Un glisser arrive sur `element` : `true` si la cible l'accepte (`preventDefault`). */
export async function drag(
  element: Element | undefined,
  type: "dragstart" | "dragover" | "dragleave" | "drop" | "dragend",
  dataTransfer: ReturnType<typeof dragData>,
  init: { clientY?: number; ctrlKey?: boolean } = {},
): Promise<boolean> {
  if (!element) throw new Error(`cible introuvable pour ${type}`);
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { clientY: 0, ctrlKey: false, metaKey: false, altKey: false }, init, {
    dataTransfer,
  });
  element.dispatchEvent(event);
  await flushPromises();
  return event.defaultPrevented;
}
