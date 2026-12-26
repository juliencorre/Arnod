/**
 * D'où vient une page (`PageBar`, docs/plan-meme-barre.md, R1) : ce qui la range, ouvert d'un clic.
 * Une page rangée nulle part ailleurs vient de son projet, qui mène à son accueil.
 */
import type { PageCrumb } from "@/components/ui/pageBar";
import { useGuard } from "@/composables/useGuard";
import { useProjectActions } from "@/composables/useProjectActions";
import { findFolder, parentPath } from "@/lib/tree";
import { useCatalogStore } from "@/stores/catalog";
import { useNavigationStore } from "@/stores/navigation";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ContentRef } from "@/types/ipc";

export function usePageCrumbs() {
  const catalog = useCatalogStore();
  const navigation = useNavigationStore();
  const windows = useWindowsStore();
  const workbench = useWorkbenchStore();
  const actions = useProjectActions();
  const guard = useGuard();

  function ofProject(projectId: string): PageCrumb {
    const name = catalog.projects.find((p) => p.id === projectId)?.name ?? "";
    return {
      label: name,
      title: `Accueil de ${name}`,
      open: () => {
        guard(() => actions.showHome(projectId, navigation.currentWorkspaceId, true));
      },
    };
  }

  /** Une page de l'application, sous son nom : un contrat, une exigence, une liste. */
  function ofPage(label: string, content: ContentRef, title = label): PageCrumb {
    return {
      label,
      title,
      open: () => {
        guard(() => windows.openSelection(content));
      },
    };
  }

  /** Le dossier qui range un test ou un dossier ; à la racine, son projet. */
  function ofFolder(projectId: string, path: string): PageCrumb[] {
    const above = parentPath(path);
    if (above === "") return [ofProject(projectId)];
    return [
      {
        label: above.split("/").at(-1) ?? above,
        title: above,
        open: () => {
          guard(() => workbench.openFolder(projectId, above));
        },
      },
    ];
  }

  /** Un test ou un dossier lui-même ; sans lien s'il n'existe plus. */
  function ofItem(projectId: string, path: string): PageCrumb {
    const node = findFolder(workbench.trees[projectId]?.tests ?? [], path);
    const open = (): void => {
      guard(() =>
        node?.test ? workbench.openTest(projectId, path) : workbench.openFolder(projectId, path),
      );
    };
    return { label: path.split("/").at(-1) ?? path, title: path, open: node ? open : undefined };
  }

  /** Ce qu'une exécution a joué : un dossier ou un test, après le dossier qui le range. */
  function ofRun(projectId: string, path: string): PageCrumb[] {
    if (path === "") return [ofProject(projectId)];
    return [...(parentPath(path) === "" ? [] : ofFolder(projectId, path)), ofItem(projectId, path)];
  }

  return { ofProject, ofPage, ofFolder, ofItem, ofRun };
}
