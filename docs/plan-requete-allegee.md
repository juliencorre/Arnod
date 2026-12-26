# Plan - Requête allégée

**Version** 1.0 · **Date** 2026-12-23 · **Statut** Livré · **Base** version 0.1.0

Deuxième lot de la refonte de l'ergonomie (liste des huit lots dans
[`plan-creer-en-glissant.md`](plan-creer-en-glissant.md)), et première des trois pages refaites sur
une même forme : une barre, une liste, un détail. Il respecte les règles de
[`CLAUDE.md`](../CLAUDE.md).

Source : analyse du 22 décembre 2026. L'éditeur d'une requête montre 37 commandes hors listes, dont
deux rangées d'onglets qui portent les mêmes noms (« Corps », « En-têtes », « Assertions »).

## 1. Objectif

À la fin de ce plan, l'onglet d'une requête :

- donne toute la largeur à l'adresse, avec « Envoyer » au bout de la ligne, seul bouton plein ;
- sépare l'envoi (à gauche) de la réponse (à droite) : aucun nom d'onglet n'apparaît deux fois dans
  la même rangée, et chaque rangée garde les mêmes onglets dans tous les états ;
- range sous « ⋯ » ce qui sert moins souvent, sans rien supprimer ;
- montre un échec d'assertion ou de réseau dans « Réponse », sans changer d'onglet ;
- ouvre un corps JSON prêt à remplir quand on choisit POST, PUT ou PATCH.

L'éditeur montre alors 28 commandes au plus hors listes, contre 37. Envoyer un premier POST en JSON,
depuis Ctrl+N, prend 4 clics au lieu de 7, avec les mêmes 3 saisies et 2 touches.

## 2. Maquettes

| Repère                     | Dans ce plan                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------- |
| 5.1-b                      | Forme de la page : titre, adresse, envoi, réponse (RA1 à RA3, RA6)                      |
| 5.1-a, 5.1-c, 5.1-i        | Envoi en cours, chronologie, échec réseau dans « Réponse » (RA6, RA8)                   |
| 5.1-b bis, 5.1-c bis       | Filtre et historique (RA6, RA7)                                                         |
| 5.1-b ter                  | Variables inconnues sur une ligne (RA10)                                                |
| 5.1-b quater               | « Copier en cURL » dans « ⋯ », en-têtes en texte (RA2, RA5)                             |
| 5.1-h                      | Étape d'un test, valeurs dynamiques, « Envoyé » (RA1, RA6)                              |
| 3.2-a, 3.2-a2, 3.2-a3      | Requête liée à un contrat, réponses attendues (RA1, RA6)                                |
| 4.2-b, b bis, b ter, 4.2-c | Assertions et variables à côté de la réponse, secret en clair (RA9, RA10)               |
| 4.5-a, 4.5-b, 4.5-c        | GraphQL, envoi de fichiers, WebSocket (RA3, RA11)                                       |
| 4.7-a, 4.7-a bis, 4.7-b    | Jeu de données rangé sous « ⋯ » (RA3, RA6)                                              |
| 3.4-b, 3.4-g               | Authentification héritée, cookies (RA3, RA6)                                            |
| 2.2-a à 2.2-d              | Essai de « Non classés » : « Ranger ▾ » dans la ligne de titre, chemin généralisé (RA1) |
| 3.3-0, 3.3-c               | Environnement actif, environnement protégé (RA1, RA2)                                   |
| 7.1-d, 7.1-e               | Historique de l'équipe rangé sous « ⋯ », secrets à renseigner (RA3)                     |
| 1.4-j                      | Réponse en dessous, à côté ou dans sa fenêtre (RA12)                                    |

## 3. Règles

R1 vit dans le cœur, avec ses tests. Les autres sont des règles d'affichage et de geste, tenues par
l'interface et vérifiées par Vitest.

| ID  | Règle                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Un corps JSON ou XML vide n'est pas envoyé : ni corps, ni `Content-Type`, ni `Content-Length`, à l'envoi comme dans les en-têtes annoncés et la commande cURL. Une enveloppe SOAP n'est pas concernée.                                                                                                                                                                                                    |
| R2  | Un seul bouton plein : « Envoyer » (« Connecter » pour une connexion WebSocket). « ⋯ » est à sa place : au bout de la ligne de titre pour la requête, au bout de chaque rangée d'onglets pour ses sections.                                                                                                                                                                                               |
| R3  | Les onglets sont fixes par nature de requête et ne dépendent ni du contenu ni de la réponse. Une section rangée sous « ⋯ » garde son nom ; choisie, elle rejoint la rangée. Le « ⋯ » compte les sections déjà remplies.                                                                                                                                                                                   |
| R4  | Rien n'est supprimé : une commande rangée garde son nom, son raccourci clavier et ses conditions.                                                                                                                                                                                                                                                                                                         |
| R5  | Un tableau de paires se termine par une ligne vide prête à la saisie. Elle n'entre dans la requête qu'à la première lettre ; une ligne redevenue vide s'en va quand le tableau perd le focus.                                                                                                                                                                                                             |
| R6  | Un échec se lit dans « Réponse » : assertions en échec en bandes au-dessus du corps (trois au plus), cause d'une erreur réseau à la place du corps. Une réponse ne change pas l'onglet choisi ; seul « Réponses attendues », qui décrit le contrat et pas l'envoi, laisse la place à « Réponse ». Une erreur d'envoi passe devant jusqu'au prochain envoi, ou jusqu'à ce qu'on choisisse un autre onglet. |
| R7  | Ce qui n'aide que dans un cas ne se montre que dans ce cas : environnement quand la barre latérale ne le montre pas, état d'enregistrement quand quelque chose attend, variable inconnue, secret en clair.                                                                                                                                                                                                |

