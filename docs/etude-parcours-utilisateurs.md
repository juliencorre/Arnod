# Étude - Parcours utilisateurs : moins de clics, des écrans plus clairs

**Version** 0.1 · **Date** 2026-12-02 · **Statut** Étude, décisions à prendre (§ 9) · **Base** code
de la branche principale au 2 décembre 2026 (V4 livrée, plan de qualité du MVP en cours)

Cette étude recense tous les parcours de l'application telle qu'elle est livrée, décrit pour chacun
les actions qui mènent à son objectif (§ 4), puis reprend chaque parcours étape par étape pour
proposer ce qui réduit le nombre de clics (§ 5 et 6) et dire ce que cela change à l'écran (§ 7).

Une contrainte pèse autant que le nombre de clics : un écran reste lisible. Une proposition qui
gagne un clic en ajoutant un bouton permanent n'est retenue que si elle retire autre chose. La
plupart des gains viennent au contraire de ce qu'on enlève : un choix inutile, un détour par un
autre écran, une aide affichée en permanence, un doublon.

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

73 parcours, en cinq familles qui suivent les pages de la maquette. « Coût actuel » : chemin le plus
courant (§ 4) ; « Coût visé » : après les propositions des § 5 et 6.

| ID    | Parcours                                                                           | Fréq. | Coût actuel                                                              | Coût visé                                   |
| ----- | ---------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------ | ------------------------------------------- |
| **D** | **Démarrer** (0.3, 2.1 à 2.3, 4.4)                                                 |       |                                                                          |                                             |
| D1    | Créer le premier projet                                                            | r     | 2 C + 1 S                                                                | 2 C + 1 S, formulaire plus court            |
| D2    | Essayer une étape sans projet                                                      | Q     | 1 C + 1 S ; essai suivant 3 C + 1 S + 1 T                                | 1 C + 1 S ; essai suivant 1 S + 2 T         |
| D3    | Coller une commande cURL                                                           | R     | 1 C + 1 S                                                                | 1 C + 1 S                                   |
| D4    | Parcourir le catalogue des étapes                                                  | r     | 2 C, saisie en cours perdue                                              | 2 C, saisie gardée                          |
| D5    | Généraliser le chemin d'un essai                                                   | R     | 1 C                                                                      | 1 C                                         |
| D6    | Faire d'un essai un test                                                           | R     | 2 C + 1 S ; vers un autre projet + 4 C par requête                       | 3 C sans saisie, tout projet                |
| D7    | Ranger les essais dans un projet                                                   | R     | 3 C, menu au survol                                                      | 2 C                                         |
| D8    | Transférer une requête vers les templates                                          | r     | 2 C                                                                      | 2 C                                         |
| D9    | Importer (Bruno, OpenCollection, OpenAPI)                                          | r     | 2 à 3 C + 1 N ; impossible dans un projet non vide                       | 2 C + 1 N partout                           |
| D10   | Reprendre les scripts signalés par l'import                                        | r     | 2 C par script                                                           | 1 C par script                              |
| D11   | Repartir après un démarrage en erreur                                              | r     | 1 C                                                                      | Entrée                                      |
| **O** | **Organiser et naviguer** (1.1 à 1.6)                                              |       |                                                                          |                                             |
| O1    | Créer un projet                                                                    | r     | 2 C + 1 S ; 4 C + 1 S depuis un projet ouvert                            | 2 à 3 C + 1 S partout                       |
| O2    | Inscrire un projet existant                                                        | r     | 2 C + 1 N, projet non ouvert                                             | 1 à 2 C + 1 N, projet ouvert                |
| O3    | Ouvrir un projet, changer de workspace                                             | Q     | 1 C ; changer de workspace masque les onglets                            | 1 C, onglets gardés                         |
| O4    | Voir « Tous les projets »                                                          | R     | 2 C ou Ctrl+0                                                            | 2 C ou Ctrl+0, lignes ouvrables             |
| O5    | Ajouter un projet à un workspace                                                   | r     | 2 à 3 C, six chemins                                                     | 2 à 3 C, quatre chemins                     |
| O6    | Créer un workspace et le remplir                                                   | r     | 5 C + 1 S + 1 T                                                          | 2 C + 1 S + 1 T                             |
| O7    | Renommer, colorer, supprimer un workspace                                          | r     | 3 C + 1 S, trois façons de renommer                                      | 3 C + 1 S, une seule façon                  |
| O8    | Gérer les workspaces                                                               | r     | 2 C, écran sans barre latérale                                           | écran retiré (Q8)                           |
| O9    | Retirer, oublier, régler un projet                                                 | r     | 2 à 3 C                                                                  | 2 C                                         |
| O10   | Parcourir la barre latérale d'un projet                                            | Q     | 2 à 6 C de dépliage à chaque lancement                                   | 0                                           |
| O11   | Filtrer le référentiel                                                             | Q     | 1 C + 1 S                                                                | 1 S                                         |
| O12   | Afficher une section masquée ; projet sans onglet                                  | r     | 2 C ; rouvrir un élément : 2 à 4 C                                       | 2 C ; rouvrir : 1 C                         |
| O13   | Rechercher (Ctrl+K)                                                                | Q     | 1 T + 1 S + 1 T, portée figée                                            | idem, portée changeable, commandes          |
| O14   | Gérer les onglets                                                                  | Q     | 1 C                                                                      | 1 C (+ clic du milieu)                      |
| O15   | Diviser, déplacer, agrandir une zone                                               | R     | 1 C ou 1 G                                                               | 1 C ou 1 G                                  |
| O16   | Détacher, rattacher                                                                | R     | 1 C                                                                      | 1 C                                         |
| O17   | Placer le résultat, masquer la barre latérale                                      | R     | 1 T                                                                      | 1 T                                         |
| O18   | Régler ses préférences                                                             | r     | 1 T + 2 C                                                                | 1 T + 1 C                                   |
| **S** | **Services, environnements, authentification, équipe** (3.1 à 3.4, 7.1)            |       |                                                                          |                                             |
| S1    | Ajouter un contrat                                                                 | R     | coller 3 C + 1 S ; fichier 2 C + 1 N                                     | coller 2 C + 1 S                            |
| S2    | Lire un contrat                                                                    | R     | 1 C                                                                      | 1 C, en-tête allégé                         |
| S3    | Créer les requêtes des opérations                                                  | R     | 1 C (onglet) ; 3 C (barre latérale, à chaque session)                    | 1 C partout                                 |
| S4    | Exécuter le contrat, lire un écart                                                 | R     | 1 C (onglet) ; 2 C (barre latérale)                                      | 1 C partout                                 |
| S5    | Supprimer un contrat                                                               | r     | 2 C                                                                      | 2 C ou Suppr                                |
| S6    | Configurer un endpoint                                                             | R     | réponse attendue depuis la dernière réponse : 4 C                        | 2 C                                         |
| S7    | Transférer un endpoint au référentiel                                              | R     | 2 C, puis chercher le test                                               | 3 C, test ouvert en 1 C                     |
| S8    | Changer l'environnement actif                                                      | Q     | 2 C, depuis la barre latérale seulement                                  | 2 C, depuis l'en-tête de la requête         |
| S9    | Ajouter une variable d'environnement                                               | R     | partagée 4 C + 2 S ; locale ≈ 7 C + 2 S ; inconnue 3 C + 1 S             | 3 C + 2 S ; 3 C + 2 S ; 1 C + 1 S           |
| S10   | Créer un environnement et l'utiliser                                               | r     | 5 C + 1 S                                                                | 3 C + 1 S                                   |
| S11   | Réordonner, copier des environnements                                              | r     | 1 G ; copier 3 C + 1 C par environnement                                 | 1 G ; copier 2 C                            |
| S12   | Envoyer vers un environnement protégé                                              | R     | + 1 C à chaque envoi                                                     | + 1 C par session (Q5)                      |
| S13   | Authentifier une requête, ranger un secret                                         | R     | 4 C + 1 S ; « Hériter » à poser à la main (3 C)                          | 4 C + 1 S ; « Hériter » d'office            |
| S14   | Régler OAuth 2 pour le projet                                                      | r     | ≈ 5 C + 3 S, puis 3 C par requête                                        | ≈ 5 C + 3 S, puis 0                         |
| S15   | Voir ou vider les cookies                                                          | r     | 2 C                                                                      | 2 C                                         |
| S16   | Relier un projet à un dépôt                                                        | r     | 4 C + 1 S                                                                | 3 C + 1 S                                   |
| S17   | Récupérer, envoyer                                                                 | Q     | récupérer 3 C ; envoyer 2 C                                              | récupérer 1 C ; envoyer 2 C                 |
| S18   | Régler un conflit d'équipe                                                         | R     | 4 C pour un élément                                                      | 1 à 2 C                                     |
| S19   | Renseigner les secrets manquants                                                   | r     | 3 à 4 C + 1 S par secret                                                 | 1 C + 1 S, puis Tab + S                     |
| S20   | Lire l'historique de l'équipe                                                      | r     | 2 C                                                                      | 2 C                                         |
| **T** | **Construire des tests** (4.1 à 4.9)                                               |       |                                                                          |                                             |
| T1    | Créer un test                                                                      | Q     | 2 C, puis 3 C + 1 S pour le nommer                                       | 2 C + 1 S                                   |
| T2    | Ajouter une étape                                                                  | Q     | 1 C + 1 S ; étape POST avec corps JSON 7 C + 2 S                         | 1 C + 1 S ; 3 C + 2 S                       |
| T3    | Passer une valeur d'une étape à l'autre                                            | Q     | 3 C après un envoi, 4 C + 2 S sinon ; relue sans proposition             | 3 C ; relue par complétion                  |
| —     | _Scénario : test de 3 étapes, l'étape 1 crée une commande, l'étape 3 relit son id_ | Q     | 16 C + 7 S                                                               | 8 C + 7 S                                   |
| T4    | Créer un dossier ou une requête libre                                              | R     | 3 C + 1 S, dans une fenêtre                                              | 2 C + 1 S, sur place                        |
| T5    | Renommer, supprimer, annuler                                                       | R     | renommer 3 C + 1 S ; supprimer 2 C                                       | renommer 1 C + 1 S depuis l'onglet ; 2 C    |
| T6    | Réordonner                                                                         | R     | 1 G ; racine impossible                                                  | 1 G partout                                 |
| T7    | Copier ou déplacer                                                                 | R     | 4 C ; dupliquer un test 4 C                                              | 4 C ; dupliquer 2 C                         |
| T8    | Agir sur plusieurs éléments                                                        | R     | n Ctrl+clics + 1 C                                                       | n Ctrl+clics + 1 C                          |
| T9    | Étiqueter                                                                          | R     | 1 C + 1 S par étiquette                                                  | 1 C + n S                                   |
| T10   | Composer un test (natures, Liste, Schéma)                                          | R     | insérer une condition 2 C + 1 G ; modifier une étape 2 C + 1 C de retour | 2 C ; 1 double-clic                         |
| T11   | Jouer une requête sur un jeu de données                                            | r     | ≈ 11 C + 6 S (2 colonnes, 3 cas)                                         | 2 C + 6 S                                   |
| T12   | Avant / Après d'un dossier                                                         | r     | 4 C + 1 S, entrée cachée dans une note                                   | 3 C + 1 S                                   |
| T13   | Propriétés d'un dossier                                                            | r     | 5 C + 2 S                                                                | 4 C + 2 S                                   |
| T14   | Créer et utiliser un template                                                      | r     | créer 2 C ; utiliser 4 à 6 C                                             | créer 2 C ; utiliser 3 C                    |
| **E** | **Envoyer, vérifier, exécuter** (5.1 à 5.3, 4.1-e)                                 |       |                                                                          |                                             |
| E1    | Écrire et envoyer une requête                                                      | Q     | 3 C + 1 S ; requête libre 4 C + 2 S + 1 T                                | 1 double-clic + 1 S + 1 T ; 2 C + 1 S + 1 T |
| E2    | Copier la requête en cURL                                                          | R     | 2 C                                                                      | 1 C                                         |
| E3    | Lire la réponse                                                                    | Q     | 1 C de plus à chaque retour sur l'onglet                                 | 0                                           |
| E4    | Faire d'une valeur une assertion                                                   | Q     | 3 C + 1 S (JSONPath)                                                     | 3 C                                         |
| E5    | Ajouter les assertions proposées                                                   | R     | 3 C                                                                      | 1 C                                         |
| E6    | Lire un échec, l'ignorer, retirer l'assertion                                      | Q     | 1 C, mais pas depuis l'onglet « Assertions »                             | 1 C partout, « Annuler »                    |
| E7    | Comprendre un échec réseau (certificat)                                            | r     | 3 C, fermer, renvoyer                                                    | 1 C                                         |
| E8    | Régler un conflit avec le disque                                                   | r     | 1 à 2 C                                                                  | 1 à 2 C                                     |
| E9    | Exécuter et lire un run                                                            | Q     | test 2 C ; réponse d'une ligne : renvoyer la requête                     | 1 C ; 1 C, sans renvoi                      |
| E10   | Copier la commande `arnod run`                                                     | r     | 2 C, commande liée au dossier courant                                    | 2 C, commande complète                      |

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
| Étape 1 (POST, corps JSON, extraction de `id`) | méthode (2), adresse, « Corps », JSON (2), zone, corps, extraction sans envoi (4 C + 2 S) | 9      | 4     |
| Étape 2                                        | « + Étape », adresse                                                                      | 1      | 1     |
| Étape 3 (adresse avec `{{id}}`)                | « + Étape », adresse                                                                      | 1      | 1     |
| Nommer le test                                 | ⋯, « Renommer », nom, « Renommer »                                                        | 3      | 1     |
| **Total**                                      |                                                                                           | **16** | **7** |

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

