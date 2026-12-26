Arnod est une application de bureau de test d'API (Windows et Linux, sans droits administrateur),
pour des testeurs et des développeurs qui passent la journée dedans. L'interface est dense, calme
et entièrement utilisable au clavier : des fonds neutres chauds, une seule couleur d'action, du
texte en police système. Ce design system est tiré du code d'Arnod ; la page 0.5 de la maquette
l'affiche.

## Principes

- **Le contenu d'abord.** Les requêtes, réponses et résultats occupent la place ; l'interface reste
  en retrait (`color-bg`, `color-surface`, `color-sidebar`, bordures `color-border`).
- **L'essentiel se voit, le reste se range.** Une page montre son action principale et ce qui sert
  tous les jours. Une commande moins utile passe sous « ⋯ » avec son nom et son raccourci ; ce qui ne
  sert que dans un cas ne paraît que dans ce cas.
- **Une seule couleur d'action.** `color-accent` ne sert qu'au bouton principal et à ce qui est
  choisi (case cochée, onglet montré, réponse choisie) ; tout le reste se dit par le texte, les
  bordures et les états.
- **Jamais la couleur seule.** Un statut porte toujours une forme ou un mot : ✓ réussi, ✕ en échec,
  « réussies / exécutées » ; une pastille de workspace est toujours à côté du nom.
- **Tout au clavier.** Chaque action glissée ou survolée a son équivalent au clavier ou dans un
  menu ; le focus est toujours visible (`color-focus`).
- **Rien à confirmer quand rien n'est perdu.** Une suppression se fait tout de suite et se rattrape
  par la notification (« Annuler ») ; une modification s'enregistre seule.

## Contenu et ton

- Tout est en français, phrases courtes, sans jargon interne : on parle de requête, contrat,
  endpoint, test, étape, environnement, projet, workspace.
- Un bouton dit ce qu'il fait, à l'infinitif : « Envoyer », « Ajouter un contrat », « Annuler ».
  Une ligne d'ajout commence par « + » : « + Nouvelle requête », « + Ajouter un projet ».
- Les noms cités sont entre guillemets français : n requêtes créées sous le contrat « Boutique ».
- Une suppression s'appelle « Supprimer », partout ; elle se rattrape par « Annuler ».
- Un état tient en peu de mots : « ✓ Réussi · il y a 2 min », « Non enregistré · Réessayer ». Un
  enregistrement réussi ne se dit pas : c'est la règle.
- Une erreur dit la cause et ce qui la règle, sans excuse.
- Pas de phrase d'aide permanente : l'aide d'une page est derrière son « ? ». Ce qui a une
  conséquence (environnement protégé, fichier réécrit) se lit toujours sans l'ouvrir.
- Pas d'emoji. Glyphes d'état et de commande : ✓ ✕ ◐ ▶ ⋯ ⋮⋮ × ▸ ▾ › ⟲ ⤢ ◇ ●. « ▾ » après un libellé
  annonce un menu ; « ▸ » ou « ▾ » avant un libellé déplie ce qui suit.
- Les valeurs techniques (méthodes, chemins, raccourcis, compteurs) sont en police à chasse fixe.

## Forme d'une page

Toute page ouverte dans un onglet a la même forme, de haut en bas.

1. **Sa barre** (`PageBar`, 52 px). À gauche, d'où l'on vient (« Exigences › Paiement › »), le titre,
   puis ce qu'il faut savoir (`BarFact`, `StateTag`). Au bord droit, toujours dans cet ordre : ce qui
   attend d'être enregistré, les actions en contour, « ? », « ⋯ », puis l'action principale.
2. **Ses onglets** (`TabRow`, 36 px), si elle montre plusieurs vues d'un même sujet.
3. **Son contenu**, qui défile dessous : des blocs écartés de 12 px, avec une marge de 16 px en haut et
   en bas et de 20 px sur les côtés (`.page__body`) ; ou une liste et le détail de l'élément choisi
   (`.page__split`, `.page__list`, `.page__detail`) ; ou un contenu et ce qu'on sait de lui, à droite
   (`.page__side`).

Règles :

- Un seul bouton plein par page, dans sa barre. Une page dont la barre n'en a pas le laisse à l'action
  de l'élément choisi (« Envoyer », dans la page d'un contrat).
- Pendant une exécution, « Arrêter » (en contour) prend la place de l'action principale.
- Rien de destructeur dans une barre : « Supprimer » est la dernière entrée de « ⋯ », en rouge.
- Une commande rangée sous « ⋯ » garde son nom, son raccourci et ses conditions.
- Une confirmation qui tient dans la page est un avis (`.page__notice`), pas une fenêtre.
- Une page faite de cartes est sur `color-bg` ; une liste et son détail sont sur `color-surface`.

