/**
 * Faux catalogue des étapes (docs/plan-accueil-non-classes.md) : la définition
 * REST intégrée, telle que `steps_catalog` la renvoie, et une reconnaissance
 * simplifiée (le vrai comportement est testé côté Rust). V6 lot A : les natures de
 * l'index embarqué (`src-tauri/steps/index.json`, lu tel quel), l'épinglage par projet, les
 * nouveautés et « Vérifier maintenant ».
 */
import type {
  CommandError,
  Detection,
  StepCatalog,
  StepCheck,
  StepField,
  StepNature,
  StepRule,
  StepRunResult,
  UiRecording,
} from "@/types/ipc";

import INDEX from "../src-tauri/steps/index.json";

export const REST: StepNature = {
  format: 1,
  id: "rest",
  version: "1.0.0",
  name: "REST",
  title: "Une requête HTTP",
  noun: "requête",
  description:
    "Appelle une API par HTTP : méthode, adresse, corps. Les assertions portent sur le statut, les en-têtes, le corps et la durée.",
  family: "calls",
  publisher: "Arnod",
  engine: { kind: "builtin", id: "http", abi: 1 },
  action: "Envoyer",
  subject: { key: "url", label: "Adresse", placeholder: "https://…" },
  detect: [{ kind: "url", schemes: ["http", "https"], methodField: "method" }, { kind: "curl" }],
  form: [
    {
      key: "method",
      label: "Méthode",
      kind: "choice",
      default: "GET",
      placeholder: null,
      hint: null,
      options: ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"],
      visibleWhen: null,
    },
    {
      key: "headers",
      label: "En-têtes",
      kind: "multiline",
      default: null,
      placeholder: "Nom: valeur, une ligne par en-tête",
      hint: null,
      options: [],
      visibleWhen: null,
    },
    {
      key: "bodyType",
      label: "Type du corps",
      kind: "choice",
      default: "JSON",
      placeholder: null,
      hint: null,
      options: ["JSON", "XML", "Texte"],
      visibleWhen: { key: "method", in: ["POST", "PUT", "PATCH"] },
    },
    {
      key: "body",
      label: "Corps",
      kind: "multiline",
      default: null,
      placeholder: "{ … }",
      hint: null,
      options: [],
      visibleWhen: { key: "method", in: ["POST", "PUT", "PATCH"] },
    },
  ],
  origin: "builtin",
  runnable: true,
  trial: true,
  inProject: true,
  pinned: null,
  update: false,
  new: false,
  reviewed: true,
  projects: 0,
  requires: ["Réseau : l'adresse de la requête"],
  repository: null,
};

/** Natures toujours dans un projet (`index::ALWAYS`). */
const ALWAYS = ["rest", "soap", "script"];
/** Moteurs déjà livrés (`READY_ENGINES`). */
const READY = ["http", "soap", "script", "batch", "ui", "ssh"];
/** Modules WebAssembly embarqués dans le cœur (`steps::run::MODULES`, V6 lot B). */
const MODULES = ["sql.wasm", "kafka.wasm", "grpc.wasm"];

/** Version tenue pour vue sur un poste neuf (`FIRST_SEEN`). */
const FIRST_SEEN = "2026.11.01";

/** Champ de l'index, complété des valeurs par défaut du cœur (serde `default`). */
function field(raw: object): StepField {
  const f = raw as Partial<StepField> & Pick<StepField, "key" | "label" | "kind">;
  return {
    key: f.key,
    label: f.label,
    kind: f.kind,
    default: f.default ?? null,
    placeholder: f.placeholder ?? null,
    hint: f.hint ?? null,
    options: f.options ?? [],
    visibleWhen: f.visibleWhen ?? null,
  };
}

function rule(raw: StepRule | { kind: "url"; schemes: string[] }): StepRule {
  return raw.kind === "url" && !("methodField" in raw) ? { ...raw, methodField: null } : raw;
}

