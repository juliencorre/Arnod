# Plan - Import Postman (V4-P)

Référence d'ensemble : `docs/plan-maquette-complete.md` (lot V4-P, tâche T2). Écran 2.3-d de la
maquette (« Rapport d'import Postman »). Base : l'import Bruno (`docs/plan-mvp-c-import-bruno.md`)
et les scripts exécutés dans QuickJS (`docs/plan-v4.md`, lot C, R9, R10).

## 1. Objectif

Reprendre une collection Postman (format 2.1 ou 2.0, fichier `.json`) et ses environnements par le
même « Importer… » que Bruno : dossiers, requêtes, authentification, corps, variables de la
collection et environnements, sans rien perdre ni rien inventer. Les tests Postman simples
deviennent des assertions et des extractions sans code ; les autres scripts s'exécutent tels quels
(`pm` émulé comme `bru`), marqués « à vérifier » dans le rapport jusqu'à ce qu'on les marque vérifiés.

## 2. Maquettes

- 2.3-d : rapport d'import Postman : comptes (dossiers, tests, assertions sans code, extractions,
  environnements complétés, secrets en variables locales), « À vérifier · N » (scripts et
  pré-requêtes), exemples convertis sans code, « Avant · Postman » et le script tel qu'il s'exécute,
  « Marquer comme vérifié ».
- 2.3-b : fenêtre « Importer » (environnements, secrets), reprise sans changement.

## 3. Modèle et règles