### Une liste et son détail

- **La liste**, à gauche, ne fait que choisir : une ligne par élément (`ItemRow`), son nom, une marque
  au bord droit, puis où il en est. Au-dessus, une recherche si elle sert et un seul « Filtrer ▾ »
  (`ListFilter`) ; un critère posé s'y lit et s'y retire. Une liste vide dit quel critère la vide.
- **Le détail**, à droite, est la fiche de l'élément, la même que dans son onglet : sa barre (`PageBar`
  en `h3`), puis ses blocs. Ses faits s'écrivent en lignes, « nom, valeur » (`.page__rows`).
- Sans choix, la page montre l'élément qui compte le plus : le premier test en échec, la première
  exigence. Ni un filtre, ni une exécution, ni un changement venu d'ailleurs n'en choisit un autre.
- Rien de ce qui est saisi n'est perdu en choisissant une autre ligne ; la ligne laissée en cours le dit
  (« brouillon »).

### À l'étroit

Une zone descend à 280 px, une fenêtre détachée à 480 px. Une page mesure sa propre largeur
(`useNarrow`), jamais celle de la fenêtre.

- Le titre garde au moins 12 rem, ou toute sa longueur s'il est plus court. Un état se lit en entier ;
  un simple fait se coupe.
- Quand les commandes ne tiennent plus à côté du titre, elles passent ensemble sur une seconde ligne.
- Sous 46 rem, le fil d'Ariane se réduit au parent direct ; sous 34 rem, il disparaît.
- Une liste passe au-dessus de son détail, un tableau défile dans sa carte.
- Un texte coupé garde son infobulle (`v-title-if-cut`).

## Glisser et déposer

- **Une destination à la fois.** Un anneau autour d'une ligne, un trait à une place, un cadre
  (`DropFrame`) autour d'une page ou d'un panneau. Rien ne se marque sur ce qui refuserait le dépôt : le
  pointeur « interdit » le dit.
- **Copier d'un conteneur à l'autre, déplacer à l'intérieur.** Le pointeur montre ce qui se passera ; ce
  qui ne changerait rien est refusé dès le survol.
- **Ce qui est replié s'ouvre** quand on s'y arrête (0,7 s), et le reste.
- **Tout dépôt s'annule** par sa notification, et chaque glissé a son entrée de menu.

## Quel contrôle employer

| Besoin                                               | Contrôle                                |
| ---------------------------------------------------- | --------------------------------------- |
| Passer d'une vue à l'autre d'un même sujet           | `TabRow`                                |
| Choisir une réponse courte, filtrer une liste        | `SegmentedControl`                      |
| Filtrer une liste par plusieurs critères             | `ListFilter`, `FilterChip`              |
| Choisir parmi des réponses qui demandent une phrase  | `ChoiceGroup`                           |
| Choisir dans une longue liste                        | Liste déroulante, `ChoiceList` (filtre) |
| Écrire un nom, connu ou nouveau                      | `SuggestInput`                          |
| Choisir des étiquettes                               | `TagsField`                             |
| Allumer ou éteindre, cocher plusieurs lignes         | Case à cocher (`Field`)                 |
| Lancer une action                                    | `Button`                                |
| Lancer une action, ou l'une de ses variantes         | `SplitButton`                           |
| Ouvrir un menu qui a un nom (« Filtrer ▾ »)          | `MenuButton`                            |
| Ranger les autres actions d'un élément ou d'une page | `MoreMenu` (« ⋯ »)                      |
| Copier, filtrer, ouvrir dans une fenêtre             | `IconButton`, au bout d'une rangée      |
| Expliquer une page ou un bloc                        | `HelpButton` (« ? »)                    |
| Montrer ce qui recevra un dépôt                      | `DropFrame`, anneau sur une ligne       |

## Couleurs

