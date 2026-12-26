/**
 * Un seul style par geste (docs/plan-meme-barre.md, R1 à R5, MB15) : aucun composant ne s'écarte du
 * design system sans le dire ici. Ce que chaque règle lit est dans `tests/designSystem.ts`.
 */
import { describe, expect, it } from "vitest";

import { componentPaths, cssRules, rawSource, rulesOf } from "./css";
import { deviations, type Deviation, type Rule } from "./designSystem";

/** Écart voulu : son composant, ce qui s'écarte, et pourquoi. */
interface Exception {
  file: string;
  rule: Rule;
  where: string[];
  why: string;
}

const TINT =
  "la teinte dit la portée, le code ou la méthode choisis, le cadre reste celui d'un champ";
const CHOSEN = "la barre de la page n'a pas de bouton plein : il va à l'action de l'élément montré";
const HOME = "au bout de la barre d'un accueil, qui n'est pas la page d'un onglet";
const PREFERENCES = "un seul à la fois, dans la fenêtre des préférences, qui n'en a pas d'autre";

const EXCEPTIONS: Exception[] = [
  // --- Les composants du design system eux-mêmes ------------------------------------
  {
    file: "ui/TabRow.vue",
    rule: "onglets",
    where: ["div.tab-row__tabs"],
    why: "la rangée d'onglets commune",
  },
  {
    file: "ui/SegmentedControl.vue",
    rule: "choix",
    where: ["input.segments__input"],
    why: "le choix court commun",
  },
  { file: "ui/ChoiceGroup.vue", rule: "choix", where: ["input"], why: "le choix expliqué commun" },
  // --- Formes propres à un écran ----------------------------------------------------
  {
    file: "zones/ZoneView.vue",
    rule: "onglets",
    where: ["div.zone__tabs"],
    why: "les onglets d'une fenêtre se ferment, se déplacent et se détachent, pas ceux d'une page",
  },
  {
    file: "flow/FlowDiagram.vue",
    rule: "hauteur",
    where: ["button.node"],
    why: "la disposition du schéma donne sa taille à chaque nœud (lib/flowLayout.ts)",
  },
  {
    file: "workbench/EnvironmentChip.vue",
    rule: "hauteur",
    where: [".chip--project"],
    why: "la pastille d'un projet plié tient dans sa ligne ; sa cible est étendue à 24 px",
  },
  {
    file: "workbench/EnvironmentsTab.vue",
    rule: "champ",
    where: [".envs__scope--shared", ".envs__scope--local"],
    why: TINT,
  },
  {
    file: "workbench/ExpectedResponses.vue",
    rule: "champ",
    where: [".expected__code--2xx", ".expected__code--4xx", ".expected__code--5xx"],
    why: TINT,
  },
  {
    file: "workbench/RequestEditor.vue",
    rule: "champ",
    where: [
      ".editor__method",
      ".editor__method--get",
      ".editor__method--post, .editor__method--put, .editor__method--patch",
      ".editor__method--delete",
      ".editor__method--gql",
    ],
    why: "la méthode est la tête du champ de l'adresse, qui porte le cadre ; sa teinte la nomme",
  },
  {
    file: "workbench/SelectionBar.vue",
    rule: "supprimer",
    where: ["button.selection__action « Supprimer »"],
    why: "la barre d'une sélection n'est faite que de ses actions ; « Annuler » la rattrape",
  },
  // --- Bouton plein hors d'une barre de page ou d'une fenêtre -----------------------
  {
    file: "workbench/RequestEditor.vue",
    rule: "plein",
    where: ["BaseButton « Connecter / Envoyer »"],
    why: "« Envoyer » est dans l'adresse d'une requête, dont il est l'action",
  },
  {
    file: "workbench/ConflictPanel.vue",
    rule: "plein",
    where: ["BaseButton « Appliquer et enregistrer »", "BaseButton « Restaurer »"],
    why: "le conflit prend la place de l'envoi tant qu'il n'est pas réglé",
  },
  {
    file: "contracts/ContractTab.vue",
    rule: "plein",
    where: ["BaseButton « Créer les requêtes (${missing.length}) / Créer la requête »"],
    why: CHOSEN,
  },
  {
    file: "contracts/OperationPanel.vue",
    rule: "plein",
    where: ["BaseButton « Créer la requête »"],
    why: CHOSEN,
  },
  {
    file: "contracts/ContractSource.vue",
    rule: "plein",
    where: ["BaseButton « Enregistrer »"],
    why: CHOSEN,
  },
  {
    file: "import/ImportReportTab.vue",
    rule: "plein",
    where: ["BaseButton « Accepter la proposition »"],
    why: CHOSEN,
  },
  {
    file: "steps/StepsCatalog.vue",
    rule: "plein",
    where: ["BaseButton « Ajouter au projet »", "BaseButton « Mettre à jour en »"],
    why: CHOSEN,
  },
  {
    file: "projects/HomeBar.vue",
    rule: "plein",
    where: ["BaseButton « + Nouveau test »"],
    why: HOME,
  },
  {
    file: "projects/AllProjects.vue",
    rule: "plein",
    where: ["BaseButton « + Nouveau projet »"],
    why: HOME,
  },
  {
    file: "workspaces/WorkspaceHome.vue",
    rule: "plein",
    where: ["BaseButton « + Nouveau projet »"],
    why: HOME,
  },
  {
    file: "projects/ProjectForm.vue",
    rule: "plein",
    where: ["BaseButton « Créer le projet »"],
    why: "le formulaire est le contenu d'une fenêtre, ou du premier lancement",
  },
  {
    file: "home/TryStep.vue",
    rule: "plein",
    where: ["BaseButton « Essayer »"],
    why: "plein seulement au premier lancement, dès qu'il y a de quoi essayer",
  },
  {
    file: "startup/StartupProblemScreen.vue",
    rule: "plein",
    where: ["BaseButton.startup-problem__option-button"],
    why: "l'issue recommandée d'un démarrage arrêté, seule vue de la fenêtre",
  },
  {
    file: "layout/NewWorkspacePopover.vue",
    rule: "plein",
    where: ["BaseButton « Créer »"],
    why: "une petite fenêtre a son bouton plein",
  },
  {
    file: "preferences/UpdatesSection.vue",
    rule: "plein",
    where: [
      "BaseButton « Redémarrer maintenant »",
      "BaseButton « Réessayer / Installer »",
      "BaseButton « Voir la version »",
    ],
    why: PREFERENCES,
  },
  {
    file: "preferences/CertificateCard.vue",
    rule: "plein",
    where: ["BaseButton « Faire confiance »"],
    why: PREFERENCES,
  },
];

