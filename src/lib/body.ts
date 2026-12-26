/** Corps d'une requête, vu par l'éditeur (pur : saisie et affichage seulement). */
import type { Body, BodyVariant } from "@/types/ipc";

/** Variante sans nom ni contenu, la première d'un corps qu'on commence. */
export function emptyVariant(): BodyVariant {
  return { title: "", content: "", form: [], parts: [], file: "", contentType: "" };
}

/**
 * Corps JSON où rien n'est encore écrit, comme celui que pose le choix d'une méthode qui porte un
 * corps (docs/plan-requete-allegee.md, RA4) : il se reprend sans rien perdre.
 */
export function isBlankBody(body: Body): boolean {
  const [first, ...others] = body.variants;
  return (
    body.kind === "json" &&
    others.length === 0 &&
    (first === undefined || (first.title === "" && first.content.trim() === ""))
  );
}
