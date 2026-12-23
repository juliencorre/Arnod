/** Couleurs d'un workspace dans un menu « Changer la couleur ▸ » (S4, PA9). */
import type { MenuItem } from "@/components/ui/menu";
import { COLOR_LABELS } from "@/lib/format";
import type { WorkspaceColor } from "@/types/ipc";

const PREFIX = "color:";

/** Une entrée par couleur, celle du workspace cochée. */
export function colorItems(current: WorkspaceColor | undefined): MenuItem[] {
  return (Object.keys(COLOR_LABELS) as WorkspaceColor[]).map((color) => ({
    id: `${PREFIX}${color}`,
    label: COLOR_LABELS[color],
    checked: color === current,
    radio: true,
  }));
}

/** Couleur choisie ; `null` pour une autre entrée du menu. */
export function itemColor(id: string): WorkspaceColor | null {
  const color = id.slice(PREFIX.length);
  return id.startsWith(PREFIX) && color in COLOR_LABELS ? (color as WorkspaceColor) : null;
}
