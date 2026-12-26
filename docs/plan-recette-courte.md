# Plan - Recette courte

**Version** 1.0 · **Date** 2026-12-24 · **Statut** Livré · **Base** version 0.1.0

Septième lot de la refonte de l'ergonomie (liste des huit lots dans
[`plan-creer-en-glissant.md`](plan-creer-en-glissant.md)). Il donne aux pages de la recette la forme
des pages requête, test et contrat : une barre, une liste, un détail
([`plan-contrat-une-page.md`](plan-contrat-une-page.md), [`plan-meme-barre.md`](plan-meme-barre.md)).
Il respecte les règles de [`CLAUDE.md`](../CLAUDE.md).

Source : analyse du 22 décembre 2026. Une première campagne demande cinq écrans : le produit, sa
version, la validation, la campagne, puis ses tests un par un. Sa page dit quels tests échouent, sans
dire pourquoi. Une exigence ou une anomalie se lit dans un autre onglet que sa liste.

## 1. Objectif

À la fin de ce plan :

- une campagne se crée et se lance depuis une seule fenêtre, même dans un projet qui n'a encore ni
  produit ni version ;
- la page d'une campagne dit pourquoi un test échoue, à côté de la liste des tests, pendant
  l'exécution comme après ;
- une exigence et une anomalie se lisent et se traitent à côté de leur liste ;
- les critères d'une liste sont dans un seul « Filtrer ▾ ».

| Parcours (rejoués avant et après)                             | Avant                                                               | Après                                       |
| ------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------- |
| Première campagne d'un projet de sept tests, sans produit     | 19 clics (12, puis un par test), 3 saisies, 2 touches ; cinq écrans | 2 clics, 2 saisies, 2 touches ; une fenêtre |
| Campagne suivante, sur les dix tests du projet                | 14 clics, 1 saisie                                                  | 2 clics                                     |
| Savoir pourquoi un test échoue, depuis la page de la campagne | 3 clics, 3 changements de page, par le tableau de bord              | aucun geste pour le premier, 1 clic ensuite |
| Lire trois exigences à la suite                               | 5 clics, 5 changements de page                                      | 3 clics, sans changer de page               |
| Rejouer le test de la première anomalie de la liste           | 2 clics, 1 changement de page                                       | 1 clic                                      |
| Répondre à l'étape manuelle d'une campagne                    | 2 clics, une fenêtre                                                | 1 clic, dans la page                        |

Une saisie est un texte tapé d'un coup ; une touche, un raccourci, Tab ou Entrée. La première campagne
part de l'accueil du projet : « ⋯ », « Nouvelle campagne… », le produit, Tab, la version, Entrée.
« v1 » est proposé avant comme après : garder cette version épargne une saisie des deux côtés. Quand la
section « Campagnes » est affichée, son « + » ouvre la même fenêtre.

## 2. Maquettes

| Repère              | Dans ce plan                                                              |
| ------------------- | ------------------------------------------------------------------------- |
| 6.3-b               | Nouvelle campagne : une fenêtre, produit, version, tests (RE1, RE2)       |
| 6.3-b bis           | « Choisir… » : d'où viennent les tests, à la main, nouvel écran (RE3)     |
| 4.9-c               | Campagne par étiquettes (RE3)                                             |
| 6.3-c               | Campagne en liste et détail, l'échec du test choisi (RE5)                 |
| 6.3-c bis           | Ses exécutions dans le détail, nouvel écran (RE5)                         |
| 6.3-c ter           | « Modifier » : les tests joués par environnement, nouvel écran (RE6)      |
| 6.3-f               | Exécution en cours, dans la même page (RE7)                               |
| 4.6-c               | Étape manuelle d'une campagne, répondue dans la page (RE7)                |
| 6.2-a, 6.2-a bis    | Exigences en liste et détail ; un dossier (RE8)                           |
| 6.2-a ter           | Nouvelle exigence, dans le détail (RE10)                                  |
| 6.2-a quater        | « Filtrer ▾ » ouvert et critères posés, nouvel écran (RE9)                |
| 6.4-b               | Anomalies en liste et détail (RE11)                                       |
| 6.4-b bis           | « Filtrer ▾ » ouvert : version, environnement, statut, nouvel écran (RE9) |
| 6.2-b à b quinquies | La même fiche dans l'onglet d'une exigence (RE8, RE12)                    |
| 6.4-c à 6.4-e       | La même fiche dans l'onglet d'une anomalie (RE11, RE12)                   |
| 6.6-a               | Exigence modifiée : la même fiche, avec ce qui est à revoir (RE8)         |
| 4.9-b               | Vue d'un dossier : ses étiquettes filtrées, en critères communs (RE9)     |
| 1.2-d quater        | « ⋯ » de l'accueil : « Nouvelle campagne… » toujours présente (RE1)       |
| 6.3-0, 6.3-a, 6.3-e | Validation et plan de test : seule la fenêtre qu'ils ouvrent change (RE2) |
| 6.7-d               | Échecs du tableau de bord : même détail d'un échec que la campagne (RE5)  |