Deux thèmes, `light` (Clair) et `dark` (Sombre), qui suivent le système. Chaque jeton existe dans
les deux thèmes ; les contrastes sont vérifiés par `tests/theme.spec.ts` (texte et indications 4,5:1,
bord d'une case et focus 3:1). Un composant n'écrit jamais une couleur en dur : il prend un jeton.

- **Fonds.** `color-bg` pour la zone principale, `color-surface` pour ce qui est posé dessus
  (cartes, champs, menus, fenêtres), `color-sidebar` pour la barre latérale et les barres
  d'onglets, `color-chip` pour les badges neutres, les têtes de tableau et un champ désactivé,
  `color-accent-soft` pour la ligne sélectionnée, la réponse choisie et un avis.
- **Textes.** `color-text` pour le texte principal, `color-muted` pour le secondaire,
  `color-subtle` seulement pour les indications et l'état désactivé, `color-link` pour les liens et
  actions textuelles. Un texte s'estompe par sa couleur, jamais par l'opacité.
- **Bordures.** `color-border` pour les boutons secondaires, cartes, menus et fenêtres,
  `color-border-strong` pour les champs, les listes et le survol d'un bouton, `color-border-control`
  (3:1) pour le bord des cases à cocher et des boutons radio.
- **États.** `color-success` et `color-danger`, avec leurs fonds `color-success-soft` et
  `color-danger-soft` pour une ligne, une assertion ou un état. Toujours accompagnés d'une marque ou
  d'un mot. Sur la barre inversée de la sélection multiple (fond `color-text`), l'action destructrice prend
  `color-danger-inverse`.
- **Action.** `color-accent` en fond, `color-accent-text` dessus (foncé dans les deux thèmes,
  7,2:1 en clair), `color-accent-hover` au survol.
- **Notifications.** `color-toast-bg`, `color-toast-text`, `color-toast-action`.
- **Code.** Corps de réponse mis en forme : `color-code-string`, `color-code-number`,
  `color-code-keyword`, `color-code-tag`, `color-code-attr` (4,5:1) ; valeur trouvée par le
  filtre en `color-match`.
- **Workspaces.** `color-ws-gray` à `color-ws-teal` : pastilles décoratives (`ColorDot`).
- **Familles d'étapes.** `color-family-<famille>-bg`, `-border` et `-text` pour les pastilles de
  nature (`NaturePill`) : Appels, Données, Messages, Traitements, Interface, Code, Fichiers.
- **Méthodes HTTP** devant une adresse, une étape ou un endpoint : GET en `color-success`, POST, PUT et
  PATCH en `color-link`, DELETE en `color-danger`, les autres en `color-muted` ; style `mono-caption`.
  Dans la barre latérale, elles restent neutres, sous les contrats seulement.

## Typographie

Police système uniquement (`font-sans`) : la politique de sécurité de l'application interdit les
polices distantes. Les données (méthodes, chemins, raccourcis, valeurs) sont en `font-mono`. Hauteur
de ligne 1,5. Six tailles, pas une de plus : le texte de l'interface est en
`text-body` (13 px) partout, barre latérale comme zone principale ; dans le code, ce sont les
variables `--text-*`.

| Style             | Taille | Graisse | Usage                                                     |
| ----------------- | ------ | ------- | --------------------------------------------------------- |
| `text-display`    | 26 px  | 600     | Titre d'un accueil (projet, workspace, premier lancement) |
| `text-title`      | 18 px  | 600     | Titre d'une fenêtre modale, chiffre d'une carte           |
| `text-body-large` | 15 px  | 600     | Titre d'une page, dans sa barre ; nom d'un projet         |
| `text-body`       | 13 px  | 400     | Texte courant de l'interface                              |
| `text-small`      | 12 px  | 400     | Texte secondaire, libellés de champ, en-têtes (600)       |
| `text-caption`    | 11 px  | 600     | Compteurs, natures d'étape, glyphes ▾ ▸                   |
| `mono-caption`    | 11 px  | 600     | Méthodes HTTP, compteurs, natures d'étape                 |
| `mono-small`      | 12 px  | 400     | Raccourcis clavier, chemins, valeurs                      |

Deux graisses, pas une de plus : 400 pour le texte, 600 pour les titres, les libellés de bouton, les
en-têtes et les marques d'état. Un libellé de champ est en `text-small`, 400 et `color-muted`
(`.field-label`) : il ne doit jamais être plus fort que la valeur qu'il nomme.

Un en-tête (bloc d'un volet, groupe d'un menu, colonne d'un tableau) est en `text-small`, 600,
`color-muted` (`.caption`), écrit comme une phrase : majuscule au premier mot, jamais tout en capitales
(`text-transform: uppercase` est refusé par `tests/formes.spec.ts`).

## Espacements, hauteurs, rayons et ombres

- Hauteur des contrôles : `control-md` (32 px) pour les boutons, champs et listes d'un formulaire,
  `control-sm` (28 px) dans une ligne de tableau, un menu ou une barre d'outils, `control-lg`
  (40 px) pour un champ seul en tête d'une vue (« Essayer une étape », la recherche) et les rangées
  aérées d'une liste. `control-xs` (24 px) est la plus petite cible : « ? », × d'une ligne, bouton
  lien. L'adresse d'une requête et « Envoyer » sont en `control-md`. La hauteur d'un bouton ou d'un
  champ d'une ligne vient de là, jamais d'un rembourrage vertical.
- Pas d'espacement : `space-2` à `space-32`. `space-8` est le plus employé (écart entre deux
  commandes), `space-20` est la marge des côtés d'une page, `space-24` rembourre une fenêtre modale.
- Barre latérale : toute ligne suit la grille `tree-pad`, `tree-indent`, `tree-lead`, `tree-gap`
  (colonne de tête de largeur fixe, libellé après) au lieu de marges propres.
- Rayons : `radius-sm` (2 px) pour les petites marques, `radius-md` (8 px) pour les boutons,
  champs et lignes, `radius-lg` (14 px) pour les menus, notifications, cartes et fenêtres,
  `radius-pill` pour les formes rondes. Aucune autre valeur ; un coin posé dans un autre lui reste
  concentrique (`calc(var(--radius-md) - 2px)` à 2 px du bord).
- Ombres : `shadow-popover` pour les menus et notifications, `shadow-dialog` pour les fenêtres
  modales, posées sur le voile `backdrop`. Les autres éléments n'ont pas d'ombre : une bordure
  `color-border` les sépare.
- Menus et listes de choix : `color-surface` à 88 % et un flou de 20 px (`--popover-bg`,
  `--popover-filter` de `styles.css`), seulement si le système n'a ni transparence réduite ni
  contraste renforcé ; opaques sinon, et sous Linux (WebKitGTK). Jamais sur un contenu, une
  fenêtre modale ou une notification.

## États et interactions

- Focus au clavier : contour de 2 px plein en `color-focus`, juste autour du contrôle ; à
  l'intérieur dans une rangée d'onglets, un menu ou une liste, où il serait coupé.
- Désactivé : un bouton ou une case à l'opacité 0,55 ; un champ sur `color-chip`,
  texte `color-muted` ; une entrée de menu en `color-subtle`.
- Valeur refusée : le bord du champ passe en `color-danger` (`aria-invalid`), son message dessous.
- Survol : bouton principal en `color-accent-hover`, bouton secondaire bordé de
  `color-border-strong`, lien souligné.
- Transitions de 120 ms sur les fonds et bordures ; rien d'autre ne bouge. Mouvement réduit demandé
  au système : aucune transition.

## Iconographie

Icônes de trait, 16 px, trait de 1,4 px, bouts et angles arrondis, en couleur du texte
(`currentColor`, `color-muted` dans les en-têtes de section) ; décoratives (`aria-hidden`), toujours
à côté d'un libellé. Le groupe « Icônes » en donne les fichiers. Les glyphes ✓ ✕ ▸ servent de
marques d'état et de flèches de sous-menu.

## Accessibilité

- Le nom d'un contrôle contient le texte qu'il montre, dans le même ordre : une étape se lit « Étape 1 :
  Créer, réussie, POST /clients ». Une marque a son mot : « , réussie », « , en échec ».
- Un seul arrêt de tabulation par arbre, liste ou rangée d'onglets ; les flèches font le reste. Ce qui
  ne sert qu'à la souris sur une ligne (▶, « + », « ⋯ » au survol, × d'un onglet) est hors de l'ordre
  de tabulation et masqué aux lecteurs d'écran : le menu de la ligne (Maj+F10) dit la même chose.
