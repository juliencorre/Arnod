# Button

Bouton de l'application, en quatre variantes : principal, secondaire, danger et lien.

Source : `src/components/ui/BaseButton.vue` (aperçu statique recopié à la main, styles du code).

## Quand l'employer

- `primary` : l'action principale, une seule à la fois : au bout de la barre d'une page (« ▶ Exécuter »),
  au bout du pied d'une fenêtre (« Créer »), à côté de l'adresse d'une requête (« Envoyer »). Fond
  `color-accent`, texte `color-accent-text`.
- `secondary` (par défaut) : les autres actions (« Annuler », « Importer »).
- `danger` : une action destructrice, dans la fenêtre qui la confirme ; texte `color-danger`, bord
  rouge au survol. Dans une page, « Supprimer » est sous « ⋯ ».
- `link` : une action textuelle dans une liste ou une section (« + Ajouter un projet »), 24 px de haut
  (`control-xs`). Le nom d'un élément qui s'ouvre au clic prend la classe `.link` : même couleur, graisse
  du texte qui l'entoure.

Hauteur `control-md` (32 px), texte `text-body` en graisse 600, rayon `radius-md`, y compris
« Envoyer », à côté de l'adresse d'une requête. `small` donne la hauteur `control-sm` (28 px), même
texte et même rayon : pour une action dans une ligne de titre, une barre d'outils ou en tête d'une
liste (« Ajouter à un test ▾ », « + Créer les requêtes (2) »), jamais pour l'action principale.

## Ce que fournit l'appelant

- Le libellé dans le contenu : un verbe à l'infinitif, sans point final.
- `variant`, `type` (`button` ou `submit`), `small` et `disabled`.

## Clavier et accessibilité

Vrai `<button>` : Entrée et Espace l'activent ; contour de focus `color-focus`. Un bouton désactivé
reste visible (opacité 0,55). Un bouton fait d'une seule icône porte un `aria-label`.

## À éviter

- Deux boutons principaux côte à côte.
- Une confirmation quand rien n'est perdu : préférer une notification avec « Annuler ».
