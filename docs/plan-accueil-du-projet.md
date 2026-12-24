# Plan - Accueil du projet

**Version** 1.0 · **Date** 2026-12-23 · **Statut** Livré · **Base** version 0.1.0

Cinquième lot de la refonte de l'ergonomie (liste des huit lots dans
[`plan-creer-en-glissant.md`](plan-creer-en-glissant.md)), après les trois pages refaites sur une
même forme ([`plan-requete-allegee.md`](plan-requete-allegee.md),
[`plan-test-une-page.md`](plan-test-une-page.md) et
[`plan-contrat-une-page.md`](plan-contrat-une-page.md)). Il respecte les règles de
[`CLAUDE.md`](../CLAUDE.md).

Source : analyse du 22 décembre 2026. L'accueil d'un projet est vide aux trois quarts : il liste ce
que la barre latérale montre déjà, et disparaît dès qu'un onglet s'ouvre. La page d'un workspace
propose trois fois la même création.

## 1. Objectif

À la fin de ce plan :

- une adresse ou une commande cURL collée dans l'accueil d'un projet y crée un test et l'envoie ;
- l'accueil dit ce qui est à corriger, avec l'étape fautive, et le relance d'un clic ; puis les
  derniers tests joués ;
- cet accueil se retrouve d'un clic sur le nom du projet, sans fermer ses onglets ;
- la page d'un workspace n'a plus qu'un bouton de création.

| Parcours (rejoués avant et après)                    | Avant                                                                      | Après                                                       |
| ---------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Créer un test d'après une commande cURL              | 7 clics, 1 saisie, 1 touche, par « Tous les projets » puis « Non classés » | 1 clic, 1 saisie, 1 touche                                  |
| Créer un test d'après une adresse, au clavier        | 1 clic, 1 saisie, 2 touches ; le test s'appelle « Nouveau test »           | 1 clic, 1 saisie, 1 touche ; il s'appelle « GET orders 42 » |
| Le même, à la souris                                 | 2 clics, 1 saisie, 1 touche                                                | 2 clics, 1 saisie                                           |
| Relancer un test en échec depuis l'accueil           | 3 clics, 2 changements de page                                             | 1 clic                                                      |
| Relancer les trois tests en échec                    | un ▶ par test, à trouver dans la barre latérale                            | 1 clic                                                      |
| Revenir à l'accueil du projet, trois onglets ouverts | 3 clics, les onglets fermés                                                | 1 clic                                                      |
| Voir quels tests sont en échec, et à quelle étape    | déplier chaque dossier                                                     | aucun geste                                                 |

Une saisie est un texte tapé ou collé d'un coup ; une touche, un raccourci ou Entrée. Coller une
adresse coûte presque autant qu'avant : le gain est le nom du test. Une commande cURL, elle, ne se
collait que hors du projet, et perdait son adresse quand elle tenait sur plusieurs lignes.

## 2. Maquettes

| Repère           | Dans ce plan                                                                     |
| ---------------- | -------------------------------------------------------------------------------- |
| 1.2-d            | Accueil d'un projet vide : le champ à coller, puis les quatre départs (PA3, PA7) |
| 1.2-d ter        | Accueil d'un projet qui a des tests, nouvel écran (PA1, PA2, PA5, PA6)           |
| 1.2-d quater     | « ⋯ » de l'accueil, nouvel écran (PA2)                                           |
| 1.2-d quinquies  | Tests en échec relancés sur place, nouvel écran (PA6)                            |
| 1.2-d sexies     | Contrat glissé sur l'accueil, nouvel écran (PA4)                                 |
| 1.2-d septies    | Commande cURL collée, saisie refusée, nouvel écran (PA3)                         |
| 1.1-a, 1.1-a ter | Page d'un workspace et son « ⋯ », nouvel écran (PA9)                             |
| 1.1-a bis, 1.1-c | Fenêtres ouvertes par-dessus cette page                                          |

## 3. Règles

R1 à R4 vivent dans le cœur, avec leurs tests. Les autres sont des règles d'affichage et de geste,
tenues par l'interface et vérifiées par Vitest.

