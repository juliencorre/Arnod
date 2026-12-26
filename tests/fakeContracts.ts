/**
 * Faux cœur des contrats de services : en mémoire, sans lecture OpenAPI (les
 * règles sont testées côté Rust, `contract/tests.rs`). Un texte est un contrat
 * s'il contient `openapi:` ; son titre est lu sur la ligne `title:`.
 */
import type {
  CommandError,
  ContractSource,
  ContractSummary,
  ContractView,
  GenerateReport,
  HttpMethod,
  ExampleRef,
  LinkedView,
  OperationView,
  ResourceView,
} from "@/types/ipc";

import {
  buildTree,
  summaryOf,
  newRequest,
  runOf,
  testsView,
  type FakeWorkbench,
} from "./fakeWorkbench";

/** Opération d'un faux contrat ; ce qui manque a la valeur la plus courante. */
export type FakeOperation = Pick<OperationView, "key" | "method" | "path" | "summary" | "tag"> &
  Partial<Pick<OperationView, "operationId" | "deprecated" | "supported" | "externalRefs">>;

export interface FakeContract {
  name: string;
  version: string;
  /** Contrat déduit des essais de « Non classés ». */
  deduced?: boolean;
  /** V5 : contrat WSDL. */
  wsdl?: boolean;
  source: string;
  operations: FakeOperation[];
  /** Fichier illisible (R10) : la raison. Le cœur n'en lit alors aucune opération. */
  error?: string;
}

/** Contrats supprimés, à remettre par « Annuler » (ER1) : jeton → faux cœur, chemin, contrat. */
const deletedContracts = new Map<string, [FakeContracts, string, FakeContract]>();

export interface FakeContracts {
  /** Contrats par chemin (`contracts/petstore.yaml`). */
  files: Map<string, FakeContract>;
  /** Lot D : nombre de contrats par projet pour `contract_count` ; sinon `files.size`. */
  counts?: Record<string, number>;
  /** Réponse du sélecteur de fichier : texte du fichier choisi, ou `null` (annulé). */
  pickedFile: string | null;
}

/** Opérations du contrat de démonstration. */
export const PETSTORE_OPERATIONS: FakeOperation[] = [
  { key: "GET /pets", method: "GET", path: "/pets", summary: "Lister les animaux", tag: "animaux" },
  { key: "POST /pets", method: "POST", path: "/pets", summary: "Créer un animal", tag: "animaux" },
  { key: "GET /health", method: "GET", path: "/health", summary: "Santé", tag: null },
];

export const PETSTORE_SOURCE = "openapi: 3.0.3\ninfo:\n  title: Petstore\n  version: 1.0.0\n";

export function createFakeContracts(): FakeContracts {
  return { files: new Map(), pickedFile: null };
}

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "contrat"
  );
}

/** Lecture simplifiée : `title:` et `version:` du texte ; `subject` : ce que nomme un refus. */
function parse(text: string, subject = "Ce texte"): FakeContract {
  if (!text.includes("openapi:")) {
    fail(
      "invalidRequest",
      `${subject} n'est pas un contrat lisible : ce n'est pas un contrat OpenAPI : champ « openapi » ou « swagger » absent.`,
    );
  }
  const read = (field: string): string =>
    new RegExp(`^\\s*${field}:\\s*"?([^"\\n]+)"?`, "m").exec(text)?.[1]?.trim() ?? "";
  return {
    name: read("title") || "Contrat sans titre",
    version: read("version"),
    source: text,
    operations: structuredClone(PETSTORE_OPERATIONS),
  };
}

/** Requête de chaque opération : la première dans l'ordre de l'arborescence, l'endpoint (R3). */
function linked(wb: FakeWorkbench, path: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const { path: requestPath, operation } of linkedRequests(wb, path)) {
    if (!found.has(operation)) found.set(operation, requestPath);
  }
  return found;
}

