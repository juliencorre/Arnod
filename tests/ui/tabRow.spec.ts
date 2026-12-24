import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";

import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import TabRow from "@/components/ui/TabRow.vue";
import type { RowTab } from "@/components/ui/tabs";

/** Onglets et choix courts (docs/plan-meme-barre.md, R4 ; MB2 à MB4). */
type View = "corps" | "entetes" | "auth";
const TABS: RowTab<View>[] = [
  { id: "corps", label: "Corps" },
  { id: "entetes", label: "En-têtes", count: 2 },
  { id: "auth", label: "Auth", empty: true },
];

afterEach(() => {
  document.body.innerHTML = "";
});

function mountTabs(props: Record<string, unknown> = {}, first: View = "corps") {
  const view = ref<View>(first);
  const Row = defineComponent({
    setup: () => () =>
      h(
        TabRow<View>,
        {
          label: "Parties de la requête",
          tabs: TABS,
          modelValue: view.value,
          "onUpdate:modelValue": (id: View) => (view.value = id),
          ...props,
        },
        () => h("button", { class: "suite" }, "Filtrer"),
      ),
  });
  return { wrapper: mount(Row, { attachTo: document.body }), view };
}

describe("TabRow", () => {
  it("un seul arrêt de tabulation, l'onglet choisi ; un clic en change", async () => {
    const { wrapper, view } = mountTabs({ panel: "volet" });
    const tabs = wrapper.findAll('[role="tab"]');
    expect(tabs.map((tab) => tab.attributes("tabindex"))).toEqual(["0", "-1", "-1"]);
    expect(tabs[0]?.attributes("aria-controls")).toBe("volet");
    await tabs[1]?.trigger("click");
    expect(view.value).toBe("entetes");
    expect(tabs.map((tab) => tab.attributes("aria-selected"))).toEqual(["false", "true", "false"]);
  });

  it("les flèches passent d'un onglet à l'autre", async () => {
    const { wrapper, view } = mountTabs();
    const first = wrapper.get<HTMLElement>('[role="tab"]');
    first.element.focus();
    await first.trigger("keydown", { key: "ArrowRight" });
    expect(view.value).toBe("entetes");
    expect(document.activeElement?.textContent).toContain("En-têtes");
  });

  it("un onglet vide est estompé tant qu'il n'est pas choisi ; un nombre suit son libellé", async () => {
    const { wrapper } = mountTabs();
    const auth = wrapper.findAll('[role="tab"]')[2];
    expect(auth?.classes()).toContain("tab-row__tab--empty");
    await auth?.trigger("click");
    expect(auth?.classes()).not.toContain("tab-row__tab--empty");
    expect(wrapper.get(".tab-row__count").text()).toBe("2");
    // Ce qui suit les onglets n'en est pas un.
    expect(wrapper.find('[role="tablist"] .suite').exists()).toBe(false);
  });

  it("un nombre abrégé a son nom entier pour un lecteur d'écran", () => {
    const tabs: RowTab<View>[] = [
      { id: "corps", label: "Assertions", count: "✕ 1", tone: "ko", spoken: "1 en échec" },
    ];
    const { wrapper } = mountTabs({ tabs });
    const count = wrapper.get(".tab-row__count");
    expect(count.classes()).toContain("tab-row__count--ko");
    expect(count.attributes("aria-hidden")).toBe("true");
    expect(wrapper.get(".visually-hidden").text()).toBe("1 en échec");
  });
});

describe("SegmentedControl", () => {
  const OPTIONS = [
    { id: "tableau", label: "Tableau du projet" },
    { id: "fichier", label: "Fichier" },
  ] as const;

  it("un choix que la page refuse ne paraît pas pris", async () => {
    const refuse = vi.fn();
    const wrapper = mount(SegmentedControl<"tableau" | "fichier">, {
      props: {
        label: "Source",
        options: OPTIONS,
        modelValue: "tableau",
        "onUpdate:modelValue": refuse,
      },
    });
    const radios = wrapper.findAll<HTMLInputElement>("input");
    await radios[1]?.setValue(true);
    await flushPromises();
    expect(refuse).toHaveBeenCalledExactlyOnceWith("fichier");
    expect(radios.map((radio) => radio.element.checked)).toEqual([true, false]);
  });

  it("un choix qui agit aussitôt : des boutons, que les flèches n'actionnent pas", async () => {
    const wrapper = mount(SegmentedControl<"tableau" | "fichier">, {
      props: { label: "Source", options: OPTIONS, modelValue: "tableau", buttons: true },
    });
    expect(wrapper.attributes("role")).toBe("group");
    expect(wrapper.find("input").exists()).toBe(false);
    const buttons = wrapper.findAll("button");
    expect(buttons.map((button) => button.attributes("aria-pressed"))).toEqual(["true", "false"]);
    await buttons[1]?.trigger("click");
    expect(wrapper.emitted("update:modelValue")).toEqual([["fichier"]]);
  });
});
