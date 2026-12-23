/**
 * Faux cœur de la recette (V7 lot A, docs/plan-v7.md) : produits et versions métier par projet,
 * version métier des tests. En mémoire ; les règles sont testées côté Rust
 * (`core/src/recette/tests.rs`) : il reproduit la forme des réponses du cœur et ses refus
 * principaux.
 */
import type {
  Applied,
  AppliedTest,
  CommandError,
  NewVersion,
  Product,
  ProductVersionState,
  ProductsChange,
  ProductsView,
  VersionEdit,
} from "@/types/ipc";

import type { FakeWorkbench } from "./fakeWorkbench";

export interface FakeRecette {
  /** Produits, par projet. */
  products: Record<string, Product[]>;
  /** Fichier illisible, par projet (R1). */
  errors: Record<string, string>;
  /** Version métier de chaque test (`version:<id>`), par chemin. */
  testVersions: Map<string, string>;
  /** Suppressions annulables. */
  undo: Map<string, { project: string; products: Product[] }>;
  /** Date du jour (« Marquer livrée »). */
  today: string;
}

export function createFakeRecette(): FakeRecette {
  return {
    products: {},
    errors: {},
    testVersions: new Map(),
    undo: new Map(),
    today: "2026-12-09",
  };
}

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function slug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Boutique : v1, v2, Lot remboursement, v3, v3.1 (6.1-a). */
export function boutique(): Product {
  const v = (
    id: string,
    number: string,
    label: string,
    state: ProductVersionState,
    dates: { due?: string; delivered?: string; validated?: string },
    contracts: [string, string][],
  ) => ({
    id: `boutique-${id}`,
    number,
    label,
    state,
    due: dates.due ?? "",
    delivered: dates.delivered ?? "",
    validated: dates.validated ?? "",
    contracts: contracts.map(([file, version]) => ({ file: `contracts/${file}.yaml`, version })),
  });
  return {
    id: "boutique",
    name: "Boutique",
    versions: [
      v("v1", "v1", "Catalogue et commande", "delivered", { delivered: "2026-09-20" }, [
        ["commandes", "1.0.0"],
      ]),
      v(
        "v2",
        "v2",
        "Commande en ligne",
        "delivered",
        { validated: "2026-10-12", delivered: "2026-10-20" },
        [
          ["commandes", "2.0.0"],
          ["paiements", "1.0.0"],
        ],
      ),
      v(
        "lot-remboursement",
        "Lot remboursement",
        "Remboursements partiels",
        "delivered",
        { delivered: "2026-10-28" },
        [["paiements", "1.2.0"]],
      ),
      v("v3", "v3", "Paiement en plusieurs fois", "inProgress", { due: "2026-11-15" }, [
        ["commandes", "2.4.0"],
        ["paiements", "1.3.0"],
      ]),
      v("v3-1", "v3.1", "Paiement en 4 fois", "planned", { due: "2026-12-13" }, []),
    ],
  };
}

function list(r: FakeRecette, project: string): Product[] {
  return (r.products[project] ??= []);
}

function view(r: FakeRecette, project: string): ProductsView {
  const error = r.errors[project];
  if (error) return { products: [], error };
  return { products: clone(list(r, project)), error: null };
}

function change(r: FakeRecette, project: string, id: string | null = null): ProductsChange {
  return { view: view(r, project), id, undo: null };
}

function product(r: FakeRecette, project: string, id: string): Product {
  return list(r, project).find((p) => p.id === id) ?? fail("notFound", "Ce produit n'existe plus.");
}

function freeId(r: FakeRecette, project: string, base: string): string {
  const taken = (id: string) =>
    list(r, project).some((p) => p.id === id || p.versions.some((v) => v.id === id));
  let id = base;
  let n = 2;
  while (taken(id)) id = `${base}-${String(n++)}`;
  return id;
}