| ID  | Règle                                                                                                                                                                                                                                                                                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Un fichier `.json` dont `info.schema` cite `schema.getpostman.com` et `v2.0` ou `v2.1` est une collection Postman ; les fichiers `*.postman_environment.json` du même dossier sont ses environnements. Rien n'est écrit.                                                                                                                                    |
| R2  | Un dossier Postman reste un dossier, dans le même ordre (`seq`) ; une requête devient un fichier OpenCollection validé contre le schéma ; un élément invalide est signalé, jamais inventé.                                                                                                                                                                  |
| R3  | Authentification : `noauth`, `basic`, `bearer`, `apikey`, `oauth2` (identifiants client), `ntlm` repris ; les autres gardées en `type` d'OpenCollection et signalées « à vérifier ». Celle de la collection va à la racine (ou au `folder.yml` du dossier d'import), celle d'un dossier dans son `folder.yml`.                                              |
| R4  | Corps : `raw` (JSON, XML, texte selon `options.raw.language`), `urlencoded`, `formdata` (texte et fichier), `graphql`, `file` ; un fichier cité garde son chemin et est signalé à fournir.                                                                                                                                                                  |
| R5  | Lignes de test reconnues, converties sans code : `pm.response.to.have.status(N)`, `pm.expect(pm.response.code).to.eql(N)`, `pm.expect(<json>.chemin).to.eql(valeur)` (et `equal`), `pm.environment.set` / `pm.collectionVariables.set` / `pm.variables.set("nom", <json>.chemin)` ; un `pm.test` dont toutes les lignes sont reconnues disparaît du script. |
| R6  | Le reste du script est gardé dans `runtime.scripts` (requête, dossier, collection) et exécuté à chaque envoi : `pm` (variables, request, response, test, expect), `postman.setEnvironmentVariable`, `tests[…]` hérité. `pm.sendRequest` échoue avec un message clair.                                                                                       |
| R7  | Variables de la collection : `request.variables` de la racine ; `{{$guid}}`, `{{$timestamp}}`, `{{$randomInt}}`… gardées (valeurs dynamiques, mêmes noms qu'en Bruno).                                                                                                                                                                                      |
| R8  | Environnements : valeurs `secret` ou dont le nom ressemble à un secret → variables locales au coffre (option de la fenêtre « Importer »), comme pour Bruno.                                                                                                                                                                                                 |
| R9  | Rapport : `format: postman`, chaque élément cite l'élément Postman d'origine (« Commandes / Créer une commande ») et l'événement (`prerequest`, `test`) ; « Marquer comme vérifié » garde le script et retire le repère.                                                                                                                                    |

## 4. Cas d'usage

| ID  | Cas d'usage                   | Comportement attendu                                                                         | Priorité |
| --- | ----------------------------- | -------------------------------------------------------------------------------------------- | -------- |
| PM1 | Reconnaître                   | « Importer… » sur une collection Postman : nom, comptes, environnements trouvés à côté (R1). | Must     |
| PM2 | Dossiers et requêtes          | Arborescence, méthodes, adresses, paramètres, en-têtes, corps, descriptions (R2, R4).        | Must     |
| PM3 | Authentification et variables | R3, R7.                                                                                      | Must     |
| PM4 | Tests sans code               | R5 : assertions et extractions, exemples du rapport.                                         | Must     |
| PM5 | Scripts exécutés              | R6 : `pm` émulé dans QuickJS, `pm.test` devient une assertion du résultat.                   | Must     |
| PM6 | Environnements et secrets     | R8 ; fenêtre « Importer » inchangée.                                                         | Must     |
| PM7 | Rapport 2.3-d                 | R9 : « À vérifier · N », « Avant · Postman », « Marquer comme vérifié ».                     | Should   |

## 5. Hors périmètre

- Collections Postman 1.0, exports « dump » de l'espace de travail, globals.
- Conversion du texte d'un script en étapes script d'un test : le script reste dans son fichier
  et s'exécute à chaque envoi (même choix que pour Bruno, écart 2.3-b de `maquette-etat.yml`).
- `pm.sendRequest`, `pm.visualizer`, `pm.execution.setNextRequest` (sans effet).

## 6. Architecture

- `src-tauri/core/src/postman/` (pur) : `mod.rs` (lecture du JSON, `convert` vers le même
  `bruno::convert::Converted` que Bruno), `tests_code.rs` (reconnaissance des lignes de test, R5),
  `tests.rs`. Pas de dépendance ajoutée.
- `import.rs` : `SourceFormat::Postman`, `detect` sur un `.json`, `run` comme pour Bruno.
- `script/postman.js` : `pm` sur les mêmes données que `bru` (chargé après `bruno.js`).
- `import_script` gagne le choix `verified` (statut `verified` : script gardé, repère retiré).
- Interface : `ImportReportTab` lit le format (« Avant · Postman », « Marquer comme vérifié »).

## 7. Impacts sur l'existant

- `ImportFormat`, `ImportItemStatus` et `ScriptChoice` gagnent une valeur (miroirs TS).
- Le texte d'erreur d'un format inconnu cite Postman.

## 8. Plan de tâches pour Claude Code

- [x] **P1** Lecture et conversion d'une collection 2.1 (R1 à R4, R7, R8) ; tests sur une
      collection d'exemple `postman/fixtures/boutique.postman_collection.json`.
- [x] **P2** Tests sans code (R5) et `pm` émulé (R6) ; tests QuickJS.
- [x] **P3** Import de bout en bout (`import.rs`), rapport, « Marquer comme vérifié » (R9).
- [x] **P4** Interface du rapport (2.3-d), Vitest, aperçu Playwright, e2e.

## 9. Critères d'acceptation

- `cargo test` : PM1 à PM7 sur la collection d'exemple ; chaque fichier écrit valide pour le schéma.
- Vitest et aperçu 2.3-d en clair et en sombre ; `npm run check` vert.

## 10. Risques

- Scripts Postman très variés : la reconnaissance reste prudente (R5), tout le reste s'exécute
  tel quel et reste « à vérifier ».

## 11. Décisions

| ID  | Question                     | Décision                                                                                      |
| --- | ---------------------------- | --------------------------------------------------------------------------------------------- |
| Q1  | Script converti ou exécuté ? | Exécuté tel quel avec `pm` émulé, comme les scripts Bruno (choix de Claude, sans validation). |
