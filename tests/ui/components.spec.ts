import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import ColorDot from "@/components/ui/ColorDot.vue";
import FactsList from "@/components/ui/FactsList.vue";
import SearchInput from "@/components/ui/SearchInput.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import ToastHost from "@/components/ui/ToastHost.vue";
import ToggleSwitch from "@/components/ui/ToggleSwitch.vue";
import { TOAST_DURATION_MS, useToastStore } from "@/stores/toasts";

describe("BaseButton", () => {
  it("rend un bouton de type button avec sa variante", () => {
    const wrapper = mount(BaseButton, {
      props: { variant: "primary" },
      slots: { default: "Créer le projet" },
    });

    const button = wrapper.get("button");
    expect(button.attributes("type")).toBe("button");
    expect(button.classes()).toContain("button--primary");
    expect(button.classes()).not.toContain("button--small");
    expect(button.text()).toBe("Créer le projet");
  });

  it("small : la petite taille, dans une ligne de titre, une barre d'outils ou une liste", () => {
    const wrapper = mount(BaseButton, { props: { small: true }, slots: { default: "Ajouter" } });
    expect(wrapper.get("button").classes()).toEqual(
      expect.arrayContaining(["button", "button--secondary", "button--small"]),
    );
  });
});

describe("BaseDialog", () => {
  function mountDialog(open: boolean) {
    return mount(BaseDialog, {
      props: {
        open,
        title: "Nouveau projet",
        description: "Il sera rangé dans le workspace ouvert et dans le workspace par défaut.",
      },
      slots: {
        default: "<label>Nom du projet <input /></label>",
        footer: "<button>Annuler</button>",
      },
      attachTo: document.body,
    });
  }

  it("s'ouvre en modale avec un titre et une description accessibles", () => {
    const wrapper = mountDialog(true);
    const dialog = wrapper.get<HTMLDialogElement>("dialog");

    expect(dialog.element.open).toBe(true);
    const title = wrapper.get("h2");
    expect(title.text()).toBe("Nouveau projet");
    expect(dialog.attributes("aria-labelledby")).toBe(title.attributes("id"));
    expect(dialog.attributes("aria-describedby")).toBe(wrapper.get("p").attributes("id"));
    expect(wrapper.find("footer").text()).toBe("Annuler");
    wrapper.unmount();
  });

  it("s'ouvre une fois son contenu affiché : le curseur va au premier champ, pas à « Annuler »", async () => {
    // `showModal()` donne le focus au premier élément focalisable présent à cet instant.
    const first: (string | undefined)[] = [];
    vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(function (
      this: HTMLDialogElement,
    ) {
      first.push(this.querySelector("input, button")?.tagName);
    });
    const Parent = defineComponent({
      props: { open: Boolean },
      setup: (props) => () =>
        h(
          BaseDialog,
          { open: props.open, title: "Nouvelle anomalie" },
          {
            default: () => (props.open ? h("input") : null),
            footer: () => h("button", "Annuler"),
          },
        ),
    });
    const wrapper = mount(Parent, { attachTo: document.body });
    await wrapper.setProps({ open: true });
    expect(first).toEqual(["INPUT"]);
    vi.restoreAllMocks();
    wrapper.unmount();
  });

  it("Échap demande la fermeture sans fermer d'elle-même", async () => {
    const wrapper = mountDialog(true);
    const dialog = wrapper.get<HTMLDialogElement>("dialog");

    const cancel = new Event("cancel", { cancelable: true });
    dialog.element.dispatchEvent(cancel);

    expect(cancel.defaultPrevented).toBe(true);
    expect(wrapper.emitted("close")).toHaveLength(1);
    expect(dialog.element.open).toBe(true);

    await wrapper.setProps({ open: false });
    expect(dialog.element.open).toBe(false);
    wrapper.unmount();
  });

  it("un clic sur le fond demande la fermeture, pas un clic dans le panneau", async () => {
    const wrapper = mountDialog(true);

    await wrapper.get("input").trigger("click");
    expect(wrapper.emitted("close")).toBeUndefined();

    await wrapper.get("dialog").trigger("click");
    expect(wrapper.emitted("close")).toHaveLength(1);
    wrapper.unmount();
  });

  it("s'ouvre quand `open` passe à vrai", async () => {
    const wrapper = mountDialog(false);
    const dialog = wrapper.get<HTMLDialogElement>("dialog");
    expect(dialog.element.open).toBe(false);

    await wrapper.setProps({ open: true });

    expect(dialog.element.open).toBe(true);
    wrapper.unmount();
  });
});