| ID  | Règle                                                                                                                                                                                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Le résultat d'un test est celui de sa dernière exécution, quelle que soit la nature de l'étape en échec : requête, script, condition, template, étape manuelle… Une étape requête renvoyée seule depuis le met à jour, comme aujourd'hui. |
| R2  | Coller crée tout ou rien : une saisie qui n'est ni une adresse complète ni une commande cURL lisible est refusée, le texte reste dans le champ et rien n'est écrit.                                                                       |
| R3  | Un secret lu dans les en-têtes d'une commande cURL va au coffre, en variable locale secrète de l'environnement actif, jamais dans le projet. Un nom déjà pris par une autre valeur n'est pas écrasé : un nom libre est donné.             |
| R4  | Lancer une sélection joue tout ce qu'elle contient : un test sans aucune requête (page web, étape manuelle, nature du catalogue) et l'utilisation d'un template compris.                                                                  |
| R5  | Un seul bouton plein : « + Nouveau test ». « Essayer » et « Relancer » sont en contour. Un projet vide n'en a pas : ses quatre départs se valent.                                                                                         |
| R6  | L'accueil ne montre que ce qui sert : « À corriger » s'il y a un échec, « Récents » si un test a réussi, « Accès rapide » tant qu'aucun test n'a été joué. Aucune phrase d'aide permanente.                                               |
| R7  | Pendant une exécution, les lignes gardent leur place : seules leurs marques changent. Les listes se refont à la fin.                                                                                                                      |
| R8  | Rien n'est supprimé : une commande rangée garde son nom et son raccourci clavier.                                                                                                                                                         |
| R9  | La barre latérale garde ses lignes, leur ordre et leurs niveaux.                                                                                                                                                                          |

## 4. Cas d'usage

| ID   | Cas d'usage                             | Écrans                  | Comportement attendu                                                                                                                                                                                                                                                                                                                                                                                                                    | Priorité |
| ---- | --------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| PA1  | Retrouver l'accueil                     | 1.2-d ter               | Un clic sur le nom d'un projet dans la barre latérale montre son accueil, comme « Ouvrir le projet » et la recherche. Sans onglet ouvert, il occupe la page ; sinon, il s'ouvre dans un onglet en aperçu, « ⌂ » et le nom du projet, un double-clic l'y laisse. Depuis « Tous les projets » ou un workspace, un projet dont un onglet est actif se retrouve tel quel.                                                                   | Must     |
| PA2  | Barre de l'accueil                      | 1.2-d ter, d quater     | Nom du projet (dossier en infobulle), puis « ⋯ » et « + Nouveau test ». Sous « ⋯ » : « Dernier run », « Nouvelle campagne… » si le projet a un produit, « Ajouter un contrat… », « Importer… », « Nouvel environnement… ».                                                                                                                                                                                                              | Must     |
| PA3  | Coller une adresse ou une commande cURL | 1.2-d, d ter, d septies | Entrée, ou « Essayer », crée à la racine du référentiel un test nommé d'après la méthode et le chemin (« GET orders 42 »), l'ouvre et envoie son étape. Sont reçus `https://…`, `POST https://…`, `{{baseUrl}}/…` et une commande cURL, même sur plusieurs lignes : méthode, en-têtes, corps. Une option de cURL sans équivalent et un secret rangé au coffre sont annoncés. Refusée, la saisie reste dans le champ, sa raison dessous. | Must     |
| PA4  | Déposer un contrat                      | 1.2-d sexies            | Un fichier OpenAPI, Swagger ou WSDL glissé sur l'accueil devient un contrat du projet et s'ouvre. Un glissé interne à Arnod est refusé au survol. Un fichier qui n'est pas un contrat est refusé par son nom, avec « Importer… ». « Fichier… » de la fenêtre d'ajout propose aussi les contrats WSDL. Sans glisser : « Ajouter un contrat… ».                                                                                           | Must     |
| PA5  | Derniers tests joués                    | 1.2-d ter               | « Récents » : les cinq derniers tests et requêtes libres réussis, avec leur dossier et leur âge. Un clic ouvre le test. ▶ au survol ou au focus le relance.                                                                                                                                                                                                                                                                             | Must     |
| PA6  | Tests à corriger                        | 1.2-d ter, d quinquies  | « À corriger · N » : nom du test, étape fautive et raison (« Étape 2 · Lire le client · code 404 »), âge. Un clic ouvre le test sur cette étape. « Relancer » rejoue ces tests en entier, sur place : marques et avancement dans la liste, « Arrêter » à la place de « Relancer », un lien vers le run. Au-delà de cinq, « Voir les N autres ».                                                                                         | Must     |
| PA7  | Projet vide                             | 1.2-d, d bis            | Le champ, puis les quatre départs d'avant et « Autres sections ». Ils ne paraissent qu'une fois le projet lu, jamais un instant devant un projet qui a du contenu.                                                                                                                                                                                                                                                                      | Must     |
| PA8  | « Non classés »                         | 1.2-d ter               | Le champ y fait un essai, comme l'accueil d'Arnod : la requête va sous le contrat déduit.                                                                                                                                                                                                                                                                                                                                               | Must     |
| PA9  | Page d'un workspace                     | 1.1-a, a ter            | Pastille de couleur et nom, nombre de projets, « ⋯ » (Renommer, Changer la couleur, Ajouter un projet existant…, Ouvrir un dossier…, Importer…), puis « + Nouveau projet ». F2 renomme sur place. La carte « + Ajouter un projet » disparaît.                                                                                                                                                                                           | Must     |
| PA10 | Résultat d'un test                      | 1.2-h, 4.1-a bis        | La barre latérale, la vue d'un dossier, la page du test, l'accueil et la couverture des exigences lisent le même résultat (R1).                                                                                                                                                                                                                                                                                                         | Must     |

