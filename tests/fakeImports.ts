/**
 * Faux cœur de l'import (lot C, docs/plan-mvp-c-import-bruno.md) : sources reconnues par chemin,
 * import simulé et rapports gardés par projet. La conversion réelle est testée côté Rust.
 */
import type {
  CatalogSnapshot,
  CommandError,
  Dropped,
  DroppedFile,
  ImportReport,
  ProposalRow,
  ImportSource,
  ImportTarget,
} from "@/types/ipc";

export interface FakeImports {
  /** Chemin renvoyé par le prochain `import_pick` (`null` : annulé). */
  picked: string | null;
  /** Scripts repris (AM42), à remettre par leur jeton : projet, élément et état d'avant. */
  undos: Map<string, { projectId: string; index: number; item: ImportReport["items"][number] }>;
  /** Sources reconnues, par chemin ; un chemin absent n'est pas reconnu. */
  sources: Record<string, ImportSource>;
  /** Dernier rapport par projet. */
  reports: Record<string, ImportReport>;
}

export function createFakeImports(): FakeImports {
  return { picked: null, sources: {}, reports: {}, undos: new Map() };
}

/** Collection Bruno « Boutique API » (comme la collection d'exemple des tests Rust). */
export function brunoSource(path = "/home/julien/bruno/boutique-api"): ImportSource {
  return {
    path,
    format: "bruno",
    name: "Boutique API",
    counts: {
      folders: 2,
      requests: 6,
      environments: 2,
      assertions: 10,
      extractions: 2,
      secrets: 3,
      dynamicValues: 2,
      scripts: 3,
      contracts: 0,
      rewrites: 0,
      proposals: 0,
    },
    files: 12,
    environments: [
      { name: "Local", variables: ["baseUrl"] },
      { name: "Recette", variables: ["baseUrl", "partnerKey", "token", "password"] },
    ],
    secrets: [],
  };
}

/** Rapport d'import de « Boutique API ». */
export function brunoReport(
  projectId: string,
  projectName: string,
  folder: string | null = null,
): ImportReport {
  const at = (path: string) => (folder ? `${folder}/${path}` : path);
  return {
    collection: "Boutique API",
    format: "bruno",
    source: "/home/julien/bruno/boutique-api",
    sourceFiles: 12,
    projectId,
    projectName,
    folder,
    importedAt: Date.UTC(2026, 10, 13, 14, 2),
    counts: brunoSource().counts,
    items: [
      {
        kind: "tests",
        status: "notRun",
        name: "Créer une commande",
        place: "Commandes",
        file: "Commandes/Créer une commande.bru",
        block: "tests",
        request: at("Commandes/creer-une-commande.yml"),
        detail:
          "Arnod exécute ce script à chaque envoi (bru, req, res, test, expect) ; il peut aussi être remplacé par une assertion sans code.",
        code: 'test("total cohérent", function () {\n  const o = res.getBody();\n  const sum = o.items.reduce(\n    (s, i) => s + i.price * i.qty, 0);\n  expect(o.total).to.equal(sum);\n});',
      },
      {
        kind: "preRequest",
        status: "notRun",
        name: "Commandes",
        place: "réglages du dossier",
        file: "Commandes/folder.bru",
        block: "script:pre-request",
        request: null,
        detail:
          "Arnod exécute ce script à chaque envoi (bru, req, res, test, expect) ; il peut aussi être remplacé par une assertion sans code.",
        code: 'bru.setVar("start", Date.now());',
      },
      {
        kind: "postResponse",
        status: "notRun",
        name: "Obtenir un jeton",
        place: "Authentification",
        file: "Authentification/Obtenir un jeton.bru",
        block: "script:post-response",
        request: at("Authentification/obtenir-un-jeton.yml"),
        detail:
          "Arnod exécute ce script à chaque envoi (bru, req, res, test, expect) ; il peut aussi être remplacé par une assertion sans code.",
        code: 'bru.setEnvVar("token", res.body.access_token);',
      },
      {
        kind: "env",
        status: "toFill",
        name: "token, password",
        place: "Recette",
        file: "environments/Recette.bru",
        block: "vars:secret",
        request: null,
        detail:
          "Valeurs gardées par Bruno hors de la collection : renseignez-les dans les environnements du projet, qui ne les écrit jamais.",
        code: null,
      },
      {
        kind: "auth",
        status: "skipped",
        name: "Obtenir un jeton",
        place: "Authentification",
        file: "Authentification/Obtenir un jeton.bru",
        block: "auth:oauth2",
        request: at("Authentification/obtenir-un-jeton.yml"),
        detail: "Authentification OAuth 2 non reprise : à régler dans l'onglet Auth.",
        code: "grant_type: client_credentials\nclient_id: arnod",
      },
      {
        kind: "request",
        status: "skipped",
        name: "Profil",
        place: "Authentification",
        file: "Authentification/Profil.bru",
        block: null,
        request: null,
        detail: "Requête GraphQL : non prise en charge par Arnod, non importée.",
        code: null,
      },
    ],
    examples: [
      { before: "assert { res.status: eq 201 }", after: "status égal à 201" },
      {
        before: "vars:post-response { orderId: res.body.id }",
        after: "extrait orderId ← body.id",
      },
      { before: "{{$randomUUID}}", after: "valeur dynamique, même nom" },
      {
        before: "vars:secret [ token, password ]",
        after: "variables locales, à renseigner (coffre du système)",
      },
    ],
  };
}