## 3. Règles

R1 à R4 vivent dans le cœur, avec leurs tests. Les autres sont des règles d'affichage et de geste,
tenues par l'interface et vérifiées par Vitest.

| ID  | Règle                                                                                                                                                                                                                                                             |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Créer une campagne crée tout ou rien : le produit, la version et la validation qui manquent sont écrits avec elle, ou aucun ne l'est. « Annuler » les retire ensemble.                                                                                            |
| R2  | Un nom connu est repris, sans tenir compte de la casse : « boutique » désigne le produit « Boutique ». Une version nouvelle se place après les autres, « prévue ».                                                                                                |
| R3  | « Tout le référentiel » suit le projet : un test ajouté rejoint la prochaine exécution ; celles qui sont faites gardent la liste qu'elles ont jouée. D'un test qui a plusieurs versions métier, seule celle qui s'applique à la version de la campagne est jouée. |
| R4  | Le cœur dit pourquoi un test échoue (étape, cause, catégorie, historique) ; la campagne et le tableau de bord lisent la même chose.                                                                                                                               |
| R5  | Une forme : une barre, une liste, un détail. Un seul bouton plein : celui de la barre, ou celui de l'élément choisi quand la barre n'en a pas.                                                                                                                    |
| R6  | L'élément choisi le reste : ni un filtre, ni une exécution, ni un changement venu d'ailleurs n'en choisit un autre. Sans choix, le premier test en échec d'une campagne, la première exigence, la première anomalie. ↑ ↓, Début et Fin choisissent.               |
| R7  | Rien de ce qui est saisi n'est perdu en choisissant une autre ligne ou un autre onglet : exigence en cours d'écriture, commentaire d'une anomalie, conclusion d'un compte rendu.                                                                                  |
| R8  | Les critères d'une liste sont dans un seul « Filtrer ▾ » ; un critère posé se lit et se retire au-dessus de la liste. Une liste vide dit quel critère la vide.                                                                                                    |
| R9  | Rien n'est supprimé : une commande rangée garde son nom et son raccourci clavier. Une exigence ou une anomalie garde son onglet, ouvert par la barre latérale, un lien, ou « Ouvrir dans un onglet ».                                                             |
| R10 | La barre latérale garde ses lignes, leur ordre et leurs niveaux.                                                                                                                                                                                                  |

## 4. Cas d'usage

