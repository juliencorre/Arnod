# Plan - Version 3 : couvrir tous les appels HTTP

**Version** 0.1 · **Date** 2026-12-08 · **Statut** En cours · **Base** version 0.1.1 (MVP, V1, V2 et
V4 livrés, sauf l'import Postman)

Plan d'implémentation de la **V3** de la maquette : « GraphQL, envoi de fichiers, WebSocket et
authentification avancée : tous les appels HTTP d'une équipe passent par Arnod. » Il découle du plan
d'ensemble [`plan-maquette-complete.md`](plan-maquette-complete.md) (lots V3-A à V3-D) et respecte
les règles de [`CLAUDE.md`](../CLAUDE.md) et le design system (`docs/design-system/`).

Source : maquette, page 4.5 « Protocoles » (4.5-a, 4.5-b, 4.5-c) et page 3.4 « Authentification »
(3.4-d). Les écrans sont cités par leur repère (voir [`plan-suivi-maquette.md`](plan-suivi-maquette.md)).

## 1. Objectif

À la fin de ce plan, Arnod :

- envoie un corps « Formulaire multipart » (champs texte et fichier) ou un fichier brut ; un fichier
  déposé est copié dans le dossier `fichiers/` du projet, un fichier hors du projet est signalé ;
  l'onglet « Envoyé » montre les parties, la frontière et la taille de chaque fichier (4.5-b) ;
- écrit et envoie une requête GraphQL (requête, variables en JSON), lit le schéma par
  introspection (gardé sur le poste), propose champs et arguments à la saisie, et vérifie `data` et
  `errors` (4.5-a) ;
- ouvre une connexion WebSocket, envoie un message après la connexion, attend un message qui
  vérifie une condition dans un délai, en extrait des valeurs, puis ferme ; le fil des messages
  (↑ envoyés, ↓ reçus, horodatés) est montré ; dans un test, l'étape WebSocket écoute en parallèle
  de l'étape suivante (4.5-c) ;
- présente un certificat client (PFX) propre au poste aux serveurs d'un environnement ; la clé reste
  au coffre du système, l'équipe voit seulement qu'un certificat est attendu (3.4-d) ; OAuth 2 avec
  connexion de l'utilisateur (code d'autorisation et PKCE, navigateur du système, redirection
  locale) et NTLM.

## 2. Maquettes

| Repère | Écran                          | Dans ce plan |
| ------ | ------------------------------ | ------------ |
| 4.5-a  | Requête GraphQL                | Lot A        |
| 4.5-b  | Formulaire multipart, fichiers | Lot B        |
| 4.5-c  | WebSocket                      | Lot C        |
| 3.4-d  | Certificat client, OAuth 2     | Lot D        |

## 3. Modèle et règles

- **Corps multipart** : `body.type: multipart-form` d'OpenCollection ; chaque partie a un nom, un
  type (`text` ou `file`), une valeur (texte, ou chemin du fichier), un type MIME facultatif.
- **Fichier brut** : `body.type: file`, une ou plusieurs variantes (`filePath`, `contentType`,
  `selected`).
- **Requête GraphQL** : `info.type: graphql`, `graphql.body.query` et `graphql.body.variables`
  (texte JSON) ; envoyée en `POST` JSON `{ "query", "variables" }`.
- **Requête WebSocket** : `info.type: websocket`, `websocket.url`, `websocket.message` ; l'attente,
  l'extraction et la fermeture vont dans `extensions.arnod` (le schéma n'a pas d'assertion pour
  WebSocket).
- **Certificat client** : `clientCertificates` d'un environnement (`type: pkcs12`, `domain`,
  `pkcs12FilePath`) ; le fichier et sa phrase de passe restent sur le poste.

