# Plan - Test sur une page

**Version** 1.0 · **Date** 2026-12-23 · **Statut** Livré · **Base** version 0.1.0

Troisième lot de la refonte de l'ergonomie (liste des huit lots dans
[`plan-creer-en-glissant.md`](plan-creer-en-glissant.md)), et deuxième des trois pages refaites sur
une même forme : une barre, une liste, un détail. La première est la page d'une requête
([`plan-requete-allegee.md`](plan-requete-allegee.md)). Il respecte les règles de
[`CLAUDE.md`](../CLAUDE.md).

Source : analyse du 22 décembre 2026. Une étape a deux pages : le panneau du test, qui la montre, et
son propre onglet, où elle se modifie. Corriger une étape puis relancer le test demande 5 clics et
deux changements de page ; passer une valeur reçue à l'étape suivante, 7 clics et une saisie.

## 1. Objectif

À la fin de ce plan, l'onglet d'un test :

- montre ses étapes à gauche et, à droite, l'étape choisie tout entière : sa requête, puis sa
  réponse, modifiables sur place ;
- est la seule page d'une étape : tout ce qui l'ouvre (barre latérale, recherche, run) ouvre son
  test, l'étape choisie ;
- reçoit une valeur glissée depuis la réponse : dans un champ d'une étape suivante, sur
  « Assertions » ou sur « Variables », et offre les mêmes actions sans glisser ;
- range sous « ⋯ » ce qui sert moins souvent, sans rien supprimer.

| Parcours                             | Avant                       | Après             |
| ------------------------------------ | --------------------------- | ----------------- |
| Corriger une étape et relancer       | 5 clics, 1 saisie           | 3 clics, 1 saisie |
| Ajouter une étape et relancer        | 4 clics, 1 saisie           | 2 clics, 1 saisie |
| Lire la réponse d'une étape          | 3 clics                     | 2 clics           |
| Vérifier une valeur reçue            | 6 clics                     | 2 clics, 1 glissé |
| Passer une valeur à l'étape suivante | 7 clics, 1 saisie, 1 touche | 2 clics, 1 glissé |

## 2. Maquettes

| Repère                 | Dans ce plan                                                                     |
| ---------------------- | -------------------------------------------------------------------------------- |
| 4.2-a, 4.3-a           | Barre du test, liste des étapes, étape choisie (PT1 à PT3)                       |
| 4.2-a bis              | Test encore vide (PT13)                                                          |
| 4.2-a ter              | Liste des étapes d'un test qui contient d'autres natures (PT2, PT4)              |
| 4.2-b, b bis, b ter    | Assertions et variables de l'étape, dans la page du test (PT3, PT9)              |
| 4.2-b quater           | Valeur glissée vers une étape qui suit (PT8)                                     |
| 4.2-c, 5.1-h, 4.1-e    | Secret en clair, valeurs dynamiques, conflit : l'étape dans son test (PT3)       |
| 4.3-b, b bis, b ter, c | Schéma à la place de la liste, étape choisie à droite (PT11)                     |
| 4.3-b quater           | Étape insérée : service, opération, données disponibles, enchaînement (PT6, PT7) |
| 4.3-d, 4.3-e           | Étape exécutée, choix d'une nature (PT4, PT7)                                    |
| 4.3-f à 4.3-i          | Étapes SOAP, script et IHM (PT4)                                                 |
| 4.6-a, 4.6-b           | Étape manuelle : définition et réponse (PT4, PT12)                               |
| 4.11-a                 | Qualité du test, ouverte par « ⋯ » (PT14)                                        |
| 6.6-b                  | Test à revoir (PT1)                                                              |
| 5.1-b                  | Valeur reçue : ce qu'un clic propose (PT10)                                      |

## 3. Règles

R1 vit dans le cœur, avec ses tests. Les autres sont des règles d'affichage et de geste, tenues par
l'interface et vérifiées par Vitest.