/** Version `x.y.z` plus ancienne (`index::older`). */
function older(a: string, b: string): boolean {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

/** État du faux catalogue : épinglage par projet, nouveautés vues, provenance de l'index. */
export interface FakeSteps {
  pins: Record<string, Record<string, string>>;
  seen: string | null;
  checkedAt: number | null;
  origin: "embedded" | "downloaded";
  /** Réponse de « Vérifier maintenant ». */
  check: StepCheck;
  /**
   * Enregistrement IHM en cours (V6 lot D1) : un test y ajoute les gestes « faits » dans le
   * navigateur, puis les diffuse par `arnod://ihm-enregistrement`.
   */
  recording: UiRecording | null;
  /** Natures dont le moteur n'est pas livré (« à venir ») : toutes le sont depuis le lot G. */
  notReady: string[];
}

export function createFakeSteps(): FakeSteps {
  return {
    pins: {},
    seen: null,
    checkedAt: null,
    origin: "embedded",
    check: {
      outcome: "notConfigured",
      message:
        "La source du catalogue n'est pas configurée dans cette version d'Arnod : les définitions intégrées servent.",
    },
    recording: null,
    notReady: [],
  };
}

/** Catalogue vu depuis `project` (`steps::build`). */
export function stepCatalog(fs: FakeSteps, project: string | null): StepCatalog {
  const seen = fs.seen ?? FIRST_SEEN;
  const pins = project === null ? {} : (fs.pins[project] ?? {});
  const natures: StepNature[] = [structuredClone(REST)];
  for (const entry of INDEX.natures) {
    const always = ALWAYS.includes(entry.id);
    const pinned = always ? null : (pins[entry.id] ?? null);
    const engine = entry.engine as StepNature["engine"];
    const embedded = engine.kind === "wasm" && MODULES.includes(engine.module);
    natures.push({
      format: entry.format,
      id: entry.id,
      version: entry.version,
      name: entry.name,
      title: entry.title,
      noun: entry.noun,
      description: entry.description,
      family: entry.family as StepNature["family"],
      publisher: entry.publisher,
      engine,
      action: entry.action,
      subject: { ...entry.subject },
      detect: ("detect" in entry ? (entry.detect as StepRule[]) : []).map(rule),
      form: ("form" in entry ? (entry.form as object[]) : []).map(field),
      ...("network" in entry ? { network: entry.network } : {}),
      ...("files" in entry ? { files: entry.files } : {}),
      origin: always ? "builtin" : "catalog",
      runnable:
        !fs.notReady.includes(entry.id) &&
        (engine.kind === "builtin" ? READY.includes(engine.id) : embedded),
      // Batch (V6 lot B2) et SFTP (lot G) s'essaient, comme une nature dont le module est embarqué.
      trial: embedded || (engine.kind === "builtin" && ["batch", "ssh"].includes(engine.id)),
      inProject: always || pinned !== null,
      pinned,
      update: pinned !== null && older(pinned, entry.version),
      new: entry.since > seen,
      reviewed: entry.reviewed,
      projects: entry.projects,
      requires: entry.requires,
      repository: "repository" in entry ? (entry.repository ?? null) : null,
    });
  }
  return {
    source: {
      name: INDEX.source,
      updated: INDEX.version,
      origin: fs.origin,
      configured: fs.check.outcome !== "notConfigured",
      checkedAt: fs.checkedAt,
    },
    natures,
  };
}

/** Catalogue du poste, sans projet. */
export const STEP_CATALOG: StepCatalog = stepCatalog(createFakeSteps(), null);

/**
 * Nature Kafka (V6 lot E, NA3) : « Publier » rend la partition et la position du message ;
 * « Attendre » rend le message qui correspond, sauf une condition sur « CANCELLED », qu'aucun
 * message ne remplit (le cœur joue le vrai protocole, testé côté Rust).
 */
function runKafka(topic: string, values: Record<string, string>): StepRunResult {
  const key = values.key ?? "";
  if (values.mode === "Publier") {
    return {
      ok: true,
      summary: "Publié · partition 0 · offset 41 · 9 ms",
      table: {
        columns: ["Topic", "Partition", "Offset", "Clé"],
        rows: [[topic, "0", "41", key]],
        total: 1,
        truncated: false,
      },
      durationMs: 9,
    };
  }
  const condition = values.match ?? "";
  if (/CANCELLED/.test(condition)) {
    return {
      ok: false,
      summary: "Échec",
      message: `Aucun message où ${condition} sur « ${topic} » en 30,0 s (3 messages lus). Dernier lu : {"id":"ord_8812","status":"PAID"}`,
      durationMs: 30_000,
    };
  }
  return {
    ok: true,
    summary: "Message reçu · partition 0 · offset 41 · 1,2 s · 3 lus",
    table: {
      columns: ["Partition", "Offset", "Clé", "Contenu"],
      rows: [["0", "41", key || "ord_8812", '{"id":"ord_8812","status":"PAID","total":129.9}']],
      total: 1,
      truncated: false,
    },
    durationMs: 1200,
  };
}

/**
 * Nature gRPC (V6 lot F, NA4) : la réponse de `boutique.Stock/Reserve` en JSON ; une méthode
 * « Annuler » rend NOT_FOUND, un fichier .proto vide est refusé (le cœur joue le vrai protocole,
 * testé côté Rust).
 */
function runGrpc(values: Record<string, string>): StepRunResult {
  if ((values.proto ?? "").trim() === "") {
    return {
      ok: false,
      summary: "Échec",
      message: "Aucun fichier .proto : écrivez le chemin du contrat dans « Fichier .proto ».",
      durationMs: 0,
    };
  }
  if (/Annuler/.test(values.method ?? "")) {
    return {
      ok: false,
      summary: "Échec",
      message: "NOT_FOUND (5) : réservation absente.",
      code: "NOT_FOUND (5)",
      durationMs: 7,
    };
  }
  return {
    ok: true,
    summary: "OK · ReserveReply · 14 ms",
    output: JSON.stringify(
      { reservationId: "R-42", state: "RESERVED", totalCents: "12990", slots: [1, 2] },
      null,
      2,
    ),
    durationMs: 14,
  };
}

/**
 * « Exécuter » une nature du catalogue (`steps_run`, V6 lot B) : lignes d'exemple de la table
 * `orders` ; une table « absente » donne l'erreur SQLSTATE 42P01, une variable `{{…}}` est
 * refusée comme dans le cœur.
 */
export function runStep(
  subject: string,
  values: Record<string, string>,
  nature = "sql",
): StepRunResult {
  const variable = [subject, ...Object.values(values)].join(" ").match(/\{\{[^}]*\}\}/)?.[0];
  if (variable !== undefined) {
    return {
      ok: false,
      summary: "Échec",
      message: `« ${variable} » : une variable ne se remplace que dans un projet. Écrivez la valeur pour l'essai.`,
      durationMs: 0,
    };
  }
  if (nature === "batch") return runBatch(subject, values);
  if (nature === "kafka") return runKafka(subject, values);
  if (nature === "grpc") return runGrpc(values);
  if (nature === "sftp") return runSftp(subject, values);
  if (/absente/i.test(subject)) {
    return {
      ok: false,
      summary: "Échec",
      message: "La relation « absente » n'existe pas.",
      code: "42P01",
      durationMs: 4,
    };
  }
  return {
    ok: true,
    summary: "2 lignes · 12 ms",
    table: {
      columns: ["id", "status", "total"],
      rows: [
        ["42", "PAID", "129.90"],
        ["43", "PENDING", null],
      ],
      total: 2,
      truncated: false,
    },
    durationMs: 12,
  };
}

