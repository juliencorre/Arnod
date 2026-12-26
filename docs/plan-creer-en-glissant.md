# Plan - Créer en glissant

**Version** 1.0 · **Date** 2026-12-23 · **Statut** Livré · **Base** version 0.1.0

Premier lot de la refonte de l'ergonomie, tirée de l'analyse du 22 décembre 2026 (33 parcours
joués, 164 écrans mesurés). Il respecte les règles de [`CLAUDE.md`](../CLAUDE.md).

La refonte compte huit lots, une pull request chacun : 1 créer en glissant (ce plan), 2 requête
allégée ([`plan-requete-allegee.md`](plan-requete-allegee.md), livré), 3 test sur une page
([`plan-test-une-page.md`](plan-test-une-page.md), livré), 4 contrat sur une page
([`plan-contrat-une-page.md`](plan-contrat-une-page.md), livré), 5 accueil du projet
([`plan-accueil-du-projet.md`](plan-accueil-du-projet.md), livré), 6 même barre et même style
([`plan-meme-barre.md`](plan-meme-barre.md), livré), 7 recette courte
([`plan-recette-courte.md`](plan-recette-courte.md), livré), 8 glisser partout
([`plan-glisser-partout.md`](plan-glisser-partout.md), livré). La barre latérale garde son organisation
actuelle (décidé le 23 décembre 2026).

## 1. Objectif

À la fin de ce plan, Arnod :

- ajoute un endpoint à un test ouvert en un seul glissé, à la place montrée par un trait, en liste
  comme en schéma ;
- laisse l'endpoint dans son contrat : ce qui entre dans le test est une copie ;
- fait la même chose sans glisser, en deux clics, par « Ajouter à un test ▸ » ;
- ne présente plus les cinq défauts relevés par l'analyse : endpoint qui quitte son contrat,
  « existe déjà » sur un produit qui vient d'être créé, anomalie impossible sans produit,
  « + Exigence » dans un projet sans exigence, champs au style brut du navigateur ; ni le sixième,
  trouvé en les corrigeant : une fenêtre qui s'ouvre le curseur sur « Annuler ».

Avant ce lot, ajouter un endpoint à un test demandait quatre clics (« Requête › », « ⋯ »,
« Transférer au référentiel de tests… », « Transférer ») et retirait l'endpoint de son contrat.

## 2. Maquettes

| Repère               | Dans ce plan                                                         |
| -------------------- | -------------------------------------------------------------------- |
| 4.2-a, 4.3-a         | Test en liste : trait à la place du dépôt (CG1)                      |
| 4.2-a bis            | Test encore vide : zone de dépôt (CG3), nouvel écran                 |
| 4.3-b ter            | Test en schéma : dépôt sur un lien ou dans le vide (CG2)             |
| 4.1-f                | Dépôt sur un test ou une étape de la barre latérale (CG4), redessiné |
| 3.2-c                | « Ajouter à un test ▸ » du menu ⋯ (CG5, CG6), redessiné              |
| 3.2-c bis, 3.2-c ter | Fenêtres « Nouveau test » et « Ajouter à un test » (CG6), nouveaux   |
| 6.1-a                | Nouveau produit (CG8), sans changement de dessin                     |
| 6.4-a ter            | Produit et version créés avec l'anomalie (CG9), nouvel écran         |
| 4.2-a, 6.2-c         | « Couvre » montré seulement quand le projet a des exigences (CG10)   |
| 3.5-a, 3.5-b, 6.5-a… | Champs au style commun, douze écrans (CG11)                          |

## 3. Règles

Les règles R1 à R6 vivent dans le cœur (`tree/transfer.rs`, `flow/edit.rs`, `tree/undo.rs`), avec un
test chacune ; R7 et R8 sont des règles de geste, tenues par l'interface.

| ID  | Règle                                                                                                                                                                                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Un endpoint déposé dans le référentiel est **copié** : il reste sous son contrat, avec son lien. La copie n'est pas liée. Une requête du référentiel est déplacée ; avec Ctrl (Option sous macOS), copiée. |
| R2  | La place se lit sur le schéma du test, toutes étapes comprises (conditions, scripts, templates…) : au début, après une étape, à la fin, ou libre dans le vide du schéma. Les liens sont reconnectés.       |
| R3  | Tout ce qui décrit la requête la suit : options SOAP et WS-Security, attente et extractions WebSocket, y compris vers un autre projet.                                                                     |
| R4  | Une étape déplacée dans son propre test reste la même étape : nom, réglage « Si cette étape échoue ».                                                                                                      |
| R5  | « Annuler » ne défait que le dépôt : une étape voisine modifiée depuis garde sa modification, seul son rang revient.                                                                                       |
| R6  | Une utilisation de template joue son template : elle n'accepte ni requête ni étape. Elle n'est jamais proposée, et le cœur la refuse.                                                                      |
| R7  | Un dépôt impossible se refuse au survol : pas de trait, pointeur « interdit » (dossier, test, template, fichier, étape déjà à cette place, test qui utilise un template).                                  |
| R8  | Tout glissé a son équivalent sans glisser : « Ajouter à un test ▸ » en tête du menu ⋯ d'un endpoint, d'une requête liée et de l'éditeur.                                                                   |

