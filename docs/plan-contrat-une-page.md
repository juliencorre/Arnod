# Plan - Contrat sur une page

**Version** 1.0 · **Date** 2026-12-23 · **Statut** Livré · **Base** version 0.1.0

Quatrième lot de la refonte de l'ergonomie (liste des huit lots dans
[`plan-creer-en-glissant.md`](plan-creer-en-glissant.md)), et dernière des trois pages refaites sur
une même forme : une barre, une liste, un détail. Les deux premières sont la page d'une requête
([`plan-requete-allegee.md`](plan-requete-allegee.md)) et celle d'un test
([`plan-test-une-page.md`](plan-test-une-page.md)). Il respecte les règles de
[`CLAUDE.md`](../CLAUDE.md).

Source : analyse du 22 décembre 2026. La page d'un contrat est une liste de liens : chaque endpoint
s'ouvre dans un autre onglet, essayer le suivant demande de revenir au contrat. Trois commandes rares
(générer des tests, créer un mock, sécurité) tiennent la tête de la page.

## 1. Objectif

À la fin de ce plan, l'onglet d'un contrat :

- montre ses endpoints à gauche et, à droite, l'endpoint choisi : sa requête, puis sa réponse,
  modifiables sur place ;
- exécute tout le contrat sans changer de page : chaque endpoint porte son résultat, sa réponse se
  lit à droite ;
- crée la requête d'un endpoint d'un clic sur sa ligne, ou toutes celles qui manquent d'un coup ;
- range sous « ⋯ » ce qui sert moins souvent, sans rien supprimer.

| Parcours (rejoués à la souris, avant et après) | Avant                                        | Après   |
| ---------------------------------------------- | -------------------------------------------- | ------- |
| Essayer deux endpoints                         | 5 clics, 3 changements de page               | 4 clics |
| Créer la requête d'un endpoint et l'envoyer    | 4 clics, 1 changement de page                | 2 clics |
| Exécuter le contrat et lire un échec           | 2 clics, 1 changement de page                | 1 clic  |
| Ajouter un endpoint à un test, sans glisser    | 5 clics, 1 changement de page et une fenêtre | 3 clics |
| Créer un mock, tester la sécurité du contrat   | 1 clic, puis la fenêtre ou l'onglet          | 2 clics |

## 2. Maquettes

| Repère               | Dans ce plan                                                        |
| -------------------- | ------------------------------------------------------------------- |
| 3.1-e                | Barre du contrat, liste des endpoints, endpoint choisi (CO1 à CO4)  |
| 3.1-e bis            | Contrat qui n'a pas encore toutes ses requêtes (CO4), nouvel écran  |
| 3.1-e ter            | « ⋯ » du contrat (CO8), nouvel écran                                |
| 3.1-e quater         | Source à la place des endpoints (CO8), nouvel écran                 |
| 3.1-g                | Exécution du contrat dans sa page (CO5)                             |
| 6.6-c                | Contrat comparé à sa version d'avant (CO9)                          |
| 3.1-f, 3.5-a, 4.10-a | Fenêtres ouvertes par-dessus la page du contrat (CO8)               |
| 3.2-a, 3.2-c         | Endpoint dans son propre onglet, « Ajouter à un test ▾ » (CO6, CO7) |

## 3. Règles

R1 vit dans le cœur, avec ses tests. Les autres sont des règles d'affichage et de geste, tenues par
l'interface et vérifiées par Vitest.

