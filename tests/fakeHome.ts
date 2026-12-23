/**
 * Projet dont l'accueil a de quoi montrer (docs/plan-accueil-du-projet.md, 1.2-d ter) : trois tests à
 * corriger, cinq derniers réussis ; et l'exécution qui rejoue des tests, à l'instant voulu.
 */
import type { HttpMethod, RunItem, RunView } from "@/types/ipc";

import type { FakeCore } from "./fakeCore";
import { publishedStatuses } from "./fakeStatuses";
import { newRequest, runOf } from "./fakeWorkbench";
import { BOUTIQUE_TESTS } from "./fixtures";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Requête jouée : son code, et si elle a mis son test en échec. */
interface Played {
  file: string;
  name: string;
  method?: HttpMethod;
  url: string;
  code: number;
  failed?: boolean;
}

/** Les tests à corriger, le plus récent d'abord. */
export const TO_FIX = [
  "Clients/Créer puis lire un client",
  "Commandes/Payer une commande",
  "Parcours d'achat",
];

/** Remplit le référentiel du faux cœur, dont il est `now` ; les exécutions sont datées d'avant. */
export function seedHome(core: FakeCore, now = Date.now()): void {
  const wb = core.workbench;
  wb.now = now;
  const add = (folder: string, age: number, requests: Played[]): void => {
    if (folder !== "") wb.folders.add(folder);
    requests.forEach(({ file, name, method = "GET", url, code, failed = false }, index) => {
      const path = folder === "" ? `${file}.yml` : `${folder}/${file}.yml`;
      wb.requests.set(path, newRequest(name, { method, url: `{{baseUrl}}${url}`, seq: index + 1 }));
      wb.statuses[path] = { passed: !failed, at: now - age, httpStatus: code };
    });
  };
  for (const folder of ["Catalogue", "Clients", "Commandes"]) wb.folders.add(folder);
  add("Catalogue/Rechercher un article", 3 * HOUR, [
    { file: "chercher", name: "Chercher par nom", url: "/items?q=lampe", code: 200 },
    { file: "lire", name: "Lire l'article", url: "/items/42", code: 200 },
  ]);
  add("Clients/Créer puis lire un client", 6 * MINUTE, [
    { file: "creer", name: "Créer le client", method: "POST", url: "/customers", code: 201 },
    { file: "lire", name: "Lire le client", url: "/customers/42", code: 404, failed: true },
  ]);
  add("Clients/Client inconnu", 7 * MINUTE, [
    { file: "lire", name: "Lire un client absent", url: "/customers/0", code: 404 },
  ]);
  add("Commandes/Lister les commandes", HOUR, [
    { file: "lister", name: "Lister les commandes", url: "/orders", code: 200 },
  ]);
  add("Commandes/Changer le statut", 25 * HOUR, [
    { file: "changer", name: "Changer le statut", method: "PATCH", url: "/orders/42", code: 200 },
  ]);
  add("Commandes/Payer une commande", HOUR + MINUTE, [
    {
      file: "creer",
      name: "Créer une commande",
      method: "POST",
      url: "/orders",
      code: 500,
      failed: true,
    },
    { file: "payer", name: "Payer la commande", method: "POST", url: "/orders/42/pay", code: 200 },
  ]);
  // La requête d'après l'échec n'a pas été jouée.
  delete wb.statuses["Commandes/Payer une commande/payer.yml"];
  add("Parcours d'achat", HOUR + 2 * MINUTE, [
    { file: "article", name: "Choisir un article", url: "/items/42", code: 200 },
    { file: "panier", name: "Remplir le panier", method: "POST", url: "/carts", code: 201 },
    { file: "commande", name: "Commander", method: "POST", url: "/orders", code: 201 },
  ]);
  // Arrêté par une étape qui n'est pas une requête (R1).
  wb.flows.set("Parcours d'achat", {
    onFailure: "stop",
    steps: [
      ...["article", "panier", "commande"].map((file) => ({
        id: `r:${file}.yml`,
        name: "",
        kind: "request" as const,
        file: `${file}.yml`,
      })),
      {
        id: "remise",
        name: "Calculer la remise",
        kind: "script",
        code: 'assert(vars.total > 0, "le total doit être positif");',
      },
    ],
  });
  wb.testEnds["Parcours d'achat"] = {
    passed: false,
    at: now - HOUR - 2 * MINUTE,
    failure: { step: "remise", reason: "le total doit être positif" },
  };
  add("", DAY, [{ file: "sante", name: "santé", url: "/health", code: 200 }]);
}

/** Où en est un test dans une exécution. */
export type Progress = "pending" | "running" | "passed" | "failed";

function lineStatus(state: Progress, index: number): RunItem["status"] {
  if (state === "running") return index === 0 ? "running" : "pending";
  if (state === "failed") return index === 0 ? "failed" : "skipped";
  return state;
}

/**
 * Le cœur diffuse l'exécution des tests `states` à cet instant : les statuts de ceux qui viennent de
 * finir, puis le run. `revision` croît d'un appel à l'autre ; le run finit avec le dernier test.
 */
export async function replayed(
  core: FakeCore,
  states: Record<string, Progress>,
  revision = 1,
): Promise<RunView> {
  const wb = core.workbench;
  const now = wb.now ?? Date.now();
  // Joué sur une copie : seul l'instant demandé doit se voir.
  const run = runOf(structuredClone(wb), "", Object.keys(states));
  const seen = new Map<string, number>();
  const items = run.items.map((item): RunItem => {
    const key = item.test ?? item.path;
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    const status = lineStatus(states[key] ?? "pending", index);
    const over = status === "passed" || status === "failed";
    if (over) {
      const passed = status === "passed";
      wb.statuses[item.path] = { passed, at: now, httpStatus: passed ? 200 : 500 };
      wb.testEnds = Object.fromEntries(Object.entries(wb.testEnds).filter(([t]) => t !== key));
    }
    return {
      ...item,
      status,
      httpStatus: over ? (status === "passed" ? 200 : 500) : null,
      durationMs: over ? 12 : null,
    };
  });
  const finished = Object.values(states).every((s) => s === "passed" || s === "failed");
  const view: RunView = {
    ...run,
    id: "relance",
    items,
    startedAt: now,
    finished,
    finishedAt: finished ? now : null,
    revision,
  };
  await core.emit("arnod://statuts", {
    projectId: BOUTIQUE_TESTS,
    statuses: publishedStatuses(wb),
  });
  await core.emit("arnod://run", { projectId: BOUTIQUE_TESTS, run: view });
  return view;
}
