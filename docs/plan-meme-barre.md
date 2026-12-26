# Plan - Même barre, même style

**Version** 1.0 · **Date** 2026-12-23 · **Statut** Livré · **Base** version 0.1.0

Sixième lot de la refonte de l'ergonomie (liste des huit lots dans
[`plan-creer-en-glissant.md`](plan-creer-en-glissant.md)). Les pages requête, test et contrat
([`plan-requete-allegee.md`](plan-requete-allegee.md), [`plan-test-une-page.md`](plan-test-une-page.md),
[`plan-contrat-une-page.md`](plan-contrat-une-page.md)) et l'accueil d'un projet
([`plan-accueil-du-projet.md`](plan-accueil-du-projet.md)) partagent déjà une même barre ; ce lot la
donne aux autres pages. Il respecte les règles de [`CLAUDE.md`](../CLAUDE.md).

Source : analyse du 22 décembre 2026. L'action principale change de place d'une page à l'autre,
« Supprimer » voisine avec elle, les contrôles ont dix-neuf hauteurs, les onglets trois styles, et
trois éléments (deux commandes de fenêtre, les nouveautés du catalogue, « Pas encore partagé ») se
répètent sur presque tous les écrans sans servir au travail en cours.

## 1. Objectif

À la fin de ce plan :

- toute page ouverte dans un onglet a la même barre : son titre à gauche, « ⋯ » puis l'action
  principale au bord droit, toujours à la même place ;
- rien de destructeur n'est posé dans une barre ;
- un seul style d'onglets, de choix, de champ, de libellé et d'aide ;
- les commandes de fenêtre et la barre d'état ne paraissent que lorsqu'elles servent ;
- une page se lit et se commande jusqu'à 280 px de large, et par un lecteur d'écran ;
- un test refuse tout écart au design system.

Mesuré sur les 192 écrans de l'aperçu qui existaient avant ce lot, à 1 280 × 800 :

| Mesure                                                            | Avant   | Après                                      |
| ----------------------------------------------------------------- | ------- | ------------------------------------------ |
| Places de l'action principale en tête des pages                   | 14      | 1                                          |
| Écrans où « Supprimer » est visible dans la page                  | 15      | 1, la barre d'une sélection                |
| Hauteurs de contrôle dans le code                                 | 19      | 4 : 24, 28, 32 et 40 px                    |
| Tailles et graisses de texte                                      | 10 et 4 | 6 et 2                                     |
| Styles d'onglets, styles de choix court                           | 3 et 2  | 1 et 1                                     |
| Phrases affichées en permanence dans les pages                    | 170     | 127, données comprises                     |
| Écrans où la barre d'état s'affiche                               | 153     | 45, un mock ou une étape manuelle en cours |
| Textes coupés hors de la barre latérale                           | 28      | 5, lisibles en infobulle                   |
| Éléments mal annoncés à un lecteur d'écran (axe, tous les écrans) | 1 270   | 2                                          |
| Écarts au design system dans le code                              | 457     | 0 non déclaré                              |

Une commande rangée sous « ⋯ » coûte un clic de plus qu'un bouton visible : « Supprimer » un mock ou
une campagne, « Exporter » un run, un tableau de bord ou une charge. C'est le prix du plan approuvé :
montrer ce qui sert le plus, ranger le reste.

## 2. Maquettes

| Repère               | Dans ce plan                                                                   |
| -------------------- | ------------------------------------------------------------------------------ |
| 5.2-d à 5.2-f        | Vue d'un dossier, run, export (MB1, MB4, MB10)                                 |
| 3.3-a à 3.3-c        | Environnements : barre, « + Variable ▾ », « ⋯ » d'un environnement (MB1, MB9)  |
| 3.5-a à 3.5-c bis    | Mock : barre, endpoints, journal (MB1, MB2, MB4)                               |
| 3.6-a, 3.6-b         | Tests de sécurité (MB1, MB5)                                                   |
| 4.10-a à 4.10-c      | Propositions de l'agent (MB1)                                                  |
| 5.4-a, 5.4-b         | Tests de charge (MB1, MB5)                                                     |
| 6.6-e                | Tests à revoir (MB1)                                                           |
| 6.5-b bis, 6.7-a à d | Tableau de bord (MB1, MB4)                                                     |
| 4.8-a à 4.8-d        | Template et utilisation d'un template (MB1, MB2, MB12)                         |
| 4.4-c, 4.4-d         | Catalogue des étapes (MB1, MB11)                                               |
| 6.1 à 6.5            | Pages de la recette : la barre seulement, leur contenu vient au lot 7 (MB1)    |
| 2.3-d à 2.3-f        | Rapport d'import (MB1)                                                         |
| 2.1-a à 2.1-a sexies | « Essayer une étape » (MB3, MB8)                                               |
| 1.1-d, 1.1-e         | « Gérer les workspaces » en liste et détail, « Tous les projets » (MB1)        |
| 7.1-a, 7.1-b         | « Partager avec l'équipe… », fenêtre « Synchroniser » (MB7, MB16)              |
| 0.5                  | Design system : barre de page, onglets, choix, « ? », état                     |
| toutes les pages     | Barre d'onglets sans ◫ ni ⧉, barre d'état seulement quand elle sert (MB6, MB7) |