| ID  | Règle                                                                                                                                                                                                                                                                             |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | L'onglet d'un test retient l'étape qu'il montre : la requête par son chemin, une autre nature par son identifiant. Elle suit renommages et déplacements, elle est oubliée quand la requête quitte le test, et sa requête est la requête active que suit la fenêtre de la réponse. |
| R2  | Une requête qui est l'étape d'un test n'a pas d'onglet à elle : ce qui l'ouvre ouvre son test, l'étape choisie. Un onglet de requête qui devient une étape (déplacée, relue au démarrage) devient l'onglet du test ; la requête montrée qui n'est plus une étape reprend le sien. |
| R3  | Un seul bouton plein : « Exécuter ». « Envoyer » d'une étape et les actions d'un conflit avec le disque sont en contour. « ⋯ » du test est à gauche du bouton plein, celui de l'étape au bout de sa ligne de titre.                                                               |
| R4  | Rien n'est supprimé : une commande rangée garde son nom, son raccourci clavier et ses conditions.                                                                                                                                                                                 |
| R5  | Une étape choisie le reste : ni un envoi ni une exécution n'en change. Tant qu'aucune n'est choisie, la page montre la première en échec, sinon la première. Seule une étape manuelle qui attend une réponse prend la place, une fois, sauf pendant une saisie (PT12).            |
| R6  | Une valeur ne sert qu'aux étapes qui suivent celle qui l'a reçue. Un champ de la même étape ou d'une étape d'avant la refuse au survol.                                                                                                                                           |
| R7  | Une valeur déposée reprend la variable qui la lit déjà ; sinon elle en crée une, nommée d'après sa place. « Annuler » retire le texte inséré et la variable créée.                                                                                                                |
| R8  | Tout glissé a son équivalent sans glisser : le menu d'une valeur, « Monter » et « Descendre » (Alt+↑, Alt+↓) pour une étape.                                                                                                                                                      |
| R9  | Ce qui n'aide que dans un cas ne se montre que dans ce cas : environnement quand la barre latérale ne le montre pas, état d'enregistrement quand quelque chose attend, exigences quand le projet en a, « à revoir », choix d'une opération tant que l'adresse n'est pas écrite.   |

## 4. Cas d'usage