| ID  | Règle                                                                                                                                                                                                                                                                  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | L'onglet d'un contrat retient l'endpoint qu'il montre : sa requête par son chemin, une opération sans requête par sa clé. Il suit les renommages, il est oublié quand la requête est supprimée, et sa requête est la requête active que suit la fenêtre de la réponse. |
| R2  | Un endpoint garde son onglet : la barre latérale et la recherche l'ouvrent comme avant. La page du contrat le montre sur place ; les deux ont le même brouillon et la même réponse.                                                                                    |
| R3  | Un seul bouton plein : « Envoyer » de l'endpoint. « Exécuter tout » et « Ajouter à un test ▾ » sont en contour. Quand il n'y a rien à envoyer, c'est ce qui manque : « Créer les requêtes » ou « Enregistrer » de la source.                                           |
| R4  | Rien n'est supprimé : une commande rangée garde son nom, son raccourci clavier et ses conditions.                                                                                                                                                                      |
| R5  | Un endpoint choisi le reste : ni un envoi ni une exécution n'en change. Tant qu'aucun n'est choisi, la page montre le premier en échec, sinon le premier qui a une requête.                                                                                            |
| R6  | Un fichier n'est écrit que par un geste qui le dit : un clic sur une ligne marquée « Créer », ou un bouton. Parcourir la liste au clavier n'écrit rien.                                                                                                                |
| R7  | Un endpoint glissé dans un test y est copié, il reste dans son contrat ; « Ajouter à un test ▾ » fait de même sans glisser.                                                                                                                                            |
| R8  | Ce qui n'aide que dans un cas ne se montre que dans ce cas : environnement quand la barre latérale ne le montre pas, filtre au-delà de quinze endpoints, comparaison quand la version a changé, source modifiée, requêtes qui manquent.                                |

## 4. Cas d'usage

| ID   | Cas d'usage             | Écrans               | Comportement attendu                                                                                                                                                                                                                                                                                                                                                                                            | Priorité |
| ---- | ----------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| CO1  | Barre du contrat        | 3.1-e                | « Contrats › », nom (chemin du fichier et format en infobulle), version, dernière exécution du contrat (un clic ouvre le run), puis « ⋯ » et « ▶ Exécuter tout ». L'infobulle du bouton dit combien de requêtes et sur quel environnement.                                                                                                                                                                      | Must     |
| CO2  | Liste des endpoints     | 3.1-e                | Un endpoint tient sur deux lignes, sans cadre : nom et résultat de la dernière exécution (« ✓ 200 », « ✕ 409 ») ; puis méthode et chemin. Un clic le choisit ; ↑ ↓, Début et Fin passent de l'un à l'autre. Les tags ne séparent la liste que s'il y en a plusieurs. Les autres requêtes d'une même opération suivent la première ; celles dont l'opération n'existe plus sont à la fin, sous « Hors contrat ». | Must     |
| CO3  | Endpoint choisi         | 3.1-e                | À droite : nom, adresse et « Envoyer », les onglets de l'envoi, puis la réponse, comme dans la page d'une requête. Le nom du contrat et l'environnement n'y sont pas répétés.                                                                                                                                                                                                                                   | Must     |
| CO4  | Requêtes à créer        | 3.1-e                | Une opération sans requête est estompée et porte « Créer » : un clic, ou Entrée, crée sa requête et la montre. « + Créer les requêtes (N) » au pied de la liste crée toutes celles qui manquent, « Créer (N) » celles d'un tag, dès qu'il en manque deux. Un contrat sans aucune requête le propose en grand, à la place du détail.                                                                             | Must     |
| CO5  | Exécuter tout           | 3.1-g                | Le run reste dans la page : la barre dit où il en est, « Arrêter » remplace « Exécuter tout », chaque ligne porte son résultat, le détail montre la réponse jouée. Sans environnement actif, une notification le dit. ▶ de la barre latérale ouvre toujours l'onglet du run.                                                                                                                                    | Must     |
| CO6  | Ajouter à un test       | 3.1-e, 3.2-c         | « Ajouter à un test ▾ » dans la ligne de titre de l'endpoint : nouveau test, tests ouverts, autres tests. Une ligne de la liste se glisse aussi dans un test ouvert ou de la barre latérale. Absent de « Non classés », où un essai se range par « Ranger ▾ ».                                                                                                                                                  | Must     |
| CO7  | Ouvrir dans un onglet   | 3.2-a                | « Ouvrir dans un onglet » sous le « ⋯ » de l'endpoint. À l'inverse, le nom du contrat devant celui de l'endpoint, « Voir l'opération » d'un run et une opération trouvée par la recherche ouvrent la page du contrat sur cet endpoint.                                                                                                                                                                          | Must     |
| CO8  | « ⋯ » du contrat        | 3.1-e, 3.5-a, 4.10-a | « Générer des tests… », « Créer un mock », « Sécurité… », « Source », avec leurs conditions d'avant. « Source » prend la place des endpoints : format, serveurs, description, texte modifiable, « Enregistrer », « Remplacer par un fichier… » ; « ‹ Endpoints » y ramène. Une source modifiée se dit dans la barre. Un contrat vide ou illisible s'ouvre sur elle.                                             | Must     |
| CO9  | Comparaison de versions | 6.6-c                | Quand la version a changé : une bande sous la barre dit combien d'endpoints ont changé et combien de tests sont à revoir ; elle se déplie sur le détail. Chaque endpoint changé porte « modifié », « cassant » ou « ajouté » dans la liste.                                                                                                                                                                     | Must     |
| CO10 | Filtre                  | 3.1-e                | Au-delà de quinze endpoints, un champ les filtre, mêmes termes que le référentiel : nom, chemin, méthode en capitales, `#tag`.                                                                                                                                                                                                                                                                                  | Must     |
| CO11 | Place de la réponse     | 1.4-j                | Comme dans la page d'une requête : dessous quand le détail est étroit, à côté sinon ; Ctrl+J et le « ⋯ » de la réponse changent de côté ou l'ouvrent dans sa fenêtre, qui suit l'endpoint choisi.                                                                                                                                                                                                               | Must     |
| CO12 | Brouillons et fichiers  | 1.3-b, 4.1-e         | Chaque endpoint s'enregistre seul. Fermer, déplacer ou détacher l'onglet du contrat enregistre d'abord ses endpoints et sa source ; un refus arrête l'action. Un endpoint modifié hors d'Arnod, supprimé ou illisible le dit à la place de son détail, la liste reste utilisable.                                                                                                                               | Must     |

