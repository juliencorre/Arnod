import { describe, expect, it } from "vitest";

import css from "@/styles.css?raw";

/** Jetons `--color-*` d'un bloc de déclarations CSS. */
function colorTokens(block: string): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const match of block.matchAll(/(?<name>--color-[a-z-]+):\s*(?<value>[^;]+);/g)) {
    const { name, value } = match.groups ?? {};
    if (name !== undefined && value !== undefined) tokens.set(name, value.trim());
  }
  return tokens;
}

/**
 * Contenu du premier bloc `:root… { ... }` qui suit `from` dans la feuille de style (`:root`,
 * `:root:not([data-theme="light"])` ou `:root[data-theme="dark"]`).
 */
function rootBlock(from: number): string {
  const open = css.slice(from).search(/:root[^{]*\{/);
  expect(open).toBeGreaterThanOrEqual(0);
  const start = from + open;
  return css.slice(start, css.indexOf("}", start));
}

const light = colorTokens(rootBlock(0));
const dark = colorTokens(rootBlock(css.indexOf("@media (prefers-color-scheme: dark)")));
/** Thème sombre forcé (Préférences → Apparence, 1.6-f). */
const forcedDark = colorTokens(rootBlock(css.indexOf(':root[data-theme="dark"] {')));
const themes = [
  ["clair", light],
  ["sombre", dark],
] as const;

/** Luminance relative WCAG 2 d'une couleur `#rrggbb`. */
function luminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (match === null) throw new Error(`Couleur hexadécimale attendue : ${hex}`);
  const [r, g, b] = match.slice(1).map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}

/** Paires premier plan / fond et contraste minimal exigé. */
const PAIRS: { foreground: string[]; background: string[]; minimum: number }[] = [
  {
    foreground: ["--color-text", "--color-muted"],
    background: [
      "--color-bg",
      "--color-surface",
      "--color-sidebar",
      "--color-chip",
      "--color-accent-soft",
    ],
    minimum: 4.5,
  },
  // Texte d'action sur une pastille ou une ligne mise en évidence.
  {
    foreground: ["--color-link"],
    background: ["--color-accent-soft"],
    minimum: 4.5,
  },
  {
    foreground: ["--color-link", "--color-success", "--color-danger"],
    background: ["--color-bg", "--color-surface", "--color-sidebar"],
    minimum: 4.5,
  },
  {
    foreground: ["--color-success", "--color-text"],
    background: ["--color-success-soft"],
    minimum: 4.5,
  },
  {
    foreground: ["--color-danger", "--color-text"],
    background: ["--color-danger-soft"],
    minimum: 4.5,
  },
  {
    foreground: ["--color-accent-text"],
    background: ["--color-accent", "--color-accent-hover"],
    minimum: 4.5,
  },
  {
    foreground: ["--color-toast-text", "--color-toast-action"],
    background: ["--color-toast-bg"],
    minimum: 4.5,
  },
  // Pastilles des natures d'étape : texte de la famille sur son fond.
  ...["calls", "data", "messages", "jobs", "interface", "code", "files"].map((family) => ({
    foreground: [`--color-family-${family}-text`],
    background: [`--color-family-${family}-bg`, "--color-surface"],
    minimum: 4.5,
  })),
  // Corps d'une réponse (lot A) : coloration sur le fond du corps et sur une valeur trouvée.
  {
    foreground: [
      "--color-text",
      "--color-muted",
      "--color-code-string",
      "--color-code-number",
      "--color-code-keyword",
      "--color-code-tag",
      "--color-code-attr",
    ],
    background: ["--color-surface", "--color-bg", "--color-match"],
    minimum: 4.5,
  },
  {
    foreground: ["--color-subtle", "--color-focus"],
    background: ["--color-bg", "--color-surface", "--color-sidebar"],
    minimum: 4.5,
  },
  // Action destructrice sur la barre de sélection, au fond color-text (4.1-a quater).
  {
    foreground: ["--color-danger-inverse"],
    background: ["--color-text"],
    minimum: 4.5,
  },
  // Bord des cases, radios et de l'interrupteur éteint (DE4, WCAG 1.4.11).
  {
    foreground: ["--color-border-control"],
    background: ["--color-bg", "--color-surface", "--color-sidebar"],
    minimum: 3,
  },
];

describe("thème (styles.css)", () => {
  it("définit chaque jeton de couleur dans les deux thèmes", () => {
    expect(light.size).toBeGreaterThan(0);
    expect([...dark.keys()].sort()).toEqual([...light.keys()].sort());
  });

  it.each(themes)("thème %s : couleurs en hexadécimal #rrggbb", (_name, tokens) => {
    for (const [name, value] of tokens) {
      expect(value, name).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it.each(themes)("thème %s : contrastes WCAG respectés", (_name, tokens) => {
    for (const { foreground, background, minimum } of PAIRS) {
      for (const fg of foreground) {
        for (const bg of background) {
          const fgValue = tokens.get(fg);
          const bgValue = tokens.get(bg);
          expect(fgValue, fg).toBeDefined();
          expect(bgValue, bg).toBeDefined();
          const ratio = contrast(fgValue ?? "", bgValue ?? "");
          expect(ratio, `${fg} sur ${bg} : ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(minimum);
        }
      }
    }
  });
});

describe("menus translucides", () => {
  const block =
    /@media (?<query>[^{]*prefers-reduced-transparency[^{]*)\{\s*:root \{(?<body>[^}]*)\}/.exec(
      css,
    )?.groups;

  it("seulement sans transparence réduite ni contraste renforcé ; opaques sinon", () => {
    expect(block?.query).toContain("(prefers-reduced-transparency: no-preference)");
    expect(block?.query).toContain("(prefers-contrast: no-preference)");
    expect(css.match(/--popover-bg:/g)).toHaveLength(1);
    expect(css.match(/--popover-filter:/g)).toHaveLength(1);
  });

  it.each(themes)(
    "thème %s : texte lisible quelle que soit la couleur devinée derrière",
    (_name, tokens) => {
      const percent = /var\(--color-surface\) (\d+)%, transparent/.exec(block?.body ?? "")?.[1];
      const alpha = Number(percent) / 100;
      const channels = (hex: string) =>
        [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
      const surface = channels(tokens.get("--color-surface") ?? "");
      for (const [behind, value] of tokens) {
        const under = channels(value);
        const seen = surface.map((c, i) => Math.round(alpha * c + (1 - alpha) * (under[i] ?? 0)));
        const background = `#${seen.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
        for (const fg of ["--color-text", "--color-muted", "--color-link", "--color-danger"]) {
          const ratio = contrast(tokens.get(fg) ?? "", background);
          expect(ratio, `${fg} devant ${behind} : ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(
            4.5,
          );
        }
      }
    },
  );
});

describe("thème forcé (1.6-f)", () => {
  it("le thème sombre forcé reprend chaque jeton du thème sombre du système", () => {
    expect(forcedDark.size).toBeGreaterThan(40);
    expect(Object.fromEntries(forcedDark)).toEqual(Object.fromEntries(dark));
  });

  it("le thème clair forcé écarte le thème sombre du système", () => {
    expect(css).toContain(':root:not([data-theme="light"]) {');
    expect(css).toMatch(/:root\[data-theme="light"\] \{\s*color-scheme: light;/);
    expect(css).toMatch(/:root\[data-theme="dark"\] \{\s*color-scheme: dark;/);
  });
});
