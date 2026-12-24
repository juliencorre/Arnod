/**
 * Coût d'une frappe (R7 de docs/plan-qualite-mvp.md, banc `scripts/perf-interface.mjs`) : sur un
 * projet de 2 000 requêtes, redessiner la barre des onglets à chaque lettre prenait l'essentiel du
 * temps d'une frappe.
 */
import { config, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { findRequest, useWorkbenchStore } from "@/stores/workbench";
import type { TreeNode } from "@/types/ipc";

import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

/** Composants redessinés, par nom de fichier. */
let redrawn: Record<string, number> = {};
let app: AppWrapper | null = null;

beforeEach(() => {
  redrawn = {};
  config.global.mixins = [
    {
      updated() {
        const name = (this.$options as { __name?: string }).__name ?? "";
        redrawn[name] = (redrawn[name] ?? 0) + 1;
      },
    },
  ];
});

afterEach(async () => {
  config.global.mixins = [];
  await useWorkbenchStore().saveAll();
  app?.unmount();
  app = null;
});

async function type(wrapper: AppWrapper, text: string): Promise<string[]> {
  redrawn = {};
  await wrapper.find<HTMLInputElement>(".editor__url").setValue(text);
  return Object.keys(redrawn);
}

describe("frappe dans une requête", () => {
  it("ne redessine la barre des onglets et l'arbre que si la requête devient modifiée", async () => {
    ({ app } = await openProject());
    await click(app, 'aside [data-path="sante.yml"]');

    // La première lettre pose « ● » sur l'onglet et sur la ligne.
    expect(await type(app, "https://exemple.test/a")).toEqual(
      expect.arrayContaining(["ZoneView", "TreeRow"]),
    );
    expect(app.find(".zone__dirty").exists()).toBe(true);
    // L'aperçu modifié devient un onglet permanent : le cœur répond après la première lettre.
    await flushPromises();

    const next = await type(app, "https://exemple.test/ab");
    expect(next).toContain("RequestEditor");
    expect(next).not.toContain("ZoneView");
    expect(next).not.toContain("TreeRow");

    // Revenir au texte enregistré retire « ● ».
    const saved = useWorkbenchStore().editors[`${BOUTIQUE_TESTS}::sante.yml`]?.saved ?? "";
    expect(await type(app, (JSON.parse(saved) as { url: string }).url)).toContain("ZoneView");
    expect(app.find(".zone__dirty").exists()).toBe(false);
  });

  it("retrouve une requête de l'arborescence sans la parcourir à chaque fois", () => {
    let read = 0;
    const request = (path: string): TreeNode =>
      ({
        kind: "request",
        name: path,
        get path() {
          read += 1;
          return path;
        },
      }) as unknown as TreeNode;
    const nodes = [
      {
        kind: "folder",
        name: "A",
        path: "A",
        children: [request("A/un.yml"), request("A/deux.yml")],
      },
      request("trois.yml"),
    ] as unknown as TreeNode[];

    expect(findRequest(nodes, "A/deux.yml")?.name).toBe("A/deux.yml");
    expect(findRequest(nodes, "A")?.kind).toBe("folder");
    const once = read;
    expect(findRequest(nodes, "trois.yml")?.name).toBe("trois.yml");
    expect(findRequest(nodes, "absente.yml")).toBeNull();
    expect(read).toBe(once);
  });
});
