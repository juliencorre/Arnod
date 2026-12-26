# ItemRow

Liste d'une page en liste et détail : ses lignes (`ItemRow`), et au-dessus d'elles leur filtre
(`ListFilter`) et les critères posés (`FilterChip`).

Source : `src/components/ui/ItemRow.vue`, `ListFilter.vue` et `FilterChip.vue` (aperçu statique recopié à
la main, styles du code).

## Quand les employer

Une page qui montre une liste d'éléments et, à côté, celui qui est choisi : exigences, anomalies. La
ligne ne fait que choisir ; ce qu'on fait de l'élément est dans son détail.

- `ItemRow` : le nom, sur deux lignes au plus, et ce qui compte au bord droit (une marque, une
  sévérité) ; dessous, l'identifiant et où en est l'élément. Une ligne qui ne s'applique plus est
  estompée (`muted`).
- `ListFilter` : premier élément de la liste, il reste visible quand elle défile. Un champ de recherche
  si la liste en a un, puis un seul « Filtrer ▾ », dont chaque sous-menu est un critère avec ses
  nombres.
- `FilterChip` : un critère posé, écrit au-dessus de la liste ; son × le retire. Il sert aussi seul, à
  côté d'un « Filtrer ▾ » (vue d'un dossier).

## Ce que fournit l'appelant

- `ItemRow` : `title`, `code`, `note`, `shown`, et l'emplacement `end`. La liste pose `data-item`,
  `tabindex` et le clavier par `useRowKeys`.
- `ListFilter` : `items` (voir `Menu`), `criteria`, `v-model:text`, les événements `select` et `remove`.
- Une liste vide dit quel critère la vide (« Aucune exigence de type Sécurité. »).

## Clavier

Un seul arrêt de tabulation, sur la ligne choisie ; ↑ ↓, Début et Fin choisissent, sans rien écrire. Un
critère retiré rend le focus à « Filtrer ▾ ».

## À éviter

Une case ou une rangée de choix de plus à côté du filtre : c'est un critère, il va dans le menu. Un
bouton dans une ligne : il va dans le détail.
