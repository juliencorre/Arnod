/**
 * Scénarios de l'aperçu : l'application réelle (composants, stores, styles) sur le faux cœur,
 * dans un navigateur, pour la comparer aux écrans de la maquette (`scripts/apercu.mjs`).
 *
 * Un scénario prépare le faux cœur (`setup`), puis joue des gestes dans la page (`play`) avec les
 * aides de `Gestes`. Ajouter un scénario par écran livré, nommé d'après son repère si possible.
 */
import { installFakeCore, type FakeCore } from "../fakeCore";
import {
  defaultWsSecurity,
  graphqlRequest,
  newRequest,
  okOutcome,
  soapRequest,
  testView,
  websocketRequest,
} from "../fakeWorkbench";
import { boutiqueSchema, paymentSocket, scoringCert, socketOutcome } from "../fakeV3";
import { newWindow, tab, zonesIn } from "../fakeWindows";
import { replayed, seedHome, TO_FIX } from "../fakeHome";
import IHM_CAPTURE from "./ihm-paiement.png?inline";
import { AUTH_SSO, BOUTIQUE_TESTS, boutiqueSnapshot, firstRunSnapshot } from "../fixtures";
import { emptyOAuth2 } from "@/lib/auth";
import { emptyVariant } from "@/lib/body";
import type { Example, FilesChange, HistoryEntry, ProjectChange, RequestDoc } from "@/types/ipc";
import { brunoSource, postmanSource, soapuiSource } from "../fakeImports";
// V5 lot D : mocks.
import { seedPaiements } from "../fakeMocks";
import { boutique as boutiqueProduit } from "../fakeRecette";
import { boutiqueRequirements, boutiqueRequirementTests } from "../fakeRequirements";
import { boutiqueAnomalies } from "../fakeAnomalies";
import { boutiqueCampaigns } from "../fakeCampaigns";
import { DEFAULT_MODEL } from "../fakeDecisions";
import { boutiqueDashboard } from "../fakeDashboard";
import { boutiqueReview } from "../fakeReview";
// Lot H - Réseau et authentification.
import { certificateFailureLotH, certificateLotH } from "../fakeNetwork";
import { fichierVerrouilleLotG, versionPlusRecenteLotG } from "../fakeStartup";
import type { StartupProblem } from "@/types/ipc";
// Lot C+Y : synchronisation (7.1-b, 7.1-c, 7.1-e).
import { item as elementPartage, linked as projetRelie } from "../fakeSync";

/** Gestes dans la page, par sélecteur CSS et texte visible. */
export interface Gestes {
  /** Clique le premier élément qui correspond (et contient `texte`, s'il est donné). */
  cliquer: (selecteur: string, texte?: string, options?: MouseEventInit) => Promise<void>;
  /** Saisit une valeur dans un champ (événements `input` et `change`). */
  saisir: (selecteur: string, valeur: string) => Promise<void>;
  /** Envoie une touche au document ou à l'élément ciblé. */
  touche: (cle: string, options?: KeyboardEventInit & { selecteur?: string }) => Promise<void>;
  /** Attend que les promesses et le rendu se terminent. */
  attendre: (ms?: number) => Promise<void>;
  /** Lot F : double-clique le premier élément qui correspond (et contient `texte`). */
  doubleCliquer?: (selecteur: string, texte?: string) => Promise<void>;
}

export interface Scenario {
  description: string;
  setup: () => FakeCore;
  play?: (gestes: Gestes, core: FakeCore) => Promise<void>;
}

/** Projet « boutique-tests » ouvert, avec quelques requêtes (comme `tests/workbench/helpers.ts`). */
function boutique(): FakeCore {
  const core = installFakeCore(boutiqueSnapshot());
  const wb = core.workbench;
  wb.folders.add("Clients");
  wb.requests.set(
    "Clients/lister.yml",
    newRequest("Lister les clients", { url: "{{baseUrl}}/clients", tags: ["smoke"] }),
  );
  wb.requests.set(
    "Clients/creer.yml",
    newRequest("Créer un client", { method: "POST", url: "{{baseUrl}}/clients" }),
  );
  wb.requests.set("sante.yml", newRequest("Santé", { url: "{{baseUrl}}/health" }));
  return core;
}

/** Lot D : largeur de la barre latérale (320 px comme la maquette, 200 px au minimum). */
function largeur(core: FakeCore, px: number): FakeCore {
  const main = core.windows.windows[0];
  if (main) main.sidebarWidth = px;
  return core;
}

/** Lot D : réponse attendue d'un endpoint. */
function reponse(status: number, statusText: string, name: string, description: string): Example {
  return {
    name,
    description,
    status,
    statusText,
    headers: [{ name: "Content-Type", value: "application/json" }],
    bodyKind: "json",
    body: "{}",
  };
}

/** Lot D : référentiel « commandes/v2 », comme l'écran 1.2-e. */
function commandes(): FakeCore {
  const core = boutique();
  const wb = core.workbench;
  wb.folders.add("commandes");
  wb.folders.add("commandes/v2");
  wb.requests.set(
    "commandes/v2/lister.yml",
    newRequest("Lister les commandes", { url: "{{baseUrl}}/orders?statut=ouvert" }),
  );
  wb.requests.set(
    "commandes/v2/lire.yml",
    newRequest("Lire une commande", { url: "{{baseUrl}}/orders/{{orderId}}" }),
  );
  wb.requests.set(
    "commandes/v2/changer.yml",
    newRequest("Changer le statut", {
      method: "PATCH",
      url: "{{baseUrl}}/orders/{{orderId}}/status",
      tags: ["critique"],
    }),
  );
  wb.requests.set(
    "commandes/v2/annuler.yml",
    newRequest("Annuler une commande", {
      method: "DELETE",
      url: "{{baseUrl}}/orders/{{orderId}}",
    }),
  );
  return core;
}

/** Source de ce contrat, montrée par sa page (3.1-e quater). */
const COMMANDES_SOURCE = `openapi: 3.0.3
info:
  title: API Commandes
  version: 2.4.0
  description: Catalogue et commandes de la boutique
servers:
  - url: https://api.boutique.dev/v2
paths:
  /products:
    get:
      operationId: listProducts
      summary: Lister les produits
      parameters:
        - name: limit
          in: query
          schema: { type: integer, minimum: 1, maximum: 100 }
        - name: category
          in: query
          schema: { type: string }
      responses:
        "200":
          description: Produits de la catégorie
          content:
            application/json:
              schema: { $ref: "#/components/schemas/ProductPage" }
`;

/** Lot D : contrat « API Commandes » et son endpoint `POST /orders` (3.2-a3). */
function ajouterContratCommandes(core: FakeCore): void {
  const file = "contracts/commandes.yaml";
  const op = (method: string, path: string, summary: string) => ({
    key: `${method} ${path}`,
    method,
    path,
    summary,
    tag: "commandes",
  });
  core.contracts.files.set(file, {
    name: "API Commandes",
    version: "2.4.0",
    source: COMMANDES_SOURCE,
    operations: [
      op("GET", "/products", "Lister les produits"),
      op("GET", "/products/{id}", "Lire un produit"),
      op("GET", "/orders", "Lister les commandes"),
      op("POST", "/orders", "Créer une commande"),
      op("GET", "/orders/{id}", "Lire une commande"),
      op("PATCH", "/orders/{id}/status", "Changer le statut"),
    ],
  });
  const wb = core.workbench;
  wb.folders.add("API Commandes");
  const link = (operation: string) => ({ file, operation });
  wb.requests.set(
    "API Commandes/lister.yml",
    newRequest("Lister les commandes", {
      url: "{{baseUrl}}/orders",
      contract: link("GET /orders"),
      examples: [
        reponse(200, "OK", "Liste", "Les commandes du client."),
        reponse(401, "Unauthorized", "Non authentifié", "Jeton absent ou expiré."),
      ],
    }),
  );
  wb.requests.set(
    "API Commandes/creer.yml",
    newRequest("Créer une commande", {
      method: "POST",
      url: "{{baseUrl}}/orders",
      contract: link("POST /orders"),
      examples: [
        reponse(201, "Created", "Commande créée", "La commande est enregistrée au statut pending."),
        reponse(400, "Bad Request", "Erreur de validation", "Un champ requis manque."),
        reponse(422, "Unprocessable Entity", "Article indisponible", "Plus en stock."),
      ],
    }),
  );
  wb.requests.set(
    "API Commandes/lire.yml",
    newRequest("Lire une commande", {
      url: "{{baseUrl}}/orders/{{id}}",
      contract: link("GET /orders/{id}"),
      examples: [reponse(200, "OK", "Commande", ""), reponse(404, "Not Found", "Introuvable", "")],
    }),
  );
}

async function ouvrirProjet(g: Gestes): Promise<void> {
  await g.cliquer("main article button", "Ouvrir");
}

/** Ce que porte un glissé ; hors d'un vrai, le navigateur n'écrit pas `dropEffect`. */
function transfert(): DataTransfer {
  return Object.defineProperty(new DataTransfer(), "dropEffect", { value: "none", writable: true });
}

/** Passe sur `cible` avec ce qui est glissé : l'évènement d'un vrai survol. */
function survoler(cible: Element | null | undefined, dataTransfer: DataTransfer): void {
  cible?.dispatchEvent(
    new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer }),
  );
}

/** Un fichier de l'explorateur, arrêté sur `selecteur` (docs/plan-glisser-partout.md, GP1, GP7). */
async function fichierSur(g: Gestes, selecteur: string, nom: string): Promise<void> {
  const dataTransfer = transfert();
  dataTransfer.items.add(new File([""], nom));
  survoler(document.querySelector(selecteur), dataTransfer);
  await g.attendre();
}

/** La ligne `ligne` du référentiel de tests, saisie puis arrêtée sur `cible` (GP3, GP4). */
async function ligneSur(g: Gestes, ligne: string, cible: string, texte = ""): Promise<void> {
  const trouver = (selecteur: string, contenu: string) =>
    [...document.querySelectorAll(selecteur)].find((e) => e.textContent.includes(contenu));
  const dataTransfer = transfert();
  trouver('.tree [role="treeitem"]', ligne)?.dispatchEvent(
    new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer }),
  );
  // Au premier passage le cœur dit ce qui refuse, au second la cible répond.
  for (let passage = 0; passage < 2; passage += 1) {
    survoler(trouver(cible, texte), dataTransfer);
    await g.attendre(50);
  }
}

/** Cartes des projets d'un workspace, avec leur nombre de contrats (1.1-a). */
function cartes(): FakeCore {
  const core = boutique();
  core.contracts.counts = { [BOUTIQUE_TESTS]: 3, [AUTH_SSO]: 0 };
  return core;
}

/** Projet dont trois tests sont à corriger et cinq ont réussi (1.2-d ter). */
function projetJoue(): FakeCore {
  const core = largeur(installFakeCore(boutiqueSnapshot()), 320);
  seedHome(core);
  return core;
}

/** Ouvre un test, puis l'accueil du projet par son nom dans la barre latérale (PA1). */
async function ouvrirAccueil(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".home-list__open", "Lister les commandes");
  await g.cliquer(".project__main", "boutique-tests");
  // À la souris, le focus serait sur le nom du projet, sans contour.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

/** Une vue rangée dans le « ⋯ » de la réponse : envoyé, chronologie, historique. */
async function ouvrirVueReponse(g: Gestes, nom: string): Promise<void> {
  await g.cliquer(".result__more");
  await g.cliquer('.menu__list [role^="menuitem"]', nom);
}

// --- Lot B : saisie, texte et cURL (docs/plan-mvp-b-saisie-curl.md) -----------------

/** « Créer une commande » de la maquette : une variable inconnue de Recette fonctionnelle. */
function commandeSaisie(): FakeCore {
  const core = boutique();
  const wb = core.workbench;
  wb.envs = [
    {
      name: "Recette fonctionnelle",
      color: "orange",
      protected: false,
      variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
      locals: ["token"],
    },
    {
      name: "Local",
      color: "gray",
      protected: false,
      variables: [
        { name: "baseUrl", value: "http://localhost:8080" },
        { name: "apiVersion", value: "v2" },
      ],
      locals: [],
    },
  ];
  wb.active = "Recette fonctionnelle";
  wb.folders.add("commandes");
  const ligne = (name: string, value: string) => ({
    name,
    value,
    enabled: true,
    kind: "query" as const,
    description: "",
  });
  const request = newRequest("Créer une commande", {
    method: "POST",
    url: "{{baseUrl}}/{{apiVersion}}/orders",
    headers: [ligne("Content-Type", "application/json"), ligne("X-Client", "arnod-tests")],
    body: {
      kind: "json",
      variants: [
        {
          title: "",
          content: '{"customerId":"cus_31","items":[{"sku":"TSH-BLU-M","qty":2}]}',
          form: [],
          parts: [],
          file: "",
          contentType: "",
        },
      ],
      selected: 0,
      other: "",
    },
  });
  request.inherited.headers = [
    { name: "Authorization", value: "Bearer {{token}}", source: "projet" },
  ];
  wb.requests.set("commandes/creer.yml", request);
  return core;
}

async function ouvrirCommande(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer('[role="treeitem"]', "Créer une commande");
  await g.attendre(400);
}

const CURL_COLLEE =
  'curl -X POST https://api.boutique.dev/orders -H \'Content-Type: application/json\' -H \'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOi\' -d \'{"customerId":"cus_31","items":[{"sku":"TSH-BLU-M","qty":2}]}\' --compressed';

// --- Lot E : tests et étapes (docs/plan-mvp-e-tests-etapes.md) -------------------------------

/** Projet avec le test « Créer puis lire un client » (maquette 4.2-a). */
function boutiqueTests(): FakeCore {
  const core = installFakeCore(boutiqueSnapshot());
  const wb = core.workbench;
  // Les statuts écrits par le run datent d'il y a 5 minutes, comme sur la maquette.
  wb.now = Date.now() - 5 * 60_000;
  const test = "Clients/Créer puis lire un client";
  for (const folder of ["Clients", test, "Clients/Client inconnu", "Catalogue", "Commandes"]) {
    wb.folders.add(folder);
  }
  const check = (id: string, target: string, value: number) => ({
    id,
    target,
    operator: "equals" as const,
    value,
    origin: "manual" as const,
    enabled: true,
  });
  wb.requests.set(
    `${test}/creer.yml`,
    newRequest("Créer le client", {
      method: "POST",
      url: "{{baseUrl}}/customers",
      seq: 1,
      extractions: [{ name: "client.id", source: "body.id", enabled: true, scope: "runtime" }],
      assertions: [check("s", "status", 201), check("d", "responseTime", 500)],
    }),
  );
  wb.requests.set(
    `${test}/lire.yml`,
    newRequest("Lire le client", {
      url: "{{baseUrl}}/customers/{{client.id}}",
      seq: 2,
      assertions: [
        check("s", "status", 200),
        check("i", "body.id", 1),
        check("d", "responseTime", 500),
      ],
    }),
  );
  wb.requests.set(
    `${test}/supprimer.yml`,
    newRequest("Supprimer le client", {
      method: "DELETE",
      url: "{{baseUrl}}/customers/{{client.id}}",
      seq: 3,
      assertions: [check("s", "status", 204)],
    }),
  );
  wb.requests.set(
    "Clients/Client inconnu/lire.yml",
    newRequest("Lire un client inconnu", { url: "{{baseUrl}}/customers/x" }),
  );
  wb.requests.set("Catalogue/produits.yml", newRequest("Lister les produits"));
  wb.requests.set("Commandes/commande.yml", newRequest("Créer une commande", { method: "POST" }));
  wb.requests.set("sante.yml", newRequest("santé", { url: "{{baseUrl}}/health" }));
  // 4.2-a : les étiquettes du test, et le code reçu par chaque étape au dernier run.
  wb.folderTags.set(test, ["clients", "parcours"]);
  wb.runCodes.set(`${test}/creer.yml`, 201);
  wb.runCodes.set(`${test}/supprimer.yml`, 204);
  // « Envoyer » la première étape répond comme au dernier run, ses deux assertions réussies.
  const passed = (id: string, target: string, actual: string) => ({
    id,
    target,
    passed: true,
    message: null,
    actual,
    ignored: false,
  });
  wb.nextSend = okOutcome({
    response: { ...okOutcome().response, status: 201, statusText: "Created" },
    assertions: [passed("s", "status", "201"), passed("d", "responseTime", "45")],
  });
  return core;
}

/** Requête « Créer une commande » et ses voisines (maquettes 4.2-b bis et 5.1-h). */
function commandesLotE(): FakeCore {
  const core = installFakeCore(boutiqueSnapshot());
  const wb = core.workbench;
  wb.now = Date.now() - 2 * 60_000;
  wb.folders.add("commandes");
  wb.requests.set(
    "commandes/creer.yml",
    newRequest("Créer une commande", {
      method: "POST",
      url: "{{baseUrl}}/orders",
      body: {
        kind: "json",
        variants: [
          {
            title: "",
            content:
              '{\n  "externalRef": "{{$randomUUID}}",\n  "customerId": "cus_31",\n  "customerEmail": "{{$randomEmail}}",\n  "deliveryDate": "{{$date:+3d}}",\n  "requestedAt": "{{$isoTimestamp}}"\n}',
            form: [],
            parts: [],
            file: "",
            contentType: "",
          },
        ],
        selected: 0,
        other: "",
      },
      extractions: [{ name: "order.id", source: "body.id", enabled: true, scope: "runtime" }],
      seq: 1,
    }),
  );
  wb.requests.set(
    "commandes/lire.yml",
    newRequest("Lire une commande", { url: "{{baseUrl}}/orders/{{order.id}}", seq: 2 }),
  );
  wb.requests.set(
    "commandes/statut.yml",
    newRequest("Changer le statut", {
      method: "PATCH",
      url: "{{baseUrl}}/orders/{{order.id}}/status",
      seq: 3,
    }),
  );
  const body =
    '{"id":"ord_8F2kQ","status":"pending","customerId":"cus_31","items":[{"sku":"TSH-BLU-M","qty":2}],"total":59.8,"createdAt":"2026-11-06T09:14Z"}';
  wb.nextSend = okOutcome({
    response: {
      status: 201,
      statusText: "Created",
      headers: [["content-type", "application/json"]],
      body,
      truncated: false,
      sizeBytes: 612,
      waitMs: 40,
      receiveMs: 2,
      totalMs: 42,
      timeline: {
        dnsMs: null,
        connectMs: null,
        secure: false,
        serverMs: 40,
        receiveMs: 2,
        totalMs: 42,
      },
    },
    sent: {
      environment: "Recette fonctionnelle",
      method: "POST",
      url: "https://recette.boutique.dev/orders",
      headers: [["Content-Type", "application/json"]],
      body: '{"externalRef":"7c1e2b04-5d3a-4f6e-9b21-0c8d4e7a91f3","customerId":"cus_31","customerEmail":"lea.martin42@example.com","deliveryDate":"2026-11-15","requestedAt":"2026-11-12T15:02:11Z"}',
      drawn: [
        {
          name: "$randomUUID",
          value: "7c1e2b04-5d3a-4f6e-9b21-0c8d4e7a91f3",
          source: "request.body.externalRef",
        },
        {
          name: "$randomEmail",
          value: "lea.martin42@example.com",
          source: "request.body.customerEmail",
        },
        { name: "$date:+3d", value: "2026-11-15", source: "request.body.deliveryDate" },
        {
          name: "$isoTimestamp",
          value: "2026-11-12T15:02:11Z",
          source: "request.body.requestedAt",
        },
      ],
      used: [
        { name: "baseUrl", value: "https://recette.boutique.dev", source: "environment" },
        { name: "token", value: "••••••••", source: "local" },
      ],
      extracted: [{ name: "order.id", source: "body.id", value: "ord_8F2kQ", message: null }],
      oauth2: null,
    },
  });
  return core;
}

/** « Créer puis lire un client » dont la 2e étape a échoué sur `body.id` (4.3-d, panneau). */
function boutiqueTestEnEchec(): FakeCore {
  const core = boutiqueTests();
  const wb = core.workbench;
  const lire = "Clients/Créer puis lire un client/lire.yml";
  wb.runStatus.set(lire, "failed");
  wb.runCodes.set(lire, 200);
  wb.runBodies.set(lire, '{"id":7,"name":"Alice","email":"alice@boutique.dev"}');
  wb.runChecks.set(lire, [
    { id: "s", target: "status", passed: true, message: null, actual: "200", ignored: false },
    {
      id: "i",
      target: "body.id",
      passed: false,
      message: "attendu 1, reçu 7",
      actual: "7",
      ignored: false,
    },
    { id: "d", target: "responseTime", passed: true, message: null, actual: "12", ignored: false },
  ]);
  return core;
}

/** Étape exécutée, montrée dans la page du test, sur l'onglet `onglet` de sa réponse. */
async function etapeExecutee(g: Gestes, onglet: string): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer('[role="treeitem"]', "Créer puis lire un client");
  await g.cliquer(".test__bar button", "Exécuter");
  await g.cliquer(".step__name", "Lire le client");
  await g.attendre(100);
  await g.cliquer(".result__tab", onglet);
  await g.attendre(100);
}

/** « parcours-achat » (4.3-a à 4.3-d) : condition, template et attente, comme la maquette. */
function parcoursAchat(): FakeCore {
  const core = boutiqueTests();
  const wb = core.workbench;
  const test = "Commandes/parcours-achat";
  wb.folders.add(test);
  const check = (target: string, value: string | number) => ({
    id: target,
    target,
    operator: "equals" as const,
    value,
    origin: "manual" as const,
    enabled: true,
  });
  const extraction = (name: string) => ({
    name,
    source: "body.id",
    enabled: true,
    scope: "runtime" as const,
  });
  const json = (content: string) => ({
    kind: "json" as const,
    selected: 0,
    variants: [{ ...emptyVariant(), content }],
    other: "",
  });
  const requests: Record<string, Partial<RequestDoc> & { name: string }> = {
    client: {
      name: "Créer un client",
      method: "POST",
      url: "{{baseUrl}}/customers",
      seq: 1,
      body: json('{\n  "name": "Alice",\n  "email": "alice@boutique.dev"\n}'),
      extractions: [extraction("customerId")],
      assertions: [check("status", 201)],
    },
    commande: {
      name: "Créer une commande",
      method: "POST",
      url: "{{baseUrl}}/orders",
      seq: 2,
      body: json(
        '{\n  "customerId": "{{customerId}}",\n  "items": [ { "sku": "TSH-BLU-M", "qty": 2 } ]\n}',
      ),
      extractions: [extraction("order.id")],
      assertions: [check("status", 201), check("body.status", "pending")],
    },
    attente: { name: "Lire la commande", url: "{{baseUrl}}/orders/{{order.id}}", seq: 5 },
    refus: { name: "Refus attendu", url: "{{baseUrl}}/orders/{{order.id}}", seq: 6 },
  };
  for (const [file, { name, ...rest }] of Object.entries(requests))
    wb.requests.set(`${test}/${file}.yml`, newRequest(name, rest));
  wb.runCodes.set(`${test}/client.yml`, 201);
  wb.runCodes.set(`${test}/commande.yml`, 201);
  wb.templates.push({
    path: "templates/Payer une commande",
    name: "Payer une commande",
    kind: "test",
    category: "",
    params: 2,
    folders: 0,
    tests: 1,
    assertions: 12,
    parameters: [
      { name: "montant", default: "", description: "Montant TTC" },
      { name: "devise", default: "EUR", description: "Devise ISO" },
    ],
    content: [],
    uses: [],
  });
  const status = (operator: "equals", value: string | number, target = "status") => ({
    target,
    operator,
    value,
  });
  wb.flows.set(test, {
    onFailure: "stop",
    steps: [
      { id: "r:client.yml", name: "", kind: "request", file: "client.yml" },
      { id: "r:commande.yml", name: "", kind: "request", file: "commande.yml" },
      {
        id: "c",
        name: "Commande acceptée ?",
        kind: "condition",
        check: status("equals", 201),
        otherwise: "r:refus.yml",
      },
      {
        id: "t",
        name: "Payer une commande",
        kind: "template",
        template: "templates/Payer une commande",
        values: { montant: "59.80", devise: "" },
      },
      {
        id: "w",
        name: "Attendre le paiement",
        kind: "wait",
        file: "attente.yml",
        check: status("equals", "paid", "body.status"),
        intervalMs: 2000,
        attempts: 5,
        next: "end",
      },
      { id: "r:refus.yml", name: "", kind: "request", file: "refus.yml", next: "fail" },
    ],
  });
  return core;
}

