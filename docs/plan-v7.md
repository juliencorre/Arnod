# Plan - Version 7 : organiser la recette

**Version** 0.1 · **Date** 2026-12-09 · **Statut** En cours · **Base** V6 livrée (SSH compris)

Plan d'implémentation de la **V7** de la maquette : « Organiser la recette : produits, versions,
exigences, campagnes, anomalies ». Il découle du plan d'ensemble
[`plan-maquette-complete.md`](plan-maquette-complete.md) (lots V7-A à V7-E, décisions Q6 et Q8)
et respecte [`CLAUDE.md`](../CLAUDE.md) et le design system (`docs/design-system/`).

Source : maquette, pages 6.1 « Produits et versions », 6.2 « Exigences », 6.3 « Campagnes »,
4.6 « Étapes manuelles », 6.4 « Anomalies », et les écrans 4.9-c, 5.3-b, 0.4-b.

## 1. Objectif

À la fin de ce plan, Arnod :

- connaît les **produits** d'un projet et leurs **versions métier** ordonnées (numéro ou libellé,
  état prévue / en cours / livrée, échéance, contrats) ; une version dit ce qui s'y applique
  (6.1-a à c) ;
- tient un **référentiel d'exigences** par produit, dans des dossiers sans limite de profondeur,
  avec critères d'acceptation, cycle de vie (version de création, fin, remplaçante), liens aux
  tests entiers ou critère par critère et **couverture** d'une version (6.2-a à d) ;
- mène la **validation d'une version** par des **campagnes** lancées sur l'environnement du
  projet, exécutions numérotées par environnement, compte rendu, plans de test (6.3-0 à f, 4.9-c),
  y compris par `arnod run --campagne` ;
- joue des **étapes manuelles** : une personne agit, compare au résultat attendu et répond
  Réussi, Échec ou Bloqué, dans l'application comme dans le terminal (4.6-a à c, 5.3-b) ;
- suit des **anomalies** créées depuis un test en échec, rangées par produit, version et
  environnement, clôturées par un rejeu, reliées à GitHub, GitLab ou Jira (6.4-a à f, 0.4-b).

## 2. Maquettes

| Repère               | Écran                                                          | Lot |
| -------------------- | -------------------------------------------------------------- | --- |
| 6.1-a                | Un produit : versions métier ordonnées                         | A   |
| 6.1-b                | Une version : position, contrats, ce qui s'applique            | A   |
| 6.1-c                | Nouvelle version : numéro ou libellé, place dans la liste      | A   |
| 6.2-a, a bis, a ter  | Référentiel d'exigences, dossier ouvert, nouvelle exigence     | B   |
| 6.2-b à b quinquies  | Une exigence, menu ⋯, modifier, supprimer, test depuis C4      | B   |
| 6.2-c                | « Couvre » dans un test                                        | B   |
| 6.2-d                | Couverture d'une version                                       | B   |
| 6.3-0 à 6.3-f, 4.9-c | Validation, campagnes, exécutions, compte rendu, plan de test  | C   |
| 4.6-a à c, 5.3-b     | Étape manuelle : écrire, répondre, dans une campagne, terminal | D   |
| 6.4-a à f, 0.4-b     | Anomalies : créer, suivre, clôturer, outil du fabricant        | E   |

## 3. Modèle et règles

Tout ce que l'équipe partage vit dans le dossier `recette/` du projet (Q8 du plan d'ensemble),
réservé comme `contracts/` : absent de l'arborescence des tests, refusé comme nom de dossier
racine, voyageant par la synchronisation Git. Chaque fichier est un YAML propre à Arnod (le
schéma OpenCollection ne décrit pas la recette) ; aucun champ n'est ajouté aux requêtes.

- **Produits** : `recette/produits.yml` : liste ordonnée de produits (identifiant, nom), chacun
  avec ses versions métier **dans l'ordre de la liste** (identifiant stable, numéro ou libellé,
  libellé facultatif, état `prevue` / `en-cours` / `livree`, échéance, date de livraison et de
  validation, contrats `fichier: version`). L'ordre fait foi : une version se place où l'on veut.
- **Exigences** : `recette/exigences/<dossiers…>/<ID>.yml` (identifiant `EX-XXX-NNN`, intitulé,
  description, produit, type, criticité, critères `C1…` dont les identifiants ne sont jamais
  réutilisés, version de création obligatoire, version de fin, remplace, source, endpoints).
  Les dossiers sont des répertoires ; les renommer ou déplacer ne change pas les identifiants.
