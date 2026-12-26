/**
 * V8 lot B : tableau de bord de la recette (docs/plan-v8.md, TB1 à TB5 ; écrans 6.7-a, 6.7-b,
 * 6.5-b bis, 6.7-d), sur le faux cœur. Le calcul (réussite, couverture, catégories, instables,
 * exports) est testé côté Rust (`core/src/recette/dashboard_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { ago, durationText, filterCounts, filterFailures, percentText } from "@/lib/dashboard";

import { cssValue } from "../css";
import { boutiqueAnomalies } from "../fakeAnomalies";
import { boutiqueCampaigns } from "../fakeCampaigns";
import type { FakeCore } from "../fakeCore";
import { boutiqueDashboard, createFakeDashboard } from "../fakeDashboard";
import { boutique } from "../fakeRecette";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;
const RECETTE = "Recette fonctionnelle";

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

async function open(): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
    c.recette.products[BOUTIQUE_TESTS] = [boutique()];
    c.workbench.envs.push({
      name: RECETTE,
      color: "orange",
      protected: false,
      variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
      locals: [],
    });
    c.workbench.active = RECETTE;
    boutiqueCampaigns(c.campaigns, c.workbench, c.recette, BOUTIQUE_TESTS);
    boutiqueAnomalies(c.anomalies, BOUTIQUE_TESTS, "boutique-v3");
    boutiqueDashboard(c.dashboard, BOUTIQUE_TESTS, null);
  });
  wrapper = opened.app;
  await flushPromises();
  return opened;
}

async function click(app: AppWrapper, selector: string, text: string): Promise<void> {
  const found = app.findAll(selector).find((b) => b.text().trim().startsWith(text));
  if (!found) throw new Error(`« ${text} » introuvable dans ${selector}`);
  await found.trigger("click");
  await flushPromises();
}

async function openBoard(app: AppWrapper): Promise<void> {
  await click(app, ".board-entry", "Tableau de bord");
}

describe("Tableau de bord (6.7, 6.5-b bis)", () => {
  it("libellés : pourcentages, durées, dates relatives, filtres des échecs", () => {
    expect(percentText(null)).toBe("—");
    expect(percentText(96)).toBe("96 %");
    expect(durationText(64)).toBe("64 ms");
    expect(durationText(4200)).toBe("4,2 s");
    const now = Date.parse("2026-11-06T10:10Z");
    expect(ago("2026-11-06T10:05", now)).toBe("il y a 5 min");
    expect(ago("2026-11-05T16:20", now)).toBe("il y a 18 h");
    expect(ago("2026-11-03T09:00", now)).toBe("03/11");
    const d = createFakeDashboard();
    boutiqueDashboard(d, "p", null);
    const failures = d.versions["p::boutique-v3"]?.failures ?? [];
    expect(filterCounts(failures)).toEqual({
      all: 2,
      product: 2,
      test: 0,
      environment: 0,
      flaky: 1,
    });
    expect(filterFailures(failures, "flaky").map((f) => f.name)).toEqual(["Rembourser"]);
  });

  it("TB1 : l'entrée du projet ouvre les produits et l'activité récente (6.7-a)", async () => {
    const { app } = await open();
    await openBoard(app);
    const cards = app.findAll(".prods__card");
    expect(cards.map((c) => c.get("strong").text())).toEqual([
      "Boutique",
      "Back-office",
      "API partenaires",
    ]);
    expect(cards[0]?.text()).toContain("96 %");
    expect(cards[0]?.text()).toContain("critiques sans test");
    expect(app.findAll(".prods__event")).toHaveLength(4);
    expect(app.get(".prods__event").text()).toContain("Complète · Recette fonctionnelle · E3");
  });

  it("un produit d'une seule exigence le dit au singulier, dans la liste et dans sa page", async () => {
    const { app, core } = await open();
    const listed = core.dashboard.products[BOUTIQUE_TESTS]?.products[0];
    const shown = core.dashboard.product[`${BOUTIQUE_TESTS}::boutique`];
    if (!listed || !shown) throw new Error("produit absent du faux cœur");
    listed.requirements = 1;
    shown.requirements = 1;
    await openBoard(app);
    expect(app.get(".prods__card .prods__muted").text()).toBe("1 exigence");
    await click(app, ".prods__open", "Voir ›");
    expect(app.get(".board .page-bar").text()).toContain("3 versions · 1 exigence en vigueur");
  });

  it("un libellé de version long élargit sa colonne, sans recouvrir le taux de réussite", () => {
    const file = "src/components/dashboard/DashboardProducts.vue";
    expect(cssValue(file, ".prods__versions", "grid-template-columns")).toBe(
      "minmax(2.5rem, auto) 1fr auto",
    );
    for (const row of [".prods__versions > li", ".prods__version"]) {
      expect(cssValue(file, row, "grid-template-columns")).toBe("subgrid");
    }
  });

  it("TB2 : un produit par version, fil d'Ariane (6.7-b)", async () => {
    const { app } = await open();
    await openBoard(app);
    expect(app.get(".board .page-bar__title").text()).toBe("Tableau de bord");
    expect(app.get(".board .page-bar__crumbs").text()).toBe("boutique-tests ›");
    await click(app, ".prods__open", "Voir ›");
    expect(app.get(".board .page-bar__title").text()).toBe("Boutique");
    expect(app.findAll(".prod__chart")).toHaveLength(3);
    const rows = app.findAll(".prod__row");
    expect(rows.map((r) => r.get(".prod__number").text())).toEqual(["v3", "v2", "v1"]);
    expect(rows[0]?.findAll(".prod__env").map((e) => e.text())).toEqual([
      "✓Local : validé",
      "✓Recette fabricant : validé",
      "✕Recette fonctionnelle : en échec",
      "○Pré-production : à lancer",
    ]);
    await click(app, ".page-bar__crumb--link", "Tableau de bord");
    expect(app.findAll(".prods__card")).toHaveLength(3);
  });

  it("TB3 : une version sur un environnement, critères de sortie compris (6.5-b bis)", async () => {
    const { app } = await open();
    await openBoard(app);
    await click(app, ".prods__version", "v3");
    expect(app.get(".board .page-bar__title").text()).toBe("v3");
    expect(app.get(".board .page-bar__crumbs").text()).toBe("Tableau de bord ›Boutique ›");
    expect(app.get(".board .fact").text()).toBe("en cours");
    expect(app.get(".ver__donut").text()).toContain("89 %");
    expect(app.get(".ver__donut").text()).toContain("16 / 18");
    expect(app.findAll(".ver__bar-item").map((b) => b.get(".ver__bar-label").text())).toEqual([
      "E1",
      "E2",
      "E3",
    ]);
    expect(app.findAll(".ver__flaky")).toHaveLength(3);
    expect(app.findAll(".ver__anomaly").map((a) => a.get(".ver__id").text())).toEqual([
      "ANO-0042",
      "ANO-0040",
      "ANO-0038",
    ]);
    // Les critères de sortie viennent du lot A.
    expect(app.findAll(".ver__criterion").length).toBeGreaterThan(0);
    // Un autre environnement : rien d'exécuté.
    const select = app.get<HTMLSelectElement>('[aria-label="Environnement"]');
    select.element.value = "Local";
    await select.trigger("change");
    await flushPromises();
    expect(app.text()).toContain("Aucune exécution terminée sur cet environnement.");
  });

  it("TB4 : échecs, filtre, détail et « Changer la catégorie » (6.7-d)", async () => {
    const { app, core } = await open();
    await openBoard(app);
    await click(app, ".prods__version", "v3");
    await click(app, ".ver__link", "Voir les échecs");
    expect(app.get(".board .page-bar__title").text()).toBe("Échecs");
    expect(app.findAll(".board .fact").map((f) => f.text())).toEqual(["✕ 2 en échec", RECETTE]);
    expect(app.findAll(".fail__row")).toHaveLength(2);
    const detail = (): string => app.get(".board .page__side").text().replace(/\s+/g, " ");
    expect(detail()).toContain("Créer une commande");
    expect(detail()).toContain("✕ Toujours en échec");
    expect(detail()).toContain(
      "Étape 1 · Créer une commande headers.Location — en-tête absent de la réponse",
    );
    expect(detail()).toContain("ANO-0042 · Créée");
    await click(app, ".fail__filters label", "Instables");
    expect(app.findAll(".fail__row").map((r) => r.get(".fail__name").text())).toEqual([
      "Rembourser",
    ]);
    expect(detail()).toContain("Rembourser");
    await click(app, ".fail__filters label", "Tous");
    await click(app, ".board .page__side .menu-button", "Défaut produit");
    await click(app, '[role="menuitemradio"]', "Environnement");
    expect(
      core.dashboard.changed[`${BOUTIQUE_TESTS}::boutique-v3::commandes/Créer une commande`],
    ).toBe("environment");
    expect(app.get(".fail__row").text()).toContain("Environnement");
    expect(app.get(".fail__row").text()).toContain("changée");
  });

  it("TB5 : « Exporter », sous « ⋯ », écrit le niveau affiché", async () => {
    const { app, core } = await open();
    await openBoard(app);
    await click(app, ".prods__version", "v3");
    await click(app, ".board .page-bar__more", "⋯");
    await click(app, '[role="menuitem"]', "Exporter");
    await click(app, '.menu__list--sub [role="menuitem"]', "PDF");
    expect(core.dashboard.exported).toEqual([
      {
        target: { level: "version", version: "boutique-v3", environment: RECETTE, failures: false },
        format: "pdf",
      },
    ]);
    expect(document.body.textContent).toContain("Tableau de bord exporté.");
  });
});