## 5. Hors périmètre

- La barre latérale garde son organisation (décidé le 23 décembre 2026). Seul l'effet d'un clic sur
  le nom d'un projet change : il montre l'accueil.
- « Essayer » de toutes les natures d'étape, et le même style pour l'accueil d'Arnod : lot 6.
- Un fichier déposé ailleurs que sur l'accueil d'un projet, collection Postman ou projet SoapUI
  compris : lot 8.
- « Tous les projets », la fenêtre « Ajouter des projets » (1.1-c) et celle de l'import.
- Un secret écrit dans l'adresse ou dans le corps d'une commande collée : seuls ses en-têtes sont lus,
  comme pour un essai. Une commande copiée pour l'invite Windows (`^`) est refusée.
- Une mesure des usages : le choix de ce que montre l'accueil reste une hypothèse.

## 6. Architecture

### 6.1 Cœur

- `statuses.rs` : `RequestStatus.failure` (`StatusFailure` : étape, raison), facultatif, sans
  changement de version. Une exécution garde le résultat d'un test ou d'une utilisation de template
  sous le chemin de son dossier quand aucune de ses requêtes ne le dit. `StatusBook::published` (pur)
  rend les requêtes et, pour chaque test, son résultat (R1). `Workbench::with_statuses` écrit et
  diffuse sous le même verrou : deux requêtes qui finissent ensemble arrivent dans l'ordre.
- `tree/paste.rs` (pur) : `read` reconnaît une adresse, `{{…}}` ou une commande cURL, et donne le nom
  du test, sa requête, ses secrets et les options ignorées. `Workbench::create_from_text` range les
  secrets puis crée le test, ou ne laisse rien (R2) ; `Workbench::keep_secrets` sert aussi aux essais,
  `curl::take_secrets_among` leur donne un nom libre (R3).
- `curl/parse.rs` : une commande collée dans un champ d'une ligne garde ses fins de ligne échappées.
- `tree/batch.rs` : `playable` donne tout ce que joue une sélection (R4).
- `contract::file::ContractSource::File` : contenu d'un fichier glissé, jamais lu comme une adresse ;
  un refus nomme le fichier (PA4).
- `layout::Content::Home { project_id }` : l'accueil dans un onglet (PA1).

### 6.2 Commandes