/**
 * SFTP (V6 lot G) : « Lire » rend le contenu de `/sortant/factures.csv`, un autre chemin
 * n'existe pas ; « Déposer » réussit si « Fichier du projet » est rempli.
 */
function runSftp(subject: string, values: Record<string, string>): StepRunResult {
  const path = subject.trim().replace(/^sftp:\/\/[^/]*/i, "");
  const fromSubject = /^sftp:\/\//i.test(subject.trim());
  if (!fromSubject && (values.host ?? "").trim() === "") {
    return {
      ok: false,
      summary: "Échec",
      message: "Serveur vide : écrivez hôte ou hôte:port.",
      durationMs: 0,
    };
  }
  if (values.mode === "Déposer") {
    if ((values.file ?? "").trim() === "") {
      return {
        ok: false,
        summary: "Échec",
        message: "Fichier du projet vide : écrivez le chemin du fichier à déposer.",
        durationMs: 0,
      };
    }
    return { ok: true, summary: "Déposé · 14 octets · 38 ms", durationMs: 38 };
  }
  if (path !== "/sortant/factures.csv") {
    return {
      ok: false,
      summary: "Échec",
      message: `« ${path} » n'existe pas sur le serveur.`,
      durationMs: 31,
    };
  }
  return {
    ok: true,
    summary: "Lu · 33 octets · 31 ms",
    message: "Première connexion à sftp.recette.local : clé ssh-ed25519 SHA256:q8Yd… retenue.",
    output: "numero;montant\nF-2026-001;120,00\n",
    durationMs: 31,
  };
}