## 5. Améliorations transverses

Douze motifs reviennent dans plusieurs parcours. Les traiter une fois règle la plupart des cas du
§ 6, qui y renvoie (X1 à X12).

### X1 · Un éditeur de requête allégé

**Constat.** Sous l'adresse, trois champs « Nom », « Description », « Étiquettes » occupent une
rangée entière (environ 70 px) alors qu'ils changent rarement ; le nom figure déjà dans l'onglet et
la barre latérale. Neuf à dix onglets suivent (« Paramètres » à « Données », « Équipe ») et sont
coupés à 1280 px (« Do », « Donné… »). Le fil d'Ariane et « ✓ Enregistré » prennent une ligne de
plus. Écrans 5.1-b, 3.2-a, 4.1-b.

**Proposition.**

- Le nom devient le titre de l'éditeur, modifiable sur place (un clic, comme le titre d'un test,
  T5), précédé du dossier en petit (« Clients › Lister les clients ») ; il remplace le fil
  d'Ariane. L'état d'enregistrement reste à droite de ce titre.
- La description rejoint l'onglet « Docs », qui porte déjà la documentation ; les étiquettes
  deviennent des pastilles à côté du titre, avec un « + » compact.
- Onglets visibles : Paramètres, Corps, En-têtes, Auth, Assertions. « Variables », « Données »,
  « Réglages », « Docs » et « Équipe » passent dans « Plus ▾ », sauf quand ils ont du contenu :
  ils s'affichent alors avec leur compteur.
- Onglet ouvert par défaut : « Corps » pour une méthode qui en porte un, « Paramètres » sinon ;
  ensuite le dernier choisi (X9).

**À l'écran.** Une rangée de champs et une ligne de fil d'Ariane en moins, rendues aux paramètres et
au corps ; 9 à 10 onglets ramenés à 5 à 7, sans coupure. Un onglet rare et vide coûte un clic de
plus (règle C2). La carte « Requête au point ? » disparaît aussi de l'éditeur (D6, S6).

### X2 · Le résultat sur une seule rangée d'onglets

**Constat.** Le côté résultat empile deux rangées : « Réponse | Réponses attendues » puis « Corps,
En-têtes, Assertions, Envoyé, Chronologie, Historique ». Avec la barre des zones et les onglets de
l'éditeur, l'écran d'une requête compte quatre rangées d'onglets, cinq dans l'historique.
« Réponses attendues » s'affiche même quand il n'y en a aucune. L'historique a deux entrées
(l'horloge et l'onglet).

**Proposition.** Une seule rangée : Corps, En-têtes, Envoyé, Historique ; « Chronologie » et ce
qui ne tient pas passent dans « Plus ▾ », dans un ordre fixe. Les assertions se lisent dans
l'onglet « Assertions » de l'éditeur, qui réunit définitions et résultats (E6, Q2) ; la ligne d'état
en donne le verdict, qui y mène.
« Réponses attendues (n) » rejoint cette rangée pour une requête liée à un contrat ou qui en a
déjà ; ailleurs, l'action « Garder comme réponse attendue » de la ligne d'état suffit (S6).
L'horloge disparaît au profit de l'onglet. Les deux icônes (place du résultat, détacher) passent
à droite de la ligne d'état.

**À l'écran.** Une rangée d'onglets et une icône en moins ; la ligne d'état porte une action de
plus. Le contenu choisi (Q3) se règle dans la maquette 5.1-b.

### X3 · Plus d'aide affichée en permanence

**Constat.** Une quinzaine de textes d'aide restent visibles une fois le geste connu : sous le
filtre JSONPath (« Ctrl+F ouvre le filtre… »), dans la barre des étapes (« Un test est un dossier
d'étapes… »), sous la liste d'un test (note de trois lignes et résumé), « Paramètres de chemin »
quand il n'y en a aucun, sous les réponses attendues, l'historique et « Envoyé », sur la page des
environnements (introduction, aides de « + Variable » et de la suppression), à l'accueil (« Un
workspace est facultatif… », « Un projet = un dossier… »), dans un projet sans onglet, sous
« Plus », dans les réglages du projet, dans le rapport d'import et dans la vue d'un dossier.

