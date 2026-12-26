# PageBar

Barre d'une page ouverte dans un onglet : d'où l'on vient, le titre, ce qu'il faut savoir, puis les
commandes au bord droit. La même partout.

Source : `src/components/ui/PageBar.vue`, `EditableTitle.vue` et `pageBar.ts` (aperçu statique recopié
à la main, styles du code).

## Quand l'employer

En tête de toute page : un test, un contrat, un dossier, un run, une exigence, une campagne, le
catalogue des étapes. La requête garde sa ligne de titre, qui sert aussi dans la page d'un test ou d'un
contrat ; un accueil (projet, workspace) a la sienne, à 26 px.

## Ce que fournit l'appelant

- `titleId`, `title` : le titre et l'identifiant qui nomme la page (`aria-labelledby`). `heading` vaut
  `h1` pour une vue qui occupe toute la fenêtre, `h2` sinon.
- `crumbs` : d'où vient la page, du plus lointain au parent direct ; un parent qui s'ouvre porte
  `open`, le chemin entier d'un dossier va dans `title`.
- `editable` : le nom accessible du champ, si le titre se renomme sur place ; F2 y place le curseur
  quand le « ⋯ » l'annonce. L'événement `rename` donne le nom, `reset()` rend l'ancien s'il est refusé.
- `code` : un identifiant devant le titre (« EX-PAI-012 »).
- `menu` : les entrées du « ⋯ », « Supprimer » en dernier ; `menuLabel` les nomme.
- Emplacements : `facts` (un ou deux `BarFact` ou `StateTag`), `actions` (en contour), `help` (texte du
  « ? »), `main` (l'action principale, un seul bouton plein). Ils reçoivent `reduced` et `narrow`.

## À l'étroit

Sous 46 rem (`reduced`), il reste le parent direct ; sous 34 rem (`narrow`), le fil d'Ariane s'efface.
Le titre garde 12 rem, ou toute sa longueur. Quand les commandes ne tiennent plus à côté de lui, elles
passent ensemble sur une seconde ligne, au bord droit.

## À éviter

- Une commande destructrice, un second bouton plein ou une phrase d'aide dans la barre.
- Une commande de la page posée ailleurs que dans sa barre ou sous son « ⋯ ».