/**
 * Batch (V6 lot B2) : `exit N` rend ce code, tout autre commande réussit et rend son texte en
 * sortie ; « Un serveur SSH » (lot G) demande un serveur, comme dans le cœur.
 */
function runBatch(subject: string, values: Record<string, string>): StepRunResult {
  if (values.where === "Un serveur SSH" && (values.host ?? "").trim() === "") {
    return {
      ok: false,
      summary: "Échec",
      message: "Serveur vide : écrivez hôte ou hôte:port.",
      durationMs: 0,
    };
  }
  const code = Number(/^exit (\d+)$/.exec(subject.trim())?.[1] ?? "0");
  const expected = Number(values.exitCode?.trim() || "0");
  const output = `${subject.replace(/^echo /, "")}\n`;
  if (code !== expected) {
    return {
      ok: false,
      summary: "Échec",
      message: `Code de sortie ${String(code)}, ${String(expected)} attendu.`,
      code: String(code),
      output: "",
      durationMs: 40,
    };
  }
  return {
    ok: true,
    summary: `Code de sortie ${String(code)} · 1,2 s`,
    code: String(code),
    output,
    durationMs: 1240,
  };
}

/** Capture IHM de repli (PNG 1 × 1 transparent) quand le scénario n'en donne pas. */
export const BLANK_CAPTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

/** Commandes `steps_catalog`, `steps_check`, `steps_seen`, `steps_pin`, `steps_run` ; `undefined` sinon. */
export function handleSteps(fs: FakeSteps, cmd: string, args: Record<string, unknown>): unknown {
  const project = typeof args.project === "string" ? args.project : null;
  switch (cmd) {
    case "steps_catalog":
      return stepCatalog(fs, project);
    case "steps_check":
      if (fs.check.outcome !== "notConfigured") fs.checkedAt = Date.parse("2026-12-09T08:12:00Z");
      return structuredClone(fs.check);
    case "steps_seen":
      fs.seen = INDEX.version;
      return null;
    case "steps_pin": {
      if (project === null) throw new Error("projet attendu");
      const nature = String(args.nature);
      if (ALWAYS.includes(nature)) {
        const error: CommandError = {
          kind: "invalidRequest",
          message: `La nature « ${nature} » est toujours dans le projet.`,
        };
        throw error;
      }
      const pins = Object.entries(fs.pins[project] ?? {}).filter(([id]) => id !== nature);
      if (typeof args.version === "string") pins.push([nature, args.version]);
      fs.pins[project] = Object.fromEntries(pins);
      return stepCatalog(fs, project);
    }
    case "ui_record_start": {
      const url = String(args.url).trim();
      const refuse = (message: string): never => {
        const error: CommandError = { kind: "invalidRequest", message };
        throw error;
      };
      if (fs.recording !== null)
        refuse("Un enregistrement est déjà en cours : arrêtez-le d'abord.");
      if (url === "") refuse("Écrivez d'abord l'adresse de la page à ouvrir.");
      fs.recording = { actions: [{ kind: "open", value: url }], secrets: [], closed: false };
      return "Chrome 131";
    }
    case "ui_record_stop": {
      const done = fs.recording ?? { actions: [], secrets: [], closed: true };
      fs.recording = null;
      return structuredClone(done);
    }
    case "steps_run":
      return runStep(
        String(args.subject),
        (args.values ?? {}) as Record<string, string>,
        String(args.nature),
      );
    default:
      return undefined;
  }
}

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

