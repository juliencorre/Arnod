/**
 * Libellés d'affichage de l'import (docs/plan-mvp-c-import-bruno.md) : formats, natures et
 * suites des éléments du rapport. Aucune règle : le cœur classe, l'interface nomme.
 */
import type {
  ImportCounts,
  ImportFormat,
  ImportItemKind,
  ImportItemStatus,
  ImportReportItem,
} from "@/types/ipc";

/** « collection Bruno », « contrat OpenAPI »… */
export const FORMAT_LABELS: Record<ImportFormat, string> = {
  bruno: "collection Bruno",
  openCollection: "projet Arnod ou OpenCollection",
  openApi: "contrat OpenAPI",
  postman: "collection Postman",
  soapui: "projet SoapUI",
};

/** Outil d'où vient l'import, au-dessus du contenu d'origine (« Avant · Bruno »). */
export const TOOL_NAMES: Record<ImportFormat, string> = {
  bruno: "Bruno",
  openCollection: "OpenCollection",
  openApi: "OpenAPI",
  postman: "Postman",
  soapui: "SoapUI",
};

/** Repère court d'une nature, en tête de ligne (« TESTS », « PRÉ-REQ. »…). */
export const KIND_TAGS: Record<ImportItemKind, string> = {
  tests: "TESTS",
  preRequest: "PRÉ-REQ.",
  postResponse: "SCRIPT",
  env: "ENV",
  auth: "AUTH",
  body: "CORPS",
  request: "REQUÊTE",
  assertion: "VÉRIF.",
  extraction: "EXTRACT.",
  option: "OPTION",
  groovy: "GROOVY",
  contract: "WSDL",
};

/** Suite donnée, à droite de la ligne. */
export const STATUS_LABELS: Record<ImportItemStatus, string> = {
  notRun: "exécuté à l'envoi",
  toFill: "à renseigner",
  toCheck: "à vérifier",
  skipped: "non importé",
  stored: "au coffre",
  accepted: "repris",
  replaced: "remplacé",
  verified: "vérifié",
  toRewrite: "à réécrire",
};

/** Phrase de tête de « Après · dans Arnod ». */
export const STATUS_HEADLINES: Record<ImportItemStatus, string> = {
  notRun: "Gardé dans le fichier, exécuté à chaque envoi.",
  toFill: "Variable locale, à renseigner.",
  toCheck: "Repris, à vérifier.",
  skipped: "Non importé.",
  stored: "Rangé dans le coffre du système.",
  accepted: "Repris sans ce script.",
  replaced: "Remplacé par une assertion.",
  verified: "Vérifié, exécuté à chaque envoi.",
  toRewrite: "Étape à réécrire.",
};

/**
 * Correspondances d'un projet SoapUI (2.3-e) : ce que devient chaque élément, et son compte dans
 * le rapport.
 */
export const SOAPUI_MAPPINGS: readonly {
  from: string;
  to: string;
  count: keyof ImportCounts;
}[] = [
  { from: "Interfaces WSDL", to: "contrats de service", count: "contracts" },
  { from: "TestSuites et TestCases", to: "dossiers et tests", count: "folders" },
  { from: "Étapes SOAP", to: "étapes SOAP", count: "requests" },
  { from: "Transferts de propriétés", to: "extractions", count: "extractions" },
  { from: "Assertions XPath, Contains", to: "assertions sans code", count: "assertions" },
  { from: "Scripts Groovy", to: "étapes à réécrire", count: "rewrites" },
];

/** Ligne d'une étape Groovy dans la liste : avec ou sans proposition. */
export function rewriteLabel(item: ImportReportItem): string {
  if (item.status !== "toRewrite") return STATUS_LABELS[item.status];
  const p = item.proposal;
  return p && p.total > 0 && p.covered === p.total && p.rows.length > 0
    ? "proposition"
    : "à la main";
}

/** Scripts Bruno (tests, avant la requête, après la réponse) : repris ou remplacés (AM42). */
export function isScript(item: ImportReportItem): boolean {
  return item.kind === "tests" || item.kind === "preRequest" || item.kind === "postResponse";
}

/** D'où vient l'élément choisi : « bloc tests », « script de test », « étape Groovy ». */
export function originLabel(item: ImportReportItem, format: ImportFormat): string {
  if (item.kind === "groovy") return "étape Groovy";
  if (item.block === null) return "";
  if (format === "postman" && item.block === "test") return "script de test";
  if (format === "postman" && item.block === "prerequest") return "script d'avant la requête";
  return `bloc ${item.block}`;
}

/** « ? » du rapport : ce que devient chaque élément, et ce qui n'est pas touché. */
export function reportHelp(format: ImportFormat): string[] {
  switch (format) {
    case "soapui":
      return [
        "Le fichier SoapUI d'origine n'est pas modifié : Arnod écrit le projet au format OpenCollection, les contrats WSDL dans contracts/.",
        "Les scripts « Setup » et « TearDown » deviennent des étapes « Avant » et « Après » du dossier.",
        "Le script d'origine d'une étape Groovy reste dans ce rapport.",
      ];
    case "postman":
      return [
        "Les fichiers Postman d'origine ne sont pas modifiés : Arnod écrit le projet au format OpenCollection.",
        "L'authentification de la collection est reprise par chaque requête qui n'en a pas. Les dossiers restent des dossiers, dans le même ordre.",
        "Les environnements trouvés à côté de la collection deviennent ceux du projet, leurs valeurs secrètes vont au coffre.",
        "Un script gardé s'exécute déjà : « Marquer comme vérifié » retire seulement son repère.",
      ];
    default:
      return [
        "Les fichiers .bru d'origine ne sont pas modifiés : Arnod écrit le projet au format OpenCollection.",
        "bruno.json devient le projet, collection.bru ses réglages (authentification, en-têtes), folder.bru ceux de chaque dossier ; l'ordre seq est gardé.",
        "Les environnements Bruno deviennent ceux du projet ; vars:secret et .env vont en variables locales, au coffre du système, jamais dans Git.",
        "Les assertions et extractions sont reprises sans code ; un script gardé s'exécute à chaque envoi, avant la requête ou après la réponse.",
      ];
  }
}

/**
 * Contenu d'origine tel qu'il s'écrit dans le fichier `.bru` (« tests { … } ») ; un script
 * Postman, tel quel.
 */
export function originalBlock(
  item: ImportReportItem,
  format: ImportFormat = "bruno",
): string | null {
  if (item.code === null) return null;
  if (item.block === null || format === "postman") return item.code;
  const body = item.code
    .split("\n")
    .map((line) => (line === "" ? line : `  ${line}`))
    .join("\n");
  return `${item.block} {\n${body}\n}`;
}