## 5. Hors périmètre

- Écrire un contrat dans Arnod (« + Groupe », « + Endpoint », nom, version et description
  modifiables) : question restée ouverte dans `maquette-etat.yml` (3.1-e).
- Un fichier de contrat déposé sur la fenêtre : lot 8. « Diviser » et « Ouvrir dans une fenêtre » de
  la barre d'onglets, pages des mocks, de la sécurité et de l'agent : lot 6.
- La barre latérale garde son organisation (décidé le 23 décembre 2026) : une ligne d'endpoint ouvre
  toujours son onglet, une ligne de contrat toujours sa page.
- Le contenu d'une opération (paramètres, schémas) en dehors de sa source.

## 6. Architecture

### 6.1 Cœur

- `layout::Tab.step` vaut aussi pour l'onglet d'un contrat : `ShownStep::Request` est l'endpoint
  montré, `ShownStep::Other` une opération sans requête (sa clé). `Layout::rename_path` fait suivre
  sa requête, `close_path` l'efface, `Windows::active_request` la lit (R1).
- `OperationView` porte toutes les requêtes liées à l'opération (`requests: LinkedView[]`) et plus
  seulement le chemin de la première.

### 6.2 Commandes

| Commande                | Paramètres                     | Réponse         | Changement                                               |
| ----------------------- | ------------------------------ | --------------- | -------------------------------------------------------- |
| `layout_open_selection` | `content`, `preview`, `step`   | `WindowsFile`   | `step` accepté pour un contrat                           |
| `layout_show_step`      | `tab`, `step` (ou `null`)      | `WindowsFile`   | accepté pour l'onglet d'un contrat                       |
| `contract_read`         | `project`, `path`              | `ContractView`  | `operations[].requests` remplace `request`               |
| `search_query`          | `workspace`, `text`, `refresh` | `SearchResults` | `SearchHit.operation` : clé d'une opération sans requête |

### 6.3 Interface

