/**
 * Recette (docs/plan-v7.md), lot A : affichage des produits et versions (pur). Le cœur décide
 * (ordre, identifiants, version retenue) ; ici, on met en mots.
 */
import type { StateTone } from "@/components/ui/stateTag";
import type { ContractPin, Product, ProductVersion, ProductVersionState } from "@/types/ipc";

/** Libellé d'un état (6.1-a). */
export const STATE_LABELS: Record<ProductVersionState, string> = {
  planned: "prévue",
  inProgress: "en cours",
  delivered: "livrée",
};

export const STATE_TONES: Record<ProductVersionState, StateTone> = {
  planned: "neutral",
  inProgress: "current",
  delivered: "ok",
};

/** `2026-12-13` → `13/12`. */
export function shortDate(date: string): string {
  const [, month, day] = date.split("-");
  return month && day ? `${day}/${month}` : date;
}

/** Colonne « Dates » de 6.1-a : « validée le 12/10 · livrée le 20/10 », « échéance 15/11 ». */
export function versionDates(version: ProductVersion): string {
  const parts: string[] = [];
  if (version.validated) parts.push(`validée le ${shortDate(version.validated)}`);
  if (version.delivered) parts.push(`livrée le ${shortDate(version.delivered)}`);
  else if (version.due) parts.push(`échéance ${shortDate(version.due)}`);
  return parts.join(" · ");
}

/** Nom court d'un contrat : `contracts/commandes.yaml` → `commandes`. */
export function contractName(pin: ContractPin): string {
  const file = pin.file.split("/").at(-1) ?? pin.file;
  return file.replace(/\.(ya?ml|json|wsdl)$/i, "");
}

/** « commandes v2.4.0 » ; une version vide n'est pas écrite. */
export function contractLabel(pin: ContractPin): string {
  const name = contractName(pin);
  if (!pin.version) return name;
  return `${name} ${pin.version.startsWith("v") ? pin.version : `v${pin.version}`}`;
}

/** Version à proposer d'abord : celle en cours, sinon la dernière. */
export function currentVersion(product: Product | null): ProductVersion | null {
  const versions = product?.versions ?? [];
  return versions.find((v) => v.state === "inProgress") ?? versions.at(-1) ?? null;
}

/** Position d'une version (6.1-b) : « après Lot remboursement · avant v3.1 ». */
export function versionPosition(product: Product, id: string): string {
  const index = product.versions.findIndex((v) => v.id === id);
  if (index < 0) return "";
  const before = product.versions[index - 1];
  const after = product.versions[index + 1];
  const parts: string[] = [];
  if (before) parts.push(`après ${before.number}`);
  if (after) parts.push(`avant ${after.number}`);
  return parts.length > 0 ? parts.join(" · ") : "seule version";
}

/** Sous-titre d'un produit (6.1-a) : « 5 versions métier ». */
export function productSummary(product: Product): string {
  const n = product.versions.length;
  return n === 0 ? "aucune version métier" : `${String(n)} version${n > 1 ? "s" : ""} métier`;
}

/** Numéro proposé pour la version suivante : « v3.1 » → « v3.2 », sinon vide. */
export function nextNumber(product: Product): string {
  const last = product.versions.at(-1)?.number ?? "";
  const match = /^(.*?)(\d+)$/.exec(last);
  if (!match) return product.versions.length === 0 ? "v1" : "";
  const [, prefix = "", digits = "0"] = match;
  return `${prefix}${String(Number(digits) + 1)}`;
}
