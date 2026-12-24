# HelpButton

« ? » et le texte qu'il montre : l'aide d'une page ou d'un bloc, à la demande.

Source : `src/components/ui/HelpButton.vue` (aperçu statique recopié à la main, styles du code).

## Quand l'employer

- Dans la barre d'une page (emplacement `help` de `PageBar`), un seul par page : à quoi elle sert, ce
  qui y est calculé, d'où viennent ses chiffres.
- À côté du titre d'un bloc, quand un mot demande une explication (« Exécutions 3 ? »).

Une conséquence ne se range jamais derrière « ? » : un environnement protégé, un fichier réécrit, une
action qui ne se rattrape pas se disent à l'écran, à l'endroit où l'on agit.

## Ce que fournit l'appelant

- Le texte dans le contenu, en un à trois paragraphes courts.
- `label` : le nom du bouton (« Aide sur les exigences »), « Aide sur cette page » par défaut.

## Clavier et accessibilité

Entrée ou Espace ouvre et ferme, Échap ferme et garde le focus sur le bouton, un clic ailleurs ferme. Le
texte est dans la page, relié au bouton (`aria-expanded`, `aria-controls`). Il se pose sous le bouton,
dans la fenêtre, et suit le défilement (`usePlacement`).

## À éviter

Une phrase d'aide affichée en permanence sous un titre ou un champ. Un « ? » par ligne d'un tableau : une
infobulle (`title`) suffit.
