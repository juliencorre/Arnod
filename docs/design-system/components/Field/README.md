# Field

Champ de saisie, liste déroulante, case à cocher et bouton radio : quatre contrôles natifs,
habillés par les règles de base de `src/styles.css`.

Source : `src/styles.css` (règles `:where(input…, textarea)`, `select`, `input[type="checkbox"]` et
`input[type="radio"]`). Un champ prend son style sans classe ; un écran n'écrit que ce qui change :
sa largeur, `font-family: var(--font-mono)` ou `min-height: var(--control-sm)`.

## Règles

- **Hauteur.** `control-md` (32 px) dans un formulaire et pour l'adresse d'une requête,
  `control-sm` (28 px) dans une ligne de tableau ou une barre d'outils, `control-lg` (40 px) pour un
  champ seul en tête d'une vue (« Essayer une étape », la recherche).
- **Champ.** Fond `color-surface`, bord `color-border-strong`, rayon `radius-md`, texte
  `text-body`, 10 px de marge à gauche et à droite. Texte indicatif en `color-subtle`. Sur une ligne, la
  hauteur vient de l'échelle, jamais d'un rembourrage vertical.
- **Discret** (`field--quiet`). Il se lit comme un texte ; son cadre paraît au survol et au focus : nom
  écrit sur place, description, cellule d'un tableau.
- **Groupe** (`field-group` autour, `field--bare` sur le champ). Le cadre et le contour de focus sont ceux
  du groupe : l'adresse d'une requête avec sa méthode, « Essayer une étape » avec sa nature.
- **Désactivé.** Fond `color-chip`, texte `color-muted`. **Refusé** (`aria-invalid`) : bord
  `color-danger`, le message dessous dit pourquoi.
- **Libellé.** Au-dessus du champ, en `text-small`, 400 et `color-muted` : le libellé ne doit jamais
  être plus fort que la valeur. Il vient de la feuille commune pour un `<label for>` et un `<legend>` ;
  ailleurs, la classe `.field-label` donne le même. `.field-label--title` écrit le titre d'un groupe de
  réglages (13 px, 600), `.caption` l'en-tête d'un bloc dans un volet (12 px, 600).
- **Liste déroulante.** Même gabarit que le champ ; la flèche est dessinée en CSS. Un écran qui
  change le fond d'une liste écrit `background-color`, pas `background`, pour garder la flèche.
- **Case à cocher.** 16 px, rayon `radius-sm`, bord `color-border-control` (3:1 sur les fonds de
  l'interface) ; cochée : fond `color-accent` et coche `color-accent-text` (7:1). Pour
  tout ce qui s'allume ou s'éteint, qu'un bouton « Enregistrer » suive ou non ; le libellé dit ce qui est
  activé, sans « Activer ».
- **Bouton radio.** Même gabarit que la case, rond (`radius-pill`) ; choisi : fond `color-accent`
  et point `color-accent-text`. Un choix s'écrit avec `SegmentedControl` (court) ou `ChoiceGroup`
  (expliqué), jamais avec des boutons radio posés à la main ; dans un menu, avec une entrée à choix
  unique de `Menu`.
- **Focus.** Contour de 2 px en `color-focus`, à l'intérieur du bord.

## À éviter

Un champ, une case, un bouton radio ou une liste au style du système : ils sortent de la palette
(bleu, gris) dans les deux thèmes. Recopier le gabarit d'un champ, son bord ou son fond dans un écran :
`tests/design-system.spec.ts` le refuse. Un bord de case plus pâle que `color-border-control` : sous 3:1, le
contrôle ne se voit plus.
