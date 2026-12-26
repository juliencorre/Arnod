# Arnod

[![Build](https://github.com/juliencorre/Arnod/actions/workflows/build.yml/badge.svg?branch=Develop)](https://github.com/juliencorre/Arnod/actions/workflows/build.yml?query=branch%3ADevelop)
[![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=juliencorre_Arnod&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=juliencorre_Arnod)
[![Sécurité](https://sonarcloud.io/api/project_badges/measure?project=juliencorre_Arnod&metric=security_rating)](https://sonarcloud.io/summary/overall?id=juliencorre_Arnod)
[![Fiabilité](https://sonarcloud.io/api/project_badges/measure?project=juliencorre_Arnod&metric=reliability_rating)](https://sonarcloud.io/summary/overall?id=juliencorre_Arnod)
[![Maintenabilité](https://sonarcloud.io/api/project_badges/measure?project=juliencorre_Arnod&metric=sqale_rating)](https://sonarcloud.io/summary/overall?id=juliencorre_Arnod)

[![Licence MIT](https://img.shields.io/github/license/juliencorre/Arnod)](LICENSE)
[![Dernière version](https://img.shields.io/github/v/release/juliencorre/Arnod?include_prereleases)](https://github.com/juliencorre/Arnod/releases)
[![PR bienvenues](https://img.shields.io/badge/PR-bienvenues-brightgreen)](CONTRIBUTING.md)
[![Good first issues](https://img.shields.io/github/issues/juliencorre/Arnod/good%20first%20issue?label=good%20first%20issues&color=7057ff)](https://github.com/juliencorre/Arnod/labels/good%20first%20issue)

**Tester vos API, sans compte, sans cloud, avec des fichiers que Git comprend.**

Arnod est une application de bureau libre de test d'API, pensée pour remplacer SoapUI et Bruno :
des étapes de toutes natures (REST aujourd'hui ; SOAP, base de données, messages, traitements et
écrans ensuite) dans un même test. _English: see [README.en.md](README.en.md)._

[**Télécharger la dernière version**](https://github.com/juliencorre/Arnod/releases/latest) ·
[Contribuer](CONTRIBUTING.md) · [Discussions](https://github.com/juliencorre/Arnod/discussions) ·
[Feuille de route](#feuille-de-route)

## Pourquoi Arnod ?

- **Vos tests sont des fichiers ouverts.** Un projet est une collection
  [OpenCollection](https://spec.opencollection.com) 1.0.0, lue aussi par Bruno : pas de format
  propriétaire, pas de compte, rien dans le cloud. Les secrets vont dans le coffre du système,
  jamais dans le projet.
- **Du contrat au test.** Un contrat OpenAPI crée les requêtes de ses opérations et vérifie la
  conformité de chaque réponse.
- **Des tests, pas seulement des requêtes.** Enchaînez les étapes en liste ou en schéma
  (conditions, boucles, scripts), avec jeux de données, templates, Avant / Après.
- **Le même moteur dans l'application et en ligne de commande** : `arnod run` rejoue vos tests en
  CI, avec rapports JUnit, Allure et HTML.
- **Travail d'équipe par Git**, intégré, sans conflit incompréhensible.
- **Léger et sûr** : application Tauri (installeur < 15 Mo), installation sans droits
  administrateur, vérification TLS jamais désactivable.

## Feuille de route

- **Livré** : projets et workspaces, contrats OpenAPI, requêtes REST et assertions, runs, import
  Bruno, recherche, ligne de commande, synchronisation Git, tests en schéma, scripts, jeux de
  données, templates, mises à jour signées.
- **En cours** : qualité du MVP et alignement sur la maquette ([`docs/plan-qualite-mvp.md`](docs/plan-qualite-mvp.md)).
- **À venir** : SOAP (WSDL), mocks, étapes base de données, messages et IHM, import Postman,
  signature de code.

Une idée, un manque ? Ouvrez une [discussion](https://github.com/juliencorre/Arnod/discussions).

<details>
<summary>Statut détaillé du projet</summary>

> **Statut : accueil « Essayer une étape » (REST), projets et sélecteur de workspace, fenêtres et
> zones, contrats de services, format OpenCollection.** Sur le squelette technique
> ([`docs/PRD-squelette.md`](docs/PRD-squelette.md)), Arnod crée et gère des projets et des
> workspaces selon [`docs/plan-projets-workspaces.md`](docs/plan-projets-workspaces.md), révisé
> par [`docs/plan-workspaces-onglets.md`](docs/plan-workspaces-onglets.md) puis
> [`docs/plan-selecteur-workspace.md`](docs/plan-selecteur-workspace.md) : un sélecteur en tête
> de la barre latérale propose « Tous les projets » puis les workspaces. Les requêtes s'ouvrent en onglets,
> dans des zones redimensionnables et des fenêtres interconnectées
> ([`docs/plan-fenetres-zones.md`](docs/plan-fenetres-zones.md)). Un contrat OpenAPI crée les
> requêtes de ses opérations et vérifie la conformité des réponses
> ([`docs/plan-contrats-services.md`](docs/plan-contrats-services.md)). Un projet est une
> collection [OpenCollection](https://spec.opencollection.com) 1.0.0, format ouvert lu aussi par
> Bruno ([`docs/plan-opencollection.md`](docs/plan-opencollection.md)). Chaque endpoint se
> configure sur place, réponses attendues comprises
> ([`docs/plan-configuration-endpoint.md`](docs/plan-configuration-endpoint.md)). L'accueil essaie
> une étape sans projet : l'essai est gardé dans « Non classés », sous le contrat déduit de son
> serveur ([`docs/plan-accueil-non-classes.md`](docs/plan-accueil-non-classes.md)).

</details>

| Thème clair                                      | Thème sombre                                           |
| ------------------------------------------------ | ------------------------------------------------------ |
| ![Arnod, thème clair](docs/screenshot-linux.png) | ![Arnod, thème sombre](docs/screenshot-linux-dark.png) |

_Vue d'un workspace, capturée sur l'application réelle (WebKitGTK) par les tests e2e. Le thème
suit la préférence du système._

## Ce que fait Arnod aujourd'hui

Cas d'usage détaillés dans [`docs/plan-projets-workspaces.md`](docs/plan-projets-workspaces.md),
[`docs/plan-workspaces-onglets.md`](docs/plan-workspaces-onglets.md) et
[`docs/plan-selecteur-workspace.md`](docs/plan-selecteur-workspace.md), maquettes dans
[`docs/maquettes/`](docs/maquettes/).

| Sélecteur de workspace et actions d'un workspace                      | Sections d'un projet, avec leurs icônes                               |
| --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Sélecteur de workspace, thème clair](docs/screenshot-selecteur.png) | ![Sections d'un projet, thème sombre](docs/screenshot-essai-dark.png) |

| ID           | Comportement                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1, O8       | Premier lancement : le sélecteur sur « Tous les projets » ; Arnod propose d'essayer une étape ou de créer le premier projet (`~/arnod/<nom>`).    |
| P2, O8       | Nouveau projet depuis un workspace : rangé dans ce seul workspace, toujours visible dans « Tous les projets ».                                    |
| P5, P10      | Ouverture d'un projet ; un dossier déplacé ou supprimé hors d'Arnod est signalé.                                                                  |
| P6, P7       | Ajout d'un projet à d'autres workspaces, retrait d'un workspace avec « Annuler ».                                                                 |
| O1, O12, P11 | « Tous les projets » : chaque projet une fois, dernière exécution, « Oublier » avec « Annuler », import d'un projet ou d'une collection Bruno.    |
| S1, S2, R7   | Sélecteur en tête de la barre latérale : « Tous les projets » puis les workspaces (Ctrl+0…9) ; Arnod rouvre le dernier, gardé dans `arnod.json`.  |
| S3, S4, S5   | « + Nouveau workspace » ; « ⋯ », clic droit ou Maj+F10 sur un workspace : renommer (F2), couleur, gérer (Ctrl+Maj+W), supprimer avec « Annuler ». |
| S6           | Glisser une ligne de « Tous les projets » sur le sélecteur l'ouvre ; la déposer sur un workspace y ajoute le projet.                              |
| I1, I2, RC6  | Dans un projet déplié, « Contrats de service » puis « Référentiel de tests » sont précédés d'une icône, avec leur nombre et « + ».                |
| W6, O10      | « + Nouveau projet » dans un workspace ; reprendre un projet existant, ouvrir un dossier ou importer sont sous son « ⋯ ».                         |
| O11          | Gestion des workspaces : nom, couleur, projets, suppression avec « Annuler ».                                                                     |
| F4           | Fermeture propre par le menu **Fichier › Quitter** (`Ctrl+Q`) ou la croix de la fenêtre.                                                          |
| N7           | Thème clair ou sombre selon le système, police système.                                                                                           |

### Accueil, catalogue des étapes et Non classés

Cas A1 à A5, K1, K2 et N1 à N5 de [`docs/plan-accueil-non-classes.md`](docs/plan-accueil-non-classes.md) ;
étude du catalogue synchronisé dans [`docs/etude-catalogue-etapes.md`](docs/etude-catalogue-etapes.md).

| Accueil, formulaire REST ouvert                            | Essai gardé dans « Non classés »                                        |
| ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Accueil, thème clair](docs/screenshot-accueil.png)       | ![Essai dans Non classés, thème clair](docs/screenshot-essai.png)       |
| ![Accueil, thème sombre](docs/screenshot-accueil-dark.png) | ![Essai dans Non classés, thème sombre](docs/screenshot-essai-dark.png) |

| ID     | Comportement                                                                                                                                                          |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1, A2 | « Essayer une étape » : une adresse collée est reconnue REST par le cœur, son formulaire s'ouvre sous l'entrée ; une méthode en tête (`POST https://…`) y passe.      |
| A3, A4 | Une pastille de nature ouvre son formulaire, généré depuis sa définition ; créer et importer se réduisent à une ligne ; Échap revient au départ.                      |
| A5, N1 | « Envoyer » crée au besoin le projet « Non classés » et y ouvre « Essai N » avec sa réponse, lié au contrat déduit du serveur (`contracts/<hôte>.yaml`, OpenAPI 3.1). |
| N2, N4 | Les essais suivants, depuis « Tous les projets », enrichissent le même contrat ; un contrat écrit à la main n'est jamais modifié.                                     |
| N3, N5 | « Non classés » : icône de bac, en tête de liste, hors workspaces ; recréé au besoin au prochain essai.                                                               |
| K1, K2 | « Parcourir le catalogue… » : natures d'étape, famille, moteur, version et ce qu'Arnod reconnaît ; REST est intégrée à Arnod.                                         |

### Fenêtres et zones

Cas F1 à F14 de [`docs/plan-fenetres-zones.md`](docs/plan-fenetres-zones.md) (maquette « Fenêtres
et zones »).

| Deux zones côte à côte                                      | Zone ouverte dans sa fenêtre                                          |
| ----------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Deux zones, thème clair](docs/screenshot-zones.png)       | ![Fenêtre de contenu, thème clair](docs/screenshot-fenetre.png)       |
| ![Deux zones, thème sombre](docs/screenshot-zones-dark.png) | ![Fenêtre de contenu, thème sombre](docs/screenshot-fenetre-dark.png) |

| ID       | Comportement                                                                                                                                  |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| F1       | Une requête choisie dans la barre latérale s'ouvre en onglet, une seule fois par fenêtre ; ×, Suppr ou `Ctrl+W` la ferme, enregistrée.        |
| F2, F3   | Diviser : glisser un onglet sur le bord droit ou bas d'une zone, ou le menu de l'onglet (clic droit, Maj+F10) ; au plus 4 zones.              |
| F4, F5   | Séparations et barre latérale redimensionnables : taille affichée, double-clic pour des parts égales, flèches ou `Alt+Maj+flèches`.           |
| F6       | Réponse d'une requête à droite ou dessous (`Ctrl+J`) ; en automatique, elle passe dessous quand la zone est étroite.                          |
| F7       | Menu **Fenêtre › Dispositions** : 1 zone, 2 colonnes, 2 lignes, 3 ou 4 zones, onglets conservés.                                              |
| F8, F12  | `Ctrl+Maj+O` ou le menu de l'onglet ouvre la zone dans sa fenêtre ; un onglet glissé hors de la fenêtre s'ouvre là ; « Rattacher » le ramène. |
| F9, F10  | Barre latérale détachable (`Ctrl+Maj+D`) : elle pilote les fenêtres qui suivent la sélection ; une fenêtre peut être épinglée.                |
| F11      | Catalogue, arborescences, requêtes enregistrées et environnements se mettent à jour dans toutes les fenêtres.                                 |
| F13, F14 | Zones, tailles et fenêtres détachées rouvertes au démarrage (`windows.json`) ; ⤢ agrandit une zone.                                           |
| D1 à D7  | « Ouvrir la réponse dans une fenêtre » : elle suit la requête active ; l'onglet garde l'envoi, les assertions et les variables.               |

### Contrats de services

Cas C1 à C12 de [`docs/plan-contrats-services.md`](docs/plan-contrats-services.md), RC1 à RC9 de
[`docs/plan-requetes-dans-contrats.md`](docs/plan-requetes-dans-contrats.md).

| Thème clair                                                          | Thème sombre                                                               |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| ![Contrat et ses requêtes, thème clair](docs/screenshot-contrat.png) | ![Contrat et ses requêtes, thème sombre](docs/screenshot-contrat-dark.png) |

| ID       | Comportement                                                                                                                                                                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1 à C4  | « + Ajouter un contrat » : importer un fichier, coller un contrat, le lire à une adresse ou en créer un vide ; OpenAPI 3.0, 3.1 ou Swagger 2.0, JSON ou YAML, rangé dans `contracts/`. |
| C5       | Page du contrat : nom et version, ses endpoints à gauche, l'endpoint choisi à droite ; format et serveurs avec sa source.                                                              |
| C6, C7   | « Créer les requêtes » : une requête prête à envoyer par opération (exemples, authentification, assertions), liée au contrat ; `baseUrl` vide prend le serveur du contrat.             |
| C8       | Toute requête liée est vérifiée « conforme au contrat » : statut prévu et corps conforme au schéma, avec le chemin du premier écart ; « Délier » retire le lien.                       |
| C9       | « Source », sous le « ⋯ » du contrat : texte modifiable, enregistré seulement s'il reste un contrat lisible (Ctrl+S), ou remplacé par un fichier.                                      |
| C10      | « Exécuter tout » joue les requêtes du contrat, dans sa page ; ▶ de la barre latérale ouvre l'onglet du run.                                                                           |
| C11, C12 | Contrat mis à la corbeille ; requêtes dont l'opération a disparu signalées « hors contrat ».                                                                                           |
| RC1, RC2 | Dans la barre latérale, un contrat se déplie en ressources, opérations et requêtes ; un clic sur une opération ouvre son endpoint.                                                     |
| RC3, RC4 | Une opération sans requête est estompée : un clic crée sa requête et l'ouvre ; la requête active est révélée sous son contrat.                                                         |
| RC6, RC7 | Le référentiel de tests ne garde que les requêtes sans contrat ; « Créer les requêtes » les range sous le contrat, qui se déplie.                                                      |

### Run et statuts

Cas RU1 à RU6, ST1 à ST4 et VT1 à VT4 de
[`docs/plan-fin-premier-usage.md`](docs/plan-fin-premier-usage.md) (maquettes 1e et 1f).

| Run d'un dossier                                                | Assertion en échec                                                         |
| --------------------------------------------------------------- | -------------------------------------------------------------------------- |
| ![Run d'un dossier, thème clair](docs/screenshot-run.png)       | ![Assertion en échec, thème clair](docs/screenshot-verification.png)       |
| ![Run d'un dossier, thème sombre](docs/screenshot-run-dark.png) | ![Assertion en échec, thème sombre](docs/screenshot-verification-dark.png) |

| ID        | Comportement                                                                                                                                          |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| RU1       | « 56 réussis, 4 en échec », `run #3 · Recette · 8 en même temps · 4,1 s`, barre verte et rouge ; avancement suivi en direct dans toutes les fenêtres. |
| RU2, RU3  | Onglets « Échecs », « Tous », « Lents » ; chaque échec donne l'assertion, l'attendu et le reçu, et s'ignore pour ce run.                              |
| RU4       | « Résultat par dossier » : barre et « 15/16 » par dossier ; un clic filtre la liste ; « Grouper par dossier » ou « À plat ».                          |
| ST1 à ST4 | Dans la barre latérale, ✓ ou ✕ par requête et « réussies / exécutées » par dossier ou ressource de contrat, gardés d'une session à l'autre.           |
| VT1 à VT3 | En tête de la réponse, chaque assertion en échec : attendu et reçu, « Ignorer pour ce résultat » (requête non modifiée), modifier ou retirer.         |

### Tests en schéma, données et templates (version 4)

Cas SC1 à SC10, JS1 à JS3, JD1 à JD7, AV1 à AV4, PR1, PR2, TP1 à TP6, PL1 et PL2 de
[`docs/plan-v4.md`](docs/plan-v4.md) (écrans 4.3, 4.7, 4.8, 3.2-d et 1.2-d bis).

| ID         | Comportement                                                                                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SC1 à SC5  | Un test en liste : étapes numérotées (requête, condition, boucle, attente, variable, script, test existant, template), chacune dit où l'on va ensuite.          |
| SC6 à SC10 | Le même test en schéma : palette, « + » sur un lien ou dépôt pour insérer une étape « à configurer », annulable ; après exécution, chemin suivi et valeurs.     |
| JS1 à JS3  | Étape script : JavaScript isolé (QuickJS, 2 s, sans disque ni réseau) avec `vars`, `response` et `assert()` ; les scripts Bruno importés s'exécutent à l'envoi. |
| JD1 à JD7  | « Données » (« ⋯ » de l'envoi) : un tableau ou un CSV du projet, la requête jouée une fois par cas, le résultat de chaque cas avec la réponse et dans le run.   |
| AV1 à AV4  | Avant / Après d'un dossier : préparer une fois ou avant chaque test, nettoyer après, même en cas d'échec.                                                       |
| PR1, PR2   | Propriétés d'un dossier, héritées par ses sous-dossiers, avec leur origine ; le plus proche l'emporte.                                                          |
| TP1 à TP6  | Templates : créés depuis un dossier ou une requête au point, paramètres, contenu et utilisations ; une utilisation ne règle que les valeurs.                    |
| PL1, PL2   | « Plus » : les sections masquées du projet ; une section s'affiche seule à sa première utilisation.                                                             |

### Créer en glissant

Cas CG1 à CG7 de [`docs/plan-creer-en-glissant.md`](docs/plan-creer-en-glissant.md) (écrans 3.2-c,
4.1-f, 4.2-a bis et 4.3-b ter).

| ID        | Comportement                                                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CG1 à CG3 | Un endpoint ou une requête de la barre latérale se glisse dans le test ouvert, en liste (un trait montre la place) ou en schéma ; un test vide dit quoi y glisser. |
| CG4, CG5  | Il se dépose aussi sur un test ou une étape de la barre latérale ; une opération sans requête en reçoit une. L'endpoint est copié et reste dans son contrat.       |
| CG6       | Sans glisser : « Ajouter à un test ▸ » du menu ⋯, vers un nouveau test ou un test du projet.                                                                       |
| CG7       | « Annuler » ou Ctrl+Z retire l'étape ; ce qui a été modifié depuis reste.                                                                                          |

### Page d'une requête

Cas RA1 à RA12 de [`docs/plan-requete-allegee.md`](docs/plan-requete-allegee.md) (écrans 5.1, 3.2-a,
4.2-b et 4.5).

| ID         | Comportement                                                                                                                                                                        |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RA1, RA2   | L'adresse prend toute la largeur, « Envoyer » au bout de la ligne ; « Copier en cURL » (`Ctrl+Maj+C`) et les autres commandes sont dans « ⋯ ».                                      |
| RA3, RA6   | L'envoi d'un côté (Paramètres, En-têtes, Corps, Auth), la réponse de l'autre (Réponse, Assertions, Variables) : les onglets ne changent pas selon le contenu, « ⋯ » garde le reste. |
| RA4        | Choisir POST, PUT ou PATCH ouvre un corps JSON prêt à remplir ; un corps laissé vide n'est pas envoyé.                                                                              |
| RA5        | Un tableau se termine par une ligne prête à la saisie, sans bouton d'ajout.                                                                                                         |
| RA7, RA8   | Corps ou en-têtes reçus, filtre et copie en icônes ; l'envoi en cours et un échec réseau se lisent au même endroit.                                                                 |
| RA9        | Une seule liste d'assertions, à côté de la réponse : chacune se modifie et porte son résultat.                                                                                      |
| RA10, RA11 | Variable inconnue ajoutée sur une ligne ; attente d'un message WebSocket écrite en une phrase.                                                                                      |
| RA12       | « Mettre la réponse dessous » ou « à côté », ou l'ouvrir dans sa fenêtre.                                                                                                           |

### Page d'un test

Cas PT1 à PT17 de [`docs/plan-test-une-page.md`](docs/plan-test-une-page.md) (écrans 4.2, 4.3, 4.6
et 4.11-a).

| ID        | Comportement                                                                                                                                                          |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PT1, PT14 | Une barre : dossier, nom, dernier résultat, étiquettes, « ▶ Exécuter » ; « ⋯ » garde le schéma, le dernier run, les propriétés, la qualité et « Copier la commande ». |
| PT2, PT3  | Les étapes à gauche, l'étape choisie à droite : sa requête et sa réponse se modifient sur place, sans changer de page.                                                |
| PT4, PT12 | Une condition, un script, une page web ou une étape manuelle se lisent à la même place ; une étape manuelle qui attend montre la réponse à donner.                    |
| PT5       | Une étape s'ouvre toujours dans son test, depuis la barre latérale, la recherche ou un run.                                                                           |
| PT7, PT13 | « + Étape » ajoute une requête, curseur dans l'adresse ; « ▾ » propose les autres natures.                                                                            |
| PT8, PT10 | Une valeur reçue se glisse dans un champ d'une étape qui suit, ou s'y utilise d'un clic : la variable est créée et insérée, « Annuler » défait les deux.              |
| PT9       | Glissée sur « Assertions » ou « Variables », elle devient une assertion ou une variable.                                                                              |

### Page d'un contrat

Cas CO1 à CO12 de [`docs/plan-contrat-une-page.md`](docs/plan-contrat-une-page.md) (écrans 3.1-e à
3.1-g et 6.6-c).

| ID         | Comportement                                                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| CO1, CO8   | Une barre : nom, version, dernière exécution, « ▶ Exécuter tout » ; « ⋯ » garde générer des tests, créer un mock, sécurité et la source.              |
| CO2, CO3   | Les endpoints à gauche, l'endpoint choisi à droite : sa requête et sa réponse se modifient sur place, deux endpoints s'essaient sans ouvrir d'onglet. |
| CO4        | Une opération sans requête est estompée : un clic crée sa requête et la montre ; « + Créer les requêtes » crée toutes celles qui manquent.            |
| CO5        | L'exécution reste dans la page : chaque endpoint porte son résultat, sa réponse se lit à droite.                                                      |
| CO6        | « Ajouter à un test ▾ », ou glisser l'endpoint dans un test : il y est copié et reste dans son contrat.                                               |
| CO7        | Un endpoint garde son onglet : la barre latérale et la recherche l'y ouvrent, avec le même brouillon et la même réponse.                              |
| CO9, CO10  | Quand la version change, une bande compare les deux et mène aux tests à revoir ; au-delà de quinze endpoints, un filtre.                              |
| CO11, CO12 | Réponse à côté, dessous ou dans sa fenêtre ; fermer l'onglet enregistre d'abord les endpoints et la source.                                           |

### Accueil d'un projet

Cas PA1 à PA10 de [`docs/plan-accueil-du-projet.md`](docs/plan-accueil-du-projet.md) (écrans 1.2-d à
1.2-d septies et 1.1-a).

| ID       | Comportement                                                                                                                                                                                         |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PA1      | Un clic sur le nom d'un projet montre son accueil, dans un onglet dès qu'il y en a d'ouverts : aucun n'est fermé pour y revenir.                                                                     |
| PA3, PA8 | Une adresse (`https://…`, `POST https://…`, `{{baseUrl}}/…`) ou une commande cURL collée crée un test et l'envoie, le secret de ses en-têtes rangé au coffre ; dans « Non classés », c'est un essai. |
| PA4      | Un contrat OpenAPI, Swagger ou WSDL glissé sur l'accueil rejoint le projet et s'ouvre.                                                                                                               |
| PA5, PA6 | « À corriger » donne l'étape fautive et sa raison, « Relancer » rejoue ces tests sur place ; « Récents » garde les derniers réussis.                                                                 |
| PA7      | Un projet vide propose quatre départs : importer, décrire un contrat, écrire un test, configurer un environnement.                                                                                   |
| PA2, PA9 | Un seul bouton plein : « + Nouveau test » dans un projet, « + Nouveau projet » dans un workspace ; le reste est sous « ⋯ ».                                                                          |
| PA10     | Un test a le résultat de sa dernière exécution, quelle que soit l'étape en échec : le même dans la barre latérale, son dossier et sa page.                                                           |

### Barre d'une page

Cas MB1 à MB17 de [`docs/plan-meme-barre.md`](docs/plan-meme-barre.md).

| ID        | Comportement                                                                                                                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MB1       | Chaque page a la même barre : d'où elle vient, son nom, modifiable sur place, un ou deux faits ; à droite « ⋯ », puis l'action principale, toujours à la même place. « Supprimer » est la dernière entrée du « ⋯ ». |
| MB2 à MB4 | Un seul style d'onglets, de choix et de filtre, à la souris comme aux flèches.                                                                                                                                      |
| MB5       | L'aide d'une page est derrière son « ? » ; ce qu'une action entraîne reste écrit.                                                                                                                                   |
| MB6, MB7  | Diviser une zone ou l'ouvrir dans une fenêtre : menu de l'onglet ou menu **Fenêtre**. La barre d'état ne paraît que si le projet est partagé, qu'un mock tourne ou qu'une étape manuelle attend.                    |
| MB8       | « Essayer » joue une étape, quelle que soit sa nature.                                                                                                                                                              |
| MB9       | Environnements : « + Variable ▾ » en action principale ; couleur, certificat et suppression sous le « ⋯ » de l'environnement.                                                                                       |
| MB14      | Chaque commande est annoncée à un lecteur d'écran par le texte qu'elle affiche.                                                                                                                                     |
| MB17      | Une page se lit et se commande jusqu'à 280 px de large.                                                                                                                                                             |

### Recette courte

Cas RE1 à RE12 de [`docs/plan-recette-courte.md`](docs/plan-recette-courte.md) (écrans 6.2-a, 6.3-b,
6.3-c, 6.3-f et 6.4-b).

| ID        | Comportement                                                                                                                                                                                  |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RE1, RE2  | Une campagne se crée et se lance d'une seule fenêtre : produit, version, tests, « ▶ Lancer sur Local ». Ce qui manque est créé avec elle, en entier ou pas du tout ; « Annuler » retire tout. |
| RE3, RE4  | Tout le référentiel, relu à chaque exécution, ou « Choisir… » : un plan de test, des étiquettes, une autre campagne, des tests à la main.                                                     |
| RE5, RE6  | Les tests d'une campagne à gauche ; à droite, pourquoi celui qui est choisi échoue : étape, cause, catégorie, exigence, passages. « N exécutions » mène au compte rendu.                      |
| RE7       | L'exécution se suit dans la même page ; une étape manuelle s'y répond, sans fenêtre.                                                                                                          |
| RE8, RE10 | Les exigences à gauche, l'exigence choisie à droite ; une nouvelle s'y écrit, la liste lisible à côté ; choisir une autre ligne garde ce qui est écrit.                                       |
| RE9       | Un seul « Filtrer ▾ » ; un critère posé se lit et se retire au-dessus de la liste.                                                                                                            |
| RE11      | Les anomalies à gauche, celle qui est choisie à droite : la commenter, changer son statut, rejouer son test, la clôturer sans quitter la page.                                                |
| RE12      | L'élément choisi reste choisi : d'un onglet à l'autre, dans une autre fenêtre, après un redémarrage.                                                                                          |

### Glisser partout

Cas GP1 à GP8 de [`docs/plan-glisser-partout.md`](docs/plan-glisser-partout.md) (écrans 2.3-c, 4.7-a
ter, 6.2-c bis, 6.3-e bis et 4.1-a quinquies). Tout dépôt s'annule par sa notification.

| ID       | Comportement                                                                                                                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GP1, GP2 | Un fichier se dépose n'importe où sur la fenêtre : un contrat OpenAPI, Swagger ou WSDL s'ajoute au projet affiché ; une collection Bruno ou Postman, un projet SoapUI, remplissent « Importer ». |
| GP3      | Un test se dépose sur une exigence, ou sur un de ses critères : il la couvre, et garde ses autres liens.                                                                                         |
| GP4      | Un test ou un dossier se dépose sur une campagne ou un plan de test, qui le joue à l'exécution suivante.                                                                                         |
| GP5      | Un test ou un template se dépose dans les étapes d'un autre test, en liste ou en schéma : l'étape le joue.                                                                                       |
| GP6      | S'arrêter en glissant sur ce qui est replié, ou sur un onglet, l'ouvre. Ce qui ne changerait rien se refuse dès le survol.                                                                       |
| GP7      | Un fichier CSV ou un classeur se dépose sur « Données ».                                                                                                                                         |
| GP8      | Sans glisser : « Ajouter à une campagne ▸ » et « Couvrir une exigence… » du menu ⋯ d'un test ; d'un dossier et d'une sélection aussi, pour une campagne.                                         |

### Barre latérale du projet

Cas B1 à B6 de [`docs/plan-barre-laterale-projet.md`](docs/plan-barre-laterale-projet.md).

| ID     | Comportement                                                                                                                                  |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| B1, B5 | La ligne du projet porte + (ajouter) et ⋯, pas de ▶ ; son nom montre son accueil, le chevron le plie ; replié, il montre son environnement.   |
| B2     | Une pastille sous le nom ouvre le menu des environnements : couleur, adresse, protégé, gestion et création.                                   |
| B3, B4 | « + » : nouveau test, requête libre, dossier, contrat, environnement ; un projet vide propose « + Nouveau test » et « + Ajouter un contrat ». |
| B6     | Ctrl+N crée un test, Ctrl+Maj+E ouvre les environnements du projet sélectionné.                                                               |
| 1.2-h  | Le référentiel de tests ne montre ni GET ni POST : une étape porte son numéro ; les méthodes restent sous les contrats.                       |

### Configuration d'un endpoint

Cas EP1 à EP10 de [`docs/plan-configuration-endpoint.md`](docs/plan-configuration-endpoint.md)
(maquette « Contrats de service », options a et a2).

| ID       | Comportement                                                                                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EP1      | Méthode, adresse, nom, description et étiquettes modifiés sur place ; enregistrement automatique, seul un échec se montre (« Non enregistré »).                  |
| EP2      | Paramètres de requête décrits ; paramètres de chemin tirés de l'adresse (`/orders/:id`).                                                                         |
| EP3      | Corps JSON, XML, texte ou formulaire, en variantes nommées : la sélectionnée part à l'envoi.                                                                     |
| EP4, EP5 | En-têtes décrits et en-têtes hérités ; authentification héritée du dossier ou de la collection, aucune, Basic, Bearer ou clé d'API, avec une note.               |
| EP6, EP7 | Documentation en Markdown ; réglages (délai, redirections, encodage) hérités ou propres.                                                                         |
| EP8, EP9 | Réponses attendues : ajouter, dupliquer, supprimer avec « Annuler », modifier (code, texte, nom, description, en-têtes, corps) ou reprendre la dernière réponse. |
| EP10     | Un endpoint créé depuis un contrat reçoit ses paramètres de chemin et une réponse attendue par code documenté.                                                   |

### Format des fichiers : OpenCollection

Cas S1 à S8 de [`docs/plan-opencollection.md`](docs/plan-opencollection.md). Les fichiers d'un
projet suivent strictement [OpenCollection](https://spec.opencollection.com) 1.0.0 : chaque
fichier écrit est validé contre le schéma officiel, conservé dans
[`docs/opencollection/`](docs/opencollection/opencollection-v1.0.0.schema.json), et rien n'est
écrit s'il ne l'est pas.

```text
boutique-tests/
  opencollection.yml      racine : nom, extensions.arnod (identifiant, ordre des environnements)
  environments/local.yml  variables ; une variable locale est une variable secrète
  contracts/petstore.yaml contrats OpenAPI, tels quels
  Clients/lister.yml      une requête : info, http, runtime.assertions, settings
```

| ID     | Comportement                                                                                                                                   |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| S1, S5 | Un projet est un dossier contenant `opencollection.yml` ; une collection Bruno s'ajoute comme projet existant.                                 |
| S2     | Enregistrer ne change que ce qu'Arnod gère : scripts, exemples, documentation, descriptions, autres authentifications et corps sont conservés. |
| S3     | Assertions avec les 28 opérateurs d'OpenCollection et de Bruno (`eq`, `lt`, `isDefined`, `between`…), activables une à une.                    |
| S6     | Un projet d'une version précédente d'Arnod (`arnod.yml`) est converti à l'ouverture, une fois, sans perte.                                     |
| S7     | Lien au contrat écrit en étiquette (`contract:contracts/petstore.yaml#GET /pets`).                                                             |
| S8     | Paramètres de chemin (`:id`) remplacés à l'envoi.                                                                                              |

Pile : [Tauri 2](https://v2.tauri.app) (cœur Rust, WebView2 sous Windows, WebKitGTK sous
Linux), Vue 3, TypeScript strict, Vite, Pinia. Les règles d'architecture et les conventions
sont dans [`CLAUDE.md`](CLAUDE.md).

## Prérequis

- Node.js 22.23.4 ou plus récent (24 : 24.22.1, 26 : 26.12.1), minimum exigé par webdriverio.
- Rust stable 1.92 ou plus récent (`rustup`).
- **Windows** : Microsoft C++ Build Tools et WebView2 (présent sur Windows 10 22H2 et 11).
- **Linux** (Debian/Ubuntu) :

  ```sh
  sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev librsvg2-dev
  ```

## Développement

```sh
npm ci
npm run tauri dev
```

| Commande                                    | Rôle                                                              |
| ------------------------------------------- | ----------------------------------------------------------------- |
| `npm run check`                             | Toutes les vérifications de la CI hors build, avant chaque commit |
| `npm test`                                  | Tests frontend (Vitest)                                           |
| `npm run lint` / `npm run typecheck`        | ESLint / vue-tsc                                                  |
| `npm run format` / `npm run format:check`   | Prettier                                                          |
| `cargo test` (dans `src-tauri/`)            | Tests du cœur Rust                                                |
| `cargo clippy --all-targets -- -D warnings` | Lint Rust, zéro avertissement                                     |

## Build

```sh
npm run tauri build
```

| Système | Paquet produit                                                            |
| ------- | ------------------------------------------------------------------------- |
| Windows | `src-tauri/target/release/bundle/nsis/Arnod_<version>_x64-setup.exe`      |
| Linux   | `src-tauri/target/release/bundle/appimage/Arnod_<version>_amd64.AppImage` |

La CI construit les deux paquets à chaque pull request et les publie comme artefacts
(onglet **Actions** › exécution › **Artifacts**).

### Taille des paquets (cible N3 : installeur < 15 Mo)

| Paquet                    | Taille                         | Mesure                           |
| ------------------------- | ------------------------------ | -------------------------------- |
| Installeur Windows (NSIS) | **1,17 Mo** (1 167 097 octets) | CI `windows-latest`, v0.0.1      |
| AppImage Linux            | 80,4 Mo (76,6 Mio)             | Ubuntu 24.04, build local v0.0.1 |

1 Mo = 1 000 000 octets. La CI recalcule ces tailles à chaque build (résumé de
l'exécution) et échoue si l'installeur Windows dépasse 15 Mo (`scripts/bundle-size.mjs`).
L'AppImage embarque WebKitGTK et ses dépendances, d'où sa taille ; la cible N3 vise
l'installeur Windows, qui s'appuie sur le WebView2 du système.

## Publier une version

Les versions suivent [SemVer](https://semver.org/lang/fr/). `Develop` reçoit les pull requests,
`main` porte les versions publiées. **Chaque fusion dans `main` publie une version** : rien à
faire à la main.

1. **Fusionner `Develop` dans `main`** avec un commit de merge.
2. **La CI choisit la version** (job « Version à publier » de `build.yml`,
   `scripts/release-version.mjs`) : celle des fichiers si son tag `vX.Y.Z` n'existe pas encore,
   sinon la suivante libre (0.1.0 → 0.1.1 ; 0.2.0-beta.1 → 0.2.0-beta.2 ; 0.2.0-beta9 →
   0.2.0-beta9.1). Dans ce second cas, elle
   l'écrit dans les dix sources (`scripts/set-version.mjs`) et commite `chore: version X.Y.Z` sur
   `main`. Elle pose le tag `vX.Y.Z` avant les builds.
3. **La CI publie la release** : build, tests, contrôle tag = version, puis release GitHub avec
   l'installeur Windows, l'AppImage, leurs signatures (`.sig`), le manifeste `latest.json` et des
   notes générées à partir des pull requests. Une version avec suffixe (`0.2.0-beta.1`) publie une
   préversion, proposée seulement sur le canal « Préversions ». Ne pas créer la release à la main ;
   si elle existe déjà, la CI y ajoute les paquets.
4. **Fusionner `main` dans `Develop`** après une publication où la CI a changé la version, pour
   que `Develop` reprenne son commit `chore: version`.

Pour une version mineure ou majeure, ou une préversion, la choisir avant la fusion, par une pull
request vers `Develop` (`chore: version X.Y.Z`) : `node scripts/set-version.mjs X.Y.Z` l'écrit
dans les dix sources (`package.json`, `package-lock.json`, les trois `Cargo.toml`, `Cargo.lock`,
`tauri.conf.json`) ; `node scripts/check-version.mjs` vérifie qu'elles concordent, et
`npm run check` et la CI le lancent aussi.

Si un job échoue, **relancer l'exécution** (les jobs en échec ou toute l'exécution) republie la
même version : le tag est déjà posé.
Deux fusions rapprochées passent une à une ; si `main` a avancé entre-temps, seule l'exécution du
dernier commit publie (elle contient les deux). Un tag `vX.Y.Z` poussé à la main publie aussi
(préversion depuis une autre branche, par exemple). Si `main` est un jour protégée, autoriser
GitHub Actions à y pousser, sinon la CI ne peut pas commiter la version suivante.

### Clé de signature des mises à jour

Arnod installe ses nouvelles versions lui-même (Préférences → Mises à jour) et refuse tout paquet
qui n'est pas signé par la clé du projet. À préparer une fois, avant la première release :

1. Générer la paire de clés : `npm run tauri signer generate -- -w ~/.tauri/arnod.key` (un mot de
   passe est demandé). Ce n'est pas un certificat : rien à acheter.
2. Copier la **clé publique** (`~/.tauri/arnod.key.pub`) dans `plugins.updater.pubkey` de
   `src-tauri/tauri.conf.json`, par une pull request. Elle n'a rien de secret ; seules les versions
   qui l'embarquent savent installer les suivantes.
3. Ajouter les secrets du dépôt `TAURI_SIGNING_PRIVATE_KEY` (contenu de `~/.tauri/arnod.key`) et
   `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Sans eux, la CI refuse de publier une version.
4. Garder la clé privée et son mot de passe aussi dans un gestionnaire de mots de passe : perdue,
   plus aucun poste installé n'accepterait de mise à jour automatique (réinstallation à la main).

## Installation

### Windows, sans droits administrateur

1. Télécharger `Arnod_<version>_x64-setup.exe` depuis les
   [releases](https://github.com/juliencorre/Arnod/releases) et le lancer depuis un compte
   standard. L'installeur est en mode `currentUser` : il ne demande pas d'élévation UAC.
2. SmartScreen peut afficher « Windows a protégé votre ordinateur », l'exécutable n'étant pas
   signé : **Informations complémentaires › Exécuter quand même**.
3. Arnod est installé dans **`%LOCALAPPDATA%\Arnod`** avec un raccourci dans le menu Démarrer.
   (Le PRD, N2, visait `%LOCALAPPDATA%\Programs\Arnod` : le modèle NSIS de Tauri 2 en mode
   `currentUser` impose `%LOCALAPPDATA%\<productName>` et n'offre aucune option pour le
   changer, hormis un modèle `.nsi` complet personnalisé.)
4. Désinstallation : **Paramètres › Applications › Arnod › Désinstaller** (sans droits
   administrateur, l'entrée est enregistrée dans `HKCU`).

WebView2 : s'il est absent, l'installeur télécharge son bootstrapper (connexion requise).
Pour un poste hors ligne, passer `bundle.windows.webviewInstallMode` à `embedBootstrapper`
dans `src-tauri/tauri.conf.json` (+1,8 Mo).

Installation silencieuse : `Arnod_<version>_x64-setup.exe /S`.

### Linux (AppImage)

Télécharger `Arnod_<version>_amd64.AppImage` depuis les
[releases](https://github.com/juliencorre/Arnod/releases), puis :

```sh
chmod +x Arnod_<version>_amd64.AppImage
./Arnod_<version>_amd64.AppImage
```

Aucun droit root n'est nécessaire. Sans FUSE (conteneurs, certaines distributions),
lancer avec `APPIMAGE_EXTRACT_AND_RUN=1`.

### Ligne de commande `arnod run`

`arnod` joue les tests d'un projet hors de l'application, avec le même moteur
([`docs/plan-v2.md`](docs/plan-v2.md), lot D). C'est un exécutable autonome : ni installation à
part, ni droits administrateur, ni Docker.

- **Windows** : livré avec l'application dans `%LOCALAPPDATA%\Arnod\bin\arnod.exe` ; l'installeur
  ajoute ce dossier au `PATH` de l'utilisateur (un nouveau terminal le voit).
- **Linux** : `arnod-linux-x86_64.tar.gz` de la release, un exécutable lié statiquement (aucune
  bibliothèque du système, sans coffre) : `tar -xzf arnod-linux-x86_64.tar.gz && ./arnod --version`.

Depuis le dossier du projet (celui qui contient `opencollection.yml`) :

```sh
arnod run "commandes/v2" --env "Recette fonctionnelle" --rapport junit,allure,html
arnod run --etiquette smoke --env "Recette fonctionnelle"
ARNOD_VAR_token=… arnod run "paiements"
arnod run --help
```

Une ligne par test, un résumé, les rapports dans `rapports/` (`--rapports <dossier>` pour un autre)
et un code de sortie : 0 tout a réussi, 1 au moins un test en échec, 2 commande invalide (projet,
cible ou environnement introuvable, variable manquante). Une variable locale ou un secret se
donne par `ARNOD_VAR_<nom>`, sinon la valeur du poste est prise ; rien n'est écrit hors du dossier
des rapports. Dans Arnod, « Copier la commande » du menu ⋯ d'un test ou d'un dossier donne la
commande avec l'environnement actif.

### Travailler en équipe (Git)

Un projet se relie à un dépôt GitHub, GitLab ou à une adresse Git par « Partager avec l'équipe… »,
dans son menu « ⋯ » ([`docs/plan-v2.md`](docs/plan-v2.md), lots E et F) ; ses échanges se lisent
ensuite en bas de la fenêtre. Arnod récupère toujours avant d'envoyer, fusionne élément par élément ce qui ne se chevauche pas et ne demande un choix que pour
un élément changé des deux côtés. Les secrets et l'état du poste ne voyagent jamais ; le jeton du
compte est rangé dans le coffre du système. Les échanges passent par le proxy et les autorités
configurés dans Arnod.

## Vérifications

La CI (`.github/workflows/build.yml`, Windows et Linux) exécute lint, format, typecheck,
Vitest, clippy, `cargo test`, le build puis un test de fumée :

- **Windows** (`scripts/smoke-windows.ps1`) : manifeste de l'installeur en `asInvoker`
  (aucune élévation demandée), installation silencieuse dans `%LOCALAPPDATA%\Arnod`,
  raccourci du menu Démarrer, entrée de désinstallation dans `HKCU`, lancement, attente de
  « Bienvenue dans Arnod » dans la page (UI Automation), capture publiée en artefact,
  fermeture par la croix (code 0), désinstallation silencieuse.
- **Linux** (`scripts/smoke-linux.sh`) : AppImage construit sur Ubuntu 22.04, lancé sous
  Xvfb, capture d'écran publiée en artefact, fermeture par `Ctrl+Q` (code 0).
- **E2E** (`e2e/`, voir [`e2e/README.md`](e2e/README.md)) : parcours complets sur
  l'application réelle (binaire debug, cœur Rust, vrai disque) via `tauri-driver`, sous Xvfb,
  en thème clair puis sombre ; captures publiées en artefact.

Lancer les tests e2e en local (Linux) :

```sh
sudo apt install webkit2gtk-driver xvfb
cargo install tauri-driver --locked
npm run build:e2e                      # binaire debug avec l'interface embarquée
xvfb-run -a npm run test:e2e           # ARNOD_E2E_THEME=dark pour le thème sombre
```

Restent à vérifier à la main (le runner Windows CI est administrateur) :

- [ ] Installation et désinstallation sur un **compte Windows standard**, sans invite UAC.
- [ ] Installation sur un Windows 10 sans WebView2.
- [ ] Démarrage à froid < 2 s (N4) et mémoire au repos < 150 Mo (N5) sur le poste de référence.

## Contribuer

Arnod cherche des contributrices et des contributeurs : code Rust ou Vue, tests, documentation,
traductions, retours d'usage. Commencez par le [guide de contribution](CONTRIBUTING.md) et les
issues [`good first issue`](https://github.com/juliencorre/Arnod/labels/good%20first%20issue).
Le [code de conduite](CODE_OF_CONDUCT.md) s'applique à tous les espaces du projet ; une faille de
sécurité se signale selon [SECURITY.md](SECURITY.md). Les plans de travail sont dans
[`docs/`](docs/README.md).

## Licence

[MIT](LICENSE)
