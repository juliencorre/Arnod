import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { h } from "vue";

import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { Box, MenuItem, MenuTriggerAttrs } from "@/components/ui/menu";

/** Menu ⋯ d'un projet (maquette 2a). */
const items: MenuItem[] = [
  { id: "open", label: "Ouvrir" },
  {
    id: "add",
    label: "Ajouter à un autre workspace",
    children: [
      { id: "add:mes-projets", label: "Mes projets", checked: true, disabled: true },
      { id: "add:facturation", label: "Facturation & partenaires", checked: false },
    ],
  },
  { id: "reveal", label: "Afficher dans le référentiel" },
  { id: "unavailable", label: "Indisponible", disabled: true },
  {
    id: "remove",
    label: "Retirer de « Boutique »",
    hint: "Le projet reste dans le référentiel.",
    tone: "danger",
    separatorBefore: true,
  },
];

function mountMenu() {
  return mount(BaseMenu, {
    props: { items, label: "Actions du projet boutique-tests" },
    slots: {
      trigger: ({ attrs }: { attrs: MenuTriggerAttrs }) =>
        h("button", { ...attrs, type: "button", class: "trigger" }, "⋯"),
    },
    attachTo: document.body,
  });
}

type MenuWrapper = ReturnType<typeof mountMenu>;

function focusedText(): string {
  const focused = document.activeElement;
  return focused?.querySelector(".menu__label")?.textContent ?? focused?.textContent ?? "";
}

/** Appuie sur une touche dans l'élément qui a le focus. */
async function press(key: string): Promise<void> {
  document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  await flushPromises();
}

async function openWithClick(wrapper: MenuWrapper): Promise<void> {
  const trigger = wrapper.get<HTMLButtonElement>(".trigger");
  trigger.element.focus();
  await trigger.trigger("click");
  await flushPromises();
}

let wrapper: MenuWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
});

describe("BaseMenu", () => {
  it("s'ouvre au clic et met le focus sur la première entrée", async () => {
    wrapper = mountMenu();
    const trigger = wrapper.get(".trigger");
    expect(trigger.attributes("aria-haspopup")).toBe("menu");
    expect(trigger.attributes("aria-expanded")).toBe("false");

    await openWithClick(wrapper);

    expect(trigger.attributes("aria-expanded")).toBe("true");
    const menu = wrapper.get('[role="menu"]');
    expect(menu.attributes("aria-label")).toBe("Actions du projet boutique-tests");
    expect(trigger.attributes("aria-controls")).toBe(menu.attributes("id"));
    expect(focusedText()).toBe("Ouvrir");
  });

  it("se parcourt aux flèches en sautant les entrées désactivées", async () => {
    wrapper = mountMenu();
    await openWithClick(wrapper);

    const visited: string[] = [];
    for (let i = 0; i < 4; i++) {
      await press("ArrowDown");
      visited.push(focusedText());
    }
    expect(visited).toEqual([
      "Ajouter à un autre workspace",
      "Afficher dans le référentiel",
      "Retirer de « Boutique »",
      "Ouvrir",
    ]);

    await press("ArrowUp");
    expect(focusedText()).toBe("Retirer de « Boutique »");
    await press("Home");
    expect(focusedText()).toBe("Ouvrir");
    await press("End");
    expect(focusedText()).toBe("Retirer de « Boutique »");
  });

  it("Entrée choisit l'entrée, ferme le menu et rend le focus au déclencheur", async () => {
    wrapper = mountMenu();
    await openWithClick(wrapper);
    await press("ArrowDown");
    await press("ArrowDown");

    await press("Enter");

    expect(wrapper.emitted("select")).toEqual([["reveal"]]);
    expect(wrapper.find('[role="menu"]').exists()).toBe(false);
    expect(document.activeElement).toBe(wrapper.get(".trigger").element);
  });

  it("ouvre le sous-menu à droite et le referme à gauche", async () => {
    wrapper = mountMenu();
    await openWithClick(wrapper);
    await press("ArrowDown");

    await press("ArrowRight");

    const parent = wrapper.get('[data-level="0"][data-index="1"]');
    expect(parent.attributes("aria-expanded")).toBe("true");
    const children = wrapper.findAll('[data-level="1"]');
    expect(children.map((child) => child.attributes("role"))).toEqual([
      "menuitemcheckbox",
      "menuitemcheckbox",
    ]);
    expect(children.map((child) => child.attributes("aria-checked"))).toEqual(["true", "false"]);
    // « Mes projets » contient déjà le projet : désactivé, le focus va au suivant.
    expect(focusedText()).toBe("Facturation & partenaires");

    await press("ArrowLeft");
    expect(wrapper.find('[data-level="1"]').exists()).toBe(false);
    expect(focusedText()).toBe("Ajouter à un autre workspace");

    await press("Enter");
    await press("Enter");
    expect(wrapper.emitted("select")).toEqual([["add:facturation"]]);
  });

  it("Échap ferme sans propager l'événement (une fenêtre parente reste ouverte)", async () => {
    wrapper = mountMenu();
    let propagated = false;
    const listener = (): void => {
      propagated = true;
    };
    document.body.addEventListener("keydown", listener);
    await openWithClick(wrapper);

    await press("Escape");

    document.body.removeEventListener("keydown", listener);
    expect(propagated).toBe(false);
    expect(wrapper.find('[role="menu"]').exists()).toBe(false);
    expect(document.activeElement).toBe(wrapper.get(".trigger").element);
  });

  it("flèche haut sur le déclencheur ouvre sur la dernière entrée", async () => {
    wrapper = mountMenu();
    wrapper.get<HTMLButtonElement>(".trigger").element.focus();

    await press("ArrowUp");

    expect(focusedText()).toBe("Retirer de « Boutique »");
  });

  it("se ferme sur un clic à l'extérieur", async () => {
    wrapper = mountMenu();
    await openWithClick(wrapper);

    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    await flushPromises();

    expect(wrapper.find('[role="menu"]').exists()).toBe(false);
  });

  it("choisit à la souris et ignore les entrées désactivées", async () => {
    wrapper = mountMenu();
    await openWithClick(wrapper);

    await wrapper.get('[data-index="3"]').trigger("click");
    expect(wrapper.emitted("select")).toBeUndefined();
    expect(wrapper.get('[data-index="3"]').attributes("aria-disabled")).toBe("true");

    const remove = wrapper.get('[data-index="4"]');
    expect(remove.classes()).toContain("menu__item--danger");
    expect(remove.text()).toContain("Le projet reste dans le référentiel.");
    await remove.trigger("click");
    expect(wrapper.emitted("select")).toEqual([["remove"]]);
  });
});

