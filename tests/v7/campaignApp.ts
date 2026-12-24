/** « boutique-tests » avec ses produits, ses exigences et ses campagnes, et les gestes de ses tests. */
import { flushPromises } from "@vue/test-utils";
import { expect } from "vitest";

import type { FakeCore } from "../fakeCore";
import { boutiqueCampaigns } from "../fakeCampaigns";
import { boutique } from "../fakeRecette";
import { boutiqueRequirements, boutiqueRequirementTests } from "../fakeRequirements";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

export const RECETTE = "Recette fonctionnelle";

/** Ouvre le projet sur Recette fonctionnelle ; `seed` : Boutique v3 en validation, déjà jouée. */
export async function openRecette(
  seed = true,
  extra?: (core: FakeCore) => void,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
    c.recette.products[BOUTIQUE_TESTS] = [boutique()];
    boutiqueRequirements(c.requirements, BOUTIQUE_TESTS);
    boutiqueRequirementTests(c.workbench);
    c.workbench.folderTags.set("commandes/Créer une commande", ["smoke"]);
    c.workbench.envs.push({
      name: RECETTE,
      color: "orange",
      protected: false,
      variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
      locals: [],
    });
    c.workbench.active = RECETTE;
    if (seed) boutiqueCampaigns(c.campaigns, c.workbench, c.recette, BOUTIQUE_TESTS);
    extra?.(c);
  });
  await flushPromises();
  return opened;
}

/** Clique le premier élément de `selector` dont le texte commence par `text`. */
export async function click(app: AppWrapper, selector: string, text: string): Promise<void> {
  const found = app.findAll(selector).find((b) => b.text().trim().startsWith(text));
  if (!found) throw new Error(`« ${text} » introuvable dans ${selector}`);
  await found.trigger("click");
  await flushPromises();
}

/** Bouton `label` de la fenêtre ouverte. */
export async function press(label: string): Promise<void> {
  const button = [...document.querySelectorAll<HTMLButtonElement>("dialog[open] button")].find(
    (b) => b.textContent.trim().startsWith(label),
  );
  if (!button) throw new Error(`bouton « ${label} » introuvable`);
  button.click();
  await flushPromises();
}

export async function openCampaign(app: AppWrapper, name: string): Promise<void> {
  await click(app, ".camps__row--campaign", name);
}

/** Commande du « ⋯ » de la page. */
export async function choose(app: AppWrapper, label: string): Promise<void> {
  await app.get(".page-bar__more").trigger("click");
  await flushPromises();
  await click(app, '.page-bar [role="menuitem"]', label);
}

/** Le seul bouton plein de la page. */
export function mainAction(app: AppWrapper): string | undefined {
  const filled = app.findAll(".page .button--primary");
  expect(filled).toHaveLength(1);
  return filled[0]?.text();
}
