/**
 * Petites marques communes des pages (docs/plan-meme-barre.md, T2) : l'état d'un élément, la part
 * réussie d'un tout, et une commande réduite à son icône.
 */
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import IconButton from "@/components/ui/IconButton.vue";
import OutcomeBar from "@/components/ui/OutcomeBar.vue";
import StateTag from "@/components/ui/StateTag.vue";

describe("StateTag", () => {
  it("écrit l'état, que sa teinte ne fait qu'appuyer", () => {
    const tag = mount(StateTag, { props: { label: "Livrée", tone: "ok" } });
    expect([tag.text(), tag.classes("state-tag--ok")]).toEqual(["Livrée", true]);
    expect(mount(StateTag, { props: { label: "Prévue" } }).classes("state-tag--neutral")).toBe(
      true,
    );
  });
});

describe("OutcomeBar", () => {
  const widths = (bar: ReturnType<typeof mount>): (string | undefined)[] =>
    bar.findAll("span > span").map((part) => part.attributes("style"));

  it("donne la part réussie puis la part en échec d'un tout", () => {
    const bar = mount(OutcomeBar, { props: { passed: 6, failed: 2, total: 8 } });
    expect(widths(bar)).toEqual(["width: 75%;", "width: 25%;"]);
    expect(widths(mount(OutcomeBar, { props: { passed: 0, total: 0 } }))).toEqual([
      "width: 0%;",
      "width: 0%;",
    ]);
  });

  it("n'est lue que si elle porte un nom : sinon, les nombres sont écrits à côté", () => {
    const silent = mount(OutcomeBar, { props: { passed: 1, total: 2 } });
    expect([silent.attributes("role"), silent.attributes("aria-hidden")]).toEqual([
      undefined,
      "true",
    ]);
    const named = mount(OutcomeBar, { props: { passed: 1, total: 2, label: "1 sur 2" } });
    expect([
      named.attributes("role"),
      named.attributes("aria-label"),
      named.attributes("aria-hidden"),
    ]).toEqual(["img", "1 sur 2", undefined]);
  });
});

describe("IconButton", () => {
  it("se nomme, se montre en infobulle et dit si ce qu'il ouvre est montré", () => {
    const copy = mount(IconButton, { props: { icon: "copy", label: "Copier" } });
    expect([copy.attributes("aria-label"), copy.attributes("title")]).toEqual(["Copier", "Copier"]);
    expect(copy.attributes("aria-pressed")).toBeUndefined();
    const filter = mount(IconButton, {
      props: { icon: "filter", label: "Filtrer", hint: "Filtrer (Ctrl+F)", pressed: true },
    });
    expect([
      filter.attributes("aria-label"),
      filter.attributes("title"),
      filter.attributes("aria-pressed"),
    ]).toEqual(["Filtrer", "Filtrer (Ctrl+F)", "true"]);
  });
});
