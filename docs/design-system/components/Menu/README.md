# Menu

Menu déroulant accessible au clavier (motif WAI-ARIA « menu »), avec en-tête, choix, nuanciers,
mentions, raccourcis, sous-menus et séparateurs.

Source : `src/components/ui/BaseMenu.vue` et `menu.ts` (aperçu statique recopié à la main, styles
du code).

## Quand l'employer

Toutes les actions secondaires d'un élément (« ⋯ », clic droit, Maj+F10) et les choix d'une liste
courte (environnement, couleur). Panneau `color-surface`, bord `color-border`, rayon `radius-lg`,
ombre `shadow-popover` ; ligne active en `color-accent-soft`. Dès qu'une entrée se coche, toutes gardent
la colonne du ✓ : les libellés restent alignés.

## Ce que fournit l'appelant

Une liste d'entrées, « Supprimer » en dernier : `label`, et selon le besoin `checked` (choix, ✓), `swatch` (couleur),
`tag` (mention, « protégé »), `detail` (valeur en police à chasse fixe), `note` (précision à droite),
`hint` (seconde ligne), `shortcut`, `tone: "danger"`, `disabled`, `separatorBefore`, `group` (titre des
entrées qui suivent), `children` (sous-menu). Le déclencheur est fourni par l'emplacement `trigger`,
avec ses attributs. Une entrée grisée dit pourquoi dans sa `note` (« déjà joué »).

## Clavier

Flèches haut et bas pour se déplacer, Début et Fin pour aller aux extrémités, Entrée ou Espace
pour choisir, flèche droite pour ouvrir un sous-menu et gauche pour en sortir, Échap pour fermer
et rendre le focus au déclencheur.

## À éviter

Un menu pour une seule action : un bouton suffit. Un déclencheur écrit à la main : `MenuButton` et
`MoreMenu` le donnent.
