import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { h } from "vue";

import HelpButton from "@/components/ui/HelpButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import MenuButton from "@/components/ui/MenuButton.vue";
import MoreMenu from "@/components/ui/MoreMenu.vue";
import SplitButton from "@/components/ui/SplitButton.vue";

import { cssValue } from "../css";

/** Boutons qui ouvrent un menu, et « ? » (docs/plan-meme-barre.md, R3, R4, R8). */
const ITEMS: MenuItem[] = [
  { id: "test", label: "Comme test du référentiel…" },
  { id: "project", label: "Dans un projet…" },
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("MenuButton", () => {
  it("« Ranger ▾ » : son texte commence son nom, une entrée est rendue à la page", async () => {
    const wrapper = mount(MenuButton, {
      props: { label: "Ranger", spoken: "Ranger l'essai 3", items: ITEMS, small: true },
      attrs: { class: "ranger" },
      attachTo: document.body,
    });
    const button = wrapper.get("button.ranger");
    expect(button.text()).toBe("Ranger ▾");
    expect(button.attributes("aria-label")).toBe("Ranger l'essai 3");
    expect(button.attributes("aria-expanded")).toBe("false");
    await button.trigger("click");
    await wrapper.findAll('[role="menuitem"]')[1]?.trigger("click");
    expect(wrapper.emitted("select")).toEqual([["project"]]);
  });
});

describe("MoreMenu", () => {
  it("« ⋯ » dit combien de ses sections ont un contenu, sans le compter dans son nom", () => {
    const wrapper = mount(MoreMenu, {
      props: { items: ITEMS, label: "Autres sections", count: 2 },
    });
    const button = wrapper.get("button");
    expect(button.attributes("aria-label")).toBe("Autres sections");
    expect(button.attributes("title")).toBe("Autres sections");
    expect(wrapper.get(".more__count").text()).toBe("2");
    expect(wrapper.get(".more__count").attributes("aria-hidden")).toBe("true");
  });
});

describe("SplitButton", () => {
  it("un clic sur le nom fait la plus courante, « ▾ » propose les autres", async () => {
    const wrapper = mount(SplitButton, {
      props: { label: "+ Variable", other: "Autre variable", items: ITEMS },
      attachTo: document.body,
    });
    await wrapper.get(".split__main").trigger("click");
    expect(wrapper.emitted("press")).toHaveLength(1);
    await wrapper.get('[aria-label="Autre variable"]').trigger("click");
    await wrapper.get('[role="menuitem"]').trigger("click");
    expect(wrapper.emitted("select")).toEqual([["test"]]);
  });

  it("en plein comme en contour, un trait sépare l'action de ses variantes", () => {
    const wrapper = mount(SplitButton, {
      props: { label: "+ Variable", other: "Autre variable", items: ITEMS, variant: "primary" },
      attachTo: document.body,
    });
    expect(wrapper.get(".split__other").classes()).toContain("button--primary");
    const file = "src/components/ui/SplitButton.vue";
    const line = ".split__other.button--primary::before";
    expect(cssValue(file, line, "width")).toBe("1px");
    expect(cssValue(file, line, "background")).toContain("currentColor");
    // En contour, le bord droit de l'action fait ce trait : « ▾ » n'en ajoute pas un second.
    expect(cssValue(file, ".split__other", "border-left-width")).toBe("0");
  });
});

describe("HelpButton", () => {
  function mountHelp(onKeydown = vi.fn()) {
    const wrapper = mount(
      {
        render: () =>
          h("div", { onKeydown }, [
            h(HelpButton, { label: "Aide sur les campagnes" }, () => h("p", "Une aide.")),
            h("button", { class: "ailleurs" }, "Ailleurs"),
          ]),
      },
      { attachTo: document.body },
    );
    return { wrapper, onKeydown };
  }

  it("un clic montre l'aide, un second la referme", async () => {
    const { wrapper } = mountHelp();
    const button = wrapper.get(".help__button");
    expect(button.attributes("aria-label")).toBe("Aide sur les campagnes");
    expect(wrapper.get(".help__text").isVisible()).toBe(false);
    await button.trigger("click");
    expect(wrapper.get(".help__text").isVisible()).toBe(true);
    expect(button.attributes("aria-expanded")).toBe("true");
    await button.trigger("click");
    expect(wrapper.get(".help__text").isVisible()).toBe(false);
  });

  it("Échap ne referme qu'elle et rend le focus à « ? »", async () => {
    const { wrapper, onKeydown } = mountHelp();
    const button = wrapper.get<HTMLButtonElement>(".help__button");
    await button.trigger("click");
    await button.trigger("keydown", { key: "Escape" });
    expect(wrapper.get(".help__text").isVisible()).toBe(false);
    expect(document.activeElement).toBe(button.element);
    // La fenêtre qui la contient ne reçoit pas cet Échap, mais bien le suivant.
    expect(onKeydown).not.toHaveBeenCalled();
    await button.trigger("keydown", { key: "Escape" });
    expect(onKeydown).toHaveBeenCalledOnce();
  });

  it("un clic ailleurs la referme", async () => {
    const { wrapper } = mountHelp();
    await wrapper.get(".help__button").trigger("click");
    wrapper.get(".ailleurs").element.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await flushPromises();
    expect(wrapper.get(".help__text").isVisible()).toBe(false);
  });
});
