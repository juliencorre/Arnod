# Plan - Version 9 : assister et éprouver

**Version** 0.1 · **Date** 2026-12-09 · **Statut** En cours · **Base** V8 livrée (analyse d'impact
comprise)

Plan d'implémentation de la **V9** de la maquette : « Assister et éprouver : agent, note de qualité
des tests, tests de sécurité, tests de charge ». Il découle du plan d'ensemble
[`plan-maquette-complete.md`](plan-maquette-complete.md) (lots V9-A à V9-D, décisions Q7 et Q9) et
respecte [`CLAUDE.md`](../CLAUDE.md) et le design system (`docs/design-system/`).

Source : la feuille de route (0.1-a) n'avait pour la V9 que des fonctions sans écran. Les écrans
ont été dessinés pour ce plan : pages 4.10 « Agent », 4.11 « Note de qualité », 3.6 « Tests de
sécurité » et 5.4 « Tests de charge ».

## 1. Objectif

À la fin de ce plan, Arnod :

- **propose des tests** avec Claude depuis les opérations d'un contrat ou les critères d'une
  exigence ; l'utilisateur coche les propositions, rien n'est écrit avant « Créer » (4.10-a à c) ;
- **analyse un échec** d'un run : cause probable (défaut produit, de test, environnement), attendu
  et obtenu, historique, et l'action qui suit (anomalie, assertion corrigée) (4.10-d) ;
- garde la **clé de l'API** au coffre du poste, avec le modèle et l'effort (4.10-e) ;
- donne à chaque test une **note de qualité** de A à E, calculée sans l'exécuter, avec les points
  à reprendre et l'action qui corrige ; la vue d'un dossier montre les notes (4.11-a, b) ;
- lance des **contrôles de sécurité** de base tirés d'un contrat et montre les constats
  (3.6-a, b) ;
- joue un test **en charge** (utilisateurs virtuels, montée, durée) et le juge sur des seuils
  (5.4-a, b).

## 2. Maquettes

| Repère | Écran                                                             | Lot |
| ------ | ----------------------------------------------------------------- | --- |
| 4.10-a | Générer des tests depuis un contrat : opérations, données parties | A   |
| 4.10-b | Propositions de l'agent : cocher, aperçu, « Créer N tests »       | A   |
| 4.10-c | Depuis une exigence : propositions par critère                    | A   |
| 4.10-d | Analyse d'un échec dans le run                                    | A   |
| 4.10-e | Préférences › Agent : clé, modèle, effort                         | A   |
| 4.11-a | Note d'un test : points gagnés et à reprendre                     | B   |
| 4.11-b | Vue d'un dossier : notes et répartition                           | B   |
| 3.6-a  | Contrôles de sécurité proposés pour un contrat                    | C   |
| 3.6-b  | Constats de sécurité, échange, « Créer une anomalie »             | C   |
| 5.4-a  | Régler une charge sur un test                                     | D   |
| 5.4-b  | Résultat d'une charge : seuils, chiffres, courbes, étapes         | D   |

## 3. Modèle et règles

- **Agent** : appel de l'API Messages d'Anthropic depuis le cœur (`POST /v1/messages`, en-têtes
  `x-api-key` et `anthropic-version: 2026-10-21`), par `Network::raw` (proxy et autorités du
  poste). Modèle par défaut `claude-opus-5-5`, effort `high`, réponse en JSON contraint
  (`output_config.format` `json_schema`), repli serveur en cas de refus (`fallbacks: "default"`,
  bêta `server-side-fallback-2026-07-01`). L'adresse se remplace par `ARNOD_AGENT_URL` (tests et
  e2e : faux serveur). Préférences du poste dans `agent.json` (modèle, effort) ; clé au coffre
  (`arnod-agent:anthropic`), en mémoire pour la session sans coffre.
- **Propositions** : tests (nom, intention, critère couvert) faits d'étapes (méthode, chemin
  relatif à `{{baseUrl}}`, en-têtes, corps, assertions, extractions). Gardées en mémoire par le
  cœur jusqu'à « Créer » ou l'oubli de l'onglet ; créées dans un dossier du référentiel, comme un
  test écrit à la main.
- **Analyse** : catégorie (`product`, `test`, `environment`, reprise de R5 de la V8), confiance,
  explication, attendu et obtenu, suggestions typées (`anomaly`, `fixAssertion` avec l'assertion
  proposée, `rerun`).
- **Note de qualité** : barème fixe sur 100 points, six critères (code HTTP vérifié, corps
  vérifié, conformité au contrat, données passées d'une étape à l'autre, valeurs en dur, durée
  bornée) ; A ≥ 85, B ≥ 65, C ≥ 45, D ≥ 25, sinon E.
- **Sécurité** : contrôles fermés tirés d'un contrat : `noAuth`, `badToken`, `headers`,
  `injection`, `idor` ; chaque contrôle est une requête et une règle de lecture de la réponse.
- **Charge** : profil (utilisateurs virtuels, montée, durée, pause), seuils (`p95`, `errors`,
  `throughput`) ; mesures par seconde et par étape ; résultat gardé sur le poste
  (`projects/<id>/charge/`), jamais dans le projet.

