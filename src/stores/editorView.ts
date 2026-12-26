/**
 * État d'affichage de la page d'une requête, propre à la fenêtre (étude des parcours, X9) :
 * l'onglet ouvert de l'envoi et celui de la réponse, gardés (sans `KeepAlive`) pour les retrouver
 * en revenant à l'onglet de zone qui montre la requête, même quand un aperçu y a montré une autre
 * requête entre-temps.
 *
 * Une erreur d'envoi se lit dans « Réponse » sans changer l'onglet choisi
 * (docs/plan-requete-allegee.md, R6) : elle passe devant jusqu'au prochain envoi, ou jusqu'à ce
 * qu'on choisisse un autre onglet (`left`).
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import type { EditorTab } from "@/lib/editorTabs";
import type { ResultTab } from "@/lib/resultTabs";

export const useEditorViewStore = defineStore("editorView", () => {
  /** Onglet de l'éditeur choisi, par requête ouverte (clé de l'éditeur). */
  const tabs = ref<Record<string, EditorTab>>({});
  /** Onglet de la réponse choisi, par requête ouverte (X2, X9). */
  const results = ref<Record<string, ResultTab>>({});
  /** Erreur d'envoi quittée pour un autre onglet, par requête ouverte (R6). */
  const left = ref<Record<string, unknown>>({});

  function tabOf(key: string): EditorTab | null {
    return tabs.value[key] ?? null;
  }

  function setTab(key: string, tab: EditorTab): void {
    tabs.value[key] = tab;
  }

  function resultOf(key: string): ResultTab | null {
    return results.value[key] ?? null;
  }

  /** Choisit un onglet de la réponse ; `trouble` : l'erreur d'envoi montrée à ce moment. */
  function setResult(key: string, tab: ResultTab, trouble: unknown = null): void {
    results.value[key] = tab;
    if (trouble !== null) left.value[key] = trouble;
  }

  /** L'erreur `trouble` passe devant l'onglet choisi : elle n'a pas encore été quittée. */
  function isAhead(key: string, trouble: unknown): boolean {
    return trouble !== null && left.value[key] !== trouble;
  }

  /**
   * Un envoi part, ou sa réponse arrive : l'erreur d'avant est oubliée, et « Réponses attendues »,
   * qui décrit le contrat et pas l'envoi, laisse sa place à « Réponse ».
   */
  function followSend(key: string): void {
    Reflect.deleteProperty(left.value, key);
    if (results.value[key] === "expected") results.value[key] = "response";
  }

  /** La requête a été renommée ou déplacée : ses onglets la suivent. */
  function move(from: string, to: string): void {
    if (from === to) return;
    for (const map of [tabs.value, results.value, left.value] as Record<string, unknown>[]) {
      if (!(from in map)) continue;
      map[to] = map[from];
      Reflect.deleteProperty(map, from);
    }
  }

  return {
    tabs,
    results,
    left,
    tabOf,
    setTab,
    resultOf,
    setResult,
    isAhead,
    followSend,
    move,
  };
});