const ROOT = "src/components/";
const shared = cssRules("src/styles.css");

/** Écarts de tous les composants, avec leur fichier. */
const found = componentPaths().flatMap((path) =>
  deviations(rawSource(path), shared).map((deviation) => ({
    file: path.startsWith(ROOT) ? path.slice(ROOT.length) : path,
    ...deviation,
  })),
);

const allows = (e: Exception, d: Deviation & { file: string }, where: string): boolean =>
  e.file === d.file && e.rule === d.rule && d.where === where;

describe("design system (docs/design-system/)", () => {
  it("aucun composant ne s'en écarte sans le dire", () => {
    expect(found.length).toBeGreaterThan(0);
    const undeclared = found
      .filter((d) => !EXCEPTIONS.some((e) => e.where.some((where) => allows(e, d, where))))
      .map((d) => `${d.file} · ${d.rule} · ${d.where} · ${d.value}`);
    expect(
      undeclared,
      "Prenez un jeton de src/styles.css ou un composant de components/ui/ ; un écart voulu se déclare dans EXCEPTIONS, avec sa raison.",
    ).toEqual([]);
  });

  it("chaque exception sert encore", () => {
    const useless = EXCEPTIONS.flatMap((e) =>
      e.where
        .filter((where) => !found.some((d) => allows(e, d, where)))
        .map((where) => `${e.file} · ${e.rule} · ${where}`),
    );
    expect(useless, "Retirez l'exception : le composant suit le design system.").toEqual([]);
  });

  it("la feuille commune suit les échelles qu'elle définit", () => {
    // Elle porte les jetons (couleurs : tests/theme.spec.ts) et l'habillage des champs : seules les
    // échelles valent pour elle. `:root` garde la taille de texte choisie dans le système.
    const own = deviations(`<style>${rawSource("src/styles.css")}</style>`)
      .filter((d) => ["texte", "graisse", "rayon"].includes(d.rule) && d.where !== ":root")
      .map((d) => `${d.rule} · ${d.where} · ${d.value}`);
    expect(own).toEqual([]);
  });
});