/**
 * Mise en page simulée : fenêtre de 800 × 600, menus de 240 × 160 ; `anchors` donne le rectangle
 * du déclencheur (`.menu`) et des entrées du menu principal (`data-index`).
 */
function stubLayout(anchors: { trigger: Box; items?: Box }): void {
  vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(240);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(160);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const zero = { top: 0, right: 0, bottom: 0, left: 0 };
    const rect = this.classList.contains("menu")
      ? anchors.trigger
      : this.dataset.level === "0"
        ? (anchors.items ?? zero)
        : zero;
    return DOMRect.fromRect({
      x: rect.left,
      y: rect.top,
      width: rect.right - rect.left,
      height: rect.bottom - rect.top,
    });
  });
}

function placement(selector: string): { top: string; left: string } {
  const style = wrapper?.get<HTMLElement>(selector).element.style;
  return { top: style?.top ?? "", left: style?.left ?? "" };
}

describe("BaseMenu, coches", () => {
  it("une liste où une entrée se coche garde ses libellés alignés, sous-menu compris", async () => {
    const wrapper = mountMenu();
    await openWithClick(wrapper);
    // Le menu n'a rien à cocher : pas de colonne.
    expect(wrapper.find(".menu__check").exists()).toBe(false);
    wrapper.unmount();

    const mixed: MenuItem[] = [
      { id: "local", label: "Local", checked: true, radio: true },
      { id: "recette", label: "Recette", checked: false, radio: true },
      { id: "manage", label: "Environnements…", separatorBefore: true },
    ];
    const other = mount(BaseMenu, {
      props: { items: mixed, label: "Environnement" },
      slots: {
        trigger: ({ attrs }: { attrs: MenuTriggerAttrs }) =>
          h("button", { ...attrs, type: "button", class: "trigger" }, "Local"),
      },
      attachTo: document.body,
    });
    await other.get(".trigger").trigger("click");
    expect(other.findAll(".menu__check").map((check) => check.text())).toEqual(["✓", "", ""]);
    // Une commande n'est pas pour autant une entrée à cocher.
    expect(other.findAll(".menu__item").map((item) => item.attributes("role"))).toEqual([
      "menuitemradio",
      "menuitemradio",
      "menuitem",
    ]);
  });
});

