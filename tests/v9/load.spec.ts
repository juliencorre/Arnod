/**
 * V9 lot D : tests de charge (docs/plan-v9.md, CH1, CH2, R5, R7 ; écrans 5.4-a et 5.4-b), sur le
 * faux cœur. Le moteur (utilisateurs virtuels, mesures, centiles, verdict) est testé côté Rust
 * (`core/src/load/tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { chart, durationText, headline, numberText, secondsText } from "@/lib/load";

import type { FakeCore } from "../fakeCore";
import { DEFAULT_SETTINGS, finished } from "../fakeLoad";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";
import type { LoadReport } from "@/types/ipc";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

async function open(
  seed: (c: FakeCore) => void = () => undefined,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject(seed);
  wrapper = opened.app;
  await flushPromises();
  return opened;
}

function row(app: AppWrapper, path: string) {
  const item = app.get(`[role="treeitem"][data-path="${path}"]`);
  const found = app.findAll(".row").find((r) => r.element === item.element.closest(".row"));
  if (!found) throw new Error(`ligne ${path} introuvable`);
  return found;
}

async function click(app: AppWrapper, selector: string, text: string): Promise<void> {
  const found = app.findAll(selector).find((b) => b.text().trim().startsWith(text));
  if (!found) throw new Error(`« ${text} » introuvable dans ${selector}`);
  await found.trigger("click");
  await flushPromises();
}

/** « Charge… » du menu ⋯ du test « Clients ». */
async function openLoad(app: AppWrapper): Promise<void> {
  await row(app, "Clients").get(".row__more").trigger("click");
  await flushPromises();
  await click(app, '[role="menuitem"]', "Charge…");
}

const base = (): LoadReport => ({
  id: "c1",
  project: "p",
  test: "Commandes/Commander et payer",
  title: "Commander et payer",
  environment: "Recette fonctionnelle",
  settings: DEFAULT_SETTINGS,
  state: "running",
  startedAt: 0,
  elapsedMs: 0,
  requests: 0,
  throughput: 0,
  medianMs: 0,
  p95Ms: 0,
  p99Ms: 0,
  errorsPct: 0,
  thresholds: [],
  passed: true,
  series: [],
  steps: [{ name: "Créer une commande", count: 0, medianMs: 0, p95Ms: 0, errorsPct: 0 }],
});

describe("écriture des chiffres", () => {
  it("nombres, durées, état et courbes", () => {
    expect(numberText(48)).toBe("48");
    expect(numberText(0.4)).toBe("0,4");
    expect(durationText(142)).toBe("142 ms");
    expect(durationText(1900)).toBe("1,9 s");
    expect(secondsText(120)).toBe("2 min");
    expect(secondsText(90)).toBe("1 min 30 s");
    const done = finished(base());
    expect(headline(done)).toBe("terminée · 2 min · 50 utilisateurs · Recette fonctionnelle");
    const drawn = chart(done, 600, 140);
    expect(drawn.p95.split(" ")).toHaveLength(120);
    // Le seuil (500 ms) est sous la plus haute valeur (630 ms), donc dans le cadre.
    expect(drawn.threshold).toBeGreaterThan(0);
    expect(drawn.threshold).toBeLessThan(140);
  });
});

describe("5.4-a : réglage d'une charge (CH1)", () => {
  it("« Charge… » du menu d'un test ouvre l'onglet : étapes, profil et seuils par défaut", async () => {
    const { app, core } = await open();
    await openLoad(app);
    const tab = app.get("main .chg");
    expect(tab.get(".page-bar__crumbs").text()).toBe("Clients ›");
    expect(tab.get(".page-bar__title").text()).toBe("Charge");
    expect(tab.text()).toContain("2 étapes jouées en boucle");
    // R8 : ce qu'il faut comprendre une fois est derrière « ? ».
    expect(tab.get(".help__text").text()).toContain("Les assertions comptent comme des erreurs.");
    expect(tab.get(".help__text").isVisible()).toBe(false);
    await tab.get('[aria-label="Aide sur la charge"]').trigger("click");
    expect(tab.get(".help__text").isVisible()).toBe(true);
    const inputs = tab.findAll<HTMLInputElement>(".chg__field input");
    expect(inputs.map((i) => i.element.value)).toEqual(["50", "30", "2", "1"]);
    const limits = tab.findAll<HTMLInputElement>(".chg__threshold input");
    expect(limits.map((i) => i.element.value)).toEqual(["500", "1", "40"]);
    // Un seul bouton plein.
    expect(tab.findAll(".button--primary").map((b) => b.text())).toEqual(["Lancer la charge"]);
    expect(core.calls.find((c) => c.cmd === "load_plan")?.args).toMatchObject({ test: "Clients" });
    // Onglet : badge et nom.
    expect(app.text()).toContain("CHG");
  });

  it("un test sans requête est refusé, expliqué", async () => {
    const { app } = await open((c) => {
      c.workbench.requests.clear();
      c.workbench.folders.add("Vide");
    });
    const { useLoadStore } = await import("@/stores/load");
    await useLoadStore().open(BOUTIQUE_TESTS, "Vide");
    await flushPromises();
    expect(app.get("main .chg").text()).toContain("Une charge se règle sur un test et ses étapes.");
    expect(app.find("main .chg .button--primary").exists()).toBe(false);
  });
});

