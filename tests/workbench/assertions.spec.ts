/**
 * Mots d'une assertion (docs/plan-requete-allegee.md, RA7, RA8 ; écrans 5.1-b, 4.2-b, 4.5-c) :
 * libellé d'un opérateur, résultat tel qu'on le lit et ce que la réponse a donné. Les messages
 * sont ceux du cœur (`core/src/request/assertions.rs`, `core/src/websocket/mod.rs`).
 */
import { describe, expect, it } from "vitest";

import { checkText, durationLabel, operatorLabel, receivedText } from "@/lib/assertions";
import type { Assertion, AssertionOperator, AssertionResult, Scalar } from "@/types/ipc";

import { newRequest } from "../fakeWorkbench";

function assertion(target: string, operator: AssertionOperator, value: Scalar | null): Assertion {
  return { id: "a", target, operator, value, origin: "manual", enabled: true };
}

function failed(
  target: string,
  message: string | null,
  extra: Partial<AssertionResult> = {},
): AssertionResult {
  return { id: "a", target, passed: false, message, actual: null, ignored: false, ...extra };
}

/** Une assertion en échec, lue comme dans la bande : l'attendu, puis ce qui a été reçu. */
function read(target: string, operator: AssertionOperator, value: Scalar | null, message: string) {
  const check = failed(target, message);
  const text = checkText(
    check,
    newRequest("x", { assertions: [assertion(target, operator, value)] }),
  );
  return [
    [text.label, text.operator, text.value].filter((part) => part !== "").join(" "),
    receivedText(check, text),
  ];
}

describe("mots d'une assertion", () => {
  it("un opérateur entre deux valeurs perd son « est » ; seul, il le garde", () => {
    expect(operatorLabel("equals")).toBe("égal à");
    expect(operatorLabel("lessThan")).toBe("inférieur à");
    expect(operatorLabel("contains")).toBe("contient");
    expect(operatorLabel("isNumber")).toBe("est un nombre");
    expect(operatorLabel("exists")).toBe("existe");
    expect(durationLabel(assertion("responseTime", "lessThan", 500))).toBe(
      "responseTime inférieur à 500 ms",
    );
  });

  it("en échec : l'attendu à gauche, seulement ce qui a été reçu à droite", () => {
    expect(read("status", "equals", 200, "attendu 200, reçu 400")).toEqual([
      "status égal à 200",
      "reçu 400",
    ]);
    expect(read("body.items", "length", 3, "longueur attendue 3, reçue 2")).toEqual([
      "body.items a pour longueur 3",
      "reçue 2",
    ]);
    expect(
      read("body.status", "notContains", "err", 'ne devait pas contenir "err", reçu "erreur"'),
    ).toEqual(["body.status ne contient pas err", 'reçu "erreur"']);
    expect(read("responseTime", "lessThan", 500, "attendu inférieur à 500, reçu 812")).toEqual([
      "responseTime inférieur à 500 ms",
      "reçu 812",
    ]);
    expect(read("body.total", "isNumber", null, 'attendu number, reçu "129.90"')).toEqual([
      "body.total est un nombre",
      'reçu "129.90"',
    ]);
  });

  it("un message du cœur qui ne compare rien se lit en entier", () => {
    expect(read("headers.Location", "exists", null, "en-tête absent de la réponse")).toEqual([
      "headers.Location existe",
      "en-tête absent de la réponse",
    ]);
    const silent = failed("status", null);
    expect(receivedText(silent, checkText(silent, null))).toBe("en échec");
  });

  it("l'attente d'une connexion WebSocket : le message attendu, puis combien sont arrivés", () => {
    const request = newRequest("Suivre", { protocol: "websocket" });
    request.websocket.wait = assertion("body.event", "equals", "order.paid");
    const check = failed("body.event", null, {
      id: "attente",
      message: "Aucun message où event égal à order.paid en 5 s (3 reçus).",
    });
    const text = checkText(check, request);
    expect(text).toEqual({
      kind: "wait",
      label: "event",
      operator: "égal à",
      value: "order.paid",
      note: "message attendu",
    });
    expect(receivedText(check, text)).toBe("aucun message en 5 s (3 reçus)");
  });

  it("ce qui n'est pas une ligne de la requête dit d'où il vient", () => {
    const request = newRequest("x");
    const contract = failed("contrat", "$.id : champ requis absent", { id: "contrat" });
    expect(checkText(contract, request)).toMatchObject({
      kind: "contract",
      label: "Conformité au contrat",
    });
    expect(receivedText(contract, checkText(contract, request))).toBe("$.id : champ requis absent");
    const script = failed("script", "expected 1 to equal 2", {
      id: "script-1",
      actual: "le total est juste",
    });
    expect(checkText(script, request)).toMatchObject({
      kind: "script",
      label: "le total est juste",
      note: "test du script",
    });
    // Une assertion retirée depuis l'envoi garde son résultat, sous sa cible.
    expect(checkText(failed("status", "attendu 200, reçu 400"), request)).toMatchObject({
      kind: "assertion",
      label: "status",
      operator: "",
    });
  });
});
