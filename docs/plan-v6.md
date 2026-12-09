# Plan - Version 6 : tester toutes les natures

**Version** 0.1 · **Date** 2026-12-09 · **Statut** En cours · **Base** V5 livrée (mocks compris)

Plan d'implémentation de la **V6** de la maquette : « La vision d'Arnod : services, données,
messages et IHM dans un même test. » Il découle du plan d'ensemble
[`plan-maquette-complete.md`](plan-maquette-complete.md) (lots V6-A à V6-D, décisions Q3 et Q4),
de l'étude [`etude-catalogue-etapes.md`](etude-catalogue-etapes.md) et respecte
[`CLAUDE.md`](../CLAUDE.md) et le design system (`docs/design-system/`).

Source : maquette, pages 4.4 « Catalogue des étapes » (4.4-a à 4.4-d), 4.3 « Schéma de suite »
(4.3-h, 4.3-i) et 2.1 « Accueil et premier essai » (2.1-a ter à 2.1-a quinquies).

## 1. Objectif

À la fin de ce plan, Arnod :

- tient un **catalogue des natures d'étape** : un index signé (Ed25519) embarqué, mis à jour depuis
  une source, vérifié à chaque mise à jour ; une nature n'entre dans un projet que si on l'y ajoute,
  à une version fixée ; la barre d'état annonce les nouveautés (4.4-a), le choix d'une étape les
  signale (4.4-b), le catalogue s'ouvre en onglet avec la fiche d'une nature (4.4-c, 4.4-d) ;
- exécute des **natures du catalogue** dans un moteur WebAssembly isolé (`wasmi`) qui n'a que le
  réseau donné par le cœur (hôtes de l'environnement) : SQL (PostgreSQL), Kafka (publier, attendre
  un message), gRPC (appel unaire), et des natures intégrées : Batch (une commande sur ce poste ou
  un serveur SSH) et SFTP (déposer, lire un fichier) ; chacune s'essaie depuis l'accueil
  (2.1-a ter à quinquies) et devient une étape de test ;
- joue des **étapes IHM** dans le navigateur du poste (Edge ou Chrome, sans fenêtre ou non) par le
  protocole DevTools : ouvrir, saisir, cliquer, vérifier, lire une valeur, attendre ; capture à
  chaque action, console et réseau gardés (4.3-h, 4.3-i) ;
- **enregistre** des gestes faits dans le navigateur piloté et en fait des actions IHM.

## 2. Maquettes

| Repère          | Écran                                                      | Lot  |
| --------------- | ---------------------------------------------------------- | ---- |
| 4.4-a           | « Catalogue · N nouveautés » dans la barre d'état          | A    |
| 4.4-b           | « + Étape ▾ » : Dans le projet, À ajouter, bandeau         | A    |
| 4.4-c           | Catalogue en onglet : Toutes, Dans le projet, Mises à jour | A    |
| 4.4-d           | Fiche d'une nature : ce qu'elle demande, formulaire        | A    |
| 2.1-a ter       | SQL collé dans « Essayer une étape »                       | B    |
| 2.1-a quinquies | Batch choisi dans « Essayer une étape »                    | B, G |
| 4.3-h           | Étape IHM : navigateur, actions, dernière exécution        | C, D |
| 4.3-i           | Étape IHM exécutée : capture, actions, extraits            | C    |
| 2.1-a quater    | Kafka choisi dans « Essayer une étape »                    | E    |

## 3. Modèle et règles

- **Index du catalogue** : `index.json` (format 1) : source, version (`2026.12.09`), natures
  (identifiant, nom, famille, moteur `builtin` ou `wasm`, éditeur, versions : numéro, définition,
  empreinte SHA-256 du module). Signé par `index.sig` (Ed25519, base64). Un index embarqué dans
  le cœur sert tant qu'aucun index plus récent et vérifié n'est en cache.
- **Épinglage** : `extensions.arnod.steps` de `opencollection.yml` : `{ <nature>: <version> }`.
  REST, SOAP, Script et les natures de contrôle (condition, boucle…) sont toujours là.