function view(fc: FakeContracts, wb: FakeWorkbench, path: string): ContractView {
  const contract = fc.files.get(path) ?? fail("notFound", "Ce contrat n'existe plus.");
  const links = linkedRequests(wb, path);
  const operations: OperationView[] = operationsOf(contract).map((operation) => ({
    operationId: null,
    deprecated: false,
    supported: true,
    externalRefs: false,
    ...operation,
    requests: links.filter((l) => l.operation === operation.key).map(linkedView),
  }));
  const orphans = links
    .filter((l) => !operations.some((o) => o.key === l.operation))
    .map(({ operation, path: requestPath, name }) => ({ operation, path: requestPath, name }));
  return {
    deduced: contract.deduced ?? false,
    path,
    name: contract.name,
    version: contract.version,
    kind: contract.error ? null : contract.wsdl ? "wsdl" : "openApi3",
    specVersion: contract.error ? "" : contract.wsdl ? "1.1" : "3.0.3",
    description: null,
    servers: contract.error ? [] : ["http://127.0.0.1:8080"],
    source: contract.source,
    error: contract.error ?? null,
    operations,
    orphans,
  };
}

/** Opérations que le cœur lit : aucune si le fichier est illisible. */
function operationsOf(contract: FakeContract): FakeOperation[] {
  return contract.error ? [] : contract.operations;
}

/** Requêtes liées au contrat `path`, dans l'ordre des chemins (comme l'arborescence). */
interface Link {
  path: string;
  name: string;
  method: HttpMethod;
  operation: string;
  examples: ExampleRef[];
}

function linkedRequests(wb: FakeWorkbench, path: string): Link[] {
  return [...wb.requests]
    .filter(([, request]) => request.contract?.file === path)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([requestPath, request]) => ({
      path: requestPath,
      name: request.name,
      method: request.method,
      operation: request.contract?.operation ?? "",
      examples: request.examples.map((example, index) => ({
        index,
        status: example.status,
        name: example.name,
      })),
    }));
}

/** Requête liée, telle que la donne le cœur (`LinkedView`). */
function linkedView({ path, name, method, examples }: Link): LinkedView {
  return { path, name, method, examples };
}

/** Ressources, opérations et requêtes liées d'un contrat (R2 à R4). */
function resources(
  contract: FakeContract,
  links: Link[],
): Pick<ContractSummary, "resources" | "unplaced"> {
  const out: ResourceView[] = [];
  for (const operation of operationsOf(contract)) {
    const resource = `/${operation.path.replace(/^\//, "").split("/")[0] ?? ""}`;
    const node = {
      key: operation.key,
      method: operation.method,
      path: operation.path,
      summary: operation.summary,
      supported: operation.supported ?? true,
      requests: links.filter((l) => l.operation === operation.key).map(linkedView),
    };
    const group = out.find((r) => r.path === resource);
    if (group) group.operations.push(node);
    else out.push({ path: resource, operations: [node] });
  }
  const unplaced = links
    .filter((l) => !operationsOf(contract).some((o) => o.key === l.operation))
    .map(linkedView);
  return { resources: out, unplaced };
}

