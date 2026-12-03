# Étude - Parcours utilisateurs : moins de clics, des écrans plus clairs

**Version** 0.2 · **Date** 2026-12-02 · **Statut** Étude revue (§ 12), décisions à prendre (§ 9) ·
**Base** code de la branche principale au 2 décembre 2026 (V4 livrée, plan de qualité du MVP en
cours)

Cette étude recense tous les parcours de l'application telle qu'elle est livrée, décrit pour chacun
les actions qui mènent à son objectif (§ 4), puis reprend chaque parcours étape par étape pour
proposer ce qui réduit le nombre de clics (§ 5 et 6) et dire ce que cela change à l'écran (§ 7).

Une contrainte pèse autant que le nombre de clics : un écran reste lisible. Une proposition qui
gagne un clic en ajoutant un bouton permanent n'est retenue que si elle retire autre chose. La
plupart des gains viennent au contraire de ce qu'on enlève : un choix inutile, un détour par un
autre écran, une aide affichée en permanence, un doublon.

La version 0.2 intègre une revue critique de la version 0.1 (§ 12) : plusieurs propositions ont été
corrigées ou retirées parce qu'elles affaiblissaient un garde-fou, cassaient un cas d'usage ou
reposaient sur un fait faux ; quatre parcours oubliés ont été ajoutés (N1 à N4).

## 1. Méthode

- **Source.** Gabarits Vue et stores de `src/`, cœur (`src-tauri/core/`) pour les règles, confirmés
  par `e2e/arnod.e2e.ts` quand un scénario pilote le parcours, et par l'aperçu Playwright
  (`scripts/apercu.mjs`, faux cœur, 1280 × 775) pour une vingtaine d'écrans. Ce qui n'existe que
  dans un plan n'est pas compté.
- **Notation.** C clic, S saisie (un champ rempli, collage compris), T touche ou combinaison,
  N sélecteur natif du système, G glisser. Une liste déroulante native compte 2 C. Le survol qui
  fait paraître un bouton n'est pas compté.
- **Chemin compté.** Le plus courant à la souris, depuis l'endroit où l'utilisateur se trouve
  naturellement (barre latérale, onglet ouvert) ; l'équivalent au clavier est donné à part.
- **Fréquence.** Q : plusieurs fois par jour ; R : chaque semaine ; r : installation, réglage,
  migration. Elle pondère les priorités (§ 8).
- **Limites.** Rien n'a été exécuté dans l'application réelle. Le focus initial des fenêtres
  (`showModal` sans `autofocus`) est supposé sur le premier champ. Les nombres de contrôles visibles
  sont approchés d'après les gabarits et les captures de l'aperçu.

## 2. Règles pour arbitrer entre clics et clarté

Ces règles servent à juger chaque proposition. Elles complètent celles du design system (un seul
bouton plein par vue, échelles de `src/styles.css`) sans les remplacer.

