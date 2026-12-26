/**
 * Un volet est-il plus étroit que `rem` ? Les seuils sont en rem : ils suivent la taille de texte
 * choisie dans les préférences. `false` tant qu'il n'est pas mesuré.
 *
 * Mesuré ici plutôt que par une requête de conteneur : `container-type` fait de l'élément, dans
 * certains moteurs, le repère de ses menus en position fixe, qui s'ouvriraient à côté.
 */
import { onBeforeUnmount, readonly, ref, watch, type Ref } from "vue";

export function useNarrow(element: () => HTMLElement | null, rem: number): Readonly<Ref<boolean>> {
  const narrow = ref(false);
  const observer =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver((entries) => {
          const width = entries[0]?.contentRect.width;
          if (width === undefined || width <= 0) return;
          const unit = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
          narrow.value = width < rem * unit;
        });

  watch(
    element,
    (now) => {
      observer?.disconnect();
      if (now) observer?.observe(now);
    },
    { immediate: true, flush: "post" },
  );
  onBeforeUnmount(() => observer?.disconnect());
  return readonly(narrow);
}