| ID   | Cas d'usage                      | Écrans               | Comportement attendu                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---- | -------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RE1  | Première campagne                | 6.3-b, 1.2-d quater  | « + » de la section « Campagnes », sa ligne vide « + Nouvelle campagne », ou « Nouvelle campagne… » du « ⋯ » de l'accueil ouvrent la même fenêtre : « Produit » et « Version » côte à côte, le curseur dans le premier, puis « Tests : Tout le référentiel · N tests ». « ▶ Lancer sur Local », ou Entrée, crée ce qui manque, ouvre la campagne et la lance. Un refus s'écrit sous le champ concerné et ne crée rien.                                  |
| RE2  | Campagne suivante                | 6.3-b, 6.3-a, 6.3-e  | Le produit et la version en cours sont déjà écrits, ceux de la validation quand on part de sa page, le plan choisi quand on part d'un plan de test. Les noms connus sont proposés pendant la saisie. Un environnement protégé garde sa confirmation ; un projet sans environnement crée la campagne sans la lancer.                                                                                                                                     |
| RE3  | Choisir les tests                | 6.3-b bis, 4.9-c     | « Choisir… » déplie les sources d'aujourd'hui (plan de test, étiquettes, autre campagne, à la main), celles qui n'ont rien à proposer en moins, et le nom de la campagne, tiré de la source tant qu'on ne l'écrit pas : « Complète », « #smoke », le nom du plan. « Créer sans lancer » est sous le « ▾ » du bouton.                                                                                                                                    |
| RE4  | Campagne qui suit le référentiel | 6.3-c                | « Tout le référentiel » est relu à chaque exécution (R3). La page le dit à côté du nombre de tests, comme elle dit « d'après le plan « Smoke » ».                                                                                                                                                                                                                                                                                                       |
| RE5  | Comprendre un échec              | 6.3-c, c bis, 6.7-d  | La liste montre chaque test avec ses trois dernières exécutions et son évolution : d'abord ceux qui échouent, puis les corrigés et ceux qui n'ont pas été joués, les stables repliés. Le détail du test choisi dit l'étape, la cause, la catégorie (« Changer la catégorie ▾ »), l'exigence couverte, l'endpoint et l'historique ; il ouvre le test, l'anomalie déjà signalée, ou en crée une. En tête de la liste, « N exécutions » montre leur suite. |
| RE6  | Tests joués par environnement    | 6.3-c ter            | « Modifier » montre dans le détail les tests joués sur l'environnement affiché ; décocher un test l'en exclut. « Retirer » un test disparu ne retire que lui : la campagne garde son plan, ses étiquettes ou « tout le référentiel ».                                                                                                                                                                                                                   |
| RE7  | Suivre une exécution             | 6.3-f, 4.6-c         | La page reste la même : les lignes gardent leur place, une colonne s'ajoute, « Arrêter » remplace « Lancer ». Un test qui attend une réponse le dit dans sa ligne ; choisi, il montre la carte de l'étape manuelle, et « Réussi » répond sans ouvrir de fenêtre.                                                                                                                                                                                        |
| RE8  | Lire des exigences               | 6.2-a, 6.2-a bis     | Le référentiel et chaque dossier montrent leurs exigences à gauche, la fiche choisie à droite : critères, tests qui la couvrent, cycle de vie, « Modifier » et « ⋯ ». « Liste » et « Couverture » restent deux onglets. Une exigence se glisse encore sur un sous-dossier, ou s'y déplace par « Déplacer… ».                                                                                                                                            |
| RE9  | Filtrer                          | 6.2-a quater, b bis  | Exigences : produit s'il y en a plusieurs, type, « Afficher les terminées ». Anomalies : version, environnement, statut, avec leurs nombres. Les critères posés paraissent au-dessus de la liste, chacun avec « × ».                                                                                                                                                                                                                                    |
| RE10 | Écrire une exigence              | 6.2-a ter, 6.2-b ter | « + Exigence » et « Modifier » ouvrent le formulaire dans le détail, la liste reste lisible à côté. Choisir une autre ligne garde ce qui est écrit : la ligne dit « brouillon », y revenir le montre.                                                                                                                                                                                                                                                   |
| RE11 | Traiter des anomalies            | 6.4-b                | Les anomalies à gauche, celle choisie à droite : faits, statut, exécution d'origine, suivi. « ▶ Rejouer le test », puis « Clôturer… » après un rejeu réussi, sont l'action pleine de l'anomalie choisie. Le résultat du rejeu paraît sur place.                                                                                                                                                                                                         |
| RE12 | Retrouver sa place               | tous                 | L'élément choisi appartient à l'onglet : il survit à un changement d'onglet, à un détachement et à la fermeture d'Arnod.                                                                                                                                                                                                                                                                                                                                |

## 5. Hors périmètre

- La barre latérale garde son organisation (décidé le 23 décembre 2026). Seuls l'effet du « + » de
  « Campagnes » et sa ligne vide changent.