describe("BaseMenu, position", () => {
  it("se place en position fixe sous le déclencheur, sans sortir de la fenêtre", async () => {
    // Déclencheur près du bord droit : le menu se décale pour tenir (800 - 240 - 8).
    stubLayout({ trigger: { top: 100, right: 780, bottom: 120, left: 700 } });
    wrapper = mountMenu();
    await openWithClick(wrapper);

    expect(placement(".menu__popover")).toEqual({ top: "124px", left: "552px" });
    expect(document.activeElement?.textContent).toContain("Ouvrir");
  });

  it("suit le déclencheur quand une colonne défile", async () => {
    const trigger = { top: 100, right: 180, bottom: 120, left: 100 };
    stubLayout({ trigger });
    wrapper = mountMenu();
    await openWithClick(wrapper);
    expect(placement(".menu__popover")).toEqual({ top: "124px", left: "100px" });

    trigger.top = 40;
    trigger.bottom = 60;
    document.body.dispatchEvent(new Event("scroll"));
    await flushPromises();

    expect(placement(".menu__popover")).toEqual({ top: "64px", left: "100px" });
  });

  it("ouvre le sous-menu à gauche quand il n'y a pas la place à droite", async () => {
    stubLayout({
      trigger: { top: 100, right: 780, bottom: 120, left: 700 },
      items: { top: 200, right: 792, bottom: 240, left: 552 },
    });
    wrapper = mountMenu();
    await openWithClick(wrapper);
    await press("ArrowDown");
    await press("ArrowRight");

    // 552 - 6 - 240 : à gauche de l'entrée, première entrée alignée sur la sienne.
    expect(placement(".menu__list--sub")).toEqual({ top: "194px", left: "306px" });
  });
  /** Menu ⋯ d'un dossier (4.1-a) : « Nouveau ▸ », titré, puis « Depuis un template ▸ ». */
  const nested: MenuItem[] = [
    {
      id: "new",
      label: "Nouveau",
      heading: "Dans le dossier « paiements »",
      children: [
        { id: "new-test", label: "Nouveau test", shortcut: "Ctrl+N" },
        {
          id: "from",
          label: "Depuis un template",
          children: [
            { id: "use:a", label: "Paiement", detail: "test" },
            { id: "use:b", label: "Remboursement", detail: "dossier" },
          ],
        },
      ],
    },
    { id: "rename", label: "Renommer", shortcut: "F2" },
  ];

  function mountNested() {
    return mount(BaseMenu, {
      props: { items: nested, label: "Actions pour paiements" },
      slots: {
        trigger: ({ attrs }: { attrs: MenuTriggerAttrs }) =>
          h("button", { ...attrs, type: "button", class: "trigger" }, "⋯"),
      },
      attachTo: document.body,
    });
  }

  it("un sous-menu porte son titre et ses raccourcis ; un second niveau s'ouvre au clavier", async () => {
    const nestedMenu = mountNested();
    wrapper = nestedMenu;
    await openWithClick(wrapper);
    await press("ArrowRight");
    const sub = nestedMenu.get(".menu__list--sub");
    expect(sub.attributes("aria-label")).toBe("Dans le dossier « paiements »");
    expect(sub.get(".menu__heading").text()).toBe("Dans le dossier « paiements »");
    expect(sub.get('[data-level="1"][data-index="0"] .menu__shortcut').text()).toBe("Ctrl+N");
    expect(focusedText()).toBe("Nouveau test");

    await press("ArrowDown");
    expect(focusedText()).toBe("Depuis un template");
    await press("ArrowRight");
    const from = nestedMenu.get('[data-level="1"][data-index="1"]');
    expect(from.attributes("aria-haspopup")).toBe("menu");
    expect(from.attributes("aria-expanded")).toBe("true");
    expect(nestedMenu.findAll('[data-level="2"]').map((leaf) => leaf.text())).toEqual([
      "Paiementtest",
      "Remboursementdossier",
    ]);
    expect(focusedText()).toBe("Paiement");

    // Gauche referme le second niveau, Échap le premier ; le menu reste ouvert.
    await press("ArrowLeft");
    expect(nestedMenu.find('[data-level="2"]').exists()).toBe(false);
    expect(focusedText()).toBe("Depuis un template");
    await press("ArrowRight");
    await press("ArrowDown");
    await press("Enter");
    expect(nestedMenu.emitted("select")).toEqual([["use:b"]]);
    expect(nestedMenu.find('[role="menu"]').exists()).toBe(false);
  });

  it("des entrées se rangent en groupes : leur titre se voit, et se dit avec chacune", async () => {
    const grouped = mount(BaseMenu, {
      props: {
        label: "Actions pour « Carte expirée »",
        items: [
          {
            id: "to",
            label: "Ajouter à une campagne",
            children: [
              { id: "a", label: "Complète", group: "Campagnes", note: "déjà joué", disabled: true },
              { id: "b", label: "Smoke", note: "Boutique v3" },
              { id: "c", label: "Non-régression paiements", group: "Plans de test" },
              { id: "d", label: "Nouvelle campagne…", separatorBefore: true },
            ],
          },
          { id: "rename", label: "Renommer", group: "Le test" },
        ],
      },
      slots: {
        trigger: ({ attrs }: { attrs: MenuTriggerAttrs }) =>
          h("button", { ...attrs, type: "button", class: "trigger" }, "⋯"),
      },
      attachTo: document.body,
    });
    wrapper = grouped;
    await openWithClick(wrapper);
    await press("ArrowRight");
    const shown = grouped.findAll(".menu__list--sub > li").map((li) => li.text());
    expect(shown).toEqual([
      "Campagnes",
      "Complètedéjà joué",
      "SmokeBoutique v3",
      "Plans de test",
      "Non-régression paiements",
      "",
      "Nouvelle campagne…",
    ]);
    /** Titre dit avec une entrée ; aucun après un trait. */
    const described = (level: string, index: string) => {
      const item = grouped.get(`[data-level="${level}"][data-index="${index}"]`);
      const id = item.attributes("aria-describedby");
      return id === undefined ? null : document.getElementById(id)?.textContent.trim();
    };
    expect(["0", "1", "2", "3"].map((index) => described("1", index))).toEqual([
      "Campagnes",
      "Campagnes",
      "Plans de test",
      null,
    ]);
    expect(["0", "1"].map((index) => described("0", index))).toEqual([null, "Le test"]);
    // Un titre ne se choisit pas : les flèches vont d'une entrée à l'autre, les grisées sautées.
    expect(focusedText()).toBe("Smoke");
    await press("ArrowDown");
    expect(focusedText()).toBe("Non-régression paiements");
  });

  it("une entrée qui se grise menu ouvert passe le focus à la suivante", async () => {
    wrapper = mountMenu();
    await openWithClick(wrapper);
    expect(focusedText()).toBe("Ouvrir");
    const [open, ...others] = items;
    if (!open) throw new Error("menu vide");
    await wrapper.setProps({ items: [{ ...open, disabled: true }, ...others] });
    await flushPromises();
    expect(focusedText()).toBe("Ajouter à un autre workspace");
    // Une autre entrée grisée ne déplace rien.
    await press("End");
    await wrapper.setProps({ items: [open, ...others] });
    await flushPromises();
    expect(focusedText()).toBe("Retirer de « Boutique »");
  });

  it("dit qu'il s'ouvre avant de s'afficher : un sous-menu ne se calcule qu'alors", async () => {
    const lazy = mountMenu();
    wrapper = lazy;
    expect(lazy.emitted("opened")).toBeUndefined();
    const trigger = lazy.get<HTMLButtonElement>(".trigger");
    trigger.element.click();
    // Rien n'est encore rendu : ce qui change maintenant paraît avec le menu.
    expect(lazy.emitted("opened")).toHaveLength(1);
    expect(lazy.find('[role="menu"]').exists()).toBe(false);
    await flushPromises();
    expect(lazy.find('[role="menu"]').exists()).toBe(true);
    await press("Escape");
    await openWithClick(lazy);
    expect(lazy.emitted("opened")).toHaveLength(2);
  });

  it("le second niveau s'ouvre au survol et se choisit à la souris", async () => {
    const nestedMenu = mountNested();
    wrapper = nestedMenu;
    await openWithClick(wrapper);
    await nestedMenu.get('[data-level="0"][data-index="0"]').trigger("mouseenter");
    await nestedMenu.get('[data-level="1"][data-index="1"]').trigger("mouseenter");
    await flushPromises();
    await nestedMenu.get('[data-level="2"][data-index="0"]').trigger("click");
    expect(nestedMenu.emitted("select")).toEqual([["use:a"]]);
  });
});