| ID  | Règle                                                                                                                                                                                  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Rien ne part chez Claude sans une action explicite (« Générer », « Analyser ») ; la fenêtre dit ce qui part. Un secret, une variable locale ou une valeur masquée n'est jamais envoyé. |
| R2  | Une proposition de l'agent n'est écrite qu'à « Créer », validée contre le schéma OpenCollection ; une proposition invalide est signalée, jamais écrite.                                |
| R3  | Un refus du modèle, une réponse tronquée ou un JSON qui ne suit pas le schéma sont dits en clair ; rien n'est inventé.                                                                 |
| R4  | La note de qualité se calcule sur le fichier du test, sans l'exécuter ; chaque point perdu nomme l'action qui le reprend.                                                              |
| R5  | Un contrôle de sécurité ou une charge sur un environnement protégé demande confirmation ; les données créées par un contrôle sont supprimées quand le contrat le permet.               |
| R6  | Un constat de sécurité est une réponse lue, jamais une supposition : 2xx sans jeton, 500 ou reflet d'une injection, en-tête absent.                                                    |
| R7  | Une charge s'arrête à la fin de sa durée ou sur « Arrêter » ; les percentiles se calculent sur toutes les mesures, sans échantillonnage.                                               |

## 4. Cas d'usage

| ID  | Cas d'usage                 | Écrans         | Comportement attendu                                                                                      | Priorité |
| --- | --------------------------- | -------------- | --------------------------------------------------------------------------------------------------------- | -------- |
| AG1 | Générer depuis un contrat   | 4.10-a, 4.10-b | « Générer des tests… » de l'onglet du contrat ; opérations cochées ; propositions à cocher ; « Créer N ». | Must     |
| AG2 | Générer depuis une exigence | 4.10-c         | « Générer des tests » de la fiche ; une proposition par critère, créée avec « Couvre » rempli.            | Must     |
| AG3 | Analyser un échec           | 4.10-d         | « Analyser » sur une ligne en échec du run ; cause, preuves, « Créer une anomalie », assertion corrigée.  | Must     |
| AG4 | Clé et réglages             | 4.10-e         | Section « Agent » des préférences : clé au coffre, « Vérifier la clé », modèle, effort.                   | Must     |
| NQ1 | Note d'un test              | 4.11-a         | Pastille « B · 68 / 100 » dans l'onglet du test ; détail des points ; action de chaque point perdu.       | Must     |
| NQ2 | Notes d'un dossier          | 4.11-b         | Colonne « Qualité » de la vue d'un dossier, moyenne et répartition.                                       | Should   |
| SE1 | Préparer les contrôles      | 3.6-a          | « Sécurité » de l'onglet d'un contrat ; contrôles par nature, nombre par opération ; environnement.       | Must     |
| SE2 | Lire les constats           | 3.6-b          | Constats (✓ / ✕, gravité, détail), échange de chaque contrôle, « Créer une anomalie ».                    | Must     |
| CH1 | Régler et lancer une charge | 5.4-a          | « Charge… » du menu d'un test ; profil et seuils ; confirmation sur un environnement protégé.             | Must     |
| CH2 | Suivre et lire une charge   | 5.4-b          | Chiffres et courbes en direct, verdict des seuils, détail par étape, « Arrêter », export.                 | Must     |

## 5. Hors périmètre

- Agent conversationnel libre (chat) : l'agent répond à deux demandes fermées (générer, analyser).
- Outils d'attaque (fuzzing, balayage de ports, attaque par dictionnaire) : les contrôles restent
  ceux de 3.6, un par requête.
- Charge distribuée sur plusieurs postes, scénarios de charge mêlant plusieurs tests.

## 6. Architecture

- `core/src/agent/` : `client.rs` (requête Messages, en-têtes, refus, réponse tronquée), `prompt.rs`
  (pur : contexte envoyé, schémas JSON des réponses), `generate.rs` (pur : propositions → fichiers
  OpenCollection d'un test), `analyze.rs` (pur : contexte d'un échec, lecture de l'analyse),
  `prefs.rs` (`agent.json`). Faux serveur de test `agent/testserver.rs` ; e2e : `e2e/fakeClaude.ts`.
- `core/src/quality/` (pur) : note d'un test, points et actions (R4).
- `core/src/security/` : contrôles tirés d'un contrat (pur), exécution par l'établi.
- `core/src/load/` : moteur de charge (tâches tokio, mesures, percentiles), diffusion par
  `arnod://charge`.
- Commandes `agent_*`, `quality_*`, `security_*`, `load_*`. Interface : stores `agent`, `quality`,
  `security`, `load` ; contenus `agent`, `security`, `load` ; section « Agent » des préférences.

## 7. Tâches

- [x] **A** Agent : clé et réglages, génération depuis un contrat ou une exigence, analyse d'un
      échec ; 4.10-a à e.
- [ ] **B** Note de qualité : barème, note d'un test, vue d'un dossier ; 4.11-a, b.
- [ ] **C** Tests de sécurité : contrôles d'un contrat, constats, anomalie ; 3.6-a, b.
- [ ] **D** Tests de charge : profil, seuils, moteur, suivi en direct, export ; 5.4-a, b.

## 8. Décisions

| ID  | Question                                         | Recommandation appliquée                                                                                             |
| --- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Q1  | Modèle et clé (Q7 d'ensemble)                    | API Claude avec la clé de l'utilisateur, au coffre ; Claude Opus 5.5 par défaut, modifiable dans les préférences.    |
| Q2  | Sécurité et charge (Q9)                          | Écrans dessinés (3.6, 5.4) : les deux entrent dans la V9, sécurité limitée aux contrôles de base.                    |
| Q3  | Où vit une proposition ?                         | En mémoire dans le cœur jusqu'à « Créer » : rien sur disque tant que l'utilisateur n'a pas choisi.                   |
| Q4  | Où garder un résultat de charge ou de sécurité ? | Sur le poste (`projects/<id>/charge/`, `projects/<id>/securite/`), 20 derniers : ce sont des mesures, pas des tests. |