/** Le même test arrêté par son template (4.3-d). */
function parcoursAchatArrete(): FakeCore {
  const core = parcoursAchat();
  const failure = 'attendu number, reçu "59.80"';
  core.workbench.flowRuns.set("Commandes/parcours-achat", {
    end: { passed: false, reason: null, failedStep: "t" },
    items: {
      "r:client.yml": {
        durationMs: 52,
        extracted: [{ name: "customerId", source: "body.id", value: "cus_31", message: null }],
      },
      "r:commande.yml": {
        durationMs: 64,
        extracted: [{ name: "order.id", source: "body.id", value: "ord_8F2kQ", message: null }],
      },
      c: { detail: "oui", branch: true },
      t: {
        status: "failed",
        durationMs: 4100,
        detail: "9/12",
        assertions: [
          {
            id: "amount",
            target: "body.amount",
            passed: false,
            message: failure,
            actual: '"59.80"',
            ignored: false,
          },
        ],
      },
      w: { status: "skipped", durationMs: null },
      "r:refus.yml": { status: "skipped", httpStatus: null, durationMs: null },
    },
  });
  return core;
}

/** Page du test « parcours-achat », en schéma. */
async function ouvrirSchema(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer('[role="treeitem"]', "parcours-achat");
  await g.attendre(100);
  await g.cliquer(".test__bar .page-bar__more");
  await g.cliquer('[role="menuitem"]', "Voir en schéma");
  await g.attendre(150);
}

/** V5 (4.3-f) : « Créer puis lire un client » avec l'étape SOAP « Vérifier la solvabilité ». */
function boutiqueTestSoap(): FakeCore {
  const core = boutiqueTests();
  core.contracts.files.set("contracts/scoring.wsdl", {
    name: "Scoring",
    version: "1.2",
    wsdl: true,
    source: '<wsdl:definitions name="Scoring" xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/"/>',
    operations: [
      { key: "CheckCredit", method: "POST", path: "/ws/scoring", summary: null, tag: null },
      { key: "GetScore", method: "POST", path: "/ws/scoring", summary: null, tag: null },
    ],
  });
  const envelope =
    '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">\n  <soap:Body>\n    <CheckCredit>\n      <customerId>{{client.id}}</customerId>\n    </CheckCredit>\n  </soap:Body>\n</soap:Envelope>';
  const request = soapRequest("Vérifier la solvabilité", {
    url: "{{baseUrl}}/ws/scoring",
    seq: 1.5,
    extractions: [{ name: "creditOk", source: "//creditOk", enabled: true, scope: "runtime" }],
    soap: {
      service: "contracts/scoring.wsdl",
      operation: "CheckCredit",
      version: "1.1",
      action: "urn:exemple:scoring#CheckCredit",
      addressing: true,
      attachments: ["fichiers/releve.pdf"],
      security: defaultWsSecurity(),
    },
  });
  const variant = request.body.variants[0];
  if (variant) variant.content = envelope;
  request.assertions = [
    ...request.assertions.slice(0, 1),
    {
      id: "ok",
      target: "//creditOk",
      operator: "exists",
      origin: "manual",
      enabled: true,
    },
  ];
  core.workbench.requests.set("Clients/Créer puis lire un client/verifier.yml", request);
  return core;
}

/** V5 lot B (3.4-c) : l'étape SOAP authentifiée par WS-Security, signée. */
function boutiqueTestSoapWsse(): FakeCore {
  const core = boutiqueTestSoap();
  const path = "Clients/Créer puis lire un client/verifier.yml";
  const request = core.workbench.requests.get(path);
  if (request) {
    request.auth = {
      ...request.auth,
      type: "wsse",
      username: "{{tplScoUser}}",
      password: "{{tplScoPass}}",
    };
    request.soap.security = { ...defaultWsSecurity(), sign: true };
  }
  return core;
}

/** V6 lot B2 (4.4-b) : une étape SQL du catalogue dans « Créer puis lire un client ». */
function boutiqueTestSql(): FakeCore {
  const core = boutiqueTests();
  const path = "Clients/Créer puis lire un client";
  core.steps.pins[BOUTIQUE_TESTS] = { sql: "1.0.0" };
  const flow = testView(core.workbench, path).flow;
  flow.steps.push({
    id: "q",
    name: "Lire la commande en base",
    kind: "nature",
    nature: "sql",
    subject: "SELECT status, total FROM orders WHERE customer = :id",
    values: {
      connection: "{{dbHost}}:5432/boutique",
      user: "recette",
      password: "coffre:",
      parameters: ":id = {{client.id}}",
    },
  });
  core.workbench.flows.set(path, flow);
  return core;
}

/** V6 lot C (4.3-h, 4.3-i) : l'étape IHM « Payer sur la page de paiement » après la création. */
function boutiqueTestIhm(): FakeCore {
  const core = boutiqueTests();
  const path = "Clients/Créer puis lire un client";
  core.steps.pins[BOUTIQUE_TESTS] = { ui: "0.9.0" };
  const flow = testView(core.workbench, path).flow;
  flow.steps.splice(1, 0, {
    id: "u",
    name: "Payer sur la page de paiement",
    kind: "ui",
    headless: true,
    actions: [
      { kind: "open", value: "{{tplBase}}/pay/{{order.id}}" },
      { kind: "fill", by: "label", target: "Numéro de carte", value: "{{tplCard}}" },
      { kind: "click", by: "text", target: "Payer" },
      { kind: "check", value: "Paiement accepté" },
      { kind: "read", target: "#ref", variable: "paymentRef" },
    ],
  });
  core.workbench.flows.set(path, flow);
  const captures = ["01", "02", "03", "04", "05"].map((n) => `1765262400000-u/${n}.png`);
  core.workbench.uiRuns.set(`${path}#u`, {
    status: "passed",
    durationMs: 2310,
    extracted: [{ name: "paymentRef", source: "#ref", value: "PAY-9921", message: null }],
    ui: {
      browser: "Chrome 131",
      headless: true,
      url: "https://recette.boutique.dev/pay/ord_8F2kQ",
      title: "Boutique · Paiement",
      actions: [
        { ok: true, durationMs: 820, capture: captures[0] },
        { ok: true, durationMs: 140, capture: captures[1] },
        { ok: true, durationMs: 610, capture: captures[2] },
        { ok: true, durationMs: 35, capture: captures[3] },
        { ok: true, durationMs: 12, value: "PAY-9921", capture: captures[4] },
      ],
      console: [],
      network: [
        { method: "GET", url: "https://recette.boutique.dev/pay/ord_8F2kQ", status: 200 },
        { method: "GET", url: "https://recette.boutique.dev/assets/pay.css", status: 200 },
        { method: "GET", url: "https://recette.boutique.dev/assets/pay.js", status: 200 },
        { method: "POST", url: "https://recette.boutique.dev/api/payments", status: 201 },
        { method: "GET", url: "https://recette.boutique.dev/api/payments/PAY-9921", status: 200 },
        { method: "GET", url: "https://recette.boutique.dev/favicon.ico", status: 404 },
      ],
    },
  });
  for (const file of captures) core.workbench.uiCaptures.set(file, IHM_CAPTURE);
  return core;
}

const LOT_E: Record<string, Scenario> = {
  "4.3-h": {
    description: "Étape IHM d'un test : navigateur du poste, actions, dernière exécution (4.3-h)",
    setup: boutiqueTestIhm,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer puis lire un client");
      await g.cliquer(".step__name", "Payer sur la page de paiement");
      await g.attendre(150);
    },
  },
  "4.3-h-enregistrement": {
    description: "Étape IHM : enregistrement des gestes dans le navigateur du poste (4.3-h, IH3)",
    setup: () => {
      const core = boutiqueTestIhm();
      const flow = core.workbench.flows.get("Clients/Créer puis lire un client");
      const step = flow?.steps.find((s) => s.kind === "ui");
      if (step?.kind === "ui" && step.actions[0])
        step.actions[0].value = "https://recette.boutique.dev/pay/ord_8F2kQ";
      return core;
    },
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer puis lire un client");
      await g.cliquer(".step__name", "Payer sur la page de paiement");
      await g.cliquer(".panel button", "Enregistrer dans le navigateur");
      await g.attendre(150);
    },
  },
  "4.3-i": {
    description: "Étape IHM exécutée : capture, résultat de chaque action, extrait (4.3-i)",
    setup: boutiqueTestIhm,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer puis lire un client");
      await g.cliquer(".test__bar button", "Exécuter");
      await g.cliquer(".step__name", "Payer sur la page de paiement");
      await g.attendre(250);
    },
  },
  "4.4-b-sql": {
    description: "Étape SQL du catalogue dans un test : requête, connexion, mot de passe au coffre",
    setup: boutiqueTestSql,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer puis lire un client");
      await g.cliquer(".step__name", "Lire la commande en base");
      await g.attendre(150);
    },
  },
  "4.3-f": {
    description:
      "Étape SOAP d'un test : service WSDL, opération, enveloppe, XPath, options (4.3-f)",
    setup: boutiqueTestSoap,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer puis lire un client");
      await g.cliquer(".step__name", "Vérifier la solvabilité");
      await g.attendre(150);
    },
  },
  "3.4-c": {
    description: "Étape SOAP : WS-Security remplace l'authentification du projet (3.4-c)",
    setup: boutiqueTestSoapWsse,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer puis lire un client");
      await g.cliquer(".step__name", "Vérifier la solvabilité");
      await g.attendre(150);
    },
  },
  "4.3-f-editeur": {
    description: "Requête SOAP : l'enveloppe, ses options, l'extraction XPath dans « Variables »",
    setup: boutiqueTestSoap,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Vérifier la solvabilité");
      await g.cliquer(".result__tab", "Variables");
      await g.attendre(150);
    },
  },
  "3.4-c-editeur": {
    description: "Requête SOAP, onglet Auth : WS-Security et ce qu'il ajoute à l'enveloppe (3.4-c)",
    setup: boutiqueTestSoapWsse,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Vérifier la solvabilité");
      await g.cliquer('[role="tab"]', "Auth");
      await g.attendre(150);
    },
  },
  "4.3-a": {
    description: "Test en liste : condition, template, attente, renvois et valeurs passées (4.3-a)",
    setup: parcoursAchat,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "parcours-achat");
      await g.attendre(150);
    },
  },
  "4.3-b": {
    description: "Le même test en schéma, l'étape choisie à droite (4.3-b)",
    setup: parcoursAchat,
    play: async (g) => {
      await ouvrirSchema(g);
      await g.cliquer(".node", "Créer une commande");
      await g.attendre(150);
    },
  },
  "4.3-b-bis": {
    description: "« + » sur un lien du schéma : choix de la nature à insérer (4.3-b bis)",
    setup: parcoursAchat,
    play: async (g) => {
      await ouvrirSchema(g);
      await g.cliquer('.edge__plus[aria-label*="« Créer une commande » et « Commande"]');
      await g.attendre(150);
    },
  },
  "4.3-d": {
    description: "Schéma après l'exécution : chemin suivi, valeurs passées, où il s'arrête (4.3-d)",
    setup: parcoursAchatArrete,
    play: async (g) => {
      await ouvrirSchema(g);
      await g.cliquer(".test__bar button", "Exécuter");
      await g.attendre(250);
    },
  },
  "4.3-d-resultat": {
    description: "Étape exécutée en échec : verdict, assertions et valeurs reçues (4.3-d)",
    setup: boutiqueTestEnEchec,
    play: (g) => etapeExecutee(g, "Assertions"),
  },
  "4.3-d-reponse": {
    description: "Étape exécutée : la réponse reçue, valeur en échec surlignée (4.3-d)",
    setup: boutiqueTestEnEchec,
    play: (g) => etapeExecutee(g, "Réponse"),
  },
  "4.2-a": {
    description: "Test ouvert : étapes numérotées et dernier résultat (4.2-a)",
    setup: boutiqueTests,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer puis lire un client");
      await g.cliquer(".test__bar button", "Exécuter");
      await g.attendre(100);
    },
  },
  "2.3-c": {
    description: "Fichier déposé sur la fenêtre, un test ouvert (2.3-c)",
    setup: boutiqueTestEnEchec,
    play: async (g) => {
      await etapeExecutee(g, "Réponse");
      await fichierSur(g, ".test", "paiements.openapi.yaml");
    },
  },
  "4.2-a-bis": {
    description: "Test sans étape : où glisser un endpoint, « + Étape » (4.2-a bis)",
    setup: () => {
      const core = boutiqueTests();
      const path = "Commandes/Rembourser une commande";
      core.workbench.folders.add(path);
      const root = core.windows.windows[0]?.layout?.root;
      const zone = root ? zonesIn(root)[0] : undefined;
      if (zone) {
        const opened = tab({ kind: "test", projectId: BOUTIQUE_TESTS, path });
        zone.tabs = [opened];
        zone.recent = [opened.id];
        zone.activeTab = opened.id;
      }
      return core;
    },
  },
  "4.3-b-quater": {
    description:
      "Requête insérée dans le schéma : service, opération, données reçues (4.3-b quater)",
    setup: () => {
      const core = parcoursAchat();
      ajouterContratCommandes(core);
      return core;
    },
    play: async (g) => {
      await ouvrirSchema(g);
      await g.cliquer('.edge__plus[aria-label*="« Créer une commande » et « Commande"]');
      await g.touche("Enter", { selecteur: ".picker__input" });
      await g.attendre(250);
    },
  },
  "4.3-b-boucle": {
    description: "Une boucle dans le schéma et sa définition (4.3-b)",
    setup: () => {
      const core = parcoursAchat();
      const flow = core.workbench.flows.get("Commandes/parcours-achat");
      flow?.steps.splice(1, 0, {
        id: "b",
        name: "Pour chaque article",
        kind: "loop",
        list: "{{articles}}",
        item: "article",
        until: "r:commande.yml",
      });
      return core;
    },
    play: async (g) => {
      await ouvrirSchema(g);
      await g.cliquer(".node", "Pour chaque article");
      await g.attendre(150);
    },
  },
  "4.2-b-ter": {
    description: "Onglet « Variables » de la réponse : l'extraction et qui s'en sert (4.2-b ter)",
    setup: commandesLotE,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer une commande");
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(100);
      await g.cliquer(".result__tab", "Variables");
      await g.attendre(200);
    },
  },
  "4.2-b-bis": {
    description:
      "Une valeur de la réponse choisie : assertion ou extraction, modifié depuis l'envoi",
    setup: commandesLotE,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer une commande");
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(100);
      await g.cliquer(".result__tab", "Réponse");
      // Le nom se renomme par Entrée (X1) : une adresse modifiée suffit à « Modifié depuis l'envoi ».
      await g.saisir(".editor__url", "{{baseUrl}}/orders?v=3");
      await g.attendre(200);
      // E4 : un clic sur une valeur du corps propose « + Assertion » et « Extraire ».
      await g.cliquer(".code [data-path]", "cus_31");
      await g.attendre(150);
    },
  },
  "5.1-h": {
    description: "« Envoyé » avec les valeurs dynamiques tirées et « Garder » (5.1-h)",
    setup: commandesLotE,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer une commande");
      await g.cliquer(".editor__tab", "Corps");
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(100);
      await ouvrirVueReponse(g, "Envoyé");
      await g.cliquer(".sent__keep");
      await g.attendre(100);
    },
  },
  "4.1-b": {
    description: "Nouveau test : dossier et étape 1 ouverte, curseur dans l'adresse (4.1-b)",
    setup: boutiqueTests,
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label="Ajouter au référentiel de tests de boutique-tests"]');
      await g.cliquer('[role="menuitem"]', "Nouveau test");
      await g.attendre(100);
    },
  },
};

