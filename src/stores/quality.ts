/**
 * Note de qualité (docs/plan-v9.md, lot B, 4.11-a et 4.11-b) : le cœur note un test sur ses
 * fichiers, sans l'exécuter (R4) ; ce store garde les notes lues et ouvre l'action qui reprend un
 * critère. Il relit ce qu'il montre quand l'arborescence, une requête ou un contrat changent.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { events, ipc } from "@/lib/ipc";
import { useSidebarStore } from "@/stores/sidebar";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { FolderQuality, ProjectChange, QualityAction, TestQuality } from "@/types/ipc";

const key = (projectId: string, path: string) => `${projectId}::${path}`;

export const useQualityStore = defineStore("quality", () => {
  const tests = ref<Record<string, TestQuality | null>>({});
  const folders = ref<Record<string, FolderQuality>>({});
  let subscribed = false;

  async function loadTest(projectId: string, path: string): Promise<TestQuality | null> {
    const q = await ipc.qualityTest(projectId, path);
    tests.value[key(projectId, path)] = q;
    return q;
  }

  async function loadFolder(projectId: string, path: string): Promise<FolderQuality> {
    const f = await ipc.qualityFolder(projectId, path);
    folders.value[key(projectId, path)] = f;
    return f;
  }

  function testOf(projectId: string, path: string): TestQuality | null {
    return tests.value[key(projectId, path)] ?? null;
  }

  function folderOf(projectId: string, path: string): FolderQuality | null {
    return folders.value[key(projectId, path)] ?? null;
  }

  /** R4 : l'action d'un critère ouvre l'étape (sur une assertion ajoutée) ou le contrat. */
  async function act(projectId: string, action: QualityAction): Promise<void> {
    if (action.contract !== undefined) {
      await useWindowsStore().openSelection({
        kind: "contract",
        projectId,
        path: action.contract,
      });
      return;
    }
    if (action.assertion) await useSidebarStore().openNewAssertion(projectId, action.step);
    else await useWorkbenchStore().openRequest(projectId, action.step);
  }

  /** Relit les notes déjà montrées du projet. */
  async function refresh(projectId: string): Promise<void> {
    const prefix = `${projectId}::`;
    const jobs: Promise<unknown>[] = [];
    for (const k of Object.keys(tests.value))
      if (k.startsWith(prefix)) jobs.push(loadTest(projectId, k.slice(prefix.length)));
    for (const k of Object.keys(folders.value))
      if (k.startsWith(prefix)) jobs.push(loadFolder(projectId, k.slice(prefix.length)));
    await Promise.allSettled(jobs);
  }

  async function onProjectChange(change: ProjectChange): Promise<void> {
    if (change.scope !== "tree" && change.scope !== "request" && change.scope !== "contracts")
      return;
    await refresh(change.projectId);
  }

  async function subscribe(): Promise<void> {
    if (subscribed) return;
    subscribed = true;
    await events.onProject((change) => {
      void onProjectChange(change);
    });
  }

  return { tests, folders, loadTest, loadFolder, testOf, folderOf, act, refresh, subscribe };
});
