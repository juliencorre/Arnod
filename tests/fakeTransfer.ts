/**
 * Faux cœur de « Copier ou déplacer » (lot J, écrans 4.1-f et 4.1-g), en mémoire. Les règles
 * (noms libres, rangs d'étapes, lien au contrat, « Ce qui change ») sont testées côté Rust
 * (`tree/transfer_tests.rs`) ; ici, le faux établi est commun aux projets.
 */
import type {
  RequestDoc,
  TransferChange,
  TransferDone,
  TransferTarget,
  TransferTargets,
} from "@/types/ipc";

import type { FakeContracts } from "./fakeContracts";
import type { FakeWorkbench } from "./fakeWorkbench";

/** Fichiers à remettre (« Annuler »), par jeton : chemin et requête d'avant (`null` : créée). */
const undoBy = new Map<string, [string, RequestDoc | null][]>();
/** Nouveau test créé par un transfert, à retirer (« Annuler »), par jeton. */
const createdBy = new Map<string, string>();

function parentOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

function fileOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Dossiers connus : déclarés ou parents d'une requête. */
function folders(wb: FakeWorkbench): string[] {
  const all = new Set(wb.folders);
  for (const path of wb.requests.keys()) {
    let p = parentOf(path);
    while (p !== "") {
      all.add(p);
      p = parentOf(p);
    }
  }
  return [...all].sort((a, b) => a.localeCompare(b));
}

/** Étapes d'un test, dans l'ordre (`seq`, puis le chemin). */
function steps(wb: FakeWorkbench, test: string): string[] {
  return [...wb.requests.entries()]
    .filter(([p, r]) => parentOf(p) === test && !r.contract)
    .sort(([a, ra], [b, rb]) => (ra.seq ?? 0) - (rb.seq ?? 0) || a.localeCompare(b))
    .map(([p]) => p);
}

