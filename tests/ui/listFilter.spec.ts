/**
 * Filtre d'une liste et ses critères, ligne d'une liste (docs/plan-recette-courte.md, R8, RE9) : la
 * même forme pour les exigences, les anomalies et les tests d'un dossier.
 */
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import FilterChip from "@/components/ui/FilterChip.vue";
import ItemRow from "@/components/ui/ItemRow.vue";
import ListFilter from "@/components/ui/ListFilter.vue";

let wrapper: VueWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const ITEMS = [{ id: "type:security", label: "Sécurité", radio: true, checked: false }];

describe("ListFilter", () => {
  it("un seul bouton, et le champ de recherche si la liste en a un", async () => {
    wrapper = mount(ListFilter, {
      attachTo: document.body,
      props: { label: "Filtrer les anomalies", items: ITEMS, criteria: [] },
    });
    expect(wrapper.find("input").exists()).toBe(false);
    const button = wrapper.get<HTMLButtonElement>("button");
    expect(button.text()).toBe("Filtrer ▾");
    // Son nom à voix haute commence par ce qu'il montre.
    expect(button.attributes("aria-label")).toBe("Filtrer les anomalies");
    await button.trigger("click");
    await wrapper.get("[role='menuitemradio']").trigger("click");
    expect(wrapper.emitted("select")).toEqual([["type:security"]]);

    await wrapper.setProps({ search: "Rechercher une exigence" });
    const search = wrapper.get<HTMLInputElement>("input");
    expect(search.attributes("aria-label")).toBe("Rechercher une exigence");
    await search.setValue("jeton");
    expect(wrapper.emitted("update:text")).toEqual([["jeton"]]);
  });

  it("un critère retiré par son × rend le curseur à « Filtrer »", async () => {
    wrapper = mount(ListFilter, {
      attachTo: document.body,
      props: {
        label: "Filtrer les anomalies",
        items: ITEMS,
        criteria: [
          { id: "version", label: "v3" },
          { id: "status", label: "Ouvertes" },
        ],
      },
    });
    const removes = wrapper.findAll(".filter-chip__remove");
    expect(removes.map((b) => b.attributes("aria-label"))).toEqual([
      "Retirer v3 du filtre",
      "Retirer Ouvertes du filtre",
    ]);
    await removes[1]?.trigger("click");
    await flushPromises();
    expect(wrapper.emitted("remove")).toEqual([["status"]]);
    expect(document.activeElement).toBe(wrapper.get(".list-filter__button").element);
  });

  it("la liste garde sous lui la ligne qu'on y mène : elle s'arrête plus bas que sa hauteur", async () => {
    const measured: (() => void)[] = [];
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          measured.push(callback);
        }
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = disconnect;
      },
    );
    wrapper = mount(ListFilter, {
      attachTo: document.body,
      props: { label: "Filtrer", items: ITEMS, criteria: [] },
    });
    const filter = wrapper.get<HTMLElement>(".list-filter").element;
    vi.spyOn(filter, "offsetHeight", "get").mockReturnValue(84);
    for (const measure of measured) measure();
    expect(filter.parentElement?.style.scrollPaddingTop).toBe("84px");
    wrapper.unmount();
    wrapper = undefined;
    await flushPromises();
    expect(disconnect).toHaveBeenCalled();
  });
});

describe("FilterChip", () => {
  it("se lit, et se retire par un bouton à part", async () => {
    wrapper = mount(FilterChip, { props: { label: "Recette fonctionnelle" } });
    expect(wrapper.get(".filter-chip__label").text()).toBe("Recette fonctionnelle");
    await wrapper.get("button").trigger("click");
    expect(wrapper.emitted("remove")).toHaveLength(1);
  });
});

describe("ItemRow", () => {
  it("un bouton : son titre, son code, sa note ; la ligne montrée se dit", async () => {
    wrapper = mount(ItemRow, {
      props: { title: "Payer par carte", code: "EX-PAI-010", note: "Carte", shown: false },
      slots: { end: "Critique", under: "47 j" },
    });
    const button = wrapper.get("button");
    expect(button.text().replace(/\s+/g, " ")).toBe(
      "Payer par carte Critique EX-PAI-010 Carte 47 j",
    );
    expect(button.attributes("aria-current")).toBeUndefined();
    await wrapper.setProps({ shown: true, muted: true });
    expect(button.attributes("aria-current")).toBe("true");
    expect(button.classes()).toEqual(expect.arrayContaining(["item--shown", "item--muted"]));
  });
});