export const SCENARIOS: Record<string, Scenario> = {
  accueil: {
    description: "Premier lancement (2.1-a)",
    setup: () => installFakeCore(firstRunSnapshot()),
  },
  "2.1-a-bis": {
    description: "Création du premier projet à la demande (2.1-a bis)",
    setup: () => installFakeCore(firstRunSnapshot()),
    async play(g) {
      await g.cliquer(".first-run__create", "Créer un projet");
    },
  },
  "tous-les-projets": {
    description: "Workspace « Boutique » et ses projets (1.1-a)",
    setup: boutique,
  },
  projet: {
    description: "Projet ouvert dans la barre latérale (1.2-a)",
    setup: boutique,
    play: ouvrirProjet,
  },
  requete: {
    description: "Requête ouverte et envoyée (5.1-b)",
    setup: () => {
      const core = boutique();
      core.workbench.nextSend = okOutcome({
        response: {
          status: 200,
          statusText: "OK",
          headers: [["content-type", "application/json"]],
          body: '{"clients":[{"id":1,"name":"Alice","email":"alice@boutique.dev"},{"id":2,"name":"Bruno","email":"bruno@boutique.dev"}],"total":2}',
          truncated: false,
          sizeBytes: 118,
          waitMs: 112,
          receiveMs: 6,
          totalMs: 118,
          timeline: {
            dnsMs: null,
            connectMs: null,
            secure: false,
            serverMs: 112,
            receiveMs: 6,
            totalMs: 118,
          },
        },
      });
      return core;
    },
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Lister les clients");
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(100);
    },
  },

  // --- Lot D - Barre latérale (docs/plan-mvp-d-barre-laterale.md) -------------
  "1.2-e": {
    description: "Filtre du référentiel : « stat », dossiers dépliés, compte (1.2-e)",
    setup: () => largeur(commandes(), 320),
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Changer le statut");
      await g.saisir(".tree .tree-filter input", "stat");
    },
  },
  "1.2-d": {
    description: "Projet créé : sections repliées, quatre points de départ (1.2-d)",
    setup: () => {
      const core = installFakeCore(boutiqueSnapshot());
      core.contracts.counts = { [BOUTIQUE_TESTS]: 0, [AUTH_SSO]: 0 };
      return largeur(core, 320);
    },
    play: ouvrirProjet,
  },
  "1.2-d-ter": {
    description: "Accueil d'un projet : à corriger, puis récents, à côté d'un onglet (1.2-d ter)",
    setup: projetJoue,
    play: ouvrirAccueil,
  },
  "1.2-d-quater": {
    description: "« ⋯ » de l'accueil d'un projet (1.2-d quater)",
    setup: projetJoue,
    play: async (g) => {
      await ouvrirAccueil(g);
      await g.cliquer(".home-bar__more");
    },
  },
  "1.2-d-quinquies": {
    description:
      "Tests en échec relancés depuis l'accueil, le premier déjà réussi (1.2-d quinquies)",
    setup: projetJoue,
    play: async (g, core) => {
      await ouvrirAccueil(g);
      const [first = "", ...others] = TO_FIX;
      const running = Object.fromEntries(others.map((path) => [path, "running" as const]));
      await replayed(core, { [first]: "running", ...running });
      await replayed(core, { [first]: "passed", ...running }, 2);
      await g.attendre();
    },
  },
  "1.2-d-sexies": {
    description: "Contrat glissé depuis l'explorateur sur l'accueil d'un projet (1.2-d sexies)",
    setup: projetJoue,
    play: async (g) => {
      await ouvrirAccueil(g);
      await fichierSur(g, ".home", "paiements.openapi.yaml");
    },
  },
  "1.2-d-septies": {
    description: "Commande cURL collée dans l'accueil d'un projet (1.2-d septies)",
    setup: projetJoue,
    play: async (g) => {
      await ouvrirAccueil(g);
      await g.saisir(
        ".paste__input",
        `curl -X POST 'https://api.boutique.dev/orders' -H 'Accept: application/json' -d '{"customerId":"c-42","items":[{"sku":"LAMPE-01","quantity":2}]}'`,
      );
    },
  },
  "1.2-d-septies-refus": {
    description: "Saisie refusée dans l'accueil d'un projet (1.2-d septies)",
    setup: projetJoue,
    play: async (g) => {
      await ouvrirAccueil(g);
      await g.saisir(".paste__input", "bonjour");
      await g.cliquer(".paste button[type=submit]");
    },
  },
  "1.2-a-ter": {
    description: "Projet vide et menu « + » ouvert, avec ses raccourcis (1.2-a ter)",
    setup: () => largeur(installFakeCore(boutiqueSnapshot()), 320),
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer(".contracts .section-head__toggle");
      await g.cliquer(".tree .section-head__toggle");
      await g.cliquer('[aria-label="Ajouter au projet boutique-tests"]');
    },
  },
  "3.2-a2": {
    description: "Réponse attendue ouverte, paramètres décrits de l'endpoint (3.2-a2)",
    setup: () => {
      const core = commandes();
      ajouterContratCommandes(core);
      const creer = core.workbench.requests.get("API Commandes/creer.yml");
      creer?.params.push(
        {
          name: "notify",
          value: "true",
          enabled: true,
          kind: "query",
          description: "Envoie l'e-mail de confirmation au client",
        },
        {
          name: "dryRun",
          value: "true",
          enabled: false,
          kind: "query",
          description: "Valide la commande sans l'enregistrer",
        },
      );
      return largeur(core, 320);
    },
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label="Déplier le contrat API Commandes"]');
      await g.cliquer(".crow__resource", "/orders");
      await g.cliquer('[aria-label="Déplier POST /orders"]');
      await g.cliquer(".crow__example", "Commande créée");
      await g.attendre(100);
      await g.cliquer(".editor__tab", "Paramètres");
      await g.attendre(100);
    },
  },
  "3.2-a3": {
    description: "Endpoint déplié sur ses réponses attendues, la 201 ouverte (3.2-a3)",
    setup: () => {
      const core = commandes();
      ajouterContratCommandes(core);
      return largeur(core, 320);
    },
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label="Déplier le contrat API Commandes"]');
      await g.cliquer(".crow__resource", "/orders");
      await g.cliquer('[aria-label="Déplier POST /orders"]');
      await g.cliquer(".crow__example", "Commande créée");
      await g.attendre(100);
    },
  },
  "1.1-a": {
    description: "Workspace « Boutique » : cartes avec leur nombre de contrats (1.1-a)",
    setup: cartes,
  },
  "1.1-a-ter": {
    description: "« ⋯ » de la page d'un workspace (1.1-a ter)",
    setup: cartes,
    play: async (g) => {
      await g.cliquer(".workspace-home__more");
    },
  },
  "1.1-d": {
    description: "« Gérer les workspaces » (1.1-d)",
    setup: boutique,
    play: async (g) => {
      await g.cliquer(".switcher__trigger");
      await g.cliquer(".switcher__popover button, .switcher__popover [role='menuitem']", "Gérer");
      await g.attendre(50);
    },
  },
  "1.1-e": {
    description: "« Tous les projets » (1.1-e)",
    setup: cartes,
    play: async (g) => {
      await g.cliquer(".switcher__trigger");
      await g.cliquer(".switcher__popover [role='menuitemradio']", "Tous les projets");
      await g.attendre(50);
    },
  },
  "1.1-a-vide": {
    description: "Workspace sans projet (1.1-a)",
    setup: () => {
      const snapshot = boutiqueSnapshot();
      for (const workspace of snapshot.workspaces) workspace.projectIds = [];
      return installFakeCore(snapshot);
    },
  },
  "1.2-e-etroite": {
    description: "Filtre et endpoint déplié, barre latérale à sa largeur minimale (200 px)",
    setup: () => {
      const core = commandes();
      ajouterContratCommandes(core);
      return largeur(core, 200);
    },
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label="Déplier le contrat API Commandes"]');
      await g.cliquer(".crow__resource", "/orders");
      await g.cliquer('[aria-label="Déplier POST /orders"]');
      await g.saisir(".tree .tree-filter input", "stat");
    },
  },
  // Lot B : saisie, texte et cURL.
  "5.1-b-ter": {
    description: "Variable inconnue soulignée, compteurs d'onglets, en-têtes ajoutés (5.1-b ter)",
    setup: commandeSaisie,
    play: async (g) => {
      await ouvrirCommande(g);
      await g.cliquer('[role="tab"]', "En-têtes");
      await g.attendre(400);
    },
  },
  "5.1-b-quater": {
    description: "En-têtes édités en texte et copie en cURL (5.1-b quater)",
    setup: commandeSaisie,
    play: async (g) => {
      await ouvrirCommande(g);
      await g.cliquer('[role="tab"]', "En-têtes");
      await g.cliquer(".pairs__mode");
      await g.saisir(
        ".pairs__textarea",
        "Content-Type: application/json\nX-Client: arnod-tests\n# X-Debug: true\nAccept-Language: fr-FR\nCache-Control no-cache",
      );
      await g.cliquer(".editor__menu");
      await g.cliquer('[role="menuitem"]', "Copier en cURL");
      await g.attendre(200);
    },
  },
  "2.1-a-sexies": {
    description: "Une commande cURL collée dans « Essayer une étape » (2.1-a sexies)",
    setup: () => installFakeCore(firstRunSnapshot()),
    play: async (g) => {
      await g.saisir(".try__input", CURL_COLLEE);
      await g.attendre(200);
    },
  },

  // V6 lot B - Moteur WASM et nature SQL (docs/plan-v6.md, NA1).
  "2.1-a-ter": {
    description: "Une requête SQL collée dans « Essayer une étape », exécutée (2.1-a ter)",
    setup: () => installFakeCore(firstRunSnapshot()),
    play: async (g) => {
      await g.saisir(".try__input", "SELECT status, total FROM orders WHERE id = :id");
      await g.attendre(200);
      await g.saisir(
        '.nature-form input[placeholder="{{dbHost}}:5432/boutique"]',
        "recette-db:5432/boutique",
      );
      await g.saisir(".nature-form__field:nth-child(2) input", "recette");
      await g.saisir('.nature-form input[type="password"]', "motdepasse");
      await g.saisir(".nature-form textarea", ":id = 42");
      await g.cliquer(".try__form .button--primary", "Essayer");
      await g.attendre(200);
    },
  },

  // V6 lot E - Nature Kafka (docs/plan-v6.md, NA3).
  "2.1-a-quater": {
    description: "Kafka choisi dans « Essayer une étape », message attendu reçu (2.1-a quater)",
    setup: () => installFakeCore(firstRunSnapshot()),
    play: async (g) => {
      await g.cliquer(".try__nature");
      await g.cliquer('[role="menuitemradio"]', "Kafka");
      await g.saisir(".try__input", "orders.paid");
      await g.cliquer(".nature-form .segments__item", "Début du topic");
      await g.saisir('.nature-form input[placeholder="{{kafkaBrokers}}"]', "kafka-recette:9092");
      await g.saisir(
        '.nature-form input[placeholder="value.status = PAID"]',
        "value.status = PAID",
      );
      await g.cliquer(".try__form .button--primary", "Essayer");
      await g.attendre(200);
    },
  },

  // V6 lot F - Nature gRPC (docs/plan-v6.md, NA4).
  "2.1-grpc": {
    description: "gRPC reconnu dans « Essayer une étape », réponse en JSON (NA4)",
    setup: () => installFakeCore(firstRunSnapshot()),
    play: async (g) => {
      await g.saisir(".try__input", "grpc://stock-recette:50051");
      await g.saisir(
        '.nature-form input[placeholder="protos/boutique.proto"]',
        "protos/boutique.proto",
      );
      await g.saisir(
        '.nature-form input[placeholder="boutique.Stock/Reserve"]',
        "boutique.Stock/Reserve",
      );
      await g.saisir(
        '.nature-form textarea[placeholder="{ … }"]',
        '{ "sku": "A-1", "quantity": 2 }',
      );
      await g.cliquer(".try__form .button--primary", "Essayer");
      await g.attendre(200);
    },
  },

  // V6 lot G - SSH : SFTP et Batch sur un serveur (docs/plan-v6.md, NA2, NA5).
  "2.1-sftp": {
    description: "SFTP reconnu dans « Essayer une étape », fichier distant lu (NA5)",
    setup: () => installFakeCore(firstRunSnapshot()),
    play: async (g) => {
      await g.saisir(".try__input", "sftp://depot@sftp.recette.local/sortant/factures.csv");
      await g.saisir('.nature-form input[type="password"]', "motdepasse-de-test");
      await g.cliquer(".try__form .button--primary", "Essayer");
      await g.attendre(200);
    },
  },
  "2.1-batch-ssh": {
    description: "Batch sur « Un serveur SSH » dans « Essayer une étape » (NA2)",
    setup: () => installFakeCore(firstRunSnapshot()),
    play: async (g) => {
      await g.cliquer(".try__nature");
      await g.cliquer('[role="menuitemradio"]', "Batch");
      await g.cliquer(".nature-form .segments__item", "Un serveur SSH");
      await g.saisir(".try__input", "./facturation.sh --date 2026-12-08");
      await g.saisir('.nature-form input[placeholder="{{batchHost}}"]', "batch.recette.local");
      await g.saisir('.nature-form input[type="password"]', "motdepasse-de-test");
      await g.cliquer(".try__form .button--primary", "Essayer");
      await g.attendre(200);
    },
  },

  // V6 lot B2 - Nature Batch (docs/plan-v6.md, NA2).
  "2.1-a-quinquies": {
    description: "Batch choisi dans « Essayer une étape », commande lancée (2.1-a quinquies)",
    setup: () => installFakeCore(firstRunSnapshot()),
    play: async (g) => {
      await g.cliquer(".try__nature");
      await g.cliquer('[role="menuitemradio"]', "Batch");
      await g.saisir(".try__input", "./facturation.sh --date 2026-12-08");
      await g.cliquer(".try__form .button--primary", "Essayer");
      await g.attendre(200);
    },
  },

  // Lot C - Import Bruno (docs/plan-mvp-c-import-bruno.md).
  "2.3-a": {
    description:
      "Premier lancement : un fichier déposé crée le projet, comme « Importer… » (2.3-a)",
    setup: () => installFakeCore(firstRunSnapshot()),
    play: (g) => fichierSur(g, "main", "paiements.openapi.yaml"),
  },
  "2.3-b": {
    description: "Projet vide : « Reprendre l'existant », puis la fenêtre « Importer » (2.3-b)",
    setup: () => {
      const core = installFakeCore(boutiqueSnapshot());
      core.imports.sources[BRUNO_DIR] = brunoSource(BRUNO_DIR);
      core.imports.picked = BRUNO_DIR;
      return core;
    },
    play: async (g) => {
      await ouvrirProjet(g);
      await g.cliquer(".starts button", "Importer…");
      await g.cliquer("dialog[open] button", "Choisir un dossier…");
      await g.attendre(100);
    },
  },
  "2.3-b-points": {
    description: "Projet vide : le point de départ « Reprendre l'existant » (2.3-b)",
    setup: () => installFakeCore(boutiqueSnapshot()),
    play: ouvrirProjet,
  },
  "2.3-f": {
    description: "Rapport d'import d'une collection Bruno (2.3-f)",
    setup: () => {
      const core = installFakeCore(firstRunSnapshot());
      core.imports.sources[BRUNO_DIR] = brunoSource(BRUNO_DIR);
      core.imports.picked = BRUNO_DIR;
      const wb = core.workbench;
      wb.folders.add("Authentification");
      wb.folders.add("Commandes");
      wb.requests.set(
        "Commandes/creer-une-commande.yml",
        newRequest("Créer une commande", { method: "POST", url: "{{baseUrl}}/orders" }),
      );
      wb.requests.set(
        "Commandes/lire-une-commande.yml",
        newRequest("Lire une commande", { url: "{{baseUrl}}/orders/:id" }),
      );
      wb.requests.set(
        "Authentification/obtenir-un-jeton.yml",
        newRequest("Obtenir un jeton", { method: "POST", url: "{{baseUrl}}/auth/token" }),
      );
      wb.requests.set("sante.yml", newRequest("Santé", { url: "{{baseUrl}}/health" }));
      return core;
    },
    play: async (g) => {
      await g.cliquer(".first-run__import button", "Choisir un dossier…");
      await g.cliquer("dialog[open] button", "Importer");
      await g.attendre(200);
    },
  },
  "2.3-d": {
    description: "Rapport d'import d'une collection Postman : à vérifier, avant · Postman (2.3-d)",
    setup: () => {
      const core = installFakeCore(firstRunSnapshot());
      core.imports.sources[POSTMAN_FILE] = postmanSource(POSTMAN_FILE);
      core.imports.picked = POSTMAN_FILE;
      const wb = core.workbench;
      for (const folder of ["Commandes", "Paiements", "Partenaires"]) wb.folders.add(folder);
      wb.requests.set(
        "Commandes/creer-une-commande.yml",
        newRequest("Créer une commande", { method: "POST", url: "{{baseUrl}}/orders" }),
      );
      wb.requests.set(
        "Paiements/payer-une-commande.yml",
        newRequest("Payer une commande", { method: "POST", url: "{{baseUrl}}/payments" }),
      );
      return core;
    },
    play: async (g) => {
      await g.cliquer(".first-run__import button", "ou un fichier…");
      await g.cliquer("dialog[open] button", "Importer");
      await g.attendre(200);
    },
  },
  "2.3-e": {
    description:
      "Rapport d'import d'un projet SoapUI : étapes Groovy à réécrire, correspondances, proposition sans code (2.3-e)",
    setup: () => {
      const core = installFakeCore(firstRunSnapshot());
      core.imports.sources[SOAPUI_FILE] = soapuiSource(SOAPUI_FILE);
      core.imports.picked = SOAPUI_FILE;
      core.workbench.folders.add("Cartes");
      return core;
    },
    play: async (g) => {
      await g.cliquer(".first-run__import button", "ou un fichier…");
      await g.cliquer("dialog[open] button", "Importer");
      await g.attendre(200);
    },
  },
  ...LOT_E,
};

// --- Lot A - Réponse (5.1-b bis, docs/plan-mvp-a-reponse.md) ---------------------------------

const COMMANDE =
  '{"id":"ord_8F2kQ","status":"pending","customerId":"cus_31","items":[{"sku":"TSH-BLU-M","qty":2,"price":19.9},{"sku":"MUG-NOIR","qty":1,"price":12.5}],"coupon":"BIENVENUE","total":47.82}';

/** Projet ouvert, « Créer une commande » envoyée avec la réponse `body` de type `type`. */
function commande(body: string, type: string, status = 201, statusText = "Created"): FakeCore {
  const core = boutique();
  core.workbench.folders.add("Commandes");
  core.workbench.requests.set(
    "Commandes/creer.yml",
    newRequest("Créer une commande", { method: "POST", url: "{{baseUrl}}/orders" }),
  );
  core.workbench.nextSend = okOutcome({
    response: {
      status,
      statusText,
      headers: [["content-type", type]],
      body,
      truncated: false,
      sizeBytes: new TextEncoder().encode(body).length,
      waitMs: 38,
      receiveMs: 4,
      totalMs: 42,
      timeline: {
        dnsMs: null,
        connectMs: null,
        secure: false,
        serverMs: 38,
        receiveMs: 4,
        totalMs: 42,
      },
    },
  });
  return core;
}

async function envoyerCommande(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer('[role="treeitem"]', "Créer une commande");
  await g.cliquer(".editor__line button[type='submit']");
  await g.attendre(100);
}

async function filtrer(g: Gestes, expression: string): Promise<void> {
  // Étude des parcours (E3) : le filtre s'ouvre par l'entonnoir de la barre de la réponse.
  await g.cliquer('.received__tool[aria-label="Filtrer en JSONPath"]');
  await g.attendre(50);
  await g.saisir(".filter__input", expression);
  await g.attendre(300);
}

Object.assign(SCENARIOS, {
  "5.1-b-bis": {
    description: "Réponse JSON, filtre JSONPath actif et valeurs surlignées (5.1-b bis)",
    setup: () => commande(COMMANDE, "application/json"),
    play: async (g: Gestes) => {
      await envoyerCommande(g);
      await filtrer(g, "$.items[*].sku");
    },
  },
  "5.1-b-bis-filtre-invalide": {
    description: "Filtre JSONPath invalide, expliqué en français (5.1-b bis)",
    setup: () => commande(COMMANDE, "application/json"),
    play: async (g: Gestes) => {
      await envoyerCommande(g);
      await filtrer(g, "$.items[0");
    },
  },
  "5.1-b-bis-xml": {
    description: "Réponse XML mise en forme (5.1-b bis)",
    setup: () =>
      commande(
        '<?xml version="1.0" encoding="UTF-8"?><commande id="ord_8F2kQ" statut="pending"><client>cus_31</client><articles><article sku="TSH-BLU-M" qte="2">19.90</article><article sku="MUG-NOIR" qte="1">12.50</article></articles><!-- total TTC --><total devise="EUR">47.82</total></commande>',
        "application/xml",
      ),
    play: envoyerCommande,
  },
  "5.1-b-bis-html": {
    description: "Réponse HTML en aperçu, sans script (5.1-b bis)",
    setup: () =>
      commande(
        "<!DOCTYPE html><html><head><title>Erreur</title><script>alert(1)</script></head><body><h1>502 Bad Gateway</h1><p>Le serveur amont ne répond pas.</p></body></html>",
        "text/html; charset=utf-8",
        502,
        "Bad Gateway",
      ),
    play: async (g: Gestes) => {
      await envoyerCommande(g);
      await g.cliquer(".received__bar .segments__item", "Aperçu");
      await g.attendre(100);
    },
  },
  // --- Lot F - Onglets et clavier (docs/plan-mvp-f-onglets-clavier.md) --------------
  "1.3-a": {
    description: "Onglets : aperçu en italique et ◐ pendant un envoi (1.3-a)",
    setup: ongletsLotF,
    play: async (g: Gestes) => {
      await ouvrirOngletsLotF(g, ["Créer un client", "Santé", "Lire une commande"]);
      await g.cliquer('[role="treeitem"]', "Lister les commandes");
      await g.attendre(150);
    },
  },
  "1.3-b": {
    description: "Trop d'onglets : le menu « +N » ouvert (1.3-b)",
    setup: () => {
      const core = ongletsLotF();
      // Une étape s'ouvre dans la page de son test : des requêtes libres remplissent la barre.
      for (const [index, name] of REQUETES_LIBRES.entries()) {
        core.workbench.requests.set(`libre-${String(index)}.yml`, newRequest(name));
      }
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirOngletsLotF(g, ["Créer un client", "Santé", ...REQUETES_LIBRES]);
      await g.cliquer('[role="treeitem"]', "Lister les commandes");
      await g.attendre(150);
      await g.cliquer(".zone__more");
      await g.attendre(100);
    },
  },
  "1.3-c": {
    description: "Ctrl+Tab : les onglets dans l'ordre d'utilisation (1.3-c)",
    setup: ongletsLotF,
    play: async (g: Gestes) => {
      await ouvrirOngletsLotF(g, ["Lire une commande", "Santé", "Changer le statut"]);
      await g.cliquer('[role="treeitem"]', "Créer un client");
      await g.touche("Tab", { code: "Tab", ctrlKey: true });
      await g.attendre(100);
    },
  },
  "1.4-j": {
    description: "Ctrl+J : réponse dessous, Ctrl+\\ : barre latérale masquée (1.4-j)",
    setup: () => {
      const core = ongletsLotF();
      core.workbench.nextSend = okOutcome();
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirOngletsLotF(g, ["Lire une commande", "Changer le statut", "Créer un client"]);
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(100);
      await g.touche("j", { code: "KeyJ", ctrlKey: true });
      await g.touche("\\", { code: "Backslash", ctrlKey: true });
      await g.attendre(100);
    },
  },
  "1.4-j-fenetre": {
    description:
      "Réponse dans sa fenêtre, qui suit la requête active : ses assertions (1.4-j ; --largeur 620)",
    setup: () => {
      const core = anomalies({ seed: false });
      const path = "commandes/creer.yml";
      const main = core.windows.windows[0];
      if (main?.layout?.root.kind === "zone") {
        const opened = tab({ kind: "request", projectId: BOUTIQUE_TESTS, path });
        main.layout.root.tabs.push(opened);
        main.layout.root.activeTab = opened.id;
      }
      const outcome = core.workbench.nextSend;
      if (!("kind" in outcome)) {
        core.workbench.results.set(path, {
          projectId: BOUTIQUE_TESTS,
          path,
          sending: false,
          outcome,
          error: null,
          receivedAt: Date.now(),
          request: null,
        });
      }
      const window = newWindow("content", [tab({ kind: "result" })]);
      window.follow = false;
      core.windows.windows.push(window);
      core.windows.label = window.label;
      return core;
    },
    play: async (g: Gestes) => {
      await g.attendre(150);
      await g.cliquer(".result__tab", "Assertions");
      await g.attendre(100);
    },
  },
  // Lot G - Démarrage et erreurs (0.3).
  "0.3-a": {
    description: "Démarrage lent : squelette de l'écran attendu (0.3-a)",
    setup: () => {
      const core = installFakeCore(boutiqueSnapshot());
      core.startup.slow = true;
      return core;
    },
  },
  "0.3-b": {
    description: "Erreur au démarrage, deux issues dont la recommandée (0.3-b)",
    setup: () => erreurLotG(versionPlusRecenteLotG()),
  },
  "0.3-b-bis": {
    description: "Fichier d'état verrouillé, essai automatique (0.3-b bis)",
    setup: () => erreurLotG(fichierVerrouilleLotG()),
  },
  "0.3-b-ter": {
    description: "Détails pour le support dépliés (0.3-b ter)",
    setup: () => erreurLotG(versionPlusRecenteLotG()),
    play: async (g: Gestes) => {
      await g.cliquer(".startup-problem__toggle");
    },
  },
  "4.1-a quater": {
    description: "Sélection multiple : Ctrl+clic sur deux requêtes, barre d'actions en bas",
    setup: boutique,
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Lister les clients", { ctrlKey: true });
      await g.cliquer('[role="treeitem"]', "Santé", { ctrlKey: true });
      await g.attendre(100);
    },
  },
} satisfies Record<string, Scenario>);

/** Lot F : référentiel « commandes/v2 », et un envoi de « Santé » en cours (◐). */
function ongletsLotF(): FakeCore {
  const core = largeur(commandes(), 320);
  core.workbench.results.set("sante.yml", {
    projectId: BOUTIQUE_TESTS,
    path: "sante.yml",
    sending: true,
    outcome: null,
    error: null,
    receivedAt: null,
    request: null,
  });
  return core;
}

/** Requêtes sans test : chacune a son onglet (1.3-b). */
const REQUETES_LIBRES = [
  "Lister les produits",
  "Lire un produit",
  "Rafraîchir le jeton",
  "Suivre un colis",
  "Lire un panier",
  "Vider un panier",
];

/** Lot F : ouvre le projet puis ces requêtes en onglets permanents (double-clic). */
async function ouvrirOngletsLotF(g: Gestes, noms: string[]): Promise<void> {
  await ouvrirProjet(g);
  for (const nom of noms) await g.doubleCliquer?.('[role="treeitem"]', nom);
}

/** Collection Postman du scénario 2.3-d. */
const POSTMAN_FILE = "/home/utilisateur/postman/boutique.postman_collection.json";

/** Projet SoapUI du scénario 2.3-e. */
const SOAPUI_FILE = "/home/utilisateur/soapui/paiements-soapui-project.xml";

/** Collection Bruno des scénarios d'import. */
const BRUNO_DIR = "/home/julien/bruno/boutique-api";

// --- Lot H - Réseau et authentification (docs/plan-mvp-h-reseau-auth.md) -----------

/** Lot H : « Créer une commande » sur « Recette fonctionnelle », comme la maquette. */
function commandeLotH(): FakeCore {
  const core = installFakeCore(boutiqueSnapshot());
  const wb = core.workbench;
  wb.envs = [
    {
      name: "Recette fonctionnelle",
      color: "orange",
      protected: false,
      variables: [
        { name: "baseUrl", value: "https://recette.boutique.dev" },
        { name: "authUrl", value: "https://auth.boutique.dev" },
        { name: "oauthClientId", value: "boutique-tests" },
      ],
      locals: ["oauth2ClientSecret"],
    },
  ];
  wb.active = "Recette fonctionnelle";
  wb.folders.add("commandes");
  wb.requests.set(
    "commandes/creer.yml",
    newRequest("Créer une commande", {
      method: "POST",
      url: "{{baseUrl}}/orders",
      headers: [
        {
          name: "Content-Type",
          value: "application/json",
          enabled: true,
          kind: "query",
          description: "",
        },
        {
          name: "Accept",
          value: "application/json",
          enabled: true,
          kind: "query",
          description: "",
        },
      ],
      body: {
        kind: "json",
        variants: [
          {
            title: "",
            content:
              '{\n  "customerId": "cus_31",\n  "items": [{ "sku": "TSH-BLU-M", "qty": 2 }],\n  "coupon": "BIENVENUE"\n}',
            form: [],
            parts: [],
            file: "",
            contentType: "",
          },
        ],
        selected: 0,
        other: "",
      },
    }),
  );
  wb.requests.set("commandes/lister.yml", newRequest("Lister les commandes"));
  return core;
}