- Chaque fenêtre a un seul `main` et un seul titre de niveau 1, masqué à l'œil s'il le faut. La barre
  latérale est une région nommée.
- Un bloc qui défile sans contenir de contrôle se nomme et reçoit le focus : il se fait défiler au
  clavier.
- Toute cible fait 24 × 24 px au moins ; toute action glissée existe aussi au menu et au clavier.

`tests/a11y.ts` relève les noms qui ne disent pas le texte montré, les éléments mal placés dans un
arbre ou une liste et ce qui n'est dans aucune région ; `tests/lecteurs.spec.ts` le passe sur les
pages.

## Composants

Les aperçus sont des rendus statiques : les composants sont écrits en Vue, et leurs styles sont
recopiés tels quels dans `components/bundle.css`. Dans l'application, réutiliser ces composants au
lieu d'en écrire de nouveaux.

- **PageBar** : barre d'une page, avec son titre modifiable (`EditableTitle`).
- **TabRow** : onglets d'une page ou d'un volet, et ce qui les suit.
- **Button** (`BaseButton`) : principal, secondaire, danger, lien. Un seul bouton plein par vue,
  et il est orange : pas de bouton plein d'une autre couleur.
- **MenuButton** : bouton qui ouvre un menu ; avec lui, `SplitButton` (une action et ses variantes),
  `MoreMenu` (« ⋯ ») et `IconButton` (copier, filtrer, ouvrir dans une fenêtre).
