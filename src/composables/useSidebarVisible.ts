/**
 * Barre latérale de la fenêtre principale : possible, affichée, et les projets qu'elle montre
 * (docs/plan-requete-allegee.md, R7). La page d'un projet qu'elle montre ne répète pas son
 * environnement : il est déjà sous le nom du projet (1.2-h).
 */
import { computed } from "vue";

import { useCatalogStore } from "@/stores/catalog";
import { useNavigationStore } from "@/stores/navigation";
import { useWindowsStore } from "@/stores/windows";

export function useSidebarVisible() {
  const catalog = useCatalogStore();
  const navigation = useNavigationStore();
  const windows = useWindowsStore();

  /** Pas de barre latérale dans la gestion, dans le catalogue des étapes, ni détachée. */
  const possible = computed(
    () =>
      !windows.main?.sidebarDetached &&
      navigation.view.kind !== "manage" &&
      navigation.view.kind !== "steps",
  );
  /** Possible et pas masquée (Ctrl+\, 1.4-j). */
  const visible = computed(() => possible.value && !windows.sidebarHidden);

  /** Le projet est dans la barre latérale de cette fenêtre : le workspace ouvert le contient. */
  function shows(projectId: string): boolean {
    if (!visible.value) return false;
    const workspace = navigation.currentWorkspaceId;
    const listed = workspace === null ? catalog.projects : catalog.projectsOf(workspace);
    return listed.some((project) => project.id === projectId);
  }

  return { possible, visible, shows };
}
