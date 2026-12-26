/**
 * Règles d'affichage de la réponse d'une requête (docs/plan-requete-allegee.md, R3, R6), pures
 * (`lib/resultTabs`), temps écoulé d'un envoi (5.1-a) et onglet gardé par requête (`editorView`).
 */
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { formatElapsed } from "@/lib/format";
import { openResultTab, placementItems, resultTabLabel, resultTabs } from "@/lib/resultTabs";
import { useEditorViewStore } from "@/stores/editorView";

const NONE = { expected: false, documented: false, played: false, trouble: false };

describe("onglets de la réponse (R3, R6, RA6)", () => {
  it("trois onglets, les mêmes dans tous les états ; le reste sous « ⋯ »", () => {
    expect(resultTabs({ expected: false })).toEqual({
      shown: ["response", "assertions", "variables"],
      more: ["sent", "timeline", "history"],
    });
    // Un endpoint, ou une requête qui en a : ses réponses attendues aussi.
    expect(resultTabs({ expected: true }).more).toEqual([
      "sent",
      "timeline",
      "history",
      "expected",
    ]);
    // Dans sa fenêtre, la réponse ne montre que ce qu'elle a reçu (RA12).
    expect(resultTabs({ expected: false, detached: true }).shown).toEqual([
      "response",
      "assertions",
    ]);
    // Dans la rangée, à côté de « Réponse », « Réponses attendues » s'abrège.
    expect(resultTabLabel("expected")).toBe("Attendues");
    expect(resultTabLabel("timeline")).toBe("Chronologie");
  });

  it("onglet ouvert : le dernier choisi ; à défaut Réponse, jamais Assertions d'office (R6)", () => {
    expect(openResultTab(null, NONE)).toBe("response");
    expect(openResultTab(null, { ...NONE, played: true })).toBe("response");
    expect(openResultTab("timeline", { ...NONE, played: true })).toBe("timeline");
    expect(openResultTab("assertions", { ...NONE, played: true })).toBe("assertions");
    // Un endpoint jamais envoyé s'ouvre sur ses réponses attendues, s'il en a d'écrites (RA6).
    expect(openResultTab(null, { ...NONE, expected: true })).toBe("response");
    expect(openResultTab(null, { ...NONE, expected: true, documented: true })).toBe("expected");
    expect(openResultTab(null, { ...NONE, expected: true, documented: true, played: true })).toBe(
      "response",
    );
    // « Réponses attendues » choisi, puis la requête n'en a plus : Réponse.
    expect(openResultTab("expected", { ...NONE, played: true })).toBe("response");
    // Une erreur d'envoi se lit dans « Réponse », quel que soit l'onglet choisi.
    expect(openResultTab("variables", { ...NONE, trouble: true })).toBe("response");
    // « Variables » choisi, puis la réponse passe dans sa fenêtre : Réponse.
    expect(openResultTab("variables", { ...NONE, detached: true })).toBe("response");
  });

  it("« ⋯ » : la place de la réponse, avec son raccourci ; rien dans sa fenêtre (1.4-j, RA12)", () => {
    expect(placementItems("right", "Ctrl+J").map((i) => [i.label, i.shortcut])).toEqual([
      ["Mettre la réponse dessous", "Ctrl+J"],
      ["Ouvrir la réponse dans une fenêtre", undefined],
    ]);
    expect(placementItems("below", undefined)[0]?.label).toBe("Mettre la réponse à côté");
    expect(placementItems(undefined, "Ctrl+J")).toEqual([]);
  });

  it("temps écoulé d'un envoi, au dixième de seconde (5.1-a)", () => {
    expect(formatElapsed(0)).toBe("0,0 s");
    expect(formatElapsed(840)).toBe("0,8 s");
    expect(formatElapsed(12_049)).toBe("12,0 s");
    expect(formatElapsed(-5)).toBe("0,0 s");
  });
});

describe("onglet de la réponse gardé par requête (X9)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("gardé à part de l'éditeur, il suit la requête renommée", () => {
    const view = useEditorViewStore();
    view.setTab("a", "body");
    view.setResult("a", "history");
    expect(view.resultOf("a")).toBe("history");
    expect(view.resultOf("b")).toBeNull();
    view.move("a", "b");
    expect(view.tabOf("b")).toBe("body");
    expect(view.resultOf("b")).toBe("history");
    expect(view.resultOf("a")).toBeNull();
    expect(view.tabOf("a")).toBeNull();
  });

  it("une erreur passe devant l'onglet choisi, jusqu'à ce qu'on la quitte ou qu'on renvoie (R6)", () => {
    const view = useEditorViewStore();
    view.setResult("a", "variables");
    const panne = new Error("délai dépassé");
    expect(view.isAhead("a", panne)).toBe(true);
    expect(view.isAhead("a", null)).toBe(false);
    // Quittée pour un autre onglet, elle ne revient pas devant.
    view.setResult("a", "timeline", panne);
    expect(view.isAhead("a", panne)).toBe(false);
    // Nouvel envoi : une erreur, même la même, passe de nouveau devant ; le choix est gardé.
    view.followSend("a");
    expect(view.isAhead("a", panne)).toBe(true);
    expect(view.resultOf("a")).toBe("timeline");
  });

  it("un envoi laisse les réponses attendues pour « Réponse », rien d'autre (R6)", () => {
    const view = useEditorViewStore();
    view.setResult("a", "expected");
    view.followSend("a");
    expect(view.resultOf("a")).toBe("response");
    view.setResult("a", "assertions");
    view.followSend("a");
    expect(view.resultOf("a")).toBe("assertions");
  });
});