## 4. Cas d'usage

| ID   | Cas d'usage                          | Écrans              | Comportement attendu                                                                                                                                                                                             | Priorité |
| ---- | ------------------------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| CG1  | Endpoint glissé dans la liste        | 4.3-a               | Un trait suit le pointeur entre deux étapes ; au lâcher, l'étape est copiée là, choisie, et « « X » ajoutée à « Test ». » propose « Annuler ».                                                                   | Must     |
| CG2  | Endpoint glissé dans le schéma       | 4.3-b ter           | Les liens montrent « Insérer ici », celui sous le pointeur est mis en avant ; déposé dans le vide, l'étape est libre, comme depuis la palette.                                                                   | Must     |
| CG3  | Test encore vide                     | 4.2-a bis           | Une zone de dépôt dit quoi y glisser ; « + Étape ▾ » reste dessous.                                                                                                                                              | Must     |
| CG4  | Dépôt dans la barre latérale         | 1.2-h, 4.1-f        | Sur un test : copié à la fin. Sur une étape : juste après elle. « Ouvrir le test » et « Annuler ». Le presse-papiers n'est pas touché.                                                                           | Must     |
| CG5  | Opération sans requête               | 3.2-a3              | Elle se glisse aussi et a le même menu. Sa requête est créée sous son contrat, comme par « Créer la requête », puis copiée dans le test, même d'un autre projet ; « Annuler » retire la copie, la requête reste. | Should   |
| CG6  | « Ajouter à un test ▸ »              | 3.2-c, c bis, c ter | « Nouveau test… », puis les tests ouverts, puis les autres (huit au plus), puis « Autre test… », qui ouvre la fenêtre de recherche. Deux clics depuis la ligne.                                                  | Must     |
| CG7  | Annuler                              | 4.3-a               | Par la notification, ou Ctrl+Z dans l'onglet du test : l'étape est retirée, l'ordre et les liens reviennent, les modifications faites depuis restent.                                                            | Must     |
| CG8  | Nouveau produit                      | 6.1-a               | Entrée crée un produit, sans message d'erreur ; Échap n'en crée aucun. Renommer un produit suit la même règle : Échap garde l'ancien nom.                                                                        | Must     |
| CG9  | Anomalie dans un projet sans version | 6.4-a ter           | Deux champs « Produit » (le curseur y est) et « Version » (« v1 » proposée) remplacent la liste vide ; « Créer l'anomalie » les crée avec elle, ou reprend ceux du même nom. Un refus ne crée rien.              | Must     |
| CG10 | Projet sans exigence                 | 4.2-a, 6.2-c        | Ni « Couvre » ni « + Exigence » dans l'onglet d'un test ou l'éditeur d'une étape, tant que la section « Exigences » n'est pas affichée ; un lien déjà posé reste montré.                                         | Must     |
| CG11 | Champs au style brut                 | 3.5-a, 3.5-b…       | Tout champ de texte prend le bord, le rayon, la hauteur et la police du design system, même sans classe.                                                                                                         | Must     |
| CG12 | Curseur d'une fenêtre                | 6.2, 6.3, 6.4-a     | La fenêtre s'ouvre une fois son contenu affiché : le curseur va au premier champ, pas à « Annuler ».                                                                                                             | Must     |

## 5. Hors périmètre

- Glisser depuis l'onglet du contrat : la page est refaite au lot 4.
- Glisser une valeur reçue vers une étape, une assertion ou une variable : lot 3.
- Glisser un test ou un template comme étape, un fichier sur la fenêtre, un test vers une exigence ou
  une campagne : lot 8.
- Un nouveau test sans « Étape 1 » à renommer : lot 3.

## 6. Architecture

### 6.1 Cœur

- `transfer::Target::Place { test, placement }` : la place est celle de `flow::edit::Placement`
  (`start`, `link`, `end`, `free`). `Target::Step { test, position }` reste, compté sur toutes les
  étapes du schéma, et passe par le même chemin (`placement_at`, `move_step` dans le même test).