| ID  | Règle                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1  | Un chemin de fichier d'un corps est relatif à la racine du projet ; `fichiers/` est réservé comme `contracts/` (absent de l'arborescence, refusé comme nom de dossier racine).                   |
| R2  | Un fichier déposé hors du projet est copié dans `fichiers/` (nom gardé, suffixe ` (2)` au besoin) ; un chemin absolu existant est envoyé mais signalé « hors du projet » (`arnod run` ailleurs). |
| R3  | Un fichier introuvable arrête l'envoi avant tout octet parti, avec son chemin.                                                                                                                   |
| R4  | La frontière d'un multipart commence par `----arnod` ; « Envoyé » montre chaque partie, un fichier y est remplacé par `[taille]` (jamais son contenu).                                           |
| R5  | Une requête GraphQL part en `POST` (`Content-Type: application/json`) ; des variables qui ne sont pas un objet JSON arrêtent l'envoi.                                                            |
| R6  | Le schéma GraphQL lu par introspection est gardé sur le poste (`projects/<id>/graphql/`), jamais dans le projet ; la saisie propose les champs du type courant et leurs arguments.               |
| R7  | WebSocket : `ws://` ou `wss://` ; la connexion passe par le proxy et les autorités du poste ; l'attente échoue au délai écrit (5 s par défaut), avec les messages reçus jusque-là.               |
| R8  | Une étape WebSocket d'un test écoute en parallèle de l'étape suivante ; elle termine (réussie ou non) au plus tard à son délai, et le test l'attend avant de finir.                              |
| R9  | Un certificat client est propre au poste : `pkcs12FilePath` écrit `coffre:` et rien d'autre ; le PFX et sa phrase de passe vont au coffre du système, jamais dans le projet.                     |
| R10 | Un certificat n'est présenté qu'aux serveurs listés par l'environnement (`domain`, `*.` permis).                                                                                                 |

## 4. Cas d'usage

### Lot B - Envoi de fichiers (4.5-b)

| ID  | Cas d'usage               | Comportement attendu                                                                                            | Priorité |
| --- | ------------------------- | --------------------------------------------------------------------------------------------------------------- | -------- |
| FI1 | Choisir le type de corps  | « Formulaire multipart » et « Fichier » rejoignent JSON, XML, Texte, Formulaire ; le changement garde le reste. | Must     |
| FI2 | Ajouter une partie        | « + Champ » ; colonne Type : texte ou fichier ; une partie fichier propose « Choisir… » ou le dépôt.            | Must     |
| FI3 | Fichier hors du projet    | Copié dans `fichiers/` (R2), la cellule montre le chemin relatif ; refus clair si la copie échoue.              | Must     |
| FI4 | Envoyer                   | Corps construit par le cœur (R3, R4) ; « Envoyé » montre les parties et la taille des fichiers.                 | Must     |
| FI5 | `arnod run` et copie cURL | La ligne de commande relit les fichiers ; cURL écrit `-F 'champ=@fichiers/x.pdf'` ou `--data-binary @`.         | Should   |

### Lot A - GraphQL (4.5-a)

| ID  | Cas d'usage          | Comportement attendu                                                                                             | Priorité |
| --- | -------------------- | ---------------------------------------------------------------------------------------------------------------- | -------- |
| GQ1 | Nouvelle requête GQL | Menu « + » : « Requête GraphQL » ; onglet marqué `GQL` ; onglets Requête, En-têtes, Auth, Variables, Assertions. | Must     |
| GQ2 | Lire et écrire       | `info.type: graphql` lu et écrit, validé contre le schéma ; une requête lue n'est plus « illisible ».            | Must     |
| GQ3 | Envoyer              | R5 ; la réponse s'affiche comme une réponse JSON.                                                                | Must     |
| GQ4 | Schéma               | « Lire le schéma » (introspection) : « lu par introspection · N types » ; propositions à la saisie (R6).         | Should   |
| GQ5 | Assertions           | Cibles `body.data.…` et `body.errors` proposées (« absent », « au moins 1 élément »).                            | Must     |

### Lot C - WebSocket (4.5-c)