describe("ToggleSwitch", () => {
  it("expose l'état par role=switch et bascule au clic", async () => {
    const wrapper = mount(ToggleSwitch, {
      props: { modelValue: false },
      slots: { default: "Workspace par défaut" },
    });
    const toggle = wrapper.get('[role="switch"]');
    expect(toggle.attributes("aria-checked")).toBe("false");
    expect(wrapper.text()).toContain("Workspace par défaut");

    await toggle.trigger("click");

    expect(wrapper.emitted("update:modelValue")).toEqual([[true]]);
  });

  it("associe explicitement le libellé : nom accessible et clic sur le texte", async () => {
    const wrapper = mount(ToggleSwitch, {
      props: { modelValue: false },
      slots: { default: "Workspace par défaut" },
      attachTo: document.body,
    });
    const toggle = wrapper.get('[role="switch"]');
    const labelId = toggle.attributes("aria-labelledby") ?? "";
    expect(document.getElementById(labelId)?.textContent).toBe("Workspace par défaut");
    expect(wrapper.get("label").attributes("for")).toBe(toggle.attributes("id"));

    await wrapper.get(".toggle__label").trigger("click");

    expect(wrapper.emitted("update:modelValue")).toEqual([[true]]);
    wrapper.unmount();
  });

  it("ne bascule pas désactivé", async () => {
    const wrapper = mount(ToggleSwitch, { props: { modelValue: true, disabled: true } });

    await wrapper.get('[role="switch"]').trigger("click");

    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
  });
});

describe("SegmentedControl", () => {
  it("un groupe de boutons radio nommé ; choisir change le modèle, un nombre suit son libellé", async () => {
    const wrapper = mount(SegmentedControl, {
      props: {
        label: "Partie de la réponse",
        options: [
          { id: "body", label: "Corps" },
          { id: "headers", label: "En-têtes", count: 4 },
        ],
        modelValue: "body",
      },
    });
    expect(wrapper.get('[role="radiogroup"]').attributes("aria-label")).toBe(
      "Partie de la réponse",
    );
    const radios = wrapper.findAll<HTMLInputElement>('input[type="radio"]');
    expect(radios.map((r) => r.element.checked)).toEqual([true, false]);
    // Un même nom de groupe : les flèches du clavier passent de l'un à l'autre.
    expect(new Set(radios.map((r) => r.element.name)).size).toBe(1);
    expect(wrapper.findAll("label").map((l) => l.text().replace(/\s+/g, " "))).toEqual([
      "Corps",
      "En-têtes 4",
    ]);
    await radios[1]?.setValue(true);
    expect(wrapper.emitted("update:modelValue")).toEqual([["headers"]]);
  });
});

describe("FactsList", () => {
  it("une liste de définitions, avec une marque après la valeur au besoin", () => {
    const wrapper = mount(FactsList, {
      props: {
        facts: [
          ["content-type", "application/json"],
          ["set-cookie", "session=••••"],
        ],
      },
      slots: {
        default: (scope: { fact: { name: string } }) =>
          scope.fact.name === "set-cookie" ? "gardé" : "",
      },
    });
    expect(wrapper.element.tagName).toBe("DL");
    expect(wrapper.findAll("dt").map((d) => d.text())).toEqual(["content-type", "set-cookie"]);
    expect(wrapper.findAll("dd").map((d) => d.text().replace(/\s+/g, " "))).toEqual([
      "application/json",
      "session=•••• gardé",
    ]);
  });
});

