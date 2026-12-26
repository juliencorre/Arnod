/**
 * Étiquettes d'un test ou d'un dossier, modifiées sur place (étude des parcours, T9) : celles de son
 * dossier, que le cœur écrit dans `folder.yml`.
 */
import { computed, ref, watch, type Ref } from "vue";

import { useGuard } from "@/composables/useGuard";
import { findFolder } from "@/lib/tree";
import { useWorkbenchStore } from "@/stores/workbench";

export function useFolderTags(at: () => { projectId: string; path: string }): Ref<string[]> {
  const workbench = useWorkbenchStore();
  const guard = useGuard();
  const saved = computed(() => {
    const { projectId, path } = at();
    return findFolder(workbench.trees[projectId]?.tests ?? [], path)?.tags;
  });
  const tags = ref<string[]>([]);

  watch(
    saved,
    (now) => {
      tags.value = [...(now ?? [])];
    },
    { immediate: true },
  );
  watch(
    tags,
    (next) => {
      if (next.join("\u0000") === (saved.value ?? []).join("\u0000")) return;
      const { projectId, path } = at();
      guard(() => workbench.setFolderTags(projectId, path, [...next]));
    },
    { deep: true },
  );
  return tags;
}
