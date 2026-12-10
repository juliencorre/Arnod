# Plan - Toutes les fonctions de la maquette (V3 à V9)

**Version** 0.1 · **Date** 2026-12-08 · **Statut** En cours · **Base** version 0.1.0 (MVP, V1, V2
et V4 livrés, sauf l'import Postman)

Plan d'ensemble pour livrer tout ce que la maquette dessine encore : versions V3, V5, V6, V7, V8,
V9, et ce qui reste de la V4 (import Postman). Il découpe le travail en versions puis en lots, fixe
l'ordre, les règles communes et la manière de tester, et liste les décisions à prendre. Chaque
version reçoit ensuite son plan détaillé (`docs/plan-v<N>.md`, d'après
[`modele-plan.md`](modele-plan.md)) au moment de la commencer, comme `plan-v1`, `plan-v2` et
`plan-v4`. Il respecte les règles de [`CLAUDE.md`](../CLAUDE.md).

Source : demande de Julien du 2026-12-08 (« développer toutes les fonctionnalités de la maquette,
chacune testée avec Playwright avant d'être poussée »), maquette (page 0.1-a, section
`feuille_de_route` de [`maquette-etat.yml`](maquette-etat.yml)), étude
[`etude-catalogue-etapes.md`](etude-catalogue-etapes.md). Les écrans sont cités par leur repère.

## 1. Objectif

À la fin de ce plan, chaque écran de `maquette-etat.yml` est « livré », ou porte un écart tranché,
et chaque fonction de la feuille de route 0.1-a est livrée :

- **V3** : GraphQL, envoi de fichiers, WebSocket, authentification avancée ;
- **V4** (reste) : import Postman ;
- **V5** : étape SOAP, WS-Security, import SoapUI, mocks ;
- **V6** : catalogue des étapes synchronisé, étapes IHM, enregistreur IHM ;
- **V7** : produits et versions, exigences et couverture, campagnes, étapes manuelles, anomalies ;
- **V8** : critères de sortie et PV de recette, tableau de bord, analyse d'impact ;
- **V9** : agent, note de qualité des tests ; tests de sécurité et de charge selon Q9.

## 2. Reste à faire, écran par écran

Relevé du 2026-12-08 sur `maquette-etat.yml` : 65 écrans « à faire », 8 « en partie », 1 « à
décider ».

| Version | Fonction                       | Écrans                                | Lots du § 4         |
| ------- | ------------------------------ | ------------------------------------- | ------------------- |
| V3      | GraphQL                        | 4.5-a                                 | V3-A                |
| V3      | Envoi de fichiers              | 4.5-b                                 | V3-B                |
| V3      | WebSocket                      | 4.5-c                                 | V3-C                |
| V3      | Authentification avancée       | 3.4-d                                 | V3-D                |
| V4      | Import Postman                 | 2.3-d                                 | V4-P                |
| V4      | « Plus » (sections suivantes)  | 1.2-d bis (en partie)                 | avec chaque version |
| V5      | Étape SOAP                     | 4.3-f                                 | V5-A                |
| V5      | WS-Security                    | 3.4-c                                 | V5-B                |
| V5      | Import SoapUI                  | 2.3-e                                 | V5-C                |
| V5      | Mocks                          | 3.5-a à d (5 écrans)                  | V5-D                |
| V6      | Catalogue des étapes           | 4.4-a à d, 2.1-a ter à quinquies      | V6-A, V6-B          |
| V6      | Étapes IHM                     | 4.3-h, 4.3-i                          | V6-C                |
| V6      | Enregistreur IHM               | (sans écran)                          | V6-D                |
| V7      | Produits et versions           | 6.1-a à c                             | V7-A                |
| V7      | Exigences et couverture        | 6.2-a à d (10 écrans)                 | V7-B                |
| V7      | Campagnes, plans, compte rendu | 6.3-0 à f, 4.9-c                      | V7-C                |
| V7      | Étapes manuelles               | 4.6-a à c, 5.3-b                      | V7-D                |
| V7      | Anomalies                      | 6.4-a à f (7 écrans), 0.4-b           | V7-E                |
| V8      | Critères de sortie, PV         | 6.5-a à e (6 écrans)                  | V8-A                |
| V8      | Tableau de bord                | 6.7-a, b, d, 0.4-c                    | V8-B                |
| V8      | Analyse d'impact               | 6.6-a à e                             | V8-C                |
| V9      | Agent, note de qualité         | (sans écran)                          | V9-A, V9-B          |
| V9      | Tests de sécurité, de charge   | (sans écran, « à décider »)           | Q9                  |
| —       | Écarts « à décider »           | 3.2-b, 4.4-c, 4.4-d, 4.7-a bis, 5.3-d | Q10                 |

## 3. Règles communes

| ID  | Règle                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1  | Un lot = une branche `claude/v<N>-<lot>` et une pull request vers `Develop`, titrée en Conventional Commits, qui met à jour `maquette-etat.yml` (état, PR, captures, écarts), `CLAUDE.md` (section du domaine) et coche ses tâches dans le plan de la version.                                                                                                                                                                                   |
| R2  | **Testé avant d'être poussé** : `cargo test` sur le cœur (règles, serveur simulé), Vitest sur le faux cœur, puis Playwright : le scénario de l'aperçu (`tests/apercu/scenarios.ts`, nommé d'après le repère) est rendu et comparé à l'écran de la maquette (`node scripts/apercu.mjs <scénario> --maquette <repère>`), en clair et en sombre, et ses captures sont jointes à la PR. Rien n'est poussé tant que ces trois niveaux ne passent pas. |
| R3  | Les parcours sur l'application réelle (`e2e/arnod.e2e.ts`, WebdriverIO sur WebKitGTK) sont ajoutés par chaque lot visible et joués par la CI de la PR (choix du lieu des longues vérifications : mémoire du projet).                                                                                                                                                                                                                             |
| R4  | Le cœur décide, l'interface affiche (CLAUDE.md, « Architecture ») ; toute nouvelle règle vit dans un module pur du cœur avec son test.                                                                                                                                                                                                                                                                                                           |
| R5  | Format OpenCollection strict : un type que le schéma 1.0.0 connaît (GraphQL, WebSocket, multipart, SOAP) s'écrit dans son champ ; le reste va dans `extensions.arnod` ou dans un fichier propre à Arnod hors des requêtes (recette : `recette/`, comme `contracts/`), jamais dans un champ inventé.                                                                                                                                              |
| R6  | Ce qui est propre au poste (exécutions d'une campagne en cours, jetons, journaux de mocks) reste dans le dossier de données de l'application ; ce que l'équipe partage (exigences, campagnes, critères, anomalies liées) vit dans le projet et voyage par la synchronisation.                                                                                                                                                                    |
| R7  | Installeur Windows < 15 Mo : chaque lot qui ajoute une crate la justifie dans `Cargo.toml` et relève la taille mesurée par la CI dans sa PR.                                                                                                                                                                                                                                                                                                     |
| R8  | Pas de nouveau plugin Tauri ni de permission WebView sans décision notée ici (§ 8).                                                                                                                                                                                                                                                                                                                                                              |
| R9  | Chaque version ajoute ses sections à « Plus » (1.2-d bis) et à la barre latérale (1.2-h : section dépliable, sans trait).                                                                                                                                                                                                                                                                                                                        |

## 4. Lots

L'ordre suit la feuille de route : chaque version s'appuie sur les précédentes. Dans une version,
les lots sans fichier principal commun avancent en parallèle.

### V3 - Couvrir tous les appels HTTP (plan détaillé : `plan-v3.md`)

- **V3-A GraphQL** (4.5-a) : requête `graphql` d'OpenCollection, variables, schéma par
  introspection gardé sur le poste, complétion, assertions sur `data` et `errors`.
- **V3-B Envoi de fichiers** (4.5-b) : corps `multipart-form` et fichier binaire ; fichiers rangés
  dans le projet (`fichiers/`, réservé), relus par `arnod run`.
- **V3-C WebSocket** (4.5-c) : requête `websocket` d'OpenCollection ; envoyer, attendre un
  message qui vérifie une condition, extraire ; fil des messages. Client `tokio-tungstenite` sur
  le réseau du poste (proxy, autorités).
- **V3-D Authentification avancée** (3.4-d) : OAuth 2 avec connexion (code d'autorisation et
  PKCE, redirection locale, navigateur du système), NTLM, Kerberos (Windows), certificat client
  par environnement (clé au coffre).

### V4 (reste)

- **V4-P Import Postman** (2.3-d) : collection v2.1 et environnements par « Importer… »,
  scripts `pm.*` convertis en étapes script (QuickJS, `pm` émulé comme `bru`), rapport d'import.

### V5 - Remplacer SoapUI (`plan-v5.md`)

- **V5-A Étape SOAP** (4.3-f) : WSDL lu (opérations, exemples d'enveloppe), enveloppe XML avec
  variables, XPath (assertions, extractions), WS-Addressing, pièces jointes MTOM.
- **V5-B WS-Security** (3.4-c) : jeton UsernameToken, horodatage, signature XML (c14n exclusif) et
  chiffrement, certificats par environnement.
- **V5-C Import SoapUI** (2.3-e) : projet SoapUI (XML) en projet Arnod, assertions reprises,
  scripts Groovy signalés avec une réécriture sans code proposée.
- **V5-D Mocks** (3.5-a à d) : serveur local du cœur d'après un contrat (OpenAPI ou WSDL),
  réponses d'exemple ou règles, journal en direct, appel inconnu ajouté au contrat ; tests joués
  contre le mock ; indicateur dans la barre latérale et la barre d'état.

### V6 - Tester toutes les natures (`plan-v6.md`)

- **V6-A Catalogue synchronisé** (4.4-a, b ; écarts 4.4-c, d) : index signé, cache local,
  natures épinglées par projet, selon l'étude.
- **V6-B Natures du catalogue** (2.1-a ter à quinquies, 4.4) : SQL, Kafka, batch, SFTP, gRPC ;
  moteurs isolés en WebAssembly (interpréteur léger) avec les seules capacités réseau données par
  le cœur (Q4), une nature par sous-lot.
- **V6-C Étapes IHM** (4.3-h, 4.3-i) : ouvrir, cliquer, saisir, lire, attendre, entre deux
  appels de services ; capture à chaque échec. Pilotage d'Edge ou de Chrome du poste par le
  protocole DevTools (Q3).
- **V6-D Enregistreur IHM** : les gestes faits dans le navigateur piloté deviennent des étapes.

### V7 - Organiser la recette (`plan-v7.md`)

- **V7-A Produits et versions** (6.1-a à c) : versions métier ordonnées, ce qui s'applique à
  chacune ; sélecteur de version dans l'éditeur.
- **V7-B Exigences et couverture** (6.2, 10 écrans) : CRUD, dossiers sans limite, critères
  d'acceptation, test créé depuis une exigence ou un critère, matrice de couverture.
- **V7-C Campagnes** (6.3-0 à f, 4.9-c) : plan de test par étiquettes, validation d'une version
  environnement par environnement, compte rendu ; `arnod run --campagne`.
- **V7-D Étapes manuelles** (4.6-a à c, 5.3-b) : étape qui demande une action et un verdict,
  dans l'application et dans le terminal.
- **V7-E Anomalies** (6.4-a à f, 0.4-b) : créées depuis un test en échec, clôturées par un
  rejeu, synchronisées avec GitHub, GitLab ou Jira.

### V8 - Décider de la mise en production (`plan-v8.md`)

- **V8-A Critères de sortie et PV** (6.5-a à e) : seuils du projet ajustables par validation,
  décision, PV à signer (Q6).
- **V8-B Tableau de bord** (6.7-a, b, d, 0.4-c) : état d'une validation, exports HTML et PDF.
- **V8-C Analyse d'impact** (6.6-a à e) : exigence ou contrat modifié → tests à revoir,
  anomalies concernées.

### V9 - Assister et éprouver (`plan-v9.md`)

- **V9-A Agent** : générer des tests depuis un contrat ou une exigence, analyser un échec (Q7).
- **V9-B Note de qualité** : note de chaque test selon ses assertions.
- **V9-C Sécurité, V9-D Charge** : selon Q9 ; écrans à dessiner d'abord.

## 5. Hors périmètre

- Les lots restants du plan qualité du MVP (`plan-qualite-mvp.md` : D, E, F, G, T24, K) ne sont
  pas des fonctions de la maquette ; ils restent à leur plan et peuvent s'intercaler (Q1).
- L'annonce de macOS et Linux (« à décider » de 0.1-a) : décision produit, hors développement.

## 6. Vérification

| Niveau         | Outil                                                                                              | Quand             |
| -------------- | -------------------------------------------------------------------------------------------------- | ----------------- |
| Règles         | `cargo test -p arnod-core` (dossiers temporaires, wiremock, serveurs locaux WebSocket, SOAP, mock) | chaque tâche      |
| Interface      | Vitest et faux cœur, clavier compris                                                               | chaque tâche      |
| Écran          | Playwright : `scripts/apercu.mjs`, côte à côte avec la maquette, clair et sombre                   | avant chaque push |
| Parcours réels | e2e WebdriverIO sur l'application réelle                                                           | CI de chaque PR   |
| Tout           | `npm run check`, CI (Windows, Linux, SonarCloud), taille de l'installeur                           | chaque PR         |

## 7. Risques

| Risque                                                      | Impact                 | Parade                                                                                       |
| ----------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------- |
| Volume (≈ 75 écrans, 25 lots)                               | Durée, revue           | Un lot = une PR relisible ; plan détaillé par version ; ordre de la feuille de route         |
| Taille de l'installeur (SOAP, WebSocket, WebAssembly, gRPC) | Contrainte des 15 Mo   | Crates sans options par défaut, mesure par lot (R7), moteurs du catalogue téléchargés à part |
| Signature XML (WS-Security)                                 | Interopérabilité       | Tests contre des enveloppes signées de référence (WSS4J)                                     |
| Navigateur IHM absent du poste                              | Étapes IHM impossibles | Edge (toujours présent sous Windows) ou Chrome détectés ; message clair sinon                |
| Synchronisation des anomalies (API tierces)                 | Comptes, quotas        | Jetons au coffre, comme la synchronisation Git ; serveurs simulés en test                    |

## 8. Décisions

Recommandation appliquée tant que Julien n'a pas tranché ; une décision contraire se reporte ici.

| ID  | Question                                                                    | Recommandation                                                                                                                                                                                            |
| --- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Finir d'abord les lots qualité D et E du MVP (secrets et réseau, formats) ? | Oui pour D et E avant V3 (ils touchent `http.rs` et l'import, repris par V3 et V4-P) ; F, G, T24 et K s'intercalent ensuite.                                                                              |
| Q2  | Ordre des versions                                                          | Celui de la feuille de route : V3, V4-P, V5, V6, V7, V8, V9.                                                                                                                                              |
| Q3  | Étapes IHM : Playwright embarqué ou navigateur du poste ?                   | Navigateur du poste (Edge, Chrome) piloté par le protocole DevTools depuis le cœur, sans Node ni navigateur embarqué (installeur < 15 Mo) ; mêmes gestes que Playwright (clic, saisie, attente, capture). |
| Q4  | Moteurs du catalogue (SQL, Kafka, SFTP, gRPC)                               | Modules WebAssembly exécutés par un interpréteur léger (`wasmi`), réseau fourni par le cœur (hôtes de l'environnement seulement), téléchargés avec leur nature, comme le prévoit l'étude.                 |
| Q5  | Kerberos hors Windows                                                       | Windows seulement (SSPI) ; NTLM partout.                                                                                                                                                                  |
| Q6  | « PV à signer »                                                             | Nom, date et empreinte du PV enregistrés dans le projet ; export PDF ; pas de signature électronique qualifiée.                                                                                           |
| Q7  | Agent : quel modèle et quelle clé ?                                         | API Claude avec la clé de l'utilisateur, gardée au coffre ; rien n'est envoyé sans action explicite.                                                                                                      |
| Q8  | Où ranger la recette (exigences, campagnes, critères) ?                     | Fichiers YAML dans `recette/` (réservé comme `contracts/`), un fichier par exigence ou campagne, pour des fusions simples.                                                                                |
| Q9  | Tests de sécurité et de charge                                              | Sécurité : contrôles de base tirés des contrats (accès sans jeton, en-têtes, injections) ; charge : hors périmètre tant qu'aucun écran n'est dessiné.                                                     |
| Q10 | Écarts « à décider » (3.2-b, 4.4-c, 4.4-d, 4.7-a bis, 5.3-d)                | Aligner la maquette sur le code, sauf 4.7-a bis : lire `.xlsx` (`calamine`) avec la V7.                                                                                                                   |

## 9. Tâches

- [x] **T0** Plan d'ensemble (ce document).
- [ ] **T1** V3 : `plan-v3.md`, lots A à D.
- [ ] **T2** V4-P : import Postman.
- [ ] **T3** V5 : `plan-v5.md`, lots A à D.
- [ ] **T4** V6 : `plan-v6.md`, lots A à D.
- [ ] **T5** V7 : `plan-v7.md`, lots A à E.
- [ ] **T6** V8 : `plan-v8.md`, lots A à C.
- [ ] **T7** V9 : `plan-v9.md`, lots selon Q9.
- [ ] **T8** Fin : `maquette-etat.yml` sans « à faire », maquette resynchronisée, captures réelles
      à jour.
