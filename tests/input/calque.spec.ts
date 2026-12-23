/**
 * Calque des variables inconnues (`v-variables`, 5.1-b ter) dans un gabarit qui change de champ sur
 * place, comme une ligne d'un formulaire multipart (4.5-b).
 */
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent } from "vue";

import { vVariables } from "@/lib/variables";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("calque des variables", () => {
  it("un champ remplacé sur place part avec son calque, sans gêner ce qui prend sa place", async () => {
    // Une ligne d'un formulaire multipart qui passe de « texte » à « fichier » (4.5-b).
    const Cell = defineComponent({
      directives: { variables: vVariables },
      props: { file: Boolean },
      setup: () => ({ known: new Set<string>(), text: "{{inconnue}}" }),
      template: `<div>
        <button v-if="file">Choisir…</button>
        <input v-else v-variables="known" :value="text" />
      </div>`,
    });
    const wrapper = mount(Cell, { attachTo: document.body });
    expect(wrapper.findAll("mark")).toHaveLength(1);
    await wrapper.setProps({ file: true });
    expect([...wrapper.element.children].map((e) => e.tagName)).toEqual(["BUTTON"]);
    await wrapper.setProps({ file: false });
    expect(wrapper.findAll("mark")).toHaveLength(1);
    wrapper.unmount();
  });
});
