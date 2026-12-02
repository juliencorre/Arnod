/**
 * État d'affichage de l'éditeur d'une requête, propre à la fenêtre (étude des parcours, X9) :
 * l'onglet ouvert, gardé (sans `KeepAlive`) pour le retrouver en revenant à l'onglet de zone qui
 * montre la requête, même quand un aperçu y a montré une autre requête entre-temps.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import type { EditorTab } from "@/lib/editorTabs";

export const useEditorViewStore = defineStore("editorView", () => {
  /** Onglet de l'éditeur choisi, par requête ouverte (clé de l'éditeur). */
  const tabs = ref<Record<string, EditorTab>>({});

  function tabOf(key: string): EditorTab | null {
    return tabs.value[key] ?? null;
  }

  function setTab(key: string, tab: EditorTab): void {
    tabs.value[key] = tab;
  }

  /** La requête a été renommée ou déplacée : son onglet la suit. */
  function move(from: string, to: string): void {
    const tab = tabs.value[from];
    if (tab === undefined || from === to) return;
    tabs.value[to] = tab;
    Reflect.deleteProperty(tabs.value, from);
  }

  return { tabs, tabOf, setTab, move };
});