| Règle | Énoncé                                                                                                                                                                                       | Effet sur l'écran                                           |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| C1    | Une action fréquente se fait sur l'objet, en un clic visible : sur la ligne active ou au focus, jamais seulement dans un menu ⋯.                                                             | Ajoute un bouton sur l'objet, retire un détour par un menu. |
| C2    | Une action rare va dans le menu ⋯ ou dans la palette (Ctrl+K), pas à l'écran.                                                                                                                | Retire des boutons.                                         |
| C3    | Un bon défaut vaut mieux qu'un choix : ce que l'utilisateur prend neuf fois sur dix est pré-choisi (environnement actif, workspace courant, dossier de l'onglet actif, nom tiré du contenu). | Retire un choix.                                            |
| C4    | On reste où l'on est : une action ne change d'onglet ou d'écran que si son résultat est ailleurs, et le retour coûte alors un clic.                                                          | Retire des allers-retours.                                  |
| C5    | Affiché au besoin : un champ rare et vide se replie derrière « + » ; une aide permanente devient celle de l'état vide ou une infobulle ; un onglet rarement utilisé passe dans « Plus ▾ ».   | Retire des lignes et des onglets.                           |
| C6    | Un endroit et un nom par action : un doublon se supprime au lieu d'ajouter un troisième chemin.                                                                                              | Retire des boutons.                                         |
| C7    | Le nom vient du contenu : on crée d'abord, on nomme sur place ensuite, jamais par une fenêtre avant de créer.                                                                                | Retire une fenêtre.                                         |
| C8    | Ce qui a été ouvert, déplié ou choisi le reste : sous-onglet, dossier déplié, Liste ou Schéma, filtre.                                                                                       | Retire des clics répétés.                                   |

**Budget d'un écran** (règle C5) : sous la barre des zones, au plus deux rangées d'onglets visibles
en même temps ; aucun texte d'aide permanent hors d'un état vide ; un seul bouton plein ; environ 25
contrôles au plus, listes non comprises.

## 3. Carte des parcours

77 parcours : 73 relevés en cinq familles qui suivent les pages de la maquette, et quatre ajoutés
par la revue (N1 à N4). « Coût actuel » : chemin le plus
courant (§ 4) ; « Coût visé » : après les propositions des § 5 et 6.

| ID    | Parcours                                                                           | Fréq. | Coût actuel                                                              | Coût visé                                                        |
| ----- | ---------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| **D** | **Démarrer** (0.3, 2.1 à 2.3, 4.4)                                                 |       |                                                                          |                                                                  |
| D1    | Créer le premier projet                                                            | r     | 2 C + 1 S                                                                | 2 C + 1 S, formulaire plus court                                 |
| D2    | Essayer une étape sans projet                                                      | Q     | 1 C + 1 S ; essai suivant 3 C + 1 S + 1 T                                | 1 C + 1 S ; essai suivant 1 S + 3 T                              |
| D3    | Coller une commande cURL                                                           | R     | 1 C + 1 S                                                                | 1 C + 1 S                                                        |
| D4    | Parcourir le catalogue des étapes                                                  | r     | 2 C, saisie en cours perdue                                              | 2 C, saisie gardée                                               |
| D5    | Généraliser le chemin d'un essai                                                   | R     | 1 C                                                                      | 1 C                                                              |
| D6    | Faire d'un essai un test                                                           | R     | 2 C + 1 S ; vers un autre projet + 4 C par requête                       | 3 C sans saisie, tout projet                                     |
| D7    | Ranger les essais dans un projet                                                   | R     | 3 C, menu au survol                                                      | 3 C, visibles                                                    |
| D8    | Transférer une requête vers les templates                                          | r     | 2 C                                                                      | 2 C                                                              |
| D9    | Importer (Bruno, OpenCollection, OpenAPI)                                          | r     | 2 à 3 C + 1 N ; impossible dans un projet non vide                       | 3 C + 1 N, aussi dans un projet non vide                         |
| D10   | Reprendre les scripts signalés par l'import                                        | r     | 2 C par script                                                           | 1 C par script                                                   |
| D11   | Repartir après un démarrage en erreur                                              | r     | 1 C                                                                      | Entrée                                                           |
| **O** | **Organiser et naviguer** (1.1 à 1.6)                                              |       |                                                                          |                                                                  |
| O1    | Créer un projet                                                                    | r     | 2 C + 1 S ; 4 C + 1 S depuis un projet ouvert                            | 2 à 3 C + 1 S partout                                            |
| O2    | Inscrire un projet existant                                                        | r     | 2 C + 1 N, projet non ouvert                                             | 1 à 2 C + 1 N, projet ouvert                                     |
| O3    | Ouvrir un projet, changer de workspace                                             | Q     | 1 C ; changer de workspace masque les onglets                            | 1 C, onglets gardés                                              |
| O4    | Voir « Tous les projets »                                                          | R     | 2 C ou Ctrl+0                                                            | 2 C ou Ctrl+0, lignes ouvrables                                  |
| O5    | Ajouter un projet à un workspace                                                   | r     | 2 à 3 C, six chemins                                                     | 2 à 3 C, quatre chemins                                          |
| O6    | Créer un workspace et le remplir                                                   | r     | 5 C + 1 S + 1 T                                                          | 2 C + 1 S + 1 T                                                  |
| O7    | Renommer, colorer, supprimer un workspace                                          | r     | 3 C + 1 S, trois façons de renommer                                      | 3 C + 1 S, une seule façon                                       |
| O8    | Gérer les workspaces                                                               | r     | 2 C, écran sans barre latérale                                           | 2 C (écran gardé)                                                |
| O9    | Retirer, oublier, régler un projet                                                 | r     | 2 à 3 C                                                                  | 2 C                                                              |
| O10   | Parcourir la barre latérale d'un projet                                            | Q     | 2 à 6 C de dépliage à chaque lancement                                   | 0                                                                |
| O11   | Filtrer le référentiel                                                             | Q     | 1 C + 1 S                                                                | 1 S                                                              |
| O12   | Afficher une section masquée ; projet sans onglet                                  | r     | 2 C ; rouvrir un élément : 2 à 4 C                                       | 2 C ; rouvrir : 1 C                                              |
| O13   | Rechercher (Ctrl+K)                                                                | Q     | 1 T + 1 S + 1 T, portée figée                                            | idem, portée changeable, commandes                               |
| O14   | Gérer les onglets                                                                  | Q     | 1 C                                                                      | 1 C (+ clic du milieu)                                           |
| O15   | Diviser, déplacer, agrandir une zone                                               | R     | 1 C ou 1 G                                                               | 1 C ou 1 G                                                       |
| O16   | Détacher, rattacher                                                                | R     | 1 C                                                                      | 1 C                                                              |
| O17   | Placer le résultat, masquer la barre latérale                                      | R     | 1 T                                                                      | 1 T                                                              |
| O18   | Régler ses préférences                                                             | r     | 1 T + 2 C                                                                | 1 T + 1 C                                                        |
| **S** | **Services, environnements, authentification, équipe** (3.1 à 3.4, 7.1)            |       |                                                                          |                                                                  |
| S1    | Ajouter un contrat                                                                 | R     | coller 3 C + 1 S ; fichier 2 C + 1 N                                     | coller 2 C + 1 S                                                 |
| S2    | Lire un contrat                                                                    | R     | 1 C                                                                      | 1 C, en-tête allégé                                              |
| S3    | Créer les requêtes des opérations                                                  | R     | 1 C (onglet) ; 3 C (barre latérale, à chaque session)                    | 1 C partout                                                      |
| S4    | Exécuter le contrat, lire un écart                                                 | R     | 1 C (onglet) ; 2 C (barre latérale)                                      | 1 C partout                                                      |
| S5    | Supprimer un contrat                                                               | r     | 2 C                                                                      | 2 C ou Suppr                                                     |
| S6    | Configurer un endpoint                                                             | R     | réponse attendue depuis la dernière réponse : 4 C                        | 2 C                                                              |
| S7    | Transférer un endpoint au référentiel                                              | R     | 2 C, puis chercher le test                                               | 3 C, test ouvert en 1 C                                          |
| S8    | Changer l'environnement actif                                                      | Q     | 2 C, depuis la barre latérale seulement                                  | 2 C, depuis l'en-tête de la requête                              |
| S9    | Ajouter une variable d'environnement                                               | R     | partagée 4 C + 2 S ; locale ≈ 7 C + 2 S ; inconnue 3 C + 1 S             | 3 C + 2 S ; 3 C + 2 S ; 1 C + 1 S                                |
| S10   | Créer un environnement et l'utiliser                                               | r     | 5 C + 1 S                                                                | 3 C + 1 S                                                        |
| S11   | Réordonner, copier des environnements                                              | r     | 1 G ; copier 3 C + 1 C par environnement                                 | 1 G ; copier 2 C                                                 |
| S12   | Envoyer vers un environnement protégé                                              | R     | + 1 C à chaque envoi                                                     | + 1 C par envoi (garde-fou gardé)                                |
| S13   | Authentifier une requête, ranger un secret                                         | R     | 4 C + 1 S ; « Hériter » à poser à la main (3 C)                          | 4 C + 1 S ; « Hériter » d'office quand la requête vise le projet |
| S14   | Régler OAuth 2 pour le projet                                                      | r     | ≈ 5 C + 3 S, puis 3 C par requête                                        | ≈ 5 C + 3 S, puis 0                                              |
| S15   | Voir ou vider les cookies                                                          | r     | 2 C                                                                      | 2 C                                                              |
| S16   | Relier un projet à un dépôt                                                        | r     | 4 C + 1 S                                                                | 3 C + 1 S                                                        |
| S17   | Récupérer, envoyer                                                                 | Q     | récupérer 3 C ; envoyer 2 C                                              | récupérer 1 C ; envoyer 2 C                                      |
| S18   | Régler un conflit d'équipe                                                         | R     | 4 C pour un élément                                                      | 2 C                                                              |
| S19   | Renseigner les secrets manquants                                                   | r     | 3 à 4 C + 1 S par secret                                                 | 1 C + 1 S, puis Tab + S                                          |
| S20   | Lire l'historique de l'équipe                                                      | r     | 2 C                                                                      | 2 C                                                              |
| **T** | **Construire des tests** (4.1 à 4.9)                                               |       |                                                                          |                                                                  |
| T1    | Créer un test                                                                      | Q     | 2 C, puis 3 C + 1 S pour le nommer                                       | 2 C + 1 S                                                        |
| T2    | Ajouter une étape                                                                  | Q     | 1 C + 1 S ; étape POST avec corps JSON 7 C + 2 S                         | 1 C + 1 S ; 3 C + 2 S                                            |
| T3    | Passer une valeur d'une étape à l'autre                                            | Q     | 3 C après un envoi, 4 C + 2 S sinon ; relue sans proposition             | 3 C ; relue par complétion                                       |
| —     | _Scénario : test de 3 étapes, l'étape 1 crée une commande, l'étape 3 relit son id_ | Q     | 17 C + 7 S                                                               | 8 C + 7 S                                                        |
| T4    | Créer un dossier ou une requête libre                                              | R     | 3 C + 1 S, dans une fenêtre                                              | 2 C + 1 S, sur place                                             |
| T5    | Renommer, supprimer, annuler                                                       | R     | renommer 3 C + 1 S ; supprimer 2 C                                       | renommer 1 C + 1 S depuis l'onglet ; 2 C                         |
| T6    | Réordonner                                                                         | R     | 1 G ; racine impossible                                                  | 1 G partout                                                      |
| T7    | Copier ou déplacer                                                                 | R     | 4 C ; dupliquer un test 4 C                                              | 4 C ; dupliquer 2 C                                              |
| T8    | Agir sur plusieurs éléments                                                        | R     | n Ctrl+clics + 1 C                                                       | n Ctrl+clics + 1 C                                               |
| T9    | Étiqueter                                                                          | R     | 1 C + 1 S par étiquette                                                  | 1 C + n S                                                        |
| T10   | Composer un test (natures, Liste, Schéma)                                          | R     | insérer une condition 2 C + 1 G ; modifier une étape 2 C + 1 C de retour | 2 C ; 1 double-clic                                              |
| T11   | Jouer une requête sur un jeu de données                                            | r     | ≈ 11 C + 6 S (2 colonnes, 3 cas)                                         | 2 C + 6 S                                                        |
| T12   | Avant / Après d'un dossier                                                         | r     | 4 C + 1 S, entrée cachée dans une note                                   | 3 C + 1 S                                                        |
| T13   | Propriétés d'un dossier                                                            | r     | 5 C + 2 S                                                                | 4 C + 2 S                                                        |
| T14   | Créer et utiliser un template                                                      | r     | créer 2 C ; utiliser 4 à 6 C                                             | créer 2 C ; utiliser 3 C                                         |
| **E** | **Envoyer, vérifier, exécuter** (5.1 à 5.3, 4.1-e)                                 |       |                                                                          |                                                                  |
| E1    | Écrire et envoyer une requête                                                      | Q     | 3 C + 1 S ; requête libre 4 C + 2 S + 1 T                                | 1 double-clic + 1 S + 1 T ; 2 C + 1 S + 1 T                      |
| E2    | Copier la requête en cURL                                                          | R     | 2 C                                                                      | 1 C                                                              |
| E3    | Lire la réponse                                                                    | Q     | 1 C de plus à chaque retour sur l'onglet                                 | 0                                                                |
| E4    | Faire d'une valeur une assertion                                                   | Q     | 3 C + 1 S (JSONPath)                                                     | 3 C                                                              |
| E5    | Ajouter les assertions proposées                                                   | R     | 3 C                                                                      | 2 C                                                              |
| E6    | Lire un échec, l'ignorer, retirer l'assertion                                      | Q     | 1 C, mais pas depuis l'onglet « Assertions »                             | 1 C partout, « Annuler »                                         |
| E7    | Comprendre un échec réseau (certificat)                                            | r     | 3 C, fermer, renvoyer                                                    | 2 C (faire confiance, renvoyer)                                  |
| E8    | Régler un conflit avec le disque                                                   | r     | 1 à 2 C                                                                  | 1 à 2 C                                                          |
| E9    | Exécuter et lire un run                                                            | Q     | test 2 C ; réponse d'une ligne : renvoyer la requête                     | 1 C ; 1 C, sans renvoi                                           |
| E10   | Copier la commande `arnod run`                                                     | r     | 2 C, commande liée au dossier courant                                    | 2 C, commande complète                                           |
| **N** | **Parcours ajoutés par la revue** (§ 12)                                           |       |                                                                          |                                                                  |
| N1    | Déboguer l'étape N d'un test                                                       | R     | N étapes envoyées une à une : 2 N C                                      | 2 C                                                              |
| N2    | Retrouver les valeurs extraites après un redémarrage                               | R     | 2 à 4 C                                                                  | 1 C                                                              |
| N3    | Travailler avec le résultat sur un second écran                                    | R     | allers-retours entre fenêtres                                            | 0                                                                |
| N4    | Enregistrer par réflexe (Ctrl+S)                                                   | Q     | sans effet dans une requête                                              | 1 T                                                              |

## 4. Parcours et actions, tels qu'ils sont aujourd'hui

Chaque parcours donne son repère d'écran, sa fréquence, son coût, ses points d'entrée, puis les
actions du chemin le plus courant. Les références de code renvoient à `src/components/` sauf
mention contraire ; « e2e l. N » renvoie à `e2e/arnod.e2e.ts`.

### 4.1 Démarrer

**D1 · Créer le premier projet** · 2.1-a, 2.1-a bis · r · **2 C + 1 S**
Entrées : carte « Créer un projet » de l'accueil ; ensuite « Nouveau projet » de « Tous les
projets », « + Nouveau projet » d'un workspace, « Créer un nouveau projet » de la fenêtre
« Ajouter un projet ».

1. C dans « Nom du projet » (le focus est sur l'entrée d'essai).
2. S du nom ; le dossier est proposé par le cœur.
3. C « Créer le projet » : la vue « Par où commencer ? » (4 cartes) s'ouvre, avec une notification
   « Ranger dans un workspace… ».

Options : « Changer » le dossier (N) ; « + Ajouter à un workspace ▾ » (2 C avant d'atteindre le
champ s'il n'existe aucun workspace). Clavier : 4 Tab, S, Entrée. Code :
`projects/ProjectForm.vue:135-282`, `composables/useProjectActions.ts:55` ; e2e l. 328.

**D2 · Essayer une étape sans projet** · 2.1-a, 2.2-a · Q · **1 C + 1 S**
Entrées : accueil (focus déjà dans l'entrée), « Tous les projets ».

1. S : coller l'adresse ; la nature REST est reconnue, son formulaire s'ouvre et les cartes de
   l'accueil se replient en une ligne.
2. C « Envoyer » : l'essai est rangé dans « Non classés », sous le contrat déduit de son serveur, et
   s'ouvre dans l'éditeur complet ; notification sans action.

Clavier : Ctrl+V, Entrée. Essai suivant depuis « Non classés » : sélecteur, « Tous les projets »,
entrée, collage, Entrée (3 C + 1 S + 1 T). Une adresse sans `https://` n'est pas reconnue. Code :
`home/TryStep.vue:92-231` ; e2e l. 1277.

**D3 · Coller une commande cURL** · 2.1-a sexies · R · **1 C + 1 S**

1. S : coller la commande ; l'entrée garde l'adresse, méthode, en-têtes et corps remplissent le
   formulaire ; une note dit ce qui est repris, le jeton sorti en `{{token}}` et les options
   ignorées.
2. C « Envoyer » ; le jeton ne va au coffre qu'à ce moment.

Le texte collé n'est plus visible ensuite ; Échap efface aussi le jeton. Code :
`home/TryStep.vue:99-127` ; e2e l. 2079.

**D4 · Parcourir le catalogue des étapes** · 4.4-c, 4.4-d · r · **2 C aller-retour**

1. C « Parcourir le catalogue… » : la vue remplace tout l'écran, sans barre latérale.
2. C sur une nature (REST, seule, déjà choisie) : fiche en lecture seule, sans « Essayer ».
3. C « ← Retour » : ce qui était tapé dans l'entrée d'essai est perdu.

Code : `steps/StepsCatalog.vue:23-80`, `layout/AppShell.vue:164` ; e2e l. 1262.

**D5 · Généraliser le chemin d'un essai** · 2.2-c · R · **1 C**
Un bandeau paraît sous l'adresse d'une requête liée quand le cœur reconnaît un identifiant dans le
chemin (`/orders/42/tracking`).

1. C « Généraliser » (placé après « Garder tel quel ») ; notification sans « Annuler ».

Code : `workbench/TrialGeneralize.vue:56-68` ; e2e l. 1370.

**D6 · Faire d'un essai un test** · 2.2-b · R · **2 C + 1 S**
Entrées : carte « Requête au point ? », en bas de l'éditeur de toute requête liée ; glisser l'essai
dans un test.

1. C « Transférer au référentiel de tests ».
2. S du nom (prérempli « Essai N ») ; « Ranger dans » ne liste que les dossiers de « Non classés ».
3. C « Transférer » ; notification sans « Ouvrir » ni « Annuler ».

Le test reste dans « Non classés » et n'est plus lié au contrat : le rangement des essais (D7) ne
l'emporte plus ; il faut « Copier ou déplacer… » requête par requête (4 C chacune). Code :
`workbench/TrialTransfer.vue:37-248` ; e2e l. 1378.

**D7 · Ranger les essais dans un projet** · 2.2-d · R · **3 C**
Entrée unique : ⋯ du contrat déduit dans « Non classés », visible au survol.

1. C ⋯.
2. C « Ranger dans un projet… ».
3. C « Ranger » : projet (premier du catalogue) et contrat (copie) sont préremplis ; la
   notification propose « Annuler ».

Sans autre projet, la liste est vide et « Ranger » désactivé, sans explication. Code :
`contracts/ContractsSection.vue:230`, `contracts/FileTrialsDialog.vue:52-125` ; e2e l. 1397.

**D8 · Transférer une requête vers les templates** · 3.2-d · r · **2 C**
Entrée : carte « Requête au point ? », hors « Non classés ».

1. C « Transférer vers les templates » : les valeurs écrites en dur sont proposées comme paramètres,
   cochées.
2. C « Transférer ».

Le texte de la fenêtre parle du « test » alors qu'il s'agit d'une requête. Code :
`workbench/TrialTransfer.vue:87-205`.

**D9 · Importer une collection Bruno, un projet ou un contrat** · 2.3-a, 2.3-b · r ·
**2 C + 1 N** (carte de l'accueil), **3 C + 1 N** ailleurs
Entrées : carte « Importer » de l'accueil (sélecteur direct) ; « Importer… » de « Tous les
projets », de « Ajouter un projet » et d'un projet vide (fenêtre vide d'abord, puis « Choisir un
dossier… »). Aucune entrée dans un projet qui a déjà du contenu.

1. C « Choisir un dossier… » (ou « ou un fichier… »).
2. N : le dossier ou le fichier.
3. C « Importer » : source reconnue, destination, environnements, secrets et scripts sont
   préremplis. Bruno : projet et rapport ouverts ; OpenCollection : projet ajouté ; OpenAPI : onglet
   du contrat.

« Changer… » n'accepte qu'un dossier ; `import/ImportStart.vue` n'est monté nulle part. Code :
`import/ImportDialog.vue:227-415` ; Vitest `tests/import/import.spec.ts` (l'e2e appelle le cœur
directement).

**D10 · Reprendre les scripts signalés par l'import** · 2.3-f · r · **2 C par script**
Entrées : onglet du rapport (ouvert après l'import), « Rapport d'import » du ⋯ du projet.

1. C sur la ligne du script (au-delà de cinq : « … N autres » d'abord).
2. C « Accepter sans ce script » (notification « Annuler ») ou « Remplacer par une assertion… »
   (la requête s'ouvre à la place du rapport, sur une assertion vide).

La ligne choisie au départ n'est pas forcément un script ; après une action, rien ne passe au
suivant. Code : `import/ImportReportTab.vue:200-286` ; e2e l. 2282.

**D11 · Repartir après un démarrage en erreur** · 0.3-b, b bis, b ter · r · **1 C**
L'écran s'affiche seul : cause, ce qui est intact, deux issues (la recommandée d'abord), détails.

1. C sur l'issue recommandée ; aucun focus n'est posé. Un fichier verrouillé est réessayé seul.

« Ouvrir le dossier » figure deux fois pour un verrou ; après « Repartir d'un état vide », le texte
renvoie à « Ouvrir un projet », absent d'une barre latérale vide. Code :
`startup/StartupProblemScreen.vue:91-110` ; e2e l. 3996.

### 4.2 Organiser et naviguer

**O1 · Créer un projet** · 1.1-a · r · **2 C + 1 S** depuis « Tous les projets »

1. C « Nouveau projet » (focus dans le nom).
2. S du nom.
3. C « Créer le projet » ou Entrée : le projet s'ouvre, notification « Ranger dans un
   workspace… ».

Depuis un projet ouvert hors workspace : sélecteur, « Tous les projets », puis 1 à 3 (4 C + 1 S).
Depuis un workspace : « + Ajouter un projet », « Créer un nouveau projet », nom, « Créer »
(3 C + 1 S). Aucun raccourci. e2e l. 328, 429.

**O2 · Inscrire un projet existant** · P12 · r · **2 C + 1 N**
Entrées : « + Ouvrir un projet » de la barre latérale (portée « Tous les projets » seulement),
import (D9).

1. C « + Ouvrir un projet ».
2. N : le dossier ; notification « ajouté à « Tous les projets » ».
3. C sur son nom : le projet n'est pas ouvert d'office (l'import, lui, l'ouvre).

Code : `composables/useProjectActions.ts:97-110`. Aucun e2e ne passe par l'interface.

**O3 · Ouvrir un projet, changer de workspace** · P5 · Q · **1 C**

1. C sur le nom du projet dans la barre latérale (le chevron ne fait que déplier).

Autres entrées : « Ouvrir » d'une carte de workspace, ⋯, Ctrl+K. Une ligne du tableau « Tous les
projets » n'ouvre rien. Choisir un workspace dans le sélecteur remplace la zone de travail par la
vue du workspace : les onglets disparaissent jusqu'à la réouverture d'un projet. Code :
`layout/SidebarProject.vue:149-233`, `stores/navigation.ts:99`.

**O4 · Voir « Tous les projets »** · 1.1-e · R · **2 C** (sélecteur, « Tous les projets ») ou
Ctrl+0
Écran : titre, aide, recherche, « Importer… », « Nouveau projet » (plein), « Essayer une étape »
avec un second bouton plein, tableau (nom, workspaces, « Ajouter à… ▾ », « Oublier ») ; la barre
latérale liste les mêmes projets. e2e l. 560.

**O5 · Ajouter un projet à un workspace** · 1.1-c · r · **2 C** (« Ajouter à… ▾ »)
Six chemins : « Ajouter à… ▾ » de « Tous les projets » (2 C) ; glisser sur le sélecteur (1 G) ;
« + Ajouter un projet » du workspace, cocher, « Ajouter » (3 C) ; ⋯ d'une carte (3 C) ;
notification après création (3 C) ; formulaire de création. Le ⋯ d'un projet de la barre latérale
ne le propose pas. e2e l. 415, 485.

**O6 · Créer un workspace et le remplir** · 1.1-b · r · **5 C + 1 S + 1 T**

1. C sélecteur.
2. C « Nouveau workspace » (focus dans le champ).
3. S du nom, Entrée : le workspace s'ouvre, vide.
4. Puis « + Ajouter un projet », cocher, « Ajouter » (3 C).

e2e l. 373, 415.

**O7 · Renommer, colorer, supprimer un workspace** · 1.1-b bis · r · **3 C + 1 S** (renommer)
Renommer : sélecteur, ⋯ de la ligne (au survol) ou clic droit, « Renommer », fenêtre, S ; ou
« Renommer » de la vue du workspace ; ou le champ de l'écran de gestion. Couleur : 4 C par le
sous-menu. Supprimer : 3 C, sans confirmation, « Annuler ». e2e l. 468, 537.

**O8 · Gérer les workspaces** · 1.1-d · r · **2 C** ou Ctrl+Maj+W
Écran plein, sans barre latérale ni onglets, qui reprend les actions du sélecteur (nom, couleur,
projets, suppression) ; sortie par « Retour ». Code : `manage/ManageScreen.vue`,
`manage/WorkspacesTab.vue`.

**O9 · Retirer ou oublier un projet ; régler le projet** · P7, P11, 3.4-a · r · **2 C**
Retirer : ⋯ du projet, qui n'existe que si le projet est déplié, puis « Retirer de « X » » ;
« Annuler » proposé. Oublier : seulement « Oublier » dans le tableau « Tous les projets ».
Réglages : ⋯, « Réglages du projet… », fenêtre à un seul onglet (Authentification). On ne
renomme ni ne déplace un projet. e2e l. 454, 646.

**O10 · Parcourir la barre latérale d'un projet** · 1.2-a · Q
De haut en bas : sélecteur ; « Projets · N » ; ligne du projet (▶ + ⋯ au survol ou sur le projet
ouvert) ; ligne de la pastille d'environnement ; « Contrats de service » (+) ; « Référentiel de
tests » (+), champ « Filtrer », lignes (⋯ au survol, ▶ et + sur un dossier ordinaire) ; « Plus » ;
autres projets ; « + Ajouter un projet » ; barre d'état. Environ 15 contrôles fixes, plus 1 à 3 par
ligne. L'état déplié (projets, sections, contrats, ressources) n'est gardé qu'en mémoire : à chaque
lancement, il se refait à la main. Code : `layout/AppSidebar.vue`, `layout/SidebarProject.vue`,
`stores/sidebar.ts:43`, `stores/contracts.ts:126`.

**O11 · Filtrer le référentiel** · 1.2-e · Q · **1 C + 1 S**

1. C dans « Filtrer ».
2. S : « 1 sur N », dossiers dépliés ; Échap efface.

Ctrl+F ne vaut que si le focus est déjà dans la barre latérale ; un champ par projet déplié, même
pour cinq requêtes ; les requêtes rangées sous un contrat ne sont pas filtrées. e2e l. 1901.

**O12 · Afficher une section masquée ; projet sans onglet** · 1.2-d, 1.2-d bis · r · **2 C**
« Plus 1 », puis « Afficher » (Templates seulement) ; rien ne remasque une section. Projet vide sans
onglet : quatre cartes (Importer…, + Contrat, + Test, + Environnement). Projet non vide sans
onglet : nom, chemin, deux lignes d'aide et « + Nouveau test » ; rouvrir un élément demande de le
retrouver dans l'arbre (2 à 4 C). Code : `templates/MoreSections.vue:25-45`,
`zones/ProjectWelcome.vue:61-154`.

**O13 · Rechercher (Ctrl+K)** · 1.5-a, 1.5-b · Q · **1 T + 1 S + 1 T**

1. Ctrl+K ; aucun bouton n'ouvre la palette.
2. S d'un nom, d'une adresse ou de `#étiquette`.
3. Entrée (Ctrl+Entrée : dans une autre zone).

Portée : le workspace courant, affichée sans pouvoir la changer ; chercher ailleurs oblige à changer
de workspace, ce qui masque les onglets (O3). e2e l. 3186.

**O14 · Gérer les onglets** · 1.3-a à 1.3-c · Q · **1 C**
Simple clic dans l'arbre : aperçu ; double-clic ou modification : permanent. Fermer : × (onglet
actif ou au survol), Ctrl+W, Suppr ; pas de clic du milieu. « +N » liste les onglets en trop.
Ctrl+Tab suit l'ordre d'utilisation. Menu de l'onglet (clic droit, Maj+F10) : 8 entrées.
e2e l. 2759-2824.

**O15 · Diviser, déplacer, agrandir une zone** · 1.4-a à 1.4-d · R · **1 C** ou **1 G**
◫ (division à droite, dès deux onglets), menu de l'onglet (2 C), glisser sur un bord, menu natif
« Fenêtre › Dispositions ». Poignée : glisser ou flèches. ⤢, sans raccourci, s'il y a plusieurs
zones. e2e l. 672.

**O16 · Détacher et rattacher** · 1.4-e, f, i · R · **1 C**
Zone : ⧉ ou Ctrl+Maj+O. Barre latérale : ⧉ de la poignée (au survol seulement) ou Ctrl+Maj+D.
Résultat : icône de son en-tête. Rattacher : bouton, fermeture de la fenêtre ou menu natif.
e2e l. 715, 757, 1117.

**O17 · Placer le résultat, masquer la barre latérale** · 1.4-j · R · **1 T**
Ctrl+J (ou l'icône du résultat) ; Ctrl+\ masque la barre latérale, avec une notification
« Afficher ». e2e l. 2826.

**O18 · Régler ses préférences** · 1.6-e à 1.6-g · r · **1 T + 2 C** (thème sombre)
Ctrl+, ou Fichier › Préférences… ; aucun bouton dans l'interface. La fenêtre s'ouvre toujours sur
« Réseau et certificats », alors qu'« Apparence » est en tête de liste. Thème : « Apparence »,
« Sombre ». Raccourcis : clic sur une combinaison, puis la nouvelle. e2e l. 3116.

### 4.3 Services, environnements, authentification, équipe

**S1 · Ajouter un contrat** · 3.1-f · R · **3 C + 1 S** (coller), **2 C + 1 N** (fichier)
Entrées : « + » de « Contrats de service » ; menu « + » du projet › « Ajouter un contrat ▸ » ; ligne
d'ajout d'une section vide dépliée ; carte « + Contrat » d'un projet vide (qui crée un contrat
vide) ; import (D9).

1. C « + ».
2. C « Coller un contrat… » (ou Importer un fichier, Adresse, Nouveau contrat).
3. S : coller ; le focus est dans la zone de texte.
4. C « Ajouter » : l'onglet du contrat s'ouvre.

Un clic sur le fond ferme la fenêtre et vide le texte collé. Code : `contracts/ContractDialog.vue`,
`composables/useContractAdd.ts` ; e2e l. 922.

**S2 · Lire un contrat** · 3.1-e · R · **1 C**
Onglet : nom, version, format, chemin du fichier, description, serveurs ; onglets « Opérations » et
« Source » ; couverture, « Créer les requêtes (N) » (plein), « ▶ Exécuter (N) » ; opérations par
tag. La source s'enregistre à la main (« Enregistrer », Ctrl+S), seule exception à l'enregistrement
automatique. Code : `contracts/ContractTab.vue:107-301`.

**S3 · Créer les requêtes des opérations** · C6, RC3 · R · **1 C** (onglet), **3 C** (barre
latérale)
Onglet : « Créer les requêtes (N) », toutes cochées ; le contrat se déplie ; la notification cite
`baseUrl`. Barre latérale : chevron du contrat, ressource, puis clic sur l'opération (« Créer » ne
paraît qu'au survol) : la requête est créée et ouverte. Tout créé, le bouton plein reste
« Créer les requêtes (0) », désactivé. e2e l. 946.

**S4 · Exécuter le contrat, lire un écart** · 3.1-g, C8 · R · **1 C** (onglet), **2 C** (barre
latérale)
« ▶ Exécuter (N) » ou ⋯ › « Exécuter le contrat » ; la ligne du contrat n'a pas de ▶. Un onglet
« Run » s'ouvre ; une ligne en échec dit « — conformité au contrat », puis « conformité au contrat :
body[0].id : attendu entier » et « Ignorer pour ce run ». Sans environnement actif, rien ne se
passe ni n'est dit. e2e l. 998, 1012.

**S5 · Supprimer un contrat** · C11 · r · **2 C**
⋯, « Mettre à la corbeille » ; notification « Annuler » (les onglets fermés ne reviennent pas).
Pas de Suppr sur la ligne. Aucun e2e.

**S6 · Configurer un endpoint** · 3.2-a, a2, a3 · R · **3 C** pour l'ouvrir, **2 C** par réglage
Ouvrir : chevron du contrat, ressource, opération ; le côté résultat s'ouvre sur « Réponses
attendues » tant qu'aucune réponse n'existe. Réglage : onglet « Réglages », valeur (enregistrée
seule). Réponse attendue depuis la dernière réponse :

1. C « Envoyer » : le côté passe sur « Réponse ».
2. C onglet « Réponses attendues ».
3. C « Depuis la dernière réponse reçue ».
4. C « ← Réponses attendues » pour revoir la liste.

L'en-tête montre aussi « Délier » (un clic, sans « Annuler ») et, en bas, la carte « Requête au
point ? ». e2e l. 1062, 1937.

**S7 · Transférer un endpoint au référentiel** · 3.2-c · R · **2 C**

1. C « Transférer au référentiel de tests » (carte en bas de l'éditeur).
2. C « Transférer » (nom prérempli, racine ; aucun test existant proposé).

L'opération redevient « Créer » ; notification sans « Ouvrir » ni « Annuler ». Autres chemins :
glisser l'opération sur un test, Ctrl+X puis Ctrl+V. e2e l. 3015.

**S8 · Changer l'environnement actif** · 3.3-0 · Q · **2 C**

1. C pastille sous le projet, dans la barre latérale.
2. C environnement.

Ailleurs, l'environnement ne se voit qu'après coup, dans la ligne d'état de la réponse ; barre
latérale masquée, il n'y a plus de pastille (sauf dans une fenêtre détachée). La page des
environnements ne marque pas l'actif. e2e l. 790.

**S9 · Ajouter une variable d'environnement** · 3.3-a · R · **4 C + 2 S** (partagée),
**≈ 7 C + 2 S** (locale)
Entrées de la page : menu de la pastille, ⋯ du projet, Ctrl+Maj+E, Ctrl+K, « Environnements… »
d'une variable inconnue.

- Partagée : ouvrir (2 C), « + Variable », C dans le nom (pas de focus), S, Tab, S.
- Locale : « + Variable », C, S du nom, Portée › « locale » (liste), C dans la valeur (masquée), S,
  Tab. Une valeur tapée avant le passage en « locale » est déjà écrite dans le fichier du projet
  (la ligne nouvelle est partagée, enregistrée 600 ms après la frappe).
- Variable inconnue signalée sous l'adresse : « Ajouter » la déclare partagée et vide dans
  l'environnement actif ; la valeur se saisit par un détour par la page (3 C + 1 S).

La page montre deux « + Nouvel environnement », un paragraphe d'introduction et deux aides
permanentes. Code : `workbench/EnvironmentsTab.vue:273-553`, `stores/input.ts:80-100`.

**S10 · Créer un environnement** · 3.3-b · r · **3 C + 1 S**, puis 2 C pour l'utiliser

1. C pastille.
2. C « + Nouvel environnement ».
3. S du nom, Entrée : la page s'ouvre sur lui, mais il n'est pas rendu actif.

Code : `workbench/NewEnvironmentDialog.vue`, `src-tauri/src/commands/environments.rs:150`.

**S11 · Réordonner la chaîne, copier depuis un autre projet** · 3.3-a · r · **1 G** ; copier
**3 C + 1 C par environnement**
Copier : « Copier depuis un autre projet… », projet (premier du catalogue), cocher (rien n'est
coché), « Copier N environnements ». Code : `workbench/CopyEnvironmentsDialog.vue:27-28`.

**S12 · Envoyer vers un environnement protégé** · 3.3-c · R · **+ 1 C par envoi**
Chaque envoi ou run d'une méthode non sûre ouvre « Envoyer vers X ? », sans mémoire pour la
session. Code : `workbench/ConfirmProtectedDialog.vue`. Aucun e2e.

**S13 · Authentifier une requête, ranger un secret** · 3.4-b, 4.2-c · R · **4 C + 1 S**

1. C onglet « Auth ».
2. Type › Bearer (liste).
3. S du jeton : l'avis de secret en clair suspend l'enregistrement.
4. C « Mettre dans une variable locale » : le champ devient `{{token}}`.

Une requête nouvelle est en « Aucune », pas en « Hériter » (`AuthKind::None` par défaut,
`src-tauri/core/src/request/model.rs:121`) : quand le projet a une authentification, chaque requête
se passe à la main en « Hériter » (3 C). e2e l. 3510.

**S14 · Régler OAuth 2 pour le projet** · 3.4-a · r · **≈ 5 C + 3 S**, puis 3 C par requête
⋯ du projet (déplié), « Réglages du projet… », Type › OAuth 2, URL du jeton, identifiant, secret
client (au coffre de l'environnement actif), « Fermer ». Fenêtre à un seul onglet. Aucune interface
pour l'authentification d'un dossier. e2e l. 2645.

**S15 · Voir ou vider les cookies** · 3.4-g · r · **2 C**
Onglet « En-têtes » d'une requête du même hôte, section des cookies, « Vider ». e2e l. 2617.

**S16 · Relier un projet à un dépôt** · 7.1-a · r · **4 C + 1 S** (GitHub, par jeton)
Entrée unique : la barre d'état. S du jeton, « Vérifier le jeton », un dépôt (aucun présélectionné),
« Relier et envoyer ». e2e l. 3367.

**S17 · Récupérer, envoyer** · 7.1-b · Q · **3 C** (récupérer), **2 C** (envoyer)
Récupérer : barre d'état, « Récupérer », puis ✕ (le panneau reste ouvert). Envoyer : barre d'état,
« Envoyer seulement » (tout est coché, le message est facultatif). Deux « Récupérer » sont visibles
quand rien n'est à envoyer. e2e l. 3386.

**S18 · Régler un conflit d'équipe** · 7.1-c · R · **4 C** pour un élément
Un bouton radio par élément (aucun présélectionné, pas de « tout le mien »), « Valider la
résolution », puis barre d'état et « Envoyer seulement ». e2e l. 3407.

**S19 · Renseigner les secrets manquants** · 7.1-e · r · **3 à 4 C + 1 S par secret**
Bandeau, « Renseigner » : la page s'ouvre sur l'environnement actif, pas forcément celui qui est
nommé ; changer d'environnement, C dans le champ, S. Seul le premier environnement concerné est
nommé. Code : `sync/MissingSecrets.vue:17-25`.

**S20 · Lire l'historique de l'équipe** · 7.1-d · r · **2 C**
Onglet « Équipe » de l'éditeur (projet relié seulement), « Voir ce qui a changé ».

### 4.4 Construire des tests

**T1 · Créer un test** · 4.1-b · Q · **2 C**, nom imposé
Entrées : « + » du référentiel, du projet ou d'un dossier ; ligne « + Nouveau test » d'un
référentiel vide ; « + Test » de la vue d'un dossier (nommé sur place) ; Ctrl+N.

1. C « + ».
2. C « Nouveau test » : le dossier « Nouveau test » et son étape « Étape 1 » (GET `{{baseUrl}}/`)
   sont créés ; l'étape s'ouvre, curseur dans l'adresse.

Le nommer ensuite : ⋯, « Renommer », S, « Renommer » (3 C + 1 S). Ctrl+N crée toujours à la
racine du projet, même depuis un onglet rangé dans un dossier ; sur la ligne d'un test, il remonte
au raccourci global. e2e l. 2455.

**T2 · Ajouter une étape** · 4.1-b, 4.2-a · Q · **1 C + 1 S**

1. C « + Étape » de la barre des étapes : « Étape N » (GET) s'ouvre, curseur dans l'adresse.
2. S de l'adresse.

Une étape POST avec corps JSON : méthode (liste, 2 C), onglet « Corps », type JSON (liste, 2 C), C
dans la zone, S : 7 C + 2 S en tout. Depuis le Schéma, l'étape s'appelle « Nouvelle requête », reste
dans l'onglet du test et propose « Service / Opération » ; depuis la Liste, on quitte l'onglet du
test pour l'éditeur. Code : `workbench/StepBar.vue:108`, `zones/TestTab.vue:106`,
`flow/StepPanel.vue:246`.

**T3 · Passer une valeur d'une étape à l'autre** · 4.2-b bis, 5.1-h · Q · **3 C** (après un
envoi), **4 C + 2 S** (sans)

- Après un envoi : C « Envoyer », C sur la valeur du corps, C « Extraire dans une variable » (nom
  tiré du dernier segment du chemin, portée « le test » ; le renommer demande l'onglet
  « Variables »).
- Sans envoi : onglet « Variables », « + Variable », C dans le nom, S, C dans « Vient de », S.
- Relire : taper `{{id}}` à l'étape suivante ; la variable est connue (non soulignée), mais rien
  n'est proposé à la frappe de `{{` : seul `{{$` ouvre une liste (valeurs dynamiques).

Code : `workbench/ResponseBody.vue:132-292`, `workbench/VariablesEditor.vue:46-146`,
`src/lib/dynamicValues.ts:23`.

Scénario complet, un test de trois étapes dont l'étape 1 crée une commande et l'étape 3 relit son
`id` :

| Phase                                          | Actions                                                                                   | C      | S     |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------- | ------ | ----- |
| Créer le test                                  | « + », « Nouveau test »                                                                   | 2      | 0     |
| Étape 1 (POST, corps JSON, extraction de `id`) | méthode (2), adresse, « Corps », JSON (2), zone, corps, extraction sans envoi (4 C + 2 S) | 10     | 4     |
| Étape 2                                        | « + Étape », adresse                                                                      | 1      | 1     |
| Étape 3 (adresse avec `{{id}}`)                | « + Étape », adresse                                                                      | 1      | 1     |
| Nommer le test                                 | ⋯, « Renommer », nom, « Renommer »                                                        | 3      | 1     |
| **Total**                                      |                                                                                           | **17** | **7** |

Aucun e2e ne construit ce test par l'interface : celui du lot E est écrit sur disque (e2e l. 2364).

**T4 · Créer un dossier ou une requête libre** · 4.1-a · R · **3 C + 1 S**

1. C « + ».
2. C « Nouveau dossier » (ou « Requête libre »).
3. S du nom, dans une fenêtre.
4. C « Créer » ou Entrée.

Le dossier créé ne s'ouvre pas et son parent replié le reste. Depuis la vue d'un dossier :
« + Sous-dossier », nom sur place (1 C + 1 S). « Requête libre » n'existe ni dans la vue ni dans le
⋯ d'un dossier. Code : `workbench/NameDialog.vue`, `workbench/TreePanel.vue:351` ; e2e l. 1630.

**T5 · Renommer, supprimer, annuler** · 4.1-a · R · **3 C + 1 S** (renommer), **2 C**
(supprimer)
Renommer : ⋯, « Renommer », S (nom non sélectionné), « Renommer » ; ou F2. Supprimer : ⋯,
« Mettre à la corbeille », ou Suppr ; « Annuler » dans la notification (6 s, une seule à la fois).
Les titres de l'onglet d'un test et de la vue d'un dossier ne se modifient pas. « Supprimer
l'étape » du panneau d'un test n'a pas d'« Annuler » ; Ctrl+Z dans l'arbre n'annule qu'un
transfert.

**T6 · Réordonner** · 4.1-a ter, 4.3-a · R · **1 G**
⋮⋮ dans la vue d'un dossier ou la liste d'un test (↑ ↓ au clavier) ; dans la barre latérale, une
étape déposée sur une autre se place après elle. La racine du référentiel n'a pas de vue : son
ordre ne se règle pas. Pendant le glisser dans la liste d'un test, aucun repère de dépôt.

**T7 · Copier ou déplacer** · 4.1-f, 4.1-g · R · **4 C**
Requête : ⋯, « Copier ou déplacer… », destination (préchoisie), « Déplacer » ; ou Ctrl+X / Ctrl+V,
glisser, Ctrl+glisser. Dossier : ⋯, « Déplacer vers… » (fenêtre de la sélection). Test : sous-menu
« Déplacer vers ▸ ». Tests et dossiers ne se glissent pas ; un test n'a pas « Dupliquer » (seulement
par le ⋯ de son dossier parent, 4 C). e2e l. 2957.

**T8 · Agir sur plusieurs éléments** · 4.1-a quater · R · **n Ctrl+clics + 1 C**
Barre du bas : « Déplacer vers… », « Dupliquer », « Exécuter », « Supprimer ». Le premier Ctrl+clic
ajoute aussi l'élément de l'onglet actif. e2e l. 3561.

**T9 · Étiqueter** · 4.9-a, 4.9-b · R · **1 C + 1 S par étiquette**
« + Étiquette », S (propositions avec leur nombre de requêtes), Entrée ajoute et ferme le champ. Un
test n'a pas d'éditeur d'étiquettes dans son onglet ; la vue d'un dossier montre deux
« + Étiquette », l'un ajoute, l'autre filtre. e2e l. 2492, 3244.

**T10 · Composer un test : natures, Liste, Schéma** · 4.2-a, 4.3-a à 4.3-g · R

- Ajouter une nature à la fin : 1 C sur l'un des huit liens sous la liste (« + Requête »,
  « + Condition »…) ou « + Étape ▾ » puis la nature (2 C).
- L'insérer entre deux étapes : en Schéma, « + » sur le lien puis la nature (2 C) ; en Liste, à la
  fin puis ⋮⋮ (2 C + 1 G).
- Modifier la requête d'une étape : C sur l'étape, C « Ouvrir dans l'éditeur », puis « TEST » pour
  revenir.
- « ▶ Exécuter le test » quitte l'onglet du test pour celui du run.

L'en-tête dit « 3 étapes », que le résumé répète ; une note de trois lignes reste affichée ; chaque
ligne d'un test linéaire montre « puis → n ». La barre latérale et la barre des étapes ne numérotent
que les requêtes, l'onglet du test toutes les natures. Le choix Liste ou Schéma n'est pas gardé.
e2e l. 3785, 3832.

**T11 · Jouer une requête sur un jeu de données** · 4.7-a, 4.7-b · r · **≈ 11 C + 6 S** (2
colonnes, 3 cas)
Onglet « Données », « + Tableau » (colonnes tirées des variables de l'adresse), C + S par cellule,
« + Cas » par ligne (sans focus), « Envoyer ». Coller depuis un tableur remplit d'un coup.
« Tableau / Fichier CSV » ressemblent à un choix mais n'en sont pas ; l'onglet est proposé sur une
étape de test, où il n'a aucun effet. e2e l. 3862 (CSV écrit sur disque).

**T12 · Avant / Après d'un dossier** · 4.7-c · r · **4 C + 1 S**
Lien « + Avant / Après » dans la note en bas de la vue d'un dossier (quatre blocs vides
apparaissent), « + Étape » d'une phase, nature, C sur le nom, S. Condition, Boucle et Attente sont
proposées puis ignorées sans message ; une étape Template n'a pas de choix de template.
Code : `zones/FolderHooks.vue:69-74, 181-230` ; e2e l. 3906.

**T13 · Propriétés d'un dossier** · 4.8-a · r · **5 C + 2 S**
Onglet « Propriétés », « + Propriété », C dans le nom (pas de focus), S, C dans la valeur, S,
« Ajouter » ou Entrée. e2e l. 3886.

**T14 · Créer et utiliser un template** · 4.8-b à d · r · **2 C** (créer), **4 C** (utiliser)
Créer : depuis la vue d'un dossier ordinaire seulement, « ◇ Créer un template de ce dossier » (en
tête des actions), « Créer le template » (tout prérempli). Utiliser : C sur le template (section
« Templates »), « ◇ Utiliser dans un dossier… », dossier (liste, racine par défaut), « Utiliser ».
Aucune entrée depuis le dossier cible ni depuis un test. e2e l. 3953.

### 4.5 Envoyer, vérifier, exécuter

**E1 · Écrire et envoyer une requête** · 5.1-a, 5.1-b · Q · **3 C + 1 S**

1. C sur la requête dans la barre latérale.
2. C dans l'adresse (aucun focus à l'ouverture).
3. S de l'adresse.
4. C « Envoyer » (ou Entrée ; Ctrl+Entrée depuis tout champ de l'éditeur).

Requête libre : « + », « Requête libre », nom dans une fenêtre, Entrée, puis 2 à 4
(4 C + 2 S + 1 T). Corps JSON : 4 C + 1 S de plus (T2). Un `?a=1` tapé dans l'adresse n'apparaît
pas dans « Paramètres ». Une variable inconnue bloque l'envoi ; « Ajouter » la déclare vide (S9).
Enregistrement automatique 600 ms après la dernière frappe. e2e l. 1624, 3651.

**E2 · Copier la requête en cURL** · 5.1-b quater · R · **2 C**
`</>` ouvre la fenêtre sans copier, puis « Copier » ; Ctrl+Maj+C, lui, ouvre et copie d'un coup.
e2e l. 2183.

**E3 · Lire la réponse** · 5.1-b, b bis, c, c bis · Q · **0 à 1 C par vue**
Corps mis en forme d'office ; « En-têtes », « Envoyé », « Chronologie », « Historique » : 1 C
chacun (l'historique a aussi l'horloge de la ligne d'état) ; aperçu HTML, copier, enregistrer (N),
effacer (sans « Annuler ») : 1 C. Revenir sur l'onglet de la requête remet l'éditeur sur
« Paramètres » et la réponse sur « Corps » (le composant est remonté). Le filtre JSONPath et sa
ligne d'aide restent affichés sous le corps.

**E4 · Faire d'une valeur une assertion** · 5.1-b bis · Q · **3 C + 1 S**

1. C « Envoyer ».
2. C dans le filtre.
3. S d'une expression JSONPath (`$.items[1].sku`).
4. C « + Assertion » ; notification.

Par l'éditeur : onglet « Assertions », « + Assertion » (ligne `status égal à 200`, sans focus),
cible, valeur : 5 C + 2 S. Un clic sur une valeur du corps ne propose que « Extraire dans une
variable ». L'assertion n'est évaluée qu'au prochain envoi. e2e l. 1845.

**E5 · Ajouter les assertions proposées** · 5.1-b · R · **3 C**

1. C onglet « Assertions » de la réponse.
2. C « Proposer des assertions » : le statut et jusqu'à sept champs du corps sont ajoutés d'un
   coup, sans choix.
3. C onglet « Assertions » de l'éditeur pour les voir ; celles qu'on ne veut pas se retirent une à
   une (×).

e2e l. 1653.

**E6 · Lire un échec, l'ignorer, retirer l'assertion** · 5.1-b, VT1 à VT3 · Q · **1 C**
L'échec se lit dans la ligne d'état, dans un panneau placé sous le corps (jusqu'à 28 rem) et le
filtre, dans la ligne rouge de l'éditeur (sans message) et par ✕ dans la barre latérale. « Ignorer
pour ce résultat » ou « Retirer l'assertion » : 1 C, mais seulement depuis ce panneau, absent de
l'onglet « Assertions » de la réponse ; « Retirer » n'a pas d'« Annuler ». e2e l. 1664.

**E7 · Comprendre un échec réseau** · 5.1-i · r · **3 C, fermer, renvoyer** (certificat)
Le panneau remplace la réponse : cause, faits, « Que voulez-vous faire ? ». Certificat : « Faire
confiance… » ouvre les préférences sur la carte du certificat, « Faire confiance », fermer les
préférences, « Envoyer ». Pas de « Réessayer » dans ce panneau. e2e l. 2606.

**E8 · Régler un conflit avec le disque** · 4.1-e · r · **1 à 2 C**
Le panneau remplace tout l'onglet ; chaque élément est préchoisi d'après la suggestion du cœur ;
« Appliquer et enregistrer » (ou « Tout garder de mon brouillon », puis appliquer). Les éléments
identiques sont listés aussi. e2e l. 2900.

**E9 · Exécuter et lire un run** · 5.2-d à f · Q · **1 C** (dossier), **2 C** (test)
Entrées : ▶ au survol d'un dossier ordinaire ; ⋯ › « Exécuter le test » (un test n'a pas de ▶) ;
« ▶ Exécuter » de la vue d'un dossier ou de l'onglet d'un test ; ▶ du projet ; barre de sélection ;
contrat. Aucun raccourci.

1. C ▶ : l'onglet du run s'ouvre et prend la place active ; ◐ pendant le run, statuts de la barre
   latérale en direct.
2. À la fin, « Échecs » est choisi ; l'erreur s'affiche sous la ligne. Actions : « Ignorer pour ce
   run », « Relancer les échecs » (plein), « Tous », « Lents », dossier, ouvrir une requête.

Ouvrir une requête depuis le run ne montre pas sa réponse du run : le run n'alimente ni le résultat
gardé ni l'historique (`history::record` n'est appelé que par `request_send`), il faut renvoyer.
Une ligne porte jusqu'à dix éléments, la cible en échec y est écrite deux fois. Un onglet de run
fermé ne se rouvre pas sans relancer. Rapports JUnit, Allure, HTML : seulement par `arnod run`.
e2e l. 1699.

**E10 · Copier la commande `arnod run`** · 5.3-c · r · **2 C**
⋯ d'un test ou d'un dossier, « Copier la commande » : `arnod run "<chemin>" --env "<env>"`, sans
`--projet`, donc à lancer depuis le dossier du projet (`src-tauri/core/src/command/mod.rs:61`).
e2e l. 3285.

### 4.6 Parcours ajoutés par la revue

**N1 · Déboguer l'étape N d'un test** · 4.2-a · R · **2 N C**
Pour voir l'étape 3 telle qu'elle part après les étapes 1 et 2, il faut exécuter tout le test (2 C ;
l'onglet du run prend la place) ou envoyer les étapes une à une (2 C chacune) : rejouer « jusqu'à »
ou « à partir de » une étape n'existe pas (reste à décider, page 4.2 de `docs/maquette-etat.yml`).

**N2 · Retrouver les valeurs extraites après un redémarrage** · 4.2-b bis · R · **2 à 4 C**
Les valeurs extraites sont gardées par projet pour la session (`Workbench::runtime_variables`).
Après un redémarrage, l'étape 3 envoyée seule bute sur `{{id}}` inconnue : il faut rejouer les
étapes qui la produisent.

**N3 · Travailler avec le résultat sur un second écran** · 1.4-i · R
Le résultat détaché suit la requête active (D1 à D7 de `docs/plan-resultat-detachable.md`). Ce qu'on
y lit doit permettre d'agir sans revenir à la fenêtre principale ; la version 0.1 de cette étude y
aurait retiré les assertions (E6, § 12).

**N4 · Enregistrer par réflexe** · 5.1-b · Q · **sans effet**
L'enregistrement est automatique, 600 ms après la dernière frappe. Ctrl+S n'enregistre que la source
d'un contrat (action `saveContract`, `src/lib/shortcuts.ts:23`) ; dans une requête, il ne fait rien,
alors que c'est le premier geste des habitués de SoapUI et de Bruno.

## 5. Améliorations transverses

Treize motifs reviennent dans plusieurs parcours. Les traiter une fois règle la plupart des cas du
§ 6, qui y renvoie (X1 à X13). La revue de la version 0.2 (§ 12) en a corrigé plusieurs : le texte
qui suit est la version corrigée.

### X1 · Un éditeur de requête allégé

**Constat.** Sous l'adresse, trois champs « Nom », « Description », « Étiquettes » occupent une
rangée entière (environ 70 px) alors qu'ils changent rarement ; le nom figure déjà dans l'onglet et
la barre latérale. Neuf à dix onglets suivent et sont coupés à 1280 px (« Do », « Donné… »). Le fil
d'Ariane et « ✓ Enregistré » prennent une ligne de plus. Sur l'étape d'un test, la barre des étapes
ajoute encore une rangée. Écrans 5.1-b, 3.2-a, 4.1-b.

**Proposition.**

- Le nom devient le titre de l'éditeur, modifiable sur place. Il est validé par Entrée ou à la
  sortie du champ, par la même commande que « Renommer » (qui fait suivre le fichier quand son nom
  en dérive), jamais pendant la frappe : l'enregistrement automatique ne renomme pas un fichier
  toutes les 600 ms. Le dossier le précède en petit (« Clients › »).
- La ligne de titre porte aussi les étiquettes (pastilles et un « + » compact), la pastille
  d'environnement (X8), l'état d'enregistrement et le menu ⋯ de la requête.
- La description s'affiche sur une ligne sous le titre quand elle existe (un clic la modifie) ;
  sinon « Ajouter une description » est dans le menu ⋯.
- Les onglets forment un ensemble **fixe par nature**, dans un ordre fixe :
  - une étape ou une requête libre : Paramètres, Corps, En-têtes, Auth, Assertions, Variables ;
  - un endpoint : Paramètres, Corps, En-têtes, Auth, Assertions, Docs.
    Le reste (Réglages, Données, Docs ou Variables selon la nature, Équipe) est dans « Plus ▾ », qui
    porte un compteur quand un onglet caché a du contenu. Un onglet ne paraît ni ne disparaît selon
    son contenu : un onglet vide est estompé, jamais déplacé.
- L'onglet ouvert est le dernier choisi pour cet onglet de zone (X9) ; à défaut, Corps pour une
  méthode qui en porte un, Paramètres sinon.
- Sur l'étape d'un test, la barre des étapes devient la ligne de titre (« TEST Créer puis lire un
  client › ‹ 2/3 › Lire le client ») : une rangée de moins.

**À l'écran.** Une rangée de champs, le fil d'Ariane et, sur une étape, la barre des étapes en
moins ; 9 à 10 onglets ramenés à 6 et « Plus ▾ », sans coupure. Un onglet rare coûte un clic de
plus (règle C2).

### X2 · Le résultat : une rangée d'onglets, une ligne d'état courte

**Constat.** Le côté résultat empile deux rangées : « Réponse | Réponses attendues » puis « Corps,
En-têtes, Assertions, Envoyé, Chronologie, Historique ». « Réponses attendues » s'affiche même quand
il n'y en a aucune. L'historique a deux entrées (l'horloge et l'onglet). Un échec d'assertion
s'affiche deux fois : dans l'onglet Assertions et dans un panneau sous le corps (DE10).

**Proposition.**

- Une seule rangée : Corps, En-têtes, Assertions, Envoyé, Historique, puis « Plus ▾ »
  (Chronologie). « Réponses attendues (n) » rejoint la rangée pour une requête liée à un contrat ou
  qui en a déjà. Les deux icônes (place du résultat, détacher ⧉) restent au bout de cette rangée.
- **L'onglet Assertions reste au résultat** (révisé, § 12). Il montre chaque résultat avec ✓ ou ✕,
  son message, « Ignorer pour ce résultat » et « Retirer » (avec « Annuler »). Il couvre aussi la
  conformité au contrat et les `test()` des scripts Bruno, qui n'ont pas de ligne dans l'éditeur.
  Le résultat reste ainsi complet quand il est détaché sur un second écran. Sur un échec, il
  s'ouvre de lui-même, et le panneau des échecs sous le corps disparaît. L'éditeur, lui, marque
  chaque assertion ✓ ou ✕ (il reçoit déjà les résultats).
- La ligne d'état tient sur une ligne : statut, durée, taille, verdict (lien vers l'onglet
  Assertions). L'environnement de l'envoi n'y est écrit que s'il diffère de l'environnement actif.
  « Garder comme réponse attendue » n'y est que pour une requête liée à un contrat ; ailleurs, dans
  « Plus ▾ ».
- Plus d'horloge : l'onglet Historique suffit.

**À l'écran.** Une rangée d'onglets, une icône et un panneau en double en moins ; la ligne d'état ne
passe plus à la ligne.

### X3 · L'aide au premier usage, pas en permanence

**Constat.** Une quinzaine de textes d'aide restent visibles une fois le geste connu : sous le
filtre JSONPath, dans la barre des étapes, sous la liste d'un test (note et résumé), « Paramètres de
chemin » quand il n'y en a aucun, sous les réponses attendues, l'historique et « Envoyé », sur la
page des environnements, à l'accueil, dans un projet sans onglet, sous « Plus », dans les réglages
du projet, dans le rapport d'import et dans la vue d'un dossier.

**Proposition.**

- Chaque texte devient l'aide d'un état vide, ou une aide affichée **jusqu'au premier usage** du
  geste (un drapeau par aide dans `interface.json`, sur le poste, que « Revoir les aides » des
  préférences remet à zéro), ou rien quand l'écran parle de lui-même.
- Un « ? » au plus par écran, à droite d'un titre de section, cible de 24 px, ouvert au clavier.
  Une conséquence (« archivé, rattrapable par Annuler ») s'écrit dans le libellé ou la
  notification, jamais seulement derrière un « ? ».
- « Paramètres de chemin » ne s'affiche que si l'adresse en contient.

**À l'écran.** Une à trois lignes de moins par écran pour l'utilisateur régulier ; le débutant garde
son aide le temps d'apprendre le geste.

### X4 · Le focus va dans la ligne ajoutée

**Constat.** « + Paramètre », « + En-tête », « + Assertion », « + Variable » (requête et
environnement), « + Cas », « + Colonne », « + Propriété » ajoutent une ligne sans y placer le
curseur : il faut cliquer dans le premier champ.

**Proposition.** Le focus va dans le premier champ de la ligne ajoutée ; Entrée dans le dernier
champ d'une ligne remplie en ajoute une autre.

**À l'écran.** Rien. Gain : 1 C par ligne ajoutée.

### X5 · Une notification propose la suite

**Constat.** Plusieurs notifications annoncent un résultat sans permettre d'en faire quelque chose :
« ✓ Essai gardé », chemin généralisé, essai ou endpoint transféré au référentiel, autorité de
confiance ajoutée, conflit d'équipe réglé.

**Proposition.** Chacune porte l'action qui suit, une seule comme aujourd'hui : « Ouvrir le test »
après un transfert, « Renvoyer » après « Faire confiance », « Envoyer » après un conflit réglé,
« Annuler » après un chemin généralisé ou une action destructrice. Un raccourci déclenche l'action
de la notification affichée (X13). Les notifications ne s'empilent pas : la règle « une à la fois »
reste.

**À l'écran.** Un bouton dans des notifications existantes. Gain : 1 à 3 C par cas.

### X6 · Créer d'abord, nommer sur place

**Constat.** « Nouveau dossier » et « Requête libre » demandent un nom dans une fenêtre avant de
créer ; « Nouveau test » impose « Nouveau test » et « Étape 1 », qu'il faut renommer ensuite par une
autre fenêtre (⋯, « Renommer »). La vue d'un dossier, elle, nomme sur place (« + Test »,
« + Sous-dossier »).

**Proposition.** Une création (test, dossier, requête libre) ajoute la ligne dans l'arbre, en
saisie, nom proposé et sélectionné ; Entrée valide par la commande de renommage, Échap garde le nom
proposé. Une requête libre créée depuis une adresse collée prend **une fois**, à la création, le nom
tiré de sa méthode et de son chemin (« POST /orders ») ; ensuite il ne change plus seul : aucun
drapeau à écrire dans le fichier OpenCollection, aucun fichier renommé à chaque changement
d'adresse, et l'unicité des noms d'un test reste vérifiée comme aujourd'hui.

**À l'écran.** La fenêtre `NameDialog` disparaît. Gain : 1 à 3 C par création (T1, T4, E1).

### X7 · Les actions fréquentes sur l'objet

**Constat.** Exécuter un test (le ▶ n'existe que sur un dossier ordinaire), exécuter un contrat ou
ranger les essais de « Non classés » ne se trouvent que dans un menu ⋯ qui paraît au survol. Un
projet replié n'a pas de ⋯.

**Proposition.** ▶ sur la ligne d'un test et d'un contrat, comme sur un dossier, visible sur la
ligne active et au survol ; ⋯ sur un projet replié. Au clavier, le gain vient du raccourci
« Exécuter » (X13) : dans un arbre à un seul arrêt de tabulation, un ▶ visible au focus n'aide que
l'œil.

**À l'écran.** Un bouton par ligne concernée, au survol ou sur la ligne active seulement. Gain : 1 C
par exécution.

### X8 · L'environnement, visible là où l'on envoie

**Constat.** L'environnement actif ne se voit et ne se change que dans la barre latérale, sur une
ligne à part sous le projet ; barre latérale masquée, il n'apparaît qu'après l'envoi. On envoie sans
voir où.

**Proposition** (révisée, § 12).

- Dans l'éditeur, la pastille d'environnement va dans la **ligne de titre**, à droite, où il y a de
  la place, et pas dans la rangée d'adresse, qui reste entière. Largeur limitée (≈ 160 px), nom
  complet en infobulle.
- Pour un environnement protégé, « Envoyer » porte un cadenas et son nom accessible dit
  l'environnement (« Envoyer vers Production »).
- Dans l'en-tête d'un test, d'un dossier ou d'un contrat, la pastille est juste avant
  « ▶ Exécuter… ». L'en-tête d'un run écrit l'environnement du run, sans pastille : le run est
  passé, la pastille dirait autre chose (le prochain envoi).
- Dans la barre latérale, la pastille rejoint la ligne du projet, réduite (point de couleur et nom
  court) ; ▶, + et ⋯ du projet ouvert restent visibles.
- Les garde-fous ne bougent pas : la confirmation d'un environnement protégé reste demandée à chaque
  envoi (S12 retiré, § 12).

**À l'écran.** Une pastille dans chaque en-tête d'exécution, une ligne de moins par projet déplié,
une adresse jamais rognée.

### X9 · Ce qui est ouvert le reste

**Constat.** Revenir sur l'onglet d'une requête remet l'éditeur sur « Paramètres » et la réponse sur
« Corps » ; l'état déplié des sections, des contrats et des ressources est perdu à chaque
lancement ; le choix Liste ou Schéma d'un test, les filtres d'un run et la section des préférences
ne sont pas gardés.

**Proposition.** Le sous-onglet de l'éditeur et de la réponse est gardé par onglet de zone (dans le
store, sans `KeepAlive`). L'état replié des sections, des contrats et des ressources rejoint celui
des dossiers, déjà gardé dans `local.json` (`collapsed`). Liste ou Schéma par test ; filtres du run
par run ; dernière section des préférences.

**À l'écran.** Rien. Gain : 1 C à chaque retour sur un onglet, 2 à 6 C à chaque lancement.

### X10 · Ctrl+K pour tout

**Constat.** La palette ne s'ouvre qu'au clavier (aucun bouton), ne cherche que dans le workspace
courant et ne connaît que des éléments, pas des actions.

**Proposition** (révisée, § 12).

- Un champ-bouton « Rechercher… Ctrl+K » en tête de la barre latérale.
- Requête vide : les éléments récents. Portée changeable dans la palette (workspace courant ou tous
  les projets), sans changer de workspace.
- Les commandes ne paraissent qu'après « > » (« > Exécuter le test », « > Environnement :
  Recette »), pour ne pas se mêler aux éléments du même nom.
- Une adresse ou une commande cURL collée propose « Essayer » : Entrée **ouvre** l'essai prérempli,
  Ctrl+Entrée l'envoie. Un DELETE collé ne part pas sans avoir été vu.

**À l'écran.** Un champ-bouton. Gain : les actions rares n'ont plus besoin d'un bouton à l'écran
(C2), et un geste clavier remplace 2 à 4 C de menus.

### X11 · « Annuler » partout, sans risque

**Constat.** « Retirer l'assertion », « Délier », « Supprimer l'étape », le retrait d'une autorité
et l'effacement d'une réponse n'ont pas d'« Annuler ». Dans l'arbre, Ctrl+Z n'annule qu'un
transfert.

**Proposition** (révisée, § 12). Chaque action destructrice propose « Annuler » dans sa
notification. Ctrl+Z dans la barre latérale déclenche l'« Annuler » de la notification encore
affichée, **pas au-delà** : une annulation réécrit et supprime des fichiers sans vérifier ce qu'ils
sont devenus (`tree/undo.rs:51-80`). L'étendre demanderait qu'elle refuse un fichier changé depuis
(empreintes du registre `watch`).

**À l'écran.** Rien de permanent. Gain : pas de confirmation à ajouter.

### X12 · Une saisie qui comprend

**Constat.** Une étape POST avec corps JSON coûte 7 C pour régler méthode, onglet et type de corps ;
une adresse sans protocole est refusée ; `{{` ne propose pas les variables connues ; un paramètre
tapé dans l'adresse n'apparaît pas dans le tableau.

**Proposition** (révisée, § 12).

- Méthode tapée en tête de l'adresse (« POST {{baseUrl}}/orders »).
- Commande cURL collée dans l'adresse d'une nouvelle requête ou étape : méthode, en-têtes et corps
  remplis, comme dans l'essai. Collée sur une requête existante, elle remplace avec « Annuler » et
  passe par l'avis de secret en clair (`SecretNotice`).
- Corps collé qui commence par `{` ou `[` : type JSON choisi.
- Adresse sans protocole : `http://` pour localhost, 127.0.0.1 et les adresses privées, `https://`
  ailleurs, et c'est dit.
- `{{` propose les variables connues (environnement, valeurs extraites avant, colonnes du jeu de
  données, propriétés), comme `{{$` propose les valeurs dynamiques.
- Paramètres de l'adresse : d'abord une seule source de vérité (le cœur ajoute aujourd'hui le
  tableau à une adresse qui garde sa partie `?…`, voir l'annexe), ensuite seulement leur affichage
  dans le tableau.

**À l'écran.** La liste de complétion existante sert aussi à `{{`. Gain : 4 C par étape POST.

### X13 · Le clavier d'abord

**Constat.** L'étude compte des clics ; aucun parcours n'est mené au clavier, alors que les
utilisateurs travaillent « clavier en main » (`PRODUCT.md`). On ne passe pas d'une région à l'autre
(barre latérale, éditeur, résultat), on ne va pas à l'adresse, on ne change pas de sous-onglet, on
ne déclenche pas l'action d'une notification, on n'exécute pas le test ouvert sans souris. Ctrl+S
n'enregistre qu'un contrat.

**Proposition.** Des actions de `interface::ACTIONS`, donc modifiables, à vérifier contre les
raccourcis existants :

- F6 et Maj+F6 parcourent barre latérale, éditeur, résultat ;
- Ctrl+L va à l'adresse de la requête active ;
- Ctrl+Pg suiv et Ctrl+Pg préc changent de sous-onglet dans la zone focalisée ;
- un raccourci déclenche l'action de la notification affichée ;
- « Exécuter » lance le test ou le dossier de l'onglet actif ;
- Ctrl+S enregistre tout de suite l'onglet actif (requête, environnements, réglages).

**À l'écran.** Rien. Gain : plusieurs Tab ou un détour par la souris par geste.

## 6. Améliorations parcours par parcours

Pour chaque parcours, l'étape concernée (numéro du § 4), l'amélioration, ce qu'elle change à
l'écran et le coût avant et après. Un parcours absent des tableaux n'appelle pas de changement.
« (révisé) » marque une proposition corrigée par la revue (§ 12). Deux propositions ajoutent un clic
à une action hebdomadaire pour retirer un bloc permanent (S7, et D6 pour un endpoint) : c'est voulu
(règle C2).

### 6.1 Démarrer

| Parcours · étape | Amélioration                                                                                                                                                                                                                                                                    | Impact sur l'interface                                        | Avant → après                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------- |
| D1 · options     | Retirer « Rangement » du formulaire : la notification « Ranger dans un workspace… » suffit, et un projet créé depuis un workspace y est rangé d'office.                                                                                                                         | Formulaire : trois blocs → deux.                              | 2 C + 1 S, formulaire plus court                         |
| D1 · après       | « + Ouvrir un projet » visible même quand la barre latérale est vide (et cité par l'écran D11).                                                                                                                                                                                 | Une ligne dans l'état vide.                                   | rouvrir un projet : 3 C + 1 N → 1 C + 1 N                |
| D1 · accueil     | Accroche réduite à ce qui existe ; rangée « Ou choisissez : REST » retirée tant qu'il n'y a qu'une nature ; aides au premier usage (X3).                                                                                                                                        | Une rangée et deux textes de moins.                           | —                                                        |
| D2 · 1           | Adresse sans protocole : `http://` pour une adresse locale, `https://` ailleurs (X12).                                                                                                                                                                                          | Aucun.                                                        | erreur, puis reprise → 0                                 |
| D2 · 2           | (révisé) Essai suivant depuis Ctrl+K : Entrée ouvre l'essai prérempli, Ctrl+Entrée l'envoie (X10).                                                                                                                                                                              | Un groupe « Essayer » dans la palette.                        | 3 C + 1 S + 1 T → 1 S + 3 T                              |
| D2 · formulaire  | Retirer la ligne d'origine « Intégrée à Arnod · moteur HTTP… » (elle reste dans le catalogue).                                                                                                                                                                                  | Une ligne de moins.                                           | —                                                        |
| D2 · après       | L'essai s'ouvre dans l'éditeur allégé (X1), ce qui tranche l'écart 2.2-a.                                                                                                                                                                                                       | Voir X1.                                                      | —                                                        |
| D3               | Garder la commande collée, repliée, et le jeton tant que l'essai n'est pas abandonné ; en-têtes en tableau.                                                                                                                                                                     | Une ligne repliée.                                            | —                                                        |
| D4               | Catalogue ouvert en onglet, sans démonter l'accueil ; Échap revient ; une seule nature : la fiche seule, avec « Essayer ».                                                                                                                                                      | Tableau masqué tant qu'il n'y a qu'une nature.                | saisie perdue → gardée                                   |
| D5               | « Généraliser » en premier ; notification avec « Annuler ».                                                                                                                                                                                                                     | Ordre des boutons.                                            | 1 C                                                      |
| D6, D7 · entrée  | (révisé) Un seul bouton « Ranger ▾ » dans l'en-tête d'un essai, avec les deux sorties de « Non classés » : « Comme test du référentiel… » (D6) et « Dans un projet, avec son contrat… » (D7). Il remplace la carte « Requête au point ? » et le menu ⋯ caché du contrat déduit. | Un bouton dans l'en-tête des seuls essais ; un bloc de moins. | D6 : 2 C + 1 S → 3 C ; D7 : 3 C au survol → 3 C visibles |
| D6 · nom         | Nom proposé tiré de l'opération (« GET /orders/{id}/tracking ») plutôt que « Essai 3 ».                                                                                                                                                                                         | —                                                             | 1 S → 0                                                  |
| D6 · destination | « Ranger dans » liste aussi les dossiers des autres projets.                                                                                                                                                                                                                    | Liste groupée par projet.                                     | autre projet : + 4 C par requête → 0                     |
| D6 · après       | Notification « Ouvrir le test » (X5).                                                                                                                                                                                                                                           | —                                                             | ouvrir le test : 2 à 4 C → 1 C                           |
| D7 · projet      | Projet proposé : le dernier ouvert du workspace courant ; « Créer un projet… » quand la liste est vide.                                                                                                                                                                         | —                                                             | —                                                        |
| D8               | Texte juste (« La requête … devient un template ») ; « Ranger dans » en liste.                                                                                                                                                                                                  | —                                                             | 2 C                                                      |
| D9 · entrée      | (révisé) « Importer… » dans le menu « + » d'un projet qui a déjà du contenu. La fenêtre intermédiaire reste : un sélecteur natif ne choisit pas fichier et dossier d'un coup.                                                                                                   | Une entrée de menu.                                           | impossible → 3 C + 1 N                                   |
| D9 · 3           | Workspace courant proposé pour un nouveau projet, dans le texte de l'option.                                                                                                                                                                                                    | —                                                             | rangement après coup : 3 C → 0                           |
| D10              | Ligne choisie au départ : le premier script à reprendre ; après une action, le suivant ; « Remplacer par une assertion… » ouvre la requête dans une zone à côté.                                                                                                                | —                                                             | 2 C → 1 C par script                                     |
| D11              | Focus sur l'issue recommandée ; un seul « Ouvrir le dossier ».                                                                                                                                                                                                                  | Un bouton de moins.                                           | 1 C → Entrée                                             |

### 6.2 Organiser et naviguer

| Parcours · étape | Amélioration                                                                                                                                                                                                                                                             | Impact sur l'interface                   | Avant → après                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------ |
| O1               | Une seule entrée en pied de barre latérale, « + Projet ▾ » (Nouveau projet…, Ouvrir un dossier…, Importer…, et dans un workspace « Ajouter un projet existant… ») ; « > Nouveau projet » dans Ctrl+K.                                                                    | Même place que « + Ajouter un projet ».  | depuis un projet ouvert : 4 C + 1 S → 3 C + 1 S  |
| O2 · 3           | « Ouvrir un dossier… » ouvre le projet inscrit et le range dans le workspace courant.                                                                                                                                                                                    | —                                        | 2 C + 1 N → 1 à 2 C + 1 N, projet ouvert         |
| O3               | (révisé) Changer de workspace garde les onglets ; la vue du workspace s'ouvre depuis le sélecteur, ou seule s'il n'y a aucun onglet. Barre latérale, Ctrl+K et Ctrl+N suivent le workspace choisi ; un onglet d'un autre workspace garde son projet.                     | —                                        | onglets masqués, + 1 C → 0                       |
| O3 · O4          | Une ligne du tableau « Tous les projets » ouvre le projet (clic sur le nom, Entrée).                                                                                                                                                                                     | —                                        | —                                                |
| O4               | Un seul bouton plein (« Nouveau projet ») ; « Essayer » devient secondaire.                                                                                                                                                                                              | Un bouton plein de moins.                | —                                                |
| O5               | « Ajouter à un workspace ▸ » dans le ⋯ d'un projet de la barre latérale ; bloc du formulaire retiré (D1).                                                                                                                                                                | Une entrée de menu, un bloc de moins.    | 3 C sans changer de vue                          |
| O6               | La fenêtre « Nouveau workspace » liste les projets à cocher, le projet ouvert précoché.                                                                                                                                                                                  | Une liste de cases dans la fenêtre.      | 5 C + 1 S + 1 T → 2 C + 1 S + 1 T                |
| O7               | Renommer sur place partout, sans fenêtre.                                                                                                                                                                                                                                | Fenêtre de renommage supprimée.          | 3 C + 1 S, une seule façon                       |
| O8               | (révisé) L'écran « Gérer les workspaces » reste : la vue d'un workspace ne s'affiche plus d'office (O3), elle ne peut donc pas le remplacer.                                                                                                                             | —                                        | 2 C                                              |
| O9               | ⋯ aussi sur un projet replié ; « Oublier ce projet » dans ce ⋯ ; pas de rangée d'onglets tant qu'une fenêtre n'en a qu'un.                                                                                                                                               | —                                        | 3 C → 2 C                                        |
| O10              | Pastille d'environnement réduite sur la ligne du projet (X8) ; état replié gardé (X9).                                                                                                                                                                                   | Une ligne de moins par projet déplié.    | 2 à 6 C par lancement → 0                        |
| O11              | (révisé) Un seul champ « Filtrer », celui du projet ouvert, et non un par projet déplié ; taper sur l'arbre focalisé y écrit ; le filtre couvre aussi les requêtes rangées sous un contrat. Ctrl+F garde ses deux sens actuels selon le focus (barre latérale, réponse). | Un champ au lieu d'un par projet déplié. | 1 C + 1 S → 1 S                                  |
| O12              | Projet ouvert sans onglet : ses cinq derniers éléments ouverts (« Récents ») à la place des deux lignes d'aide ; « Masquer » sur une section affichée par « Plus ».                                                                                                      | Une liste courte remplace un texte.      | rouvrir : 2 à 4 C → 1 C                          |
| O13              | Champ-bouton « Rechercher… Ctrl+K », portée changeable, récents, commandes après « > » (X10).                                                                                                                                                                            | Un champ-bouton.                         | chercher ailleurs : 2 C et onglets masqués → 1 T |
| O14              | Clic du milieu ferme un onglet.                                                                                                                                                                                                                                          | —                                        | 1 C                                              |
| O15 · O16        | ⤢ reçoit un raccourci modifiable ; le ⧉ de la barre latérale paraît aussi au focus de la poignée.                                                                                                                                                                        | —                                        | —                                                |
| O18              | Les préférences s'ouvrent sur la dernière section consultée (X9).                                                                                                                                                                                                        | —                                        | 1 T + 2 C → 1 T + 1 C                            |

### 6.3 Services, environnements, authentification, équipe

| Parcours · étape | Amélioration                                                                                                                                                                                                                                                                                                                                                                     | Impact sur l'interface                     | Avant → après                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------- |
| S1 · 1-2         | « + » ouvre directement la fenêtre de collage (Ctrl+Entrée ajoute), avec « Fichier… » et « Contrat vide » ; une adresse collée est reconnue ; un clic sur le fond ne vide plus le texte.                                                                                                                                                                                         | Menu de quatre sources supprimé.           | coller : 3 C + 1 S → 2 C + 1 S                                |
| S1 · entrée      | La carte « + Contrat » d'un projet vide ouvre la même fenêtre.                                                                                                                                                                                                                                                                                                                   | —                                          | —                                                             |
| S2               | Chemin du fichier en infobulle ; filtre des opérations au-delà d'une quinzaine ; « Enregistrer » de la source visible seulement quand elle est modifiée.                                                                                                                                                                                                                         | Une ligne de moins.                        | —                                                             |
| S3               | (révisé) Une fois toutes les requêtes créées, « Créer les requêtes » disparaît ; « ▶ Exécuter (N) » reste secondaire, à sa place : un second clic au même endroit ne lance pas toutes les opérations, DELETE compris. « Créer » visible sur la ligne active ; état replié gardé (X9).                                                                                            | Bouton désactivé retiré.                   | barre latérale : 3 C par session → 1 C                        |
| S4               | ▶ sur la ligne d'un contrat ; pastille avant le bouton ; un message sans environnement actif ; « conformité au contrat » écrit une fois, « Voir l'opération ».                                                                                                                                                                                                                   | ▶ sur la ligne ; ligne de run plus courte. | 2 C → 1 C                                                     |
| S5               | Suppr sur la ligne d'un contrat ; « Annuler » rouvre aussi les onglets fermés.                                                                                                                                                                                                                                                                                                   | —                                          | 2 C ou 1 T                                                    |
| S6 · 1-4         | « Garder comme réponse attendue » dans la ligne d'état d'une requête liée (X2) ; le côté résultat reste sur l'onglet choisi.                                                                                                                                                                                                                                                     | Une action dans la ligne d'état.           | 4 C → 2 C                                                     |
| S6 · en-tête     | « Délier » passe dans le menu ⋯, avec « Annuler » ; carte « Requête au point ? » retirée sous un endpoint.                                                                                                                                                                                                                                                                       | Un lien et un bloc de moins.               | —                                                             |
| S7               | Transfert depuis le menu ⋯ ; nom tiré de l'opération ; tests existants proposés ; notification « Ouvrir le test ».                                                                                                                                                                                                                                                               | —                                          | 2 C → 3 C (action rare passée au menu) ; ouvrir le test : 1 C |
| S8               | Pastille dans l'en-tête (X8) ; la page des environnements marque l'actif et propose « Utiliser » ; « > Environnement : … » dans Ctrl+K.                                                                                                                                                                                                                                          | Une pastille par en-tête.                  | 2 C sur place                                                 |
| S9 · ordre       | (révisé) La valeur d'une ligne nouvelle n'est écrite qu'une fois son nom et sa portée posés ; un nom qui ressemble à un secret (`import::looks_secret`) est proposé en « locale » d'office.                                                                                                                                                                                      | —                                          | ferme le défaut 1 de l'annexe                                 |
| S9 · partagée    | Focus dans le nom après « + Variable » (X4).                                                                                                                                                                                                                                                                                                                                     | —                                          | 4 C + 2 S → 3 C + 2 S                                         |
| S9 · locale      | « + Variable locale » ajoute une ligne locale, valeur masquée.                                                                                                                                                                                                                                                                                                                   | Un bouton à côté de « + Variable ».        | ≈ 7 C + 2 S → 3 C + 2 S                                       |
| S9 · inconnue    | « Ajouter » d'une variable inconnue ouvre un champ de valeur sur place ; portée proposée selon le nom.                                                                                                                                                                                                                                                                           | Un champ dans la ligne d'alerte.           | 3 C + 1 S → 1 C + 1 S                                         |
| S9 · page        | Un seul « + Nouvel environnement » ; aides au premier usage (X3).                                                                                                                                                                                                                                                                                                                | Un bouton et trois textes de moins.        | —                                                             |
| S10              | (révisé) « Utiliser maintenant » cochée, sauf pour un environnement protégé, qui ne devient jamais actif à sa création.                                                                                                                                                                                                                                                          | Une case dans la fenêtre.                  | 5 C + 1 S → 3 C + 1 S                                         |
| S11              | Copier : tous les environnements cochés ; projet proposé : le dernier ouvert du workspace courant.                                                                                                                                                                                                                                                                               | —                                          | 3 C + n C → 2 C                                               |
| S12              | (retiré) La confirmation d'un environnement protégé reste demandée à chaque envoi : X8 et X10 rendent le changement d'environnement plus facile, ce n'est pas le moment d'alléger le garde-fou.                                                                                                                                                                                  | —                                          | + 1 C par envoi (gardé)                                       |
| S13              | (révisé) « Hériter » d'office pour une requête nouvelle dont l'adresse vise le projet (elle commence par `{{baseUrl}}` ou un hôte de ses environnements) ; « Aucune » sinon, pour ne pas envoyer le jeton du projet à un autre service. Une requête créée d'un contrat garde l'authentification calculée. Pastille ⚠ sur « Auth » pour un secret en clair.                       | —                                          | 3 C par requête → 0 quand elle vise le projet                 |
| S14              | Authentification d'un dossier dans sa vue (onglet « Propriétés ») ; pas de rangée d'onglets tant qu'il n'y en a qu'un ; environnement du secret et du jeton choisi dans la fenêtre.                                                                                                                                                                                              | Une section dans la vue d'un dossier.      | dossier : impossible → 3 C + saisies                          |
| S16              | « Partager avec l'équipe… » dans le ⋯ du projet ; dépôt du même nom présélectionné.                                                                                                                                                                                                                                                                                              | Une entrée de menu.                        | 4 C + 1 S → 3 C + 1 S                                         |
| S17              | La barre d'état récupère en un clic quand il y a à récupérer et rien à envoyer ; le panneau se ferme après un succès ; un seul « Récupérer ».                                                                                                                                                                                                                                    | Un bouton de moins.                        | 3 C → 1 C                                                     |
| S18              | (révisé) Rien n'est précoché : la fusion règle déjà seule les éléments changés d'un seul côté, et la fenêtre ne montre que ceux changés des deux, pour lesquels aucun choix n'est sûr. « Garder les deux » pour une ligne de liste ; « Valider et envoyer » quand des envois attendent. Pas de « Tout garder le mien » : il ferait perdre le travail d'un collègue sans le voir. | —                                          | 4 C → 2 C pour un élément                                     |
| S19              | « Renseigner » ouvre l'environnement nommé, focus sur le premier secret vide ; le bandeau nomme tous les environnements et leurs secrets.                                                                                                                                                                                                                                        | —                                          | 3 à 4 C + 1 S → 1 C + 1 S                                     |

### 6.4 Construire des tests

| Parcours · étape | Amélioration                                                                                                                                                                                                                                                        | Impact sur l'interface                      | Avant → après                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------ |
| T1               | Le test se crée sur place dans l'arbre, nom sélectionné ; Entrée valide (par le renommage) et ouvre l'étape 1 (X6).                                                                                                                                                 | Pas de fenêtre de renommage.                | 5 C + 1 S → 2 C + 1 S                                  |
| T1 · Ctrl+N      | Ctrl+N crée dans le dossier de la ligne focalisée ou de l'onglet actif ; sur un test, il ajoute une étape.                                                                                                                                                          | —                                           | test déplacé de la racine : 4 C → 0                    |
| T2 · 2           | Méthode en tête de l'adresse, cURL collé, JSON reconnu au collage (X12).                                                                                                                                                                                            | —                                           | étape POST avec corps JSON : 7 C + 2 S → 3 C + 2 S     |
| T2 · 1           | « Dupliquer l'étape » dans le ⋯ d'une étape et dans la barre des étapes.                                                                                                                                                                                            | Une entrée de menu.                         | étape voisine : 1 C + 1 S + réglages → 2 C + retouches |
| T2 · 1           | « + Étape » se comporte de même en Liste et en Schéma (Q7).                                                                                                                                                                                                         | —                                           | —                                                      |
| T3 · relire      | `{{` propose les variables connues (X12).                                                                                                                                                                                                                           | Liste de complétion existante.              | nom tapé de mémoire → choisi                           |
| T3 · extraire    | « Extraire dans une variable » montre le nom proposé, modifiable sur place ; dans le panneau d'une étape, la section « Extraire » devient modifiable.                                                                                                               | Un champ dans le menu de la valeur.         | renommer : détour → 0                                  |
| T3 · scénario    | (révisé) Test nommé à la création (T1), étape 1 saisie en « POST {{baseUrl}}/orders » et corps collé (T2), onglet Variables visible sur une étape (X1), extraction avec focus (X4), `{{id}}` choisi (T3).                                                           | —                                           | 17 C + 7 S → 8 C + 7 S                                 |
| T4               | Dossier créé sur place, parent déplié, dossier ouvert (X6) ; « Requête libre » aussi dans le ⋯ et la vue d'un dossier.                                                                                                                                              | Fenêtre de nom supprimée.                   | 3 C + 1 S → 2 C + 1 S                                  |
| T5               | (révisé) Titres de l'onglet d'un test, de la vue d'un dossier et de l'éditeur modifiables sur place, validés par Entrée ou à la sortie du champ ; nom présélectionné ; « Supprimer l'étape » avec « Annuler » ; Ctrl+Z tant que la notification est affichée (X11). | —                                           | renommer depuis l'onglet : 3 C + 1 S → 1 C + 1 S       |
| T6               | Vue de la racine du référentiel ; repère de dépôt dans la liste d'un test.                                                                                                                                                                                          | —                                           | racine : impossible → 1 G                              |
| T7               | Une seule fenêtre « Copier ou déplacer… » pour requête, test et dossier ; tests et dossiers glissables ; « Dupliquer » dans le ⋯ d'un test.                                                                                                                         | Un sous-menu de moins.                      | dupliquer un test : 4 C → 2 C                          |
| T8               | (révisé) Le premier Ctrl+clic ne prend que l'élément cliqué ; dans la vue d'un dossier, Ctrl+clic et Maj+clic sur les lignes, sans colonne de cases permanente.                                                                                                     | —                                           | —                                                      |
| T9               | Le champ d'étiquette reste ouvert après Entrée ; étiquettes dans l'en-tête d'un test ; le filtre de la vue d'un dossier s'appelle « Filtrer ▾ ».                                                                                                                    | —                                           | n étiquettes : n C + n S → 1 C + n S                   |
| T10 · insérer    | « + » entre deux étapes au survol et au focus de la Liste ; un seul « + Étape ▾ », sous la liste.                                                                                                                                                                   | Huit liens → un bouton.                     | condition entre deux étapes : 2 C + 1 G → 2 C          |
| T10 · modifier   | Double-clic sur une étape requête : l'ouvre dans l'éditeur.                                                                                                                                                                                                         | —                                           | 2 C → 1 double-clic                                    |
| T10 · exécuter   | « ▶ Exécuter le test » reste dans l'onglet du test : marques et durées sur les étapes ; « Voir le run ».                                                                                                                                                            | Un lien.                                    | revenir au test : 1 C → 0                              |
| T10 · lire       | (révisé) Résumé et note retirés ; « puis → n » masqué quand l'étape suivante est la suivante ; une seule numérotation ; Liste ou Schéma gardé ; la dernière exécution en un seul lien ; « Réglages du test » et « Dans les campagnes » dans Propriétés.             | Environ sept éléments de moins.             | —                                                      |
| T11              | Grille de tableur : Tab, Entrée sur la dernière ligne, focus dans la ligne ajoutée ; « Tableau / Fichier CSV » en vrai choix ; onglet « Données » masqué sur une étape de test.                                                                                     | —                                           | 2 colonnes, 3 cas : ≈ 11 C + 6 S → 2 C + 6 S           |
| T12              | « Avant / Après » devient un onglet de la vue d'un dossier, qui ne montre que les phases remplies ; seules les natures jouables sont proposées ; une étape Template reçoit son choix de template.                                                                   | Un onglet ; les phases utilisées seulement. | 4 C + 1 S → 3 C + 1 S                                  |
| T13              | Focus dans le nom après « + Propriété » (X4).                                                                                                                                                                                                                       | —                                           | 5 C + 2 S → 4 C + 2 S                                  |
| T14              | « Créer un template… » dans le ⋯ d'un dossier ou d'un test ; « Depuis un template ▸ » dans le menu « + » d'un dossier, masqué tant que le projet n'a pas de template.                                                                                               | Un lien de moins, une entrée de menu.       | utiliser : 4 à 6 C → 3 C                               |

### 6.5 Envoyer, vérifier, exécuter

| Parcours · étape       | Amélioration                                                                                                                                                                                                                                                                                                                              | Impact sur l'interface                   | Avant → après                                    |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------ |
| E1 · 1-2               | Ouvrir sans aperçu (double-clic, Entrée) place le curseur dans l'adresse ; Ctrl+L y va de partout (X13).                                                                                                                                                                                                                                  | —                                        | 3 C + 1 S → 1 double-clic + 1 S + 1 T            |
| E1 · requête libre     | Créée sur place, sans fenêtre de nom ; nom tiré une fois de l'adresse collée (X6).                                                                                                                                                                                                                                                        | Fenêtre de nom supprimée.                | 4 C + 2 S + 1 T → 2 C + 1 S + 1 T                |
| E1 · saisie            | Méthode en tête, cURL collé, JSON reconnu (X12) ; focus dans la ligne ajoutée (X4) ; temps écoulé pendant l'envoi.                                                                                                                                                                                                                        | —                                        | corps JSON : + 4 C + 1 S → + 1 C + 1 S           |
| E1 · variable inconnue | Valeur et portée saisies sur place (S9).                                                                                                                                                                                                                                                                                                  | Un champ dans la ligne d'alerte.         | 3 C + 1 S → 1 C + 1 S                            |
| E1 · environnement     | (révisé) Pastille dans la ligne de titre ; cadenas sur « Envoyer » pour un environnement protégé (X8).                                                                                                                                                                                                                                    | Une pastille réduite.                    | —                                                |
| E2                     | `</>` copie aussitôt, comme Ctrl+Maj+C ; la notification propose « Voir ».                                                                                                                                                                                                                                                                | —                                        | 2 C → 1 C                                        |
| E3                     | Une rangée d'onglets (X2) ; sous-onglet gardé (X9) ; filtre JSONPath derrière une icône du corps (Ctrl+F) ; « Effacer » avec « Annuler ».                                                                                                                                                                                                 | Une rangée et une ligne d'aide de moins. | + 1 C à chaque retour → 0                        |
| E4                     | Le menu d'une valeur du corps propose « + Assertion (égal à « … ») » avant « Extraire » ; l'assertion est évaluée aussitôt sur la dernière réponse, sans changer ni le statut de la requête ni son historique.                                                                                                                            | Une entrée de menu.                      | 3 C + 1 S (JSONPath) → 3 C                       |
| E5                     | (révisé) Les propositions s'affichent dans l'onglet Assertions vide du résultat, en liste à cocher : le statut est coché, les égalités sur les données (fragiles) ne le sont pas ; « Ajouter les cochées ». Aucune invite permanente.                                                                                                     | —                                        | 3 C → 2 C                                        |
| E6                     | (révisé) L'onglet Assertions reste au résultat, avec ✓ ou ✕, le message, « Ignorer pour ce résultat » et « Retirer » (« Annuler ») ; il s'ouvre de lui-même sur un échec ; le panneau des échecs disparaît ; l'éditeur marque ses lignes ✓ ou ✕.                                                                                          | Un panneau en double de moins.           | agir sur un échec : 1 C partout                  |
| E7                     | (révisé) La carte du certificat s'affiche dans le panneau d'échec ; « Faire confiance », puis « Renvoyer » : une décision de sécurité ne déclenche pas d'envoi. « Réessayer » dans tout échec réseau ; « Envoyé » et « Chronologie » restent consultables.                                                                                | Une carte dans le panneau.               | 3 C, fermer, renvoyer → 2 C                      |
| E8                     | Ne lister que les éléments qui diffèrent.                                                                                                                                                                                                                                                                                                 | Des lignes de moins.                     | 1 à 2 C                                          |
| E9 · lancer            | ▶ sur la ligne d'un test (X7) ; raccourci « Exécuter » (X13) ; lancé depuis l'onglet d'un test, le run s'y affiche (T10).                                                                                                                                                                                                                 | ▶ sur la ligne.                          | test : 2 C → 1 C                                 |
| E9 · lire              | (révisé) Une ligne de run alimente le résultat gardé (`ResultBook`) comme un envoi : ouvrir la requête montre sa dernière exécution, celle du run, sans la renvoyer et sans stockage nouveau (relever `MAX_RESULTS`). Une ligne à plusieurs cas montre le dernier et sa barre des cas. Cible et comptes écrits une fois ; filtres gardés. | Ligne de run : dix éléments → sept.      | voir la réponse d'une ligne : 2 C + renvoi → 1 C |
| E9 · rouvrir           | (révisé) « Dernier run » dans le ⋯ d'un dossier ou d'un test rouvre l'onglet du dernier run gardé. Le compte « 3/4 » de la barre latérale n'y mène pas : il compte les dernières exécutions, envois seuls compris.                                                                                                                        | Une entrée de menu.                      | relancer → 2 C                                   |
| E9 · rapports          | « Exporter ▾ » (JUnit, Allure, HTML) dans l'en-tête du run (Q9).                                                                                                                                                                                                                                                                          | Un bouton secondaire.                    | impossible → 2 C + 1 N                           |
| E10                    | (révisé) La commande copiée reste relative, pour la CI lancée depuis le dossier du projet ; « Copier la commande » propose aussi la forme avec `--projet`, pour un lancement d'ailleurs ; elle est aussi dans l'en-tête d'un run et d'un test.                                                                                            | —                                        | 2 C                                              |

### 6.6 Parcours ajoutés par la revue

| Parcours                                    | Amélioration                                                                                                                                                                                         | Impact sur l'interface             | Avant → après                             |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------- |
| N1 · Déboguer l'étape N                     | « ▶ Jusqu'ici » dans le ⋯ d'une étape : joue les étapes 1 à N et s'arrête ; l'éditeur de l'étape montre sa réponse. « ▶ À partir d'ici » rejoue la suite avec les valeurs extraites gardées.         | Deux entrées de menu.              | N étapes envoyées une à une (2 N C) → 2 C |
| N2 · Valeurs extraites après un redémarrage | Une variable inconnue qui est extraite par une étape précédente propose « Rejouer les étapes 1 à N−1 » dans sa ligne d'alerte. Rien n'est gardé sur disque : une valeur extraite peut être un jeton. | Une action dans la ligne d'alerte. | 2 à 4 C → 1 C                             |
| N3 · Résultat sur un second écran           | Le résultat détaché garde tout ce qu'il faut pour agir : onglet Assertions, « Garder comme réponse attendue », « Envoyé » (X2, E6) ; Ctrl+Entrée depuis sa fenêtre renvoie la requête active.        | —                                  | aller-retour entre fenêtres → 0           |
| N4 · Enregistrer par réflexe                | Ctrl+S enregistre tout de suite l'onglet actif et montre « ✓ Enregistré » (X13).                                                                                                                     | —                                  | sans effet → 1 T                          |

## 7. Ce que chaque écran perd et gagne

Le bilan doit rester négatif en nombre d'éléments affichés : chaque ajout du § 6 est compensé sur le
même écran.

| Écran                                      | Aujourd'hui                                                                                                                                                                                       | Retiré                                                                                                                                                                                         | Ajouté                                                                                                                                    | Après                                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Onglet d'une requête (5.1-b, 3.2-a, 4.1-b) | ≈ 35 contrôles ; quatre rangées d'onglets (zone, éditeur, deux au résultat), cinq sur une étape ; 9 à 10 onglets coupés ; 2 à 4 aides ; panneau d'échecs en double ; carte « Requête au point ? » | rangée Nom / Description / Étiquettes, fil d'Ariane, barre des étapes (fondue dans le titre), onglets rares, rangée « Réponse \| Réponses attendues », horloge, panneau d'échecs, aides, carte | titre modifiable, pastille réduite dans la ligne de titre, description sur une ligne si elle existe, « + Assertion » au menu d'une valeur | ≈ 24 contrôles ; trois rangées d'onglets, zone comprise, y compris sur une étape                                  |
| Onglet d'un test (4.2-a)                   | ≈ 19 contrôles, huit liens d'ajout, résumé répété, note de trois lignes                                                                                                                           | huit liens, « + Étape ▾ » de l'en-tête, résumé et « 3 étapes » répétés, note, « puis → n » linéaires, réglages et campagnes                                                                    | « + » entre étapes au survol, pastille, « Voir le run »                                                                                   | ≈ 12 contrôles                                                                                                    |
| Vue d'un dossier (4.1-a bis)               | quatre actions au même rang, deux « + Étiquette », note avec lien                                                                                                                                 | « Créer un template » (→ ⋯), note                                                                                                                                                              | onglet « Avant / Après », pastille                                                                                                        | trois actions et ⋯, un « + Étiquette », pas de colonne de cases ; un seul en-tête pour toutes les vues de dossier |
| Barre latérale, projet déplié (1.2-a)      | ≈ 15 contrôles fixes, ligne de pastille, un champ de filtre par projet déplié                                                                                                                     | ligne de pastille, champs de filtre des projets non ouverts                                                                                                                                    | champ-bouton « Rechercher… », ▶ sur un test et un contrat (au survol)                                                                     | une à deux lignes de moins par projet                                                                             |
| Accueil (2.1-a)                            | six blocs, huit boutons, deux champs, trois aides                                                                                                                                                 | rangée REST, « Rangement », ligne d'origine, aides                                                                                                                                             | —                                                                                                                                         | quatre blocs                                                                                                      |
| Tous les projets (1.1-e)                   | deux boutons pleins, projets listés deux fois                                                                                                                                                     | un bouton plein                                                                                                                                                                                | lignes ouvrables                                                                                                                          | un bouton plein                                                                                                   |
| Environnements (3.3-a)                     | deux « + Nouvel environnement », introduction, deux aides                                                                                                                                         | un bouton, trois textes                                                                                                                                                                        | « + Variable locale », marque de l'actif, « Utiliser »                                                                                    | —                                                                                                                 |
| Run (5.2-f)                                | lignes de dix éléments, comptes répétés                                                                                                                                                           | cible et comptes en double                                                                                                                                                                     | « Exporter ▾ », « Copier la commande », réponse de la ligne choisie                                                                       | lignes de sept éléments                                                                                           |
| Contrat (3.1-e)                            | chemin du fichier, bouton désactivé « (0) »                                                                                                                                                       | chemin (→ infobulle), bouton désactivé                                                                                                                                                         | filtre au-delà de quinze opérations                                                                                                       | —                                                                                                                 |
| Synchronisation (7.1-b)                    | deux « Récupérer »                                                                                                                                                                                | un « Récupérer »                                                                                                                                                                               | —                                                                                                                                         | —                                                                                                                 |

## 8. Priorités et découpage en lots

Le rang croise la fréquence du parcours (§ 3), les clics gagnés par passage et le gain de clarté ;
l'effort est une estimation (S : quelques jours, M : une à deux semaines, L : plus, avec le cœur).
La sécurité passe avant les clics.

| Rang | Proposition                                                                                                                               | Parcours           | Gain                                                    | Effort | Lot                     |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------- | ------ | ----------------------- |
| 0    | Défaut 1 de l'annexe : ne rien écrire d'une variable nouvelle avant son nom et sa portée ; « locale » proposée pour un nom de secret (S9) | S9                 | plus de secret écrit dans le projet par erreur          | S      | qualité, avant tout lot |
| 1    | Éditeur allégé, résultat sur une rangée, aides au premier usage (X1, X2, X3)                                                              | E1, E3, S6, T2     | l'écran le plus utilisé passe de ≈ 35 à ≈ 24 contrôles  | M      | A                       |
| 2    | Assertion depuis une valeur, propositions dans l'onglet vide, panneau d'échecs supprimé (E4 à E6)                                         | E4, E5, E6         | 3 C + 1 S → 3 C ; 3 C → 2 C ; un échec affiché une fois | M      | A                       |
| 3    | Ce qui est ouvert le reste (X9)                                                                                                           | O10, S3, E3, T10   | 1 C par retour sur un onglet, 2 à 6 C par lancement     | S      | A                       |
| 4    | Clavier (X13) et Ctrl+S (N4)                                                                                                              | toute la famille E | plusieurs Tab par geste                                 | S      | B                       |
| 5    | Saisie qui comprend et complétion de `{{` (X12), après la source de vérité des paramètres                                                 | E1, T2, T3         | 4 C par étape POST                                      | M      | B                       |
| 6    | Créer puis nommer sur place, Ctrl+N contextuel (X6)                                                                                       | T1, T4, E1         | 3 C par test, 1 C par dossier                           | S      | C                       |
| 7    | Run : ▶ sur un test, run dans l'onglet du test, ligne de run dans le résultat gardé, « Dernier run » (E9, T10)                            | E9, T10            | 1 C par run ; plus de renvoi pour lire un échec         | M      | D                       |
| 8    | Déboguer une étape et retrouver les valeurs extraites (N1, N2)                                                                            | N1, N2             | 2 N C → 2 C                                             | M      | D                       |
| 9    | Environnement visible (X8), nouvel environnement actif sauf protégé, « + Variable locale », valeur sur place (S8 à S10)                   | S8, S9, S10, E1    | 2 à 4 C                                                 | M      | E                       |
| 10   | « Hériter » quand la requête vise le projet, authentification d'un dossier (S13, S14)                                                     | S13, S14           | 3 C par requête                                         | S, M   | E                       |
| 11   | Workspace : onglets gardés (O3)                                                                                                           | O3                 | contexte gardé, 1 C                                     | S      | F                       |
| 12   | Ctrl+K (X10)                                                                                                                              | O13, D2, S8        | actions rares sorties de l'écran                        | M      | F                       |
| 13   | Notifications avec suite, « Annuler » partout dans la limite de la notification (X5, X11)                                                 | D6, S7, E6, T5     | 1 C par cas                                             | S      | C                       |
| 14   | Échec de certificat en deux temps (E7)                                                                                                    | E7                 | 3 C + 2 gestes → 2 C                                    | S      | E                       |
| 15   | Grille du jeu de données (T11)                                                                                                            | T11                | ≈ 9 C                                                   | S      | D                       |
| 16   | Sortir de « Non classés » par « Ranger ▾ » (D6, D7)                                                                                       | D6, D7             | sortie visible                                          | S      | G                       |
| 17   | Synchronisation en un clic, « Valider et envoyer » (S17, S18)                                                                             | S17, S18           | 2 C par récupération ou par conflit                     | S      | H                       |
| 18   | Import et projets (D9, O1, O2, O6)                                                                                                        | D9, O1, O2, O6     | 1 à 3 C ; entrée manquante                              | S      | G                       |

Avant le lot A, les parcours quotidiens sont écrits en e2e avec un compteur d'actions (§ 10), pour
mesurer chaque lot avant et après. Chaque lot suit le processus du dépôt : la maquette change
d'abord (`docs/maquette-etat.yml`), puis un plan rédigé à partir de `docs/modele-plan.md`, une
branche `claude/parcours-<lot>` et une pull request ; chaque changement de comportement vient avec
son test de preuve. Les lots sont à rapprocher, avant planification, des lots encore ouverts de
`docs/plan-qualite-mvp.md` et de `docs/plan-alignement-maquette.md`.

| Lot                                    | Contenu                                        | Écrans de la maquette à reprendre d'abord |
| -------------------------------------- | ---------------------------------------------- | ----------------------------------------- |
| A · L'onglet d'une requête             | X1, X2, X3 (requête), X9, E2 à E6, S6, N3      | 5.1-b, 5.1-b bis, 5.1-c, 3.2-a, 4.1-b     |
| B · Clavier et saisie                  | X12, X13, X4, T3, E1, N4                       | 5.1-b ter, 5.1-h                          |
| C · Créer, nommer, annuler             | X5, X6, X11, T1, T4, T5, T7, T9                | 4.1-a, 4.1-b, 4.1-f                       |
| D · Tests et runs                      | X7 (test, contrat), T10 à T14, E9, E10, N1, N2 | 4.2-a, 4.3-a, 4.7-a, 4.7-c, 5.2-d         |
| E · Environnements et authentification | X8, S8 à S14, E7                               | 3.3-a, 3.3-b, 3.4-a, 3.4-b, 5.1-i         |
| F · Navigation                         | X10, O3 à O13, O18                             | 1.1-a à 1.1-e, 1.2-a, 1.5-a               |
| G · Démarrer et « Non classés »        | D1 à D11, O1, O2, O6                           | 2.1-a, 2.2-a à 2.2-d, 2.3-a, 2.3-b        |
| H · Équipe                             | S16 à S19                                      | 7.1-a à 7.1-e                             |

## 9. Questions à trancher

| Question                                                                                                                                                                                     | Recommandation                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1 · Le nom de la requête devient-il le titre modifiable de l'éditeur, validé par Entrée ou à la sortie du champ, la description passant sur une ligne sous le titre (X1) ?                  | Oui.                                                                                                                                                                                                        |
| Q2 · Où lire les résultats des assertions (E6) ?                                                                                                                                             | Tranché par la revue : dans l'onglet Assertions du résultat, avec ses actions ; l'éditeur marque ses lignes ✓ ou ✕. Le résultat détaché, la conformité au contrat et les tests des scripts Bruno l'exigent. |
| Q3 · Quels onglets restent visibles dans la rangée du résultat (X2) ?                                                                                                                        | Corps, En-têtes, Assertions, Envoyé, Historique ; « Réponses attendues » pour une requête liée à un contrat ou qui en a ; Chronologie dans « Plus ▾ ».                                                      |
| Q4 · Comment rouvrir la réponse d'une ligne de run (E9) ?                                                                                                                                    | Par le résultat gardé (`ResultBook`), alimenté par le run comme par un envoi : aucun stockage nouveau.                                                                                                      |
| Q5 · (retirée) Confirmation d'un environnement protégé une fois par session ?                                                                                                                | Non : elle reste à chaque envoi (S12).                                                                                                                                                                      |
| Q6 · « Hériter » par défaut pour une requête nouvelle (S13) ?                                                                                                                                | Seulement quand son adresse vise le projet ; aucun fichier existant n'est réécrit.                                                                                                                          |
| Q7 · « + Étape » en Liste : rester dans l'onglet du test, comme le Schéma (T2) ?                                                                                                             | Oui, avec « Ouvrir dans l'éditeur » à un double-clic.                                                                                                                                                       |
| Q8 · (révisée) L'écran « Gérer les workspaces » disparaît-il ?                                                                                                                               | Non : il reste (O3, O8).                                                                                                                                                                                    |
| Q9 · L'export des rapports (JUnit, Allure, HTML) entre-t-il dans l'interface (E9) ?                                                                                                          | Oui, le cœur les sait déjà écrire (`report/`).                                                                                                                                                              |
| Q10 · Un essai lancé depuis Ctrl+K s'envoie-t-il par Entrée (D2) ?                                                                                                                           | Non : Entrée ouvre l'essai prérempli, Ctrl+Entrée l'envoie.                                                                                                                                                 |
| Q11 · Conflit d'équipe : une action « Tout garder le mien » (S18) ?                                                                                                                          | Non : chaque élément changé des deux côtés se choisit ; une action groupée ferait perdre le travail d'un collègue sans le voir.                                                                             |
| Q12 · Aides au premier usage (X3) : lesquelles, et comment les revoir ?                                                                                                                      | Une par écran au plus ; « Revoir les aides » dans la section Apparence des préférences.                                                                                                                     |
| Q13 · À 1280 px, éditeur et résultat côte à côte, la ligne de titre ne tient pas en entier (pastille coupée, « Modifié depuis l'envoi » abrégé, relevé par la seconde passe) : que réduire ? | Sous une largeur d'éditeur d'environ 560 px, la pastille se réduit au carré de couleur (nom en infobulle et dans son nom accessible) ; le résultat reste à côté, Ctrl+J le met dessous.                     |

## 10. Limites, couverture e2e et mesure

Les comptes viennent de la lecture des gabarits et de l'aperçu sur le faux cœur, pas d'une mesure
dans l'application réelle ; la revue a trouvé une erreur de compte (le scénario de T3 coûtait 17 C,
pas 16). Plusieurs parcours ne sont pilotés par aucun e2e : la fenêtre d'import, l'inscription d'un
dossier existant, Ctrl+Entrée, l'annulation d'un envoi, « Relancer les échecs », l'exécution d'une
sélection ou d'un projet, « Faire confiance », l'ajout d'un contrat par adresse ou par fichier, la
suppression d'un contrat, « Délier », « Hériter », la portée locale d'une variable, la copie
d'environnements, la confirmation d'un environnement protégé, la fenêtre de transfert d'un
endpoint, l'envoi seul de la synchronisation, les secrets manquants, le renommage et la suppression
dans l'arbre, Ctrl+C / Ctrl+V, le transfert vers les templates et la construction d'un test par
l'interface. Chaque lot du § 8 qui touche l'un de ces parcours lui ajoute son scénario.

Pour vérifier les gains au lieu de les estimer :

- **Compteur d'actions.** Les parcours quotidiens (D2, O3, O10, O11, O13, S8, S17, T1, T2, T3,
  E1, E3, E4, E6, E9) sont écrits en e2e, avec un compteur de clics et de touches ; chaque lot les
  rejoue et donne le compte avant et après.
- **Budget d'écran.** `scripts/apercu.mjs` vérifie sur l'aperçu, comme le détecteur Impeccable, les
  rangées `role="tablist"` visibles (deux au plus sous la barre des zones), les éléments
  focalisables hors listes (25 au plus), un seul bouton `primary`, aucune aide permanente hors état
  vide.
- **Débutant.** Un parcours « première heure » (essayer, créer un projet, importer, écrire un test
  de trois étapes, l'exécuter, lire un échec) est testé avec trois à cinq personnes venues de Bruno
  ou de SoapUI, avant le lot A et après le lot C : X3, « Plus ▾ » et les actions passées au menu ⋯
  ne doivent pas perdre le débutant.

## 11. Nouvelle version de la maquette

La maquette (Claude Design, « Application Tests Automatiques ») a été redessinée le 2 décembre 2026
selon cette étude, en deux passes : la première selon la version 0.1, la seconde selon la revue
(§ 12), qui a corrigé ou retiré des propositions déjà dessinées (onglet Assertions revenu au
résultat, pastille d'environnement sortie de la rangée d'adresse, préchoix d'un conflit d'équipe et
dispense de confirmation d'un environnement protégé retirés, un état par écran, en-tête commun des
vues de dossier). Elle reste la référence : chaque écran redessiné porte dans
`docs/maquette-etat.yml` un écart « aligner : code » qui dit ce que l'application fait encore
autrement ; les lots du § 8 les retirent un à un.

| Page                         | Écrans redessinés        | Propositions                                 |
| ---------------------------- | ------------------------ | -------------------------------------------- |
| 1.1 Workspaces               | e                        | O3, O4, X3                                   |
| 1.2 Barre latérale           | a, a ter                 | O1, O9, O10, O11, X7, X8, X10, D9, T14       |
| 1.5 Recherche                | a                        | X10, O13                                     |
| 2.1 Accueil et premier essai | a, a bis                 | D1, X3                                       |
| 2.2 Non classés              | a, b, d                  | D6, D7, X1, X2, X5, X8                       |
| 2.3 Import                   | b                        | D9                                           |
| 3.1 Contrats de service      | e, g                     | S2, S3, S4, X8                               |
| 3.2 Endpoint                 | a, c                     | X1, X2, X8, S6, S7, D6                       |
| 3.3 Environnements           | 0, a, b, c               | S8, S9, S10, X3, X4, X8                      |
| 3.4 Authentification         | a                        | S14, X3                                      |
| 4.1 Référentiel de tests     | a, a bis, b              | T1, T4, T5, T8, T9, T12, T14, X1, X3, X6, X7 |
| 4.2 Tests et étapes          | a, b bis                 | T3, T5, T9, T10, E4, X1, X2, X3, X4, X8      |
| 4.7 Jeux de données          | a, c                     | T11, T12, X3, X4                             |
| 5.1 Envoi et réponse         | a, b, b bis, b ter, h, i | X1, X2, X3, X8, X12, E1, E3, E4, E6, E7, S9  |
| 5.2 Exécution d'un dossier   | d, f                     | E9, X3, X7, X8                               |
| 7.1 Synchronisation          | b, c, e                  | S17, S18, S19                                |

Des écarts transverses (« aligner : maquette ») suivent ce qui reste à reprendre dans la maquette
elle-même : les autres écrans qui montrent l'onglet d'une requête gardent l'ancienne forme (X1, X2),
les autres barres latérales gardent la pastille d'environnement sur une ligne à part (X8), et le
statut d'un test y est encore un point de couleur seul. Non dessiné : la création d'un workspace
avec ses projets à cocher (O6), que la maquette montre comme un champ du menu du sélecteur
(1.1-b bis), et les parcours ajoutés N1 à N4.

## 12. Revue critique (version 0.2)

La version 0.1 a été relue de trois façons : une autocritique, une revue des propositions
confrontées au code et aux règles du produit, et une revue des 37 écrans redessinés sur leurs
captures avant et après. Ce qui suit dit ce que chaque lecture a trouvé et ce qui a changé ; les
sections 5 à 11 portent déjà les corrections.

### 12.1 Propositions corrigées ou retirées

| Proposition                                    | Ce qui n'allait pas                                                                                                                                                                                                                                                                                                   | Correction                                                                                                        |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| S18 · conflit d'équipe préréglé                | La fusion règle déjà seule tout élément changé d'un seul côté (`sync/merge.rs:167-175`) ; la fenêtre ne montre que les éléments changés des deux côtés (`watch/conflict.rs:311-318`) : aucun choix n'y est sûr. « Tout garder le mien » ferait perdre le travail d'un collègue sans le voir.                          | Rien de précoché, pas d'action groupée ; « Valider et envoyer » gardé.                                            |
| X11 · Ctrl+Z sur toute action de l'arbre       | L'annulation supprime et réécrit sans vérifier ce que les fichiers sont devenus (`tree/undo.rs:51-80`) ; disponible longtemps après coup, elle effacerait un travail fait depuis.                                                                                                                                     | Ctrl+Z limité à la notification affichée.                                                                         |
| S13 · « Hériter » par défaut                   | L'authentification héritée part quelle que soit l'adresse (`request/resolve.rs:452-459`) : le jeton du projet irait à un autre service.                                                                                                                                                                               | « Hériter » seulement quand la requête vise le projet.                                                            |
| S10, S12, X8, X10 · garde-fous d'environnement | Ensemble, ils rendaient le changement d'environnement plus facile et la confirmation d'un environnement protégé plus rare.                                                                                                                                                                                            | S12 retiré ; S10 jamais pour un environnement protégé ; cadenas sur « Envoyer » ; un run écrit son environnement. |
| S9 · ordre de saisie                           | « + Variable locale » comptait sur le bon choix de l'utilisateur ; la valeur sur place d'une variable inconnue reproduisait le défaut 1.                                                                                                                                                                              | Rien d'écrit avant nom et portée ; « locale » proposée pour un nom de secret ; rang 0 des priorités.              |
| X1 · onglets selon le contenu                  | Un onglet qui paraît et disparaît casse la mémoire spatiale ; « Variables » passait dans « Plus ▾ » alors que T3 est quotidien.                                                                                                                                                                                       | Ensemble fixe par nature (Variables sur une étape, Docs sur un endpoint).                                         |
| X1, X6 · renommer, nommer                      | Un titre enregistré à 600 ms renommerait le fichier à chaque pause ; un nom « qui suit l'adresse » demandait un champ qu'OpenCollection n'a pas et heurtait l'unicité des noms d'un test.                                                                                                                             | Titre validé par Entrée ou à la sortie du champ ; nom tiré une fois, à la création d'une requête libre.           |
| E6 · assertions dans l'éditeur                 | Le résultat détaché perdait ses assertions ; la conformité au contrat et les `test()` Bruno n'ont pas de ligne dans l'éditeur ; la ligne d'état se chargeait et passait à la ligne.                                                                                                                                   | Onglet Assertions au résultat, panneau des échecs supprimé ; l'éditeur marque ses lignes.                         |
| E9 · réponses du run                           | Le compte « 3/4 » n'est pas un run ; garder les réponses par run demandait un stockage et alourdissait `arnod://run`.                                                                                                                                                                                                 | La ligne de run alimente `ResultBook` ; « Dernier run » dans le ⋯.                                                |
| X12 · saisie                                   | `https://` d'office est le mauvais défaut pour localhost ; afficher les paramètres de l'adresse avant de régler leur double source ; un cURL collé sur une requête existante écrasait tout.                                                                                                                           | `http://` en local ; source de vérité d'abord ; « Annuler » et avis de secret.                                    |
| O3 et O8                                       | O8 retirait l'écran « Gérer » parce que la vue du workspace « fait tout », alors qu'O3 ne l'affiche plus d'office.                                                                                                                                                                                                    | O8 retiré.                                                                                                        |
| D6 et D7                                       | Deux sorties de « Non classés » aux noms et places différents ; la carte retirée était le seul pont visible pour un débutant.                                                                                                                                                                                         | Un seul « Ranger ▾ » visible dans l'en-tête d'un essai.                                                           |
| Barre des étapes                               | Sur une étape : titre, barre des étapes et deux rangées d'onglets, au-delà du budget.                                                                                                                                                                                                                                 | La barre des étapes devient la ligne de titre.                                                                    |
| S3, X10 · un geste anodin qui exécute          | Le bouton plein « Créer » devenait « ▶ Exécuter » au même endroit ; Entrée envoyait un cURL collé dans la palette.                                                                                                                                                                                                    | Bouton masqué ; Entrée ouvre sans envoyer ; commandes après « > ».                                                |
| X3 · « ? » partout                             | Un « ? » est un contrôle de plus ; les écrans en ont posé à toutes les places, et une conséquence de suppression se retrouvait derrière.                                                                                                                                                                              | Aide au premier usage ; un « ? » par écran, à droite d'un titre.                                                  |
| O11, X5, E10, E4, E5, E7, X9, D9               | Champ qui apparaît au gré des dépliages ; notifications empilées contre la règle ; `--projet` retiré alors que sa forme relative sert la CI ; propositions ajoutées d'un clic (égalités fragiles) ; décision de sécurité liée à un envoi ; mécanisme de dépliage déjà existant ; fenêtre d'import utile aux contrats. | Voir chaque ligne « (révisé) » du § 6.                                                                            |

Gardé tel quel : les règles C1 à C8 et le budget d'écran, le parti de retirer plutôt qu'ajouter, X4,
X9, D11, E2, O14, et le découpage en lots.

### 12.2 Ce qui manquait

- **Le clavier** : aucun parcours n'était mené au clavier → X13.
- **Le débutant** : l'effet cumulé de X3, « Plus ▾ » et des actions passées au menu n'était pas
  évalué → test « première heure » (§ 10).
- **La mesure** : les gains étaient estimés, et un compte était faux → compteur d'actions en e2e et
  budget d'écran vérifié sur l'aperçu (§ 10).
- **Quatre parcours** : déboguer l'étape N, retrouver les valeurs extraites après un redémarrage,
  travailler avec le résultat sur un second écran, enregistrer par réflexe → N1 à N4.
- **Le processus** : la maquette, qui fait référence, appliquait des choix encore ouverts au § 9 ;
  ceux que la revue a retirés (S12, S18) en sont sortis.

### 12.3 Écrans repris

La revue des écrans a relevé des problèmes transverses, repris dans la seconde passe :

- **Contradiction.** 2.2-b et 3.2-c disaient l'inverse sur le lien au contrat (une étape n'est
  jamais liée) : 3.2-c est corrigé.
- **Une même vue dessinée de plusieurs façons.**
  - La vue d'un dossier avait quatre en-têtes : un seul en-tête commun.
  - L'ancien éditeur restait derrière des écrans redessinés (3.3-c, 7.1-e, 4.7-a).
  - La pastille d'environnement avait quatre formes et rognait l'adresse.
  - La ligne d'état passait sur deux lignes et répétait l'environnement.
- **Design system.** Les icônes de détachement différaient et les compteurs étaient tantôt en
  pastille, tantôt en texte. Sur les écrans repris, la sélection n'est plus bleue et les cases ne
  sont plus sombres.
- **Aides.** Des aides permanentes restaient et des « ? » étaient posés sans règle.
- **Réalisme.** Plusieurs états étaient montrés à la fois (deux survols, un menu et une saisie, un
  encart « autre état ») : un état par écran.

Pertes relevées par la revue des écrans et tranchées :

- **3.2-a**, « + Test » et l'onglet « Tests et templates » : la perte est voulue. L'écart demandait
  d'aligner la maquette sur l'application, qui n'a pas ces entrées.
- **3.4-a**, « Général » et « Critères de sortie » : la rangée de trois onglets revient. O9 ne vaut
  que pour une rangée d'un seul onglet.
- **5.1-i**, « Envoyé » et « Chronologie » sur un échec réseau : ils reviennent, car c'est là qu'ils
  servent le plus.
- **5.2-f**, nombre de réussites : le titre devient « 3 en échec sur 28 ».

## Annexe - Défauts relevés en passant

Hors nombre de clics, ces défauts ont été vus pendant le relevé. Ils sont à confirmer puis à
corriger dans le lot qui touche l'écran, ou dans le plan de qualité.

| #   | Défaut                                                                                                                                                                                                                                       | Où                                                                                                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | Une valeur tapée dans une variable nouvelle de la page des environnements est écrite dans le fichier du projet 600 ms après la frappe, avant le passage en « locale » : un secret peut finir dans le dépôt.                                  | `workbench/EnvironmentsTab.vue:273`, `composables/useAutosave.ts`                                                         |
| 2   | Avant / Après : Condition, Boucle et Attente sont proposées puis ignorées sans message ; une étape Template n'a pas de choix de template.                                                                                                    | `zones/FolderHooks.vue:69-74, 181-230`                                                                                    |
| 3   | « Supprimer l'étape » du panneau d'un test met le fichier à la corbeille sans notification ni « Annuler ».                                                                                                                                   | `flow/StepPanel.vue:153`                                                                                                  |
| 4   | « Copier la commande » écrit `arnod run` sans `--projet` : la commande ne marche que lancée depuis le dossier du projet.                                                                                                                     | `src-tauri/core/src/command/mod.rs:61`                                                                                    |
| 5   | Envoyer ou exécuter un contrat sans environnement actif ne fait rien et ne dit rien.                                                                                                                                                         | `stores/workbench.ts:521, 980, 995`                                                                                       |
| 6   | Ctrl+0 sert à la fois au retour à 100 % du zoom et à « Tous les projets » (à vérifier sous WebView2 et WebKitGTK).                                                                                                                           | `preferences/AppearanceSection.vue:110`, `layout/WorkspaceSwitcher.vue:371`                                               |
| 7   | La barre latérale et la barre des étapes ne numérotent que les requêtes, l'onglet du test toutes les natures.                                                                                                                                | `workbench/StepBar.vue:25`, `flow/FlowList.vue:93`                                                                        |
| 8   | Le premier Ctrl+clic sélectionne aussi l'élément de l'onglet actif.                                                                                                                                                                          | `workbench/TreeRow.vue:321-327`                                                                                           |
| 9   | « Transférer vers les templates » annonce « Le test « … » devient un template » pour une requête.                                                                                                                                            | `workbench/TrialTransfer.vue`                                                                                             |
| 10  | `ImportStart.vue` n'est monté nulle part.                                                                                                                                                                                                    | `import/ImportStart.vue`                                                                                                  |
| 11  | L'onglet « Données » est proposé sur une étape de test, où il n'a aucun effet.                                                                                                                                                               | `workbench/DataEditor.vue:175`                                                                                            |
| 12  | « Retirer l'assertion », « Délier », le retrait d'une autorité et « Effacer » la réponse n'ont pas d'« Annuler » ; une seconde notification fait perdre l'« Annuler » de la première.                                                        | `stores/workbench.ts:950`, `workbench/RequestEditor.vue:111`, `preferences/NetworkSection.vue:112`, `stores/toasts.ts:22` |
| 13  | Les paramètres de requête sont ajoutés à une adresse qui garde sa partie `?…` : une requête importée de Bruno qui a les deux (`?source=web` et le paramètre `source`) part probablement avec `source=web&source=web`. À prouver par un test. | `src-tauri/core/src/request/resolve.rs:428-431`, `bruno/tests.rs:115-122`                                                 |
| 14  | L'annulation d'une action sur l'arbre réécrit et supprime sans vérifier ce que les fichiers sont devenus : sans risque tant qu'elle n'est offerte que le temps de la notification (X11).                                                     | `src-tauri/core/src/tree/undo.rs:51-80`                                                                                   |