- Glisser un test ou un dossier sur une campagne, un plan de test ou une exigence : lot 8.
- Le contenu de la page d'une validation, ses critères de sortie, la décision et le PV.
- Les versions d'un test quand une campagne part d'un plan : un plan joue ce qu'il cite, comme
  aujourd'hui.
- Les exigences et les anomalies dans la recherche (Ctrl+K), l'export des anomalies et du suivi d'une
  validation, écarts déjà notés dans [`maquette-etat.yml`](maquette-etat.yml).

## 6. Architecture

### 6.1 Cœur

- `recette/campaigns.rs` : `Campaign.folders` (vide, ou `""` pour tout le référentiel). `FORMAT` reste
  1 ; une campagne qui a des dossiers est écrite en format 2, qu'une version plus ancienne d'Arnod
  refuse de réécrire au lieu d'en perdre la sélection. `campaign_tests` les suit, limités aux tests
  qui s'appliquent à la version (`versions::applicable`, pur, bâti sur `applied`) (R3).
- `recette/new_campaign.rs` : `propose` (produit et version proposés, nombre de tests, nom libre,
  campagnes à reprendre, ce qui empêche de créer, par champ) et `create` (produit et version par
  `Products::ensure_version`, validation, campagne ; un échec remet chaque fichier, comme
  `ano_files::create_in_new_place`) (R1, R2).
- `recette/failures.rs` : le détail d'un échec (`FailureRow`) et les passages d'un test
  (`HistoryPoint`), sortis de `dashboard::version_view` et lus aussi par `camp_files::campaign`
  (`EvolutionRow.failure`, `history`, `covers`) (R4). `FailureRow.request` n'est gardé que si une
  anomalie peut partir du dernier résultat de l'étape fautive.
- `workbench::RunTest.failure` (`TestFailure` : étape, cause) : pourquoi un test échoue, dès qu'il a
  échoué, sans attendre la fin de l'exécution (RE7).
- `CampaignEdit.drop` : retire un test disparu sans toucher aux autres (RE6).
- `RequirementRow.failed` : au moins un test de l'exigence est en échec à sa dernière exécution (RE8).
- `layout` : `Tab.step` vaut aussi pour les contenus campagne, exigences et anomalies
  (`Content::has_list`, `ShownStep::Other`), avec les mêmes règles que pour un contrat (RE12).

### 6.2 Commandes

| Commande                    | Paramètres                                | Réponse            | Changement                                                                                                                                                                         |
| --------------------------- | ----------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `recette_campaign_proposal` | `project`, `draft` (`CampaignDraft`)      | `CampaignProposal` | nouvelle (RE1 à RE3)                                                                                                                                                               |
| `recette_campaign_create`   | `project`, `draft`                        | `CampaignsChange`  | `draft` remplace la version et le nom : produit, version, validation et campagne d'un coup, refusées ensemble si rien ne serait joué sur `launch` (R1) ; la réponse dit la version |
| `recette_campaign`          | `project`, `version`, `id`, `environment` | `CampaignView`     | chaque test porte ses exigences, ses passages et son échec (R4)                                                                                                                    |
| `recette_campaign_edit`     | `project`, `version`, `id`, `edit`        | `CampaignsChange`  | `edit.drop` : un test disparu (RE6)                                                                                                                                                |

### 6.3 Interface

- Fenêtre : `NewCampaignDialog.vue` (partagée), `CampaignTestsField.vue` (sources), `TestChecks.vue` (à
  la main) ; `SuggestInput.vue` et `TagsField.vue`, champs qui proposent des noms connus
  (`useSuggestions`, motif combobox, placé par `usePlacement`) ; `SplitButton`.
- Page d'une campagne : `CampaignTab.vue`, `CampaignTests.vue` (liste), puis dans le détail
  `CampaignRuns.vue`, `CampaignPlayed.vue` (« Modifier ») ou `CampaignTestPane.vue`
  (`TestDetail.vue` et `TestDetailActions.vue`, partagés avec `DashboardFailures.vue` ;
  `ManualAnswerCard.vue`). `CampaignLive.vue` disparaît : l'exécution en cours est la même page.
