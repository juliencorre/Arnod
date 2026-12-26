/**
 * Ligne prête au bout d'un tableau (docs/plan-requete-allegee.md, R5, RA5 ; `useReadyRow`) : elle
 * entre dans la liste à la première lettre sans perdre le curseur, une ligne vidée s'en va quand le
 * focus quitte le tableau, et jamais entre l'appui et le relâchement d'un clic.
 */
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineComponent, h, ref } from "vue";

import PairsEditor from "@/components/workbench/PairsEditor.vue";
import type { Pair } from "@/types/ipc";

let wrapper: VueWrapper | undefined;

beforeEach(() => {
  setActivePinia(createPinia());
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = "";
});

function pair(name: string, value: string, extra: Partial<Pair> = {}): Pair {
  return { name, value, enabled: true, kind: "query", description: "", ...extra };
}

/** Le tableau dans une page, suivi d'un autre champ où poser le focus. */
function table(initial: Pair[]) {
  const pairs = ref(initial);
  const Page = defineComponent({
    setup: () => () => [
      h(PairsEditor, {
        label: "Paramètres",
        kind: "query",
        modelValue: pairs.value,
        "onUpdate:modelValue": (next: Pair[]) => (pairs.value = next),
      }),
      h("input", { id: "ailleurs" }),
    ],
  });
  const page = mount(Page, { attachTo: document.body });
  wrapper = page;
  const field = (label: string) => page.get<HTMLInputElement>(`[aria-label="${label}"]`);
  return {
    page,
    field,
    names: () => pairs.value.map((p) => p.name),
    /** Le focus va sur `target`, comme avec Tab ou un clic. */
    focus: async (target: Element) => {
      if (target instanceof HTMLElement) target.focus();
      await flushPromises();
    },
  };
}

describe("ligne prête d'un tableau (R5)", () => {
  it("la première lettre la fait entrer dans la liste, le curseur reste dans le même champ", async () => {
    const { page, field, focus, names } = table([pair("page", "1")]);
    const ready = field("Valeur, nouvelle ligne");
    await focus(ready.element);
    await ready.setValue("v");
    expect(document.activeElement).toBe(ready.element);
    expect(ready.attributes("aria-label")).toBe("Valeur, ligne 2");
    await ready.setValue("v2");
    // Une seule ligne ajoutée, et une nouvelle ligne prête dessous.
    expect(names()).toEqual(["page", ""]);
    expect(page.findAll(".pairs__row")).toHaveLength(3);
    expect(field("Nom, nouvelle ligne").element.value).toBe("");
  });

  it("une ligne vidée reste tant que le focus est dans le tableau, et s'en va avec lui", async () => {
    const { page, field, focus, names } = table([pair("page", "1"), pair("tri", "")]);
    const name = field("Nom, ligne 2");
    await focus(name.element);
    await name.setValue("");
    expect(names()).toEqual(["page", ""]);
    await focus(field("Valeur, ligne 2").element);
    expect(names()).toEqual(["page", ""]);
    await focus(page.get("#ailleurs").element);
    expect(names()).toEqual(["page"]);
  });

  it("le × d'une ligne retire la bonne, même sous une ligne vidée", async () => {
    const { page, field, focus, names } = table([
      pair("page", ""),
      pair("limite", "10"),
      pair("tri", "date"),
    ]);
    const first = field("Nom, ligne 1");
    await focus(first.element);
    await first.setValue("");
    // L'appui ne prend pas le focus au champ : la ligne vidée ne part pas sous le pointeur.
    const remove = page.get('[aria-label="Supprimer limite"]');
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    remove.element.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    await remove.trigger("click");
    expect(names()).toEqual(["", "tri"]);
    // Dans un champ, l'appui place le curseur comme d'habitude.
    const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    field("Valeur, ligne 2").element.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(false);
  });

  it("les paramètres de chemin, édités ailleurs, ne sont ni montrés ni retirés", async () => {
    const { page, field, focus, names } = table([
      pair("", "", { kind: "path" }),
      pair("page", "1"),
    ]);
    expect(page.findAll(".pairs__row")).toHaveLength(2);
    const name = field("Nom, ligne 1");
    await focus(name.element);
    await focus(page.get("#ailleurs").element);
    expect(names()).toEqual(["", "page"]);
  });
});
