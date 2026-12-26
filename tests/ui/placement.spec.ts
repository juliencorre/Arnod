import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, h, nextTick, ref, useTemplateRef } from "vue";

import { usePlacement } from "@/composables/usePlacement";

/** Une liste sous son champ, comme « Couvre » d'un test ou les étiquettes proposées. */
const List = defineComponent({
  setup(_, { expose }) {
    const anchor = useTemplateRef<HTMLElement>("anchor");
    const placed = useTemplateRef<HTMLElement>("placed");
    const { style, place, reset } = usePlacement(
      () => anchor.value,
      () => placed.value,
    );
    const open = ref(true);
    expose({ place, reset, open });
    return () => [
      h("input", { ref: "anchor" }),
      open.value ? h("ul", { ref: "placed", style: style.value }) : null,
    ];
  },
});

function mountAt(rect: { left: number; bottom: number }) {
  const wrapper = mount(List, { attachTo: document.body });
  const field = wrapper.get("input").element;
  const move = (to: { left: number; bottom: number }): void => {
    field.getBoundingClientRect = () => new DOMRect(to.left, to.bottom - 28, 200, 28);
  };
  move(rect);
  return { wrapper, move };
}

const styleOf = (wrapper: ReturnType<typeof mountAt>["wrapper"]) =>
  wrapper.get<HTMLElement>("ul").element.style;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("usePlacement", () => {
  it("cache la liste tant qu'elle n'est pas mesurée, puis la pose sous son champ", async () => {
    const { wrapper } = mountAt({ left: 40, bottom: 100 });
    expect(styleOf(wrapper).visibility).toBe("hidden");
    (wrapper.vm as unknown as { place: () => void }).place();
    await nextTick();
    expect(styleOf(wrapper).visibility).toBe("");
    expect([styleOf(wrapper).left, styleOf(wrapper).top]).toEqual(["40px", "104px"]);
  });

  it("la liste suit son champ quand la fenêtre change de taille ou que la page défile", async () => {
    const { wrapper, move } = mountAt({ left: 40, bottom: 100 });
    const exposed = wrapper.vm as unknown as { place: () => void; reset: () => void };
    exposed.place();
    move({ left: 24, bottom: 60 });
    window.dispatchEvent(new Event("resize"));
    await nextTick();
    expect([styleOf(wrapper).left, styleOf(wrapper).top]).toEqual(["24px", "64px"]);
    move({ left: 24, bottom: 48 });
    document.dispatchEvent(new Event("scroll"));
    await nextTick();
    expect(styleOf(wrapper).top).toBe("52px");
    // Refermée, elle ne suit plus rien.
    exposed.reset();
    window.dispatchEvent(new Event("resize"));
    await nextTick();
    expect(styleOf(wrapper).visibility).toBe("hidden");
  });
});