/** Collection Postman « Boutique » (comme la collection d'exemple des tests Rust, V4-P). */
export function postmanSource(
  path = "/home/utilisateur/postman/boutique.postman_collection.json",
): ImportSource {
  return {
    path,
    format: "postman",
    name: "Boutique",
    counts: {
      folders: 6,
      requests: 48,
      environments: 2,
      assertions: 41,
      extractions: 12,
      secrets: 3,
      dynamicValues: 1,
      scripts: 7,
      contracts: 0,
      rewrites: 0,
      proposals: 0,
    },
    files: 3,
    environments: [
      { name: "Recette", variables: ["baseUrl", "clientId", "clientSecret", "token"] },
      { name: "Production", variables: ["baseUrl", "clientId", "clientSecret"] },
    ],
    secrets: [],
  };
}

const POSTMAN_DETAIL =
  "Arnod exécute ce script à chaque envoi (pm émulé) : vérifiez-le, puis « Marquer comme vérifié ».";

/** Rapport d'import de la collection Postman « Boutique » (2.3-d). */
export function postmanReport(
  projectId: string,
  projectName: string,
  folder: string | null = null,
): ImportReport {
  const at = (path: string) => (folder ? `${folder}/${path}` : path);
  const script = (
    kind: "tests" | "preRequest",
    name: string,
    place: string,
    request: string | null,
    code: string,
  ): ImportReport["items"][number] => ({
    kind,
    status: "toCheck",
    name,
    place,
    file: "boutique.postman_collection.json",
    block: kind === "tests" ? "test" : "prerequest",
    request: request === null ? null : at(request),
    detail: POSTMAN_DETAIL,
    code,
  });
  return {
    collection: "Boutique",
    format: "postman",
    source: "/home/utilisateur/postman/boutique.postman_collection.json",
    sourceFiles: 3,
    projectId,
    projectName,
    folder,
    importedAt: Date.UTC(2026, 11, 9, 14, 2),
    counts: postmanSource().counts,
    items: [
      script(
        "tests",
        "Créer une commande",
        "Commandes",
        "Commandes/creer-une-commande.yml",
        'pm.test("total cohérent", () => {\n  const o = pm.response.json();\n  const sum = o.items.reduce(\n    (s, i) => s + i.price * i.qty, 0);\n  pm.expect(o.total).to.eql(sum);\n});',
      ),
      script(
        "tests",
        "Payer une commande",
        "Paiements",
        "Paiements/payer-une-commande.yml",
        'if (pm.response.code === 202) {\n  pm.environment.set("paymentId", pm.response.json().id);\n}',
      ),
      script(
        "tests",
        "Lister les commandes",
        "Commandes",
        "Commandes/lister-les-commandes.yml",
        'pm.test("trié par date", () => {\n  const d = pm.response.json().items.map((o) => o.date);\n  pm.expect(d).to.eql([...d].sort());\n});',
      ),
      script(
        "preRequest",
        "Signer la requête",
        "Partenaires",
        "Partenaires/signer-la-requete.yml",
        'pm.request.headers.add({ key: "X-Signature", value: pm.variables.get("signature") });',
      ),
      script(
        "tests",
        "Rembourser",
        "Paiements",
        "Paiements/rembourser.yml",
        'tests["remboursé"] = responseCode.code === 200;',
      ),
      script(
        "preRequest",
        "Boutique",
        "réglages de la collection",
        null,
        'pm.variables.set("trace", Date.now());',
      ),
      script(
        "tests",
        "Annuler une commande",
        "Commandes",
        "Commandes/annuler-une-commande.yml",
        'pm.test("annulée", () => pm.expect(pm.response.json().state).to.be.oneOf(["cancelled", "void"]));',
      ),
      {
        kind: "env",
        status: "stored",
        name: "clientSecret",
        place: "Recette",
        file: "recette.postman_environment.json",
        block: "secret",
        request: null,
        detail:
          "Valeur secrète de Postman : variable locale, rangée au coffre du poste, jamais dans le projet.",
        code: null,
      },
    ],
    examples: [
      { before: "pm.response.to.have.status(201)", after: "status égal à 201" },
      { before: 'pm.expect(j.status).to.eql("pending")', after: "body.status égal à pending" },
      { before: 'pm.environment.set("orderId", j.id)', after: "extrait orderId ← body.id" },
    ],
  };
}

