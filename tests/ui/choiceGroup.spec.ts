import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { h } from "vue";

import type { ChoiceOption } from "@/components/ui/choice";
import ChoiceGroup from "@/components/ui/ChoiceGroup.vue";

/** Choix expliqué (docs/plan-meme-barre.md, R4) : une question, et ce que chaque réponse entraîne. */
type Answer = "terminate" | "delete" | "none";
const ANSWERS: ChoiceOption<Answer>[] = [
  { id: "terminate", label: "Terminer en v3", hint: "Elle reste dans l'historique." },
  { id: "delete", label: "Supprimer définitivement", hint: "« Annuler » la remet." },
  { id: "none", label: "Ne rien faire" },
];

function mountGroup(props: Record<string, unknown> = {}, slots: Record<string, unknown> = {}) {
  return mount(ChoiceGroup<Answer>, {
    attachTo: document.body,
    props: { label: "Que faire ?", options: ANSWERS, modelValue: "terminate" as const, ...props },
    slots,
  });
}

describe("ChoiceGroup", () => {
  it("chaque bouton radio porte son libellé, et ce qu'il entraîne en description", () => {
    const wrapper = mountGroup();
    const text = (id: string | undefined) => (id ? wrapper.get(`[id="${id}"]`).text() : "");
    const radios = wrapper.findAll<HTMLInputElement>('input[type="radio"]');
    expect(
      radios.map((radio) => [
        text(radio.attributes("aria-labelledby")),
        text(radio.attributes("aria-describedby")),
        radio.element.checked,
      ]),
    ).toEqual([
      ["Terminer en v3", "Elle reste dans l'historique.", true],
      ["Supprimer définitivement", "« Annuler » la remet.", false],
      ["Ne rien faire", "", false],
    ]);
    // Un même nom de groupe : les flèches du clavier passent de l'un à l'autre.
    expect(new Set(radios.map((radio) => radio.element.name)).size).toBe(1);
    expect(wrapper.get("legend").text()).toBe("Que faire ?");
    wrapper.unmount();
  });

  it("une question déjà écrite à l'écran n'est dite qu'aux lecteurs d'écran", () => {
    const wrapper = mountGroup({ hideLabel: true });
    expect(wrapper.get("legend").classes()).toContain("visually-hidden");
    wrapper.unmount();
  });

  it("un choix que la page refuse ne paraît pas pris", async () => {
    const refuse = vi.fn();
    const wrapper = mountGroup({ "onUpdate:modelValue": refuse });
    const radios = wrapper.findAll<HTMLInputElement>('input[type="radio"]');
    await radios[1]?.setValue(true);
    await flushPromises();
    expect(refuse).toHaveBeenCalledExactlyOnceWith("delete");
    expect(radios.map((radio) => radio.element.checked)).toEqual([true, false, false]);
    wrapper.unmount();
  });

  it("rien n'est choisi d'avance quand la page ne le fait pas ; une réponse impossible dit pourquoi", () => {
    const wrapper = mountGroup({
      modelValue: null,
      options: [
        { id: "terminate", label: "Terminer", hint: "Aucune version ne suit.", disabled: true },
        { id: "delete", label: "Supprimer" },
      ],
    });
    const radios = wrapper.findAll<HTMLInputElement>('input[type="radio"]');
    expect(radios.map((radio) => [radio.element.checked, radio.element.disabled])).toEqual([
      [false, true],
      [false, false],
    ]);
    expect(wrapper.get(".choice-group__hint").text()).toBe("Aucune version ne suit.");
    wrapper.unmount();
  });

  it("ce que la réponse choisie demande en plus est sous elle, hors de son libellé", async () => {
    const wrapper = mountGroup(
      {},
      {
        more: ({ option }: { option: ChoiceOption<Answer> }) =>
          h("input", { type: "text", class: "suite", "data-pour": option.id }),
      },
    );
    expect(wrapper.findAll(".suite").map((field) => field.attributes("data-pour"))).toEqual([
      "terminate",
    ]);
    // Dans le libellé, un clic dans le champ choisirait la réponse et son nom contiendrait le champ.
    expect(wrapper.find("label .suite").exists()).toBe(false);
    await wrapper.setProps({ modelValue: "delete" });
    expect(wrapper.get(".suite").attributes("data-pour")).toBe("delete");
    wrapper.unmount();
  });

  it("un contenu à la place du libellé nomme lui-même sa réponse", () => {
    const wrapper = mountGroup(
      {},
      { option: ({ option }: { option: ChoiceOption<Answer> }) => h("code", option.id) },
    );
    const radio = wrapper.get<HTMLInputElement>('input[type="radio"]');
    expect(radio.attributes("aria-labelledby")).toBeUndefined();
    expect(radio.element.labels?.[0]?.textContent.trim()).toBe("terminate");
    wrapper.unmount();
  });
});
