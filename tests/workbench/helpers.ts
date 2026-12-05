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
 * Ouvre l'onglet `label` de l'éditeur de requête : dans la rangée, sinon par « Plus ▾ » (étude
 * des parcours, X1 : les onglets rares y sont rangés).
 */
export async function openEditorTab(app: AppWrapper, label: string): Promise<void> {
  const shown = app.findAll(".editor__tab").find((t) => t.text().startsWith(label));
  if (shown) {
    await shown.trigger("click");
    await flushPromises();
    return;
  }
  await app.get(".editor__more").trigger("click");
  await flushPromises();
  const item = app.findAll('[role="menuitem"]').find((i) => i.text().startsWith(label));
  if (!item) throw new Error(`onglet introuvable : ${label}`);
  await item.trigger("click");
  await flushPromises();
}