**Proposition.** Chaque texte prend l'une de trois formes : l'aide de l'état vide (elle disparaît
dès qu'il y a du contenu), une infobulle derrière un « ? » à côté du titre de la section, ou rien
quand l'écran parle de lui-même. « Paramètres de chemin » ne s'affiche que si l'adresse en contient.

**À l'écran.** Une à trois lignes de moins sur la plupart des écrans ; aucun clic en plus pour
l'utilisateur régulier.

### X4 · Le focus va dans la ligne ajoutée

**Constat.** « + Paramètre », « + En-tête », « + Assertion », « + Variable » (requête et
environnement), « + Cas », « + Colonne », « + Propriété » ajoutent une ligne sans y placer le
curseur : il faut cliquer dans le premier champ.

**Proposition.** Le focus va dans le premier champ de la ligne ajoutée ; Entrée dans le dernier
champ d'une ligne remplie en ajoute une autre.

**À l'écran.** Rien. Gain : 1 C par ligne ajoutée.

### X5 · Une notification propose la suite

**Constat.** Plusieurs notifications annoncent un résultat sans permettre d'en faire quelque chose :
« ✓ Essai gardé », chemin généralisé, essai ou endpoint transféré au référentiel, variable inconnue
ajoutée, autorité de confiance ajoutée, conflit d'équipe réglé.

**Proposition.** Chacune porte l'action qui suit naturellement : « Ranger dans un projet… »,
« Annuler », « Ouvrir le test », « Renvoyer la requête », « Envoyer ».

**À l'écran.** Un bouton dans des notifications existantes. Gain : 1 à 3 C par cas, et un chemin
trouvé sans le chercher.

### X6 · Créer d'abord, nommer sur place

**Constat.** « Nouveau dossier » et « Requête libre » demandent un nom dans une fenêtre avant de
créer ; « Nouveau test » impose « Nouveau test » et « Étape 1 », qu'il faut renommer ensuite par une
autre fenêtre (⋯, « Renommer »). La vue d'un dossier, elle, nomme sur place (« + Test »,
« + Sous-dossier »).

**Proposition.** Une création ajoute la ligne dans l'arbre, en saisie, nom proposé et sélectionné ;
Entrée valide, Échap garde le nom proposé. Une étape ou une requête libre prend le nom tiré de sa
méthode et de son chemin (« POST /orders ») tant qu'on ne l'a pas renommée. Le renommage se fait
aussi sur place (F2, titre de l'onglet), nom sélectionné.

**À l'écran.** La fenêtre `NameDialog` disparaît. Gain : 1 à 3 C par création (T1, T4, E1).

### X7 · Les actions fréquentes sur l'objet

**Constat.** Certaines actions fréquentes ne se trouvent que dans un menu ⋯ qui paraît au survol :
exécuter un test (le ▶ n'existe que sur un dossier ordinaire), exécuter un contrat, ranger les
essais de « Non classés ». Un projet replié n'a pas de ⋯.

**Proposition.** ▶ sur la ligne d'un test et d'un contrat, comme sur un dossier, visible sur la
ligne active, au focus et au survol ; ⋯ sur un projet replié ; « Ranger dans un projet… » dans
l'en-tête d'un essai de « Non classés ».

**À l'écran.** Un bouton par ligne concernée, qui n'apparaît qu'au survol ou sur la ligne active :
la barre latérale ne se charge pas au repos. Gain : 1 C par exécution.

### X8 · L'environnement à côté de l'action

**Constat.** L'environnement actif ne se voit et ne se change que dans la barre latérale, sur une
ligne à part sous le projet ; barre latérale masquée, il n'apparaît qu'après l'envoi, dans la ligne
d'état. On envoie sans voir où.

**Proposition.** Une pastille compacte « ● Recette ▾ » juste avant « Envoyer », dans l'en-tête de
l'onglet d'un test (avant « ▶ Exécuter le test »), d'un contrat et d'un run. Dans la barre latérale,
la pastille rejoint la ligne du projet, comme pour un projet replié. La page des environnements
marque l'actif.

**À l'écran.** Une pastille dans chaque en-tête d'exécution, une ligne de moins par projet déplié.
Gain : pas de détour par la barre latérale ; moins d'envois vers le mauvais environnement.

### X9 · Ce qui est ouvert le reste

**Constat.** Revenir sur l'onglet d'une requête remet l'éditeur sur « Paramètres » et la réponse sur
« Corps » ; l'état déplié des projets, des sections, des contrats et des ressources est perdu à
chaque lancement ; le choix Liste ou Schéma d'un test, les filtres d'un run et la section des
préférences ne sont pas gardés.

**Proposition.** Le sous-onglet de l'éditeur et de la réponse est gardé par onglet de zone (dans le
store, sans `KeepAlive`) ; l'état déplié est enregistré avec la disposition (`windows.json`) ou sur
le poste (`local.json`) ; Liste ou Schéma par test ; filtres du run par run ; dernière section des
préférences.

**À l'écran.** Rien. Gain : 1 C à chaque retour sur un onglet, 2 à 6 C à chaque lancement.

### X10 · Ctrl+K pour tout

**Constat.** La palette ne s'ouvre qu'au clavier (aucun bouton), ne cherche que dans le workspace
courant et ne connaît que des éléments, pas des actions.

**Proposition.**

- Un champ-bouton « Rechercher… Ctrl+K » en tête de la barre latérale, à côté du sélecteur.
- Requête vide : les éléments récents.
- Portée changeable dans la palette (workspace courant ou tous les projets), sans changer de
  workspace.
- Une adresse ou une commande cURL collée propose « Essayer » en premier (D2).
- Des commandes : « Nouveau test », « Exécuter le test », « Environnement : Recette »,
  « Préférences : Apparence », « Détacher la zone »…

**À l'écran.** Un champ-bouton. Gain : les actions rares n'ont plus besoin d'un bouton à l'écran
(C2), et un geste clavier remplace 2 à 4 C de menus.

### X11 · « Annuler » partout, et Ctrl+Z

**Constat.** « Retirer l'assertion », « Délier », « Supprimer l'étape », le retrait d'une autorité
et l'effacement d'une réponse n'ont pas d'« Annuler ». Une seule notification s'affiche à la fois,
pendant 6 s : une seconde action fait perdre l'« Annuler » de la première. Dans l'arbre, Ctrl+Z
n'annule qu'un transfert.

**Proposition.** Chaque action destructrice propose « Annuler » ; les notifications d'annulation
s'empilent (trois au plus) ; Ctrl+Z dans la barre latérale annule la dernière action sur l'arbre
(suppression, déplacement, sélection multiple).

**À l'écran.** Rien de permanent. Gain : pas de confirmation à ajouter (règle « rien n'est perdu
sans le dire »).

### X12 · Une saisie qui comprend

**Constat.** Une étape POST avec corps JSON coûte 7 C pour régler méthode, onglet et type de corps ;
une adresse sans `https://` est refusée ; `{{` ne propose pas les variables connues ; un paramètre
tapé dans l'adresse n'apparaît pas dans le tableau.

**Proposition.** Le cœur sait déjà lire la plupart de ces formes (`curl/`, méthode en tête dans
`steps_detect`) :

- méthode tapée en tête de l'adresse (« POST {{baseUrl}}/orders ») ;
- commande cURL collée dans l'adresse d'une requête ou d'une étape : méthode, en-têtes et corps
  remplis, comme dans l'essai ;
- corps collé qui commence par `{` ou `[` : type JSON choisi ;
- adresse sans protocole : `https://` ajouté et signalé ;
- `{{` propose les variables connues (environnement, valeurs extraites avant, colonnes du jeu de
  données, propriétés), comme `{{$` propose les valeurs dynamiques ;
- les paramètres de l'adresse apparaissent dans le tableau « Paramètres ».

**À l'écran.** La liste de complétion existante sert aussi à `{{`. Gain : 4 C par étape POST, et
moins de fautes de frappe dans les noms de variables.

## 6. Améliorations parcours par parcours

Pour chaque parcours, l'étape concernée (numéro du § 4), l'amélioration, ce qu'elle change à
l'écran et le coût avant et après. Un parcours absent des tableaux n'appelle pas de changement.
Deux propositions ajoutent un clic à une action hebdomadaire pour retirer un bloc permanent de
l'écran le plus utilisé (D6, S7 : la carte « Requête au point ? » passe dans le menu ⋯) ; c'est
voulu (règle C2).

### 6.1 Démarrer

