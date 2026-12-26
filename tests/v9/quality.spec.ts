/**
 * Note de qualité (docs/plan-v9.md, lot B : NQ1, NQ2, R4 ; 4.11-a et 4.11-b) : note d'un test dans
 * son onglet, action qui reprend un critère, notes et répartition d'un dossier.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { belowC, folderSummary, toResume } from "@/lib/quality";
import { useWindowsStore } from "@/stores/windows";
import type { Assertion, FolderQuality, TestQuality } from "@/types/ipc";

import { PETSTORE_SOURCE } from "../fakeContracts";
import type { FakeCore } from "../fakeCore";
import { newRequest } from "../fakeWorkbench";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const check = (target: string, value: string | number): Assertion => ({
  id: target,
  target,
  operator: "equals",
  value,
  origin: "manual",
  enabled: true,
});

/** « Commander et payer » de 4.11-a : contrat manqué, valeurs en dur, durée par défaut. */
function seed(c: FakeCore): void {
  c.contracts.files.set("contracts/commandes.yaml", {
    name: "API Commandes",
    version: "2.5.0",
    source: PETSTORE_SOURCE,
    operations: [
      { key: "POST /orders", method: "POST", path: "/orders", summary: null, tag: null },
    ],
  });
  const wb = c.workbench;
  wb.folders.add("Commandes");
  wb.folders.add("Commandes/Commander et payer");
  wb.requests.set(
    "Commandes/Commander et payer/creer.yml",
    newRequest("Créer", {
      method: "POST",
      url: "{{baseUrl}}/orders",
      seq: 1,
      body: {
        kind: "json",
        variants: [
          {
            title: "",
            content: '{"sku":"SKU-42","price":"59.90"}',
            form: [],
            parts: [],
            file: "",
            contentType: "",
          },
        ],
        selected: 0,
        other: "",
      },
      assertions: [check("status", 201), check("body.status", "pending")],
      extractions: [{ name: "order.id", source: "body.id", enabled: true, scope: "runtime" }],
    }),
  );
  wb.requests.set(
    "Commandes/Commander et payer/payer.yml",
    newRequest("Payer", {
      method: "POST",
      url: "{{baseUrl}}/payments/{{order.id}}",
      seq: 2,
      assertions: [check("status", 200), check("body.paid", "true")],
    }),
  );
  wb.folders.add("Commandes/Lister");
  wb.requests.set(
    "Commandes/Lister/lister.yml",
    newRequest("Lister", { url: "{{baseUrl}}/orders" }),
  );
}

async function open(): Promise<AppWrapper> {
  const opened = await openProject(seed);
  wrapper = opened.app;
  await flushPromises();
  return opened.app;
}

async function click(app: AppWrapper, selector: string, text: string): Promise<void> {
  const found = app.findAll(selector).find((b) => b.text().trim().startsWith(text));
  if (!found) throw new Error(`« ${text} » introuvable dans ${selector}`);
  await found.trigger("click");
  await flushPromises();
}

describe("libellés de la note", () => {
  it("à reprendre, résumé et tests sous C", () => {
    const q = { score: 68, criteria: [{ mark: "met" }, { mark: "missed" }, { mark: "partial" }] };
    expect(toResume(q as TestQuality)).toBe("2 points à reprendre · +32 pts possibles");
    const f = {
      tests: [
        { name: "Rembourser", grade: "D" },
        { name: "Lister", grade: "E" },
        { name: "Créer", grade: "A" },
      ],
      average: 67,
      grade: "B",
      distribution: [1, 0, 0, 1, 1],
    } as FolderQuality;
    expect(folderSummary(f)).toBe("3 tests · note moyenne B (67)");
    expect(belowC(f)).toBe("2 tests sous C : « Rembourser » et « Lister ».");
  });
});

describe("4.11-a : note d'un test", () => {
  it("« Qualité » du menu ⋯ ouvre le détail, chaque critère manqué a son action (NQ1, R4)", async () => {
    const app = await open();
    await useWindowsStore().openSelection({
      kind: "test",
      projectId: BOUTIQUE_TESTS,
      path: "Commandes/Commander et payer",
    });
    await flushPromises();
    // Rien n'est noté sur la page du test : la note se lit sur demande (PT3).
    expect(app.find("main .test__grade").exists()).toBe(false);
    await click(app, "main .test__bar .page-bar__more", "⋯");
    await click(app, 'main [role="menuitem"]', "Qualité");
    expect(app.get("main .test__page-title").text()).toBe("Qualité");
    expect(app.get("main .test__grade").text()).toBe("C · 62/100");
    const rows = app.findAll("main .qual__row");
    expect(rows).toHaveLength(6);
    expect(rows[0]?.text()).toContain("2 / 2 étapes");
    expect(rows[2]?.text()).toContain("l'étape 2 n'appelle aucune opération d'un contrat");
    expect(rows[4]?.text()).toContain("« SKU-42 », « 59.90 »");
    expect(app.get("main .test__resume").text()).toContain("+38 pts possibles");

    // « Fixer une durée » montre la première étape, dans la page du test, sur une assertion ajoutée.
    await click(app, "main .qual__row button", "Fixer une durée");
    expect(app.get('main .step__row[aria-current="true"] .step__name').text()).toBe("Créer");
    expect(app.get("main .result__tab[aria-selected='true']").text()).toContain("Assertions");
  });
});

describe("4.11-b : notes d'un dossier", () => {
  it("chaque test, sa note, la moyenne et la répartition (NQ2)", async () => {
    const app = await open();
    await useWindowsStore().openSelection({
      kind: "folder",
      projectId: BOUTIQUE_TESTS,
      path: "Commandes",
    });
    await flushPromises();
    await click(app, "main .folder__view", "Qualité");
    expect(app.find("main .folder__notes").text()).toBe("2 tests · note moyenne C (46)");
    expect(app.get("main .folder__view[aria-selected='true']").text()).toBe("Qualité C");
    const names = app.findAll("main .fq__row").map((r) => r.find(".fq__open").text());
    expect(names).toEqual(["Commander et payer", "Lister"]);
    await app.get('main [aria-label="Ordre des tests"] input[value="score"]').setValue(true);
    expect(app.findAll("main .fq__row").map((r) => r.find(".fq__open").text())).toEqual([
      "Lister",
      "Commander et payer",
    ]);
    expect(app.find("main .fq__note").text()).toBe("1 test sous C : « Lister ».");
  });
});