- **Lien test ↔ exigence** : une étiquette du test, `exig:<ID>` ou `exig:<ID>#C4`, dans
  `info.tags` de la requête ou du `folder.yml` du test (comme `contract:`, jamais montrée parmi
  les étiquettes). Les étiquettes suivent déjà copies, déplacements et renommages.
- **Version métier d'un test** : l'étiquette `version:<id>` (sans elle : la première version du
  produit). Les versions d'un même test sont des copies sœurs nommées `Nom` et `Nom (v3)` ; pour
  une version V, Arnod retient la plus récente ≤ V dans l'ordre de la liste.
- **Campagnes** : `recette/validations/<produit>-<version>/<campagne>.yml` (tests choisis par
  chemin ou par étiquettes, exclusions par environnement) ; les exécutions numérotées par
  environnement (`E1`, `E2`…) vont dans `recette/validations/…/executions/` à l'envoi, le reste
  sur le poste (R6 du plan d'ensemble). Plans de test : `recette/plans/<nom>.yml`.
- **Étape manuelle** : une étape `manual` du schéma (`StepKind::Manual` : action, résultat
  attendu avec `{{…}}`), écrite dans `extensions.arnod.tests` comme les autres étapes.
- **Anomalies** : `recette/anomalies/<produit>/<version>/<environnement>/ANO-NNNN.yml` (contexte
  de l'exécution, attendu / obtenu, historique daté et signé, résolution) ; pièces jointes
  compressées à côté (`ANO-NNNN/`).

| ID  | Règle                                                                                                                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Le cœur lit, valide et écrit tout fichier de `recette/` ; un fichier illisible est signalé et jamais réécrit (comme une requête).                                                  |
| R2  | L'ordre des versions est celui de la liste ; « antérieure ou égale » se lit sur cette liste, jamais sur le texte du numéro.                                                        |
| R3  | Une exigence est en vigueur dans une version V si elle est créée en V ou avant, et sans fin avant V.                                                                               |
| R4  | Une exigence couverte ou validée ne se supprime pas sans proposer de la terminer ; une exigence dont la règle change prend fin et une remplaçante est créée à la version suivante. |
| R5  | Un identifiant (exigence, critère, anomalie) n'est jamais réutilisé ; un numéro d'anomalie ou d'exécution devient définitif à l'envoi (synchronisation).                           |
| R6  | Ce qui est propre au poste (exécution en cours, réponse en attente d'une étape manuelle, jetons des outils) reste dans le dossier de données.                                      |
| R7  | Une anomalie se clôture par un rejeu réussi dans le même environnement ; un rejeu en échec la renvoie en correction.                                                               |
| R8  | Un jeton d'outil (GitHub, GitLab, Jira) va au coffre, jamais dans le projet ; un appel aux outils passe par le réseau du poste.                                                    |

## 4. Cas d'usage

| ID  | Cas d'usage                      | Écrans             | Comportement attendu                                                                                | Priorité |
| --- | -------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------- | -------- |
| PV1 | Créer un produit                 | 6.1-a              | « + » sur la section « Produits et versions » : nom ; le produit s'ouvre.                           | Must     |
| PV2 | Ajouter et ordonner des versions | 6.1-a, 6.1-c       | « + Version » : numéro ou libellé, position, échéance, contrats repris ; ⋮⋮ (glisser, ↑ ↓).         | Must     |
| PV3 | Voir une version                 | 6.1-b              | Position, échéance, contrats, état (« Marquer livrée ») ; exigences en vigueur, test retenu.        | Must     |
| EX1 | Gérer les exigences              | 6.2-a à a ter      | Liste filtrée, dossiers sans limite, nouvelle exigence (identifiant proposé, critères).             | Must     |
| EX2 | Une exigence                     | 6.2-b à b quater   | Critères et leurs tests, cycle de vie, modifier (correction ou fin et remplaçante), supprimer.      | Must     |
| EX3 | Lier un test                     | 6.2-b quinquies, c | Créer un test depuis l'exigence ou un critère ; « Couvre » dans le test, « + Exigence ».            | Must     |
| EX4 | Couverture                       | 6.2-d              | Pour une version : couvertes, validées, en échec, sans test ; par type ; matrice par environnement. | Must     |
| CP1 | Valider une version              | 6.3-0, 6.3-a       | Produit et version ; campagnes et leurs résultats par environnement.                                | Must     |
| CP2 | Campagne et exécutions           | 6.3-b, c, f        | Nom et tests ; « Lancer sur … » : exécution En, comparée à la précédente.                           | Must     |
| CP3 | Compte rendu, plan de test       | 6.3-d, e, 4.9-c    | Compte rendu généré ; plan de test réutilisable par étiquettes.                                     | Should   |
| MA1 | Étape manuelle                   | 4.6-a à c, 5.3-b   | Action, attendu, verdict ; le test attend, les autres continuent ; le terminal la demande aussi.    | Must     |
| AN1 | Créer une anomalie               | 6.4-a, a bis       | Depuis un test en échec, préremplie ; « Ajouter à ANO-… » si une est ouverte.                       | Must     |
| AN2 | Suivre et clôturer               | 6.4-b à e          | Par produit, version, environnement ; statuts datés ; clôture par rejeu.                            | Must     |
| AN3 | Outil du fabricant               | 6.4-f, 0.4-b       | GitHub, GitLab ou Jira : ticket créé en même temps, statuts et commentaires repris.                 | Should   |

## 5. Hors périmètre

- Import d'exigences depuis un tableur `.xlsx` : seul le CSV est lu dans ce plan (Q10 du plan
  d'ensemble prévoit `calamine` avec la V7 : lot B si la taille de l'installeur le permet).
- Signature électronique d'un compte rendu (V8, Q6).

## 6. Architecture

- `core/src/recette/` : `products.rs` (produits et versions, ordre, ce qui s'applique),
  `requirements.rs` (exigences, dossiers, cycle de vie, couverture), `campaigns.rs`,
  `anomalies.rs` ; un fichier par entité, purs sauf la lecture et l'écriture (`store.rs`), testés
  règle par règle. Commandes `recette_*` dans `src-tauri/src/commands/recette.rs`, qui émettent
  `arnod://projet` en portée `recette`.
- Interface : sections de la barre latérale (« Produits et versions », « Exigences »,
  « Campagnes », « Anomalies », 1.2-h, dépliables, proposées par « Plus »), contenus
  `product`, `requirement`, `validation`, `anomaly` ; stores `recette` et `anomalies`.
- Étape manuelle : `flow::engine` attend la réponse par un `Runner::manual` (canal par
  exécution) ; `arnod run` la demande au terminal.

## 7. Tâches

- [x] **A1** Produits et versions : `recette/produits.yml`, CRUD, ordre, état ; 6.1-a à c ;
      version métier d'un test (étiquette `version:`) et test retenu pour une version.
- [x] **B1** Exigences : fichiers, dossiers, CRUD, cycle de vie ; 6.2-a à b quater (PR #146).
      Écarts reportés à B2 : import CSV, onglet « Couverture », « Créer un test », « + Test »,
      « Lier un test », étiquettes `exig:` posées sur une requête (B1 ne lit que celles du
      `folder.yml` d'un test). Un dossier d'exigences est un répertoire dont le nom est le libellé.
- [x] **B2** Liens et couverture : étiquettes `exig:`, « Couvre », test créé depuis un critère,
      couverture d'une version ; 6.2-b quinquies, 6.2-c, 6.2-d (PR #147). Import CSV (6.2-a).
      Écarts : les liens vivent sur le test seulement (une étape montre ceux de son test) ;
      exigences « validées » et matrice par environnement reportées au lot C1.
- [x] **C1** Validations et campagnes, exécutions par environnement, compte rendu, plans de test ;
      6.3-0 à f, 4.9-c ; `arnod run --campagne` (PR #148). Écarts : « Exporter le suivi » et
      l'export PDF restent à faire (Markdown seulement) ; `arnod run --campagne` est en lecture
      seule et n'enregistre pas l'exécution (R5 de la V2) ; « Non validée » quand aucun test ne
      réussit.
- [x] **D1** Étapes manuelles ; 4.6-a à c, 5.3-b.
- [x] **E1** Anomalies : créer, suivre, clôturer par rejeu ; 6.4-a à e.
- [x] **E2** Outil du fabricant (GitHub, GitLab, Jira) ; 6.4-f, 0.4-b (PR #151).

## 8. Décisions

| ID  | Question                              | Recommandation appliquée                                                                                                     |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Où ranger la recette ?                | `recette/` du projet (Q8 du plan d'ensemble) ; la maquette écrit `exigences/…` à la racine : écart à reporter à la maquette. |
| Q2  | Comment lier un test à une exigence ? | Une étiquette `exig:<ID>[#Cn]` du test : conforme à OpenCollection, suit déjà copies et renommages, lue par la recherche.    |
| Q3  | Versions d'un test                    | Copies sœurs `Nom` et `Nom (v3)` portant `version:<id>` ; pas de branche ni d'historique propre au test.                     |
| Q4  | Produits sans projet dédié ?          | Les produits sont ceux d'un projet ; un produit partagé par plusieurs projets se déclare dans chacun.                        |