/** Ce qui s'applique (6.1-b), comme `recette::versions::applied`. */
export function appliedOf(
  r: FakeRecette,
  wb: FakeWorkbench,
  p: Product,
  versionId: string,
): Applied {
  const target = p.versions.findIndex((v) => v.id === versionId);
  if (target < 0) fail("notFound", "Cette version n'existe plus dans ce projet.");
  const tests = [...wb.folders].filter((f) =>
    [...wb.requests.keys()].some(
      (k) => k.startsWith(`${f}/`) && !k.slice(f.length + 1).includes("/"),
    ),
  );
  const base = (name: string): string => {
    const m = / \((.+)\)$/.exec(name);
    return m && p.versions.some((v) => same(v.number, m[1] ?? "")) ? name.slice(0, m.index) : name;
  };
  const groups = new Map<
    string,
    { name: string; members: { path: string; index: number; tagged: boolean }[] }
  >();
  for (const path of tests.sort()) {
    const tag = r.testVersions.get(path);
    const index = tag === undefined ? 0 : p.versions.findIndex((v) => v.id === tag);
    if (index < 0) continue;
    const name = base(path.split("/").at(-1) ?? path);
    const key = `${path.split("/").slice(0, -1).join("/")}::${name}`;
    const group = groups.get(key) ?? { name, members: [] };
    group.members.push({ path, index, tagged: tag !== undefined });
    groups.set(key, group);
  }
  const out: AppliedTest[] = [];
  const targetNumber = p.versions[target]?.number ?? "";
  for (const { name, members } of groups.values()) {
    if (!members.some((m) => m.tagged)) continue;
    members.sort((a, b) => a.index - b.index || a.path.localeCompare(b.path));
    const candidates = members.filter((m) => m.index <= target);
    const last = candidates.at(-1);
    const number = (i: number) => p.versions[i]?.number ?? "";
    out.push({
      name,
      versions: members.map((m) => ({ path: m.path, version: number(m.index) })),
      retained: last?.path ?? null,
      retainedVersion: last ? number(last.index) : null,
      reason: last
        ? candidates.length === 1 && last.index < target
          ? `placé avant ${targetNumber}`
          : `la plus récente ≤ ${targetNumber}`
        : `${number(members[0]?.index ?? 0)} vient après ${targetNumber}`,
    });
  }
  return { version: versionId, tests: out };
}

/** `Products::ensure_version` : le produit et sa version du même nom, créés s'ils manquent. */
export function ensureVersion(
  r: FakeRecette,
  project: string,
  name: string,
  number: string,
): { product: string; version: string } {
  const [cleanName, cleanNumber] = [name.trim(), number.trim()];
  if (cleanName === "") fail("invalidRequest", "Donnez un nom de produit.");
  if (cleanNumber === "") fail("invalidRequest", "Donnez un numéro ou libellé de version.");
  const products = list(r, project);
  let p = products.find((x) => same(x.name, cleanName));
  if (!p) {
    p = { id: freeId(r, project, slug(cleanName) || "produit"), name: cleanName, versions: [] };
    products.push(p);
  }
  let v = p.versions.find((x) => same(x.number, cleanNumber));
  if (!v) {
    v = {
      id: freeId(r, project, `${p.id}-${slug(cleanNumber) || "version"}`),
      number: cleanNumber,
      label: "",
      state: "planned",
      due: "",
      delivered: "",
      validated: "",
      contracts: [],
    };
    p.versions.push(v);
  }
  return { product: p.id, version: v.id };
}