/** Projet SoapUI « Paiements partenaires » (comme le projet d'exemple des tests Rust, V5 lot C). */
export function soapuiSource(
  path = "/home/utilisateur/soapui/paiements-soapui-project.xml",
): ImportSource {
  return {
    path,
    format: "soapui",
    name: "Paiements partenaires",
    counts: {
      folders: 17,
      requests: 38,
      environments: 1,
      assertions: 52,
      extractions: 9,
      secrets: 0,
      dynamicValues: 0,
      scripts: 0,
      contracts: 2,
      rewrites: 4,
      proposals: 3,
    },
    files: 1,
    environments: [{ name: "Local", variables: ["baseUrl"] }],
    secrets: [],
  };
}

const CONTROLER_TOTAL = `def total = context.expand(
    '\${#TestCase#total}') as BigDecimal
assert total > 0
testRunner.gotoStepByName("Payer")`;

/** Rapport d'import du projet SoapUI « Paiements partenaires » (2.3-e). */
export function soapuiReport(
  projectId: string,
  projectName: string,
  folder: string | null = null,
): ImportReport {
  const at = (path: string) => (folder ? `${folder}/${path}` : path);
  const groovy = (
    name: string,
    place: string,
    path: string,
    phase: "beforeAll" | "afterAll" | null,
    id: string,
    code: string,
    rows: ProposalRow[],
    covered: number,
    total: number,
  ): ImportReport["items"][number] => ({
    kind: "groovy",
    status: "toRewrite",
    name,
    place,
    file: "paiements-soapui-project.xml",
    block: null,
    request: null,
    detail:
      rows.length > 0
        ? `Proposition sans code : ${String(covered)} instruction(s) sur ${String(total)} couvertes.`
        : `À réécrire à la main : ${String(covered)} instruction(s) sur ${String(total)} ont un équivalent sans code.`,
    code,
    step: phase === null ? { path: at(path), id } : { path: at(path), phase, id },
    proposal: { covered, total, rows },
  });
  return {
    collection: "Paiements partenaires",
    format: "soapui",
    source: "/home/utilisateur/soapui/paiements-soapui-project.xml",
    sourceFiles: 1,
    projectId,
    projectName,
    folder,
    importedAt: Date.UTC(2026, 11, 9, 15, 20),
    counts: soapuiSource().counts,
    items: [
      groovy(
        "Contrôler le total",
        "Cartes / Paiement en 3 fois",
        "Cartes/Paiement en 3 fois",
        null,
        "g1",
        CONTROLER_TOTAL,
        [
          {
            kind: "Assertion",
            cells: ["total", "supérieur à", "0"],
            note: "variable du dossier",
          },
          { kind: "Enchaînement", cells: ["ensuite, aller à l'étape", "Payer"] },
        ],
        2,
        2,
      ),
      groovy(
        "Setup",
        "Avant le dossier · Cartes",
        "Cartes",
        "beforeAll",
        "setup",
        'log.info("Préparation des cartes")\ntestRunner.testCase.testSuite.setPropertyValue("carte", "4970101122334455")',
        [{ kind: "Variable", cells: ["carte", "prend la valeur", "4970101122334455"] }],
        2,
        2,
      ),
      groovy(
        "Calculer l'échéancier",
        "Cartes / Échéancier",
        "Cartes/Échéancier",
        null,
        "g1",
        "def echeances = []\n3.times { i -> echeances << (total / 3) }",
        [],
        0,
        1,
      ),
      groovy(
        "TearDown",
        "Après le dossier · Cartes",
        "Cartes",
        "afterAll",
        "teardown",
        'context.setProperty("carte", "")',
        [{ kind: "Variable", cells: ["carte", "prend la valeur", ""] }],
        1,
        1,
      ),
      {
        kind: "contract",
        status: "skipped",
        name: "Partenaires REST",
        place: "interfaces",
        file: "paiements-soapui-project.xml",
        block: null,
        request: null,
        detail: "Service REST de SoapUI non importé : ajoutez son contrat OpenAPI au projet.",
        code: null,
      },
    ],
    examples: [],
  };
}