describe("5.4-b : la charge (CH2)", () => {
  it("lancer avec le profil saisi : chiffres, seuil dépassé, courbes, étapes", async () => {
    const { app, core } = await open();
    await openLoad(app);
    const tab = app.get("main .chg");
    await tab.findAll<HTMLInputElement>(".chg__field input")[0]?.setValue("20");
    await click(app, "main .chg button", "Lancer la charge");
    await flushPromises();
    await new Promise((r) => setTimeout(r, 0));
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "load_start")?.args).toMatchObject({
      test: "Clients",
      confirmed: false,
      settings: { profile: { users: 20, rampSecs: 30, durationSecs: 120, pauseMs: 1000 } },
    });
    const shown = app.get("main .chg");
    expect(shown.get(".chg .page-bar").text()).toContain("terminée · 2 min · 20 utilisateurs");
    expect(shown.get(".chg__breach").text()).toBe(
      "✕ Seuil dépassé 95e centile à 610 ms pour 500 ms au plus, à partir de 45 utilisateurs.",
    );
    const figures = shown.findAll(".chg__figure").map((f) => f.text());
    expect(figures).toEqual([
      "débit moyen ✓ (seuil tenu)48 req/s",
      "médiane142 ms",
      "95e centile ✕ (seuil dépassé)610 ms",
      "99e centile1,9 s",
      "erreurs ✓ (seuil tenu)0,4 %",
    ]);
    expect(shown.findAll(".chg__chart polyline")).toHaveLength(2);
    expect(shown.find(".chg__limit").exists()).toBe(true);
    expect(shown.findAll(".chg__row").map((r) => r.get("th").text())).toEqual([
      "1 · Lister",
      "2 · Créer",
    ]);
    // R2 : une seule action pleine ; « Exporter » est sous « ⋯ ».
    expect(shown.findAll(".button--primary").map((b) => b.text())).toEqual(["Relancer"]);
    await shown.get('[aria-label="Actions sur la charge"]').trigger("click");
    await click(app, '[role="menuitem"]', "Exporter");
    await click(app, '.menu__list--sub [role="menuitem"]', "PDF");
    expect(core.load.exported).toBe("pdf");
  });

  it("en direct : « Arrêter » pendant la charge, ce qui a été mesuré reste (R7)", async () => {
    const { app, core } = await open((c) => {
      c.load.manual = true;
    });
    await openLoad(app);
    await click(app, "main .chg button", "Lancer la charge");
    const tab = app.get("main .chg");
    expect(tab.get(".page-bar").text()).toContain("en cours");
    // « Arrêter » prend la place de l'action principale, en contour (R2).
    expect(tab.findAll(".page-bar .button").map((b) => b.text())).toEqual(["Arrêter"]);
    expect(tab.find(".button--primary").exists()).toBe(false);
    await click(app, "main .chg .page-bar button", "Arrêter");
    expect(core.calls.some((c) => c.cmd === "load_stop")).toBe(true);
    expect(app.get("main .chg .page-bar").text()).toContain("arrêtée");
    // La charge arrêtée est gardée.
    expect(core.load.reports.get(`${BOUTIQUE_TESTS}::Clients`)).toHaveLength(1);
  });

  it("environnement protégé : confirmation avant de lancer (R5)", async () => {
    const { app, core } = await open((c) => {
      const env = c.workbench.envs[0];
      if (env) env.protected = true;
    });
    await openLoad(app);
    expect(app.get("main .page__notice").text()).toContain("est protégé");
    await click(app, "main .chg button", "Lancer la charge");
    const confirm = app.get('main .chg [role="alertdialog"]');
    expect(confirm.text()).toContain("est protégé");
    await click(app, 'main .chg [role="alertdialog"] button', "Lancer quand même");
    await new Promise((r) => setTimeout(r, 0));
    await flushPromises();
    const calls = core.calls.filter((c) => c.cmd === "load_start");
    expect(calls.map((c) => c.args.confirmed)).toEqual([false, true]);
    expect(app.find("main .chg__breach").exists()).toBe(true);
  });
});
