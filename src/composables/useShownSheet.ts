/**
 * Fiche affichée à droite d'une liste : celle de l'élément montré, une fois lue
 * (docs/plan-recette-courte.md, R6). D'ici là la précédente reste, au lieu d'un vide à chaque ligne
 * parcourue.
 */
import { ref, watch, type Ref } from "vue";

export function useShownSheet(source: {
  shown: () => string | null;
  /** Lit ce que montre sa fiche ; `null` : il n'y a rien à lire. */
  read: (id: string) => Promise<unknown> | null;
  /** Une fiche en a remplacé une autre, dont un bouton avait peut-être le curseur. */
  replaced: () => Promise<void> | undefined;
}): Readonly<Ref<string | null>> {
  const sheet = ref<string | null>(null);

  async function show(id: string | null): Promise<void> {
    const reading = id === null ? null : source.read(id);
    if (reading) {
      // Un échec se lit à sa place : la fiche relit son élément et dit pourquoi.
      await reading.catch(() => undefined);
      if (source.shown() !== id) return;
    }
    const opening = sheet.value === null;
    sheet.value = id;
    if (!opening) await source.replaced();
  }

  watch(source.shown, (id) => void show(id), { immediate: true });
  return sheet;
}
