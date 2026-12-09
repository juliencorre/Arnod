# Plan - Version 8 : décider de la mise en production

**Version** 0.1 · **Date** 2026-12-09 · **Statut** En cours · **Base** V7 livrée (outil du
fabricant compris)

Plan d'implémentation de la **V8** de la maquette : « Décider de la mise en production : critères
de sortie et PV de recette, tableau de bord, analyse d'impact ». Il découle du plan d'ensemble
[`plan-maquette-complete.md`](plan-maquette-complete.md) (lots V8-A à V8-C) et respecte
[`CLAUDE.md`](../CLAUDE.md) et le design system (`docs/design-system/`).

Source : maquette, pages 6.5 « Critères de sortie et PV », 6.7 « Tableau de bord », 6.6 « Impact
des changements » et l'écran 0.4-c (tableau de bord en thème sombre).

## 1. Objectif

À la fin de ce plan, Arnod :

- tient des **critères de sortie** réglés sur le projet (réussite, anomalies ouvertes par
  gravité, exigences critiques sans test, tests exécutés), repris et ajustables par chaque
  validation, calculés sur l'**environnement de décision** (6.5-a, b) ;
- fait **prononcer une décision** (validée, avec réserves, refusée) dont les écarts deviennent des
  réserves, produit le **PV de recette en PDF**, puis rattache le PV signé hors d'Arnod ; les
  réserves suivent leurs anomalies (6.5-c à e) ;
- montre un **tableau de bord** à trois niveaux, à la manière d'Allure : les produits, un produit
  par version, une version (statut, tendance, catégories d'échec, exigences, instables, critères,
  contexte, anomalies) et ses échecs ; exporté en HTML autonome ou en PDF (6.7-a, b, d, 6.5-b bis,
  0.4-c) ;
- marque **« à revoir »** les tests d'une exigence modifiée ou d'un endpoint changé dans une
  nouvelle version d'un contrat, avec la raison, jusqu'à « Toujours valable » ou une modification
  du test (6.6-a à e).

## 2. Maquettes

| Repère    | Écran                                                                | Lot |
| --------- | -------------------------------------------------------------------- | --- |
| 6.5-a     | Réglages du projet → Critères de sortie, environnement de décision   | A   |
| 6.5-b     | Validation : critères calculés sur la dernière exécution, ajustement | A   |
| 6.5-c     | Prononcer la décision : réserves reprises des critères               | A   |
| 6.5-d     | Le PV produit : PDF rangé dans le projet, à signer hors d'Arnod      | A   |
| 6.5-e     | Après le rattachement : décision, PV signé, réserves suivies         | A   |
| 6.7-a     | Tableau de bord des produits                                         | B   |
| 6.7-b     | Un produit par version                                               | B   |
| 6.5-b bis | Une version (Allure) avec l'encadré « Critères de sortie »           | B   |
| 6.7-d     | Échecs d'une version : catégories, historique, détail                | B   |
| 0.4-c     | Le tableau de bord en thème sombre                                   | B   |
| 6.6-a     | Exigence modifiée : ce qui a changé, ses tests à revoir              | C   |
| 6.6-b     | Un test à revoir : la raison, « Toujours valable », repère ⟲         | C   |
| 6.6-c     | Nouvelle version d'un contrat comparée à la précédente               | C   |
| 6.6-d     | Couverture : numéro de l'anomalie ouverte dans la matrice            | C   |
| 6.6-e     | Référentiel → « À revoir » : tests regroupés par cause               | C   |

## 3. Modèle et règles

