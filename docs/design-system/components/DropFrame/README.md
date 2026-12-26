# DropFrame

Cadre qui entoure ce qui recevra ce que l'on glisse ; sa phrase dit ce que fera le dépôt.

Source : `src/components/ui/DropFrame.vue` (aperçu statique recopié à la main, styles du code).

## Quand l'employer

Une grande surface qui reçoit un dépôt : la page d'une campagne, la fiche d'une exigence, « Données »,
ou le projet qui prendra un fichier de l'explorateur. Une ligne d'une liste ou de la barre latérale n'a
pas de cadre : elle prend le fond `color-accent-soft` et un anneau d'un pixel. Une place dans une liste
ordonnée se montre par un trait.

Un seul cadre à la fois dans la fenêtre (`useDragMark`) : sur ce qui recevra vraiment le dépôt.

## Ce que fournit l'appelant

- `text` : « Déposez pour … », la suite dit ce qui se passera et où (« … pour ajouter à « Boutique » »).
- `detail` : une précision, si la surface est assez large.
- `below` : la phrase se pose sous une surface trop basse pour elle.
- Un parent positionné : le cadre le couvre.

## Clavier et accessibilité

Le cadre est `aria-hidden` et laisse passer le pointeur : la même action est dans un menu.

## À éviter

Un cadre sur ce qui refusera le dépôt : le pointeur « interdit » suffit. Une phrase qui parle du geste
sans son effet (« Déposez ici »).
