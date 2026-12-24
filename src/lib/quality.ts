/**
 * Affichage de la note de qualité (docs/plan-v9.md, lot B, 4.11-a et 4.11-b) : le cœur calcule
 * la note, les points et les actions ; ici, seulement des textes et des comptes d'affichage.
 */
import type { FolderQuality, QualityMark, TestQuality } from "@/types/ipc";

export const GRADES = ["A", "B", "C", "D", "E"] as const;

/** Marque d'un critère, jamais la couleur seule. */
export const MARKS: Record<QualityMark, { glyph: string; text: string }> = {
  met: { glyph: "✓", text: "atteint" },
  partial: { glyph: "○", text: "en partie" },
  missed: { glyph: "✕", text: "manqué" },
};

/** « 68 / 100 ». */
export function scoreText(score: number): string {
  return `${String(score)} / 100`;
}

/** « 3 points à reprendre · +32 pts possibles », ou « Rien à reprendre ». */
export function toResume(q: TestQuality): string {
  const n = q.criteria.filter((c) => c.mark !== "met").length;
  if (n === 0) return "Rien à reprendre";
  const points = n === 1 ? "1 point à reprendre" : `${String(n)} points à reprendre`;
  return `${points} · +${String(100 - q.score)} pts possibles`;
}

/** « 5 tests · note moyenne B (67) », ou « Aucun test noté ». */
export function folderSummary(f: FolderQuality): string {
  const n = f.tests.length;
  if (n === 0 || f.average === undefined) return "Aucun test noté";
  const tests = n === 1 ? "1 test" : `${String(n)} tests`;
  return `${tests} · note moyenne ${f.grade ?? ""} (${String(f.average)})`;
}

/** « 2 tests sous C : « Rembourser » et « Lister ». » ; vide si aucun. */
export function belowC(f: FolderQuality): string {
  const low = f.tests.filter((t) => t.grade === "D" || t.grade === "E");
  if (low.length === 0) return "";
  const names = low.map((t) => `« ${t.name} »`);
  const list =
    names.length === 1
      ? (names[0] ?? "")
      : `${names.slice(0, -1).join(", ")} et ${names.at(-1) ?? ""}`;
  return low.length === 1
    ? `1 test sous C : ${list}.`
    : `${String(low.length)} tests sous C : ${list}.`;
}

/** Hauteur relative d'une barre de la répartition, de 0 à 1. */
export function barShare(f: FolderQuality, index: number): number {
  const max = Math.max(...f.distribution, 0);
  return max === 0 ? 0 : (f.distribution[index] ?? 0) / max;
}

/** Les tests triés par note, la plus basse d'abord (« Trier par note »). */
export function sortedByScore(tests: TestQuality[]): TestQuality[] {
  return [...tests].sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
}
