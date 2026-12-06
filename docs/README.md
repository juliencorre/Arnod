# Documentation d'Arnod

Cette arborescence garde la trace de la conception d'Arnod. Pour utiliser l'application, voir le
[README](../README.md) ; pour contribuer, le [guide de contribution](../CONTRIBUTING.md).

## Par où commencer

| Je veux…                                    | Je lis                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| comprendre l'architecture et les règles     | [`CLAUDE.md`](../CLAUDE.md)                                                                       |
| connaître le produit et ses utilisateurs    | [`PRODUCT.md`](../PRODUCT.md), [`etude-parcours-utilisateurs.md`](etude-parcours-utilisateurs.md) |
| voir l'état de chaque écran                 | [`maquette-etat.yml`](maquette-etat.yml), dossier [`maquettes/`](maquettes/)                      |
| connaître les couleurs, tailles, composants | [`design-system/`](design-system/), [`DESIGN.md`](../DESIGN.md)                                   |
| écrire le plan d'un nouveau lot             | [`modele-plan.md`](modele-plan.md)                                                                |
| le point de départ technique                | [`PRD-squelette.md`](PRD-squelette.md)                                                            |
| le format des fichiers de projet            | [`opencollection/`](opencollection/) et [`plan-opencollection.md`](plan-opencollection.md)        |

## Les plans (`plan-*.md`)

Un lot de travail commence par un plan : cas d'usage, règles, tâches à cocher. Un plan livré garde
ses cases cochées ; les cases vides sont du travail disponible pour les contributeurs.

- Premiers usages : `plan-premier-usage`, `plan-fin-premier-usage`, `plan-projets-workspaces`,
  `plan-workspaces-onglets`, `plan-selecteur-workspace`.
- Interface : `plan-fenetres-zones`, `plan-resultat-detachable`, `plan-barre-laterale-projet`,
  `plan-qualite-interface`, `plan-suivi-maquette`, `plan-alignement-maquette`.
- Contrats et format : `plan-contrats-services`, `plan-requetes-dans-contrats`,
  `plan-opencollection`, `plan-configuration-endpoint`.
- MVP (`plan-mvp-*`) puis `plan-finalisation-mvp`, `plan-qualite-mvp`.
- Versions : `plan-v1` (apparence, raccourcis, historique), `plan-v2` (recherche, ligne de commande,
  synchronisation Git), `plan-v4` (tests en schéma, scripts, jeux de données, templates).

## Audits et études

`audit-*` (constats et preuves), `etude-catalogue-etapes.md`, `etude-parcours-utilisateurs.md`.