export function summaries(fc: FakeContracts, wb: FakeWorkbench): ContractSummary[] {
  return [...fc.files]
    .map(([path, contract]) => ({
      deduced: contract.deduced ?? false,
      wsdl: contract.wsdl ?? false,
      path,
      name: contract.name,
      version: contract.version,
      operationCount: operationsOf(contract).length,
      error: contract.error ?? null,
      ...resources(contract, linkedRequests(wb, path)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function add(fc: FakeContracts, contract: FakeContract): string {
  const base = slug(contract.name);
  let path = `contracts/${base}.yaml`;
  for (let n = 2; fc.files.has(path); n++) path = `contracts/${base}-${String(n)}.yaml`;
  fc.files.set(path, contract);
  return path;
}

function template(name: string): FakeContract {
  return {
    name,
    version: "1.0.0",
    source: `openapi: 3.0.3\ninfo:\n  title: "${name}"\n  version: 1.0.0\n`,
    operations: [
      { key: "GET /sante", method: "GET", path: "/sante", summary: "État du service", tag: null },
    ],
  };
}

function generate(
  fc: FakeContracts,
  wb: FakeWorkbench,
  path: string,
  keys: string[],
  environment: string | null,
): GenerateReport {
  const contract = fc.files.get(path) ?? fail("notFound", "Ce contrat n'existe plus.");
  const links = linked(wb, path);
  const report: GenerateReport = { folder: contract.name, created: [], skipped: [], baseUrl: null };
  for (const operation of contract.operations.filter((o) => keys.includes(o.key))) {
    if (links.has(operation.key)) {
      report.skipped.push({
        operation: operation.key,
        reason: "une requête existe déjà pour cette opération",
      });
      continue;
    }
    const folder = operation.tag ? `${contract.name}/${operation.tag}` : contract.name;
    wb.folders.add(contract.name);
    wb.folders.add(folder);
    const name = operation.summary ?? operation.key;
    const requestPath = `${folder}/${slug(name)}.yml`;
    wb.requests.set(
      requestPath,
      newRequest(name, {
        method: operation.method as "GET",
        url: `{{baseUrl}}${operation.path}`,
        contract: { file: path, operation: operation.key },
        assertions: [
          {
            id: "a0",
            target: "responseTime",
            operator: "lessThan",
            value: 500,
            origin: "default",
            enabled: true,
          },
          {
            id: "statut",
            target: "status",
            operator: "equals",
            value: 200,
            origin: "default",
            enabled: true,
          },
        ],
      }),
    );
    report.created.push(requestPath);
  }
  const env = wb.envs.find((e) => e.name === environment);
  const baseUrl = env?.variables.find((v) => v.name === "baseUrl");
  if (report.created.length > 0 && env && baseUrl?.value === "") {
    baseUrl.value = "http://127.0.0.1:8080";
    report.baseUrl = { environment: env.name, value: baseUrl.value };
  }
  return report;
}

/** Répond aux commandes des contrats ; `undefined` pour une autre commande. */
export function handleContracts(
  fc: FakeContracts,
  wb: FakeWorkbench,
  cmd: string,
  args: Record<string, unknown>,
): unknown {
  const path = String(args.path);
  switch (cmd) {
    case "contract_list":
      return summaries(fc, wb);
    case "tree_load": {
      // Le référentiel de tests dépend des contrats présents (R1, R5).
      const nodes = buildTree(wb);
      return {
        nodes,
        tests: testsView(nodes, new Set(fc.files.keys())),
        collapsed: wb.collapsed,
        templates: wb.templates.map(summaryOf),
        sections: [...wb.sections],
      };
    }
    case "contract_read":
      return view(fc, wb, path);
    case "contract_add": {
      const source = args.source as ContractSource;
      // S1 : une adresse collée à la place du texte est lue comme une adresse
      // (`contract::file::pasted_address`).
      const pasted = source.kind === "text" && /^https?:\/\/\S+$/i.test(source.text.trim());
      if (source.kind === "url" || pasted) {
        return fail(
          "network",
          "Impossible de joindre exemple.invalid. Vérifiez l'adresse et la connexion.",
        );
      }
      const contract =
        source.kind === "template"
          ? template(source.name)
          : parse(source.text, source.kind === "file" ? `« ${source.name} »` : undefined);
      return view(fc, wb, add(fc, contract));
    }
    case "contract_import_file": {
      if (fc.pickedFile === null) return null;
      const contract = parse(fc.pickedFile);
      const replace = args.replace as string | null;
      if (replace !== null) {
        fc.files.set(replace, contract);
        return view(fc, wb, replace);
      }
      return view(fc, wb, add(fc, contract));
    }
    case "contract_save": {
      const contract = parse(String(args.text));
      const current = fc.files.get(path) ?? fail("notFound", "Ce contrat n'existe plus.");
      fc.files.set(path, { ...contract, operations: current.operations });
      return view(fc, wb, path);
    }
    case "contract_delete": {
      const removed = fc.files.get(path);
      fc.files.delete(path);
      const token = `contrat-${String(deletedContracts.size + 1)}`;
      if (removed) deletedContracts.set(token, [fc, path, removed]);
      return token;
    }
    case "contract_delete_undo": {
      const entry =
        deletedContracts.get(String(args.undoToken)) ??
        fail("undoExpired", "Cette suppression ne peut plus être annulée.");
      deletedContracts.delete(String(args.undoToken));
      entry[0].files.set(entry[1], entry[2]);
      return null;
    }
    case "contract_generate":
      return generate(
        fc,
        wb,
        path,
        args.operations as string[],
        (args.environment as string | null) ?? null,
      );
    case "contract_run": {
      // Toutes les requêtes liées (`contract::file::linked_paths`), hors contrat comprises.
      const paths = linkedRequests(wb, path).map((l) => l.path);
      const run = {
        ...runOf(wb, "", paths, String(args.project)),
        contract: fc.files.get(path)?.name ?? path,
      };
      wb.lastRun = run;
      return structuredClone(run);
    }
    // Lot D - Barre latérale
    case "contract_count":
      return fc.counts?.[String(args.project)] ?? fc.files.size;
    default:
      return undefined;
  }
}
