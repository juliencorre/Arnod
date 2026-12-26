/**
 * Réponses aux étapes manuelles (V7 lot D1, 4.6-b, 4.6-c) : étapes en attente dans les runs
 * connus, celle ouverte dans la fenêtre « Répondre », envoi de la réponse au cœur. Le run se met à
 * jour par `arnod://run`.
 */
import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { ipc } from "@/lib/ipc";
import { pendingManual } from "@/lib/manual";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ManualVerdict } from "@/types/ipc";

export const useManualStore = defineStore("manual", () => {
  const workbench = useWorkbenchStore();
  /** Étape montrée par la fenêtre « Répondre » (run, ligne). */
  const shown = ref<{ runId: string; index: number } | null>(null);

  /** Commentaires en cours d'écriture : montrer autre chose ne les perd pas. */
  const comments = ref<Record<string, string>>({});
  const stepKey = (runId: string, index: number): string => `${runId}::${String(index)}`;

  const pending = computed(() => pendingManual(workbench.runs));

  /** L'étape ouverte, tant qu'elle attend encore. */
  const current = computed(() => {
    const s = shown.value;
    if (s === null) return null;
    return pending.value.find((p) => p.runId === s.runId && p.index === s.index) ?? null;
  });

  function open(runId: string, index: number): void {
    shown.value = { runId, index };
  }

  /** Ouvre la première étape en attente (barre d'état). */
  function openFirst(): void {
    const first = pending.value[0];
    if (first) open(first.runId, first.index);
  }

  function close(): void {
    shown.value = null;
  }

  function commentOf(runId: string, index: number): string {
    return comments.value[stepKey(runId, index)] ?? "";
  }

  function setComment(runId: string, index: number, text: string): void {
    comments.value[stepKey(runId, index)] = text;
  }

  async function answer(runId: string, index: number, verdict: ManualVerdict): Promise<void> {
    const projectId = pending.value.find((p) => p.runId === runId)?.projectId;
    await ipc.runManualAnswer(runId, index, { verdict, comment: commentOf(runId, index) });
    setComment(runId, index, "");
    if (shown.value?.runId === runId && shown.value.index === index) shown.value = null;
    // L'avancement arrive aussi par `arnod://run` ; relire tout de suite évite d'attendre.
    if (projectId !== undefined) workbench.follow(projectId, await ipc.runStatus(runId));
  }

  return { shown, pending, current, open, openFirst, close, commentOf, setComment, answer };
});