| Commande                | Paramètres                       | Réponse           | Changement                                          |
| ----------------------- | -------------------------------- | ----------------- | --------------------------------------------------- |
| `tree_create_from_text` | `project`, `text`, `environment` | `PastedTest`      | nouvelle (PA3)                                      |
| `request_statuses`      | `project`                        | statuts           | un test y a son résultat, sous le chemin du dossier |
| `run_selection`         | `project`, `paths`, …            | `RunView`         | tests sans requête et utilisations de template (R4) |
| `contract_add`          | `project`, `source`              | `ContractSummary` | `source` : `file` (`name`, `text`) (PA4)            |

### 6.3 Interface

- `ProjectHome.vue` remplace `ProjectWelcome.vue`, dans l'onglet `home` ou à la place de la zone vide :
  `HomeBar`, `PasteField`, puis `HomeList` (« À corriger », « Récents », « Accès rapide ») ou
  `HomeStarts` (les quatre départs).
- `lib/home.ts` (pur) : lignes, tris, raisons et avancement, d'après l'arborescence et les statuts
  publiés par le cœur ; l'étape fautive suit la règle de la page d'un test (`defaultStep`).
- `useProjectActions.showHome` ouvre l'accueil (PA1) ; `workbench.runSelection(…, stay)` laisse le run
  dans la page (PA6), comme `runFolder` et `runContract`. `useContractDrop` (remplacé depuis par `useFileDrop`,
  [`plan-glisser-partout.md`](plan-glisser-partout.md)) reçoit un fichier glissé
  (PA4), `useTrialSend`, partagé avec l'accueil d'Arnod, envoie un essai (PA8).
- `WorkspaceHome.vue` : barre, « ⋯ », cartes des projets (PA9) ; `lib/workspaceColors.ts` donne les
  couleurs aux trois menus qui les proposent.
- Une fenêtre détachée peut montrer l'accueil : elle a maintenant les fenêtres partagées
  (`SharedDialogs`), comme la principale.

## 7. Tâches

- [x] **T1** Maquette : 1.2-d, d bis, puis d ter à d septies ; 1.1-a, a ter et le fond de a bis et c.
- [x] **T2** Cœur : commande cURL collée sur une ligne ; résultat d'un test (R1) ; sélection (R4).
- [x] **T3** Cœur : test créé d'après une saisie (R2, R3) ; contenu « accueil » d'un onglet.
- [x] **T4** Accueil : barre, champ, listes, contrat déposé (PA1 à PA8).
- [x] **T5** Page d'un workspace (PA9).
- [x] **T6** Lecteurs du résultat d'un test (PA10).
- [x] **T7** `maquette-etat.yml`, `CLAUDE.md`, README, e2e, images avant et après.

## 8. Critères d'acceptation

- [x] Une adresse collée crée un test et l'envoie ; un test en échec se relance en un clic (rejoués à
      la souris, avant et après).
- [x] Un test arrêté par un script ou une condition est « à corriger » comme les autres.
- [x] L'accueil se retrouve sans fermer d'onglet.
- [x] Aucun secret des en-têtes d'une commande collée n'est écrit dans le projet, même quand le coffre
      refuse.
- [x] Chaque commande d'avant se retrouve ; les lignes de la barre latérale n'ont pas bougé.

## 9. Décisions

| ID  | Question                                                | Décision                                                                                               |
| --- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Q1  | Que montre l'accueil d'un projet ?                      | Le champ à coller, les tests à corriger, les derniers tests joués (plan approuvé le 23 décembre 2026). |
| Q2  | Comment y revenir sans barre latérale réorganisée ?     | Par le nom du projet, déjà présent : un clic l'ouvre, le chevron le plie, comme un dossier.            |
| Q3  | L'adresse collée est-elle réécrite avec `{{baseUrl}}` ? | Non : elle est gardée telle quelle. Rien n'est changé dans le dos de l'utilisateur.                    |
| Q4  | Les endpoints des contrats sont-ils dans ces listes ?   | Non : ils ont la page de leur contrat, qui montre déjà le premier en échec.                            |