## 3. Règles

Ce lot ne change aucune règle du cœur : ce sont des règles d'affichage et de geste, tenues par des
composants partagés et vérifiées par Vitest (MB15).

| ID  | Règle                                                                                                                                                                                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Une page ouverte dans un onglet commence par la même barre (`PageBar`) : d'où elle vient, son titre, un ou deux faits ; à droite, dans cet ordre, ce qui attend d'être enregistré, les actions en contour, « ⋯ », puis l'action principale au bord.                                                                                         |
| R2  | Un seul bouton plein par page, dans cette barre. Pendant une exécution, « Arrêter » prend sa place, en contour.                                                                                                                                                                                                                             |
| R3  | Rien de destructeur n'est visible dans une barre : « Supprimer » est la dernière entrée du « ⋯ », en rouge, sous ce seul mot, et se rattrape par « Annuler ».                                                                                                                                                                               |
| R4  | Un style d'onglets (`TabRow`), un choix court et exclusif (`SegmentedControl`, filtre d'une liste compris), un menu « Filtrer ▾ » pour plusieurs critères.                                                                                                                                                                                  |
| R5  | Trois hauteurs de contrôle (28, 32 et 40 px), 24 px pour une commande sans libellé ; tailles de texte et rayons de l'échelle, partout.                                                                                                                                                                                                      |
| R6  | Une commande rangée garde son nom et son raccourci clavier. Aucune fonction n'est supprimée.                                                                                                                                                                                                                                                |
| R7  | Ce qui ne sert que dans un cas ne paraît que dans ce cas : environnement quand la barre latérale ne le montre pas, barre d'état quand le projet est partagé, qu'un mock tourne ou qu'une étape manuelle attend.                                                                                                                             |
| R8  | Une aide se lit derrière un seul « ? » par page. Une conséquence ne s'y cache jamais : elle est écrite dans le libellé ou dans la notification.                                                                                                                                                                                             |
| R9  | La barre latérale garde ses lignes, leur ordre et leurs niveaux.                                                                                                                                                                                                                                                                            |
| R10 | Un contrôle par usage. Un champ est encadré, sauf dans une ligne qu'on lit (il se découvre au survol) ou accolé à celui qui le complète. Un choix court est segmenté, un choix à expliquer est une liste de réponses, un choix long se filtre. Un réglage en marche ou arrêté est une case. Un choix qui n'a qu'une réponse ne se pose pas. |
| R11 | À l'étroit, le titre reste lisible : les commandes passent ensemble sous lui, un fait estompé se coupe, un état se lit en entier. Rien ne sort de la page ; seul un tableau défile, dans son cadre. La fenêtre ne défile jamais, seuls ses volets défilent.                                                                                 |

## 4. Cas d'usage