| ID  | Cas d'usage         | Comportement attendu                                                                                       | Priorité |
| --- | ------------------- | ---------------------------------------------------------------------------------------------------------- | -------- |
| WS1 | Nouvelle requête WS | Menu « + » : « WebSocket » ; onglet marqué `WS`, bouton « Connecter ».                                     | Must     |
| WS2 | Message et attente  | « Message à envoyer après la connexion » ; « Attendre un message où … en moins de N s », extraire, fermer. | Must     |
| WS3 | Fil des messages    | « Connecté depuis … · N messages » ; ↑ / ↓ horodatés ; « ✓ … reçu en 4,1 s · connexion fermée ».           | Must     |
| WS4 | Dans un test        | R8.                                                                                                        | Should   |

### Lot D - Authentification avancée (3.4-d)

| ID  | Cas d'usage            | Comportement attendu                                                                                             | Priorité |
| --- | ---------------------- | ---------------------------------------------------------------------------------------------------------------- | -------- |
| AU1 | Certificat client      | Page des environnements : « Certificat client » (PFX, émetteur, expiration, « Remplacer… », serveurs) (R9, R10). | Must     |
| AU2 | OAuth 2 avec connexion | Code d'autorisation + PKCE : navigateur du système, redirection sur `127.0.0.1`, jeton gardé en mémoire.         | Should   |
| AU3 | NTLM                   | `type: ntlm` d'OpenCollection, réponse au défi 401.                                                              | Could    |

## 5. Hors périmètre

