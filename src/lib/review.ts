/**
 * Affichage de l'analyse d'impact (docs/plan-v8.md, lot C, 6.6-a à 6.6-e) : dates, comptes et
 * phrases. Pur : le cœur compare et marque, ceci ne fait que dire.
 */
import type { EndpointChangeKind, ReviewCause, ReviewTest } from "@/types/ipc";

const two = (n: number): string => String(n).padStart(2, "0");

/** `AAAA-MM-JJTHH:MM` (UTC) → « aujourd'hui 14:10 », « hier 09:12 », « 06/11 10:05 » (poste). */
export function when(stamp: string, now: number = Date.now()): string {
  const at = Date.parse(`${stamp}Z`);
  if (Number.isNaN(at)) return stamp;
  const d = new Date(at);
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  const day = (t: number): string => new Date(t).toDateString();
  if (day(at) === day(now)) return `aujourd'hui ${time}`;
  if (day(at) === day(now - 86_400_000)) return `hier ${time}`;
  return `${two(d.getDate())}/${two(d.getMonth() + 1)} ${time}`;
}

/** « aujourd'hui à 14:10 » pour une phrase (6.6-a). */
export function whenInSentence(stamp: string, now: number = Date.now()): string {
  const text = when(stamp, now);
  return text.replace(/ (\d\d:\d\d)$/, " à $1");
}

/** « 1 test », « 4 tests ». */
export function testsText(n: number): string {
  return n > 1 ? `${String(n)} tests` : `${String(n)} test`;
}

export const KIND_LABELS: Record<ReviewCause["kind"], string> = {
  requirement: "Exigence",
  contract: "Contrat",
};

export const CHANGE_LABELS: Record<EndpointChangeKind, string> = {
  added: "ajouté",
  removed: "retiré",
  modified: "modifié",
};

/** Méthode de l'opération appelée (« POST »), vide sans opération. */
export function methodOf(test: ReviewTest): string {
  return test.endpoint?.split(" ")[0] ?? "";
}

/** Dossier du test (« Commandes / Paiement »), vide à la racine. */
export function folderOf(path: string): string {
  const at = path.lastIndexOf("/");
  return at < 0 ? "" : path.slice(0, at).split("/").join(" / ");
}

/** Tests encore à revoir pour l'opération `key` d'une comparaison. */
export function endpointTests(cause: ReviewCause | null, key: string): number {
  return cause?.tests.filter((t) => t.endpoint === key).length ?? 0;
}

/**
 * Résumé d'une comparaison (6.6-c) : « Comparée à v2.4.0 · 2 endpoints modifiés · 1 ajouté ·
 * aucun retiré · 2 changements cassants · ⟲ 5 tests à revoir ».
 */
export function comparisonSummary(cause: ReviewCause): string {
  const c = cause.comparison;
  if (!c) return cause.summary;
  const count = (kind: EndpointChangeKind): number =>
    c.endpoints.filter((e) => e.kind === kind).length;
  const part = (n: number, one: string, many: string): string =>
    n === 0 ? `aucun ${one}` : `${String(n)} ${n > 1 ? many : one}`;
  const modified = count("modified");
  const breaking = c.endpoints.filter((e) => e.breaking).length;
  const parts = [
    `Comparée à v${c.previous}`,
    modified === 0
      ? "aucun endpoint modifié"
      : `${String(modified)} ${modified > 1 ? "endpoints modifiés" : "endpoint modifié"}`,
    part(count("added"), "ajouté", "ajoutés"),
    part(count("removed"), "retiré", "retirés"),
    breaking === 0
      ? "aucun changement cassant"
      : `${String(breaking)} ${breaking > 1 ? "changements cassants" : "changement cassant"}`,
  ];
  if (cause.tests.length > 0) parts.push(`⟲ ${testsText(cause.tests.length)} à revoir`);
  return parts.join(" · ");
}

/** Titre d'un groupe (6.6-e) : « EX-PAI-012 Paiement en plusieurs fois », « commandes v2.5.0 ». */
export function causeTitle(cause: ReviewCause): string {
  if (cause.kind === "requirement") return `${cause.subject} ${cause.title}`;
  return cause.comparison ? `${cause.title} v${cause.comparison.current}` : cause.title;
}

/** Ce qui a changé d'une exigence, pour le bandeau (6.6-a). */
export function requirementChangeText(cause: ReviewCause): string {
  const texts = cause.changes.map((c) => {
    if (c.before === "") return `${c.what} ajouté : « ${c.after} »`;
    if (c.after === "") return `${c.what} retiré`;
    return `${c.what} « ${c.before} » devient « ${c.after} »`;
  });
  return texts.join(" ; ");
}

/**
 * Bandeau d'un test à revoir (6.6-b) : « API Commandes est passé en v2.5.0 : sur POST /orders,
 * items[].qty devient obligatoire, minimum 1. », « EX-PAI-012 a changé : C2 modifié. ».
 */
export function bannerText(cause: ReviewCause, test: ReviewTest): string {
  if (cause.kind === "requirement") return `${cause.subject} a changé : ${cause.summary}.`;
  const c = cause.comparison;
  const e = c?.endpoints.find((x) => x.key === test.endpoint);
  if (!c || !e) return `${test.reason}.`;
  const head = `${cause.title} est passé en v${c.current}`;
  if (e.kind === "removed") return `${head} : ${e.key} est retiré.`;
  return `${head} : sur ${e.key}, ${e.details.join(", ")}.`;
}