async function ouvrirCommandeLotH(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer('[role="treeitem"]', "Créer une commande");
}

Object.assign(SCENARIOS, {
  "1.6-e": {
    description: "Préférences → Réseau et certificats : proxy et autorités du poste (1.6-e)",
    setup: () => {
      const core = commandeLotH();
      core.network.view.authorities = [{ ...certificateLotH("Entreprise Root CA"), addedAt: 1 }];
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.touche(",", { ctrlKey: true });
      await g.attendre(150);
    },
  },
  "5.1-i": {
    description: "Échec réseau : certificat non reconnu, cause et action (5.1-i)",
    setup: () => {
      const core = commandeLotH();
      core.workbench.nextSend = certificateFailureLotH();
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirCommandeLotH(g);
      await g.cliquer(".editor__tab", "Corps");
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(150);
    },
  },
  "3.3-a": {
    description: "Page des environnements : « Utiliser », « + Variable locale » en cours (3.3-a)",
    setup: () => {
      const core = commandeLotH();
      core.workbench.envs = [
        {
          name: "Local",
          color: "gray",
          protected: false,
          variables: [{ name: "baseUrl", value: "http://localhost:8080" }],
          locals: [],
        },
        {
          name: "Recette fabricant",
          color: "blue",
          protected: false,
          variables: [
            { name: "baseUrl", value: "https://rf.boutique.dev" },
            { name: "clientId", value: "cus_31" },
            { name: "devise", value: "EUR" },
          ],
          locals: ["token"],
        },
        {
          name: "Recette fonctionnelle",
          color: "orange",
          protected: false,
          variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
          locals: [],
        },
        {
          name: "Pré-production",
          color: "red",
          protected: true,
          variables: [{ name: "baseUrl", value: "https://preprod.boutique.dev" }],
          locals: [],
        },
      ];
      core.workbench.active = "Recette fonctionnelle";
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label^="Environnement de boutique-tests"]');
      await g.cliquer('[role="menuitem"]', "Gérer les environnements…");
      await g.attendre(150);
      await g.cliquer(".envs__item", "Recette fabricant");
      await g.cliquer('[aria-label="Ajouter une autre variable"]');
      await g.cliquer('[role="menuitem"]', "+ Variable locale");
      await g.attendre(150);
    },
  },
  "3.4-d": {
    description: "Environnement : variables OAuth 2, certificat client gardé au coffre (3.4-d)",
    setup: () => {
      const core = commandeLotH();
      core.workbench.envs = [
        {
          name: "Local",
          color: "gray",
          protected: false,
          variables: [{ name: "baseUrl", value: "http://localhost:8080" }],
          locals: [],
        },
        {
          name: "Recette fonctionnelle",
          color: "orange",
          protected: false,
          variables: [
            { name: "baseUrl", value: "https://recette.boutique.dev" },
            { name: "devise", value: "EUR" },
            { name: "authUrl", value: "https://auth.recette.boutique.dev" },
            { name: "oauthClientId", value: "app-boutique-tests" },
          ],
          locals: ["oauthSecret"],
        },
      ];
      core.workbench.active = "Recette fonctionnelle";
      core.uploads.certs.set(`${BOUTIQUE_TESTS}\nrecette fonctionnelle`, scoringCert());
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label^="Environnement de boutique-tests"]');
      await g.cliquer('[role="menuitem"]', "Gérer les environnements…");
      await g.attendre(150);
      await g.cliquer(".envs__item", "Recette fonctionnelle");
      await g.attendre(150);
    },
  },
  "3.4-d-import": {
    description: "Certificat client : phrase de passe du PFX choisi, refusée (3.4-d, R9)",
    setup: () => {
      const core = commandeLotH();
      core.uploads.certs.set(`${BOUTIQUE_TESTS}\nrecette fonctionnelle`, {
        domains: ["scoring.recette.partenaire.fr"],
        vault: "coffre de Windows",
      });
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label^="Environnement de boutique-tests"]');
      await g.cliquer('[role="menuitem"]', "Gérer les environnements…");
      await g.attendre(150);
      await g.cliquer(".envs__item", "Recette fonctionnelle");
      await g.attendre(150);
      await g.cliquer(".cert button", "Importer…");
      await g.attendre(100);
      await g.saisir(".cert__import input", "mauvaise");
      await g.cliquer(".cert__import button[type='submit']");
      await g.attendre(150);
    },
  },
  "3.4-a": {
    description: "Réglages du projet → Authentification : OAuth 2 et jeton (3.4-a)",
    setup: () => {
      const core = commandeLotH();
      const auth = newRequest("x").auth;
      auth.type = "oauth2";
      auth.oauth2 = {
        ...emptyOAuth2(),
        accessTokenUrl: "{{authUrl}}/oauth/token",
        clientId: "{{oauthClientId}}",
        clientSecret: "{{oauth2ClientSecret}}",
        scope: "orders:read orders:write payments:write",
        credentials: "basicAuthHeader",
        tokenPlacement: "header",
        tokenName: "Authorization",
      };
      core.network.auth.set(BOUTIQUE_TESTS, auth);
      core.network.hasClientSecret = true;
      core.network.token = {
        obtainedAt: new Date(2026, 10, 6, 11, 42).getTime(),
        expiresAt: new Date(2026, 10, 6, 12, 42).getTime(),
      };
      core.network.usage = {
        inheriting: 52,
        overrides: [
          { label: "dossier « v1-legacy »", path: "v1-legacy", type: "basic", other: "", count: 5 },
        ],
      };
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label="Plus d\'actions sur boutique-tests"]');
      await g.cliquer('[role="menuitem"]', "Réglages du projet…");
      await g.attendre(150);
    },
  },
  "3.4-a-connexion": {
    description: "Réglages du projet → OAuth 2 par connexion dans le navigateur (3.4-a)",
    setup: () => {
      const core = commandeLotH();
      const auth = newRequest("x").auth;
      auth.type = "oauth2";
      auth.oauth2 = {
        ...emptyOAuth2(),
        flow: "authorizationCode",
        authorizationUrl: "{{authUrl}}/oauth/authorize",
        accessTokenUrl: "{{authUrl}}/oauth/token",
        clientId: "{{oauthClientId}}",
        scope: "orders:read orders:write",
        tokenPlacement: "header",
        tokenName: "Authorization",
      };
      core.network.auth.set(BOUTIQUE_TESTS, auth);
      core.network.usage = { inheriting: 52, overrides: [] };
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label="Plus d\'actions sur boutique-tests"]');
      await g.cliquer('[role="menuitem"]', "Réglages du projet…");
      await g.attendre(150);
    },
  },
  "3.4-a-ntlm": {
    description: "Réglages du projet → Authentification Windows (NTLM) (3.4-a, AU3)",
    setup: () => {
      const core = commandeLotH();
      const auth = newRequest("x").auth;
      auth.type = "ntlm";
      auth.domain = "BOUTIQUE";
      auth.username = "{{compteWindows}}";
      auth.password = "{{motDePasseWindows}}";
      core.network.auth.set(BOUTIQUE_TESTS, auth);
      core.network.usage = { inheriting: 52, overrides: [] };
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label="Plus d\'actions sur boutique-tests"]');
      await g.cliquer('[role="menuitem"]', "Réglages du projet…");
      await g.attendre(150);
    },
  },
  "3.4-b": {
    description: "Authentification héritée du projet : sa carte, le jeton OAuth 2 (3.4-b)",
    setup: () => {
      const core = commandeLotH();
      core.network.token = {
        obtainedAt: Date.now() - 8 * 60_000,
        expiresAt: Date.now() + 52 * 60_000,
      };
      const request = core.workbench.requests.get("commandes/creer.yml");
      if (request) {
        request.auth = { ...request.auth, type: "inherit" };
        request.inherited.auth = {
          source: "projet « boutique-tests »",
          auth: {
            ...request.auth,
            type: "oauth2",
            oauth2: {
              ...emptyOAuth2(),
              accessTokenUrl: "{{authUrl}}/oauth/token",
              clientId: "{{oauthClientId}}",
              clientSecret: "{{oauth2ClientSecret}}",
            },
          },
        };
      }
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirCommandeLotH(g);
      await g.cliquer(".editor__tab", "Auth");
      await g.attendre(150);
    },
  },
  "3.4-g": {
    description: "Cookies gardés de l'environnement, sous les en-têtes (3.4-g)",
    setup: () => {
      const core = commandeLotH();
      const now = Date.now();
      core.network.cookies.set("Recette fonctionnelle", {
        environment: "Recette fonctionnelle",
        host: "recette.boutique.dev",
        domains: [
          {
            domain: "recette.boutique.dev",
            sending: true,
            cookies: [
              {
                name: "session",
                value: "••••••••",
                path: "/",
                expiresAt: now + 28 * 60_000,
                httpOnly: true,
                secure: true,
                receivedFrom: "POST /login",
              },
              {
                name: "csrf",
                value: "9f2c…e1",
                path: "/",
                expiresAt: null,
                httpOnly: false,
                secure: true,
                receivedFrom: "POST /login",
              },
            ],
          },
        ],
      });
      core.workbench.nextSend = okOutcome({
        response: {
          status: 201,
          statusText: "Created",
          headers: [
            ["content-type", "application/json"],
            ["set-cookie", "cart=c_71f2…; Path=/; HttpOnly"],
            ["x-request-id", "a41f…c9"],
          ],
          body: '{"id":"ord_8F2kQ"}',
          truncated: false,
          sizeBytes: 612,
          waitMs: 40,
          receiveMs: 2,
          totalMs: 42,
          timeline: {
            dnsMs: null,
            connectMs: null,
            secure: false,
            serverMs: 40,
            receiveMs: 2,
            totalMs: 42,
          },
        },
      });
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirCommandeLotH(g);
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(100);
      await g.cliquer(".editor__tab", "En-têtes");
      await g.cliquer(".received__bar .segments__item", "En-têtes");
      await g.attendre(150);
    },
  },
} satisfies Record<string, Scenario>);
// --- Lot I - Fichiers modifiés hors d'Arnod (docs/plan-mvp-i-fichiers-externes.md) ------------

/** Lot I : « commandes/v2/Créer une commande » de l'écran 4.1-e. */
function commandesLotI(): FakeCore {
  const core = largeur(commandes(), 320);
  core.workbench.requests.set(
    "commandes/v2/creer-une-commande.yml",
    newRequest("Créer une commande", {
      method: "POST",
      url: "{{baseUrl}}/orders",
      body: {
        kind: "json",
        variants: [
          {
            title: "",
            content: '{ "coupon": "BIENVENUE" }',
            form: [],
            parts: [],
            file: "",
            contentType: "",
          },
        ],
        selected: 0,
        other: "",
      },
      assertions: [
        {
          id: "statut",
          target: "status",
          operator: "equals",
          value: 200,
          origin: "manual",
          enabled: true,
        },
        {
          id: "total",
          target: "body.total",
          operator: "equals",
          value: 59.8,
          origin: "manual",
          enabled: true,
        },
      ],
    }),
  );
  return core;
}

/**
 * Lot I : brouillon commencé ici (coupon, statut 201), puis le fichier change sur le disque (en-tête
 * ajouté, vérification retirée, même statut) : l'onglet montre le conflit.
 */
async function conflitLotI(g: Gestes, core: FakeCore): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer('[role="treeitem"]', "Créer une commande");
  await g.attendre(100);
  const { useWorkbenchStore } = await import("@/stores/workbench");
  const editor = Object.values(useWorkbenchStore().editors).find((e) =>
    e.path.endsWith("creer-une-commande.yml"),
  );
  const draft = editor?.draft;
  if (!draft) throw new Error("brouillon introuvable");
  const variant = draft.body.variants[0];
  if (variant) variant.content = '{ "coupon": "NOEL26" }';
  const status = draft.assertions.find((a) => a.target === "status");
  if (status) status.value = 201;
  const disk = core.workbench.requests.get("commandes/v2/creer-une-commande.yml");
  if (disk) {
    disk.headers.push({
      name: "X-Request-Id",
      value: "{{$randomUUID}}",
      enabled: true,
      kind: "query",
      description: "",
    });
    disk.assertions = disk.assertions
      .filter((a) => a.target !== "body.total")
      .map((a) => (a.target === "status" ? { ...a, value: 201 } : a));
  }
  await core.emit("arnod://projet", {
    projectId: BOUTIQUE_TESTS,
    scope: "request",
    path: "commandes/v2/creer-une-commande.yml",
    origin: "",
    renamed: [],
    removed: [],
  } satisfies ProjectChange);
  await g.attendre(200);
}

Object.assign(SCENARIOS, {
  "4.1-e": {
    description: "Brouillon en conflit avec le disque, réglé élément par élément (4.1-e)",
    setup: commandesLotI,
    play: conflitLotI,
  },
  "4.1-e-supprime": {
    description: "Requête supprimée hors d'Arnod avec un brouillon : Restaurer ou Fermer (4.1-e)",
    setup: commandesLotI,
    play: async (g: Gestes, core: FakeCore) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer une commande");
      await g.saisir(".editor__url", "{{baseUrl}}/v2/orders");
      core.workbench.requests.delete("commandes/v2/creer-une-commande.yml");
      await core.emit("arnod://fichiers", {
        projectId: BOUTIQUE_TESTS,
        added: [],
        modified: [],
        removed: ["commandes/v2/creer-une-commande.yml"],
        renamed: [],
        tree: true,
        environments: false,
        contracts: false,
        recette: false,
      } satisfies FilesChange);
      await g.attendre(200);
    },
  },
} satisfies Record<string, Scenario>);
/** Lot G : erreur bloquante servie par le faux cœur au démarrage. */
function erreurLotG(problem: StartupProblem): FakeCore {
  const core = installFakeCore(firstRunSnapshot());
  core.startup.problem = problem;
  return core;
}

/** Liste des valeurs dynamiques proposée à la frappe de `{{$` (5.1-h). */
Object.assign(SCENARIOS, {
  "5.1-h-liste": {
    description:
      "Liste ouverte à la frappe de {{ dans le corps : variables connues, puis valeurs dynamiques (5.1-h)",
    setup: commandesLotE,
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer une commande");
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(100);
      await ouvrirVueReponse(g, "Envoyé");
      await g.cliquer(".editor__tab", "Corps");
      await g.saisir(
        ".body__content",
        '{\n  "externalRef": "{{$randomUUID}}",\n  "customerId": "cus_31",\n  "customerEmail": "{{$randomEmail}}",\n  "deliveryDate": "{{$date:+3d}}",\n  "requestedAt": "{{',
      );
      // Les variables connues viennent du cœur, 250 ms après la frappe.
      await g.attendre(400);
    },
  },
} satisfies Record<string, Scenario>);

/** Étiquettes proposées avec leur nombre à la saisie (4.9-a). */
Object.assign(SCENARIOS, {
  "4.9-a": {
    description: "Étiquette en cours de saisie : propositions du projet avec leur nombre (4.9-a)",
    setup: () => {
      const core = installFakeCore(boutiqueSnapshot());
      const wb = core.workbench;
      wb.folders.add("commandes");
      wb.requests.set(
        "commandes/creer.yml",
        newRequest("Créer une commande", {
          method: "POST",
          url: "{{baseUrl}}/orders",
          tags: ["smoke", "paiement"],
        }),
      );
      const tagged: [string, string, string[]][] = [
        ["lister", "Lister les commandes", ["non-régression", "nominal"]],
        ["lire", "Lire une commande", ["non-régression", "nominal"]],
        ["statut", "Changer le statut", ["non-régression"]],
        ["annuler", "Annuler une commande", ["non-régression", "smoke"]],
      ];
      for (const [file, name, tags] of tagged) {
        wb.requests.set(`commandes/${file}.yml`, newRequest(name, { tags }));
      }
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer une commande");
      await g.cliquer(".editor__menu");
      await g.cliquer('[role="menuitem"]', "Étiquettes…");
      await g.saisir(".editor .tag__input", "no");
      await g.attendre(150);
    },
  },
} satisfies Record<string, Scenario>);

/** « Non classés » et l'essai 3 `GET /orders/42/tracking` de son contrat déduit (2.2-b, 2.2-c). */
function essaisNonClasses(): FakeCore {
  const snapshot = boutiqueSnapshot();
  // Le projet ouvert tient lieu de « Non classés » : ses essais montrent « Requête au point ? ».
  snapshot.inboxProjectId = BOUTIQUE_TESTS;
  const core = installFakeCore(snapshot);
  const file = "contracts/api-boutique-dev.yaml";
  const op = (path: string) => ({
    key: `GET ${path}`,
    method: "GET",
    path,
    summary: null,
    tag: null,
  });
  core.contracts.files.set(file, {
    name: "api.boutique.dev",
    version: "0.0.0",
    deduced: true,
    wsdl: false,
    source: "openapi: 3.1.0\n",
    operations: [op("/products"), op("/orders"), op("/orders/42/tracking")],
  });
  const wb = core.workbench;
  wb.folders.add("api.boutique.dev");
  wb.folders.add("commandes");
  wb.requests.set("commandes/lister.yml", newRequest("Lister les commandes", { seq: 1 }));
  const essai = (n: number, path: string) =>
    wb.requests.set(
      `api.boutique.dev/essai-${String(n)}.yml`,
      newRequest(`Essai ${String(n)}`, {
        url: `https://api.boutique.dev${path}`,
        contract: { file, operation: `GET ${path}` },
      }),
    );
  essai(1, "/products");
  essai(2, "/orders");
  essai(3, "/orders/42/tracking");
  return core;
}

async function ouvrirEssai3(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer('[aria-label="Déplier le contrat api.boutique.dev"]');
  await g.cliquer(".crow__main", "/orders");
  await g.cliquer(".crow__main", "/orders/42/tracking");
  await g.attendre(150);
}

Object.assign(SCENARIOS, {
  "2.2-c": {
    description: "Essai dont le chemin ressemble à /orders/{id}/tracking : proposition (2.2-c)",
    setup: essaisNonClasses,
    play: ouvrirEssai3,
  },
  "2.2-b": {
    description: "Fenêtre « Transférer au référentiel de tests » d'un essai (2.2-b)",
    setup: essaisNonClasses,
    play: async (g: Gestes) => {
      await ouvrirEssai3(g);
      await g.cliquer(".trial-filing");
      await g.cliquer('[role="menuitem"]', "Comme test du référentiel…");
      await g.attendre(150);
    },
  },
} satisfies Record<string, Scenario>);

Object.assign(SCENARIOS, {
  "2.2-d": {
    description: "« Ranger ▾ › Dans un projet… » d'un essai de Non classés (2.2-d)",
    setup: essaisNonClasses,
    play: async (g: Gestes) => {
      await ouvrirEssai3(g);
      await g.cliquer(".trial-filing");
      await g.cliquer('[role="menuitem"]', "Dans un projet…");
      await g.attendre(150);
    },
  },
} satisfies Record<string, Scenario>);

// --- Lot J : copier et déplacer (4.1-g, 4.1-f, 3.2-c) ------------------------------

/** « API Commandes » avec deux requêtes sous POST /orders, et le test « Créer une commande ». */
function copierDeplacer(): FakeCore {
  const core = largeur(boutique(), 320);
  const file = "contracts/api-commandes.yaml";
  core.contracts.files.set(file, {
    name: "API Commandes",
    version: "2.4.0",
    source: "openapi: 3.0.3\n",
    operations: [
      { key: "GET /orders", method: "GET", path: "/orders", summary: null, tag: null },
      { key: "POST /orders", method: "POST", path: "/orders", summary: null, tag: null },
    ],
  });
  const wb = core.workbench;
  const lie = (name: string) =>
    newRequest(name, {
      method: "POST",
      url: "{{baseUrl}}/orders",
      contract: { file, operation: "POST /orders" },
    });
  wb.requests.set("API Commandes/commande-simple.yml", lie("Commande simple"));
  wb.requests.set("API Commandes/sans-coupon.yml", lie("Sans coupon"));
  wb.folders.add("commandes");
  wb.folders.add("commandes/v2");
  wb.folders.add("commandes/v2/Créer une commande");
  wb.requests.set(
    "commandes/v2/Créer une commande/creer.yml",
    // Appelle POST /orders : « Ajouter à un test » propose ce dossier et ce test (3.2-c).
    newRequest("Créer la commande", { method: "POST", url: "{{baseUrl}}/orders", seq: 1 }),
  );
  wb.requests.set(
    "commandes/v2/Créer une commande/relire.yml",
    newRequest("Relire la commande", { seq: 2 }),
  );
  return core;
}

async function ouvrirCommandes(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.attendre(200);
  await g.cliquer('[aria-label="Déplier le contrat API Commandes"]');
  await g.attendre(200);
  await g.cliquer(".crow__main", "/orders");
  await g.cliquer('[aria-label="Déplier POST /orders"]');
  await g.attendre(150);
}

Object.assign(SCENARIOS, {
  "4.1-g": {
    description: "Dialogue « Copier ou déplacer » d'une requête liée, vers une étape d'un test",
    setup: copierDeplacer,
    play: async (g: Gestes) => {
      await ouvrirCommandes(g);
      await g.cliquer('button[aria-label="Actions pour Sans coupon"]');
      await g.cliquer('[role="menuitem"]', "Copier ou déplacer…");
      await g.saisir(".copy-move__search", "créer");
      await g.attendre(150);
    },
  },
  "3.2-c": {
    description: "« Ajouter à un test ▸ » du menu ⋯ d'un endpoint, dans la barre latérale (3.2-c)",
    setup: copierDeplacer,
    play: async (g: Gestes) => {
      await ouvrirCommandes(g);
      await g.cliquer('button[aria-label="Actions pour Commande simple"]');
      await g.cliquer('[role="menuitem"]', "Ajouter à un test");
      await g.attendre(150);
    },
  },
  "3.2-c nouveau test": {
    description: "« Ajouter à un test ▸ Nouveau test… » : nom et dossier proposés (3.2-c)",
    setup: copierDeplacer,
    play: async (g: Gestes) => {
      await ouvrirCommandes(g);
      await g.cliquer('button[aria-label="Actions pour Commande simple"]');
      await g.cliquer('[role="menuitem"]', "Ajouter à un test");
      await g.cliquer('[role="menuitem"][data-level="1"]', "Nouveau test…");
      await g.attendre(200);
    },
  },
  "3.2-c autre test": {
    description: "« Ajouter à un test ▸ Autre test… » : recherche parmi tous les tests (3.2-c)",
    setup: () => {
      const core = copierDeplacer();
      for (const [folder, name] of [
        ["clients", "Créer un client"],
        ["clients", "Modifier un client"],
        ["clients", "Supprimer un client"],
        ["paiements", "Payer par carte"],
        ["paiements", "Payer en deux fois"],
        ["paiements", "Rembourser"],
        ["stock", "Réserver un article"],
        ["stock", "Libérer un article"],
      ] as const) {
        core.workbench.folders.add(folder);
        core.workbench.folders.add(`${folder}/${name}`);
        core.workbench.requests.set(`${folder}/${name}/etape.yml`, newRequest(name, { seq: 1 }));
      }
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirCommandes(g);
      await g.cliquer('button[aria-label="Actions pour Commande simple"]');
      await g.cliquer('[role="menuitem"]', "Ajouter à un test");
      await g.cliquer('[role="menuitem"][data-level="1"]', "Autre test…");
      await g.attendre(200);
    },
  },
} satisfies Record<string, Scenario>);

