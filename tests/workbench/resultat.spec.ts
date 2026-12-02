/**
 * Étude des parcours (X2, X9, E6, E7) : règles d'affichage du résultat d'une requête, pures
 * (`lib/resultTabs`), temps écoulé d'un envoi (5.1-a) et onglet gardé par requête (`editorView`).
 */
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { formatElapsed } from "@/lib/format";
import { openResultTab, resultTabs } from "@/lib/resultTabs";
import { useEditorViewStore } from "@/stores/editorView";

const NONE = { expected: false, linked: false, received: false, failing: false };

describe("onglets du résultat (X2, E7)", () => {
  it("une rangée : Corps … Historique, « Réponses attendues » s'il y a lieu, Chronologie dans « Plus »", () => {
    expect(resultTabs("response", false)).toEqual({
      shown: ["body", "headers", "assertions", "sent", "history"],
      more: ["timeline"],
    });
    expect(resultTabs("response", true).shown.at(-1)).toBe("expected");
    // E7 : un échec réseau garde Erreur, Envoyé et Chronologie ; une erreur d'envoi, son panneau.
    expect(resultTabs("failure", true)).toEqual({
      shown: ["error", "sent", "timeline"],
      more: [],
    });
    expect(resultTabs("error", false)).toEqual({ shown: [], more: [] });
  });

  it("onglet ouvert : le choix gardé s'il existe, sinon selon l'état (X9, E6)", () => {
    expect(openResultTab(null, "response", NONE)).toBe("body");
    expect(openResultTab("timeline", "response", NONE)).toBe("timeline");
    // Un endpoint pas encore envoyé s'ouvre sur ses réponses attendues.
    expect(openResultTab(null, "response", { ...NONE, expected: true, linked: true })).toBe(
      "expected",
    );
    // E6 : une réponse en échec ouvre l'onglet Assertions.
    expect(openResultTab(null, "response", { ...NONE, received: true, failing: true })).toBe(
      "assertions",
    );
    // « Réponses attendues » choisi, puis la requête n'en a plus : Corps.
    expect(openResultTab("expected", "response", { ...NONE, received: true })).toBe("body");
    // E7 : un échec réseau ouvre Erreur ; Envoyé choisi y reste ; revenu à une réponse, Corps.
    expect(openResultTab("headers", "failure", NONE)).toBe("error");
    expect(openResultTab("sent", "failure", NONE)).toBe("sent");
    expect(openResultTab("error", "response", { ...NONE, received: true })).toBe("body");
    expect(openResultTab("body", "error", NONE)).toBe("error");
  });

  it("temps écoulé d'un envoi, au dixième de seconde (5.1-a)", () => {
    expect(formatElapsed(0)).toBe("0,0 s");
    expect(formatElapsed(840)).toBe("0,8 s");
    expect(formatElapsed(12_049)).toBe("12,0 s");
    expect(formatElapsed(-5)).toBe("0,0 s");
  });
});

describe("onglet du résultat gardé par requête (X9)", () => {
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
});