| Parcours · étape | Amélioration                                                                                                                                                                                                                      | Impact sur l'interface                                             | Avant → après                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------ |
| D1 · options     | Retirer « Rangement » du formulaire : la notification « Ranger dans un workspace… » suffit, et un projet créé depuis un workspace y est rangé d'office.                                                                           | Formulaire : trois blocs → deux.                                   | 2 C + 1 S, formulaire plus court                 |
| D1 · après       | « + Ouvrir un projet » visible même quand la barre latérale est vide (et cité par l'écran D11).                                                                                                                                   | Une ligne dans l'état vide.                                        | rouvrir un projet : 3 C + 1 N → 1 C + 1 N        |
| D1 · accueil     | Accroche réduite à ce qui existe ; rangée « Ou choisissez : REST » retirée tant qu'il n'y a qu'une nature (« Parcourir le catalogue… » reste) ; aides en infobulle (X3).                                                          | Accueil : une rangée et deux textes de moins.                      | —                                                |
| D2 · 1           | Adresse sans protocole acceptée (X12).                                                                                                                                                                                            | Aucun.                                                             | erreur, puis reprise → 0                         |
| D2 · 2           | Essai suivant depuis Ctrl+K : une adresse collée dans la palette propose « Essayer » (X10).                                                                                                                                       | Un groupe « Essayer » dans la palette.                             | 3 C + 1 S + 1 T → 1 S + 2 T                      |
| D2 · 2           | Notification « ✓ Essai gardé » avec « Ranger dans un projet… » (X5).                                                                                                                                                              | Un bouton dans la notification.                                    | D7 : 3 C → 2 C                                   |
| D2 · formulaire  | Retirer la ligne d'origine « Intégrée à Arnod · moteur HTTP… » du formulaire (elle reste dans le catalogue).                                                                                                                      | Une ligne de moins.                                                | —                                                |
| D2 · après       | L'essai s'ouvre dans l'éditeur allégé (X1), ce qui tranche l'écart 2.2-a.                                                                                                                                                         | Voir X1.                                                           | —                                                |
| D3               | Garder la commande collée, repliée (« Commande collée ▸ »), et le jeton tant que l'essai n'est pas abandonné ; en-têtes en tableau.                                                                                               | Une ligne repliée.                                                 | —                                                |
| D4               | Catalogue ouvert en onglet, sans démonter l'accueil ; Échap revient ; une seule nature : la fiche seule, avec « Essayer ».                                                                                                        | Tableau masqué tant qu'il n'y a qu'une nature.                     | saisie perdue → gardée                           |
| D5               | « Généraliser » en premier ; notification avec « Annuler » (X5).                                                                                                                                                                  | Ordre des boutons.                                                 | 1 C                                              |
| D6 · 2           | Nom proposé tiré de l'opération (« GET /orders/{id}/tracking ») plutôt que « Essai 3 » (X6).                                                                                                                                      | —                                                                  | 2 C + 1 S → 2 C                                  |
| D6 · 2           | « Ranger dans » liste aussi les dossiers des autres projets.                                                                                                                                                                      | Liste groupée par projet.                                          | autre projet : + 4 C par requête → 2 C + 1 liste |
| D6 · entrée      | Carte permanente « Requête au point ? » retirée : « Transférer au référentiel… » et « Transférer vers les templates… » passent dans le ⋯ de la requête et dans Ctrl+K (C2).                                                       | Un bloc de moins sous chaque requête liée.                         | 1 C → 2 C (action rare)                          |
| D6 · 3           | Notification « Ouvrir le test » et « Annuler » (X5).                                                                                                                                                                              | —                                                                  | ouvrir le test : 2 à 4 C → 1 C                   |
| D7               | « Ranger dans un projet… » visible dans l'en-tête d'un essai de « Non classés » et dans la notification d'un essai (X7) ; projet proposé : le dernier ouvert du workspace courant ; « Créer un projet… » quand la liste est vide. | Un bouton dans l'en-tête des seuls essais.                         | 3 C (menu au survol) → 2 C                       |
| D8               | Texte juste (« La requête … devient un template ») ; « Ranger dans » en liste, comme ailleurs.                                                                                                                                    | —                                                                  | 2 C                                              |
| D9 · entrée      | Tout « Importer… » ouvre directement le sélecteur de dossier (Bruno, projet) ; « ou un fichier… » reste un lien ; « Changer… » accepte les deux.                                                                                  | Fenêtre d'import vide supprimée (et `ImportStart.vue`, inutilisé). | 3 C + 1 N → 2 C + 1 N                            |
| D9 · entrée      | « Importer… » dans le menu « + » d'un projet qui a déjà du contenu (collection Bruno en dossier, contrat).                                                                                                                        | Une entrée de menu.                                                | impossible → 3 C + 1 N                           |
| D9 · 3           | Workspace courant proposé pour un nouveau projet.                                                                                                                                                                                 | Une ligne préremplie dans la fenêtre.                              | rangement après coup : 3 C → 0                   |
| D10              | Ligne choisie au départ : le premier script à reprendre ; après une action, le suivant ; « Remplacer par une assertion… » ouvre la requête dans une zone à côté, le code Bruno restant visible.                                   | Aucun.                                                             | 2 C → 1 C par script                             |
| D11              | Focus sur l'issue recommandée ; un seul « Ouvrir le dossier ».                                                                                                                                                                    | Un bouton de moins.                                                | 1 C → Entrée                                     |

### 6.2 Organiser et naviguer

| Parcours · étape | Amélioration                                                                                                                                                                                                                                                                          | Impact sur l'interface                                                       | Avant → après                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------- |
| O1               | Une seule entrée en pied de barre latérale, « + Projet ▾ » (Nouveau projet…, Ouvrir un dossier…, Importer…, et dans un workspace « Ajouter un projet existant… ») ; « Nouveau projet » dans Ctrl+K (X10).                                                                             | Remplace « + Ajouter un projet » ou « + Ouvrir un projet », à la même place. | depuis un projet ouvert : 4 C + 1 S → 3 C + 1 S               |
| O1 · après       | Focus sur la première carte de « Par où commencer ? ».                                                                                                                                                                                                                                | —                                                                            | —                                                             |
| O2 · 3           | « Ouvrir un dossier… » ouvre le projet après l'avoir inscrit et le range dans le workspace courant.                                                                                                                                                                                   | —                                                                            | 2 C + 1 N → 1 à 2 C + 1 N, projet ouvert                      |
| O3               | Changer de workspace ne remplace plus la zone de travail : les onglets restent ; la vue du workspace ne s'affiche que si aucun onglet n'est ouvert.                                                                                                                                   | —                                                                            | onglets masqués, + 1 C → 0                                    |
| O3 · O4          | Une ligne du tableau « Tous les projets » ouvre le projet (clic sur le nom, Entrée).                                                                                                                                                                                                  | —                                                                            | —                                                             |
| O4               | Un seul bouton plein (« Nouveau projet ») ; « Essayer » devient secondaire.                                                                                                                                                                                                           | Un bouton plein de moins.                                                    | —                                                             |
| O5               | « Ajouter à un workspace ▸ » dans le ⋯ d'un projet de la barre latérale ; bloc du formulaire retiré (D1).                                                                                                                                                                             | Une entrée de menu en plus, un bloc de formulaire en moins.                  | depuis la barre latérale : 3 C → 3 C sans changer de vue      |
| O6               | La fenêtre « Nouveau workspace » liste les projets à cocher, le projet ouvert pré-coché.                                                                                                                                                                                              | Une liste de cases dans la fenêtre.                                          | 5 C + 1 S + 1 T → 2 C + 1 S + 1 T                             |
| O7               | Renommer sur place partout (F2 dans le menu du sélecteur, titre de la vue du workspace), sans fenêtre.                                                                                                                                                                                | Fenêtre de renommage supprimée.                                              | 3 C + 1 S, une seule façon                                    |
| O8               | Retirer l'écran « Gérer les workspaces » : la vue d'un workspace et le menu du sélecteur font tout ; Ctrl+Maj+W ouvre la vue du workspace courant (Q8).                                                                                                                               | Un écran de moins.                                                           | —                                                             |
| O9               | ⋯ aussi sur un projet replié (X7) ; « Oublier ce projet » dans ce ⋯ ; fenêtre des réglages du projet sans rangée d'onglets tant qu'elle n'en a qu'un.                                                                                                                                 | Une rangée d'un seul onglet retirée.                                         | 3 C → 2 C                                                     |
| O10              | Pastille d'environnement sur la ligne du projet (X8) ; état déplié gardé (X9).                                                                                                                                                                                                        | Une ligne de moins par projet déplié.                                        | 2 à 6 C par lancement → 0                                     |
| O11              | Taper sur l'arbre focalisé filtre ; le champ « Filtrer » n'apparaît qu'à la frappe ou au-delà d'une quinzaine de lignes ; Ctrl+F filtre la barre latérale quand le focus n'est ni dans un champ ni dans une réponse ; le filtre vaut aussi pour les requêtes rangées sous un contrat. | Un champ de moins par petit projet déplié.                                   | 1 C + 1 S → 1 S                                               |
| O12              | Projet ouvert sans onglet : ses cinq derniers éléments ouverts (« Récents ») à la place des deux lignes d'aide ; « Masquer » sur une section affichée par « Plus ».                                                                                                                   | Une liste courte remplace un texte.                                          | rouvrir : 2 à 4 C → 1 C                                       |
| O13              | Champ-bouton « Rechercher… Ctrl+K », portée changeable, récents, commandes (X10).                                                                                                                                                                                                     | Un champ-bouton en tête de barre latérale.                                   | chercher dans un autre workspace : 2 C, onglets masqués → 1 T |
| O14              | Clic du milieu ferme un onglet.                                                                                                                                                                                                                                                       | —                                                                            | 1 C                                                           |
| O15 · O16        | ⤢ reçoit un raccourci modifiable ; le ⧉ de la barre latérale paraît aussi au focus de la poignée.                                                                                                                                                                                     | —                                                                            | —                                                             |
| O18              | Les préférences s'ouvrent sur la dernière section consultée (X9).                                                                                                                                                                                                                     | —                                                                            | 1 T + 2 C → 1 T + 1 C                                         |

### 6.3 Services, environnements, authentification, équipe

| Parcours · étape | Amélioration                                                                                                                                                                                                                          | Impact sur l'interface                                                         | Avant → après                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------- |
| S1 · 1-2         | « + » ouvre directement la fenêtre de collage (focus dans la zone, Ctrl+Entrée ajoute), avec deux liens « Fichier… » et « Contrat vide » ; une adresse collée est reconnue comme adresse ; un clic sur le fond ne vide plus le texte. | Menu de quatre sources supprimé.                                               | coller : 3 C + 1 S → 2 C + 1 S            |
| S1 · entrée      | La carte « + Contrat » d'un projet vide ouvre la même fenêtre (et non un contrat vide d'office).                                                                                                                                      | —                                                                              | —                                         |
| S2               | Chemin du fichier en infobulle du nom ; filtre des opérations au-delà d'une quinzaine ; « Enregistrer » de la source visible seulement quand elle est modifiée.                                                                       | Une ligne de moins dans l'en-tête.                                             | —                                         |
| S3               | Une fois toutes les requêtes créées, le bouton plein devient « ▶ Exécuter (N) » ; « Créer » d'une opération visible sur la ligne active ; état déplié gardé (X9).                                                                     | Le bouton désactivé « Créer les requêtes (0) » disparaît.                      | barre latérale : 3 C par session → 1 C    |
| S4               | ▶ sur la ligne d'un contrat (X7) ; le bouton dit l'environnement (X8) ; sans environnement actif, un message ; dans le run, « conformité au contrat » écrit une fois et « Voir l'opération » ouvre l'onglet du contrat sur elle.      | ▶ sur la ligne ; une ligne de run plus courte.                                 | 2 C → 1 C                                 |
| S5               | Suppr sur la ligne d'un contrat ; « Annuler » rouvre aussi les onglets fermés.                                                                                                                                                        | —                                                                              | 2 C ou 1 T                                |
| S6 · 1-4         | « Garder comme réponse attendue » dans la ligne d'état de la réponse (X2) ; après l'envoi, le côté résultat reste sur l'onglet choisi.                                                                                                | Une action dans la ligne d'état.                                               | 4 C → 2 C                                 |
| S6 · en-tête     | « Délier » passe dans le ⋯ de la requête, avec « Annuler » (X11) ; carte « Requête au point ? » retirée (D6).                                                                                                                         | Un lien et un bloc de moins.                                                   | —                                         |
| S7               | Notification « Ouvrir le test » et « Annuler » (X5) ; « Ranger dans » propose aussi les tests existants, où l'endpoint devient une étape.                                                                                             | —                                                                              | ouvrir le test : 2 à 4 C → 1 C            |
| S8               | Pastille d'environnement dans l'en-tête de l'éditeur, du test, du contrat et du run (X8) ; la page des environnements marque l'actif et propose « Utiliser » ; « Environnement : … » dans Ctrl+K.                                     | Une pastille compacte par en-tête ; une ligne de moins dans la barre latérale. | 2 C sur place, sans barre latérale        |
| S9 · partagée    | Focus dans le nom après « + Variable » (X4).                                                                                                                                                                                          | —                                                                              | 4 C + 2 S → 3 C + 2 S                     |
| S9 · locale      | « + Variable locale » ajoute une ligne locale, valeur masquée : la valeur ne transite jamais par le fichier du projet.                                                                                                                | Un bouton de plus, à côté de « + Variable ».                                   | ≈ 7 C + 2 S → 3 C + 2 S                   |
| S9 · inconnue    | « Ajouter » d'une variable inconnue ouvre un champ de valeur sur place (portée partagée ou locale).                                                                                                                                   | Un champ dans la ligne d'alerte.                                               | 3 C + 1 S → 1 C + 1 S                     |
| S9 · page        | Un seul « + Nouvel environnement » ; introduction et aides en infobulle (X3).                                                                                                                                                         | Un bouton et trois textes de moins.                                            | —                                         |
| S10              | Le nouvel environnement devient l'environnement actif (case « Utiliser maintenant », cochée).                                                                                                                                         | Une case dans la fenêtre.                                                      | 5 C + 1 S → 3 C + 1 S                     |
| S11              | Copier : tous les environnements cochés ; projet proposé : le dernier ouvert du workspace courant.                                                                                                                                    | —                                                                              | 3 C + n C → 2 C                           |
| S12              | Confirmation d'un environnement protégé : « Ne plus demander pour cette session », par environnement (Q5).                                                                                                                            | Une case dans la fenêtre.                                                      | + 1 C par envoi → + 1 C par session       |
| S13              | Une requête nouvelle hérite de l'authentification (« Hériter ») ; « Aucune » reste un choix explicite (Q6) ; une pastille ⚠ sur l'onglet « Auth » signale un secret en clair depuis les autres onglets.                               | —                                                                              | « Hériter » à poser : 3 C par requête → 0 |
| S14              | Authentification d'un dossier dans sa vue (onglet « Propriétés ») ; réglages du projet sans rangée d'un seul onglet ; environnement du secret et du jeton choisi dans la fenêtre.                                                     | Une section dans la vue d'un dossier.                                          | dossier : impossible → 3 C + saisies      |
| S16              | « Partager avec l'équipe… » dans le ⋯ du projet ; dépôt du même nom présélectionné.                                                                                                                                                   | Une entrée de menu.                                                            | 4 C + 1 S → 3 C + 1 S                     |
| S17              | La barre d'état récupère en un clic quand il y a à récupérer et rien à envoyer (« ↓ 3 à récupérer ») ; le panneau se ferme après un succès ; un seul « Récupérer ».                                                                   | Un bouton de moins dans le panneau.                                            | 3 C → 1 C                                 |
| S18              | Choix suggéré par le cœur pré-sélectionné, comme dans le conflit avec le disque (E8) ; « Tout garder le mien », « Tout prendre de l'équipe » ; « Valider et envoyer » quand des envois attendent.                                     | Deux boutons en tête de la fenêtre.                                            | 4 C → 1 à 2 C                             |
| S19              | « Renseigner » ouvre l'environnement nommé, focus sur le premier secret vide ; tous les environnements concernés sont listés.                                                                                                         | —                                                                              | 3 à 4 C + 1 S → 1 C + 1 S                 |