/** Nom de test tiré de l'opération (`test_name_from`) : sans les caractères interdits. */
function testNameFrom(key: string): string {
  return key
    .split(/[<>:"/\\|?*]/)
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .join(" ");
}

/** Segments du chemin d'une adresse, sans origine, `{{baseUrl}}` ni paramètres. */
function segmentsOf(url: string): string[] {
  const bare = url.split(/[?#]/)[0] ?? "";
  const path = bare.includes("://")
    ? bare.slice(bare.indexOf("/", bare.indexOf("://") + 3))
    : bare.replace(/^\{\{[^}]*\}\}/, "");
  return path.split("/").filter((s) => s !== "");
}

const variable = (s: string): boolean =>
  s.startsWith(":") || (s.startsWith("{") && s.endsWith("}"));

/** L'étape appelle l'opération `key` : même méthode, chemin servi (une de ses fins). */
function calls(key: string, request: RequestDoc): boolean {
  const [method, template = ""] = key.split(" ");
  const t = segmentsOf(template);
  const p = segmentsOf(request.url);
  if (request.method !== method || p.length < t.length) return false;
  const tail = p.slice(p.length - t.length);
  return t.every((s, i) => s === tail[i] || variable(s));
}

function sameResource(key: string, request: RequestDoc): boolean {
  const resource = segmentsOf(key.split(" ")[1] ?? "").find((s) => !variable(s));
  return resource !== undefined && segmentsOf(request.url).includes(resource);
}

function isTest(wb: FakeWorkbench, folder: string): boolean {
  const all = folders(wb);
  return !all.some((f) => parentOf(f) === folder) && steps(wb, folder).length > 0;
}

function targets(
  wb: FakeWorkbench,
  contracts: FakeContracts,
  path: string,
  same: boolean,
): TransferTargets {
  const request = wb.requests.get(path);
  const link = same ? request?.contract : undefined;
  const method = request?.method ?? "GET";
  const operations = [...contracts.files.entries()].flatMap(([file, c]) =>
    c.operations
      .filter((o) => o.method === method)
      .map((o) => ({
        contract: file,
        contractName: c.deduced ? c.name : `${c.name} v${c.version}`,
        operation: o.key,
        current: link?.file === file && link.operation === o.key,
      })),
  );
  const here = same && !request?.contract ? parentOf(path) : null;
  // Comme `tree::tests_view` : un dossier dont toutes les requêtes sont liées à un contrat n'est
  // pas dans le référentiel (un dossier vide y reste).
  const inTests = (f: string): boolean => {
    const under = [...wb.requests.entries()].filter(([p]) => p.startsWith(`${f}/`));
    return under.length === 0 || under.some(([, r]) => !r.contract);
  };
  const all = folders(wb).filter((f) => !f.startsWith("contracts") && inTests(f));
  const key = request?.contract?.operation;
  const using = (f: string, rule: (key: string, r: RequestDoc) => boolean): boolean =>
    key !== undefined &&
    steps(wb, f).some((p) => {
      const step = wb.requests.get(p);
      return step !== undefined && rule(key, step);
    });
  const tests = all.filter((f) => isTest(wb, f));
  const best = (rule: (key: string, r: RequestDoc) => boolean): string | null => {
    const counts = new Map<string, number>();
    for (const f of tests.filter((t) => using(t, rule)))
      counts.set(parentOf(f), (counts.get(parentOf(f)) ?? 0) + 1);
    const max = Math.max(0, ...counts.values());
    return [...counts.entries()].find(([, n]) => n === max)?.[0] ?? null;
  };
  return {
    method,
    testName: key !== undefined ? testNameFrom(key) : (request?.name ?? ""),
    proposed: best(calls) ?? best(sameResource),
    operations,
    folders: [
      { path: "", current: here === "" },
      ...all.filter((f) => !isTest(wb, f)).map((f) => ({ path: f, current: here === f })),
    ],
    tests: tests.map((f) => {
      const list = steps(wb, f);
      const index = list.indexOf(path);
      return {
        path: f,
        name: fileOf(f),
        steps: list.map((p) => wb.requests.get(p)?.name ?? p),
        current: index < 0 ? null : index,
        uses: using(f, calls),
      };
    }),
  };
}

function preview(
  wb: FakeWorkbench,
  path: string,
  destination: TransferTarget,
  mode: string,
): TransferChange[] {
  const request = wb.requests.get(path);
  const out: TransferChange[] = [];
  if (destination.kind === "step") {
    const count = steps(wb, destination.test).filter((p) => p !== path).length;
    const rank = Math.min(destination.position, count) + 1;
    out.push({
      title: `Devient l'étape ${String(rank)} de « ${fileOf(destination.test)} »`,
      detail:
        rank <= count
          ? `L'actuelle étape ${String(rank)} devient la ${String(rank + 1)}.`
          : "Dernière étape du test.",
      warning: false,
    });
  } else if (destination.kind === "newTest") {
    out.push({
      title: `Devient l'étape 1 du nouveau test « ${destination.name.trim()} »`,
      detail: `Le test est créé ${destination.folder === "" ? "à la racine" : `dans « ${destination.folder} »`}.`,
      warning: false,
    });
  } else if (destination.kind === "folder") {
    out.push({
      title: `Rangée dans ${destination.folder === "" ? "la racine" : `« ${destination.folder} »`}`,
      detail: "Une requête du référentiel de tests, hors de tout test.",
      warning: false,
    });
  } else {
    out.push({
      title: `Liée à ${destination.operation}`,
      detail: "Conformité vérifiée à chaque envoi.",
      warning: false,
    });
  }
  if (request?.contract && destination.kind !== "operation") {
    out.push({
      title: `N'est plus liée à ${request.contract.operation}`,
      detail:
        "Une étape ou une requête du référentiel n'est jamais liée à un contrat : la conformité n'est plus vérifiée.",
      warning: true,
    });
  }
  out.push({
    title: mode === "copy" ? "Copie" : "Déplacement",
    detail: `« ${request?.name ?? path} » ${mode === "copy" ? "reste aussi à sa place" : "quitte sa place"}.`,
    warning: false,
  });
  return out;
}

function apply(
  wb: FakeWorkbench,
  contracts: FakeContracts,
  path: string,
  destination: TransferTarget,
  mode: string,
): TransferDone {
  const request = wb.requests.get(path);
  if (!request) throw { kind: "notFound", message: "Cette requête n'existe plus." };
  const touched: [string, RequestDoc | null][] = [];
  let created: string | null = null;
  if (destination.kind === "newTest") {
    const name = destination.name.trim();
    created = destination.folder === "" ? name : `${destination.folder}/${name}`;
    const taken = folders(wb).some((f) => f.toLowerCase() === created?.toLowerCase());
    if (taken) throw { kind: "nameTaken", message: `« ${name} » existe déjà dans ce dossier.` };
    wb.folders.add(created);
  }
  const folder =
    destination.kind === "folder"
      ? destination.folder
      : destination.kind === "step"
        ? destination.test
        : destination.kind === "newTest"
          ? (created ?? "")
          : (contracts.files.get(destination.contract)?.name ?? "Contrat");
  const beside = parentOf(path) === folder;
  const inPlace = mode === "move" && beside;
  let name = request.name;
  let to = path;
  if (!inPlace) {
    name = beside ? `${request.name} (copie)` : request.name;
    const base = fileOf(path).replace(/\.yml$/, "");
    to = `${folder === "" ? "" : `${folder}/`}${beside ? `${base}-copie` : base}.yml`;
    let n = 2;
    while (wb.requests.has(to)) to = to.replace(/(-\d+)?\.yml$/, `-${String(n++)}.yml`);
  }
  const moved: RequestDoc = structuredClone(request);
  moved.name = name;
  if (destination.kind === "operation")
    moved.contract = { file: destination.contract, operation: destination.operation };
  else delete moved.contract;
  if (destination.kind === "newTest") moved.seq = 1;
  else delete moved.seq;
  touched.push([to, inPlace ? structuredClone(request) : null]);
  wb.requests.set(to, moved);
  if (destination.kind === "step") {
    const order = steps(wb, destination.test).filter((p) => p !== to);
    order.splice(Math.min(destination.position, order.length), 0, to);
    order.forEach((p, i) => {
      const step = wb.requests.get(p);
      if (!step) return;
      if (p !== to) touched.push([p, structuredClone(step)]);
      step.seq = i + 1;
    });
  }
  if (mode === "move" && !inPlace) {
    touched.push([path, structuredClone(request)]);
    wb.requests.delete(path);
  }
  const token = `transfert-${String(undoBy.size + 1)}`;
  undoBy.set(token, touched);
  if (created !== null) createdBy.set(token, created);
  return { projectId: "", path: to, name, undoToken: token };
}

/** Dernier appel de `transfer_folder` (projets, dossier de destination, nature et mode). */
export let lastFolderTransfer: Record<string, unknown> | null = null;

/**
 * Glisser un dossier, un test ou un template (`transfer_folder`) : le faux établi est commun aux
 * projets, l'élément est donc rangé dans le même. Les dépendances signalées sont testées côté
 * Rust (`tree/folder_transfer_tests.rs`).
 */
function moveFolder(wb: FakeWorkbench, args: Record<string, unknown>): Record<string, unknown> {
  lastFolderTransfer = { ...args };
  const path = String(args.path);
  const kind = String(args.kind);
  const mode = String(args.mode);
  const name = fileOf(path);
  const parent = kind === "toTemplate" ? "templates" : String(args.folder);
  let free = name;
  let n = 2;
  const taken = (candidate: string): boolean =>
    folders(wb).includes(parent === "" ? candidate : `${parent}/${candidate}`);
  if (parentOf(path) === parent) free = `${name} (copie)`;
  while (taken(free)) free = `${name} ${String(n++)}`;
  const to = parent === "" ? free : `${parent}/${free}`;
  const touched: [string, RequestDoc | null][] = [];
  wb.folders.add(to);
  for (const [p, request] of [...wb.requests.entries()]) {
    if (!p.startsWith(`${path}/`)) continue;
    const copy = `${to}${p.slice(path.length)}`;
    wb.requests.set(copy, structuredClone(request));
    touched.push([copy, null]);
    if (mode === "move" && kind !== "fromTemplate") {
      touched.push([p, structuredClone(request)]);
      wb.requests.delete(p);
    }
  }
  if (mode === "move" && kind !== "fromTemplate") wb.folders.delete(path);
  const token = `transfert-${String(undoBy.size + 1)}`;
  undoBy.set(token, touched);
  createdBy.set(token, to);
  return {
    projectId: String(args.target),
    path: to,
    name: free,
    notes: [] as TransferChange[],
    undoToken: token,
  };
}

/** Commandes de « Copier ou déplacer » ; `undefined` si `cmd` n'en est pas une. */
export function handleTransfer(
  wb: FakeWorkbench,
  contracts: FakeContracts,
  cmd: string,
  args: Record<string, unknown>,
): unknown {
  const path = String(args.path);
  switch (cmd) {
    case "transfer_targets":
      return targets(wb, contracts, path, args.project === args.target);
    case "transfer_preview":
      return preview(wb, path, args.destination as TransferTarget, String(args.mode));
    case "transfer_apply":
      return {
        ...apply(wb, contracts, path, args.destination as TransferTarget, String(args.mode)),
        projectId: String(args.target),
      };
    case "transfer_folder":
      return moveFolder(wb, args);
    case "transfer_undo": {
      const entries = undoBy.get(String(args.undoToken));
      if (!entries) throw { kind: "undoExpired", message: "Ne peut plus être annulé." };
      undoBy.delete(String(args.undoToken));
      for (const [p, before] of [...entries].reverse()) {
        if (before === null) wb.requests.delete(p);
        else wb.requests.set(p, before);
      }
      const created = createdBy.get(String(args.undoToken));
      if (created !== undefined) wb.folders.delete(created);
      return null;
    }
    default:
      return undefined;
  }
}