/** Aperçus des composants, écrits à la main : une fiche chacun sur la page du design system. */
const PREVIEWS = Object.entries(
  import.meta.glob<string>("/docs/design-system/components/*/preview.html", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
).map(([path, html]) => ({ name: path.split("/").at(-2) ?? path, html }));

describe("aperçus du design system", () => {
  /** Dernière classe d'un sélecteur, sans son pseudo-élément : « .menu__popover::before ». */
  const lastClass = (selector: string): string =>
    [...selector.replace(/::.*$/, "").matchAll(/\.([\w-]+)/g)].at(-1)?.[1] ?? "";

  it("un calque en position absolue garde son composant pour repère", () => {
    // Le flou posé derrière un menu (`::before`) couvrait toute la fiche, menu en « static ».
    const layered = new Set(
      componentPaths()
        .flatMap(cssRules)
        .filter((rule) => rule.declarations.get("position") === "absolute")
        .flatMap((rule) => rule.selectors.filter((s) => s.includes("::")).map(lastClass)),
    );
    expect(layered).toContain("menu__popover");
    const lost = PREVIEWS.flatMap(({ name, html }) =>
      rulesOf(/<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "")
        .filter((rule) => rule.declarations.get("position") === "static")
        .flatMap((rule) => rule.selectors.filter((s) => layered.has(lastClass(s))))
        .map((selector) => `${name} · ${selector}`),
    );
    expect(lost).toEqual([]);
  });

  it("un pictogramme y a le tracé de son composant", () => {
    // Le chevron d'une section ouverte pointait à gauche : ancien tracé, tourné par le nouveau style.
    const icons = (source: string): { icon: string; line: string }[] =>
      [...source.matchAll(/<svg([^>]*)>([\s\S]*?)<\/svg>/g)].flatMap(([, tag = "", inner = ""]) => {
        const icon = /(?<![:\w-])class="([\w-]+)"/.exec(tag)?.[1];
        if (icon === undefined) return [];
        return [...inner.matchAll(/(?<![:\w-])d="([^"]+)"/g)].map(([, line = ""]) => ({
          icon,
          line,
        }));
      });
    const drawn = componentPaths().flatMap((path) => icons(rawSource(path)));
    expect(drawn.map((d) => d.icon)).toContain("section-head__chevron");
    const stale = PREVIEWS.flatMap(({ name, html }) =>
      icons(html)
        .filter(({ icon }) => drawn.some((d) => d.icon === icon))
        .filter(({ icon, line }) => !drawn.some((d) => d.icon === icon && d.line === line))
        .map(({ icon, line }) => `${name} · ${icon} · ${line}`),
    );
    expect(stale).toEqual([]);
  });
});

/** Gabarit et style d'un petit composant. */
const component = (template: string, style = ""): string =>
  `<template>${template}</template>\n<style scoped>${style}</style>`;

