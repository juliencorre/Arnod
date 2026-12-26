# MenuButton

Bouton qui ouvre un menu, et ses trois proches : `SplitButton` (une action et ses variantes),
`MoreMenu` (« ⋯ ») et `IconButton` (copier, filtrer, ouvrir dans une fenêtre).

Source : `src/components/ui/MenuButton.vue`, `SplitButton.vue`, `MoreMenu.vue` et `IconButton.vue`
(aperçu statique recopié à la main, styles du code).

## Quand employer lequel

- `MenuButton` : son libellé nomme ce que le menu fait, « ▾ » l'annonce (« Filtrer ▾ », « Ajouter à un
  test ▾ »). Le menu suit le bouton : une de ses entrées agit, le bouton seul ne fait rien.
- `SplitButton` : la moitié gauche lance l'action courante (« + Étape »), « ▾ » propose les autres. Un
  trait sépare les deux moitiés, en plein comme en contour : ce sont deux gestes.
- `MoreMenu` : tout ce qui n'a pas de place dans la barre ou au bout d'une ligne. Ses entrées gardent
  leur nom, leur raccourci et leurs conditions ; « Supprimer » est la dernière, en rouge.
- `IconButton` : un geste connu au bout d'une rangée, sans libellé. Trois icônes existent : copier,
  filtrer et ouvrir dans une fenêtre ; `pressed` montre que le filtre est ouvert.

## Ce que fournit l'appelant

- `label` (nom du bouton et du menu), `items` (voir `Menu`), l'événement `select`. `spoken` précise le
  nom pour un lecteur d'écran, en commençant par le texte montré.
- `SplitButton` : `label` et `other` (« Choisir une autre nature d'étape »), les événements `press` et `select` ;
  l'emplacement `picker` remplace le menu par une palette.
- `MoreMenu` : `count` (options cochées, en pastille).
- `MoreMenu` et `IconButton` : `edge` (aligné sur le bord droit de sa ligne).

## Hauteur

`control-md` (32 px) dans une barre, `control-sm` (28 px) avec `small`, « ⋯ » et les icônes.

## À éviter

Un « ▾ » écrit à la main dans un bouton. Un menu d'une seule entrée : un bouton suffit. Une icône dont le
geste ne se devine pas : elle va sous « ⋯ », avec son nom.