// --- Lot L allégé : mises à jour (1.6-g) -------------------------------------------

Object.assign(SCENARIOS, {
  "1.6-g": {
    description: "Préférences → Mises à jour : une version plus récente trouvée",
    setup: () => {
      const core = boutique();
      core.updates.view.prefs.lastCheck = Date.now();
      core.updates.view.checked = true;
      core.updates.view.latest = {
        version: "0.10.0",
        prerelease: false,
        highlights: [
          "Valeurs dynamiques dans l'adresse, les en-têtes et le corps",
          "Filtre de l'arborescence",
          "4 corrections, dont les cookies d'un environnement protégé",
        ],
        url: "https://github.com/juliencorre/Arnod/releases/tag/v0.10.0",
        published: "2026-11-14",
      };
      return core;
    },
    play: async (g: Gestes) => {
      await g.touche(",", { ctrlKey: true });
      await g.cliquer(".preferences__section", "Mises à jour");
      await g.attendre(150);
    },
  },
} satisfies Record<string, Scenario>);

// --- Lot K : vocabulaire et finitions (4.2-c, 5.1-c, 1.2-a ter) -------------------------

/** « Créer une commande » envoyée sur une nouvelle connexion HTTPS. */
function chronologie(): FakeCore {
  const core = commande('{"id":"ord_8F2kQ","status":"pending"}', "application/json");
  const sent = core.workbench.nextSend;
  if ("response" in sent) {
    sent.response.timeline = {
      dnsMs: 2,
      connectMs: 23,
      secure: true,
      serverMs: 16,
      receiveMs: 1,
      totalMs: 42,
    };
  }
  return core;
}

/** Envoi retenu par le cœur : la connexion est faite, le serveur n'a pas encore répondu (5.1-a). */
function envoiEnCours(): FakeCore {
  const core = chronologie();
  core.holdNext("request_send");
  const progress = { connecting: true, dnsMs: 2, connectMs: 23, firstByteMs: null, secure: true };
  const diffuser = () =>
    void core.emit("arnod://envoi", {
      projectId: BOUTIQUE_TESTS,
      path: "Commandes/creer.yml",
      progress,
    });
  // Le cœur diffuse l'avancement pendant l'envoi : ici, jusqu'à la capture.
  setInterval(diffuser, 100);
  return core;
}

/** Quatre envois gardés de « Créer une commande » (5.1-c bis). */
function historiqueCommande(): FakeCore {
  const core = commande('{"id":"ord_8F2kQ","status":"pending"}', "application/json");
  const minute = 60_000;
  const envoi = (
    rang: number,
    avant: number,
    status: number,
    statusText: string,
    totalMs: number,
    extra: Partial<HistoryEntry> = {},
  ): HistoryEntry => ({
    id: `envoi-passe-${String(rang)}`,
    at: Date.now() - avant * minute,
    environment: "Recette fonctionnelle",
    status,
    statusText,
    totalMs,
    sizeBytes: 412,
    passed: status === 201,
    assertions: [],
    headers: [["Content-Type", "application/json"]],
    body: '{"id":"ord_8F2kQ","status":"pending"}',
    truncated: false,
    sent: null,
    ...extra,
  });
  core.interface.history.set(`${BOUTIQUE_TESTS}|Commandes/creer.yml`, [
    envoi(4, 2, 201, "Created", 42),
    envoi(3, 9, 201, "Created", 39, {
      headers: [
        ["Content-Type", "application/json"],
        ["Location", "/orders/ord_8F2kP"],
      ],
    }),
    envoi(2, 14, 400, "Bad Request", 18, { body: '{"error":"items est vide"}' }),
    envoi(1, 60 * 26, 201, "Created", 51),
  ]);
  return core;
}

Object.assign(SCENARIOS, {
  "5.1-a": {
    description: "Envoi en cours : l'avancement dans « Réponse », « Annuler » (5.1-a)",
    setup: envoiEnCours,
    play: async (g: Gestes) => {
      await envoyerCommande(g);
      await g.attendre(700);
    },
  },
  "5.1-c-bis": {
    description: "Historique des envois, le plus récent ouvert sur ses différences (5.1-c bis)",
    setup: historiqueCommande,
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer une commande");
      await ouvrirVueReponse(g, "Historique");
      await g.attendre(350);
    },
  },
  "5.1-c": {
    description: "Onglet Chronologie : DNS, connexion et TLS, attente du serveur, réception",
    setup: chronologie,
    play: async (g: Gestes) => {
      await envoyerCommande(g);
      await ouvrirVueReponse(g, "Chronologie");
      await g.attendre(100);
    },
  },
  "4.2-c": {
    description: "Jeton saisi en clair dans Auth : proposé en variable locale",
    setup: () => commande("{}", "application/json"),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer une commande");
      await g.cliquer(".editor__tab", "Auth");
      await g.saisir(".auth select", "bearer");
      await g.saisir('.auth input[type="text"]', "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOi");
      await g.attendre(400);
    },
  },
  "1.2-a ter": {
    description: "Menu « + » du projet : Nouveau test (Ctrl+N), Requête libre, Nouveau dossier",
    setup: boutique,
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label="Ajouter au projet boutique-tests"]');
      await g.attendre(100);
    },
  },
} satisfies Record<string, Scenario>);

// --- Lot L : mises à jour installées par Arnod (1.6-g) ------------------------------

/** « boutique » avec Arnod 0.10.0 trouvée, installable. */
function versionInstallable(): FakeCore {
  const core = boutique();
  core.updates.view.prefs.lastCheck = Date.now();
  core.updates.view.checked = true;
  core.updates.view.installable = true;
  core.updates.installable = true;
  core.updates.view.latest = {
    version: "0.10.0",
    prerelease: false,
    highlights: [
      "Valeurs dynamiques dans l'adresse, les en-têtes et le corps",
      "Filtre de l'arborescence",
      "4 corrections, dont les cookies d'un environnement protégé",
    ],
    url: "https://github.com/juliencorre/Arnod/releases/tag/v0.10.0",
    published: "2026-11-14",
  };
  return core;
}

Object.assign(SCENARIOS, {
  "1.6-g installer": {
    description: "Mises à jour : version installable, « Installer » et « Notes de version »",
    setup: versionInstallable,
    play: async (g: Gestes) => {
      await g.touche(",", { ctrlKey: true });
      await g.cliquer(".preferences__section", "Mises à jour");
      await g.attendre(150);
    },
  },
  "1.6-g telechargement": {
    description: "Mises à jour : téléchargement en cours, progression et « Annuler »",
    setup: () => {
      const core = versionInstallable();
      core.updates.downloadOutcome = "pending";
      return core;
    },
    play: async (g: Gestes) => {
      await g.touche(",", { ctrlKey: true });
      await g.cliquer(".preferences__section", "Mises à jour");
      await g.cliquer(".updates__card button", "Installer");
      await g.attendre(150);
    },
  },
  "1.6-g prete": {
    description:
      "Mises à jour : version prête, « Redémarrer maintenant » ou « Au prochain lancement »",
    setup: versionInstallable,
    play: async (g: Gestes) => {
      await g.touche(",", { ctrlKey: true });
      await g.cliquer(".preferences__section", "Mises à jour");
      await g.cliquer(".updates__card button", "Installer");
      await g.attendre(150);
    },
  },
} satisfies Record<string, Scenario>);

// --- Étude des parcours, lot T1 : arborescence et vue des dossiers ----------------------------
// (4.1-a, 4.1-a bis, 4.1-b, 4.7-c, 5.2-d)

/** « commandes/v2 » de la maquette : quatre requêtes, deux sous-dossiers, Avant / Après. */
function dossierV2(): FakeCore {
  const core = largeur(installFakeCore(boutiqueSnapshot()), 320);
  const wb = core.workbench;
  const at = Date.now() - 5 * 60_000;
  for (const folder of [
    "catalogue",
    "commandes",
    "commandes/v2",
    "commandes/v2/cas-erreurs",
    "commandes/v2/paiements",
    "commandes/v2/paiements/cas-erreurs",
    "commandes/v1-legacy",
    "clients",
  ])
    wb.folders.add(folder);
  wb.folderSeq.set("commandes/v2/cas-erreurs", 5);
  wb.folderSeq.set("commandes/v2/paiements", 6);
  wb.folderTags.set("commandes/v2", ["non-régression"]);
  const requests: [string, string, "GET" | "POST" | "PATCH" | "DELETE", boolean][] = [
    ["lister", "Lister les commandes", "GET", true],
    ["creer", "Créer une commande", "POST", false],
    ["lire", "Lire une commande", "GET", true],
    ["changer", "Changer le statut", "PATCH", true],
  ];
  requests.forEach(([file, name, method, passed], index) => {
    const path = `commandes/v2/${file}.yml`;
    wb.requests.set(path, newRequest(name, { method, seq: index + 1 }));
    wb.statuses[path] = { passed, at };
  });
  for (const [path, name] of [
    ["commandes/v2/cas-erreurs/carte.yml", "Carte refusée"],
    ["commandes/v2/paiements/creer.yml", "Créer un paiement"],
    ["commandes/v2/paiements/lire.yml", "Lire un paiement"],
    ["commandes/v2/paiements/cas-erreurs/montant.yml", "Montant négatif"],
    ["commandes/v1-legacy/lister.yml", "Lister (v1)"],
    ["catalogue/produits.yml", "Lister les produits"],
    ["clients/lister.yml", "Lister les clients"],
  ] as const) {
    wb.requests.set(path, newRequest(name));
    wb.statuses[path] = { passed: true, at };
  }
  // Avant / Après (4.7-c) : trois phases utilisées, « Après chaque test » encore vide.
  const hook = (file: string, name: string, method: "POST" | "DELETE"): string => {
    wb.requests.set(`commandes/v2/${file}`, newRequest(name, { method }));
    return file;
  };
  wb.hooks.set("commandes/v2", {
    beforeAll: [
      {
        id: "h1",
        name: "",
        kind: "request",
        file: hook("client-test.yml", "Créer un client de test", "POST"),
      },
    ],
    beforeEach: [
      {
        id: "h2",
        name: "",
        kind: "request",
        file: hook("panier.yml", "Vider le panier", "DELETE"),
      },
    ],
    afterEach: [],
    afterAll: [
      {
        id: "h3",
        name: "",
        kind: "request",
        file: hook("supprimer-client.yml", "Supprimer le client de test", "DELETE"),
      },
    ],
  });
  return core;
}

async function ouvrirV2(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer('[role="treeitem"][data-path="commandes/v2"]');
  await g.attendre(150);
}

Object.assign(SCENARIOS, {
  "4.1-a": {
    description: "Menu ⋯ d'un dossier : « Nouveau ▸ » ouvert, sept entrées (4.1-a)",
    setup: dossierV2,
    play: async (g: Gestes) => {
      await ouvrirV2(g);
      await g.cliquer('.row:has([data-path="commandes/v2/paiements"]) .row__more');
      await g.attendre(50);
      await g.touche("ArrowRight", { selecteur: '[role="menu"] [data-level="0"]' });
      await g.attendre(100);
    },
  },
  "4.1-a bis": {
    description: "Vue d'un dossier : en-tête commun, onglets, « Filtrer ▾ » (4.1-a bis)",
    setup: dossierV2,
    play: ouvrirV2,
  },
  "4.1-b nommer": {
    description: "Nouveau test nommé sur place dans l'arbre, Entrée ouvre l'étape 1 (4.1-b)",
    setup: dossierV2,
    play: async (g: Gestes) => {
      await ouvrirV2(g);
      await g.cliquer('.row:has([data-path="commandes/v2/paiements"]) .row__tool[aria-haspopup]');
      await g.cliquer('[role="menuitem"]', "Nouveau test");
      await g.attendre(150);
    },
  },
  "4.7-c": {
    description: "Onglet « Avant / Après » d'un dossier, nature d'une phase vide (4.7-c)",
    setup: dossierV2,
    play: async (g: Gestes) => {
      await ouvrirV2(g);
      await g.cliquer(".folder__view", "Avant / Après");
      await g.cliquer(".hooks__new", "+ Après chaque test");
      await g.attendre(100);
    },
  },
  "5.2-d": {
    description: "Vue d'un dossier, ▶ sur la ligne d'un test au survol (5.2-d)",
    setup: dossierV2,
    play: ouvrirV2,
  },
} satisfies Record<string, Scenario>);

/** « v2 » et ses propriétés, dont on fait un template (4.8). */
function dossierAvecProprietes(): FakeCore {
  const core = dossierV2();
  core.workbench.folderVars.set("commandes/v2", [
    ["montant", "129.90"],
    ["devise", "EUR"],
  ]);
  return core;
}

async function ouvrirCreationTemplate(g: Gestes): Promise<void> {
  await ouvrirV2(g);
  await g.cliquer('.folder [aria-label="Actions du dossier v2"]');
  await g.cliquer('[role="menuitem"]', "Créer un template de ce dossier");
  await g.attendre(150);
}

async function creerTemplate(g: Gestes): Promise<void> {
  await ouvrirCreationTemplate(g);
  await g.cliquer(".tpl button", "Créer le template");
  await g.attendre(200);
}

Object.assign(SCENARIOS, {
  "4.8-a": {
    description: "Propriétés d'un dossier, avec leur origine (4.8-a)",
    setup: dossierAvecProprietes,
    play: async (g: Gestes) => {
      await ouvrirV2(g);
      await g.cliquer(".folder__view", "Propriétés");
      await g.attendre(100);
    },
  },
  "4.8-b": {
    description: "Créer un template d'un dossier : paramètres détectés (4.8-b)",
    setup: dossierAvecProprietes,
    play: ouvrirCreationTemplate,
  },
  "4.8-c": {
    description: "Un template : paramètres, contenu, utilisations (4.8-c)",
    setup: dossierAvecProprietes,
    play: creerTemplate,
  },
  "4.8-d": {
    description: "Une utilisation : valeurs des paramètres et leur origine (4.8-d)",
    setup: dossierAvecProprietes,
    play: async (g: Gestes) => {
      await creerTemplate(g);
      await g.cliquer('[role="treeitem"][data-path="commandes/v2"]');
      await g.attendre(150);
    },
  },
} satisfies Record<string, Scenario>);

/** « Lister les commandes » et son tableau de 11 cas (4.7-a). */
function onzeCas(): FakeCore {
  const core = boutique();
  const wb = core.workbench;
  wb.folders.add("v2");
  wb.folders.add("v2/paiements");
  wb.requests.set(
    "v2/lister.yml",
    newRequest("Lister les commandes", {
      url: "{{baseUrl}}/orders?status={{statut}}&limit={{limite}}",
      data: { file: "données/lister-les-commandes.csv", editable: true },
      assertions: [
        {
          id: "a0",
          target: "status",
          operator: "equals",
          value: 200,
          origin: "manual",
          enabled: true,
        },
      ],
    }),
  );
  const cas = [
    ["pending", "10", "200"],
    ["paid", "10", "200"],
    ["shipped", "10", "200"],
    ["cancelled", "10", "200"],
    ["pending", "1", "200"],
    ["pending", "100", "200"],
    ["pending", "0", "400"],
    ["pending", "101", "400"],
    ["inconnu", "10", "400"],
    ["paid", "50", "200"],
    ["shipped", "100", "200"],
  ];
  wb.datasets.set("v2/lister.yml", {
    columns: ["statut", "limite", "statutAttendu"],
    rows: cas,
  });
  return core;
}

/** Étude des parcours (4.7-a) : onglet « Données » choisi, le cas choisi dans la zone du résultat. */
async function ouvrirDonnees(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer('[role="treeitem"]', "Lister les commandes");
  await g.cliquer(".editor__more");
  await g.cliquer('[role="menuitem"]', "Données");
  await g.attendre(200);
  await g.cliquer('[aria-label="Choisir le cas 4"]');
  await g.cliquer('[aria-label="Choisir le cas 4"]');
  await g.attendre(200);
}

Object.assign(SCENARIOS, {
  "4.7-a": {
    description:
      "Onglet « Données » : tableau de 11 cas, le cas 4 dans la zone du résultat (4.7-a)",
    setup: onzeCas,
    play: ouvrirDonnees,
  },
  "4.7-a-ter": {
    description: "Un CSV déposé sur « Données » (4.7-a ter)",
    setup: onzeCas,
    play: async (g: Gestes) => {
      await ouvrirDonnees(g);
      await fichierSur(g, ".data", "statuts.csv");
    },
  },
} satisfies Record<string, Scenario>);

// --- Lot T2 (étude des parcours) : run d'un dossier (5.2-f) ---------------------------------

/** Échec d'assertion d'une ligne de run. */
function echec(id: string, target: string, message: string) {
  return { id, target, passed: false, message, actual: null, ignored: false };
}

/** « commandes/v2 » de la maquette : trois échecs, la dernière exécution de la ligne choisie. */
function runCommandesV2(): FakeCore {
  const core = installFakeCore(boutiqueSnapshot());
  const wb = core.workbench;
  wb.now = Date.now() - 2 * 60_000;
  wb.envs = [
    {
      name: "Recette fonctionnelle",
      color: "orange",
      protected: false,
      variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
      locals: [],
    },
  ];
  wb.active = "Recette fonctionnelle";
  const v2 = "commandes/v2";
  const tests: [string, [string, string, string][]][] = [
    [
      "Lister les commandes",
      [
        ["GET", "lister.yml", "Lister les commandes"],
        ["GET", "par-client.yml", "Lister par client"],
        ["GET", "annulees.yml", "Lister les commandes annulées"],
      ],
    ],
    [
      "Créer une commande",
      [
        ["POST", "creer.yml", "Créer une commande"],
        ["GET", "lire.yml", "Lire la commande"],
      ],
    ],
    [
      "Changer le statut",
      [
        ["POST", "creer.yml", "Créer une commande"],
        ["PATCH", "statut.yml", "Changer le statut"],
      ],
    ],
    ["Lire une commande", [["GET", "lire.yml", "Lire une commande"]]],
  ];
  wb.folders.add("commandes");
  wb.folders.add(v2);
  for (const [test, steps] of tests) {
    wb.folders.add(`${v2}/${test}`);
    steps.forEach(([method, file, name], index) => {
      wb.requests.set(
        `${v2}/${test}/${file}`,
        newRequest(name, {
          method: method as "GET",
          url: `{{baseUrl}}/orders/${file.replace(".yml", "")}`,
          seq: index + 1,
        }),
      );
    });
  }
  const annulees = `${v2}/Lister les commandes/annulees.yml`;
  const creer = `${v2}/Créer une commande/creer.yml`;
  const statut = `${v2}/Changer le statut/statut.yml`;
  for (const path of [annulees, creer, statut]) wb.runStatus.set(path, "failed");
  wb.runCodes.set(creer, 201);
  wb.runCodes.set(statut, 409);
  wb.runCodes.set(annulees, 200);
  wb.runChecks.set(creer, [echec("l", "headers.Location", "en-tête absent de la réponse")]);
  wb.runChecks.set(statut, [echec("s", "status", "attendu 200, reçu 409")]);
  wb.runChecks.set(annulees, [
    echec("a", "body.items[0].status", 'attendu "cancelled", reçu "canceled"'),
  ]);
  wb.runBodies.set(
    annulees,
    '{\n  "items": [\n    {\n      "id": "ord_7Q2M",\n      "status": "canceled",\n      "total": 59.8\n    }\n  ],\n  "count": 1\n}',
  );
  return core;
}

Object.assign(SCENARIOS, {
  "5.2-f": {
    description: "Run de commandes/v2 : 3 en échec sur 8, la ligne choisie à droite (5.2-f)",
    setup: runCommandesV2,
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "commandes");
      await g.cliquer(".folder__name", "v2");
      await g.cliquer(".folder button", "Exécuter le dossier");
      await g.attendre(200);
      await g.cliquer(".run__name", "Lister les commandes annulées");
      await g.attendre(200);
    },
  },
} satisfies Record<string, Scenario>);

// --- Lot N - Barre latérale et palette (1.2-a, 1.5-a ; étude des parcours, X10, O13) -----

Object.assign(SCENARIOS, {
  "1.5-a": {
    description: "Palette ouverte par « Rechercher… » : portée Tab, résultats surlignés (1.5-a)",
    setup: () => largeur(commandes(), 320),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Changer le statut");
      await g.cliquer(".sidebar__search");
      await g.saisir(".palette__input", "comm");
      await g.attendre(300);
    },
  },
  "1.5-a commandes": {
    description: "Palette : « > » liste les commandes de l'onglet et du projet (1.5-a, O13)",
    setup: () => largeur(commandes(), 320),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "v2");
      await g.touche("k", { code: "KeyK", ctrlKey: true });
      await g.saisir(".palette__input", ">");
      await g.attendre(100);
    },
  },
} satisfies Record<string, Scenario>);

// --- Lot C+Y - Contrats et synchronisation (3.1-e, 3.1-g, 7.1-b, 7.1-c, 7.1-e) -------------

/**
 * « API Commandes » dont chaque opération a sa requête, sur « Recette fonctionnelle » (3.1-e), jouée
 * il y a `minutes`.
 */
function contratCommandesComplet(minutes = 12): FakeCore {
  const core = commandes();
  ajouterContratCommandes(core);
  const wb = core.workbench;
  wb.now = Date.now() - minutes * 60_000;
  wb.envs = [
    {
      name: "Recette fonctionnelle",
      color: "orange",
      protected: false,
      variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
      locals: [],
    },
  ];
  wb.active = "Recette fonctionnelle";
  const file = "contracts/commandes.yaml";
  const lie = (name: string, method: "GET" | "PATCH", url: string, operation: string) =>
    newRequest(name, { method, url, contract: { file, operation } });
  const parametre = (name: string, value: string) => ({
    name,
    value,
    enabled: true,
    kind: "query" as const,
    description: "",
  });
  wb.requests.set("API Commandes/produits.yml", {
    ...lie("Lister les produits", "GET", "{{baseUrl}}/products", "GET /products"),
    params: [parametre("limit", "20"), parametre("category", "textile")],
  });
  wb.runBodies.set(
    "API Commandes/produits.yml",
    JSON.stringify({
      items: [
        { id: "prd_12", sku: "TSH-BLU-M", price: 29.9 },
        { id: "prd_13", sku: "TSH-BLU-L", price: 29.9 },
        { id: "prd_27", sku: "MUG-NOIR", price: 12.5 },
      ],
      total: 42,
    }),
  );
  wb.requests.set(
    "API Commandes/produit.yml",
    lie("Lire un produit", "GET", "{{baseUrl}}/products/{{id}}", "GET /products/{id}"),
  );
  wb.requests.set(
    "API Commandes/statut.yml",
    lie(
      "Changer le statut",
      "PATCH",
      "{{baseUrl}}/orders/{{id}}/status",
      "PATCH /orders/{id}/status",
    ),
  );
  return largeur(core, 320);
}