### 6.4 Construire des tests

| Parcours · étape | Amélioration                                                                                                                                                                                                                          | Impact sur l'interface                                 | Avant → après                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------ |
| T1               | Le test se crée sur place dans l'arbre, nom sélectionné ; Entrée valide et ouvre l'étape 1 (X6).                                                                                                                                      | Pas de fenêtre de renommage ensuite.                   | 5 C + 1 S → 2 C + 1 S                                  |
| T1 · Ctrl+N      | Ctrl+N crée dans le dossier de la ligne focalisée ou de l'onglet actif ; sur un test, il ajoute une étape.                                                                                                                            | —                                                      | déplacer le test créé à la racine : 4 C → 0            |
| T2 · 2           | Méthode en tête de l'adresse, cURL collé, JSON reconnu au collage (X12).                                                                                                                                                              | —                                                      | étape POST avec corps JSON : 7 C + 2 S → 3 C + 2 S     |
| T2 · 1           | « Dupliquer l'étape » dans le ⋯ d'une étape et dans la barre des étapes : la suivante reprend adresse, en-têtes et authentification.                                                                                                  | Une entrée de menu.                                    | étape voisine : 1 C + 1 S + réglages → 2 C + retouches |
| T2 · 1           | « + Étape » se comporte de même en Liste et en Schéma : « Service / Opération » proposés dans les deux (Q7).                                                                                                                          | —                                                      | —                                                      |
| T3 · relire      | `{{` propose les variables connues (X12).                                                                                                                                                                                             | Liste de complétion existante.                         | nom tapé de mémoire → choisi                           |
| T3 · extraire    | « Extraire dans une variable » montre le nom proposé, modifiable sur place ; dans le panneau d'une étape, la section « Extraire » devient modifiable.                                                                                 | Un champ dans le menu de la valeur.                    | renommer : détour par « Variables » → 0                |
| T3 · scénario    | Test nommé à la création (T1), étape 1 saisie en « POST {{baseUrl}}/orders » et corps collé (T2), extraction sans envoi avec focus (X4), `{{id}}` choisi (T3).                                                                        | —                                                      | 16 C + 7 S → 8 C + 7 S                                 |
| T4               | Dossier créé sur place, parent déplié, dossier ouvert (X6) ; « Requête libre » aussi dans le ⋯ et la vue d'un dossier.                                                                                                                | Fenêtre de nom supprimée.                              | 3 C + 1 S → 2 C + 1 S                                  |
| T5               | Titres de l'onglet d'un test, de la vue d'un dossier et de l'éditeur modifiables sur place ; nom présélectionné ; « Supprimer l'étape » et suppressions de l'arbre annulables par Ctrl+Z ; notifications empilées (X11).              | —                                                      | renommer depuis l'onglet : 3 C + 1 S → 1 C + 1 S       |
| T6               | Vue de la racine du référentiel (clic sur l'en-tête « Référentiel de tests ») pour en régler l'ordre ; repère de dépôt dans la liste d'un test.                                                                                       | —                                                      | racine : impossible → 1 G                              |
| T7               | Une seule fenêtre « Copier ou déplacer… » pour requête, test et dossier (le sous-menu « Déplacer vers ▸ » disparaît) ; tests et dossiers glissables ; « Dupliquer » dans le ⋯ d'un test.                                              | Un sous-menu de moins.                                 | dupliquer un test : 4 C → 2 C                          |
| T8               | Le premier Ctrl+clic ne prend que l'élément cliqué ; sélection aussi dans la vue d'un dossier.                                                                                                                                        | Cases dans la vue d'un dossier.                        | —                                                      |
| T9               | Le champ d'étiquette reste ouvert après Entrée (Échap ferme) ; étiquettes dans l'en-tête de l'onglet d'un test ; le filtre de la vue d'un dossier s'appelle « Filtrer ▾ ».                                                            | —                                                      | n étiquettes : n C + n S → 1 C + n S                   |
| T10 · insérer    | « + » entre deux étapes au survol et au focus de la Liste, comme sur un lien du Schéma ; les huit liens sous la liste sont remplacés par le seul « + Étape ▾ » (en bas de liste ; celui de l'en-tête disparaît).                      | Huit liens → un bouton.                                | condition entre deux étapes : 2 C + 1 G → 2 C          |
| T10 · modifier   | Double-clic sur une étape requête : l'ouvre dans l'éditeur ; « TEST » de la barre des étapes ramène au test.                                                                                                                          | —                                                      | 2 C → 1 double-clic                                    |
| T10 · exécuter   | « ▶ Exécuter le test » reste dans l'onglet du test : marques et durées s'affichent sur les étapes ; « Voir le run » ouvre son onglet.                                                                                                 | Un lien « Voir le run ».                               | revenir au test : 1 C → 0                              |
| T10 · lire       | Résumé en double et note retirés (X3) ; « puis → n » masqué quand l'étape suivante est la suivante ; une seule numérotation (toutes les natures) partout ; Liste ou Schéma gardé par test (X9).                                       | Environ cinq contrôles et deux textes de moins.        | —                                                      |
| T11              | Grille de tableur : Tab passe à la cellule suivante, Entrée sur la dernière ligne ajoute un cas, focus dans la ligne ajoutée ; « Tableau / Fichier CSV » en vrai choix ; onglet « Données » masqué sur une étape de test.             | —                                                      | 2 colonnes, 3 cas : ≈ 11 C + 6 S → 2 C + 6 S           |
| T12              | « Avant / Après » devient un onglet de la vue d'un dossier (Contenu, Propriétés, Avant / Après) qui ne montre que les phases remplies ; seules les natures jouables sont proposées ; une étape Template reçoit son choix de template. | Un onglet ; quatre blocs vides → les phases utilisées. | 4 C + 1 S → 3 C + 1 S                                  |
| T13              | Focus dans le nom après « + Propriété » (X4).                                                                                                                                                                                         | —                                                      | 5 C + 2 S → 4 C + 2 S                                  |
| T14              | « Créer un template… » dans le ⋯ d'un dossier ou d'un test (le lien en tête de la vue d'un dossier disparaît) ; « Depuis un template ▸ » dans le menu « + » d'un dossier.                                                             | Un lien de moins en tête de vue, une entrée de menu.   | utiliser : 4 à 6 C → 3 C                               |

### 6.5 Envoyer, vérifier, exécuter

| Parcours · étape       | Amélioration                                                                                                                                                                                                                                                                       | Impact sur l'interface                                        | Avant → après                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------ |
| E1 · 1-2               | Ouvrir sans aperçu (double-clic, Entrée) place le curseur dans l'adresse ; le simple clic laisse le focus dans l'arbre.                                                                                                                                                            | —                                                             | 3 C + 1 S → 1 double-clic + 1 S + 1 T            |
| E1 · requête libre     | Créée sur place, sans fenêtre de nom, nommée d'après sa méthode et son chemin (X6).                                                                                                                                                                                                | Fenêtre de nom supprimée.                                     | 4 C + 2 S + 1 T → 2 C + 1 S + 1 T                |
| E1 · saisie            | Méthode en tête, cURL collé, JSON reconnu, paramètres de l'adresse dans le tableau (X12) ; focus dans la ligne ajoutée (X4) ; temps écoulé pendant l'envoi.                                                                                                                        | —                                                             | corps JSON : + 4 C + 1 S → + 1 C + 1 S           |
| E1 · variable inconnue | Valeur saisie sur place dans la ligne d'alerte (S9).                                                                                                                                                                                                                               | Un champ dans la ligne d'alerte.                              | 3 C + 1 S → 1 C + 1 S                            |
| E1 · environnement     | Pastille d'environnement juste avant « Envoyer » (X8).                                                                                                                                                                                                                             | Une pastille compacte.                                        | —                                                |
| E2                     | `</>` copie aussitôt, comme Ctrl+Maj+C ; la notification propose « Voir ».                                                                                                                                                                                                         | —                                                             | 2 C → 1 C                                        |
| E3                     | Une rangée d'onglets (X2) ; sous-onglet gardé (X9) ; filtre JSONPath replié derrière une icône de la barre du corps, ouvert par Ctrl+F dans l'onglet, aides en infobulle (X3) ; « Effacer » avec « Annuler ».                                                                      | Une rangée d'onglets, une ligne d'aide et une icône de moins. | + 1 C à chaque retour → 0                        |
| E4                     | Le menu d'une valeur du corps propose « + Assertion (égal à « … ») » avant « Extraire » ; l'assertion ajoutée est évaluée aussitôt sur la dernière réponse (✓ ou ✕ sans renvoyer).                                                                                                 | Une entrée dans le menu d'une valeur.                         | 3 C + 1 S (JSONPath) → 3 C                       |
| E5                     | Après le premier envoi d'une requête sans assertion, la ligne d'état propose « N assertions proposées · Ajouter » ; l'onglet « Assertions » les montre cochées, « Ajouter les cochées » les écrit.                                                                                 | Une action dans la ligne d'état.                              | 3 C → 1 C (toutes)                               |
| E6                     | Un seul onglet « Assertions », dans l'éditeur, qui réunit définitions et résultats (✓ ou ✕, message, « Ignorer pour ce résultat », « Retirer » avec « Annuler ») ; côté réponse, le verdict « 1 assertion en échec » y mène (Q2) ; le panneau des échecs passe au-dessus du corps. | Un onglet de moins ; panneau d'échecs visible sans défiler.   | agir sur un échec : changer d'onglet → 0         |
| E7                     | La carte du certificat s'affiche dans le panneau d'échec, avec « Faire confiance et renvoyer » ; « Réessayer » dans tout échec réseau.                                                                                                                                             | Une carte dans le panneau.                                    | 3 C, fermer, renvoyer → 1 C                      |
| E8                     | Ne lister que les éléments qui diffèrent.                                                                                                                                                                                                                                          | Des lignes de moins.                                          | 1 à 2 C                                          |
| E9 · lancer            | ▶ sur la ligne d'un test (X7) ; raccourci modifiable « Exécuter » (le test ou le dossier de l'onglet actif) ; lancé depuis l'onglet d'un test, le run s'y affiche (T10).                                                                                                           | ▶ sur la ligne.                                               | test : 2 C → 1 C                                 |
| E9 · lire              | Le run garde la réponse de chaque ligne (dernier run du projet, corps coupés comme l'historique) : ouvrir une ligne montre sa réponse, sans renvoyer, ce qui évite de rejouer un POST pour lire un échec ; cible et comptes écrits une fois ; filtres gardés (X9) (Q4).            | Ligne de run : dix éléments → sept environ.                   | voir la réponse d'une ligne : 2 C + renvoi → 1 C |
| E9 · rouvrir           | Le dernier run d'un dossier se rouvre sans relancer : clic sur son compte (« 3/4 ») dans la barre latérale ou la vue d'un dossier.                                                                                                                                                 | —                                                             | relancer → 1 C                                   |
| E9 · rapports          | « Exporter ▾ » (JUnit, Allure, HTML) dans l'en-tête du run (Q9).                                                                                                                                                                                                                   | Un bouton secondaire.                                         | impossible → 2 C + 1 N                           |
| E10                    | La commande copiée porte `--projet "<dossier>"` et marche de n'importe où ; « Copier la commande » aussi dans l'en-tête d'un run et d'un test.                                                                                                                                     | —                                                             | 2 C, commande complète                           |

## 7. Ce que chaque écran perd et gagne

Le bilan doit rester négatif en nombre d'éléments affichés : chaque ajout du § 6 est compensé sur le
même écran.

| Écran                                                                      | Aujourd'hui                                                                                                                                      | Retiré                                                                                                                  | Ajouté                                                                                                              | Après                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Onglet d'une requête (5.1-b, 3.2-a, 4.1-b)                                 | ≈ 35 contrôles ; quatre rangées d'onglets (zone, éditeur, deux au résultat) ; 9 à 10 onglets coupés ; 2 à 4 aides ; carte « Requête au point ? » | rangée Nom / Description / Étiquettes, fil d'Ariane, 4 à 5 onglets rares, une rangée du résultat, horloge, aides, carte | titre modifiable, pastille d'environnement, « Garder comme réponse attendue », « + Assertion » au menu d'une valeur | ≈ 24 contrôles ; trois rangées d'onglets, zone comprise |
| Onglet d'un test (4.2-a)                                                   | ≈ 19 contrôles, huit liens d'ajout, résumé répété, note de trois lignes                                                                          | huit liens, « + Étape ▾ » de l'en-tête, résumé répété, note, « puis → n » linéaires                                     | « + » entre étapes au survol, pastille d'environnement, « Voir le run »                                             | ≈ 12 contrôles                                          |
| Vue d'un dossier (4.1-a)                                                   | quatre actions au même rang, deux « + Étiquette », note avec lien                                                                                | « Créer un template » (→ ⋯), note                                                                                       | onglet « Avant / Après »                                                                                            | trois actions, un seul « + Étiquette »                  |
| Barre latérale, projet déplié (1.2-a)                                      | ≈ 15 contrôles fixes, ligne de pastille, champ de filtre par projet                                                                              | ligne de pastille, champ de filtre des petits projets                                                                   | champ-bouton « Rechercher… », ▶ sur un test et un contrat (au survol)                                               | deux lignes de moins par projet                         |
| Accueil (2.1-a)                                                            | six blocs, huit boutons, deux champs, trois aides                                                                                                | rangée REST, « Rangement », ligne d'origine, aides                                                                      | —                                                                                                                   | quatre blocs                                            |
| Tous les projets (1.1-e)                                                   | deux boutons pleins, projets listés deux fois                                                                                                    | un bouton plein                                                                                                         | lignes ouvrables                                                                                                    | un bouton plein                                         |
| Environnements (3.3-a)                                                     | deux « + Nouvel environnement », introduction, deux aides                                                                                        | un bouton, trois textes                                                                                                 | « + Variable locale », marque de l'actif                                                                            | un bouton plein                                         |
| Run (5.2-d)                                                                | lignes de dix éléments, comptes répétés                                                                                                          | cible et comptes en double                                                                                              | « Exporter ▾ », « Copier la commande »                                                                              | lignes de sept éléments                                 |
| Contrat (3.1-e)                                                            | chemin du fichier, bouton désactivé « (0) »                                                                                                      | chemin (→ infobulle), bouton désactivé                                                                                  | filtre au-delà de quinze opérations                                                                                 | —                                                       |
| Synchronisation (7.1-b)                                                    | deux « Récupérer »                                                                                                                               | un « Récupérer »                                                                                                        | —                                                                                                                   | —                                                       |
| Fenêtres « Nouveau projet », « Nouveau workspace », « Réglages du projet » | « Rangement » ; rien à cocher ; rangée d'un seul onglet                                                                                          | « Rangement », rangée d'onglets                                                                                         | projets à cocher (workspace)                                                                                        | —                                                       |

## 8. Priorités et découpage en lots

Le rang croise la fréquence du parcours (§ 3), les clics gagnés par passage et le gain de clarté ;
l'effort est une estimation (S : quelques jours, M : une à deux semaines, L : plus, avec le cœur).

| Rang | Proposition                                                                                                                                  | Parcours         | Gain                                                       | Effort | Lot |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------- | ------ | --- |
| 1    | Éditeur allégé, résultat sur une rangée, aides retirées de l'onglet d'une requête (X1, X2, X3)                                               | E1, E3, S6, T2   | l'écran le plus utilisé passe de ≈ 35 à ≈ 24 contrôles     | M      | A   |
| 2    | Assertion depuis une valeur, assertions proposées au premier envoi, un seul onglet « Assertions » (E4 à E6)                                  | E4, E5, E6       | 3 C + 1 S → 3 C ; 3 C → 1 C ; plus de JSONPath obligatoire | M      | A   |
| 3    | Ce qui est ouvert le reste (X9)                                                                                                              | O10, S3, E3, T10 | 1 C par retour sur un onglet, 2 à 6 C par lancement        | S      | A   |
| 4    | Saisie qui comprend et complétion de `{{` (X12)                                                                                              | E1, T2, T3       | 4 C par étape POST ; noms de variables sans faute          | M      | B   |
| 5    | Créer puis nommer sur place, Ctrl+N contextuel (X6)                                                                                          | T1, T4, E1       | 3 C par test, 1 C par dossier                              | S      | C   |
| 6    | Run : ▶ sur un test, run dans l'onglet du test, réponses gardées (E9, T10)                                                                   | E9, T10          | 1 C par run ; plus de renvoi pour lire un échec            | L      | D   |
| 7    | Environnement à côté de l'action, nouvel environnement actif, « + Variable locale », valeur d'une variable inconnue sur place (X8, S8 à S10) | S8, S9, S10, E1  | 2 à 4 C ; plus de secret écrit dans le projet par erreur   | M      | E   |
| 8    | « Hériter » par défaut, authentification d'un dossier (S13, S14)                                                                             | S13, S14         | 3 C par requête                                            | S, M   | E   |
| 9    | Changer de workspace garde les onglets (O3)                                                                                                  | O3               | contexte gardé, 1 C                                        | S      | F   |
| 10   | Ctrl+K pour tout (X10)                                                                                                                       | O13, D2, S8      | actions rares sorties de l'écran                           | M      | F   |
| 11   | Notifications avec suite, « Annuler » partout (X5, X11)                                                                                      | D6, S7, E6, T5   | 1 C par cas                                                | S      | C   |
| 12   | Échec de certificat réglé sur place (E7)                                                                                                     | E7               | 3 C + 2 gestes → 1 C                                       | S      | E   |
| 13   | Grille du jeu de données (T11)                                                                                                               | T11              | ≈ 9 C                                                      | S      | D   |
| 14   | Sortir de « Non classés » (D2, D6, D7)                                                                                                       | D2, D6, D7       | 1 à 4 C par essai rangé                                    | S      | G   |
| 15   | Synchronisation en un clic, conflits préréglés (S17, S18)                                                                                    | S17, S18         | 2 C par récupération, 2 à 3 C par conflit                  | S      | H   |
| 16   | Import et projets (D9, O1, O2, O6)                                                                                                           | D9, O1, O2, O6   | 1 à 3 C ; entrée manquante                                 | S      | G   |

Découpage proposé. Chaque lot suit le processus du dépôt : la maquette change d'abord
(`docs/maquette-etat.yml`), puis un plan rédigé à partir de `docs/modele-plan.md`, une branche
`claude/parcours-<lot>` et une pull request ; chaque changement de comportement vient avec son test
de preuve. Les lots sont à rapprocher, avant planification, des lots encore ouverts de
`docs/plan-qualite-mvp.md` et de `docs/plan-alignement-maquette.md`.

| Lot                                    | Contenu                                | Écrans de la maquette à reprendre d'abord |
| -------------------------------------- | -------------------------------------- | ----------------------------------------- |
| A · L'onglet d'une requête             | X1, X2, X3 (requête), X9, E2 à E6, S6  | 5.1-b, 5.1-b bis, 5.1-c, 3.2-a, 4.1-b     |
| B · Saisie                             | X12, X4, T3, E1                        | 5.1-b ter, 5.1-h                          |
| C · Créer, nommer, annuler             | X5, X6, X11, T1, T4, T5, T7, T9        | 4.1-a, 4.1-b, 4.1-f                       |
| D · Tests et runs                      | X7 (test, contrat), T10 à T14, E9, E10 | 4.2-a, 4.3-a, 4.7-a, 4.7-c, 5.2-d         |
| E · Environnements et authentification | X8, S8 à S14, E7                       | 3.3-a, 3.3-b, 3.4-a, 3.4-b, 5.1-i         |
| F · Navigation                         | X10, O3 à O13, O18                     | 1.1-a à 1.1-e, 1.2-a, 1.5-a               |
| G · Démarrer et « Non classés »        | D1 à D11, O1, O2, O6                   | 2.1-a, 2.2-a à 2.2-d, 2.3-a, 2.3-b        |
| H · Équipe                             | S16 à S19                              | 7.1-a à 7.1-e                             |

## 9. Questions à trancher

| Question                                                                                                                                           | Recommandation                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1 · Le nom de la requête devient-il le titre modifiable de l'éditeur, la description passant dans « Docs » (X1) ?                                 | Oui : c'est le plus gros gain de place de l'écran le plus utilisé.                                                                                                          |
| Q2 · Un seul onglet « Assertions », dans l'éditeur, qui réunit définitions et résultats (E6) ?                                                     | Oui. À défaut, garder deux onglets mais avec les mêmes actions (« Ignorer », « Retirer ») et deux noms distincts.                                                           |
| Q3 · Quels onglets restent visibles dans la rangée unique du résultat (X2) ?                                                                       | Corps, En-têtes, Envoyé, Historique (les assertions dans l'éditeur, Q2) ; « Réponses attendues » pour une requête liée à un contrat ou qui en a ; le reste dans « Plus ▾ ». |
| Q4 · Le run garde-t-il les réponses (E9) ? Combien, où ?                                                                                           | Le dernier run de chaque projet, en mémoire, corps coupés à 256 Ko comme l'historique.                                                                                      |
| Q5 · Environnement protégé : une confirmation par session et par environnement (S12) ?                                                             | À décider : c'est un garde-fou. Proposer la case, décochée par défaut.                                                                                                      |
| Q6 · « Hériter » par défaut pour une requête nouvelle (S13) ?                                                                                      | Oui, pour les seules requêtes créées ; aucun fichier existant n'est réécrit.                                                                                                |
| Q7 · « + Étape » en Liste : rester dans l'onglet du test avec le panneau de l'étape, comme le Schéma, ou ouvrir l'éditeur comme aujourd'hui (T2) ? | Rester dans l'onglet du test, avec « Ouvrir dans l'éditeur » à un double-clic.                                                                                              |
| Q8 · L'écran « Gérer les workspaces » disparaît-il (O8) ?                                                                                          | Oui, si la vue d'un workspace reprend la couleur et la suppression.                                                                                                         |
| Q9 · L'export des rapports (JUnit, Allure, HTML) entre-t-il dans l'interface (E9) ?                                                                | Oui, le cœur les sait déjà écrire (`report/`).                                                                                                                              |
| Q10 · Un essai lancé depuis l'accueil reste-t-il sur l'accueil (résultat sous l'entrée) ou ouvre-t-il « Non classés » comme aujourd'hui (D2) ?     | Comme aujourd'hui, avec l'essai suivant par Ctrl+K.                                                                                                                         |

## 10. Limites et couverture e2e

Les comptes viennent de la lecture des gabarits et de l'aperçu sur le faux cœur, pas d'une mesure
dans l'application réelle. Plusieurs parcours ne sont pilotés par aucun e2e : la fenêtre d'import,
l'inscription d'un dossier existant, Ctrl+Entrée, l'annulation d'un envoi, « Relancer les échecs »,
l'exécution d'une sélection ou d'un projet, « Faire confiance », l'ajout d'un contrat par adresse ou
par fichier, la suppression d'un contrat, « Délier », « Hériter », la portée locale d'une variable,
la copie d'environnements, la confirmation d'un environnement protégé, la fenêtre de transfert d'un
endpoint, l'envoi seul de la synchronisation, les secrets manquants, le renommage et la suppression
dans l'arbre, Ctrl+C / Ctrl+V, le transfert vers les templates et la construction d'un test par
l'interface. Chaque lot du § 8 qui touche l'un de ces parcours lui ajoute son scénario.

## 11. Nouvelle version de la maquette

La maquette (Claude Design, « Application Tests Automatiques ») a été redessinée le 2 décembre 2026
selon cette étude, en prenant les recommandations du § 9 comme décidées. Elle reste la référence :
chaque écran redessiné porte dans `docs/maquette-etat.yml` un écart « aligner : code » qui dit ce
que l'application fait encore autrement ; les lots du § 8 les retirent un à un.

| Page                         | Écrans redessinés        | Propositions                                 |
| ---------------------------- | ------------------------ | -------------------------------------------- |
| 1.1 Workspaces               | e                        | O3, O4, X3                                   |
| 1.2 Barre latérale           | a, a ter                 | O1, O9, O10, O11, X7, X8, X10, D9, T14       |
| 1.5 Recherche                | a                        | X10, O13                                     |
| 2.1 Accueil et premier essai | a, a bis                 | D1, X3                                       |
| 2.2 Non classés              | a, b, d                  | D6, D7, X1, X2, X5, X7, X8                   |
| 2.3 Import                   | b                        | D9                                           |
| 3.1 Contrats de service      | e, g                     | S2, S3, S4, X8                               |
| 3.2 Endpoint                 | a, c                     | X1, X2, X8, S6, S7, D6                       |
| 3.3 Environnements           | 0, a, b, c               | S8, S9, S10, S12, X3, X4, X8                 |
| 3.4 Authentification         | a                        | O9, S14, X3                                  |
| 4.1 Référentiel de tests     | a, a bis, b              | T1, T4, T5, T8, T9, T12, T14, X1, X3, X6, X7 |
| 4.2 Tests et étapes          | a, b bis                 | T3, T5, T9, T10, E4, X1, X2, X3, X4, X8      |
| 4.7 Jeux de données          | a, c                     | T11, T12, X3, X4                             |
| 5.1 Envoi et réponse         | a, b, b bis, b ter, h, i | X1, X2, X3, X8, X12, E1, E3, E4, E6, E7, S9  |
| 5.2 Exécution d'un dossier   | d, f                     | E9, X3, X7, X8                               |
| 7.1 Synchronisation          | b, c, e                  | S17, S18, S19                                |

Deux écarts transverses (« aligner : maquette ») suivent ce qui reste à reprendre dans la maquette
elle-même : les autres écrans qui montrent l'onglet d'une requête gardent l'ancienne forme (X1, X2),
et les autres barres latérales gardent la pastille d'environnement sur une ligne à part (X8). Non
dessiné : la création d'un workspace avec ses projets à cocher (O6), que la maquette montre comme un
champ du menu du sélecteur (1.1-b bis). Nouvel écart « à décider » : la règle du choix suggéré dans
un conflit d'équipe (7.1-c), où les deux côtés ont changé.

## Annexe - Défauts relevés en passant

Hors nombre de clics, ces défauts ont été vus pendant le relevé. Ils sont à confirmer puis à
corriger dans le lot qui touche l'écran, ou dans le plan de qualité.

| #   | Défaut                                                                                                                                                                                                      | Où                                                                                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | Une valeur tapée dans une variable nouvelle de la page des environnements est écrite dans le fichier du projet 600 ms après la frappe, avant le passage en « locale » : un secret peut finir dans le dépôt. | `workbench/EnvironmentsTab.vue:273`, `composables/useAutosave.ts`                                                         |
| 2   | Avant / Après : Condition, Boucle et Attente sont proposées puis ignorées sans message ; une étape Template n'a pas de choix de template.                                                                   | `zones/FolderHooks.vue:69-74, 181-230`                                                                                    |
| 3   | « Supprimer l'étape » du panneau d'un test met le fichier à la corbeille sans notification ni « Annuler ».                                                                                                  | `flow/StepPanel.vue:153`                                                                                                  |
| 4   | « Copier la commande » écrit `arnod run` sans `--projet` : la commande ne marche que lancée depuis le dossier du projet.                                                                                    | `src-tauri/core/src/command/mod.rs:61`                                                                                    |
| 5   | Envoyer ou exécuter un contrat sans environnement actif ne fait rien et ne dit rien.                                                                                                                        | `stores/workbench.ts:521, 980, 995`                                                                                       |
| 6   | Ctrl+0 sert à la fois au retour à 100 % du zoom et à « Tous les projets » (à vérifier sous WebView2 et WebKitGTK).                                                                                          | `preferences/AppearanceSection.vue:110`, `layout/WorkspaceSwitcher.vue:371`                                               |
| 7   | La barre latérale et la barre des étapes ne numérotent que les requêtes, l'onglet du test toutes les natures.                                                                                               | `workbench/StepBar.vue:25`, `flow/FlowList.vue:93`                                                                        |
| 8   | Le premier Ctrl+clic sélectionne aussi l'élément de l'onglet actif.                                                                                                                                         | `workbench/TreeRow.vue:321-327`                                                                                           |
| 9   | « Transférer vers les templates » annonce « Le test « … » devient un template » pour une requête.                                                                                                           | `workbench/TrialTransfer.vue`                                                                                             |
| 10  | `ImportStart.vue` n'est monté nulle part.                                                                                                                                                                   | `import/ImportStart.vue`                                                                                                  |
| 11  | L'onglet « Données » est proposé sur une étape de test, où il n'a aucun effet.                                                                                                                              | `workbench/DataEditor.vue:175`                                                                                            |
| 12  | « Retirer l'assertion », « Délier », le retrait d'une autorité et « Effacer » la réponse n'ont pas d'« Annuler » ; une seconde notification fait perdre l'« Annuler » de la première.                       | `stores/workbench.ts:950`, `workbench/RequestEditor.vue:111`, `preferences/NetworkSection.vue:112`, `stores/toasts.ts:22` |
