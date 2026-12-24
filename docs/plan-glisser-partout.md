# Plan - Glisser partout

**Version** 1.0 · **Date** 2026-12-24 · **Statut** Livré · **Base** version 0.1.0

Huitième et dernier lot de la refonte de l'ergonomie (liste des huit lots dans
[`plan-creer-en-glissant.md`](plan-creer-en-glissant.md)). Il complète le glisser-déposer là où il
manque encore : un fichier de l'explorateur, un test vers une exigence, une campagne ou un autre test.
Il respecte les règles de [`CLAUDE.md`](../CLAUDE.md).

Source : analyse du 22 décembre 2026, tableau « Ce qui se glisse », et la page
[Drag and drop](https://developer.apple.com/design/human-interface-guidelines/drag-and-drop) des
recommandations d'Apple : accepter le glisser autant que possible, copier vers un autre conteneur,
montrer une seule destination à la fois, ouvrir au survol ce qui est replié, laisser annuler, offrir la
même action sans glisser.

## 1. Objectif

À la fin de ce plan :

- un contrat, une collection ou un projet SoapUI se dépose n'importe où sur la fenêtre ; Arnod
  reconnaît ce que c'est ;
- un test se dépose sur l'exigence ou le critère qu'il couvre, un test ou un dossier sur la campagne ou
  le plan de test qui le joue, un test ou un template dans les étapes d'un autre test ;
- ce qui est replié s'ouvre quand on s'y arrête en glissant ;
- chaque glissé a son équivalent dans un menu.

| Parcours (rejoués avant et après)                        | Avant                                                        | Après                   |
| -------------------------------------------------------- | ------------------------------------------------------------ | ----------------------- |
| Ajouter un contrat reçu en fichier, un test étant ouvert | 2 clics, une fenêtre, puis le sélecteur de fichiers du poste | un glissé               |
| Importer une collection Postman                          | 4 clics, une fenêtre, et le sélecteur de fichiers du poste   | un glissé, puis 1 clic  |
| Dire quelle exigence un test couvre                      | 4 clics, un changement de page, une fenêtre                  | un glissé               |
| Ajouter un test à une campagne qui existe                | impossible : il faut en créer une autre                      | un glissé               |
| Ajouter un test à un plan de test                        | 3 clics, un changement de page                               | un glissé               |
| Appeler un test existant depuis un autre test            | 4 clics                                                      | un glissé               |
| Prendre un fichier CSV comme jeu de données              | 3 clics, et le sélecteur de fichiers du poste                | 2 clics, puis un glissé |

## 2. Maquettes

| Repère               | Dans ce plan                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------- |
| 2.3-c                | Un fichier de l'explorateur au-dessus de la fenêtre, un test étant ouvert, nouvel écran (GP1) |
| 2.3-a                | Premier lancement : déposer un fichier crée le projet (GP1, GP2)                              |
| 1.2-d sexies         | Accueil d'un projet : le même cadre, le même texte (GP1)                                      |
| 6.2-c bis            | Un test au-dessus d'un critère d'exigence, nouvel écran (GP3, GP6)                            |
| 6.3-e bis            | Un test au-dessus d'une campagne, nouvel écran (GP4, GP6)                                     |
| 4.1-a quinquies      | « ⋯ » d'un test : campagne et exigence, sans glisser, nouvel écran (GP8)                      |
| 4.7-a ter            | Un fichier CSV au-dessus de « Données », nouvel écran (GP7)                                   |
| 4.2-a bis, 4.3-b ter | Un test ou un template déposé devient une étape : même zone, même trait (GP5)                 |

## 3. Règles

R1, R2, R3, R5 et R6 vivent dans le cœur, avec leurs tests. Les autres sont des règles d'affichage et
de geste, tenues par l'interface et vérifiées par Vitest.

| ID  | Règle                                                                                                                                                                                                                                                                  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Un dépôt ajoute, il ne retire rien : un critère de plus garde les autres liens du test, une campagne garde ses tests, ses étiquettes et son plan. Rien ne quitte sa place : le pointeur montre une copie. Un dossier ajouté remplace seulement ce qu'il contient déjà. |
| R2  | Ce qui ne changerait rien, ou que le cœur refuserait, se refuse au survol : test déjà lié, déjà joué, exigence terminée, campagne clôturée, élément d'un autre projet. Un glissé venu d'une autre fenêtre se vérifie au dépôt, et le refus se dit.                     |
| R3  | Tout dépôt s'annule d'un clic dans sa notification, fichiers remis tels qu'ils étaient (`tree::undo`).                                                                                                                                                                 |
| R4  | Un fichier déposé ne remplace jamais Arnod dans la fenêtre : il est pris ou refusé, même au-dessus d'une fenêtre de dialogue.                                                                                                                                          |
| R5  | Le cœur reconnaît le format d'après le contenu. L'interface ne demande jamais d'où vient un fichier ; un refus nomme le fichier et dit quoi en faire.                                                                                                                  |
| R6  | Un contrat s'ajoute aussitôt. Une collection ouvre « Importer », déjà remplie : rien n'est écrit dans un projet avant « Importer ». La copie de travail d'un fichier déposé est effacée ensuite.                                                                       |
| R7  | Un fichier va au projet qu'on voit sous le pointeur : son bloc de la barre latérale, sinon celui de l'onglet affiché. Sans projet, il en crée un. Un seul cadre à la fois montre lequel. Un endroit qui prend déjà un fichier (corps, « Données ») passe devant.       |
| R8  | Chaque glissé a son entrée de menu. Celles de la recette ne paraissent que dans un projet qui montre ses exigences ou ses campagnes.                                                                                                                                   |
| R9  | S'arrêter 0,7 s sur ce qui est replié, ou sur un onglet, l'ouvre pendant un glissé. Ce qui s'est ouvert le reste. Un bouton qui agit n'est jamais déclenché ainsi.                                                                                                     |
| R10 | La barre latérale garde ses lignes, leur ordre et leurs niveaux.                                                                                                                                                                                                       |

## 4. Cas d'usage

| ID  | Cas d'usage                       | Écrans               | Comportement attendu                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Priorité |
| --- | --------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| GP1 | Fichier déposé sur la fenêtre     | 2.3-c, 2.3-a         | Un cadre entoure ce qui recevra le fichier : « Déposez pour ajouter à « boutique-tests » », ou « Déposez pour créer un projet ». Contrats OpenAPI, Swagger et WSDL : ajoutés, le dernier s'ouvre, « Annuler ». Collection Bruno (`bruno.json`) ou Postman, projet SoapUI : « Importer » s'ouvre, déjà remplie. Plusieurs fichiers d'un coup, une collection avec ses environnements. Image, son, vidéo : refusés au survol. Autre fichier : refusé au dépôt, avec la raison. | Must     |
| GP2 | Dossier déposé                    | 2.3-a                | Un dossier de collection Bruno ouvre « Importer », déjà remplie. Un projet Arnod se refuse : « Ouvrir un dossier… » le garde à sa place. Tout autre dossier se refuse.                                                                                                                                                                                                                                                                                                       | Should   |
| GP3 | Test déposé sur une exigence      | 6.2-c bis            | Sur une ligne de la barre latérale ou de la liste, ou sur la fiche : le test couvre l'exigence. Sur un critère : il couvre ce critère. Une sélection de tests se dépose d'un coup. « « Rembourser » couvre EX-PAI-012 · C2. Annuler ».                                                                                                                                                                                                                                       | Must     |
| GP4 | Test ou dossier vers une campagne | 6.3-e bis            | Sur la ligne ou la page d'une campagne, d'un plan de test : le test rejoint sa sélection ; un dossier est suivi en entier, comme dans un plan. Une sélection se dépose d'un coup. La prochaine exécution les joue. « Annuler ».                                                                                                                                                                                                                                              | Must     |
| GP5 | Test ou template déposé en étape  | 4.2-a bis, 4.3-b ter | Dans la liste ou le schéma d'un test, à la place montrée : l'étape « Test existant » ou « Template » est créée, déjà réglée sur lui, et choisie. Ctrl+Z et « Annuler » la retirent. Un test ne s'appelle pas lui-même. Dans la barre latérale, un test déposé sur un autre reste refusé.                                                                                                                                                                                     | Should   |
| GP6 | Ouvrir en survolant               | 6.2-c bis, 6.3-e bis | Section, projet, dossier, contrat, validation repliés, onglet en arrière-plan : s'y arrêter l'ouvre, pour y déposer plus loin.                                                                                                                                                                                                                                                                                                                                               | Must     |
| GP7 | Fichier déposé sur « Données »    | 4.7-a ter            | Un CSV ou un classeur devient le jeu de données de la requête, comme par « Fichier ». « Annuler » remet l'ancien. Ailleurs dans la fenêtre, il se refuse et dit d'ouvrir « Données ».                                                                                                                                                                                                                                                                                        | Should   |
| GP8 | Sans glisser                      | 4.1-a quinquies      | « ⋯ » d'un test, d'un dossier et de leur page, et barre de la sélection : « Ajouter à une campagne ▸ » (campagnes et plans, « Nouvelle campagne… »). « ⋯ » d'un test : « Couvrir une exigence… ». Un fichier garde « Ajouter un contrat… », « Importer… » et « Fichier » ; une étape, « + Étape ▾ ».                                                                                                                                                                         | Must     |

## 5. Ce qui se glisse, après ce lot

| Ce qu'on glisse                          | Où on le dépose                            | Ce que ça fait                   | Sans glisser                                  |
| ---------------------------------------- | ------------------------------------------ | -------------------------------- | --------------------------------------------- |
| Fichier OpenAPI, Swagger ou WSDL         | la fenêtre, un projet de la barre latérale | ajoute le contrat et l'ouvre     | « Ajouter un contrat… »                       |
| Collection Bruno, Postman, projet SoapUI | la fenêtre, un projet de la barre latérale | ouvre « Importer », déjà remplie | « Importer… »                                 |
| Fichier CSV ou classeur                  | « Données » d'une requête                  | en fait son jeu de données       | « Fichier »                                   |
| Test, ou plusieurs                       | une exigence, un critère                   | crée le lien                     | « Couvrir une exigence… », « + Lier un test » |
| Test, dossier, ou plusieurs              | une campagne, un plan de test              | l'ajoute à ce qu'elle joue       | « Ajouter à une campagne ▸ »                  |
| Test, template                           | les étapes d'un test ouvert                | crée une étape qui l'appelle     | « + Étape ▾ »                                 |

Ce qui se glissait déjà (requêtes, endpoints, étapes, dossiers, valeurs d'une réponse, onglets, zones,
exigences) ne change pas.

## 6. Hors périmètre

- La barre latérale garde son organisation (décidé le 23 décembre 2026) : ses lignes reçoivent, elles ne
  bougent pas.
- Glisser d'Arnod vers l'explorateur (un contrat, un rapport, un test en fichier).
- Remplacer la source d'un contrat en déposant un fichier sur sa page : « Remplacer… » reste.
- Glisser depuis la vue d'un dossier : ses lignes se réordonnent, le reste passe par « ⋯ ».
- Un projet Arnod déposé : la fenêtre ne donne pas l'adresse d'un dossier déposé, seulement son contenu.

## 7. Architecture

### 7.1 Cœur

- `import/dropped.rs` : `receive(data_dir, files, folders, into_project)` reconnaît ce qui a été déposé
  (`import::detect`, `contract::parse`) et rend les contrats à ajouter, la collection qu'« Importer »
  montrera et les refus, qui ne citent que le nom du fichier (R5). La collection est rangée dans une
  copie de travail, `depots/<uuid>/` du dossier de données ; `forget` l'efface, `sweep` celles d'une
  session passée (R6). Un nom de fichier n'en sort jamais (ni `..`, ni chemin absolu).
- `recette/req_links.rs` : `cover(root, id, criterion, tests)` ajoute un lien à chaque test sans toucher
  aux autres ; un test déjà lié est passé, tous déjà liés est un refus (R1, R2). « Couvre » propose
  aussi les critères qu'un test ne couvre pas encore, après les exigences qu'il ne couvre pas du tout.
- `recette/selection.rs` : `add(root, products, target, paths)` pour une campagne ou un plan ; `paths`
  mêle tests et dossiers, le cœur dit lequel est quoi ; un dossier ajouté remplace ce qu'il contient
  (R1).
- `recette/drop_targets.rs` : `refusals(root, products, paths)` dit, pour ce qui est glissé, les
  exigences, critères, campagnes et plans qui n'y gagneraient rien, et pourquoi (R2).
- `flow/edit.rs` : `add_call(root, path, target, placement)` ajoute l'étape « Test existant » ou
  « Template » déjà réglée sur sa cible (GP5).
- `dataset` : `receive(root, path, name, bytes)` range un fichier choisi ou déposé, et rend de quoi
  remettre le jeu de données d'avant (GP7).

### 7.2 Commandes

| Commande                    | Paramètres                               | Réponse              | Changement                                                       |
| --------------------------- | ---------------------------------------- | -------------------- | ---------------------------------------------------------------- |
| `import_dropped`            | `files`, `folders`, `intoProject`        | `Dropped`            | nouvelle (GP1, GP2)                                              |
| `import_forget`             | `path`                                   | -                    | nouvelle : efface la copie de travail (R6)                       |
| `recette_requirement_cover` | `project`, `id`, `criterion`, `tests`    | `RequirementCovered` | nouvelle, « Annuler » par `recette_requirement_undo` (GP3)       |
| `recette_selection_add`     | `project`, `target`, `paths`             | `SelectionAdded`     | nouvelle, « Annuler » par `recette_campaign_undo` (GP4)          |
| `recette_drop_refusals`     | `project`, `paths`                       | `DropRefusals`       | nouvelle, lue au début du glissé et à l'ouverture d'un menu (R2) |
| `flow_add_call`             | `project`, `path`, `target`, `placement` | `StepAdded`          | nouvelle (GP5)                                                   |
| `data_drop`                 | `project`, `path`, `name`, `content`     | `DataReceived`       | nouvelle, « Annuler » par `tree_batch_undo` (GP7)                |
| `data_import`               | inchangés                                | `DataReceived`       | rend aussi le jeton d'« Annuler »                                |

### 7.3 Interface

- `useFileDrop`, monté une fois par fenêtre par `FileDropLayer.vue` : trouve la destination
  (`data-file-target`, `data-file-default`), empêche la navigation (R4), lit fichiers et dossiers
  (`lib/droppedFiles.ts`). Il remplace `useContractDrop`, propre à l'accueil d'un projet.
- `DropFrame.vue` : le cadre et sa phrase, partagés par un fichier, une campagne, un plan, une exigence
  et « Données » ; il ne reçoit pas la souris. `useDragMark` n'en laisse qu'un par fenêtre (R7).
- `useSpringOpen`, monté une fois par fenêtre : un élément replié porte `v-spring`, ce qui le déplie
  (R9).
- `useRecetteDrop` : ce que la fenêtre glisse (`currentItemsDrag` de `lib/requestDrag.ts`), les refus lus
  au départ (store `recetteTargets`), le dépôt ; partagé par `RequirementsSection`, `RequirementList`,
  `RequirementCriteria`, `RequirementTab`, `CampaignsSection`, `CampaignTab` et `PlanTab`.
- `useStepDrop` : ce qui devient une étape, une requête comme avant, un test ou un template, à la même
  place, dans `StepList`, `FlowDiagram` et un test vide.
- `useAddToCampaign` : l'entrée « Ajouter à une campagne ▸ », calculée quand le menu s'ouvre (`opened` de
  `BaseMenu`) : campagnes des versions non livrées, plans de test, « Nouvelle campagne… » avec ces tests
  déjà choisis. Ce qui n'y gagnerait rien est grisé, avec sa raison.
- `onDragEnd` (`lib/dragEnd.ts`) : la fin d'un glissé dont l'élément saisi a quitté la page.

## 8. Tâches

- [x] **T1** Maquette : 2.3-c, 6.2-c bis, 6.3-e bis, 4.1-a quinquies, 4.7-a ter ; 2.3-a et 1.2-d sexies
      ajustés.
- [x] **T2** Cœur : fichiers déposés (R5, R6) ; jeu de données déposé.
- [x] **T3** Cœur : lien, sélection, refus (R1, R2, R3) ; étape avec sa cible.
- [x] **T4** Fichier déposé sur la fenêtre, dossier Bruno, « Données » (GP1, GP2, GP7).
- [x] **T5** Exigences et campagnes (GP3, GP4) ; ouverture au survol (GP6).
- [x] **T6** Étape « Test existant » ou « Template » (GP5) ; menus (GP8).
- [x] **T7** `maquette-etat.yml`, `CLAUDE.md`, README, e2e, images avant et après, parcours rejoués ;
      banc de l'interface (`scripts/perf-interface.mjs`) remis en marche ; une lettre tapée ne
      redessine plus la barre des onglets.

## 9. Critères d'acceptation

- [x] Un fichier OpenAPI déposé alors qu'un test est ouvert devient un contrat du projet, sans fenêtre.
- [x] Une collection Postman et son environnement déposés ensemble ouvrent « Importer », qui les nomme.
- [x] Aucun fichier déposé, nulle part, ne fait quitter l'application.
- [x] Un test déposé sur un critère garde ses autres liens ; « Annuler » remet son fichier à l'octet.
- [x] Un test déposé sur une campagne est joué à l'exécution suivante.
- [x] Un dépôt sans effet se refuse au survol, avec le pointeur « interdit ».
- [x] Chaque ligne du § 5 a son entrée de menu, atteignable au clavier.

## 10. Risques

| Risque                                                       | Parade                                                                                                                      |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Un gros fichier passe par la mémoire de l'interface          | 50 Mo au plus par fichier, 5 000 fichiers au plus pour un dossier, dits avant la lecture                                    |
| Une collection déposée contient des secrets                  | la copie de travail reste sur le poste, effacée à la fermeture de « Importer » et au démarrage suivant                      |
| WebKitGTK ne dit pas le type d'un fichier survolé            | un type inconnu s'accepte au survol, le cœur tranche au dépôt                                                               |
| Une section s'ouvre sans qu'on le veuille, en passant dessus | 0,7 s d'arrêt sur le même élément ; rien n'est déclenché, seulement déplié                                                  |
| WebDriver ne joue pas le glisser HTML                        | Vitest pour les règles, un vrai glissé Playwright sur l'aperçu, un événement simulé dans l'e2e pour le chemin jusqu'au cœur |

## 11. Décisions

| ID  | Question                                                               | Décision                                                                                                                                                |
| --- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Que glisse-t-on de plus ?                                              | Un fichier sur la fenêtre, un test vers une exigence ou une campagne (plan approuvé le 23 décembre 2026) ; un test comme étape, reporté du premier lot. |
| Q2  | Un contrat déposé demande-t-il une confirmation ?                      | Non : il s'ajoute, « Annuler » le retire. Une collection, elle, crée des dizaines de fichiers : « Importer » montre d'abord ce qu'elle contient.        |
| Q3  | Un test déposé sur une exigence qui a des critères les couvre-t-il ?   | Il couvre l'exigence entière, comme « + Lier un test » sans critère coché ; déposé sur un critère, ce critère.                                          |
| Q4  | Une campagne en cours d'exécution accepte-t-elle un test ?             | Oui : l'exécution en cours garde sa liste, la suivante joue le test.                                                                                    |
| Q5  | Les entrées de la recette paraissent-elles dans tous les menus « ⋯ » ? | Non : seulement si le projet montre ses campagnes ou ses exigences, pour ne pas allonger le menu de qui teste seulement des API.                        |