- Exigences : `RequirementsTab.vue`, `RequirementList.vue`, puis `RequirementTab.vue` (`in-list`) :
  `RequirementCriteria`, `RequirementTests`, `RequirementLife` ; `RequirementEntry.vue` tient le
  formulaire, `useRequirementDrop` le glisser vers un dossier.
- Anomalies : `AnomaliesTab.vue`, `AnomalyList.vue`, puis `AnomalyTab.vue` (`in-list`) :
  `AnomalySheet.vue` et `AnomalyFollowUp.vue`, les mêmes dans son onglet.
- Communs aux listes : `ItemRow.vue` (une ligne), `ListFilter.vue` et `FilterChip.vue` (« Filtrer ▾ »
  et ses critères posés, aussi dans la vue d'un dossier), `useRowKeys` (↑ ↓, Début, Fin, un seul arrêt
  de tabulation), `useShownId` et `useShownRow` (l'élément choisi appartient à l'onglet),
  `useShownSheet` (la fiche précédente reste jusqu'à ce que la suivante soit lue) ; `PageBar` avec
  `heading="h3"` pour la tête d'un détail, `page__rows` pour ses faits en lignes.
- Stores `requirements` et `anomalies` : saisies en cours et commentaires par élément (R7), filtre par
  onglet, fiches relues seulement si elles sont affichées (`lib/holds`).

## 7. Tâches

- [x] **T1** Maquette : 6.3-b, b bis, c, c bis, c ter, f ; 4.9-c, 4.6-c ; 6.2-a à a quater ; 6.4-b,
      b bis, f ; 6.7-d.
- [x] **T2** Cœur : tout le référentiel et versions d'un test (R3) ; création en une fois (R1, R2).
- [x] **T3** Cœur : détail d'un échec partagé (R4) ; test disparu ; élément choisi d'un onglet.
- [x] **T4** Fenêtre « Nouvelle campagne » et ses points d'entrée (RE1 à RE3).
- [x] **T5** Page d'une campagne : liste et détail, exécution en cours, étape manuelle (RE4 à RE7).
- [x] **T6** Exigences : liste et détail, filtre, formulaire dans le détail (RE8 à RE10).
- [x] **T7** Anomalies : liste et détail, filtre (RE9, RE11).
- [x] **T8** `maquette-etat.yml`, `CLAUDE.md`, README, e2e, images avant et après, parcours rejoués.

## 8. Critères d'acceptation

- [x] Une première campagne se lance en deux clics et deux saisies depuis l'accueil du projet
      (parcours rejoué, avant et après).
- [x] Un refus, à n'importe quelle étape de la création, ne laisse aucun fichier.
- [x] Un test ajouté au référentiel rejoint l'exécution suivante d'une campagne « Complète ».
- [x] La cause d'un échec se lit dans la page de la campagne, sans passer par le tableau de bord.
- [x] Une exigence en cours d'écriture et un commentaire survivent au choix d'une autre ligne.
- [x] Chaque commande d'avant se retrouve ; les lignes de la barre latérale n'ont pas bougé.

## 9. Décisions

| ID  | Question                                               | Décision                                                                                                                                                           |
| --- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Q1  | Que contient la fenêtre d'une nouvelle campagne ?      | Produit, version, tests, « Lancer » (plan approuvé le 23 décembre 2026).                                                                                           |
| Q2  | « Tout le référentiel » est-il figé à la création ?    | Non : comme un dossier entier d'un plan de test, il suit ses évolutions. Une exécution, elle, garde ce qu'elle a joué.                                             |
| Q3  | Une exigence ou une anomalie garde-t-elle son onglet ? | Oui, comme un endpoint : la barre latérale et les liens l'y ouvrent, sa liste la montre sur place.                                                                 |
| Q4  | Le nom de la campagne se demande-t-il d'abord ?        | Non : il est tiré des tests choisis, se change dans « Choisir… » et plus tard dans la barre de la campagne.                                                        |
| Q5  | Que devient la fenêtre « Nouvelle validation » ?       | Elle reste sous le « + » de « Campagnes », pour une validation sans campagne (un PV sur des exécutions à venir, par exemple). La fenêtre courte la crée au besoin. |