| ID   | Cas d'usage                      | Écrans                     | Comportement attendu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Priorité |
| ---- | -------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| PT1  | Barre du test                    | 4.2-a, 4.3-a               | Dossier, nom modifiable, dernier résultat (un clic ouvre le run), étiquettes en pastilles, puis « ⋯ » et « ▶ Exécuter ». Dessous, seulement si elles servent : la ligne « Couvre », la bande « à revoir ».                                                                                                                                                                                                                                                                                                                                                                                                                | Must     |
| PT2  | Liste des étapes                 | 4.2-a, 4.3-a               | Une étape tient sur deux lignes, sans cadre : numéro, nom, résultat de la dernière exécution (« ✓ 201 », « ✕ 200 », « non jouée ») ; puis méthode et chemin, ou le résumé d'une autre nature ; puis les variables qu'elle donne. Un clic la choisit ; ↑ ↓ passent de l'une à l'autre ; la ligne entière se glisse, Alt+↑ et Alt+↓ la déplacent. « + » entre deux étapes insère à cet endroit.                                                                                                                                                                                                                             | Must     |
| PT3  | Étape requête                    | 4.2-a, 4.2-b, 5.1-h        | À droite : numéro et nom, adresse et « Envoyer », les onglets de l'envoi, puis la réponse, comme dans la page d'une requête. Ce qui est propre au test (« Couvre », « à revoir », étapes avant et après) n'y est plus répété. L'échec se lit au-dessus du corps : la valeur attendue, puis la valeur reçue.                                                                                                                                                                                                                                                                                                               | Must     |
| PT4  | Étape d'une autre nature         | 4.3-c à 4.3-i, 4.6-a       | Le même détail, à la même place : numéro, nom modifiable, « ⋯ », résultat de l'exécution, définition, enchaînement, sur toute la largeur.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Must     |
| PT5  | Une seule page par étape         | 1.2-h, 1.5-a, 5.2-f        | Une étape ouverte depuis la barre latérale, la recherche, un run, une variable, la qualité ou un rapport d'import ouvre son test, l'étape choisie. La ligne de l'étape montrée est celle qui est choisie dans la barre latérale.                                                                                                                                                                                                                                                                                                                                                                                          | Must     |
| PT6  | Enchaînement d'une étape requête | 4.3-b quater               | Section « Enchaînement » sous le « ⋯ » de l'envoi : entrées, données disponibles à ce point (« Utiliser »), étape suivante, « Si cette étape échoue ». « Supprimer l'étape » et « Annuler l'insertion » sont dans le « ⋯ » de l'étape.                                                                                                                                                                                                                                                                                                                                                                                    | Must     |
| PT7  | « + Étape » et « ▾ »             | 4.2-a, 4.3-e, 4.3-b quater | « + Étape » ajoute une requête REST à la fin et met le curseur dans son adresse ; « ▾ » propose les autres natures. Tant que l'adresse n'est pas écrite (celle d'une requête neuve, `{{baseUrl}}/`) et que le projet a un contrat, « Service » et « Opération » sont proposés dessous. Une étape SOAP les garde.                                                                                                                                                                                                                                                                                                          | Must     |
| PT8  | Valeur glissée vers une étape    | 4.2-b quater               | Une valeur du corps ou d'un en-tête se saisit ; son nom et sa valeur suivent le pointeur. L'étape survolée s'ouvre, un onglet de sa requête aussi. Le champ visé se marque ; au lâcher, la variable est créée et `{{nom}}` inséré là où est le pointeur, ou au bord le plus proche d'une variable déjà écrite, jamais coupée. Lâchée sur l'étape elle-même, la valeur fait ce que fait « Utiliser dans » (PT10) ; lâchée ailleurs, la page revient à l'étape qui l'a reçue. Reçoivent une valeur : une requête, une variable, une étape manuelle, IHM ou d'une nature du catalogue, là où le cœur remplace les variables. | Must     |
| PT9  | Valeur glissée sur un onglet     | 4.2-b, 4.2-b bis           | Sur « Assertions », elle devient une assertion « égal à » ; sur « Variables », une variable. L'onglet visé se marque ; « Annuler » défait. Vaut aussi dans la page d'une requête.                                                                                                                                                                                                                                                                                                                                                                                                                                         | Must     |
| PT10 | Menu d'une valeur                | 5.1-b, 4.2-b bis           | Un clic sur la valeur propose « + Assertion », « Extraire dans une variable » et, dans un test, « Utiliser dans » avec les étapes suivantes : la variable est créée, l'étape s'ouvre, le curseur est dans l'adresse et `{{nom}}` est prêt à coller.                                                                                                                                                                                                                                                                                                                                                                       | Must     |
| PT11 | Schéma                           | 4.3-b, b bis, b ter, c     | « Voir en schéma » du « ⋯ » met le schéma à la place de la liste, l'étape choisie reste à droite et reçoit plus de la moitié de la page. La palette, le zoom et « Arrêtée à… » restent ; les deux branches d'une condition sont côte à côte, un « non » qui reste dans sa colonne passe à droite des étapes ; un nœud joué porte la couleur de son résultat, sans légende. « Voir en liste » revient.                                                                                                                                                                                                                     | Must     |
| PT12 | Étape manuelle en attente        | 4.6-b                      | L'étape qui attend une réponse est choisie, sa carte de réponse est en tête du détail. Une autre étape peut être regardée pendant l'attente ; la barre d'état ramène à la réponse.                                                                                                                                                                                                                                                                                                                                                                                                                                        | Must     |
| PT13 | Test vide, nouveau test          | 4.2-a bis                  | Un test vide montre sa zone de dépôt et « + Étape ▾ » sur toute la page. « Nouveau test » s'ouvre sur sa première étape, le curseur dans l'adresse.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Must     |
| PT14 | Ce que « ⋯ » du test contient    | 4.2-a, 4.8-a, 4.11-a       | « Voir en schéma », « Dernier run », « Propriétés », « Qualité », « Étiquettes… », « Si une étape échoue ▸ », « Copier la commande ». « Propriétés » et « Qualité » prennent la place des étapes ; « ‹ Étapes » y ramène.                                                                                                                                                                                                                                                                                                                                                                                                 | Must     |
| PT15 | Place de la réponse              | 1.4-j                      | Comme dans la page d'une requête : dessous quand le détail est étroit, à côté sinon ; Ctrl+J et le « ⋯ » de la réponse changent de côté ou l'ouvrent dans sa fenêtre, qui suit l'étape choisie.                                                                                                                                                                                                                                                                                                                                                                                                                           | Must     |
| PT16 | Brouillons et fichiers           | 1.3-b, 4.1-e               | Chaque étape s'enregistre seule. Fermer, déplacer ou détacher l'onglet du test enregistre d'abord ses étapes ; un refus arrête l'action. Une étape modifiée hors d'Arnod, supprimée ou illisible le dit à la place de son détail, la liste reste utilisable.                                                                                                                                                                                                                                                                                                                                                              | Must     |
| PT17 | Nom d'une étape neuve            | 4.2-a                      | Une étape qui porte encore le nom donné par Arnod (« Étape 2 », « Nouvelle requête ») prend celui de l'opération du contrat qu'elle appelle. Un nom choisi ne change plus. Déjà fait par le cœur, qui reprend toute la requête de l'opération.                                                                                                                                                                                                                                                                                                                                                                            | Could    |

## 5. Hors périmètre

- Essayer un endpoint depuis son contrat : lot 4. Adresse collée à l'accueil du projet : lot 5.
- Page d'un dossier, « Diviser » et « Ouvrir dans une fenêtre » : lot 6. Tableau « Données » et
  fichiers glissés : lot 8.
- « Relancer depuis cette étape » (4.3-d) et « Joindre une capture » (4.6-b), écarts connus.
- La barre latérale garde son organisation (décidé le 23 décembre 2026) : seul change ce qu'ouvre
  la ligne d'une étape.
- Les requêtes d'un template, d'Avant / Après et d'une attente gardent leur onglet : ce ne sont pas
  des étapes montrées par un test.

## 6. Architecture

### 6.1 Cœur

- `layout::Tab.step` (`ShownStep` : `request` avec son chemin, `other` avec l'identifiant de
  l'étape), absent quand rien n'est choisi, gardé dans `windows.json` : une version plus ancienne
  l'ignore. `Layout::rename_path` le fait suivre, `close_path` et un déplacement hors du test
  l'effacent (R1).
- `Windows::active_request` lit la requête de l'étape montrée par l'onglet d'un test.
- `Layout::show_step` pose l'étape d'un onglet ; `Layout::become_test` transforme l'onglet d'une
  requête en celui de son test, ou rejoint l'onglet déjà ouvert de ce test ; `become_request` fait
  l'inverse (R2).
- `flow::edit::remove_step` rend de quoi annuler la suppression (`StepRemoved.undoToken`).
- `StepView` ne porte plus que ce que la page lit : fichier, nom, méthode, adresse, variables
  extraites, protocole ; la requête elle-même est lue par son éditeur.

### 6.2 Commandes

| Commande                | Paramètres                          | Réponse                      | Erreurs (`kind`)                                          |
| ----------------------- | ----------------------------------- | ---------------------------- | --------------------------------------------------------- |
| `layout_open`           | `content`, `zone`, `step` ajouté    | `WindowsFile`                | inchangées                                                |
| `layout_open_selection` | `content`, `preview`, `step` ajouté | `WindowsFile`                | inchangées                                                |
| `layout_show_step`      | `tab`, `step` (ou `null`)           | `WindowsFile`                | `notFound` (onglet fermé), `invalidRequest` (pas un test) |
| `layout_become_test`    | `tab`, `test`, `step`               | `WindowsFile`                | `notFound`, `invalidRequest`                              |
| `layout_become_request` | `tab`                               | `WindowsFile`                | `notFound`, `invalidRequest`                              |
| `flow_remove_step`      | `project`, `path`, `step`           | `StepRemoved` (vue et jeton) | inchangées                                                |

### 6.3 Interface

- `TestTab.vue` : `TestBar` (PT1, PT14), `StepList` (PT2, à la place de `FlowList`) ou
  `FlowDiagram`, puis le détail : `RequestPane` pour une étape requête, `StepPanel` pour une autre
  nature (`StepExecution`, `StepDefinition`, `StepLinks`). La vue (étapes, propriétés, qualité), la
  liste ou le schéma sont dans le store `flows` ; l'étape montrée, dans l'onglet
  (`useShownStep`). `StepSummary` résume une étape dans la liste et le schéma, `StepAdd` est
  « + Étape ▾ », `StepOperation` choisit service et opération, `useStepMenu` tient les entrées
  communes du « ⋯ » d'une étape, `useNarrow` empile les volets d'une page étroite.
- `RequestPane.vue`, tiré de `RequestTab`, montre une requête et sa réponse, conflits et fichier
  supprimé compris ; `RequestTab` et `TestTab` s'en servent. `RequestEditor` reçoit `step` (numéro) :
  « Envoyer » en contour, ni `StepBar`, ni « Couvre », ni « à revoir ».
- `StepLinks.vue` : enchaînement d'une étape, onglet « Enchaînement » de `lib/editorTabs.ts` pour
  une requête, bas du panneau pour une autre nature.
- `workbench.openRequest` ouvre une étape dans son test (R2) ; `useStepTabs`, monté par `App`,
  transforme les onglets de requête qui sont des étapes, et l'inverse. `pruneEditors`,
  `useTabActions`, `useTabInfo` et `isRunning` comptent les étapes d'un onglet de test ;
  `useDrafts.saveTest` enregistre ses étapes et son schéma avant de le fermer.
- `lib/valueDrag.ts` (valeur en cours de glissé, étiquette sous le pointeur, refus par défaut),
  `useValueDrop.ts` (étapes et champs marqués `data-variables`, posés par `v-variables` ou écrits
  sur les champs d'une étape), `ValueMenu.vue` (menu d'une valeur) et `lib/undoChange.ts`
  (« Annuler » remet ce que le dépôt a changé, garde le reste) : R6 à R8.

## 7. Tâches

- [x] **T1** Maquette : 4.2, 4.3, puis 4.6, 4.11, 6.6-b, 5.1-h, 4.1-e et les écrans qui montrent un
      test.
- [x] **T2** Cœur : étape montrée, requête active, onglet qui devient un test (R1, R2).
- [x] **T3** Barre du test, « ⋯ », propriétés et qualité (PT1, PT14).
- [x] **T4** Liste des étapes, « + Étape ▾ », test vide (PT2, PT7, PT13).
- [x] **T5** Étape requête dans la page, enchaînement, brouillons (PT3, PT6, PT15, PT16).
- [x] **T6** Autres natures, étape manuelle, schéma (PT4, PT11, PT12).
- [x] **T7** Une seule page par étape (PT5).
- [x] **T8** Valeur glissée et son menu (PT8 à PT10).
- [x] **T9** `maquette-etat.yml`, `CLAUDE.md`, README, e2e, images avant et après.

## 8. Critères d'acceptation

- [x] Corriger une étape et relancer prend 3 clics et une saisie, sans changer de page ; les quatre
      autres parcours du § 1 aussi atteignent leur compte (rejoués à la souris, avant et après).
- [x] Une valeur glissée dans l'adresse de l'étape suivante crée la variable et l'insère ;
      « Annuler » défait les deux.
- [x] Une étape ne s'ouvre jamais dans deux pages, d'où qu'on l'ouvre.
- [x] Chaque commande d'avant se retrouve, avec le même raccourci.
- [x] Aucun brouillon d'étape n'est perdu en fermant, déplaçant ou détachant l'onglet du test.

## 9. Décisions

| ID  | Question                                        | Décision                                                                                                                     |
| --- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Refaire la page d'un test sur la même forme ?   | Oui : une barre, une liste, un détail (23 décembre 2026).                                                                    |
| Q2  | Réorganiser les étapes dans la barre latérale ? | Non : elle garde son organisation ; sa ligne d'étape ouvre la page du test (23 décembre 2026).                               |
| Q3  | Où va le schéma ?                               | À la place de la liste, par « ⋯ » : l'étape choisie reçoit plus de la moitié de la page, ses valeurs ne sont plus coupées.   |
| Q4  | Une exécution change-t-elle l'étape montrée ?   | Seulement si aucune n'a été choisie (R5) : ce qu'on est en train de modifier ne se dérobe pas.                               |
| Q5  | Déposer une valeur dans la même étape ?         | Refusé : la valeur n'existe qu'une fois la réponse reçue.                                                                    |
| Q6  | Réglages d'enchaînement d'une requête : où ?    | Sous le « ⋯ » de l'envoi, comme « Réglages » : un schéma simple n'en a pas besoin, et le « ⋯ » compte ceux qui sont remplis. |
