import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import type { PageCrumb } from "@/components/ui/pageBar";

import { cssValue } from "../css";
import { stubWidth } from "../width";

/** Barre d'une page (docs/plan-meme-barre.md, R1 à R3, R8 ; MB1). */
const MENU: MenuItem[] = [
  { id: "rename", label: "Renommer", shortcut: "F2" },
  { id: "delete", label: "Supprimer", tone: "danger", separatorBefore: true },
];

const BAR = "src/components/ui/PageBar.vue";

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** La barre dans sa page, avec un champ au-dessous : F2 y vaut aussi. */
function mountPage(props: Record<string, unknown> = {}, slots: Record<string, () => unknown> = {}) {
  const Page = defineComponent({
    setup: () => () =>
      h("section", { class: "page" }, [
        h(PageBar, { titleId: "titre", title: "Paiements", ...props }, slots),
        h("input", { class: "ailleurs" }),
      ]),
  });
  return mount(Page, { attachTo: document.body });
}

describe("PageBar", () => {
  it("range la provenance, le titre et les faits à gauche ; l'action principale au bord droit", () => {
    const wrapper = mountPage(
      { menu: MENU, menuLabel: "Actions du test", crumbs: [{ label: "Clients" }] },
      {
        facts: () => h("span", { class: "fait" }, "✓ Réussi"),
        actions: () => h("button", { class: "contour" }, "Rejouer"),
        help: () => h("p", "Une aide."),
        main: () => h("button", { class: "plein" }, "Exécuter"),
      },
    );
    const order = [
      ".page-bar__crumbs",
      ".page-bar__title",
      ".fait",
      ".contour",
      ".help",
      ".page-bar__more",
      ".plein",
    ].map((selector) => wrapper.get(selector).element);
    for (const [index, element] of order.entries()) {
      const next = order[index + 1];
      if (next) {
        expect(element.compareDocumentPosition(next)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      }
    }
    expect(wrapper.get("#titre").element.tagName).toBe("H2");
  });

  it("une provenance qui s'ouvre est un bouton ; sinon, un simple texte", async () => {
    const open = vi.fn();
    const crumbs: PageCrumb[] = [
      { label: "Référentiel" },
      { label: "Clients", open, title: "Ouvrir le dossier « Clients »" },
    ];
    const wrapper = mountPage({ crumbs });
    const [plain, link] = wrapper.findAll(".page-bar__crumb");
    expect(plain?.element.tagName).toBe("SPAN");
    expect(link?.attributes("title")).toBe("Ouvrir le dossier « Clients »");
    await link?.trigger("click");
    expect(open).toHaveBeenCalledOnce();
  });

  it("à l'étroit, il ne reste que le parent direct, puis plus que le titre", async () => {
    const crumbs = [{ label: "boutique-tests" }, { label: "Commandes" }, { label: "v2" }];
    const read = async (width: number): Promise<string[]> => {
      stubWidth(width);
      const wrapper = mountPage({ crumbs });
      await flushPromises();
      expect(wrapper.get("#titre").text()).toBe("Paiements");
      return wrapper.findAll(".page-bar__crumb").map((crumb) => crumb.text());
    };
    expect(await read(800)).toEqual(["boutique-tests", "Commandes", "v2"]);
    expect(await read(640)).toEqual(["v2"]);
    expect(await read(480)).toEqual([]);
  });

  it("ses commandes forment un groupe : à l'étroit, il passe sous le titre, qui reste lisible", () => {
    const wrapper = mountPage(
      { menu: MENU, menuLabel: "Actions du test" },
      {
        facts: () => h("span", { class: "fait" }, "✓ Réussi"),
        actions: () => h("button", { class: "contour" }, "Rejouer"),
        help: () => h("p", "Une aide."),
        main: () => h("button", { class: "plein" }, "Exécuter"),
      },
    );
    const end = wrapper.get(".page-bar__end");
    for (const selector of [".contour", ".help", ".page-bar__more", ".plein"]) {
      expect(end.find(selector).exists()).toBe(true);
    }
    expect(end.find(".page-bar__title, .fait").exists()).toBe(false);
    // Le titre garde 12 rem avant que quoi que ce soit d'autre ne le réduise.
    expect(cssValue(BAR, ".page-bar", "flex-wrap")).toBe("wrap");
    expect(cssValue(BAR, ".page-bar__title", "flex")).toBe("1000 1 12rem");
    expect(cssValue(BAR, ".page-bar__end > :slotted(button)", "white-space")).toBe("nowrap");
  });

  it("sans commande, pas de « ⋯ » ; sans aide, pas de « ? »", () => {
    const wrapper = mountPage();
    expect(wrapper.find(".page-bar__more").exists()).toBe(false);
    expect(wrapper.find(".help").exists()).toBe(false);
  });

  it("F2, où que soit le focus dans la page, met le curseur dans le titre", async () => {
    const onRename = vi.fn();
    const wrapper = mountPage({ editable: "Nom du test", menu: MENU, onRename });
    wrapper.get<HTMLInputElement>(".ailleurs").element.focus();
    await wrapper.get(".ailleurs").trigger("keydown", { key: "F2" });
    await flushPromises();
    const field = wrapper.get<HTMLInputElement>('[aria-label="Nom du test"]');
    expect(document.activeElement).toBe(field.element);
    await field.setValue("Paiements v2");
    await field.trigger("keydown", { key: "Enter" });
    expect(onRename).toHaveBeenCalledExactlyOnceWith("Paiements v2");
  });

  it("F2 ne renomme que si le « ⋯ » l'annonce", async () => {
    const wrapper = mountPage({
      editable: "Nom du test",
      menu: [{ id: "export", label: "Exporter" }],
    });
    wrapper.get<HTMLInputElement>(".ailleurs").element.focus();
    await wrapper.get(".ailleurs").trigger("keydown", { key: "F2" });
    await flushPromises();
    expect(document.activeElement).toBe(wrapper.get(".ailleurs").element);
  });

  it("une entrée du « ⋯ » est rendue à la page", async () => {
    const onMenu = vi.fn();
    const wrapper = mountPage({ menu: MENU, menuLabel: "Actions du test", onMenu });
    await wrapper.get('[aria-label="Actions du test"]').trigger("click");
    await wrapper.findAll('[role="menuitem"]').at(-1)?.trigger("click");
    expect(onMenu).toHaveBeenCalledExactlyOnceWith("delete");
  });

  it("une vue qui occupe toute la fenêtre porte le titre de niveau 1", () => {
    const wrapper = mountPage({ heading: "h1" });
    expect(wrapper.get("#titre").element.tagName).toBe("H1");
  });
});

describe("BarFact", () => {
  it("sans action, un simple texte ; avec, un lien dont le nom dit où il mène", async () => {
    const plain = mount(BarFact, { props: { text: "5 tests" } });
    expect(plain.element.tagName).toBe("SPAN");

    const link = mount(BarFact, {
      props: { text: "✓ Réussi", tone: "ok", ago: "il y a 5 min", action: "Voir le run" },
    });
    expect(link.element.tagName).toBe("BUTTON");
    expect(link.text()).toBe("✓ Réussi il y a 5 min, voir le run");
    expect(link.attributes("title")).toBe("Voir le run");
    await link.trigger("click");
    expect(link.emitted("open")).toHaveLength(1);
  });

  it("à l'étroit, la date passe dans l'infobulle", () => {
    const fact = mount(BarFact, {
      props: { text: "✓ Réussi", ago: "il y a 5 min", short: true, action: "Voir le run" },
    });
    expect(fact.find(".fact__ago").exists()).toBe(false);
    expect(fact.attributes("title")).toBe("✓ Réussi il y a 5 min · Voir le run");
  });

  it("un texte abrégé a son nom entier pour un lecteur d'écran", () => {
    const fact = mount(BarFact, {
      props: { text: "✕ 24/28", tone: "ko", spoken: "4 tests en échec sur 28" },
    });
    expect(fact.get('[aria-hidden="true"]').text()).toBe("✕ 24/28");
    expect(fact.get(".visually-hidden").text()).toBe("4 tests en échec sur 28");
  });
});
