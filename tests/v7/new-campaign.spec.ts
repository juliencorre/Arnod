/**
 * « Nouvelle campagne » en une fenêtre (docs/plan-recette-courte.md, RE1 à RE3 ; 6.3-b, 6.3-b bis,
 * 4.9-c), sur le faux cœur. Les règles sont testées côté Rust
 * (`core/src/recette/new_campaign_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { testGroups, testTagCounts } from "@/lib/campaigns";
import { useCampaignsStore } from "@/stores/campaigns";
import { useWorkbenchStore } from "@/stores/workbench";

import type { FakeCore } from "../fakeCore";
import { BOUTIQUE_TESTS } from "../fixtures";
import { type AppWrapper } from "../mountApp";
import { click, openRecette, press, RECETTE } from "./campaignApp";

let wrapper: AppWrapper | undefined;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

async function open(
  seed: boolean,
  extra?: (core: FakeCore) => void,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openRecette(seed, extra);
  wrapper = opened.app;
  return opened;
}

const window_ = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>("dialog[open]");
  if (!found) throw new Error("fenêtre absente");
  return found;
};

const isOpen = (): boolean => document.querySelector("dialog[open]") !== null;

/** Texte de la fenêtre, sans les blancs du gabarit. */
const text = (): string => window_().textContent.replace(/\s+/g, " ");

/** Champ de la fenêtre, par son libellé. */
function field(label: string): HTMLInputElement {
  const found = [...window_().querySelectorAll("label")].find(
    (l) => l.textContent.trim() === label,
  );
  const input = document.getElementById(found?.htmlFor ?? "");
  if (!input) throw new Error(`champ « ${label} » introuvable`);
  return input as HTMLInputElement;
}

/** Écrit dans un champ, et laisse le cœur répondre après la dernière frappe. */
async function write(label: string, value: string): Promise<void> {
  const input = field(label);
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await vi.advanceTimersByTimeAsync(300);
  await flushPromises();
}

/** Façon de choisir les tests, après « Choisir… ». */
async function pick(source: string): Promise<void> {
  const radio = window_().querySelector<HTMLInputElement>(`input[type="radio"][value="${source}"]`);
  if (!radio) throw new Error(`« ${source} » n'est pas proposé`);
  radio.click();
  await flushPromises();
}

const created = (core: FakeCore) =>
  core.calls.filter((c) => c.cmd === "recette_campaign_create").map((c) => c.args.draft);

async function startFromHome(app: AppWrapper): Promise<void> {
  await app.get(".home-bar__more").trigger("click");
  await flushPromises();
  await click(app, '.home-bar [role="menuitem"]', "Nouvelle campagne…");
}

/** Un projet qui a des tests, mais aucun produit. */
const noProduct = (core: FakeCore): void => {
  core.recette.products = {};
};