describe("ce que chaque règle voit", () => {
  const rules = (source: string): string[] =>
    deviations(source).map((d) => `${d.rule} · ${d.where} · ${d.value}`);

  it("texte et graisse : l'échelle, deux graisses, la forme courte comprise", () => {
    const style = `
      .a { font-size: 0.8125rem; font-weight: 700; }
      .b { font: 500 0.75rem/1 var(--font-mono); }
      .c { font-size: var(--text-small); font-weight: 600; }
      .d { font: 600 var(--text-small) / 1.4 var(--font-mono); }
      .e { font: inherit; }`;
    expect(rules(component("<p class='a b c d e' />", style))).toEqual([
      "texte · .a · 0.8125rem",
      "graisse · .a · 700",
      "texte · .b · 500 0.75rem/1 var(--font-mono)",
      "graisse · .b · 500 0.75rem/1 var(--font-mono)",
    ]);
  });

  it("rayon : l'échelle, ou le coin d'un élément imbriqué dans son cadre", () => {
    const style = `
      .a { border-radius: 6px; }
      .b { border-top-left-radius: 4px; }
      .c { border-radius: var(--radius-md) 0 0 var(--radius-md); }
      .d { border-radius: calc(var(--radius-md) - 1px); }
      .e { border-radius: 50%; }`;
    expect(rules(component("<p class='a b c d e' />", style))).toEqual([
      "rayon · .a · 6px",
      "rayon · .b · 4px",
    ]);
  });

  it("couleur : aucune valeur écrite dans un composant", () => {
    const style =
      ".a { color: #c00; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2); border-color: var(--color-border); }";
    expect(rules(component("<p class='a' />", style))).toEqual([
      "couleur · .a · color: #c00",
      "couleur · .a · box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2)",
    ]);
  });

  it("hauteur : un contrôle prend celles de l'échelle, un bouton en a toujours une", () => {
    const template = `
      <button type="button" class="nu">A</button>
      <button type="button" class="haut">B</button>
      <button type="button" class="large">C</button>
      <button type="button" :class="['calcule', { actif: on }]">D</button>
      <BaseButton class="base">E</BaseButton>
      <div class="boite" />`;
    const style = `
      .haut { min-height: 1.75rem; }
      .large { min-height: var(--control-lg); }
      .calcule { height: var(--control-sm); }
      .calcule.actif { height: 30px; }
      .base { height: 2.25rem; }
      .boite { height: 12rem; }`;
    expect(rules(component(template, style))).toEqual([
      "hauteur · .haut · min-height: 1.75rem",
      "hauteur · .calcule.actif · height: 30px",
      "hauteur · .base · height: 2.25rem",
      "hauteur · button.nu · aucune",
    ]);
  });

  it("champ : son cadre et son fond viennent de la feuille commune", () => {
    const template = `
      <input class="nom" type="text" /><select class="sorte" /><textarea class="note" />
      <div class="nom-de-boite" />`;
    const style = `
      .nom { flex: 1; border: 1px solid var(--color-border); }
      .sorte { max-width: 12rem; }
      textarea { background: var(--color-bg); min-height: 6rem; }
      .nom-de-boite { border: 1px solid var(--color-border); }`;
    expect(rules(component(template, style))).toEqual([
      "champ · .nom · border: 1px solid var(--color-border)",
      "champ · textarea · background: var(--color-bg)",
    ]);
  });

  it("libelle : relié à son champ, son style vient de la feuille commune", () => {
    const style = `label { font-weight: 600; }
.nom { font-size: var(--text-body); color: inherit; }
.case { font-weight: 600; }`;
    expect(
      rules(
        component(
          `<label :for="id">Nom</label><label class="nom" for="b">Dossier</label>
<label class="case"><input type="checkbox" /> Une réponse, pas un libellé</label>`,
          style,
        ),
      ),
    ).toEqual([
      "libelle · label · font-weight: 600",
      "libelle · .nom · font-size: var(--text-body)",
    ]);
    // Sans champ relié, `label` n'enveloppe que des cases : leur texte est le leur.
    expect(rules(component(`<label><input type="checkbox" /> Tout</label>`, style))).toEqual([]);
    expect(
      rules(component(`<fieldset><legend class="nom">Tests</legend></fieldset>`, style)),
    ).toEqual([
      "libelle · label · font-weight: 600",
      "libelle · .nom · font-size: var(--text-body)",
    ]);
  });

  it("onglets et choix : par TabRow, SegmentedControl et ChoiceGroup", () => {
    const template = `
      <div role="tablist" class="onglets" />
      <div role="radiogroup" class="portee" />
      <label><input type="radio" /></label>
      <input type="checkbox" />`;
    expect(rules(component(template))).toEqual([
      "onglets · div.onglets · tablist",
      "choix · div.portee · radiogroup",
      "choix · input · radio",
    ]);
  });

  it("plein : au bout de la barre d'une page ou dans une fenêtre, variante calculée comprise", () => {
    const template = `
      <PageBar><template #main><BaseButton variant="primary">Exécuter</BaseButton></template></PageBar>
      <BaseDialog><template #footer><BaseButton variant="primary">Créer</BaseButton></template></BaseDialog>
      <PageBar><template #actions><BaseButton variant="primary">Ajouter</BaseButton></template></PageBar>
      <BaseButton :variant="seul ? 'primary' : 'secondary'">{{ n > 1 ? "Tout envoyer" : "Envoyer" }}</BaseButton>
      <BaseButton>Annuler</BaseButton>`;
    expect(rules(component(template))).toEqual([
      "plein · BaseButton « Ajouter » · primary",
      "plein · BaseButton « Tout envoyer / Envoyer » · seul ? 'primary' : 'secondary'",
    ]);
  });

  it("supprimer : jamais un bouton visible d'une page, sauf dans la fenêtre qui le confirme", () => {
    const template = `
      <BaseButton variant="danger">Supprimer</BaseButton>
      <BaseDialog><BaseButton variant="danger">Supprimer</BaseButton></BaseDialog>
      <p>Supprimer est sous « ⋯ ».</p>`;
    expect(rules(component(template))).toEqual(["supprimer · BaseButton « Supprimer » · visible"]);
  });
});