Tout reste dans `recette/` du projet (Q8 du plan d'ensemble, R1 de la V7) :

- **Critères du projet** : `recette/criteres.yml` : liste ordonnée de critères (nature, seuil) et
  environnement de décision proposé. Natures fermées : `reussite` (au moins N %), `bloquantes`,
  `majeures`, `mineures` (anomalies ouvertes, au plus N), `critiquesSansTest` (au plus N),
  `executes` (au moins N % des tests prévus). Sans fichier : les cinq premiers critères de 6.5-a
  (95 %, 0, 0, 0, 100 %).
- **Validation** : `validation.yml` gagne l'environnement de décision, les critères ajustés pour
  elle (`criteres`, chacun marqué « ajusté ») et ses **décisions** numérotées (décision, réserves,
  commentaire, critères tels qu'ils ont été calculés, auteur, date, PV produit, PV signé).
- **PV** : `recette/validations/<version>/pv/PV-<PRODUIT>-<VERSION>-NN.pdf`, le PV signé rattaché
  à côté (`…-signe.pdf`). Une nouvelle décision produit un nouveau PV, les précédents restent.
- **Catégories d'échec** : chaque test en échec d'une exécution porte sa catégorie (défaut
  produit, défaut de test, environnement), tirée de la façon dont il a échoué ; une catégorie se
  change à la main dans l'exécution.
- **À revoir** : `recette/a-revoir.yml` : les causes (exigence modifiée ou contrat comparé) et les
  tests qu'elles marquent, avec la raison ; « Toujours valable » retire un test d'une cause.

| ID  | Règle                                                                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Les critères se calculent sur la dernière exécution terminée de l'environnement de décision (toutes campagnes) et sur les anomalies ouvertes de la version sur cet environnement.                                               |
| R2  | Un critère non atteint retire « Validée » des décisions possibles ; il devient une réserve proposée, comme chaque anomalie bloquante ou majeure ouverte.                                                                        |
| R3  | Un PV produit n'est jamais réécrit ; une nouvelle décision en produit un autre. Une décision « validée » ou « avec réserves » ne vaut qu'avec son PV signé rattaché.                                                            |
| R4  | Le PDF est écrit à la main (texte, filets, polices standard en WinAnsi), sans crate ni ressource distante ; le HTML exporté est autonome, sans script.                                                                          |
| R5  | Catégorie d'un échec : une assertion fausse est un défaut produit ; une erreur du test (variable absente, script, étape à configurer) un défaut de test ; un échec réseau (délai, connexion refusée, TLS, DNS) l'environnement. |
| R6  | Un test est instable s'il change de résultat sur les exécutions d'une campagne sur l'environnement ; récurrent s'il échoue à chacune.                                                                                           |
| R7  | Un test marqué à revoir continue de s'exécuter ; le repère se lève par « Toujours valable » ou par une modification du test enregistrée dans Arnod.                                                                             |
| R8  | Deux versions d'un contrat se comparent opération par opération : ajoutée, retirée, modifiée ; un changement est cassant s'il retire un endpoint, un champ, une valeur permise, ou rend un champ obligatoire.                   |

## 4. Cas d'usage

| ID  | Cas d'usage                   | Écrans       | Comportement attendu                                                                                             | Priorité |
| --- | ----------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------- | -------- |
| CS1 | Régler les critères du projet | 6.5-a        | Onglet « Critères de sortie » des réglages : seuils, « + Critère », environnement de décision ; enregistré seul. | Must     |
| CS2 | Critères d'une validation     | 6.5-b        | Encadré calculé sur l'environnement choisi ; « Ajuster pour cette validation » ; « ajusté pour v3 ».             | Must     |
| CS3 | Prononcer la décision         | 6.5-c        | « Validée » indisponible si un critère manque ; réserves reprises, « + Ajouter une réserve », commentaire.       | Must     |
| CS4 | PV de recette                 | 6.5-d        | PDF rangé dans le projet ; aperçu dans Arnod ; enregistrer sous, ouvrir dans le lecteur PDF.                     | Must     |
| CS5 | Rattacher le PV signé         | 6.5-e        | Fichier choisi copié à côté ; la validation passe à la décision ; réserves avec le statut de l'anomalie.         | Must     |
| TB1 | Tableau de bord des produits  | 6.7-a        | « Tableau de bord » en tête des sections ; chaque produit, ses versions, activité récente.                       | Must     |
| TB2 | Un produit                    | 6.7-b        | Réussite, couverture, défauts par version ; état de chaque version sur la chaîne d'environnements.               | Must     |
| TB3 | Une version                   | 6.5-b bis    | Statut, tendance, catégories, exigences, instables, critères, contexte, anomalies ouvertes.                      | Must     |
| TB4 | Échecs                        | 6.7-d        | Liste filtrée par catégorie, historique E1 → En, détail, « Changer la catégorie », liens.                        | Should   |
| TB5 | Exporter                      | 6.7-a à d    | HTML autonome ou PDF du niveau affiché, par le sélecteur du système.                                             | Should   |
| IM1 | Exigence modifiée             | 6.6-a, 6.6-e | Une modification (pas une correction de forme) marque ses tests à revoir, avec ce qui a changé.                  | Must     |
| IM2 | Contrat modifié               | 6.6-c, 6.6-e | Une nouvelle version comparée à la précédente ; les tests des endpoints changés sont à revoir.                   | Must     |
| IM3 | Lever le repère               | 6.6-b, 6.6-e | « Toujours valable » (un test ou la sélection) ; une modification enregistrée du test le lève aussi.             | Must     |
| IM4 | Anomalies dans la couverture  | 6.6-a, 6.6-d | L'anomalie ouverte d'un test lié s'affiche sur l'exigence et dans la matrice de couverture.                      | Should   |

## 5. Hors périmètre

- Signature électronique dans Arnod : le PV se signe dehors (papier ou outil de signature), puis
  se rattache (6.5 « PV de recette »).
- Règles de catégorie modifiables (« Règles de catégorie… ») : les règles R5 sont fixes dans cette
  version ; seule la catégorie d'un échec se change à la main (écart reporté à la maquette).
- Tests « plus lents » du tableau de bord (retiré de la maquette avec l’ancien écran c de la page 6.7).

## 6. Architecture

- `core/src/recette/criteria.rs` (pur) : critères, calcul (R1), décisions possibles et réserves
  proposées (R2) ; `decision.rs` : décisions de `validation.yml`, PV produit et signé (R3).
- `core/src/report/pdf.rs` (pur) : petit écrivain PDF 1.4 (pages A4, Helvetica et Helvetica-Bold,
  WinAnsi, texte, filets, rectangles, coupure de page) ; `report/pv.rs` en écrit le PV.
- `core/src/recette/dashboard.rs` (pur sauf la lecture) : vues des trois niveaux et des échecs,
  catégories (R5), instables (R6), exports HTML et PDF.
- `core/src/recette/review.rs` : `recette/a-revoir.yml`, marquage depuis une exigence (diff des
  champs) ou un contrat (`contract/compare.rs`, pur, R8), levée du repère (R7).
- Commandes `recette_criteria*`, `recette_decision*`, `recette_dashboard*`, `recette_review*` ;
  elles émettent `arnod://projet` en portée `recette`. Sélecteurs natifs appelés depuis Rust.
- Interface : onglet « Critères de sortie » des réglages du projet, encadré des critères et
  décision dans `ValidationTab`, contenu `pv` (aperçu du PV), contenu `dashboard` (trois niveaux et
  échecs), entrée « Tableau de bord » en tête des sections du projet, contenu `review`
  (« À revoir »), repère ⟲ dans `TreeRow` et bandeau dans l'éditeur.

## 7. Tâches

- [x] **A** Critères de sortie et PV : `criteres.yml`, critères d'une validation, décision,
      PV PDF, PV signé ; 6.5-a, b, c, d, e.
- [x] **B** Tableau de bord : catégories d'échec dans les exécutions, trois niveaux, échecs,
      exports HTML et PDF ; 6.7-a, b, d, 6.5-b bis, 0.4-c.
- [ ] **C** Analyse d'impact : `a-revoir.yml`, exigence modifiée, contrat comparé, « Toujours
      valable », anomalies dans la couverture ; 6.6-a à e.

## 8. Décisions

| ID  | Question                                 | Recommandation appliquée                                                                                                                                     |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Q1  | 6.5-b bis : lot A ou B ?                 | Lot B : c'est le tableau de bord d'une version (l’ancien écran c de la page 6.7, retiré, en était le doublon) ; le lot A livre l'encadré dans la validation. |
| Q2  | Comment produire le PDF ?                | Écrit à la main (R4), comme les trames WebSocket : quelques centaines de lignes, aucune crate, installeur inchangé.                                          |
| Q3  | Comment montrer le PV dans Arnod ?       | La CSP ne permet pas d'afficher un PDF : l'onglet du PV le rend en HTML depuis la même décision ; « Ouvrir dans le lecteur PDF » ouvre le fichier.           |
| Q4  | Que change une décision sur la version ? | Le PV signé d'une décision « validée » ou « avec réserves » pose la date de validation de la version ; « refusée » ne change rien.                           |
| Q5  | Où lire les catégories d'échec ?         | Dans l'exécution : `record_execution` garde, par test en échec, sa catégorie et la première cause (assertion, erreur, réseau).                               |
| Q6  | Quand comparer un contrat ?              | À l'enregistrement d'un contrat dans Arnod dont `info.version` change (édition, remplacement) : l'ancien texte est comparé au nouveau.                       |
