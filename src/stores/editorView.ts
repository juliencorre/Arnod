/**
 * État d'affichage de l'éditeur d'une requête, propre à la fenêtre (étude des parcours, X9) :
 * l'onglet ouvert de l'éditeur et celui du résultat, gardés (sans `KeepAlive`) pour les retrouver
 * en revenant à l'onglet de zone qui montre la requête, même quand un aperçu y a montré une autre
 * requête entre-temps.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import type { EditorTab } from "@/lib/editorTabs";
import type { ResultTab } from "@/lib/resultTabs";

export const useEditorViewStore = defineStore("editorView", () => {
  /** Onglet de l'éditeur choisi, par requête ouverte (clé de l'éditeur). */
  const tabs = ref<Record<string, EditorTab>>({});
  /** Onglet du résultat choisi, par requête ouverte (X2, X9). */
  const results = ref<Record<string, ResultTab>>({});

  function tabOf(key: string): EditorTab | null {
    return tabs.value[key] ?? null;
  }

  function setTab(key: string, tab: EditorTab): void {
    tabs.value[key] = tab;
  }

  function resultOf(key: string): ResultTab | null {
    return results.value[key] ?? null;
  }

  function setResult(key: string, tab: ResultTab): void {
    results.value[key] = tab;
  }

  /** La requête a été renommée ou déplacée : ses onglets la suivent. */
  function move(from: string, to: string): void {
    if (from === to) return;
    for (const map of [tabs.value, results.value] as Record<string, unknown>[]) {
      if (!(from in map)) continue;
      map[to] = map[from];
      Reflect.deleteProperty(map, from);
    }
  }

  return { tabs, results, tabOf, setTab, resultOf, setResult, move };
});