- gRPC (`info.type: grpc`) : non dessiné par la maquette.
- Kerberos : Windows seulement, après NTLM (Q5 du plan d'ensemble).
- WS-Security : V5-B.

## 6. Architecture

La chaîne reste : composant Vue → store Pinia → `src/lib/ipc.ts` → commande Rust.

### 6.1 Formats sur disque

```yaml
# Requête d'envoi de fichier (multipart)
http:
  method: POST
  url: "{{baseUrl}}/documents"
  body:
    type: multipart-form
    data:
      - { name: titre, type: text, value: Facture mars }
      - { name: piece, type: file, value: fichiers/facture.pdf, contentType: application/pdf }
```

```yaml
# Requête GraphQL
info: { name: Commande, type: graphql }
graphql:
  url: "{{baseUrl}}/graphql"
  body:
    query: "query ($id: ID!) { order(id: $id) { status } }"
    variables: '{ "id": "{{orderId}}" }'
```

### 6.2 Cœur Rust

- `request/model.rs` : `BodyKind::Multipart` et `BodyKind::File` ; `BodyVariant.parts`
  (`FormPart`) et `BodyVariant.file` ; `Request.protocol` (`http`, `graphql`, `websocket`).
- `request/upload.rs` (pur sauf la lecture) : construction du corps multipart (R4), lecture des
  fichiers relatifs à la racine (R1, R3) ; `Prepared.upload`.
- `opencollection/request.rs` : `multipart-form` et `file` lus et écrits ; `graphql` et
  `websocket` lus et écrits (lots A et C).
- `graphql/` : introspection, résumé du schéma, propositions (pur).
- `websocket/` : client `tokio-tungstenite` (connecteur fourni par `network`), attente, fil.
- `network/client_cert.rs` : import du PFX (Q4), serveurs listés (R10) ; la configuration rustls
  du client porte le certificat (`with_client_auth_cert`), un client par certificat, qui ne suit
  pas une redirection vers un serveur non listé.

### 6.3 Commandes IPC

| Commande             | Paramètres                     | Réponse          | Erreurs (`kind`)         |
| -------------------- | ------------------------------ | ---------------- | ------------------------ |
| `body_file_import`   | projet, chemin choisi          | chemin relatif   | `io`, `invalidRequest`   |
| `body_file_pick`     | projet                         | chemin relatif ? | `io`                     |
| `graphql_introspect` | projet, chemin, environnement  | `GraphqlSchema`  | réseau, `invalidRequest` |
| `websocket_connect`  | projet, chemin, exécution      | `WsSession`      | réseau, `cancelled`      |
| `environment_cert_*` | projet, environnement, fichier | `ClientCert`     | `io`, `invalidRequest`   |

### 6.4 Frontend

- `BodyEditor` : types « Formulaire multipart » et « Fichier » ; `MultipartEditor.vue` (Champ, Type,
  Valeur, « + Champ »), choix ou dépôt d'un fichier.
- `SentPanel` : parties d'un multipart.
- `GraphqlEditor.vue`, `WebSocketPanel.vue`, `ClientCertificateCard.vue`.

## 7. Impacts sur l'existant

- `Prepared.body` reste le texte montré par « Envoyé » ; les octets d'un fichier passent par
  `Prepared.upload`, lu au moment d'envoyer.
- Un corps `multipart-form` ou `file` n'est plus `Other` : il est montré et envoyé.

## 8. Plan de tâches pour Claude Code

Un lot = une branche `claude/v3-<lot>` et une pull request, testée par `cargo test`, Vitest et
l'aperçu Playwright (`scripts/apercu.mjs`, thèmes clair et sombre) avant d'être poussée.

**Lot B - Envoi de fichiers** (`claude/v3-b`)

- [x] **T1** Modèle, lecture et écriture OpenCollection, `fichiers/` réservé (R1) ; tests.
- [x] **T2** Corps multipart et fichier à l'envoi (R3, R4), « Envoyé », cURL ; tests sur serveur simulé.
- [x] **T3** `body_file_import` (R2) ; `MultipartEditor`, type « Fichier » ; Vitest, aperçu 4.5-b.

**Lot A - GraphQL** (`claude/v3-a`)

- [x] **T4** `info.type: graphql` lu, écrit, envoyé (R5) ; tests.
- [x] **T5** Introspection et propositions (R6) ; `GraphqlEditor` ; Vitest, aperçu 4.5-a.

**Lot C - WebSocket** (`claude/v3-c`)

- [x] **T6** Client, attente, extraction, fil (R7) ; tests sur serveur local.
- [x] **T7** Étape d'un test en parallèle (R8) ; `WebSocketPanel` ; Vitest, aperçu 4.5-c.

**Lot D - Authentification avancée** (`claude/v3-d`)

- [x] **T8** Certificat client (R9, R10) ; carte de la page des environnements ; aperçu 3.4-d.
- [ ] **T9** OAuth 2 code d'autorisation + PKCE ; NTLM.

## 9. Critères d'acceptation

- [ ] `cargo test` : règles R1 à R10, envois contre des serveurs simulés (multipart, GraphQL,
      WebSocket, TLS mutuel).
- [ ] Vitest : éditeurs au clavier sur le faux cœur.
- [ ] Aperçu Playwright de chaque écran, comparé à la maquette, thèmes clair et sombre.
- [ ] `npm run check` passe ; installeur < 15 Mo.

## 10. Risques

- Taille : `tokio-tungstenite` partage rustls avec reqwest (pas de seconde pile TLS).
- Introspection désactivée par certains serveurs : l'éditeur reste utilisable sans propositions.

## 11. Décisions

| ID  | Question                        | Décision                                                                                                                                                                                                                                                 |
| --- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Ordre des lots                  | B (fichiers) d'abord : il ne change que le corps d'une requête HTTP ; puis A, C, D.                                                                                                                                                                      |
| Q2  | Où ranger un fichier déposé ?   | `fichiers/` à la racine du projet (maquette 4.5-b : « copié dans le dossier fichiers du projet »).                                                                                                                                                       |
| Q3  | Attente et extraction WebSocket | `extensions.arnod` de la racine, sous le chemin de la requête, comme le schéma d'un test (pas de champ inventé).                                                                                                                                         |
| Q4  | Où garder le PFX importé ?      | Le coffre de Windows refuse une valeur de plus de 2 560 octets : le PFX est réécrit sous un mot de passe tiré au hasard dans le dossier de données du poste (`projects/<id>/certificats/`), seul ce mot de passe va au coffre. Rien dans le projet (R9). |