## 4. Cas d'usage

| ID   | Cas d'usage                     | Écrans              | Comportement attendu                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Priorité |
| ---- | ------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| RA1  | Ligne de titre                  | 5.1-b, 5.1-h        | Ce qui précède le nom (contrat, dossier, étapes du test), le nom modifiable, les étiquettes, puis ce qui est utile (« Modifié depuis l'envoi · Revenir », « Non enregistré · Réessayer ») et « ⋯ ». « ✓ Enregistré » n'est plus écrit.                                                                                                                                                                                                                                  | Must     |
| RA2  | Ligne d'adresse                 | 5.1-b, 5.1-b quater | Méthode, adresse sur toute la largeur, « Envoyer ». « Copier en cURL » (Ctrl+Maj+C) est dans le « ⋯ » de la requête : la commande est copiée aussitôt, et montrée sous « ⋯ ». Un environnement protégé garde son cadenas et sa confirmation.                                                                                                                                                                                                                            | Must     |
| RA3  | Onglets de l'envoi              | 5.1-b, 4.5-a à c    | Paramètres, En-têtes, Corps, Auth ; GraphQL : Requête, En-têtes, Auth ; WebSocket : Connexion, En-têtes, Auth ; SOAP : Enveloppe, En-têtes, Auth. « ⋯ » : Réglages, Données, Documentation, Équipe.                                                                                                                                                                                                                                                                     | Must     |
| RA4  | POST, PUT ou PATCH choisi       | 5.1-b               | Si le corps est « Aucun », il passe en JSON et l'onglet « Corps » s'ouvre, le curseur reste sur la méthode. Un corps déjà choisi ne change pas. Revenir à une méthode sans corps, sans avoir rien écrit, remet « Aucun » et l'onglet d'avant. Envoyé vide, le corps ne part pas (R1).                                                                                                                                                                                   | Must     |
| RA5  | Tableaux de paires              | 5.1-b, 5.1-b quater | Une ligne prête remplace « + Paramètre » et « + En-tête », dans tous les tableaux de paires (paramètres, en-têtes, formulaires, multipart). La description se montre sous la ligne quand elle est remplie, ou par une icône de la ligne. « Éditer en texte » devient une icône de l'en-tête.                                                                                                                                                                            | Must     |
| RA6  | Onglets de la réponse           | 5.1-b, 5.1-c, 5.1-i | Réponse, Assertions, Variables, dans tous les états (rien d'envoyé, envoi en cours, échec). « ⋯ » : Envoyé, Chronologie, Historique, Réponses attendues, « Garder comme réponse attendue », réponse dessous ou à côté. Au bout : taille, durée, code, puis le bouton qui ouvre la réponse dans sa fenêtre ; la taille, puis la durée s'effacent quand la place manque, l'infobulle les garde. Un endpoint jamais envoyé qui a des réponses attendues s'ouvre sur elles. | Must     |
| RA7  | Contenu de « Réponse »          | 5.1-b, 5.1-b bis    | « Corps » ou « En-têtes » (et « Aperçu » pour du HTML), le filtre et la copie en icônes, « ⋯ » : format, retour à la ligne, enregistrer dans un fichier, effacer la réponse. Le corps n'a plus de cadre.                                                                                                                                                                                                                                                                | Must     |
| RA8  | Envoi en cours, échec           | 5.1-a, 5.1-i        | La chronologie se remplit dans « Réponse » pendant l'envoi ; un échec réseau y dit sa cause et ses remèdes. Au bout de la rangée : « Envoi en cours… » et son temps, ou « ✕ Échec » et sa cause ; quand la place manque, le temps ou la cause s'efface, jamais l'état.                                                                                                                                                                                                  | Must     |
| RA9  | Assertions à côté de la réponse | 4.2-b               | Une seule liste : chaque assertion est modifiable et porte son résultat ; en échec, son message, « Ignorer pour ce résultat » et « Créer une anomalie » sont sous elle. « + Assertion » et « Proposer des assertions » suivent. Retirer propose « Annuler ». Les extractions XPath d'une requête SOAP rejoignent « Variables », comme les autres.                                                                                                                       | Must     |
| RA10 | Alertes de l'éditeur            | 5.1-b ter, 4.2-c    | Une variable inconnue tient sur une ligne : son nom, sa valeur, sa portée, « Ajouter ». Le secret écrit en clair garde ses deux choix ; le mot de passe de WS-Security est retenu comme les autres.                                                                                                                                                                                                                                                                     | Must     |
| RA11 | Attente d'un message WebSocket  | 4.5-c               | L'attente s'écrit en une phrase, sur une ligne : « Attendre … égal à … en … s », puis « extraire … ← … ».                                                                                                                                                                                                                                                                                                                                                               | Should   |
| RA12 | Place de la réponse             | 1.4-j               | « Mettre la réponse dessous » ou « à côté » (Ctrl+J) est dans le « ⋯ » de la réponse. « Ouvrir la réponse dans une fenêtre » est un bouton toujours visible, au bout de sa barre, et le volet garde son fond et son trait : il se distingue de la requête (révisé le 2026-12-26). Dans sa fenêtre, la réponse ne montre que ce qu'elle a reçu ; l'éditeur garde alors « Assertions » et « Variables ».                                                                  | Must     |

## 5. Hors périmètre

- Essayer un endpoint depuis son contrat : lot 4. Corriger une étape dans la page de son test, glisser
  une valeur reçue vers une étape, une assertion ou une variable : lot 3.
- « Diviser » et « Ouvrir dans une fenêtre » de la barre d'onglets : lot 6.
- La barre latérale, qui garde son organisation (décidé le 23 décembre 2026).

## 6. Architecture

### 6.1 Cœur

- `request::resolve` et `input::added` : un corps JSON ou XML fait de blancs vaut « aucun corps » (R1).
  Rien d'autre ne change : ni format de fichier, ni commande.

### 6.2 Commandes

Aucune commande nouvelle, aucun type modifié.

### 6.3 Interface

- `RequestTab` passe la réponse à `RequestEditor` (emplacement `response`, `stacked` quand elle est
  dessous) : l'éditeur tient la ligne de titre, l'adresse et les alertes sur toute la largeur, puis
  les deux volets.
- `lib/editorTabs.ts` et `lib/resultTabs.ts` tiennent les rangées fixes et ce que « ⋯ » contient (R3).
- `AssertionsEditor` réunit la définition et le résultat ; il se monte à côté de la réponse, ou dans
  l'éditeur quand la réponse est dans sa fenêtre. `VariablesEditor` suit la même règle.
- `ResponsePanel` garde la réponse (corps, en-têtes, messages, échec, chronologie en direct) ;
  `ResponseBody` n'a plus de cadre, ses commandes rares passent sous « ⋯ ».
- `useReadyRow` tient la ligne prête d'un tableau, rendue dans la même boucle que les autres : la
  première lettre crée la paire sans perdre le curseur (R5). `PairsEditor` et `MultipartEditor` s'en
  servent.
- `v-variables` retire son calque après le champ, plus avant : remplacer un champ par un autre à la
  même place (« texte » par « fichier ») cassait l'éditeur.
- `SegmentedControl` et `FactsList` rejoignent les composants de base et le design system.

## 7. Tâches

- [x] **T1** Maquette : 5.1, puis 3.2-a, 4.2, 4.5, 4.7 et 3.4 ; écrans qui montrent l'éditeur.
- [x] **T2** Cœur : corps vide (R1).
- [x] **T3** Titre, adresse, volets, « ⋯ » de la requête (RA1, RA2, RA12).
- [x] **T4** Onglets de l'envoi, POST en JSON, tableaux de paires (RA3 à RA5).
- [x] **T5** Onglets de la réponse, contenu, envoi en cours, échecs (RA6 à RA8).
- [x] **T6** Assertions et variables à côté de la réponse (RA9).
- [x] **T7** Alertes, phrase d'attente WebSocket (RA10, RA11).
- [x] **T8** `maquette-etat.yml`, `CLAUDE.md`, e2e, images avant et après.

## 8. Critères d'acceptation

- [x] 28 commandes au plus hors listes dans l'éditeur, contre 37, au même écran (24 mesurées).
- [x] Un premier POST en JSON s'envoie en 4 clics depuis Ctrl+N, contre 7.
- [x] Une réponse ne change pas l'onglet choisi (R6) ; un échec se lit sans clic.
- [x] Chaque commande d'avant se retrouve, avec le même raccourci.

## 9. Décisions

| ID  | Question                                                | Décision                                                                                                 |
| --- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Q1  | Refaire les trois pages sur la même forme ?             | Oui : test, requête et contrat (23 décembre 2026).                                                       |
| Q2  | Qui l'emporte quand Apple et Material se contredisent ? | Apple pour la structure, les menus et le glisser, Material pour le poids des boutons (22 décembre 2026). |
| Q3  | Où vivent les assertions et les variables ?             | À côté de la réponse qu'elles lisent ; dans l'éditeur quand la réponse est dans sa propre fenêtre.       |
| Q4  | Montrer « ✓ Enregistré » ?                              | Non : tout s'enregistre seul. Seul ce qui n'est pas enregistré se montre, avec « Réessayer ».            |
| Q5  | Séparation réglable entre l'envoi et la réponse ?       | Non : deux moitiés, comme avant ; Ctrl+J passe la réponse dessous.                                       |
