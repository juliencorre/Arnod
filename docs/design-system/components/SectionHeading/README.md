# SectionHeading

En-tête d'une section d'un projet dans la barre latérale (maquette 1.2-h) : icône, nom, puis,
pour un arbre, un chevron après le nom ; le nombre d'éléments au bord droit, puis ses actions.

Source : `src/components/ui/SectionHeading.vue` et `SectionIcon.vue` (aperçu statique recopié à
la main, styles du code).

## Quand l'employer

Chaque section d'un projet : « Contrats de service », « Référentiel de tests », puis les sections
à venir (tableau de bord, produits, exigences, mocks, templates, suites, campagnes, anomalies),
dont les icônes existent déjà (groupe « Icônes »). L'icône (16 px) s'aligne sur le nom du projet,
le nom de la section sur les lignes de premier niveau de son arbre (grille `tree-*`).

Un arbre (`expanded`) se replie : replié, il reste une ligne de la barre, son nombre au bord droit
et son « + » au survol ou au focus ; déplié, l'en-tête est la tête de sa bande (fond
`--color-chip`, collée au défilement), son « + » au bord droit. Une page (sans `expanded`) n'a ni
chevron ni bande.

## Ce que fournit l'appelant

- `icon` : le nom d'une icône de section ; `title` : le nom de la section ; `count` : le nombre
  d'éléments, masqué à zéro.
- Les actions dans l'emplacement par défaut, en général un « + » nommé par `aria-label`.

## À éviter

Un texte d'aide sous une section vide : une ligne d'ajout (« + Ajouter un contrat ») suffit.