async function ouvrirContratCommandes(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer('[aria-label="Déplier le contrat API Commandes"]');
  await g.cliquer(".contract-row__main", "API Commandes");
  await g.attendre(100);
}

/** Commande du « ⋯ » de la page d'un contrat (3.1-e ter). */
async function actionContrat(g: Gestes, action: string): Promise<void> {
  await g.cliquer(".contract-bar .page-bar__more");
  await g.cliquer('[role="menuitem"]', action);
}

/** Projet relié à son dépôt, avec ce qui arrive des collègues et mes modifications (7.1). */
function equipe(incoming: number, outgoing: number): FakeCore {
  const core = largeur(commandes(), 320);
  const arrive = [
    elementPartage(
      "commandes/v2/creer.yml",
      "Paiement en 4 fois",
      "assertion body.installments modifiée",
      "Marc",
    ),
    elementPartage("commandes/v2/lire.yml", "Lire une commande", "nouvelle assertion", "Sophie"),
    elementPartage("commandes/v2/lister.yml", "Lister les commandes", "adresse modifiée", "Marc"),
  ].slice(0, incoming);
  const part = [
    elementPartage("commandes/v2/changer.yml", "Changer le statut", "2 assertions modifiées"),
    elementPartage("commandes/v2/annuler.yml", "Annuler une commande", "nouvelle requête"),
    {
      ...elementPartage("environments/recette.yml", "Recette fonctionnelle", "variable clientId"),
      kind: "environment" as const,
    },
  ].slice(0, outgoing);
  core.sync.views.set(BOUTIQUE_TESTS, projetRelie(BOUTIQUE_TESTS, arrive, part));
  return core;
}

Object.assign(SCENARIOS, {
  "3.1-e": {
    description: "Page du contrat « API Commandes » : ses endpoints, l'un montré en entier (3.1-e)",
    setup: contratCommandesComplet,
    play: async (g: Gestes) => {
      await ouvrirContratCommandes(g);
      await g.cliquer(".contract-bar__run");
      await g.attendre(200);
    },
  },
  "3.1-e-bis": {
    description: "Page du contrat : opérations sans requête, « Créer » (3.1-e bis)",
    setup: () => {
      const core = contratCommandesComplet();
      const wb = core.workbench;
      wb.requests.delete("API Commandes/produit.yml");
      wb.requests.delete("API Commandes/statut.yml");
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirContratCommandes(g);
      await g.touche("End", { selecteur: '.endpoint__row[tabindex="0"]' });
      await g.attendre(100);
    },
  },
  "3.1-e-ter": {
    description: "Page du contrat : ce que range « ⋯ » (3.1-e ter)",
    setup: contratCommandesComplet,
    play: async (g: Gestes) => {
      await ouvrirContratCommandes(g);
      await g.cliquer(".contract-bar__run");
      await g.attendre(200);
      await g.cliquer(".contract-bar .page-bar__more");
    },
  },
  "3.1-e-quater": {
    description: "Page du contrat : sa source, modifiée (3.1-e quater)",
    setup: contratCommandesComplet,
    play: async (g: Gestes) => {
      await ouvrirContratCommandes(g);
      await actionContrat(g, "Source");
      await g.saisir(".source__editor", COMMANDES_SOURCE.replace("limit", "page"));
      await g.attendre(100);
    },
  },
  "3.1-g": {
    description: "Exécution du contrat dans sa page : deux échecs, le premier montré (3.1-g)",
    setup: () => {
      const core = contratCommandesComplet(1);
      const wb = core.workbench;
      const creer = "API Commandes/creer.yml";
      const statut = "API Commandes/statut.yml";
      for (const path of [creer, statut]) wb.runStatus.set(path, "failed");
      wb.runCodes.set(creer, 201);
      wb.runCodes.set(statut, 409);
      wb.runChecks.set(creer, [
        echec("contrat", "contrat", "body.coupon : champ non prévu par le contrat"),
      ]);
      wb.runChecks.set(statut, [
        echec("contrat", "contrat", "statut 409 non prévu par le contrat (prévus : 200)"),
      ]);
      wb.runBodies.set(
        creer,
        JSON.stringify({
          id: "ord_1042",
          customerId: "cus_31",
          status: "pending",
          items: [{ sku: "TSH-BLU-M", qty: 2 }],
          coupon: "BIENVENUE",
          total: 59.8,
        }),
      );
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirContratCommandes(g);
      await g.cliquer(".contract-bar__run");
      await g.attendre(200);
    },
  },
  "7.1-b": {
    description: "Panneau « Synchronisation » : 3 à récupérer, 3 modifications (7.1-b)",
    setup: () => equipe(3, 3),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".statusbar__sync");
      await g.attendre(100);
    },
  },
  "7.1-c": {
    description: "Conflit d'équipe : rien de précoché, « Valider et envoyer » (7.1-c)",
    setup: () => {
      const core = equipe(1, 2);
      core.sync.conflicts.set(BOUTIQUE_TESTS, [
        {
          item: {
            ...elementPartage("commandes/v2/creer.yml", "Paiement en 4 fois", ""),
            place: "paiements / plusieurs-fois",
          },
          author: "Marc",
          at: Date.now() - 2 * 3_600_000,
          elements: [
            {
              key: "assertions:body.installments#0",
              label: "body.installments",
              ours: "égal à 4",
              theirs: "entre 2 et 4",
              both: true,
            },
            {
              key: "assertions:responseTime#0",
              label: "responseTime",
              ours: "inférieur à 500 ms",
              theirs: "inférieur à 800 ms",
              both: true,
            },
          ],
          merged: [{ label: "Corps de la requête", theirs: true }],
          ours: "info: {}",
          theirs: "info: {}",
        },
      ]);
      return core;
    },
    play: async (g: Gestes) => {
      // « Récupérer puis envoyer » : le conflit arrête l'envoi, qui attend la résolution.
      await ouvrirProjet(g);
      await g.cliquer(".statusbar__sync");
      await g.attendre(100);
      await g.cliquer("dialog[open] button", "Récupérer puis envoyer");
      await g.attendre(100);
      await g.cliquer('dialog[open] input[type="radio"]');
      await g.attendre(50);
    },
  },
  "7.1-e": {
    description: "Secrets manquants après une récupération en un clic (7.1-e)",
    setup: () => {
      const core = equipe(1, 0);
      core.workbench.envs = [
        {
          name: "Recette fonctionnelle",
          color: "orange",
          protected: false,
          variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
          locals: ["token", "cardKey"],
        },
        {
          name: "Pré-production",
          color: "violet",
          protected: true,
          variables: [{ name: "baseUrl", value: "https://preprod.boutique.dev" }],
          locals: ["token"],
        },
      ];
      core.workbench.active = "Recette fonctionnelle";
      core.sync.missing = [
        { environment: "Recette fonctionnelle", names: ["token", "cardKey"] },
        { environment: "Pré-production", names: ["token"] },
      ];
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer un client");
      await g.cliquer(".statusbar__sync");
      await g.attendre(200);
    },
  },
} satisfies Record<string, Scenario>);

// --- V3, lot B : envoi de fichiers (docs/plan-v3.md) ---------------------------

/** « Joindre une facture » : formulaire multipart avec un PDF du projet, envoyé (4.5-b). */
function factureMultipart(): FakeCore {
  const core = installFakeCore(boutiqueSnapshot());
  const wb = core.workbench;
  const part = (name: string, value: string, file: boolean) => ({
    name,
    value,
    file,
    contentType: "",
    enabled: true,
    description: "",
  });
  wb.requests.set(
    "facture.yml",
    newRequest("Joindre une facture", {
      method: "POST",
      url: "{{baseUrl}}/orders/{{orderId}}/invoice",
      body: {
        kind: "multipart",
        variants: [
          {
            title: "",
            content: "",
            form: [],
            parts: [
              part("orderId", "{{orderId}}", false),
              part("facture", "fichiers/facture-test.pdf", true),
              part("commentaire", "Facture de test, 2 lignes", false),
            ],
            file: "",
            contentType: "",
          },
        ],
        selected: 0,
        other: "",
      },
    }),
  );
  wb.envs[0]?.variables.push({ name: "orderId", value: "ord_8F2kQ" });
  const boundary = "------arnod7f3a";
  wb.nextSend = okOutcome({
    response: {
      status: 201,
      statusText: "Created",
      headers: [["content-type", "application/json"]],
      body: '{"invoice":"inv_42","pages":2}',
      truncated: false,
      sizeBytes: 148,
      waitMs: 116,
      receiveMs: 4,
      totalMs: 120,
      timeline: {
        dnsMs: null,
        connectMs: null,
        secure: false,
        serverMs: 116,
        receiveMs: 4,
        totalMs: 120,
      },
    },
    sent: {
      environment: "Local",
      method: "POST",
      url: "http://localhost:8080/orders/ord_8F2kQ/invoice",
      headers: [["Content-Type", "multipart/form-data; boundary=----arnod7f3a"]],
      body: `${boundary}\r\nContent-Disposition: form-data; name="orderId"\r\n\r\nord_8F2kQ\r\n${boundary}\r\nContent-Disposition: form-data; name="facture"; filename="facture-test.pdf"\r\nContent-Type: application/pdf\r\n\r\n[84 Ko]\r\n${boundary}\r\nContent-Disposition: form-data; name="commentaire"\r\n\r\nFacture de test, 2 lignes\r\n${boundary}--\r\n`,
      drawn: [],
      used: [
        { name: "baseUrl", value: "http://localhost:8080", source: "environment" },
        { name: "orderId", value: "ord_8F2kQ", source: "environment" },
      ],
      extracted: [],
      oauth2: null,
    },
  });
  return core;
}

Object.assign(SCENARIOS, {
  "4.5-b": {
    description: "Formulaire multipart avec un fichier du projet, envoyé ; « Envoyé » (4.5-b)",
    setup: factureMultipart,
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Joindre une facture");
      await g.cliquer(".editor__tab", "Corps");
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(150);
      await ouvrirVueReponse(g, "Envoyé");
      await g.attendre(100);
    },
  },
} satisfies Record<string, Scenario>);

// --- V3, lot A : GraphQL (docs/plan-v3.md) -------------------------------------

/** « Lire une commande (GraphQL) » : requête, variables, schéma lu, réponse reçue (4.5-a). */
function commandeGraphql(): FakeCore {
  const core = installFakeCore(boutiqueSnapshot());
  const wb = core.workbench;
  wb.requests.set(
    "lire-commande.yml",
    graphqlRequest("Lire une commande (GraphQL)", {
      graphql: {
        query:
          "query Commande($id: ID!) {\n  order(id: $id) {\n    id\n    status\n    total\n    items { sku qty }\n  }\n}",
        variables: '{\n  "id": "{{orderId}}"\n}',
      },
    }),
  );
  const request = wb.requests.get("lire-commande.yml");
  request?.assertions.push(
    {
      id: "statut",
      target: "body.data.order.status",
      operator: "equals",
      value: "pending",
      origin: "manual",
      enabled: true,
    },
    {
      id: "lignes",
      target: "body.data.order.items",
      operator: "isNotEmpty",
      value: null,
      origin: "manual",
      enabled: true,
    },
  );
  wb.envs[0]?.variables.push({ name: "orderId", value: "ord_8F2kQ" });
  core.uploads.schemas.set(`${BOUTIQUE_TESTS}\n{{baseUrl}}/graphql`, boutiqueSchema());
  wb.nextSend = okOutcome({
    response: {
      status: 200,
      statusText: "OK",
      headers: [["content-type", "application/json"]],
      body: '{"data":{"order":{"id":"ord_8F2kQ","status":"pending","total":59.8,"items":[{"sku":"TSHIRT-M","qty":2}]}}}',
      truncated: false,
      sizeBytes: 214,
      waitMs: 28,
      receiveMs: 3,
      totalMs: 31,
      timeline: {
        dnsMs: null,
        connectMs: null,
        secure: false,
        serverMs: 28,
        receiveMs: 3,
        totalMs: 31,
      },
    },
  });
  return core;
}

Object.assign(SCENARIOS, {
  "4.5-a": {
    description: "Requête GraphQL : requête, variables, schéma lu par introspection (4.5-a)",
    setup: commandeGraphql,
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Lire une commande (GraphQL)");
      await g.attendre(150);
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(150);
    },
  },
  "4.5-a-propositions": {
    description: "Requête GraphQL : la saisie propose les champs du type courant (4.5-a, R6)",
    setup: commandeGraphql,
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Lire une commande (GraphQL)");
      await g.attendre(150);
      await g.saisir(
        ".graphql__text--query",
        "query Commande($id: ID!) {\n  order(id: $id) {\n    id\n    st",
      );
      await g.attendre(300);
    },
  },
} satisfies Record<string, Scenario>);

// --- V3, lot C : WebSocket (docs/plan-v3.md) -----------------------------------

/** « Suivre le paiement » : message, attente de `order.paid`, extraction, fil reçu (4.5-c). */
function suiviPaiement(paid = true): FakeCore {
  const core = installFakeCore(boutiqueSnapshot());
  const wb = core.workbench;
  wb.requests.set(
    "suivre-le-paiement.yml",
    websocketRequest("Suivre le paiement", paymentSocket()),
  );
  wb.envs[0]?.variables.push({ name: "order.id", value: "ord_8F2kQ" });
  wb.nextSend = socketOutcome(paid);
  return core;
}

Object.assign(SCENARIOS, {
  "4.5-c": {
    description: "Connexion WebSocket : message, attente, fil des messages (4.5-c)",
    setup: () => suiviPaiement(true),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Suivre le paiement");
      await g.attendre(150);
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(150);
    },
  },
  "4.5-c-delai": {
    description: "Connexion WebSocket : l'attente dépasse son délai, expliquée (4.5-c, R7)",
    setup: () => suiviPaiement(false),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Suivre le paiement");
      await g.attendre(150);
      await g.cliquer(".editor__line button[type='submit']");
      await g.attendre(150);
      await g.cliquer(".received__bar .segments__item", "Messages");
      await g.attendre(100);
    },
  },
} satisfies Record<string, Scenario>);

// --- V5 lot D - Mocks (3.5-a à 3.5-d, docs/plan-v5.md) ----------------------------------------

/** Projet ouvert avec le contrat « API Paiements » ; `mock` : le mock « Paiements » déclaré. */
/**
 * V6 lot A : index téléchargé et signé, IHM épinglée, Batch épinglé en 0.9.0 (mise à jour), le
 * test « Paiements » du mock pour « + Étape ▾ » (4.4-a à 4.4-d).
 */
function catalogue(): FakeCore {
  const core = paiements({ running: true });
  core.steps.origin = "downloaded";
  core.steps.checkedAt = Date.parse("2026-12-09T07:40:00Z");
  core.steps.pins[BOUTIQUE_TESTS] = { ui: "0.9.0", batch: "0.9.0" };
  return core;
}

/** Ctrl+K, « > cata » : la commande « Catalogue des étapes » (4.4-a). */
async function chercherCatalogue(g: Gestes): Promise<void> {
  await g.touche("k", { code: "KeyK", ctrlKey: true });
  await g.saisir(".palette__input", "> cata");
  await g.attendre(100);
}

function paiements(options: { running?: boolean; mock?: boolean } = {}): FakeCore {
  const core = boutique();
  seedPaiements(core.mocks, core.contracts, BOUTIQUE_TESTS, options);
  if (options.running === true) {
    // Le dossier « Paiements » joué sur « Local » contre le mock (3.5-c).
    const wb = core.workbench;
    wb.folders.add("Paiements");
    const steps: [string, string, string, string][] = [
      ["POST", "payer.yml", "Payer la commande", "/payments"],
      ["GET", "lire.yml", "Lire le paiement", "/payments/pay_7Hq2"],
      ["POST", "plafond.yml", "Paiement au-delà du plafond", "/payments"],
      ["POST", "capturer.yml", "Capturer le paiement", "/payments/pay_7Hq2/capture"],
    ];
    steps.forEach(([method, file, name, path], index) => {
      wb.requests.set(
        `Paiements/${file}`,
        newRequest(name, {
          method: method as "GET",
          url: `{{paiementsUrl}}${path}`,
          seq: index + 1,
        }),
      );
    });
    const capture = "Paiements/capturer.yml";
    wb.runStatus.set(capture, "failed");
    wb.runCodes.set(capture, 404);
    wb.runChecks.set(capture, [echec("c", "status", "attendu 200, reçu 404")]);
  }
  return core;
}

async function ouvrirMock(g: Gestes, vue?: string): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".mocks__row", "Paiements");
  await g.attendre(150);
  if (vue) {
    await g.cliquer(".mock__tab", vue);
    await g.attendre(150);
  }
}

Object.assign(SCENARIOS, {
  "3.5-a": {
    description:
      "« Nouveau mock » d'après le contrat API Paiements : port libre, endpoints (3.5-a)",
    setup: () => paiements({ mock: false }),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".contract-row__main", "API Paiements");
      await g.attendre(350);
      await actionContrat(g, "Créer un mock");
      await g.attendre(200);
    },
  },
  "3.5-b": {
    description: "Mock Paiements en cours : endpoints, règles de POST /payments (3.5-b)",
    setup: () => paiements({ running: true }),
    play: (g: Gestes) => ouvrirMock(g),
  },
  "3.5-c": {
    description: "Journal du mock à côté du run du dossier Paiements, échec expliqué (3.5-c)",
    setup: () => paiements({ running: true }),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Paiements");
      await g.attendre(150);
      await g.cliquer(".test__bar button", "Exécuter");
      await g.attendre(300);
      await g.cliquer(".mocks__row", "Paiements");
      await g.attendre(150);
      await g.cliquer(".mock__tab", "Journal");
      await g.attendre(200);
    },
  },
  "3.5-c-bis": {
    description: "Journal filtré « Sans endpoint » : ajouter l'endpoint au contrat (3.5-c bis)",
    setup: () => paiements({ running: true }),
    play: async (g: Gestes) => {
      await ouvrirMock(g, "Journal");
      await g.cliquer(".journal__filters label", "Sans endpoint");
      await g.cliquer(".journal__actions button", "Ajouter cet endpoint au contrat");
      await g.attendre(150);
    },
  },
  "3.5-d": {
    description: "Barre d'état : « 1 mock actif » et la liste des mocks en cours (3.5-d)",
    setup: () => paiements({ running: true }),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".mocks-status__toggle");
      await g.attendre(150);
    },
  },
  "4.4-a": {
    description: "Ctrl+K, « > cata » : « Catalogue des étapes », 3 nouveautés (4.4-a)",
    setup: () => catalogue(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await chercherCatalogue(g);
    },
  },
  "4.4-b": {
    description:
      "« + Étape ▾ » : natures du projet, à ajouter depuis le catalogue, bandeau (4.4-b)",
    setup: () => catalogue(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Paiements");
      await g.attendre(200);
      await g.cliquer(".split__other");
      await g.attendre(200);
    },
  },
  "4.4-c": {
    description: "Catalogue des étapes vu depuis le projet : onglets, versions, actions (4.4-c)",
    setup: () => catalogue(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await chercherCatalogue(g);
      await g.cliquer(".palette__hit");
      await g.attendre(200);
    },
  },
  "4.4-d": {
    description:
      "Fiche de la nature Kafka : ce qu'elle demande, formulaire, une fois ajoutée (4.4-d)",
    setup: () => catalogue(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await chercherCatalogue(g);
      await g.cliquer(".palette__hit");
      await g.attendre(150);
      await g.cliquer(".catalog__name", "Kafka");
      await g.attendre(150);
    },
  },
} satisfies Record<string, Scenario>);

// --- V7 lot A - Produits et versions (6.1-a à 6.1-c, docs/plan-v7.md) ---------------------

/** Projet ouvert avec le produit « Boutique » et ses cinq versions ; tests en plusieurs versions. */
function produits(): FakeCore {
  const core = paiements({ running: true });
  core.recette.products[BOUTIQUE_TESTS] = [boutiqueProduit()];
  const wb = core.workbench;
  const copy = (from: string, to: string, version: string): void => {
    wb.folders.add(to);
    for (const [file, request] of [...wb.requests]) {
      if (file.startsWith(`${from}/`))
        wb.requests.set(`${to}/${file.slice(from.length + 1)}`, request);
    }
    core.recette.testVersions.set(to, version);
  };
  core.recette.testVersions.set("Paiements", "boutique-v2");
  copy("Paiements", "Paiements (v3)", "boutique-v3");
  copy("Paiements", "Rembourser", "boutique-lot-remboursement");
  copy("Paiements", "Payer en 4 fois", "boutique-v3-1");
  return core;
}

Object.assign(SCENARIOS, {
  "6.1-a": {
    description: "Un produit : ses versions métier dans l'ordre de la liste (6.1-a)",
    setup: () => produits(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".products__row--product", "Boutique");
      await g.attendre(200);
    },
  },
  "6.1-b": {
    description: "Une version : position, contrats, ce qui s'applique en v3 (6.1-b)",
    setup: () => produits(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".products__row--version", "v3");
      await g.attendre(250);
    },
  },
  "6.1-c": {
    description: "Nouvelle version : un numéro ou un libellé, et sa place dans la liste (6.1-c)",
    setup: () => produits(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".products__row--product", "Boutique");
      await g.attendre(150);
      await g.cliquer(".product .page-bar button", "+ Version");
      await g.attendre(200);
    },
  },
} satisfies Record<string, Scenario>);

// --- V7 lot B1 - Exigences (6.2-a à 6.2-b quater, docs/plan-v7.md) ------------------------

/** Produits et exigences de démonstration : Paiement, Sécurité, Exploitation. */
function exigences(): FakeCore {
  const core = produits();
  boutiqueRequirements(core.requirements, BOUTIQUE_TESTS);
  return core;
}

async function ouvrirReferentiel(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".reqs__row--all", "Toutes les exigences");
  await g.attendre(200);
}

/** Une exigence dans son onglet (6.2-b). */
async function ouvrirExigence(g: Gestes, id: string): Promise<void> {
  await ouvrirReferentiel(g);
  await g.cliquer(`.reqlist [data-item="${id}"]`);
  await g.attendre(150);
  await g.cliquer(".page__detail .page-bar button", "⋯");
  await g.cliquer("[role='menuitem']", "Ouvrir dans un onglet");
  await g.attendre(250);
}