export function handleRecette(
  r: FakeRecette,
  wb: FakeWorkbench,
  cmd: string,
  args: Record<string, unknown>,
): unknown {
  const project = args.project as string;
  const guard = () => {
    if (r.errors[project]) fail("corruptState", r.errors[project] ?? "");
  };
  switch (cmd) {
    case "recette_products":
      return view(r, project);
    case "recette_product_create": {
      guard();
      const name = (args.name as string).trim();
      if (name === "") fail("invalidRequest", "Donnez un nom de produit.");
      if (list(r, project).some((p) => same(p.name, name)))
        fail("nameTaken", `Le produit « ${name} » existe déjà.`);
      const id = freeId(r, project, slug(name) || "produit");
      list(r, project).push({ id, name, versions: [] });
      return change(r, project, id);
    }
    case "recette_product_rename": {
      guard();
      const name = (args.name as string).trim();
      if (list(r, project).some((p) => p.id !== args.product && same(p.name, name)))
        fail("nameTaken", `Le produit « ${name} » existe déjà.`);
      product(r, project, args.product as string).name = name;
      return change(r, project);
    }
    case "recette_product_delete": {
      guard();
      const before = clone(list(r, project));
      product(r, project, args.product as string);
      r.products[project] = list(r, project).filter((p) => p.id !== args.product);
      const token = `annuler-${String(r.undo.size + 1)}`;
      r.undo.set(token, { project, products: before });
      return { ...change(r, project), undo: token };
    }
    case "recette_version_create": {
      guard();
      const p = product(r, project, args.product as string);
      const v = args.version as NewVersion;
      const number = v.number.trim();
      if (number === "") fail("invalidRequest", "Donnez un numéro ou libellé de version.");
      if (p.versions.some((x) => same(x.number, number)))
        fail("nameTaken", `La version « ${number} » existe déjà dans ${p.name}.`);
      const index = v.after === null ? 0 : p.versions.findIndex((x) => x.id === v.after) + 1;
      const contracts =
        v.contracts.kind === "version"
          ? clone(
              p.versions.find((x) => x.id === (v.contracts as { id: string }).id)?.contracts ?? [],
            )
          : [];
      const id = freeId(r, project, `${p.id}-${slug(number) || "version"}`);
      p.versions.splice(index, 0, {
        id,
        number,
        label: v.label.trim(),
        state: "planned",
        due: v.due,
        delivered: "",
        validated: "",
        contracts,
      });
      return change(r, project, id);
    }
    case "recette_version_edit": {
      guard();
      const p = product(r, project, args.product as string);
      const edit = args.edit as VersionEdit;
      const v =
        p.versions.find((x) => x.id === args.version) ?? fail("notFound", "Version absente.");
      Object.assign(v, { number: edit.number.trim(), label: edit.label.trim(), due: edit.due });
      return change(r, project);
    }
    case "recette_version_state": {
      guard();
      const p = product(r, project, args.product as string);
      const v =
        p.versions.find((x) => x.id === args.version) ?? fail("notFound", "Version absente.");
      v.state = args.value as ProductVersionState;
      if (v.state === "delivered") v.delivered ||= r.today;
      else v.delivered = "";
      return change(r, project);
    }
    case "recette_version_reorder": {
      guard();
      const p = product(r, project, args.product as string);
      const ids = args.ids as string[];
      if (ids.length !== p.versions.length || !p.versions.every((v) => ids.includes(v.id)))
        fail("invalidRequest", "Les versions ont changé entre-temps : relisez la liste.");
      p.versions = ids
        .map((id) => p.versions.find((v) => v.id === id))
        .filter((v) => v !== undefined);
      return change(r, project);
    }
    case "recette_version_delete": {
      guard();
      const before = clone(list(r, project));
      const p = product(r, project, args.product as string);
      p.versions = p.versions.filter((v) => v.id !== args.version);
      const token = `annuler-${String(r.undo.size + 1)}`;
      r.undo.set(token, { project, products: before });
      return { ...change(r, project), undo: token };
    }
    case "recette_undo": {
      const entry = r.undo.get(args.token as string);
      if (!entry || entry.project !== project)
        fail("undoExpired", "Cette suppression ne peut plus être annulée.");
      r.undo.delete(args.token as string);
      r.products[project] = entry?.products ?? [];
      return view(r, project);
    }
    case "recette_applied":
      return appliedOf(r, wb, product(r, project, args.product as string), args.version as string);
    case "recette_test_version": {
      const version = args.version as string | null;
      if (version === null) r.testVersions.delete(args.test as string);
      else r.testVersions.set(args.test as string, version);
      return null;
    }
    case "recette_test_new_version": {
      const test = args.test as string;
      const versionId = args.version as string;
      const owner = list(r, project).find((p) => p.versions.some((v) => v.id === versionId));
      const number = owner?.versions.find((v) => v.id === versionId)?.number ?? versionId;
      const parent = test.split("/").slice(0, -1).join("/");
      const name = (test.split("/").at(-1) ?? test).replace(/ \(.+\)$/, "");
      const path = `${parent === "" ? "" : `${parent}/`}${name} (${number})`;
      if (wb.folders.has(path)) fail("nameTaken", `« ${name} (${number}) » existe déjà.`);
      wb.folders.add(path);
      for (const [file, request] of [...wb.requests]) {
        if (file.startsWith(`${test}/`))
          wb.requests.set(`${path}/${file.slice(test.length + 1)}`, clone(request));
      }
      r.testVersions.set(path, versionId);
      return path;
    }
    default:
      return undefined;
  }
}