- **HelpButton** : « ? » et son texte, posé sur la page.
- **StateTag** : état d'un élément en pastille ; avec lui, `BarFact` (fait d'une barre) et `OutcomeBar`
  (réussies et en échec, à l'échelle).
- **Field** : champ, liste déroulante, case à cocher et bouton radio, habillés par les règles de
  base.
- **SearchInput** : champ de recherche, Échap le vide.
- **SuggestInput** : champ qui propose les noms connus ; avec lui, `TagsField` (étiquettes choisies, en
  pastilles).
- **ItemRow** : ligne d'une liste qui choisit ce que montre le détail ; avec elle, `ListFilter` (recherche
  et « Filtrer ▾ ») et `FilterChip` (critère posé).
- **SegmentedControl** : choix court, une réponse à la fois.
- **ChoiceGroup** : choix dont chaque réponse s'explique, en lignes ou en cartes.
- **Menu** (`BaseMenu`) : menu accessible au clavier, avec choix, nuanciers, mentions, raccourcis.
- **Dialog** (`BaseDialog`) : fenêtre modale sur `<dialog>` natif.
- **Toast** (`ToastHost`) : notification avec une action (« Annuler »).
- **DropFrame** : cadre de ce qui recevra ce que l'on glisse, et ce que fera le dépôt.
- **SectionHeading** : en-tête d'une section de la barre latérale (icône, nom, chevron, nombre, « + »).
- **ColorDot** : pastille de couleur d'un workspace.
- **StatusMark** : ✓ ou ✕ de la dernière exécution.
- **NaturePill** : pastille de nature d'étape, couleur de sa famille.
- **FactsList** : liste « nom, valeur » en lecture seule (en-têtes reçus, valeurs d'un cas).

## Écarts à résorber

Ce design system est la référence de la maquette et du code. Décisions du 12 novembre 2026 :

- **Couleurs : le code fait foi.** Bouton principal orange `color-accent`, texte foncé. Les écrans
  de la maquette ont repris ce bouton et remplacé leurs teintes presque identiques par les jetons
  (`scripts/maquette-couleurs.py`) ; les teintes plus éloignées restent à revoir une à une, la
  page 0.5 de la maquette les liste avec le jeton le plus proche.
- **Tailles de texte, rayons et hauteurs : une seule échelle.** Le code l'applique depuis le
  12 novembre (variables `--text-*`, `--radius-*`, `--control-*`) et ne peut plus s'en écarter sans le
  dire depuis le 23 décembre (« Tenue à jour ») ; la maquette dessine encore quelques tailles et rayons
  hors échelle sur les écrans que `scripts/maquette-sync.py` ne régénère pas.
- **Espacements : pas encore de variables.** Les pas `space-*` décrivent l'usage du code ; ils ne
  sont pas imposés.

Ces écarts sont suivis dans `docs/maquette-etat.yml` (écarts transverses).

## Tenue à jour

Les jetons, les styles des composants et les icônes sont générés depuis le code par
`node scripts/design-system.mjs` ; `npm run check` échoue tant que `docs/design-system/` n'est pas
à jour. Une couleur ajoutée à `src/styles.css` doit recevoir sa note d'usage dans ce script ; une
taille, un rayon ou une hauteur, son commentaire d'usage dans `src/styles.css`. Ce texte,
les guides et les aperçus des composants s'écrivent à la main dans `docs/design-system/`.

`tests/design-system.spec.ts` lit chaque composant et refuse un écart : taille de texte, graisse,
rayon ou hauteur hors de l'échelle, champ, libellé, onglets ou choix habillés à part, couleur en dur,
bouton plein ailleurs qu'au bout d'une barre ou dans une fenêtre, « Supprimer » visible dans une page.
Un écart voulu se déclare dans ses exceptions :
le fichier, la règle, l'endroit et la raison. Une exception devenue inutile fait échouer le test.

Non synchronisé : aucune police à fournir (police système) ; composants non exécutables (Vue,
aperçus statiques).