function fail(kind: CommandError["kind"], message: string): never {
  throw { kind, message } satisfies CommandError;
}

function without(sources: FakeImports["sources"], path: string): FakeImports["sources"] {
  return Object.fromEntries(Object.entries(sources).filter(([key]) => key !== path));
}

/** Dossier des copies de travail de ce qui est déposé sur la fenêtre. */
const COPIES = "/donnees/depots";

/** Contrat à importer, d'après son texte. */
function contractSource(path: string, text: string): ImportSource {
  return {
    path,
    format: "openApi",
    name: /title: *(.+)/.exec(text)?.[1] ?? "Contrat",
    counts: {
      folders: 0,
      requests: 3,
      environments: 0,
      assertions: 0,
      extractions: 0,
      secrets: 0,
      dynamicValues: 0,
      scripts: 0,
      contracts: 0,
      rewrites: 0,
      proposals: 0,
    },
    files: 1,
    environments: [],
    secrets: [],
  };
}

/**
 * Ce qui est déposé sur la fenêtre, reconnu comme par `import::dropped::receive`. Les règles et les
 * autres refus sont testés côté Rust.
 */
function receive(
  fi: FakeImports,
  files: DroppedFile[],
  folders: string[],
  intoProject: boolean,
): Dropped {
  const out: Dropped = { contracts: [], source: null, refusals: [] };
  const copy = (name: string) => `${COPIES}/${String(Object.keys(fi.sources).length + 1)}/${name}`;
  const refuse = (name: string, message: string, openFolder = false): void => {
    out.refusals.push({ name, message, openFolder });
  };
  for (const folder of folders) {
    const has = (name: string) => files.some((file) => file.path === `${folder}/${name}`);
    if (has("opencollection.yml"))
      refuse(
        folder,
        `« ${folder} » est un projet : ouvrez son dossier, il reste à sa place.`,
        true,
      );
    else if (has("bruno.json")) out.source = brunoSource(copy(folder));
    else
      refuse(
        folder,
        `« ${folder} » n'est ni une collection Bruno ni un projet : déposez ses fichiers plutôt que le dossier.`,
      );
  }
  for (const { path, text } of files.filter((file) => !file.path.includes("/"))) {
    if (text?.includes("schema.getpostman.com")) out.source = postmanSource(copy(path));
    else if (text?.includes("openapi:")) {
      if (intoProject) out.contracts.push(path);
      else out.source ??= contractSource(copy(path), text);
    } else
      refuse(
        path,
        `Arnod ne reconnaît pas « ${path} ». Déposez un contrat OpenAPI, Swagger ou WSDL, une collection Bruno ou Postman, ou un projet SoapUI.`,
      );
  }
  if (out.source) fi.sources[out.source.path] = out.source;
  return out;
}

/** Inscrit un projet dans le faux catalogue. */
export type Register = (
  name: string,
  path: string,
  workspaceId: string | null,
) => { snapshot: CatalogSnapshot; projectId: string };