describe("première campagne d'un projet (RE1)", () => {
  it("deux clics et deux saisies : produit et version nouveaux, tout le référentiel, lancée", async () => {
    const { app, core } = await open(false, noProduct);
    await startFromHome(app);
    // Le produit, premier champ, prend le curseur ; la version et les tests sont proposés.
    expect(window_().querySelector("input, select, button")).toBe(field("Produit"));
    expect(field("Produit").value).toBe("");
    expect(field("Version").value).toBe("v1");
    expect(text()).toContain("Le produit et sa version seront créés avec la campagne.");
    expect(text()).toMatch(/Tout le référentiel · \d+ tests/);
    await write("Produit", "Boutique");
    await write("Version", "v3");
    await press(`▶ Lancer sur ${RECETTE}`);

    expect(created(core)).toEqual([
      { product: "Boutique", version: "v3", name: null, source: { kind: "all" }, launch: RECETTE },
    ]);
    expect(isOpen()).toBe(false);
    expect(core.recette.products[BOUTIQUE_TESTS]?.map((p) => p.name)).toEqual(["Boutique"]);
    expect(core.calls.find((c) => c.cmd === "recette_campaign_launch")?.args).toMatchObject({
      version: "boutique-v3",
      id: "complete",
      environment: RECETTE,
    });
    expect(app.get<HTMLInputElement>('[aria-label="Nom de la campagne"]').element.value).toBe(
      "Complète",
    );
    // Le produit paraît aussi dans la barre latérale.
    expect(
      app.get('section[aria-label="Produits et versions de boutique-tests"]').text(),
    ).toContain("Boutique");
  });

  it("« Annuler » retire la campagne et tout ce qui est né avec elle, onglet compris", async () => {
    const { app, core } = await open(false, (c) => {
      noProduct(c);
      c.campaigns.hold = 1;
    });
    await startFromHome(app);
    await write("Produit", "Boutique");
    await press(`▶ Lancer sur ${RECETTE}`);
    const run = useWorkbenchStore().runs[BOUTIQUE_TESTS];
    expect(run?.finished).toBe(false);
    expect(app.get(".toast").text()).toContain("Campagne « Complète » créée.");
    await click(app, ".toast button", "Annuler");
    expect(core.recette.products[BOUTIQUE_TESTS] ?? []).toEqual([]);
    expect(core.campaigns.projects[BOUTIQUE_TESTS]?.validations.size).toBe(0);
    expect(core.calls.find((c) => c.cmd === "run_cancel")?.args.run).toBe(run?.id);
    expect(app.find(".camp").exists()).toBe(false);
  });

  it("un refus s'écrit sous son champ, qui reprend le curseur ; rien n'est créé", async () => {
    const { app, core } = await open(false, noProduct);
    await startFromHome(app);
    // Rien n'est reproché avant d'avoir essayé.
    expect(window_().querySelector('[role="alert"]')).toBeNull();
    await press(`▶ Lancer sur ${RECETTE}`);
    const product = field("Produit");
    expect(window_().querySelector('[role="alert"]')?.textContent.trim()).toBe(
      "Donnez un nom de produit.",
    );
    expect(product.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(product);
    expect(created(core)).toEqual([]);
    // Corrigé, le reproche s'en va.
    await write("Produit", "Boutique");
    expect(window_().querySelector('[role="alert"]')).toBeNull();
  });

  it("« Créer sans lancer » garde la campagne pour plus tard", async () => {
    const { app, core } = await open(false, noProduct);
    await startFromHome(app);
    await write("Produit", "Boutique");
    await press("▾");
    await click(app, 'dialog [role="menuitem"]', "Créer sans lancer");
    expect(created(core)).toMatchObject([{ product: "Boutique", launch: null }]);
    expect(core.calls.some((c) => c.cmd === "recette_campaign_launch")).toBe(false);
    expect(app.get(".page-bar .state-tag").text()).toBe("jamais lancée");
  });

  it("un projet sans environnement ne peut que créer la campagne", async () => {
    const { app, core } = await open(false, (c) => {
      noProduct(c);
      c.workbench.envs = [];
      c.workbench.active = "";
    });
    await startFromHome(app);
    expect(text()).not.toContain("Lancer sur");
    await write("Produit", "Boutique");
    await press("Créer la campagne");
    expect(created(core)).toMatchObject([{ product: "Boutique", launch: null }]);
    expect(core.calls.some((c) => c.cmd === "recette_campaign_launch")).toBe(false);
    expect(isOpen()).toBe(false);
  });

  it("sur un environnement protégé, la campagne est créée et la page demande confirmation", async () => {
    const { app, core } = await open(false, (c) => {
      const recette = c.workbench.envs.find((e) => e.name === RECETTE);
      if (recette) recette.protected = true;
    });
    await useCampaignsStore().startCampaign(BOUTIQUE_TESTS);
    await flushPromises();
    await press(`▶ Lancer sur ${RECETTE}`);
    expect(isOpen()).toBe(false);
    expect(core.campaigns.projects[BOUTIQUE_TESTS]?.validations.size).toBe(1);
    expect(app.get(".camp").text()).toMatch(/protégé/);
  });
});

describe("produit et version connus (RE2)", () => {
  it("la version en cours est proposée ; un nom connu se reprend, une version nouvelle s'annonce", async () => {
    const { core } = await open(true);
    await useCampaignsStore().startCampaign(BOUTIQUE_TESTS);
    await flushPromises();
    expect(field("Produit").value).toBe("Boutique");
    expect(field("Version").value).toBe("v3");
    expect(window_().querySelector('[role="status"]')).toBeNull();
    // ↓ montre les versions du produit.
    field("Version").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
    await flushPromises();
    const versions = [...window_().querySelectorAll('[role="option"]')].map((o) =>
      o.textContent.trim(),
    );
    expect(versions).toEqual(
      core.recette.products[BOUTIQUE_TESTS]?.[0]?.versions.map((v) => v.number),
    );
    await write("Version", "v4");
    expect(text()).toContain("La version v4 sera créée avec la campagne.");
  });

  it("depuis une validation, son produit et sa version", async () => {
    const { app } = await open(true);
    await click(app, ".camps__row--validation", "Boutique v3");
    await click(app, ".val button", "+ Campagne");
    expect(field("Produit").value).toBe("Boutique");
    expect(field("Version").value).toBe("v3");
    // Le nom suit : « Complète » est pris dans cette validation.
    await press("Choisir…");
    expect(field("Nom de la campagne").value).toBe("Complète 2");
  });

  it("« + » de la section « Campagnes » propose d'abord une campagne, puis une validation", async () => {
    const { app } = await open(true);
    await app.get('button[aria-label="Ajouter aux campagnes de boutique-tests"]').trigger("click");
    await flushPromises();
    expect(app.findAll('.camps [role="menuitem"]').map((i) => i.text())).toEqual([
      expect.stringContaining("Nouvelle campagne…"),
      expect.stringContaining("Nouvelle validation…"),
      expect.stringContaining("Nouveau plan de test"),
    ]);
    await click(app, '.camps [role="menuitem"]', "Nouvelle campagne…");
    expect(window_().querySelector("h2")?.textContent).toBe("Nouvelle campagne");
  });
});

describe("choisir les tests (RE3, 6.3-b bis, 4.9-c)", () => {
  async function choose(core: FakeCore, source: string): Promise<void> {
    await useCampaignsStore().startCampaign(BOUTIQUE_TESTS);
    await flushPromises();
    await press("Choisir…");
    // « Choisir… » s'en va : le curseur passe à la réponse choisie.
    expect((document.activeElement as HTMLInputElement).value).toBe("all");
    await pick(source);
    expect(core.calls.at(-1)?.cmd).toBe("recette_campaign_proposal");
  }

  it("à la main : sous leur dossier, dans l'ordre du référentiel, comptés", async () => {
    const { core } = await open(true);
    await choose(core, "tests");
    const boxes = [...window_().querySelectorAll<HTMLElement>(".checks__test")];
    const named = (name: string) => boxes.find((b) => b.textContent.trim() === name);
    named("Refusé")?.click();
    await flushPromises();
    expect(text()).toMatch(/À la main 1 test(?!s)/);
    named("Créer une commande")?.click();
    await flushPromises();
    expect(text()).toContain("À la main 2 tests");
    expect(field("Nom de la campagne").value).toBe("Sélection");
    expect([...window_().querySelectorAll(".checks .caption")].map((c) => c.textContent)).toContain(
      "paiements › cas-erreurs",
    );
    await press(`▶ Lancer sur ${RECETTE}`);
    expect(created(core)).toMatchObject([
      {
        source: {
          kind: "tests",
          paths: ["commandes/Créer une commande", "paiements/cas-erreurs/Refusé"],
        },
      },
    ]);
  });

  it("ceux de la racine viennent d'abord : ils ne se lisent pas sous un dossier", () => {
    const paths = ["clients/Isolation", "Rembourser", "commandes/Créer une commande", "Paiements"];
    const groups = testGroups(paths.map((path) => ({ path, name: path })));
    expect(groups.map((g) => [g.folder, ...g.tests.map((t) => t.name)])).toEqual([
      ["", "Rembourser", "Paiements"],
      ["clients", "clients/Isolation"],
      ["commandes", "commandes/Créer une commande"],
    ]);
  });

  it("par étiquettes : celles des tests, avec leur nombre ; le nom les reprend", async () => {
    const { core, app } = await open(true);
    await choose(core, "tags");
    const input = window_().querySelector<HTMLInputElement>('input[aria-label="Étiquettes"]');
    input?.focus();
    await flushPromises();
    const proposals = [...window_().querySelectorAll<HTMLElement>('[role="option"]')];
    expect(proposals.map((o) => o.textContent.replace(/\s+/g, " ").trim())).toEqual([
      "#smoke 1 test",
    ]);
    proposals[0]?.click();
    await flushPromises();
    expect(text()).toContain("Par étiquettes 1 test");
    expect(field("Nom de la campagne").value).toBe("#smoke");
    await write("Nom de la campagne", "Fumée");
    await press(`▶ Lancer sur ${RECETTE}`);
    expect(created(core)).toMatchObject([
      { name: "Fumée", source: { kind: "tags", tags: ["smoke"] } },
    ]);
    expect(app.get(".camp").text()).toContain("par étiquettes #smoke");
  });

  it("une réponse incomplète se dit sous les tests", async () => {
    const { core } = await open(true);
    await choose(core, "tests");
    await press(`▶ Lancer sur ${RECETTE}`);
    expect(window_().querySelector('.tests [role="alert"]')?.textContent.trim()).toBe(
      "Choisissez au moins un test.",
    );
    expect(created(core)).toEqual([]);
  });

  it("un nom déjà pris se dit sous le nom ; vidé, il redevient celui qui est proposé", async () => {
    const { core } = await open(true);
    await choose(core, "campaign");
    expect(field("Nom de la campagne").value).toBe("Complète 2");
    await write("Nom de la campagne", "smoke");
    await press(`▶ Lancer sur ${RECETTE}`);
    expect(window_().querySelector('[role="alert"]')?.textContent).toContain("existe déjà");
    expect(document.activeElement).toBe(field("Nom de la campagne"));
    await write("Nom de la campagne", "");
    await press(`▶ Lancer sur ${RECETTE}`);
    expect(created(core)).toMatchObject([
      { name: null, source: { kind: "campaign", id: "complete" } },
    ]);
  });

  it("depuis un plan de test, ce plan ; passer d'une réponse à l'autre ne perd rien", async () => {
    const { app, core } = await open(true);
    await app.get('.camps__row--plan[aria-label^="Plan de test Smoke"]').trigger("click");
    await flushPromises();
    await click(app, ".page-bar button", "Utiliser pour une campagne");
    expect(text()).toContain("Plan « Smoke » · 2 tests");
    await press("Choisir…");
    await pick("tests");
    window_().querySelector<HTMLElement>(".checks__test")?.click();
    await pick("plan");
    expect(
      window_().querySelector<HTMLSelectElement>('select[aria-label="Plan de test"]')?.value,
    ).toBe("smoke");
    await pick("tests");
    expect(window_().querySelectorAll(".checks input:checked")).toHaveLength(1);
    await pick("plan");
    await press(`▶ Lancer sur ${RECETTE}`);
    expect(created(core)).toMatchObject([{ source: { kind: "plan", id: "smoke" } }]);
  });

  it("ce qui n'existe pas encore n'est pas proposé", async () => {
    const { core } = await open(false, (c) => {
      c.workbench.folderTags.clear();
    });
    await choose(core, "tests");
    const answers = [...window_().querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(answers.map((r) => r.value)).toEqual(["all", "tests"]);
  });

  it("les étiquettes d'une étape ne choisissent pas son test", () => {
    const request = { kind: "request", name: "Lire", path: "A/T/lire.yml", tags: ["étape"] };
    const test = { kind: "folder", name: "T", path: "A/T", test: true, tags: ["smoke"] };
    const folder = {
      kind: "folder",
      name: "A",
      path: "A",
      test: false,
      tags: ["Smoke", "parcours"],
    };
    const nodes = [{ ...folder, children: [{ ...test, children: [request] }] }];
    expect(testTagCounts(nodes as unknown as Parameters<typeof testTagCounts>[0])).toEqual([
      { tag: "parcours", count: 1 },
      { tag: "smoke", count: 1 },
    ]);
  });
});