- Le schéma du test est lu avant la copie, l'étape insérée par `flow::edit::insert`, puis écrite par
  `flow::edit::save_with`, qui rend l'annulation des rangs avec celle du dépôt.
- `extensions.arnod.soap` et `extensions.arnod.websockets` suivent la requête, d'un projet à l'autre
  compris (`flow::store`).
- `tree::undo::Undo::seal` retient l'état laissé par l'action : au retour, un fichier modifié depuis
  garde sa modification et ne reprend que son nom, son rang et son lien au contrat.
- `transfer::operation_targets` donne les tests qui peuvent recevoir une opération sans requête.
- `Products::ensure_version` retrouve ou crée un produit et sa version par leur nom ;
  `ano_files::create_in_new_place` crée l'anomalie avec eux, tout ou rien.

Le même travail corrige des défauts du cœur sur ce chemin : place ignorée dans un test au schéma
écrit, étape posée une place trop loin en descendant, « Annuler l'insertion » qui changeait
« si oui → Fin » en « sinon », dernière étape retirée d'une boucle qui l'agrandissait, rang annoncé
faux.

### 6.2 Commandes

Aucune commande nouvelle. `transfer_preview` et `transfer_apply` acceptent la destination `place` ;
`transfer_targets` reçoit une opération sans requête (facultative) ; `recette_anomaly_create` reçoit
le produit et la version à créer (`place`, `null` quand une version existe).

### 6.3 Interface

- `lib/requestDrag.ts` : un endpoint porte en plus `application/x-arnod-endpoint`, lisible au
  survol (R1) ; une opération sans requête porte `application/x-arnod-operation`.
- `FlowList.placeAt` donne la place sous le pointeur, `FlowDiagram` émet `receive` avec la requête et
  sa place ; `TestTab` enregistre le brouillon, dépose par `transfer.drop`, recharge le schéma et
  choisit l'étape (`flows.receive`). Ctrl+Z y annule aussi un dépôt.
- `useAddToTest` construit « Ajouter à un test ▸ » pour les trois menus ; « Autre test… » ouvre
  `AddToTestDialog` (dans `SharedDialogs`). `TestTransferDialog` ne sert plus qu'aux essais de
  « Non classés » (« Ranger ▾ »).
- `BaseDialog` s'ouvre après l'affichage de son contenu (`flush: "post"`, CG12).
- `src/styles.css` donne le gabarit commun à tout champ de texte (`:where(…)`, sans priorité) ; un
  composant n'écrit que sa largeur, sa police à chasse fixe ou sa petite hauteur.

## 7. Tâches

- [x] **T1** Cœur : place sur le schéma, étape gardée, refus d'une utilisation (R2, R4, R6).
- [x] **T2** Cœur : options SOAP et WebSocket copiées, « Annuler » sans perte (R3, R5).
- [x] **T3** Liste, schéma et test vide (CG1 à CG3).
- [x] **T4** Barre latérale et opération sans requête (CG4, CG5).
- [x] **T5** « Ajouter à un test ▸ », fenêtre, Ctrl+Z (CG6, CG7).
- [x] **T6** Produit, anomalie, exigences, champs, curseur des fenêtres (CG8 à CG12).
- [x] **T7** Maquette, `maquette-etat.yml`, `CLAUDE.md`, e2e, images avant et après.

## 8. Critères d'acceptation

- [x] Un glissé ajoute l'endpoint au test ouvert ; l'endpoint reste sous son contrat.
- [x] Le même ajout prend deux clics sans glisser.
- [x] Chaque défaut a un test qui échoue avant la correction et passe après.
- [x] Aucun champ des douze écrans relevés ne garde le style du navigateur.

## 9. Décisions

| ID  | Question                                                          | Décision                                                       |
| --- | ----------------------------------------------------------------- | -------------------------------------------------------------- |
| Q1  | Copier ou déplacer un endpoint glissé dans un test ?              | Copier : il reste dans son contrat (22 décembre 2026).         |
| Q2  | Endpoint déposé sur une autre opération ?                         | Inchangé : déplacé d'une opération à l'autre, Ctrl copie.      |
| Q3  | Essai de « Non classés » rangé par « Ranger ▾ » ?                 | Inchangé : il quitte la boîte, c'est le but du rangement.      |
| Q4  | Couper et coller (Ctrl+X, Ctrl+V) et « Copier ou déplacer… » ?    | Inchangés : l'utilisateur y choisit lui-même de déplacer.      |
| Q5  | Barre latérale réorganisée (contrats et tests avant la recette) ? | Non : elle garde son organisation actuelle (23 décembre 2026). |