/** Répond aux commandes `import_*` ; `undefined` pour une autre commande. */
export function handleImports(
  fi: FakeImports,
  cmd: string,
  args: Record<string, unknown>,
  register: Register,
  projectName: (id: string) => string,
  defaultLocation: string,
): unknown {
  switch (cmd) {
    case "import_pick":
      return fi.picked;
    case "import_detect": {
      const source = fi.sources[String(args.path)];
      if (!source) {
        fail(
          "notAProject",
          `Arnod ne reconnaît pas ${String(args.path)} : choisissez une collection Bruno (dossier avec bruno.json), une collection Postman (.json), un projet Arnod ou OpenCollection, ou un contrat OpenAPI.`,
        );
      }
      return structuredClone(source);
    }
    case "import_dropped":
      return receive(
        fi,
        args.files as DroppedFile[],
        args.folders as string[],
        args.intoProject === true,
      );
    case "import_forget": {
      const path = String(args.path);
      if (path.startsWith(`${COPIES}/`)) fi.sources = without(fi.sources, path);
      return null;
    }
    case "import_run": {
      const source = fi.sources[String(args.path)] ?? fail("notAProject", "Format inconnu.");
      const target = args.target as ImportTarget;
      if (source.format === "openCollection" || target.kind === "newProject") {
        const workspaceId = target.kind === "newProject" ? target.workspaceId : null;
        const location = target.kind === "newProject" ? target.location : null;
        const path =
          source.format === "openCollection"
            ? source.path
            : `${location ?? defaultLocation}/${source.name}`;
        const created = register(source.name, path, workspaceId);
        const report =
          source.format === "bruno"
            ? brunoReport(created.projectId, source.name)
            : source.format === "postman"
              ? postmanReport(created.projectId, source.name)
              : source.format === "soapui"
                ? soapuiReport(created.projectId, source.name)
                : null;
        if (report) fi.reports[created.projectId] = report;
        return {
          projectId: created.projectId,
          snapshot: created.snapshot,
          report,
          contract: source.format === "openApi" ? "contracts/petstore.yaml" : null,
        };
      }
      const report =
        source.format === "bruno"
          ? brunoReport(target.projectId, projectName(target.projectId), source.name)
          : source.format === "postman"
            ? postmanReport(target.projectId, projectName(target.projectId), source.name)
            : source.format === "soapui"
              ? soapuiReport(target.projectId, projectName(target.projectId), source.name)
              : null;
      if (report) fi.reports[target.projectId] = report;
      return {
        projectId: target.projectId,
        snapshot: null,
        report,
        contract: source.format === "openApi" ? "contracts/petstore.yaml" : null,
      };
    }
    case "import_report":
      return structuredClone(fi.reports[String(args.projectId)] ?? null);
    case "import_script": {
      const projectId = String(args.projectId);
      const index = Number(args.index);
      const report = fi.reports[projectId] ?? fail("notFound", "Aucun rapport.");
      const item = report.items[index];
      if (item?.status === "toRewrite") {
        const undoToken = `script-${String(fi.undos.size + 1)}`;
        fi.undos.set(undoToken, { projectId, index, item: structuredClone(item) });
        const proposal = args.choice === "proposal";
        if (proposal && (item.proposal?.rows.length ?? 0) === 0) {
          fail(
            "invalidRequest",
            "Ce script n'a pas d'équivalent sans code : réécrivez-le en JavaScript.",
          );
        }
        report.items[index] = {
          ...item,
          status: proposal ? "accepted" : "replaced",
          detail: proposal
            ? "Proposition acceptée : l'étape est remplacée par des étapes sans code ; le script d'origine n'est plus exécuté."
            : "Étape script à écrire en JavaScript : le script d'origine y est en commentaire.",
        };
        return { report: structuredClone(report), undoToken };
      }
      if (!item || (item.status !== "notRun" && item.status !== "toCheck")) {
        fail("invalidRequest", "Cet élément du rapport n'est pas un script à reprendre.");
      }
      const undoToken = `script-${String(fi.undos.size + 1)}`;
      fi.undos.set(undoToken, { projectId, index, item: structuredClone(item) });
      if (args.choice === "verified") {
        report.items[index] = {
          ...item,
          status: "verified",
          detail: "Vérifié : Arnod exécute ce script à chaque envoi.",
        };
        return { report: structuredClone(report), undoToken };
      }
      const accept = args.choice === "accept";
      report.items[index] = {
        ...item,
        status: accept ? "accepted" : "replaced",
        detail: accept
          ? "Retiré du fichier : la requête s'exécute sans ce script."
          : "Retiré du fichier : une assertion de la requête le remplace.",
      };
      return { report: structuredClone(report), undoToken };
    }
    case "import_script_undo": {
      const undo = fi.undos.get(String(args.undoToken));
      if (!undo) fail("undoExpired", "Ce script ne peut plus être remis.");
      fi.undos.delete(String(args.undoToken));
      const report = fi.reports[undo.projectId] ?? fail("notFound", "Aucun rapport.");
      report.items[undo.index] = undo.item;
      return structuredClone(report);
    }
    default:
      return undefined;
  }
}