/**
 * Mots d'une commande, guillemets simples ou doubles retirés, fins de ligne échappées comprises,
 * même devenues des espaces dans un champ d'une ligne (version simplifiée du cœur).
 */
function words(text: string): string[] {
  return [...text.replace(/(^|\s)\\(?=\s|$)/g, "$1").matchAll(/'([^']*)'|"([^"]*)"|(\S+)/g)].map(
    (m) => m[1] ?? m[2] ?? m[3] ?? "",
  );
}

/** Commande cURL : `-X`, `-H`, `-d`/`--data*`, adresse ; jeton retiré, `--compressed` signalée. */
function detectCurl(input: string): Detection | null {
  const all = words(input);
  if (all[0] !== "curl") return null;
  let method: string | null = null;
  let url = "";
  const headers: string[] = [];
  let body = "";
  const secrets: { name: string; value: string; header: string }[] = [];
  const ignored: { option: string; reason: string }[] = [];
  for (let i = 1; i < all.length; i++) {
    const word = all[i] ?? "";
    if (word === "-X") method = (all[++i] ?? "").toUpperCase();
    else if (word === "-H") {
      let header = all[++i] ?? "";
      const colon = header.indexOf(":");
      const value = colon < 0 ? "" : header.slice(colon + 1).trim();
      const isAuth = header.slice(0, Math.max(colon, 0)).trim().toLowerCase() === "authorization";
      if (isAuth && value.toLowerCase().startsWith("bearer ")) {
        secrets.push({ name: "token", value: value.slice(7).trim(), header: "Authorization" });
        header = "Authorization: Bearer {{token}}";
      }
      headers.push(header);
    } else if (word === "-d" || word.startsWith("--data")) body = all[++i] ?? "";
    else if (word === "--compressed")
      ignored.push({
        option: word,
        reason: "Arnod reçoit la réponse sans compression, il n'y a rien à régler",
      });
    else if (!word.startsWith("-")) url = word;
  }
  if (url === "") return null;
  const values: Record<string, string> = { method: method ?? (body === "" ? "GET" : "POST") };
  if (headers.length > 0) values.headers = headers.join("\n");
  if (body !== "") {
    values.bodyType = headers.some((h) => /json/i.test(h)) ? "JSON" : "Texte";
    values.body = body;
  }
  return { nature: "rest", subject: url, values, curl: { secrets, ignored } };
}

/** `[MÉTHODE ]http(s)://hôte…` : REST ; `grpc://` : gRPC ; `sftp://` : SFTP ; SQL d'après son premier mot ; autre texte : aucune nature. */
export function detect(input: string): Detection | null {
  if (input.trim().startsWith("curl ")) return detectCurl(input.trim());
  if (/^grpc:\/\//i.test(input.trim()))
    return { nature: "grpc", subject: input.trim(), values: {} };
  if (/^sftp:\/\//i.test(input.trim()))
    return { nature: "sftp", subject: input.trim(), values: {} };
  if (/^(select|insert|update|delete|with)\b/i.test(input.trim())) {
    return { nature: "sql", subject: input.trim(), values: {} };
  }
  let subject = input.trim();
  const values: Record<string, string> = {};
  const [first, ...rest] = subject.split(/\s+/);
  if (first !== undefined && METHODS.includes(first.toUpperCase()) && rest.length > 0) {
    values.method = first.toUpperCase();
    subject = rest.join(" ");
  }
  return /^https?:\/\/[^/\s]+/i.test(subject) ? { nature: "rest", subject, values } : null;
}