- `ContractTab.vue` : `ContractBar` (CO1, CO8), `ContractChanges` (CO9), `EndpointList` (CO2, CO4,
  CO10), puis le détail : `RequestPane` pour un endpoint, `OperationPanel` pour une opération sans
  requête ; ou `ContractSource` à la place des deux (CO8). La vue (endpoints ou source) et l'endpoint
  choisi sont dans le store `contracts` ; l'endpoint montré, dans l'onglet.
- `useShownItem`, tiré de `useShownStep`, accorde l'onglet et la page pour un test comme pour un
  contrat (R5) ; `opening` lui dit que l'endpoint est celui que l'onglet retenait à son ouverture : un
  contrat à corriger garde alors sa source. `lib/endpoints.ts` (pur) donne les lignes, le filtre et
  l'endpoint par défaut.
- `RequestPane` et `RequestEditor` reçoivent `in-contract` : pas de nom de contrat ni
  d'environnement, « Ajouter à un test ▾ » et « Ouvrir dans un onglet ».
- `contracts.runContract(…, stay)` laisse le run dans la page (CO5), comme `workbench.runFolder`.
- Barre latérale : l'endpoint montré par la page du contrat y est repéré s'il est affiché, sinon la
  ligne du contrat (`requestShown` de `lib/tabs.ts`).
- `pruneEditors`, `useTabActions`, `useTabInfo` et `isRunning` comptent les endpoints qu'un onglet de
  contrat a ouverts ; `useDrafts.saveContract` enregistre ses endpoints et sa source avant de le
  fermer.

## 7. Tâches

- [x] **T1** Maquette : 3.1-e, 3.1-g, 6.6-c, puis le fond de 3.1-f, 3.5-a et 4.10-a.
- [x] **T2** Cœur : endpoint montré par l'onglet d'un contrat, requêtes de chaque opération (R1).
- [x] **T3** Barre du contrat, « ⋯ », source (CO1, CO8).
- [x] **T4** Liste des endpoints, filtre, requêtes à créer (CO2, CO4, CO10).
- [x] **T5** Endpoint dans la page, brouillons, place de la réponse (CO3, CO11, CO12).
- [x] **T6** Exécution dans la page (CO5).
- [x] **T7** Ajouter à un test, ouvrir dans un onglet, ouvrir le contrat sur un endpoint (CO6, CO7).
- [x] **T8** Comparaison de versions (CO9).
- [x] **T9** `maquette-etat.yml`, `CLAUDE.md`, README, e2e, images avant et après.

## 8. Critères d'acceptation

- [x] Deux endpoints s'essaient sans ouvrir d'onglet ; les parcours du § 1 atteignent leur compte
      (rejoués à la souris, avant et après).
- [x] Le contrat s'exécute dans sa page, chaque endpoint porte son résultat.
- [x] Chaque commande d'avant se retrouve, avec le même raccourci.
- [x] Aucun brouillon, d'un endpoint ou de la source, n'est perdu en fermant, déplaçant ou détachant
      l'onglet du contrat.
- [x] Rien n'est écrit dans le projet en parcourant la liste.

## 9. Décisions

| ID  | Question                                              | Décision                                                                                                                           |
| --- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Refaire la page d'un contrat sur la même forme ?      | Oui : une barre, une liste, un détail (23 décembre 2026).                                                                          |
| Q2  | Un endpoint garde-t-il son onglet ?                   | Oui, au contraire d'une étape : la barre latérale garde son organisation, et plusieurs endpoints restent ouverts côte à côte (R2). |
| Q3  | Où s'affiche le run d'un contrat ?                    | Dans sa page, comme celui d'un test et comme le dessinait 3.1-g ; l'onglet du run reste à un clic.                                 |
| Q4  | Que devient le choix par cases des requêtes à créer ? | Une ligne à la fois, un tag entier ou toutes : les trois choix utiles, sans case à cocher.                                         |
| Q5  | Un clic sur une opération sans requête la crée-t-il ? | Oui, la ligne le dit (« Créer »), comme dans la barre latérale (RC3).                                                              |
