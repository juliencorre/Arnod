import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { folderMessage, type FolderSource } from "@/stores/transfer";
import type { FolderTransferDone } from "@/types/ipc";

beforeEach(() => {
  setActivePinia(createPinia());
});

const test: FolderSource = {
  projectId: "a",
  path: "commandes/Parcours",
  name: "Parcours",
  template: false,
};
const done = (notes: FolderTransferDone["notes"] = []): FolderTransferDone => ({
  projectId: "b",
  path: "Parcours",
  name: "Parcours",
  notes,
  undoToken: "t",
});

describe("notification d'un dossier glissé", () => {
  it("dit ce qui a été fait, puis seulement ce qu'il faut vérifier", () => {
    expect(folderMessage(test, done(), "folder", "move", "a")).toBe("« Parcours » déplacé.");
    expect(
      folderMessage(
        test,
        done([
          { title: "Jeu de données", detail: "« données/cas.csv » est copié.", warning: false },
          { title: "Variables", detail: "{{token}} inconnue dans « PetShop ».", warning: true },
        ]),
        "folder",
        "copy",
        "b",
      ),
    ).toBe(
      "« Parcours » copié dans « l'autre projet ». À vérifier : {{token}} inconnue dans « PetShop ».",
    );
  });

  it("un test devient un template ; un template devient un test ou une utilisation", () => {
    expect(folderMessage(test, done(), "toTemplate", "move", "a")).toBe(
      "Template « Parcours » créé.",
    );
    const template: FolderSource = { ...test, path: "templates/Parcours", template: true };
    expect(folderMessage(template, done(), "fromTemplate", "move", "a")).toBe(
      "« Parcours » utilise le template « Parcours ».",
    );
    expect(folderMessage(template, done(), "fromTemplate", "copy", "a")).toBe(
      "Test « Parcours » créé depuis le template.",
    );
  });
});
