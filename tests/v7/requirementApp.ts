/** « boutique-tests » avec ses exigences, et les gestes de leurs tests. */
import { flushPromises } from "@vue/test-utils";

import type { FakeCore } from "../fakeCore";
import { boutique } from "../fakeRecette";
import { boutiqueRequirements } from "../fakeRequirements";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

/** Ouvre le projet, ses produits et ses exigences ; `seed` : le référentiel de démonstration. */
export async function openRequirements(
  seed = true,
  extra?: (core: FakeCore) => void,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
    c.recette.products[BOUTIQUE_TESTS] = [boutique()];
    if (seed) boutiqueRequirements(c.requirements, BOUTIQUE_TESTS);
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

/** Choisit une entrée du menu ouvert, sous-menu compris. */
export async function menu(label: string): Promise<void> {
  const item = [...document.querySelectorAll<HTMLElement>("[role^='menuitem']")]
    .filter((m) => m.textContent.trim().startsWith(label))
    .at(-1);
  if (!item) throw new Error(`entrée « ${label} » introuvable`);
  item.click();
  await flushPromises();
}

/** Le référentiel, dans son onglet (6.2-a). */
export async function openList(app: AppWrapper): Promise<void> {
  await click(app, ".reqs__row--all", "Toutes les exigences");
}

/** Lignes de la liste, dans leur ordre ; une nouvelle exigence y a sa clé. */
export function listed(app: AppWrapper): (string | undefined)[] {
  return app.findAll(".reqlist [data-item]").map((row) => row.attributes("data-item"));
}

/** Choisit une ligne : son exigence s'affiche à droite. */
export async function choose(app: AppWrapper, id: string): Promise<void> {
  await app.get(`.reqlist [data-item="${id}"]`).trigger("click");
  await flushPromises();
}

/** Une exigence dans son onglet (6.2-b), depuis la liste. */
export async function openRequirement(app: AppWrapper, id: string): Promise<void> {
  await openList(app);
  await choose(app, id);
  await click(app, ".page__detail .page-bar button", "⋯");
  await menu("Ouvrir dans un onglet");
}