| ID   | Cas d'usage                    | Écrans               | Comportement attendu                                                                                                                                                                                                                                                                                                                                                 | Priorité |
| ---- | ------------------------------ | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| MB1  | Barre de page                  | § 4.1                | Les pages d'un dossier, d'un run, des environnements, d'un mock, de la sécurité, de l'agent, de la charge, des tests à revoir, du tableau de bord, d'un template, d'un produit, d'une version, de la recette et d'un rapport d'import ont la barre des pages test et contrat. Leur titre, un nom modifiable compris, s'écrit à la même taille et à la même place.    | Must     |
| MB2  | Onglets d'une page             | 5.2-d, 3.5-b, 4.8-b  | Un seul style : l'onglet choisi en gras, souligné à la largeur de son texte ; vide, il est estompé ; un compte en pastille. Flèches, Début et Fin comme aujourd'hui.                                                                                                                                                                                                 | Must     |
| MB3  | Choix court                    | 2.1-a, 4.4-b         | Le choix segmenté des formulaires de nature perd son fond noir : c'est celui des autres pages.                                                                                                                                                                                                                                                                       | Must     |
| MB4  | Filtrer                        | 5.2-e, 3.5-c, 6.7-d  | Un filtre exclusif est un choix segmenté (« Échecs · Tous · Lents » d'un run, journal d'un mock, catégories des échecs) ; plusieurs critères sont dans un seul « Filtrer ▾ » (étiquettes d'un dossier). Ceux de la recette suivent au lot 7.                                                                                                                         | Must     |
| MB5  | Aide                           | 3.6-a, 5.4-a, 4.7-c  | Les phrases qui expliquent une page passent derrière son « ? » ; celles qui répètent un libellé disparaissent ; une conséquence reste écrite.                                                                                                                                                                                                                        | Must     |
| MB6  | Commandes de fenêtre           | 1.4                  | « Diviser à droite » et « Ouvrir la zone dans une fenêtre » quittent la barre d'onglets. Elles restent dans le menu d'un onglet (clic droit, Maj+F10), dans le menu « Fenêtre » et par Ctrl+Maj+O. « Agrandir » reste, dès qu'il y a deux zones.                                                                                                                     | Must     |
| MB7  | Barre d'état                   | 7.1-a, 3.5-d, 4.6-b  | Elle ne paraît que si le projet est partagé, qu'un mock tourne ou qu'une étape manuelle attend. « Partager avec l'équipe… » rejoint le « ⋯ » du projet et de son accueil.                                                                                                                                                                                            | Must     |
| MB8  | « Essayer une étape »          | 2.1-a à 2.1-a sexies | Le bouton dit « Essayer » quelle que soit la nature ; le champ a 40 px comme les autres champs principaux.                                                                                                                                                                                                                                                           | Must     |
| MB9  | Environnements                 | 3.3-a                | « + Variable ▾ » (« Variable locale ») est l'action principale. « Copier depuis un autre projet… » est sous le « ⋯ » de la page ; « Couleur » et « Supprimer » sous celui de l'environnement choisi ; sa protection est écrite à côté de son nom, sans défiler.                                                                                                      | Must     |
| MB10 | Vue d'un dossier               | 5.2-d, 4.1-a bis     | « ▶ Exécuter le dossier » au bord droit, « + Test » en contour ; « Nouveau sous-dossier » passe sous « ⋯ ». L'environnement n'est montré que barre latérale masquée. Les étiquettes ne paraissent que si le dossier en a ; « Étiquettes… » est sous « ⋯ ».                                                                                                           | Must     |
| MB11 | Nouveautés du catalogue        | 4.4-a, 4.4-c         | Elles s'annoncent dans le catalogue et dans la palette des étapes, plus dans la barre d'état.                                                                                                                                                                                                                                                                        | Must     |
| MB12 | Marque d'un template           | 4.8-b                | L'onglet d'un template porte « ◇ », comme sa ligne de la barre latérale ; l'accueil porte « ⌂ ».                                                                                                                                                                                                                                                                     | Must     |
| MB13 | Textes coupés dans une page    | 4.3-i, 5.1-h, 6.5-b  | Dans une page, un texte revient à la ligne ou garde son infobulle ; aucun n'est perdu. La barre latérale ne change pas.                                                                                                                                                                                                                                              | Should   |
| MB14 | Lecture par un lecteur d'écran | toutes               | Arbre déclaré selon le motif WAI-ARIA, nom d'une commande qui reprend son texte affiché, zones de la fenêtre nommées. Rien ne bouge à l'écran, sauf l'alignement des menus qui mêlent choix cochés et commandes.                                                                                                                                                     | Should   |
| MB15 | Test du design system          | aucun                | `npm test` échoue si un composant écrit une taille, une graisse, un rayon, une hauteur de contrôle ou une couleur hors de l'échelle, habille lui-même un champ ou un libellé, refait des onglets ou un choix, pose un second bouton plein ou un « Supprimer » hors d'un menu ou d'une fenêtre. Une exception se déclare avec sa raison ; inutile, elle fait échouer. | Must     |
| MB16 | Champs et choix                | 6.2-b, 2.3-b, 1.6-f  | Les champs, les libellés et les choix des fenêtres ont l'habillage de R10 : importer, décision, campagne, exigence, anomalie, préférences, synchronisation. La question d'un choix se lit comme un libellé.                                                                                                                                                          | Must     |
| MB17 | Page à l'étroit                | toutes               | De 640 à 280 px, la barre et le contenu suivent R11 : fil réduit au parent, commandes sous le titre, colonnes l'une sous l'autre. Les fenêtres gardent leurs minimums.                                                                                                                                                                                               | Must     |

### 4.1 Barre de chaque page

| Page                      | D'où elle vient, titre, faits                          | Sous « ⋯ »                                                                                                   | En contour                        | Action principale                                              |
| ------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | --------------------------------- | -------------------------------------------------------------- |
| Dossier                   | dossier parent, nom, dernier résultat, nombre de tests | Nouveau sous-dossier, Étiquettes…, Créer un template de ce dossier, Copier la commande                       | + Test                            | ▶ Exécuter le dossier                                          |
| Run                       | dossier joué, « Run #N », verdict                      | Copier la commande, Exporter ▸                                                                               |                                   | Relancer les échecs, s'il y en a                               |
| Environnements            | projet, « Environnements »                             | Copier depuis un autre projet…                                                                               |                                   | + Variable ▾                                                   |
| Mock                      | nom, contrat, état                                     | Redémarrer, Ouvrir dans le navigateur, Effacer le journal, Supprimer                                         |                                   | ▶ Démarrer, ou Arrêter en contour                              |
| Tests de sécurité         | contrat, « Sécurité », dernier passage                 | Exporter ▸                                                                                                   | Choisir les contrôles             | Lancer N contrôles, puis Relancer                              |
| Propositions de l'agent   | contrat ou exigence, « Tests proposés »                | Tout régénérer                                                                                               |                                   | Créer N tests                                                  |
| Tests de charge           | test, « Charge », dernier passage                      | Exporter ▸                                                                                                   | Régler                            | Lancer la charge, puis Relancer                                |
| Tests à revoir            | projet, « À revoir », nombre                           |                                                                                                              |                                   | Toujours valable, sur une sélection                            |
| Tableau de bord           | fil d'Ariane, niveau                                   | Exporter ▸                                                                                                   |                                   |                                                                |
| Template                  | « Templates », nom                                     | Copier vers…                                                                                                 |                                   | Utiliser dans un dossier…                                      |
| Utilisation d'un template | dossier, nom, lien vers le template                    |                                                                                                              |                                   | ▶ Exécuter                                                     |
| Produit                   | « Produits et versions », nom                          | Renommer, Supprimer                                                                                          |                                   | + Version                                                      |
| Version métier            | produit, numéro, état                                  | Marquer livrée ou Remettre en cours, Supprimer                                                               |                                   | Démarrer, puis Marquer livrée                                  |
| Exigences                 | dossier parent, nom, nombre                            | Nouveau dossier, Importer (CSV), Exporter la couverture ; d'un dossier : Renommer, Déplacer vers…, Supprimer |                                   | + Exigence                                                     |
| Exigence                  | dossier, identifiant et intitulé, état                 | Dupliquer, Déplacer vers…, Générer des tests, Copier l'identifiant, Terminer…, Supprimer                     | Annuler, pendant une modification | Modifier, puis Enregistrer                                     |
| Validation                | « Campagnes », version, état                           | Prononcer la décision… quand elle n'attend pas, Supprimer                                                    | + Campagne                        | Prononcer la décision…, sinon + Campagne                       |
| Campagne                  | validation, nom, avancement ou verdict                 | Compte rendu, Clôturer ou Rouvrir, Supprimer                                                                 |                                   | ▶ Lancer sur l'environnement, Arrêter, ou Exporter en Markdown |
| Plan de test              | « Campagnes », nom                                     | Renommer, Supprimer                                                                                          |                                   | Enregistrer s'il a changé, sinon Utiliser pour une campagne    |
| Anomalies                 | projet, version, nombre d'ouvertes                     | Outil du fabricant…                                                                                          |                                   |                                                                |
| Anomalie                  | version, identifiant et titre, état                    | Synchroniser, Ouvrir le ticket, Créer le ticket                                                              | Changer le statut ▾               | ▶ Rejouer le test, puis Clôturer…                              |
| PV                        | validation, référence, décision                        | Enregistrer sous…, Ouvrir dans le lecteur PDF                                                                |                                   | Joindre le PV signé, s'il manque                               |
| Rapport d'import          | « Import », nom de la source                           |                                                                                                              |                                   |                                                                |
| Catalogue des étapes      | la vue d'où l'on vient                                 |                                                                                                              | Vérifier maintenant               |                                                                |
| Gérer les workspaces      | la vue d'où l'on vient, nom                            | Renommer, Changer la couleur, Supprimer                                                                      |                                   | + Ajouter un projet                                            |

Une barre sans action principale laisse le seul bouton plein à l'action de l'élément choisi :
« Envoyer » dans la page d'un contrat, « Accepter la proposition » dans un rapport d'import,
« Ajouter au projet » dans le catalogue. L'accueil d'un projet, d'un workspace et « Tous les projets »
gardent leur grand titre : ce sont des points de départ.

## 5. Hors périmètre

- La barre latérale garde son organisation (décidé le 23 décembre 2026).
- Le contenu des pages de la recette : lot 7 (un menu « Filtrer ▾ » pour les exigences, les anomalies
  en liste et détail, une campagne dans une seule fenêtre).
- Un fichier ou un test glissé ailleurs : lot 8.
- Les préférences, l'import et les autres fenêtres gardent leur contenu : seuls leurs champs et leurs
  choix changent d'habillage.
- Un menu « Exporter » dans chaque format de plus : les formats restent ceux d'aujourd'hui.

## 6. Architecture

Aucune commande du cœur ne change. Composants partagés (`src/components/ui/`), décrits avec leur
aperçu dans [`docs/design-system/`](design-system/README.md) :

- `PageBar` : la barre (R1). Propriétés `title`, `crumbs`, `code`, `menu`, `editable`, `help-label` ;
  emplacements `facts`, `actions`, `help`, `main`, qui reçoivent `{ reduced, narrow }` (moins de 46 rem,
  moins de 34 rem). `usePageCrumbs` donne le fil : le parent direct, le chemin complet en infobulle.
  `ViewHeader.vue` disparaît.
- `TabRow` (onglets), `SegmentedControl` (choix court ; `buttons` quand le choix agit aussitôt),
  `ChoiceGroup` (réponses expliquées), `ChoiceList` (choix long à filtrer).
- `MoreMenu` (« ⋯ »), `MenuButton` (« Libellé ▾ »), `SplitButton`, `IconButton`, `HelpButton` (« ? »),
  `StateTag` (état d'un objet), `BarFact` (fait de la barre), `OutcomeBar` (réussies et en échec).
- `styles.css` : champs (`field--quiet`, `field-group`, `field--bare`), libellés (`field-label`,
  `caption`), pages en liste et détail (`page`, `page__body`, `page__list`, `page__detail`,
  `page__notice`…), liens (`link`), `--control-xs` (24 px). Avec « animations réduites », plus aucune
  transition.
- `usePlacement` : ce qui s'ouvre sous un champ (aide, étiquettes, « Couvre ») reste dans la fenêtre.
- `ToggleSwitch.vue` disparaît : aucune page ne s'en servait depuis le lot 2.
- `tests/design-system.spec.ts` (MB15) : règles statiques sur tous les composants
  (`@vue/compiler-sfc` relie chaque classe à sa balise), avec la liste des exceptions et leur raison.
  `tests/lecteurs.spec.ts` tient les noms lus par un lecteur d'écran (MB14).

## 7. Tâches

- [x] **T1** Maquette : barre commune, onglets, filtres, barre d'onglets et barre d'état ; page 0.5.
- [x] **T2** Composants partagés : barre, onglets, menus, aide, états.
- [x] **T3** Pages : dossier, run, environnements, mock, sécurité, agent, charge, à revoir, tableau
      de bord, templates, catalogue (MB1 à MB5, MB9 à MB12).
- [x] **T4** Barre d'onglets, barre d'état, partage (MB6, MB7).
- [x] **T5** Recette et rapport d'import (MB1).
- [x] **T6** « Essayer une étape », textes coupés, lecteurs d'écran, pages à l'étroit (MB8, MB13, MB14,
      MB17).
- [x] **T7** Champs et choix (MB16), test du design system (MB15), écarts corrigés.
- [x] **T8** `docs/design-system/`, `maquette-etat.yml`, `CLAUDE.md`, README, e2e, images avant et
      après.

## 8. Critères d'acceptation

- [x] « Un test automatique refuse tout écart au design system » : 457 écarts au départ, aucun qui ne
      soit déclaré avec sa raison.
- [x] L'action principale est au bord droit de la barre, au même endroit sur toutes les pages, et aucun
      « Supprimer » n'est visible à côté d'elle.
- [x] Chaque commande rangée garde son nom et son raccourci ; aucune n'a disparu.
- [x] Les 198 écrans de l'aperçu tiennent de 1 280 à 280 px, sans texte perdu.
- [x] Les 198 écrans passent axe dans les deux thèmes, hors trois cas connus (§ 9, Q14).
- [x] Les lignes, l'ordre et les niveaux de la barre latérale n'ont pas bougé.

## 9. Décisions

| ID  | Question                                      | Décision                                                                                                                                                                                                            |
| --- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Le catalogue des étapes reste-t-il à part ?   | Non : il prend la barre commune et reste une vue pleine, que son fil quitte (plus de « ← Retour »). Ses nouveautés se lisent là, dans la palette des étapes et dans la commande « Catalogue des étapes » de Ctrl+K. |
| Q2  | Que montre le fil d'une page ?                | Le parent direct, qui s'ouvre ; le chemin complet est dans l'infobulle. À la racine, le projet. « Templates », « Produits et versions » et « Campagnes », qui n'ont pas de page, sont du texte.                     |
| Q3  | Où va « Relancer » d'un run réussi ?          | Nulle part : on relance depuis le dossier, le test ou le contrat, que son fil ouvre. Il ne reste que « Relancer les échecs ».                                                                                       |
| Q4  | Faut-il dire « ✓ Enregistré » ?               | Non : tout s'enregistre seul, la barre ne parle que d'un échec, « Non enregistré · Réessayer ».                                                                                                                     |
| Q5  | Fond des pages ?                              | La barre et les onglets sont sur la surface. Une page en liste et détail l'est entièrement ; une page faite de cartes garde le fond de l'application.                                                               |
| Q6  | Case ou interrupteur ?                        | Une case : c'était déjà le seul contrôle employé. L'interrupteur, inutilisé, est retiré.                                                                                                                            |
| Q7  | Comment montrer ce qui est choisi ?           | Par l'accent, partout : case et bouton radio cochés, trait de l'onglet, fond d'une ligne choisie. Plus de noir ni de bleu.                                                                                          |
| Q8  | Un libellé est-il gras ?                      | Non : petit, estompé, 400. Le gras est réservé à un titre, à un en-tête de bloc et à ce qu'on ouvre d'un clic.                                                                                                      |
| Q9  | Que devient une phrase d'aide permanente ?    | Derrière le « ? » de la page, du bloc ou de l'étape ; retirée si elle répétait un libellé ; écrite sous le contrôle quand c'est une conséquence.                                                                    |
| Q10 | Où s'ajoute un second élément du même genre ? | Au contrôle qui ajoute le premier : « + Variable ▾ », « + Étape ▾ ». Un bouton qui ouvre un menu porte toujours « ▾ ».                                                                                              |
| Q11 | « ▾ » et « ▸ » ?                              | Après un libellé, « ▾ » annonce un menu. Devant, « ▸ » et « ▾ » disent plié et déplié.                                                                                                                              |
| Q12 | Que fait une fenêtre à son ouverture ?        | Le curseur va dans son premier champ, même quand elle défile, et dans le premier champ utile après le choix d'une source à importer.                                                                                |
| Q13 | Quand clôt-on une anomalie ?                  | Juste après un rejeu réussi, qui le propose ; ensuite « Clôturer… » est l'action principale de sa barre.                                                                                                            |
| Q14 | Quels défauts d'accessibilité restent ?       | Trois, connus : la liste des valeurs dynamiques défile sans prendre le focus, qui reste au champ ; un menu s'ouvre à l'intérieur de l'arbre ; l'outil lit mal un texte posé au centre d'un anneau.                  |
| Q15 | Et sous 640 px pour une vue pleine ?          | Le catalogue, « Tous les projets » et l'écran d'erreur ne sont jamais plus étroits que la fenêtre principale (960 px) : ils ne sont pas dessinés en dessous.                                                        |
