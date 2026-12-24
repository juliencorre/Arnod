/**
 * Où des tests et des dossiers rejoignent la recette (docs/plan-glisser-partout.md, GP3, GP4, R2) : une
 * exigence ou un de ses critères, une campagne, un plan de test. Le cœur dit ce qui n'y gagnerait rien ;
 * ici, seulement de quoi le montrer. Pur.
 */
import { countLabel } from "@/lib/format";
import type { DropRefusals, SelectionRefusal, SelectionTarget } from "@/types/ipc";

export type RecetteTarget =
  /** `criterion` nul : l'exigence entière. */
  { kind: "requirement"; id: string; criterion: string | null } | SelectionTarget;

/** Ce qui distingue une cible d'une autre. */
export function targetKey(target: RecetteTarget): string {
  switch (target.kind) {
    case "requirement":
      return `exigence:${target.id}#${target.criterion ?? ""}`;
    case "campaign":
      return `campagne:${target.version}/${target.id}`;
    case "plan":
      return `plan:${target.id}`;
  }
}

/** Pourquoi une campagne ou un plan n'accepte pas ces tests ; `null` s'il les accepte. */
export function selectionRefusal(
  refusals: DropRefusals,
  target: SelectionTarget,
): SelectionRefusal | null {
  const found =
    target.kind === "plan"
      ? refusals.plans.find((plan) => plan.id === target.id)
      : refusals.campaigns.find(
          (campaign) => campaign.version === target.version && campaign.id === target.id,
        );
  return found?.reason ?? null;
}

/** Y déposer ces tests ne changerait rien, ou n'est pas possible (R2). */
export function isRefused(refusals: DropRefusals, target: RecetteTarget): boolean {
  if (target.kind !== "requirement") return selectionRefusal(refusals, target) !== null;
  const found = refusals.requirements.find((requirement) => requirement.id === target.id);
  if (!found) return false;
  return target.criterion === null || found.criteria.includes(target.criterion);
}

const nameOf = (path: string): string => path.split("/").at(-1) ?? path;

/** « « Rembourser » couvre EX-PAI-012 · C2. », « 3 tests couvrent EX-PAI-012. » */
export function coveredText(tests: string[], id: string, criterion: string | null): string {
  const target = criterion === null ? id : `${id} · ${criterion}`;
  const [only = ""] = tests;
  return tests.length === 1
    ? `« ${nameOf(only)} » couvre ${target}.`
    : `${String(tests.length)} tests couvrent ${target}.`;
}

/** « « Carte expirée » rejoint la campagne « Smoke ». », « 3 éléments rejoignent … » */
export function joinedText(paths: string[], target: string): string {
  const [only = ""] = paths;
  return paths.length === 1
    ? `« ${nameOf(only)} » rejoint ${target}.`
    : `${countLabel(paths.length, "élément", "éléments")} rejoignent ${target}.`;
}
