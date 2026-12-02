import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import EditableTitle from "@/components/ui/EditableTitle.vue";

/** Titre modifiable sur place (étude des parcours, X1, X6) : validé par Entrée ou à la sortie. */
describe("EditableTitle", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  function mountTitle(name = "Lire le client") {
    return mount(EditableTitle, {
      props: { name, label: "Nom de la requête" },
      attachTo: document.body,
    });
  }

  it("ne valide pas pendant la frappe, mais à Entrée", async () => {
    const wrapper = mountTitle();
    const input = wrapper.get("input");
    expect(input.attributes("aria-label")).toBe("Nom de la requête");
    (input.element as HTMLInputElement).focus();
    await input.setValue("Lire un client");
    expect(wrapper.emitted("commit")).toBeUndefined();
    await input.trigger("keydown", { key: "Enter" });
    expect(wrapper.emitted("commit")).toEqual([["Lire un client"]]);
  });

  it("valide à la sortie du champ, sans espaces autour", async () => {
    const wrapper = mountTitle();
    const input = wrapper.get("input");
    await input.setValue("  Créer le client  ");
    await input.trigger("blur");
    expect(wrapper.emitted("commit")).toEqual([["Créer le client"]]);
  });

  it("Échap rend le nom d'origine sans valider", async () => {
    const wrapper = mountTitle();
    const input = wrapper.get("input");
    await input.setValue("Autre nom");
    await input.trigger("keydown", { key: "Escape" });
    await input.trigger("blur");
    expect(wrapper.emitted("commit")).toBeUndefined();
    expect((input.element as HTMLInputElement).value).toBe("Lire le client");
  });

  it("un nom vide ou inchangé n'est pas validé", async () => {
    const wrapper = mountTitle();
    const input = wrapper.get("input");
    await input.setValue("   ");
    await input.trigger("blur");
    expect((input.element as HTMLInputElement).value).toBe("Lire le client");
    await input.setValue("Lire le client");
    await input.trigger("blur");
    expect(wrapper.emitted("commit")).toBeUndefined();
  });

  it("suit le nom retenu par le parent et sélectionne le nom à focus()", async () => {
    const wrapper = mountTitle();
    await wrapper.setProps({ name: "Renommé" });
    const input = wrapper.get("input").element as HTMLInputElement;
    expect(input.value).toBe("Renommé");
    (wrapper.vm as unknown as { focus: () => void }).focus();
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("Renommé".length);
  });

  it("en lecture seule, n'a pas de champ", () => {
    const wrapper = mount(EditableTitle, {
      props: { name: "Clients", label: "Nom", readonly: true },
    });
    expect(wrapper.find("input").exists()).toBe(false);
    expect(wrapper.text()).toBe("Clients");
  });
});
