/** Gestes de la page d'un contrat (docs/plan-contrat-une-page.md), partagés par ses tests. */
import { flushPromises } from "@vue/test-utils";

import type { AppWrapper } from "../mountApp";
import { click } from "../workbench/helpers";

/** Identité des lignes affichées : la clé de l'opération, sinon le chemin de la requête. */
export function endpointIds(app: AppWrapper): (string | undefined)[] {
  return app.findAll(".endpoint__row").map((row) => row.attributes("data-endpoint"));
}

/** Ligne d'un endpoint, par son identité. */
export function endpointRow(app: AppWrapper, id: string) {
  const row = app.findAll(".endpoint__row").find((r) => r.attributes("data-endpoint") === id);
  if (!row) throw new Error(`endpoint introuvable : ${id}`);
  return row;
}

/** Clique la ligne d'un endpoint : le montre, ou crée sa requête s'il n'en a pas. */
export async function openEndpoint(app: AppWrapper, id: string): Promise<void> {
  await endpointRow(app, id).trigger("click");
  await flushPromises();
}

/** Nom de l'endpoint montré, dans la ligne de titre de sa requête. */
export function shownName(app: AppWrapper): string {
  return app.get<HTMLInputElement>(".contract__detail .editor__name input").element.value;
}

/** Joue une entrée du « ⋯ » de la barre. */
export async function barAction(app: AppWrapper, label: string): Promise<void> {
  await click(app, ".contract-bar .page-bar__more");
  await click(app, '.contract-bar [role="menuitem"]', label);
}

/** Joue une entrée du « ⋯ » de l'endpoint montré. */
export async function detailAction(app: AppWrapper, label: string): Promise<void> {
  await click(app, ".contract__detail .editor__menu");
  await click(app, '.contract__detail [role="menuitem"]', label);
}

/** Crée toutes les requêtes d'un contrat qui n'en a aucune : le bouton est à la place du détail. */
export function createAll(app: AppWrapper): Promise<void> {
  return click(app, ".contract__start button", "Créer les requêtes");
}
