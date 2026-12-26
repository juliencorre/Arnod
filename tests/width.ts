/**
 * Largeur d'un volet, pour ce qui s'écourte à l'étroit (`useNarrow`). happy-dom ne mesure rien :
 * chaque élément observé reçoit la même largeur. Se défait par `vi.unstubAllGlobals()`.
 */
import { vi } from "vitest";

export function stubWidth(width: number): void {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly notify: (entries: unknown[]) => void) {}
      observe(): void {
        this.notify([{ contentRect: { width } }]);
      }
      unobserve(): void {
        return;
      }
      disconnect(): void {
        return;
      }
    },
  );
}