Object.assign(SCENARIOS, {
  "6.2-a": {
    description: "Référentiel d'exigences : la liste par dossier, et la fiche choisie (6.2-a)",
    setup: () => exigencesJouees(),
    play: async (g: Gestes) => {
      await ouvrirReferentiel(g);
      await g.cliquer('.reqlist [data-item="EX-PAI-012"]');
      await g.attendre(200);
    },
  },
  "6.2-a bis": {
    description: "Dossier ouvert : ses sous-dossiers en groupes, menu ⋯ (6.2-a bis)",
    setup: () => exigencesJouees(),
    play: async (g: Gestes) => {
      await ouvrirReferentiel(g);
      await g.cliquer('.reqs [aria-label="Déplier Paiement"]');
      await g.attendre(100);
      await g.cliquer(".reqs__row--folder", "Fractionné");
      await g.attendre(200);
      await g.cliquer(".reqtab .page-bar button", "⋯");
      await g.attendre(150);
    },
  },
  "6.2-a ter": {
    description: "Nouvelle exigence, écrite dans le détail de la liste (6.2-a ter)",
    setup: () => exigencesJouees(),
    play: async (g: Gestes) => {
      await ouvrirReferentiel(g);
      await g.cliquer(".reqtab .page-bar button", "+ Exigence");
      await g.attendre(200);
      await g.saisir(".req__entry", "Prévenir avant chaque prélèvement");
      await g.saisir(".reqform__criterion input", "E-mail trois jours avant le prélèvement");
      await g.saisir(".req__form select", "Paiement");
      await g.attendre(200);
    },
  },
  "6.2-a quater": {
    description: "« Filtrer ▾ » : type choisi, compté, retiré par son × (6.2-a quater)",
    setup: () => exigencesJouees(),
    play: async (g: Gestes) => {
      await ouvrirReferentiel(g);
      await g.cliquer(".list-filter__button");
      await g.cliquer("[role='menuitem']", "Type");
      await g.cliquer(".menu__list--sub [role='menuitemradio']", "Sécurité");
      await g.attendre(200);
      await g.cliquer(".list-filter__button");
      await g.cliquer("[role='menuitem']", "Type");
      await g.attendre(150);
    },
  },
  "6.2-b": {
    description:
      "Une exigence : critères et leurs tests, cycle de vie, tests qui la couvrent (6.2-b)",
    setup: () => exigences(),
    play: async (g: Gestes) => {
      await ouvrirExigence(g, "EX-PAI-012");
    },
  },
  "6.2-b bis": {
    description: "Menu ⋯ d'une exigence : modifier, dupliquer, déplacer, terminer… (6.2-b bis)",
    setup: () => exigences(),
    play: async (g: Gestes) => {
      await ouvrirExigence(g, "EX-PAI-012");
      await g.cliquer(".req .page-bar button", "⋯");
      await g.attendre(150);
    },
  },
  "6.2-b ter": {
    description: "Modifier : un critère change, Arnod demande si le sens change (6.2-b ter)",
    setup: () => exigences(),
    play: async (g: Gestes) => {
      await ouvrirExigence(g, "EX-PAI-012");
      await g.cliquer(".req .page-bar button", "Modifier");
      await g.attendre(150);
      await g.saisir(
        ".reqform__criterion:nth-child(2) input",
        "Commande de 150 € minimum, sinon le paiement fractionné est refusé (422)",
      );
      await g.attendre(450);
      await g.cliquer(".req__meaning input[value='replace']");
      await g.attendre(150);
    },
  },
  "6.2-b quater": {
    description: "Supprimer une exigence couverte : la terminer est recommandé (6.2-b quater)",
    setup: () => exigences(),
    play: async (g: Gestes) => {
      await ouvrirExigence(g, "EX-PAI-012");
      await g.cliquer(".req .page-bar button", "⋯");
      await g.attendre(150);
      await g.cliquer("[role='menuitem']", "Supprimer");
      await g.attendre(200);
    },
  },
} satisfies Record<string, Scenario>);

// --- V7 lot B2 - Liens, « Couvre », couverture, import (6.2-b quinquies à 6.2-d) ------------

/** Exigences et les tests que citent leurs liens ; un fichier CSV prêt pour « Importer ». */
function couverture(): FakeCore {
  const core = exigences();
  boutiqueRequirementTests(core.workbench);
  core.requirements.csv = {
    file: "exigences-paiement.csv",
    rows: [
      { id: "EX-PAI-020", title: "Payer par virement", folder: "Paiement" },
      { title: "Reçu envoyé par courriel après paiement", folder: "Paiement" },
      {
        id: "EX-SEC-020",
        title: "Mot de passe de 12 caractères au moins",
        folder: "Sécurité",
        type: "security",
      },
      { id: "EX-PAI-010", title: "Payer par carte bancaire" },
    ],
  };
  return core;
}

/** Les mêmes, leurs tests joués : un critère d'EX-PAI-012 échoue. */
function exigencesJouees(): FakeCore {
  const core = couverture();
  for (const [test, passed] of [
    ["paiements/plusieurs-fois/Paiement en 3 fois", true],
    ["paiements/Échéancier", true],
    ["paiements/cas-erreurs/Refusé", false],
    ["commandes/Créer une commande", true],
    ["clients/Isolation", true],
  ] as const)
    core.workbench.statuses[`${test}/etape.yml`] = { passed, at: 1 };
  return core;
}

/** Avec « Carte expirée », un test qu'aucune exigence ni campagne n'a encore pris (GP3, GP4). */
function avecCarteExpiree(core: FakeCore): FakeCore {
  const test = "paiements/Carte expirée";
  core.workbench.folders.add(test);
  core.workbench.requests.set(
    `${test}/etape.yml`,
    newRequest("Payer avec une carte expirée", { seq: 1, method: "POST" }),
  );
  core.workbench.statuses[`${test}/etape.yml`] = { passed: true, at: 1 };
  return core;
}

Object.assign(SCENARIOS, {
  "6.2-b quinquies": {
    description:
      "Créer un test depuis un critère : nom, critères, dossier, version (6.2-b quinquies)",
    setup: () => couverture(),
    play: async (g: Gestes) => {
      await ouvrirExigence(g, "EX-PAI-012");
      await g.cliquer(".req__add", "+ Créer un test");
      await g.attendre(250);
    },
  },
  "6.2-c": {
    description: "« Couvre » d'un test : exigences liées, recherche par identifiant (6.2-c)",
    setup: () => couverture(),
    play: async (g: Gestes) => {
      await ouvrirExigence(g, "EX-PAI-012");
      await g.cliquer(".req__add", "+ Test");
      await g.attendre(250);
      await g.saisir("#requirement-link-dialog input[type='text']", "Paiement 4 fois");
      await g.cliquer("dialog[open] button", "Créer et ouvrir");
      await g.attendre(300);
      await g.cliquer(".covers__add", "+ Exigence");
      await g.attendre(100);
      await g.saisir(".covers input[role='combobox']", "EX-SEC");
      await g.attendre(150);
    },
  },
  "6.2-c-bis": {
    description: "« Carte expirée » glissé sur le critère C4 : il va le couvrir (6.2-c bis)",
    setup: () => avecCarteExpiree(exigencesJouees()),
    play: async (g: Gestes) => {
      await ouvrirReferentiel(g);
      await g.cliquer('.reqlist [data-item="EX-PAI-012"]');
      await g.attendre(150);
      await ligneSur(g, "Carte expirée", ".req__criterion", "C4");
    },
  },
  "6.2-d": {
    description: "Couverture d'une version : chiffres, par type, priorités, export (6.2-d)",
    setup: () => couverture(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".reqs__row--all", "Toutes les exigences");
      await g.attendre(150);
      await g.cliquer(".reqtab__mode", "Couverture");
      await g.attendre(250);
    },
  },
  "6.2-a import": {
    description: "Importer (CSV) : aperçu des lignes, refus expliqués (6.2-a)",
    setup: () => couverture(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".reqs__row--all", "Toutes les exigences");
      await g.attendre(150);
      await g.cliquer(".reqtab .page-bar button", "⋯");
      await g.cliquer("[role='menuitem']", "Importer (CSV)");
      await g.attendre(250);
    },
  },
} satisfies Record<string, Scenario>);

// --- V7 lot C1 : validations, campagnes et plans de test (docs/plan-v7.md, 6.3) ------------

const RECETTE_FONCTIONNELLE = {
  name: "Recette fonctionnelle",
  color: "orange" as const,
  protected: false,
  variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
  locals: [],
};

/** Boutique v3 en validation : « Complète » jouée trois fois sur Recette fonctionnelle. */
function campagnes(options: { seed?: boolean; hold?: number } = {}): FakeCore {
  const core = couverture();
  const wb = core.workbench;
  // Avec eux, dix tests valent pour la v3.
  for (const test of ["commandes/Annuler une commande", "commandes/Lister les commandes"]) {
    wb.folders.add(test);
    wb.requests.set(`${test}/etape.yml`, newRequest("Étape 1", { seq: 1 }));
  }
  wb.envs.push(RECETTE_FONCTIONNELLE);
  wb.active = RECETTE_FONCTIONNELLE.name;
  wb.folderTags.set("commandes/Créer une commande", ["smoke"]);
  wb.folderTags.set("paiements/Échéancier", ["smoke"]);
  if (options.seed !== false) boutiqueCampaigns(core.campaigns, wb, core.recette, BOUTIQUE_TESTS);
  if (options.hold !== undefined) core.campaigns.hold = options.hold;
  return core;
}

/** Les mêmes, deux échecs déjà signalés par une anomalie, « Rembourser » relié à son exigence. */
function campagnesSignalees(options: { hold?: number } = {}): FakeCore {
  const core = campagnes(options);
  boutiqueAnomalies(core.anomalies, BOUTIQUE_TESTS, "boutique-v3");
  const anomalies = core.anomalies.projects[BOUTIQUE_TESTS];
  for (const [id, test, endpoint] of [
    ["ANO-0042", "commandes/Créer une commande", "POST /orders"],
    ["ANO-0040", "Rembourser", "POST /orders/{id}/refund"],
  ] as const) {
    const anomaly = anomalies?.get(id);
    if (anomaly) Object.assign(anomaly.origin, { test, endpoint });
  }
  core.requirements.links[BOUTIQUE_TESTS]?.set("Rembourser", ["exig:EX-PAI-015"]);
  return core;
}

async function ouvrirCampagne(g: Gestes, nom: string): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".camps__row--campaign", nom);
  await g.attendre(250);
}

/** Champ de la fenêtre « Nouvelle campagne », par son libellé. */
function champCampagne(libelle: string): string {
  const label = [...document.querySelectorAll<HTMLLabelElement>("dialog[open] label")].find(
    (l) => l.textContent.trim() === libelle,
  );
  return `[id="${label?.htmlFor ?? ""}"]`;
}

/** « + Campagne » de la validation de Boutique v3, sur une façon de choisir ses tests. */
async function nouvelleCampagne(g: Gestes, source: string): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".camps__row--validation", "Boutique v3");
  await g.attendre(200);
  await g.cliquer(".val button", "+ Campagne");
  await g.attendre(200);
  await g.cliquer("dialog[open] button", "Choisir…");
  await g.attendre();
  await g.cliquer(`dialog[open] input[value='${source}']`);
  await g.attendre(100);
}

Object.assign(SCENARIOS, {
  "6.3-0": {
    description: "Nouvelle validation : produit, version, ce que couvrira la validation (6.3-0)",
    setup: () => campagnes({ seed: false }),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('button[aria-label^="Plus,"]');
      await g.attendre(100);
      await g.cliquer('button[aria-label="Afficher Campagnes"]');
      await g.attendre(150);
      await g.cliquer('button[aria-label="Ajouter aux campagnes de boutique-tests"]');
      await g.cliquer("[role='menuitem']", "Nouvelle validation…");
      await g.attendre(300);
    },
  },
  "6.3-a": {
    description: "Validation de Boutique v3 : campagnes, résultats, tests réalisés (6.3-a)",
    setup: () => campagnes(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".camps__row--validation", "Boutique v3");
      await g.attendre(250);
    },
  },
  "6.3-b": {
    description: "Nouvelle campagne d'un projet sans produit : produit, version, lancer (6.3-b)",
    setup: () => {
      const core = projetJoue();
      core.workbench.envs.push(RECETTE_FONCTIONNELLE);
      core.workbench.active = RECETTE_FONCTIONNELLE.name;
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirAccueil(g);
      await g.cliquer(".home-bar__more");
      await g.cliquer("[role='menuitem']", "Nouvelle campagne…");
      await g.attendre(200);
      await g.saisir(champCampagne("Produit"), "Boutique");
      await g.saisir(champCampagne("Version"), "v3");
      await g.attendre(350);
    },
  },
  "6.3-b-bis": {
    description: "Nouvelle campagne : ses tests choisis à la main (6.3-b bis)",
    setup: () => campagnes(),
    play: async (g: Gestes) => {
      await nouvelleCampagne(g, "tests");
      for (const test of ["Créer une commande", "Rembourser", "Paiement en 3 fois"])
        await g.cliquer(".checks__test", test);
      await g.attendre(150);
    },
  },
  "4.9-c": {
    description: "Nouvelle campagne : ses tests pris par étiquettes, #smoke (4.9-c)",
    setup: () => {
      const core = campagnes();
      core.workbench.folderTags.set("paiements", ["non-régression"]);
      return core;
    },
    play: async (g: Gestes) => {
      await nouvelleCampagne(g, "tags");
      await g.cliquer(".tags-field__input");
      await g.cliquer("[role='option']", "#smoke");
      await g.attendre(150);
    },
  },
  "6.3-c": {
    description: "Campagne Complète : ses tests, et pourquoi « Rembourser » échoue (6.3-c)",
    setup: () => campagnesSignalees(),
    play: async (g: Gestes) => {
      await ouvrirCampagne(g, "Complète");
      await g.cliquer(".tests__row", "Rembourser");
      await g.attendre(150);
    },
  },
  "6.3-c-bis": {
    description: "Campagne Complète : la suite de ses exécutions (6.3-c bis)",
    setup: () => campagnesSignalees(),
    play: async (g: Gestes) => {
      await ouvrirCampagne(g, "Complète");
      await g.cliquer(".tests__row", "3 exécutions");
      await g.attendre(150);
    },
  },
  "6.3-c-ter": {
    description: "Campagne Complète : « Modifier » les tests joués sur Local (6.3-c ter)",
    setup: () => {
      const core = campagnesSignalees();
      const complete = core.campaigns.projects[BOUTIQUE_TESTS]?.validations
        .get("boutique-v3")
        ?.campaigns.get("complete");
      if (complete) {
        complete.excluded = { Local: ["paiements/Échéancier"] };
        complete.tests = ["commandes/Ancien export"];
      }
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirCampagne(g, "Complète");
      await g.cliquer('.camp input[value="Local"]');
      await g.attendre(150);
      await g.cliquer(".camp__scope .link", "Modifier");
      await g.attendre(150);
    },
  },
  "6.3-d": {
    description: "Compte rendu de la campagne, généré depuis les exécutions (6.3-d)",
    setup: () => campagnes(),
    play: async (g: Gestes) => {
      await ouvrirCampagne(g, "Complète");
      await g.cliquer(".camp .page-bar button", "⋯");
      await g.cliquer("[role='menuitem']", "Compte rendu");
      await g.attendre(250);
      await g.saisir(
        ".report__conclusion",
        "Passage en pré-production possible si la régression sur le remboursement est corrigée.",
      );
      await g.attendre(100);
    },
  },
  "6.3-e": {
    description: "Plan de test : dossiers entiers, tests choisis, utilisé par (6.3-e)",
    setup: () => campagnes(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".camps__row--plan", "Non-régression paiements");
      await g.attendre(250);
    },
  },
  "6.3-e-bis": {
    description: "« Carte expirée » glissé sur la page d'une campagne (6.3-e bis)",
    setup: () => avecCarteExpiree(campagnesSignalees()),
    play: async (g: Gestes) => {
      await ouvrirCampagne(g, "Smoke");
      await ligneSur(g, "Carte expirée", ".camp");
    },
  },
  "6.3-f": {
    description: "Lancer sur Recette fonctionnelle : E4 en cours, comparée à E3 (6.3-f)",
    setup: () => campagnes({ hold: 4 }),
    play: async (g: Gestes) => {
      await ouvrirCampagne(g, "Complète");
      await g.cliquer(".camp .page-bar button", "▶ Lancer sur");
      await g.attendre(300);
    },
  },
});

/** « ⋯ » de la ligne `nom`, son sous-menu « Ajouter à une campagne ▸ » ouvert. */
async function menuAjouter(g: Gestes, nom: string): Promise<void> {
  const ligne = [...document.querySelectorAll(".tree .row")].find((e) =>
    e.textContent.includes(nom),
  );
  ligne?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  await g.attendre(50);
  await g.cliquer(".menu__popover > .menu__list > [role='menuitem']", "Ajouter à une campagne");
  await g.attendre(50);
}

Object.assign(SCENARIOS, {
  "4.1-a-quinquies": {
    description:
      "« ⋯ » d'un test : « Couvrir une exigence… », « Ajouter à une campagne ▸ » (4.1-a quinquies)",
    setup: () => avecCarteExpiree(campagnesSignalees()),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Carte expirée");
      await g.attendre(100);
      await menuAjouter(g, "Carte expirée");
    },
  },
  "4.1-a-quinquies-selection": {
    description: "Sélection de tests : « Ajouter à une campagne ▾ » (4.1-a quinquies)",
    setup: () => avecCarteExpiree(campagnesSignalees()),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Carte expirée", { ctrlKey: true });
      await g.cliquer('[role="treeitem"]', "Échéancier", { ctrlKey: true });
      await g.cliquer(".selection button", "Ajouter à une campagne");
      await g.attendre(50);
    },
  },
});

/** V7 lot D1 : « Créer puis lire un client » porte une étape manuelle après la première. */
function boutiqueTestManuel(): FakeCore {
  const core = boutiqueTests();
  const path = "Clients/Créer puis lire un client";
  const flow = testView(core.workbench, path).flow;
  flow.steps.splice(1, 0, {
    id: "m",
    name: "Vérifier le SMS de confirmation",
    kind: "manual",
    action: "Sur le téléphone de test, ouvrir le SMS reçu après le paiement.",
    expected: "Le SMS cite la commande {{orderId}} et le montant {{total}} €.",
  });
  core.workbench.flows.set(path, flow);
  return core;
}

Object.assign(SCENARIOS, {
  "4.6-a": {
    description: "Étape manuelle dans un test : ce que la personne fait, l'attendu (4.6-a)",
    setup: boutiqueTestManuel,
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer puis lire un client");
      await g.cliquer(".step__name", "Vérifier le SMS de confirmation");
      await g.attendre(150);
    },
  },
  "4.6-b": {
    description:
      "Pendant l'exécution : le test s'arrête sur l'étape manuelle et demande la réponse (4.6-b)",
    setup: boutiqueTestManuel,
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "Créer puis lire un client");
      await g.cliquer(".test__bar button", "Exécuter");
      await g.attendre(350);
    },
  },
  "4.6-c": {
    description:
      "Dans une campagne : ce test attend son intervention, les autres continuent (4.6-c)",
    setup: () => {
      const core = campagnes({ hold: 4 });
      const path = "commandes/Créer une commande";
      const flow = testView(core.workbench, path).flow;
      flow.steps.push({
        id: "m",
        name: "Vérifier le SMS de confirmation",
        kind: "manual",
        action: "Sur le téléphone de test, ouvrir le SMS reçu après le paiement.",
        expected: "Le SMS cite la commande {{orderId}}.",
      });
      core.workbench.flows.set(path, flow);
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirCampagne(g, "Complète");
      await g.cliquer(".camp .page-bar button", "▶ Lancer sur");
      await g.attendre(300);
    },
  },
});

// --- V7 lot E1 : anomalies (docs/plan-v7.md, 6.4-a à 6.4-e) ---------------------------------

/**
 * « Créer une commande » de Boutique v3 sur Recette fonctionnelle : la réponse n'a pas l'en-tête
 * `Location` attendu. `seed` : les anomalies de 6.4-b, ANO-0042 sur cette requête, avec `status`.
 */
function anomalies(
  options: {
    seed?: boolean;
    status?: "created" | "inProgress" | "toVerify";
    replay?: boolean;
    /** Jira relié au projet (lot E2), et ANO-0042 avec son ticket. */
    jira?: boolean;
  } = {},
): FakeCore {
  const core = commandesLotE();
  if (options.jira) {
    core.anomalies.trackers[BOUTIQUE_TESTS] = {
      kind: "jira",
      host: "acme.atlassian.net",
      project: "BOUT",
      user: "recette@acme.fr",
      mapping: [
        { arnod: "created", tracker: "À faire" },
        { arnod: "acknowledged", tracker: "À faire" },
        { arnod: "inProgress", tracker: "En cours" },
        { arnod: "toVerify", tracker: "Résolu" },
        { arnod: "closed", tracker: "Fermé" },
        { arnod: "rejected", tracker: "Ne sera pas corrigé" },
      ],
    };
    core.anomalies.tokens["arnod-outil:jira:acme.atlassian.net"] = "jeton";
  }
  const wb = core.workbench;
  core.recette.products[BOUTIQUE_TESTS] = [boutiqueProduit()];
  wb.envs.push({
    name: "Recette fonctionnelle",
    color: "orange",
    protected: false,
    variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
    locals: [],
  });
  wb.active = "Recette fonctionnelle";
  const creer = wb.requests.get("commandes/creer.yml");
  if (creer)
    creer.assertions.push({
      id: "location",
      target: "headers.Location",
      operator: "exists",
      value: null,
      origin: "manual",
      enabled: true,
    });
  const sent = wb.nextSend;
  if (!("kind" in sent))
    wb.nextSend = {
      ...sent,
      passed: false,
      assertions: [
        ...sent.assertions,
        {
          id: "location",
          target: "headers.Location",
          passed: false,
          message: "En-tête Location absent à la création d'une commande.",
          actual: null,
          ignored: false,
        },
      ],
    };
  if (options.seed !== false) {
    boutiqueAnomalies(core.anomalies, BOUTIQUE_TESTS, "boutique-v3");
    const a = core.anomalies.projects[BOUTIQUE_TESTS]?.get("ANO-0042");
    if (a) {
      a.origin.request = "commandes/creer.yml";
      a.origin.test = "commandes";
      const steps: ["acknowledged" | "inProgress" | "toVerify", string, string][] = [
        [
          "acknowledged",
          "2026-11-06T14:02",
          "Reproduit, l'en-tête n'est pas ajouté par le contrôleur.",
        ],
        ["inProgress", "2026-11-07T09:30", "livraison prévue en 3.0.4"],
        ["toVerify", "2026-11-07T17:10", ""],
      ];
      const until = options.status ?? "created";
      const last = steps.findIndex(([s]) => s === until);
      for (const [status, at, text] of steps.slice(0, last + 1)) {
        a.history.push({ at, by: "Équipe fabricant", kind: "status", status, text });
        a.status = status;
      }
    }
    if (options.replay !== undefined) core.anomalies.replayPasses = options.replay;
    core.anomalies.now = "2026-11-08T09:15";
    if (options.jira && a) {
      a.history.push({
        at: "2026-11-07T11:20",
        by: "Léa (fabricant)",
        kind: "comment",
        text: "Correctif en revue, livré avec la 3.0.4.",
      });
      a.ticket = {
        key: "BOUT-1287",
        url: "https://acme.atlassian.net/browse/BOUT-1287",
        status: "En cours",
        seen: a.history.length,
        comments: ["10001"],
        syncedAt: "2026-11-08T09:10",
      };
    }
  }
  return core;
}

