/** Champs qui proposent (motif « combobox ») : un nom connu (`SuggestInput`), des étiquettes (`TagsField`). */
import { type DOMWrapper, flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";

import SuggestInput from "@/components/ui/SuggestInput.vue";
import TagsField from "@/components/ui/TagsField.vue";

let wrapper: VueWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = "";
});

const options = (app: VueWrapper): string[] =>
  app.findAll('[role="option"]').map((o) => o.text().replace(/\s+/g, " "));

/** La touche a gardé son effet habituel (valider le formulaire, fermer la fenêtre). */
function press(field: Pick<DOMWrapper<Element>, "element">, key: string): boolean {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  field.element.dispatchEvent(event);
  return !event.defaultPrevented;
}

describe("SuggestInput", () => {
  function mountField(names: string[], start = "") {
    const text = ref(start);
    const app = mount(
      defineComponent(() => () => [
        h("label", { for: "produit" }, "Produit"),
        h(SuggestInput, {
          id: "produit",
          listLabel: "Produits du projet",
          names,
          modelValue: text.value,
          "onUpdate:modelValue": (value: string) => {
            text.value = value;
          },
        }),
      ]),
      { attachTo: document.body },
    );
    wrapper = app;
    return { app, text, input: app.get("input") };
  }

  it("propose à la frappe les noms qui répondent, sans casse ni accents", async () => {
    const { app, input, text } = mountField(["Boutique", "Boutique pro", "Échéancier"]);
    expect(input.attributes("role")).toBe("combobox");
    expect(input.attributes("aria-expanded")).toBe("false");
    await input.setValue("echean");
    expect(input.attributes("aria-expanded")).toBe("true");
    expect(app.get('[role="listbox"]').attributes("aria-label")).toBe("Produits du projet");
    expect(options(app)).toEqual(["Échéancier"]);
    // Rien n'est choisi d'office : ce qui est écrit reste ce qui est écrit, Entrée valide.
    expect(press(input, "Enter")).toBe(true);
    expect(text.value).toBe("echean");
  });

  it("↓ montre tous les noms, ↑ ↓ les parcourent, Entrée prend celui qui est choisi", async () => {
    const { app, input, text } = mountField(["Boutique", "Boutique pro", "Logistique"], "Boutique");
    expect(press(input, "ArrowDown")).toBe(false);
    await flushPromises();
    expect(options(app)).toEqual(["Boutique", "Boutique pro", "Logistique"]);
    const chosen = () => app.get('[aria-selected="true"]');
    // Le nom déjà écrit est choisi, et le champ le dit au lecteur d'écran.
    expect(chosen().text()).toBe("Boutique");
    expect(input.attributes("aria-activedescendant")).toBe(chosen().attributes("id"));
    press(input, "ArrowUp");
    await flushPromises();
    expect(chosen().text()).toBe("Logistique");
    press(input, "ArrowDown");
    press(input, "ArrowDown");
    await flushPromises();
    expect(chosen().text()).toBe("Boutique pro");
    expect(press(input, "Enter")).toBe(false);
    await flushPromises();
    expect(text.value).toBe("Boutique pro");
    expect(app.find('[role="listbox"]').exists()).toBe(false);
  });

  it("Échap referme la liste d'abord, et laisse la suivante à la fenêtre", async () => {
    const { app, input } = mountField(["Boutique"]);
    await input.setValue("b");
    expect(press(input, "Escape")).toBe(false);
    await flushPromises();
    expect(app.find('[role="listbox"]').exists()).toBe(false);
    expect(press(input, "Escape")).toBe(true);
  });

  it("« ▾ » montre la liste à la souris, puis la referme ; seul, un nom déjà écrit n'en a pas", async () => {
    const { app, input, text } = mountField(["Boutique", "Logistique"], "Boutique");
    const more = app.get(".suggest-field__more");
    expect(more.attributes("aria-hidden")).toBe("true");
    await more.trigger("click");
    expect(document.activeElement).toBe(input.element);
    await more.trigger("click");
    expect(app.find('[role="listbox"]').exists()).toBe(false);
    await more.trigger("click");
    const second = app.findAll('[role="option"]')[1];
    await second?.trigger("mousemove");
    expect(second?.attributes("aria-selected")).toBe("true");
    await second?.trigger("click");
    expect(text.value).toBe("Logistique");
    wrapper?.unmount();
    expect(mountField(["Boutique"], "Boutique").app.find(".suggest-field__more").exists()).toBe(
      false,
    );
  });
});

describe("TagsField", () => {
  function mountField(start: string[] = [], focused = false) {
    const tags = ref(start);
    const submit = vi.fn((event: Event) => {
      event.preventDefault();
    });
    const app = mount(
      defineComponent(
        () => () =>
          h("form", { onSubmit: submit }, [
            h(TagsField, {
              label: "Étiquettes",
              counts: [
                { tag: "non-régression", count: 6 },
                { tag: "smoke", count: 1 },
              ],
              unit: ["test", "tests"],
              focused,
              modelValue: tags.value,
              "onUpdate:modelValue": (value: string[]) => {
                tags.value = value;
              },
            }),
          ]),
      ),
      { attachTo: document.body },
    );
    wrapper = app;
    return { app, tags, input: app.get("input") };
  }

  it("propose les étiquettes dès qu'il a le curseur, avec ce qu'elles comptent", async () => {
    const { app, input, tags } = mountField([], true);
    await flushPromises();
    expect(document.activeElement).toBe(input.element);
    expect(options(app)).toEqual(["#non-régression 6 tests", "#smoke 1 test"]);
    await app.findAll('[role="option"]')[1]?.trigger("click");
    expect(tags.value).toEqual(["smoke"]);
    // La suivante se propose aussitôt, sans celle qui est prise.
    expect(options(app)).toEqual(["#non-régression 6 tests"]);
    expect(app.get(".tags-field__tag").text()).toContain("#smoke");
  });

  it("à la frappe, Entrée prend la première qui répond ; une virgule garde le texte tel quel", async () => {
    const { input, tags } = mountField();
    await input.trigger("focus");
    await input.setValue("regr");
    expect(press(input, "Enter")).toBe(false);
    await flushPromises();
    expect(tags.value).toEqual(["non-régression"]);
    expect((input.element as HTMLInputElement).value).toBe("");
    await input.setValue("#plus-tard");
    expect(press(input, ",")).toBe(false);
    await flushPromises();
    expect(tags.value).toEqual(["non-régression", "plus-tard"]);
    // Déjà là, sans tenir compte de la casse : pas de doublon.
    await input.setValue("Plus-Tard");
    press(input, ",");
    expect(tags.value).toHaveLength(2);
  });

  it("vide, Entrée valide le formulaire et ⌫ retire la dernière", async () => {
    const { app, input, tags } = mountField(["smoke", "parcours"]);
    await input.trigger("focus");
    expect(press(input, "Enter")).toBe(true);
    expect(press(input, "Backspace")).toBe(false);
    await flushPromises();
    expect(tags.value).toEqual(["smoke"]);
    await app.get('button[aria-label="Retirer l\'étiquette smoke"]').trigger("click");
    expect(tags.value).toEqual([]);
    expect(document.activeElement).toBe(input.element);
  });

  it("quitter le champ garde ce qui est tapé, et referme la liste", async () => {
    const { app, input, tags } = mountField();
    await input.trigger("focus");
    await input.setValue("parcours");
    await input.trigger("blur");
    expect(tags.value).toEqual(["parcours"]);
    expect(app.find('[role="listbox"]').exists()).toBe(false);
  });
});