describe("ColorDot", () => {
  it("prend la couleur du jeton du workspace et reste décorative", () => {
    const wrapper = mount(ColorDot, { props: { color: "teal" } });
    const dot = wrapper.get("span");

    expect(dot.attributes("style")).toContain("var(--color-ws-teal)");
    expect(dot.attributes("aria-hidden")).toBe("true");
  });
});

describe("SearchInput", () => {
  function mountSearch(modelValue: string) {
    return mount(SearchInput, {
      props: {
        modelValue,
        label: "Rechercher un workspace",
        "onUpdate:modelValue": (value: string) => wrapper.setProps({ modelValue: value }),
      },
    });
  }
  let wrapper: ReturnType<typeof mountSearch>;

  it("met à jour la recherche et porte un libellé accessible", async () => {
    wrapper = mountSearch("");
    const input = wrapper.get("input");
    expect(input.attributes("aria-label")).toBe("Rechercher un workspace");
    expect(input.attributes("placeholder")).toBe("Rechercher un workspace");

    await input.setValue("bout");

    expect(wrapper.props("modelValue")).toBe("bout");
  });

  it("Échap vide le champ sans propager, puis laisse passer s'il est vide", async () => {
    wrapper = mountSearch("bout");
    const input = wrapper.get("input");

    const first = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    input.element.dispatchEvent(first);
    await flushPromises();
    expect(first.defaultPrevented).toBe(true);
    expect(wrapper.props("modelValue")).toBe("");

    const second = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    input.element.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(false);
  });
});

describe("ToastHost", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("annonce la notification et exécute son action", async () => {
    const wrapper = mount(ToastHost);
    const toasts = useToastStore();
    const run = vi.fn();

    toasts.show("Workspace « Recette sprint 42 » supprimé", {
      action: { label: "Annuler", run },
    });
    await flushPromises();

    expect(wrapper.get('[role="status"]').attributes("aria-live")).toBe("polite");
    expect(wrapper.text()).toContain("Workspace « Recette sprint 42 » supprimé");
    await wrapper.get(".toast__action").trigger("click");
    await flushPromises();

    expect(run).toHaveBeenCalledOnce();
    expect(wrapper.find(".toast").exists()).toBe(false);
  });

  it("reste affichée tant qu'elle est survolée", async () => {
    const wrapper = mount(ToastHost);
    const toasts = useToastStore();
    toasts.show("Projet retiré");
    await flushPromises();

    await wrapper.get(".toast").trigger("mouseenter");
    vi.advanceTimersByTime(TOAST_DURATION_MS * 2);
    await flushPromises();
    expect(wrapper.find(".toast").exists()).toBe(true);

    await wrapper.get(".toast").trigger("mouseleave");
    vi.advanceTimersByTime(TOAST_DURATION_MS);
    await flushPromises();
    expect(wrapper.find(".toast").exists()).toBe(false);
  });

  it("ER7 : une erreur reste affichée jusqu'à « Fermer la notification »", async () => {
    const wrapper = mount(ToastHost);
    useToastStore().showError(new Error("disque plein"));
    await flushPromises();

    expect(wrapper.get(".toast").classes()).toContain("toast--error");
    expect(wrapper.find(".toast__action").exists()).toBe(false);
    vi.advanceTimersByTime(TOAST_DURATION_MS * 5);
    await flushPromises();
    expect(wrapper.find(".toast").exists()).toBe(true);
    await wrapper.get('button[aria-label="Fermer la notification"]').trigger("click");
    await flushPromises();
    expect(wrapper.find(".toast").exists()).toBe(false);
  });
});