/** Les anomalies de 6.4-b : ANO-0042 en correction, et une plus ancienne, clôturée, dans v2. */
function listeAnomalies(): FakeCore {
  const core = anomalies({ status: "inProgress" });
  const list = core.anomalies.projects[BOUTIQUE_TESTS];
  const closed = list?.get("ANO-0035");
  if (list && closed)
    list.set("ANO-0021", {
      ...structuredClone(closed),
      id: "ANO-0021",
      title: "Frais de port facturés deux fois",
      version: "boutique-v2",
    });
  return core;
}

/** 6.4-b : les anomalies ouvertes de Boutique v3 sur « Recette fonctionnelle ». */
async function ouvrirAnomalies(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".anoms [aria-label='Déplier Boutique v3']");
  await g.cliquer(".anoms__row--env", "Recette fonctionnelle");
  await g.attendre(250);
}

/** Envoie, puis ouvre l'assertion en échec depuis sa bande dans « Réponse ». */
async function envoyerCreation(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer('[role="treeitem"]', "Créer une commande");
  await g.cliquer(".editor__line button[type='submit']");
  await g.attendre(150);
  await g.cliquer(".received__failure");
  await g.attendre(100);
}

/** 6.4-c : une anomalie dans son onglet, depuis la liste. */
async function ouvrirAnomalie(g: Gestes, id: string): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".anoms__row", "Boutique v3");
  await g.attendre(150);
  await g.cliquer(`.anl [data-item="${id}"]`);
  await g.attendre(150);
  await g.cliquer(".page__detail .page-bar button", "⋯");
  await g.cliquer("[role='menuitem']", "Ouvrir dans un onglet");
  await g.attendre(200);
}

Object.assign(SCENARIOS, {
  "6.4-a": {
    description: "Créer une anomalie depuis l'assertion en échec, préremplie (6.4-a)",
    setup: () => anomalies({ seed: false }),
    play: async (g: Gestes) => {
      await envoyerCreation(g);
      await g.cliquer(".check__link", "Créer une anomalie");
      await g.attendre(250);
    },
  },
  "6.4-a-produit": {
    description: "Projet sans version : le produit et sa version naissent avec l'anomalie (6.4-a)",
    setup: () => {
      const core = anomalies({ seed: false });
      core.recette.products[BOUTIQUE_TESTS] = [];
      return core;
    },
    play: async (g: Gestes) => {
      await envoyerCreation(g);
      await g.cliquer(".check__link", "Créer une anomalie");
      await g.attendre(250);
    },
  },
  "6.4-a-bis": {
    description: "Déjà signalé : « Ajouter à ANO-0042 » remplace la création (6.4-a bis)",
    setup: () => anomalies(),
    play: async (g: Gestes) => {
      await envoyerCreation(g);
    },
  },
  "6.4-b": {
    description: "Boutique v3 sur Recette fonctionnelle : la liste et l'anomalie choisie (6.4-b)",
    setup: listeAnomalies,
    play: ouvrirAnomalies,
  },
  "6.4-b bis": {
    description: "« Filtrer ▾ » : version, environnement, statut avec leurs nombres (6.4-b bis)",
    setup: listeAnomalies,
    play: async (g: Gestes) => {
      await ouvrirAnomalies(g);
      await g.cliquer(".anl .list-filter__button");
      await g.cliquer("[role='menuitem']", "Statut");
      await g.attendre(150);
    },
  },
  "6.4-c": {
    description: "Suivi : exécution d'origine, historique, « Rejouer le test » (6.4-c)",
    setup: () => anomalies({ status: "inProgress" }),
    play: async (g: Gestes) => {
      await ouvrirAnomalie(g, "ANO-0042");
    },
  },
  "6.4-d": {
    description: "Clôturer après un rejeu réussi : résolution, version, cause (6.4-d)",
    setup: () => anomalies({ status: "toVerify", replay: true }),
    play: async (g: Gestes) => {
      await ouvrirAnomalie(g, "ANO-0042");
      await g.cliquer(".ano .page-bar button", "▶ Rejouer le test");
      await g.attendre(250);
      await g.saisir(".closing input[type='text']", "Boutique v3 · livraison 3.0.4");
      await g.saisir(
        ".closing textarea",
        "Le contrôleur de création ajoute maintenant l'en-tête Location.",
      );
      await g.attendre(100);
    },
  },
  "6.4-f": {
    description: "Relier l'outil du fabricant : Jira, correspondance des statuts (6.4-f)",
    setup: () => anomalies(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".anoms__row", "Boutique v3");
      await g.attendre(150);
      await g.cliquer(".anl .page-bar button", "⋯");
      await g.cliquer("[role='menuitem']", "Relier l'outil du fabricant");
      await g.attendre(200);
      await g.saisir("#tracker-dialog .trk__grid > input:nth-of-type(1)", "acme.atlassian.net");
      await g.saisir("#tracker-dialog .trk__grid > input:nth-of-type(2)", "BOUT");
      await g.saisir("#tracker-dialog .trk__grid > input:nth-of-type(3)", "recette@acme.fr");
      await g.saisir("#tracker-dialog .trk__grid > [type='password']", "jeton-de-demonstration");
      await g.attendre(100);
    },
  },
  "6.4-a-ticket": {
    description: "Créer une anomalie : « Créer aussi dans Jira · BOUT » (6.4-a, lot E2)",
    setup: () => anomalies({ seed: false, jira: true }),
    play: async (g: Gestes) => {
      await envoyerCreation(g);
      await g.cliquer(".check__link", "Créer une anomalie");
      await g.attendre(250);
    },
  },
  "6.4-c-ticket": {
    description: "Suivi avec le ticket Jira synchronisé, commentaire du fabricant (6.4-c, lot E2)",
    setup: () => anomalies({ status: "inProgress", jira: true }),
    play: async (g: Gestes) => {
      await ouvrirAnomalie(g, "ANO-0042");
    },
  },
  "6.4-e": {
    description: "Rejeu en échec : la clôture est refusée, réouverture proposée (6.4-e)",
    setup: () => anomalies({ status: "toVerify", replay: false }),
    play: async (g: Gestes) => {
      await ouvrirAnomalie(g, "ANO-0042");
      await g.cliquer(".ano .page-bar button", "▶ Rejouer le test");
      await g.attendre(250);
    },
  },
});

// --- V8 lot A : critères de sortie, décision et PV de recette (docs/plan-v8.md, 6.5) ---------

/** Boutique v3 en validation, avec ses anomalies ouvertes sur Recette fonctionnelle. */
function sortie(): FakeCore {
  const core = campagnes();
  boutiqueAnomalies(core.anomalies, BOUTIQUE_TESTS, "boutique-v3");
  const model = structuredClone(DEFAULT_MODEL);
  model.criteria.push({ kind: "minor", threshold: 5 });
  model.environment = "Recette fonctionnelle";
  core.decisions.models[BOUTIQUE_TESTS] = model;
  core.decisions.validations[`${BOUTIQUE_TESTS}::boutique-v3`] = {
    environment: null,
    criteria: model.criteria.map((c) =>
      c.kind === "criticalUncovered" ? { ...c, threshold: 3 } : { ...c },
    ),
    decisions: [],
  };
  return core;
}

async function ouvrirValidation(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".camps__row--validation", "Boutique v3");
  await g.attendre(250);
}

async function prononcer(g: Gestes): Promise<void> {
  await ouvrirValidation(g);
  await g.cliquer(".val .page-bar button", "Prononcer la décision");
  await g.attendre(200);
  await g.saisir(
    "#decision-dialog textarea",
    "Mise en production possible après correction d'ANO-0042 et d'ANO-0040, vérifiée sur une nouvelle exécution.",
  );
  await g.attendre(100);
}

Object.assign(SCENARIOS, {
  "6.5-a": {
    description: "Réglages du projet → Critères de sortie, environnement de décision (6.5-a)",
    setup: () => sortie(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[aria-label="Plus d\'actions sur boutique-tests"]');
      await g.cliquer('[role="menuitem"]', "Réglages du projet…");
      await g.attendre(150);
      await g.cliquer('[role="tab"]', "Critères de sortie");
      await g.attendre(200);
    },
  },
  "6.5-b": {
    description: "Validation de Boutique v3 : critères calculés sur E3, un seuil ajusté (6.5-b)",
    setup: () => sortie(),
    play: async (g: Gestes) => {
      await ouvrirValidation(g);
    },
  },
  "6.5-c": {
    description: "Prononcer la décision : « Validée » indisponible, réserves reprises (6.5-c)",
    setup: () => sortie(),
    play: prononcer,
  },
  "6.5-d": {
    description: "Le PV produit : aperçu, enregistrer, ouvrir, rattacher le PV signé (6.5-d)",
    setup: () => sortie(),
    play: async (g: Gestes) => {
      await prononcer(g);
      await g.cliquer("dialog[open] button", "Produire le PV de recette");
      await g.attendre(300);
    },
  },
  "6.5-e": {
    description: "Après le rattachement : décision, PV signé, réserves suivies (6.5-e)",
    setup: () => sortie(),
    play: async (g: Gestes) => {
      await prononcer(g);
      await g.cliquer("dialog[open] button", "Produire le PV de recette");
      await g.attendre(250);
      await g.cliquer(".pv .button--primary", "Rattacher le PV signé");
      await g.attendre(200);
      await g.cliquer(".camps__row--validation", "Boutique v3");
      await g.attendre(250);
    },
  },
} satisfies Record<string, Scenario>);

// --- V8 lot B : tableau de bord de la recette (docs/plan-v8.md, 6.7, 6.5-b bis) -------------

/** Boutique v3 en validation, et les vues du tableau de bord de la maquette. */
function tableauDeBord(): FakeCore {
  const core = sortie();
  boutiqueDashboard(core.dashboard, BOUTIQUE_TESTS, null);
  return core;
}

async function ouvrirTableau(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".board-entry", "Tableau de bord");
  await g.attendre(250);
}

async function ouvrirVersion(g: Gestes): Promise<void> {
  await ouvrirTableau(g);
  await g.cliquer(".prods__version", "v3");
  await g.attendre(250);
}

Object.assign(SCENARIOS, {
  "6.7-a": {
    description: "Tableau de bord des produits et activité récente (6.7-a)",
    setup: () => tableauDeBord(),
    play: ouvrirTableau,
  },
  "6.7-b": {
    description: "Un produit par version : réussite, couverture, défauts (6.7-b)",
    setup: () => tableauDeBord(),
    play: async (g: Gestes) => {
      await ouvrirTableau(g);
      await g.cliquer(".prods__open", "Voir ›");
      await g.attendre(250);
    },
  },
  "6.5-b bis": {
    description: "Boutique v3 sur Recette fonctionnelle : statut, tendance, critères (6.5-b bis)",
    setup: () => tableauDeBord(),
    play: ouvrirVersion,
  },
  "6.7-d": {
    description: "Échecs de l'exécution E3, détail et historique (6.7-d)",
    setup: () => tableauDeBord(),
    play: async (g: Gestes) => {
      await ouvrirVersion(g);
      await g.cliquer(".ver__link", "Voir les échecs");
      await g.attendre(250);
    },
  },
} satisfies Record<string, Scenario>);

// --- V8 lot C : analyse d'impact (6.6-a à 6.6-e) ------------------------------------------------

/** La recette de la maquette, EX-PAI-012 modifiée et l'API Commandes passée en v2.5.0. */
function impact(): FakeCore {
  const core = sortie();
  ajouterContratCommandes(core);
  const contract = core.contracts.files.get("contracts/commandes.yaml");
  if (contract) {
    contract.version = "2.5.0";
    // L'endpoint que la comparaison dit ajouté.
    contract.operations.push({
      key: "GET /orders/{id}/tracking",
      method: "GET",
      path: "/orders/{id}/tracking",
      summary: "Suivre une commande",
      tag: "commandes",
    });
  }
  const anomalies = core.anomalies.projects[BOUTIQUE_TESTS];
  const tie = (id: string, test: string): void => {
    const a = anomalies?.get(id);
    if (!a) return;
    a.origin.test = test;
    a.origin.name = test.split("/").at(-1) ?? test;
  };
  tie("ANO-0040", "paiements/plusieurs-fois/Paiement en 3 fois");
  tie("ANO-0038", "commandes/Créer une commande");
  boutiqueReview(core.review, core.requirements, BOUTIQUE_TESTS);
  return core;
}

Object.assign(SCENARIOS, {
  "6.6-a": {
    description: "Exigence modifiée : bandeau, ancienne version, tests à revoir, anomalies (6.6-a)",
    setup: () => impact(),
    play: async (g: Gestes) => {
      await ouvrirExigence(g, "EX-PAI-012");
      await g.cliquer(".req__review button", "Voir l'ancienne version");
      await g.attendre(150);
    },
  },
  "6.6-b": {
    description: "Test à revoir : bandeau « Toujours valable · Comparer » et ⟲ (6.6-b)",
    setup: () => impact(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".row__name", "Créer une commande");
      await g.attendre(250);
    },
  },
  "6.6-c": {
    description: "Contrat comparé à sa version précédente (6.6-c)",
    setup: () => impact(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".contract-row__main", "API Commandes");
      await g.attendre(250);
    },
  },
  "6.6-d": {
    description: "Couverture par environnement, anomalies ouvertes sur leurs exigences (6.6-d)",
    setup: () => impact(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".reqs__row--all", "Toutes les exigences");
      await g.attendre(150);
      await g.cliquer("[role='tab']", "Couverture");
      await g.attendre(250);
    },
  },
  "6.6-e": {
    description: "Tests à revoir, par cause (6.6-e)",
    setup: () => impact(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".tree__review", "⟲");
      await g.attendre(250);
    },
  },
} satisfies Record<string, Scenario>);

// --- V9 lot A : agent (4.10-a à 4.10-e) ------------------------------------------------------

/** L'API Commandes de la maquette (v2.5.0, 4 opérations) et une clé au coffre. */
function agent(): FakeCore {
  const core = sortie();
  ajouterContratCommandes(core);
  const contract = core.contracts.files.get("contracts/commandes.yaml");
  if (contract) {
    contract.version = "2.5.0";
    const op = (method: string, path: string, summary: string) => ({
      key: `${method} ${path}`,
      method,
      path,
      summary,
      tag: "commandes",
    });
    contract.operations = [
      op("POST", "/orders", "Créer une commande"),
      op("GET", "/orders/{id}", "Lire une commande"),
      op("POST", "/orders/{id}/cancel", "Annuler une commande"),
      op("GET", "/orders", "Lister les commandes"),
    ];
  }
  core.agent.key = "sk-ant-api03-maquette-7f3c";
  return core;
}

async function genererContrat(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".contract-row__main", "API Commandes");
  await g.attendre(150);
  await actionContrat(g, "Générer des tests…");
  await g.attendre(150);
}

Object.assign(SCENARIOS, {
  "4.10-a": {
    description:
      "Générer des tests depuis un contrat : opérations, ce qui part chez Claude (4.10-a)",
    setup: () => agent(),
    play: async (g: Gestes) => {
      await genererContrat(g);
      document.querySelectorAll<HTMLInputElement>("dialog[open] .gen__op input")[3]?.click();
      await g.attendre(100);
    },
  },
  "4.10-b": {
    description: "Propositions de l'agent : cocher, aperçu, « Créer 3 tests » (4.10-b)",
    setup: () => agent(),
    play: async (g: Gestes) => {
      await genererContrat(g);
      document.querySelectorAll<HTMLInputElement>("dialog[open] .gen__op input")[3]?.click();
      await g.cliquer("dialog[open] button", "Générer");
      await g.attendre(250);
      const rows = document.querySelectorAll<HTMLInputElement>(".agt__row input");
      rows[3]?.click();
      await g.attendre(150);
    },
  },
  "4.10-c": {
    description: "Depuis une exigence : propositions par critère d'acceptation (4.10-c)",
    setup: () => agent(),
    play: async (g: Gestes) => {
      await ouvrirExigence(g, "EX-PAI-012");
      await g.cliquer(".req .page-bar button", "⋯");
      await g.cliquer("[role='menuitem']", "Générer des tests");
      await g.attendre(250);
    },
  },
  "4.10-d": {
    description: "Analyse d'un échec dans le run : cause, attendu et obtenu, actions (4.10-d)",
    setup: () => {
      const core = runCommandesV2();
      core.agent.key = "sk-ant-api03-maquette-7f3c";
      core.agent.analysis = {
        category: "product",
        confidence: "high",
        title: "La transition vers « expédiée » est refusée",
        explanation:
          "Le contrat permet de passer une commande payée à « expédiée » (200). Le service a répondu 409 : il attend encore la préparation, une étape que le contrat ne décrit pas.",
        expected: "status = 200",
        obtained: "409 · « transition refusée »",
        history: "réussi aux 6 envois précédents",
        suggestions: [
          { kind: "anomaly", label: "Créer une anomalie", assertion: null },
          {
            kind: "fixAssertion",
            label: "C'est le test : attendre 409",
            assertion: { target: "status", operator: "equals", value: "409" },
          },
          { kind: "rerun", label: "Relancer", assertion: null },
        ],
        sent: "Envoyé à Claude : l'étape, la requête et la réponse masquées, l'historique de l'étape.",
        model: "Claude Opus 5.5",
      };
      return core;
    },
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer('[role="treeitem"]', "commandes");
      await g.cliquer(".folder__name", "v2");
      await g.cliquer(".folder button", "Exécuter le dossier");
      await g.attendre(200);
      await g.cliquer(".run__name", "Changer le statut");
      await g.attendre(200);
      await g.cliquer(".run__side button", "Analyser avec l'agent");
      await g.attendre(250);
    },
  },
  "4.10-e": {
    description: "Préférences › Agent : clé au coffre, modèle, effort (4.10-e)",
    setup: () => agent(),
    play: async (g: Gestes) => {
      await g.touche(",", { ctrlKey: true });
      await g.cliquer(".preferences__section", "Agent");
      await g.attendre(150);
      await g.cliquer(".agent button", "Vérifier la clé");
      await g.attendre(150);
    },
  },
  "4.11-a": {
    description: "Note de qualité d'un test : points gagnés et à reprendre (4.11-a)",
    setup: () => qualite(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".row__name", "Commandes");
      await g.attendre(200);
      await g.cliquer(".folder__view", "Qualité");
      await g.attendre(200);
      await g.cliquer(".fq__open", "Commander et payer");
      await g.attendre(200);
      await g.cliquer(".test__bar .page-bar__more");
      await g.cliquer('[role="menuitem"]', "Qualité");
      await g.attendre(200);
    },
  },
  "4.11-b": {
    description: "Vue d'un dossier : notes et répartition (4.11-b)",
    setup: () => qualite(),
    play: async (g: Gestes) => {
      await ouvrirProjet(g);
      await g.cliquer(".row__name", "Commandes");
      await g.attendre(200);
      await g.cliquer(".folder__view", "Qualité");
      await g.attendre(250);
    },
  },
} satisfies Record<string, Scenario>);

/** V9 lot B (4.11) : « Commandes » et ses tests notés, comme la maquette. */
function qualite(): FakeCore {
  const core = agent();
  const wb = core.workbench;
  const a = (target: string, value: string | number) => ({
    id: target,
    target,
    operator: "equals" as const,
    value,
    origin: "manual" as const,
    enabled: true,
  });
  const duree = {
    id: "d",
    target: "responseTime",
    operator: "lessThan" as const,
    value: 800,
    origin: "manual" as const,
    enabled: true,
  };
  const json = (content: string) => ({
    kind: "json" as const,
    variants: [{ title: "", content, form: [], parts: [], file: "", contentType: "" }],
    selected: 0,
    other: "",
  });
  const test = (name: string, steps: [string, Parameters<typeof newRequest>[1]][]) => {
    const folder = `Commandes/${name}`;
    wb.folders.add(folder);
    steps.forEach(([step, o], i) => {
      wb.requests.set(`${folder}/${String(i + 1)}.yml`, newRequest(step, { seq: i + 1, ...o }));
    });
  };
  wb.folders.add("Commandes");
  test("Commander et payer", [
    [
      "Créer une commande",
      {
        method: "POST",
        url: "{{baseUrl}}/orders",
        body: json('{"sku":"SKU-42","price":"59.90"}'),
        assertions: [a("status", 201), a("body.status", "pending"), a("body.total", "59.90")],
        extractions: [{ name: "order.id", source: "body.id", enabled: true, scope: "runtime" }],
      },
    ],
    [
      "Payer la commande",
      {
        method: "POST",
        url: "{{baseUrl}}/payments/{{order.id}}",
        assertions: [a("status", 200), a("body.paid", "true"), a("body.order", "{{order.id}}")],
      },
    ],
  ]);
  test("Créer une commande valide", [
    [
      "Créer",
      {
        method: "POST",
        url: "{{baseUrl}}/orders",
        body: json('{"sku":"{{sku}}","qty":2}'),
        assertions: [a("status", 201), a("body.status", "pending"), duree],
      },
    ],
  ]);
  test("Annuler une commande payée", [
    [
      "Annuler",
      {
        method: "POST",
        url: "{{baseUrl}}/orders/{{order.id}}/cancel",
        assertions: [a("status", 409), a("body.error", "paid"), duree],
      },
    ],
  ]);
  test("Rembourser", [
    ["Rembourser", { method: "POST", url: "{{baseUrl}}/refunds", assertions: [a("status", 201)] }],
  ]);
  test("Lister les commandes", [["Lister", { url: "{{baseUrl}}/orders?status=pending" }]]);
  return core;
}

/** V9 lot C (3.6) : l'onglet « Sécurité » du contrat « API Commandes ». */
async function securite(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".contract-row__main", "API Commandes");
  await g.attendre(150);
  await actionContrat(g, "Sécurité…");
  await g.attendre(200);
}

Object.assign(SCENARIOS, {
  "3.6-a": {
    description: "Tests de sécurité : contrôles tirés du contrat, environnement (3.6-a)",
    setup: () => agent(),
    play: securite,
  },
  "3.6-b": {
    description: "Tests de sécurité : résultats, constats et échange (3.6-b)",
    setup: () => agent(),
    play: async (g: Gestes) => {
      await securite(g);
      await g.cliquer(".sec .page-bar button", "Lancer");
      await g.attendre(250);
    },
  },
} satisfies Record<string, Scenario>);

async function charge(g: Gestes): Promise<void> {
  await ouvrirProjet(g);
  await g.cliquer(".row__name", "Commandes");
  await g.attendre(200);
  await g.cliquer('.row:has([data-path="Commandes/Commander et payer"]) .row__more');
  await g.attendre(100);
  await g.cliquer('[role="menuitem"]', "Charge…");
  await g.attendre(250);
}

Object.assign(SCENARIOS, {
  "5.4-a": {
    description: "Tests de charge : profil et seuils d'un test (5.4-a)",
    setup: () => qualite(),
    play: charge,
  },
  "5.4-b": {
    description: "Tests de charge : chiffres, courbes, seuil dépassé, étapes (5.4-b)",
    setup: () => qualite(),
    play: async (g: Gestes) => {
      await charge(g);
      await g.cliquer(".chg .page-bar button", "Lancer la charge");
      await g.attendre(300);
    },
  },
} satisfies Record<string, Scenario>);