- **Moteur WASM** : un module exporte `arnod_run(ptr, len) -> u64` (entrée JSON : champs de
  l'étape, variables résolues ; sortie JSON : statut, réponse, valeurs) et importe seulement
  `arnod.net_connect`, `net_write`, `net_read`, `net_close`, `log`, `now_ms`. `net_connect` refuse
  un hôte que l'environnement ne nomme pas.
- **Étape IHM** : une étape `ui` du schéma (`StepKind::Ui`) : navigateur, sans fenêtre, actions
  (`open`, `fill`, `click`, `check`, `read`, `wait`), chacune avec sa cible (sélecteur CSS, texte,
  rôle et nom) ; écrite dans `extensions.arnod.tests` comme les autres étapes.

| ID  | Règle                                                                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Un index téléchargé dont la signature ne vérifie pas avec la clé embarquée, ou plus ancien que celui en cache, est refusé sans rien écrire ; le message dit pourquoi.                                                           |
| R2  | Un module WASM dont l'empreinte diffère de l'index n'est jamais chargé.                                                                                                                                                         |
| R3  | Une nature absente de `extensions.arnod.steps` ne s'exécute pas dans un projet ; l'étape le dit et propose « Ajouter au projet ». « Non classés » l'ajoute à son premier essai.                                                 |
| R4  | Une nouvelle version est proposée (« Mettre à jour »), jamais imposée : la version épinglée est celle jouée, par l'application comme par `arnod run`.                                                                           |
| R5  | Un module n'a ni disque ni horloge réelle au-delà de `now_ms`, n'ouvre que les hôtes et ports de l'environnement (variables de la définition : `connection`, `kafkaBrokers`…), et s'arrête après son délai (carburant `wasmi`). |
| R6  | Un mot de passe de connexion (SQL, SSH, SASL) va au coffre, jamais dans le projet, comme un secret d'environnement.                                                                                                             |
| R7  | Étape IHM : le navigateur du poste est cherché (Edge, Chrome, Chromium ; `ARNOD_NAVIGATEUR`) ; absent, l'étape échoue en le disant. Un profil temporaire par exécution, effacé ensuite.                                         |
| R8  | Une action IHM échoue après son délai (5 s par défaut) ; la capture de la page est gardée à chaque action, sur le poste (`projects/<id>/ihm/`), jamais dans le projet.                                                          |
| R9  | L'enregistreur ne garde que des gestes : clic, saisie, choix, navigation ; une saisie dans un champ mot de passe devient une variable secrète `{{…}}`.                                                                          |

## 4. Cas d'usage

| ID  | Cas d'usage                    | Écrans          | Comportement attendu                                                                                 | Priorité |
| --- | ------------------------------ | --------------- | ---------------------------------------------------------------------------------------------------- | -------- |
| CA1 | Voir les nouveautés            | 4.4-a           | « Catalogue · 3 nouveautés » dans la barre d'état ; un clic ouvre le catalogue.                      | Must     |
| CA2 | Ajouter une nature au projet   | 4.4-c, 4.4-d    | « Ajouter au projet » épingle la version ; « Mettre à jour » change l'épinglage ; « Annuler ».       | Must     |
| CA3 | Vérifier maintenant            | 4.4-c           | Télécharge index et signature, vérifie, met en cache ; un échec garde l'index courant et le dit.     | Must     |
| CA4 | Choisir une étape du catalogue | 4.4-b           | « + Étape ▾ » : Dans le projet, puis À ajouter (l'ajout épingle et insère).                          | Must     |
| NA1 | Essayer une requête SQL        | 2.1-a ter       | SQL collé reconnu, formulaire (base, connexion, utilisateur, mot de passe au coffre), lignes reçues. | Must     |
| NA2 | Lancer un traitement           | 2.1-a quinquies | Commande sur ce poste ou en SSH, délai, réussi si code de sortie ; sortie et code dans le résultat.  | Must     |
| NA3 | Kafka                          | 2.1-a quater    | Publier un message ou attendre un message qui correspond, serveurs de l'environnement.               | Should   |
| NA4 | gRPC unaire                    | 4.4             | Méthode d'un `.proto` du projet, message JSON, réponse JSON.                                         | Should   |
| NA5 | SFTP                           | 4.4             | Déposer ou lire un fichier sur un serveur SSH.                                                       | Should   |
| IH1 | Écrire une étape IHM           | 4.3-h           | Navigateur, sans fenêtre, actions ajoutées, réordonnées, retirées ; « + Action ».                    | Must     |
| IH2 | Jouer une étape IHM            | 4.3-i           | Résultat par action, capture, console, réseau ; valeurs extraites passées aux étapes suivantes.      | Must     |
| IH3 | Enregistrer                    | 4.3-h           | « ● Enregistrer dans le navigateur » : les gestes deviennent des actions ; « Arrêter ».              | Should   |

## 5. Hors périmètre

- Oracle, SQL Server et MySQL : seule PostgreSQL est livrée dans ce plan (protocole écrit à la
  main dans le module) ; les autres bases suivront comme des natures du catalogue.
- Kafka : sans compression ni transactions ; SASL/SCRAM et TLS si le temps le permet.
- La trace Playwright (« Ouvrir la trace ») : remplacée par les captures et le réseau gardés.

## 6. Architecture

- **A** `core/src/catalog_steps/` (nom à fixer) : index (lecture, comparaison des versions),
  signature (`ring::signature::ED25519`), cache dans le dossier de données, épinglage par projet,
  nouveautés depuis la dernière vue. Clé publique fournie à la construction
  (`ARNOD_STEPS_PUBKEY`, comme les applications OAuth de la V2) ; sans elle, « Vérifier
  maintenant » dit que la source n'est pas configurée et l'index embarqué sert.
- **B** `core/src/engine/` : `wasmi` (sans options par défaut), mémoire et carburant bornés,
  fonctions hôtes du réseau sur des `std::net::TcpStream` filtrés ; modules dans
  `src-tauri/steps/wasm/<nature>/` (crates `no_std` + `alloc`, cible `wasm32-unknown-unknown`),
  construits par `scripts/steps-wasm.mjs`, empreintes vérifiées par un test. Batch : processus
  local (`std::process`) ; SSH : crates `russh` et `russh-sftp` (Rust, cryptographie par
  `ring`, Q2 révisée au lot G) pour Batch et SFTP.
- **C** `core/src/ui/` : client CDP sur le WebSocket du cœur (`websocket::frame`), lancement du
  navigateur (`--remote-debugging-port=0`, profil temporaire), actions par `Runtime.evaluate` et
  `Input.dispatch*`, captures `Page.captureScreenshot`, console et réseau par leurs événements.
- **D** liaison `Runtime.addBinding` et script injecté : chaque geste remonte au cœur, qui en
  fait une action.

Taille de l'installeur mesurée à chaque lot (< 15 Mo) : `wasmi`, `russh` et les modules
embarqués sont comptés.

## 7. Tâches

- [x] **A1** Index signé, cache, épinglage, commandes `steps_catalog*` ; 4.4-a à 4.4-d, 4.3-e.
- [x] **B1** Moteur WASM et fonctions hôtes du réseau ; nature SQL (PostgreSQL) ; 2.1-a ter
      (essai depuis l'accueil, `steps_run`).
- [x] **B2** Nature Batch, sur ce poste ; 2.1-a quinquies ; étape d'une nature du catalogue dans
      un test (SQL, Batch), mot de passe au coffre.
- [x] **C1** Étape IHM : modèle, panneau, moteur CDP, capture ; 4.3-h, 4.3-i.
- [x] **D1** Enregistreur IHM.
- [x] **E1** Nature Kafka ; 2.1-a quater.
- [x] **F1** Nature gRPC unaire ; essai depuis l'accueil, étape d'un test.
- [x] **G1** SSH : Batch sur un serveur, nature SFTP ; clé du serveur vérifiée (`known_hosts`),
      retenue à la première connexion ; essai depuis l'accueil, étape d'un test.

## 8. Décisions

| ID  | Question                                | Recommandation appliquée                                                                                                                                                                     |
| --- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Dépôt `arnod-steps` et sa clé           | Clé publique fournie à la construction ; le dépôt et la clé privée sont à créer par Julien ; l'index embarqué sert sans eux.                                                                 |
| Q2  | SSH (Batch, SFTP) dans un module WASM ? | Non : SSH demande sa cryptographie ; natures intégrées au cœur, le reste en WASM. Révisée au lot G : `russh` (Rust, `ring`) plutôt que `ssh2`, ni libssh2 ni OpenSSL à lier (Windows, musl). |
| Q3  | Navigateur IHM                          | Celui du poste par DevTools (Q3 du plan d'ensemble) ; l'écran parle de « Chromium » : écart à reporter à la maquette.                                                                        |
